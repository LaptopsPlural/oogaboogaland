// The Ember Den's chips (#957): every seat's stack, every bet and every pot drawn with real chips that add up to the
// rules' numbers. Loadable in Node beside poker-models.js and poker-rules.js (deferred with the poker group, right after
// poker-block-light.js; it reads poker-models.js's ZONES, CHIP_R, CARD_K and FELT_Y at load).
//
// Value is kept in buckets a table: a seat's stack (its columns and the pile of winnings it is still sorting, one
// bucket, so unsorted chips count and can be bet), a seat's bet in front of it, and up to POTS pot piles in the middle
// (the pot, then each side pot). Every bucket holds the composition `compose` gives its amount, so the chips at a table
// always add up to the table's total and their count is bounded (CAP). When the rules move value, `reconcile` works
// out the flows between buckets (a push from a stack to its bet, the sweep into the pot, a pot to its winner, an
// uncalled bet back), flies the chips that can make each flow as they are, and makes change in place for the rest: a
// chip turns over into another colour, or a surplus one shrinks away and a missing one grows. The animation is only
// cosmetic: a chip belongs to the bucket it is flying to from the moment it leaves.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene, P = BL.pokerModels, R = BL.pokerRules;
  // The mockup's chips (#957): ivory 1, red 5, green 25, charcoal 100, purple 500, each a body in its colour with six
  // edge spots and a raised inlay; and the high chips, yellow 1K, orange 5K and black-and-gold 10K (`HIGH`), dressed
  // up: a raised rim and a ring round the inlay, eight edge spots and a ring of pips, the 10K's gold lit. Past them all the
  // 100K is a plaque (PLAQUE), polished black and gold, in a pile of its own beside its seat's chips.
  const DENOMS = Object.freeze([1, 5, 25, 100, 500, 1000, 5000, 10000, 100000]), N = DENOMS.length, PLAQUE = N - 1, TOP = DENOMS[PLAQUE - 1];
  const COLORS = Object.freeze(["#e7dfca", "#b83939", "#278d68", "#252b32", "#7547a0", "#eab72a", "#f07d12", "#111115", "#121216"]), SPOTS = ["#3a5ea8", "#f1eadc", "#f1eadc", "#e3bd52", "#f1eadc"];
  const INLAY = ["#d9d1bf", "#e9dfcb", "#e9dfcb", "#cfc6b3", "#e9dfcb"];
  const HIGH = [
    { rim: "#fff1c2", spot: "#fff6dc", inlay: "#fff6dc", pip: "#1b1b1f", ink: "#1b1b1f", inkGlow: 0, glow: 0 },
    { rim: "#ffd35a", spot: "#fff3dc", inlay: "#fff3dc", pip: "#3b1d08", ink: "#a8460a", inkGlow: 0, glow: 0.15 },
    { rim: "#e6b53c", spot: "#e6b53c", inlay: "#1a1a20", pip: "#e6b53c", ink: "#f2c64e", inkGlow: 0.6, glow: 0.4 }];
  // The value as printed: 1K, 5K and 10K past a thousand.
  const label = d => DENOMS[d] >= 1000 ? DENOMS[d] / 1000 + "K" : String(DENOMS[d]);
  // The value printed on the inlay's top in the signs' 3x5 digits, in the chip's own colour (the ivory 1's in its spots'
  // blue, which shows on the pale inlay): NUM_W of the inlay's width at most, each glyph cell NUM_PX of the chip's
  // radius, a hair (NUM_H) proud of the inlay and under a chip GAP over it.
  const INK = ["#3a5ea8", "#b83939", "#278d68", "#252b32", "#7547a0"], NUM_PX = 0.1, NUM_H = 0.0004;
  // A chip is CHIP_R round and CHIP_H thick (the room's chip at CARD_K). Every chip lies GAP over whatever it rests on
  // (the felt, or the chip under it), so no two faces share a plane and nothing flickers (#956).
  const CHIP_R = P.CHIP_R, CHIP_H = 0.055 * P.CARD_K, GAP = 0.0008, FELT = P.FELT_Y + 0.0015, STEP = CHIP_H + GAP;
  // No stack stands more than TALL chips high, nor a bet's one pile more than HEAP.
  // Chips that would are changed into bigger ones (`shorten`). A seat's stacks are filled to about FULL chips each, and
  // hold LEAST chips between them whenever their value comes to that many of the table's smallest chip (`fill`).
  const TALL = 16, HEAP = 20, FULL = 8, LEAST = 10, UNEVEN = 11;
  // The edge spots are SPOT_D deep and set into the rim, their outer corners at CHIP_R, so a chip drawn is CHIP_R round
  // and columns ZONES.styles stands 2 * CHIP_R apart touch, whichever way they are turned, and never cut into each other.
  const SPOT_D = 0.003;
  // A splashed pile: a chip new to it tries SPOT_TRIES spots, leans at most LEAN (its slope), and counts as touching
  // another EDGE round, the few millimetres a leaning chip's upper rim reaches past its lower.
  const SPOT_TRIES = 28, LEAN = 0.34, EDGE = CHIP_R + 0.003;
  const SEATS = R.SEATS, POTS = SEATS - 1, BET = SEATS, POT = SEATS * 2, BUCKETS = POT + POTS;
  // Up to TOTAL (nine buy-ins) stacks and pots look generous (`spread`: a few of each colour, the rest in the top
  // chip); a bet is the fewest chips (`greedy`). Past TOTAL a table goes `dense` (every bucket the fewest chips), which
  // the pool holds up to MAX_TOTAL, at least the rules' FELT_MAX, the most chips any table can hold.
  const TOTAL = R.SEATS * R.BUY_IN, SPREAD = [0, 8, 8, 6];
  // A table's bet step (`pokerRules.unitOf`, `step`): no colour at or under it is added for show, so a higher-blind
  // table's stacks and pots carry no 1s or 5s but those an amount needs.
  const spread = (v, out, step = 1) => {
    let r = v;
    for (let d = 0; d < PLAQUE - 1; d++) {
      const ratio = DENOMS[d + 1] / DENOMS[d];
      let c = (r % DENOMS[d + 1]) / DENOMS[d];
      const extra = DENOMS[d] > step && SPREAD[d] > c ? Math.floor((SPREAD[d] - c) / ratio) : 0, room = Math.floor((r - c * DENOMS[d]) / DENOMS[d + 1]);
      c += (extra < room ? extra : room) * ratio;
      out[d] = c; r -= c * DENOMS[d];
    }
    out[PLAQUE - 1] = r / TOP; out[PLAQUE] = 0;
    return out;
  };
  // The fewest chips under colour `t`, the highest the amount holds at least `few` of (or under the top colour, for an
  // amount too small for that many of the 5s).
  const capped = (v, out, few) => {
    let t = PLAQUE - 1;
    while (t > 0 && v < few * DENOMS[t]) t--;
    if (t === 0) t = PLAQUE - 1;
    let r = v;
    out[PLAQUE] = 0;
    for (let d = PLAQUE - 1; d >= 0; d--) { out[d] = d > t ? 0 : Math.floor(r / DENOMS[d]); r -= out[d] * DENOMS[d]; }
    return out;
  };
  // A bet: the fewest chips, in colours it holds at least two of, so a pushed stack's chips go in as they are (a 1,000
  // all in as two 500s, not one 1K).
  const greedy = (v, out) => capped(v, out, 2);
  // The most chips below the top colour either composition ever gives, worked out once over every amount to TOTAL.
  const lowMax = fn => { const c = new Int32Array(N); let most = 0; for (let v = 0; v <= Math.max(TOTAL, TOP - 1); v++) { fn(v, c); let n = 0; for (let d = 0; d < PLAQUE - 1; d++) n += c[d]; if (n > most) most = n; } return most; };
  const SPREAD_LOW = lowMax(spread), GREEDY_LOW = lowMax(greedy);
  // Past TOTAL (`dense`) a stack or a pot stands as a stack: in the highest colour it holds at least FEW of, the rest
  // the fewest chips under it, so 10,000 is ten 1Ks rather than one 10K; one too small for five 5s the fewest chips.
  // A bet is always the fewest chips.
  const FEW = 5;
  const stacked = (v, out) => capped(v, out, FEW);
  // The most chips a dense pile or bet ever holds, over every amount under a plaque.
  const DENSE_MOST = (() => { const c = new Int32Array(N); let most = 0; for (let v = 0; v < DENOMS[PLAQUE]; v++) for (let f = 0; f < 2; f++) { (f ? greedy : stacked)(v, c); let n = 0; for (let d = 0; d < N; d++) n += c[d]; if (n > most) most = n; } return most; })();
  // The pool, the larger of two cases, each with SPARE for chips still shrinking away: up to TOTAL, nine stacks and
  // eight pots spread, nine bets greedy and every top chip at the table; dense, every bucket its most and the plaques (and the 10Ks a stack keeps of them). It holds any
  // table to MAX_TOTAL, the rules' FELT_MAX.
  const SPARE = 48;
  // The most chips a seat's stacks hold (`fill`, `sort`).
  const FILLED = (FULL + 2) * Math.max(...R.STYLE_STACKS);
  const CAP = Math.max(SEATS * Math.max(SPREAD_LOW, FILLED) + POTS * SPREAD_LOW + SEATS * GREEDY_LOW + Math.ceil(TOTAL / TOP), SEATS * Math.max(DENSE_MOST, FILLED) + (BUCKETS - SEATS) * DENSE_MOST) + SPARE + 2 * R.FELT_MAX / DENOMS[PLAQUE];
  const MAX_TOTAL = R.FELT_MAX;
  // Over 100K the chips under it are composed as ever, with a plaque for each 100K in a bet or a pot and ten 10Ks for
  // each in a stack, which `shorten` then turns into plaques once they would stand too high.
  const compose = (b, v, dense, out, step = 1) => {
    const over = Math.floor(v / DENOMS[PLAQUE]), low = over ? v % DENOMS[PLAQUE] : v;
    if (b >= BET && b < POT) greedy(low, out); else if (dense) stacked(low, out); else spread(low, out, step);
    if (over) { if (b < BET) out[PLAQUE - 1] += 10 * over; else out[PLAQUE] += over; }
    return out;
  };
  // Composition `out` of a seat with one or two stacks broken into more chips: while they hold fewer than FULL each, a
  // chip of the colour it has most of against the next one down is broken into that one, so the colours even out, none
  // of them added under or at the bet step `step`. Then down to the table's smallest chip `least`, if that is what LEAST chips take.
  const fill = (stacks, out, step, least) => {
    let total = 0;
    for (let d = 0; d < PLAQUE; d++) total += out[d];
    for (let pass = 0; pass < 2; pass++) for (const goal = pass ? LEAST : Math.max(LEAST, FULL * stacks); total < goal;) {
      let best = 0;
      for (let d = 1; d < PLAQUE; d++) if (out[d] && (pass ? DENOMS[d - 1] >= least : DENOMS[d - 1] > step) && (!best || out[d] - out[d - 1] >= out[best] - out[best - 1])) best = d;
      if (!best) break;
      const n = DENOMS[best] / DENOMS[best - 1];
      out[best]--; out[best - 1] += n; total += n - 1;
    }
    return out;
  };
  // Composition `out` in `stacks` stacks (1 for a bet's one pile) with no more than TALL chips in each: while there are
  // more, the colour with the most chips to spare is changed up; and past one stack of 10Ks, ten become a plaque. The few
  // amounts whose fewest chips are still more are left for the layout, which starts another stack.
  const shorten = (stacks, out, tall = TALL) => {
    for (;;) {
      let total = 0, best = -1;
      for (let d = 0; d < PLAQUE; d++) total += out[d];
      if (out[PLAQUE - 1] > tall) best = PLAQUE - 1;
      else if (total > tall * stacks) for (let d = 0; d < PLAQUE; d++) if (out[d] * DENOMS[d] >= DENOMS[d + 1] && (best < 0 || out[d] > out[best])) best = d;
      if (best < 0) return out;
      out[best] -= DENOMS[best + 1] / DENOMS[best]; out[best + 1]++;
    }
  };

  // How colours held `held` (a count each) share `stacks` stacks: GROUPS.n groups, low colours first, each with its first
  // colour (`from`), its chips (`tall`) and its stacks (`cols`). Up to two stacks mix every colour. Past two each colour
  // has stacks of its own, the highest sharing the last only when there are more colours than stacks (or the last few,
  // where one would stand too high), and every stack left over goes to whichever stands highest;
  // `eased` says how many more had to share. Returns how many stacks that takes.
  const MOST = Math.max(...R.STYLE_STACKS), GROUPS = { n: 0, eased: 0, from: new Int8Array(N), tall: new Int32Array(N), cols: new Int8Array(N) };
  const arrange = (held, stacks) => {
    const { from, tall, cols } = GROUPS;
    for (let apart = stacks > 2 ? stacks : 1; ; apart--) {
      let n = 0, sum = 0, g = 0;
      for (let d = 0; d < PLAQUE; d++) {
        if (!held[d]) continue;
        if (n < apart) { from[n] = d; tall[n] = 0; cols[n++] = 1; sum++; }
        tall[n - 1] += held[d];
      }
      while (sum < MOST) {
        g = 0;
        for (let k = 1; k < n; k++) if (tall[k] * cols[g] > tall[g] * cols[k]) g = k;
        if (!n || tall[g] <= cols[g] || sum >= stacks && tall[g] <= TALL * cols[g]) break;
        cols[g]++; sum++;
      }
      GROUPS.n = n; GROUPS.eased = stacks > 2 ? stacks - apart : 0;
      if (sum <= stacks || apart === 1) return sum;
    }
  };
  // Value `v` composed for three stacks or more, so that each can be one colour and none stands far over the rest: of
  // every run of colours and every size of its lower ones, the one whose stacks come out nearest alike and nearest FULL
  // high, no colour at or under the bet step `step` brought in for show, nor any under the table's smallest chip `least`.
  // Past one stack of 10Ks, every 100K that leaves chips to stack is a plaque. False when nothing fits.
  const TRY = new Int32Array(N), SIZES = [4, 6, 8, 12, 16, 24], VARIED = 4, APART = 5;
  const sort = (v, stacks, step, least, out) => {
    const big = DENOMS[PLAQUE], plaques = v <= TALL * TOP ? 0 : Math.floor(v / big) - (v % big < TOP ? 1 : 0), value = v - plaques * big;
    let need = 0, best = Infinity;
    while (need < PLAQUE - 1 && value % DENOMS[need + 1] === 0) need++;
    out.fill(0);
    for (let lo = 0; value && lo <= need; lo++) {
      if (lo < need && DENOMS[lo] < least) continue;
      for (let hi = lo; hi < PLAQUE && DENOMS[hi] <= value; hi++) for (let i = 0; i < SIZES.length; i++) {
        const size = SIZES[i];
        let r = value, total = 0, cost = 0;
        TRY.fill(0);
        for (let d = lo; d < hi; d++) {
          const up = DENOMS[d + 1], ratio = up / DENOMS[d], left = (r % up) / DENOMS[d], more = Math.max(0, Math.min(Math.round((size - left) / ratio), Math.floor(r / up)));
          TRY[d] = left + more * ratio; r -= TRY[d] * DENOMS[d]; total += TRY[d];
          if (more && d < need && DENOMS[d] <= step) cost += 12;
        }
        TRY[hi] = r / DENOMS[hi]; total += TRY[hi];
        if (total > FILLED) continue;
        if (DENOMS[hi] <= step && hi > need) cost += 12;
        const sum = arrange(TRY, stacks);
        let high = 0, low = Infinity;
        for (let g = 0; g < GROUPS.n; g++) { const h = GROUPS.tall[g] / GROUPS.cols[g]; if (h > high) high = h; if (h < low) low = h; }
        for (let d = GROUPS.from[GROUPS.n - 1] + 1; d < PLAQUE; d++) if (TRY[d]) cost += 3;
        // (a few colours look better than one)
        cost += 25 * GROUPS.eased + 3 * Math.max(0, Math.min(VARIED, stacks) - GROUPS.n) + high - low + 3 * Math.max(0, high - low - APART) + Math.abs(total / stacks - FULL) + (sum > stacks || high > TALL ? 200 : 0) + (total < LEAST ? 100 + LEAST - total : 0);
        if (cost < best - 1e-9) { best = cost; out.set(TRY); }
      }
    }
    out[PLAQUE] = plaques;
    return best < Infinity;
  };

  // A seat's stacks stand at its style's columns (pokerModels.ZONES.styles). COLUMNS[n] is n stacks' columns.
  const Z = P.ZONES, COLUMNS = [];
  R.STYLE_STACKS.forEach((n, style) => { COLUMNS[n] = Z.styles[style]; });
  const ROOM = 32;

  // Where a seat's winnings lie until they are stacked: the open felt round its `sort` zone, HEAP_G a place, as [x, z] pairs
  // from the middle of it out, worked out once. A chip there is clear of every other zone and of the other seats' winnings.
  const HEAP_R = 0.36, HEAP_G = 0.02;
  let heapSpots = null;
  const HEAPS = () => heapSpots || (heapSpots = (() => {
    const blocks = [Z.board, Z.pot, Z.deck, Z.burn];
    for (const st of Z.seats) blocks.push(st.cards, st.stack, st.bet, st.button, st.allIn[1], ...st.plaques.filter(Boolean));
    const side = Math.ceil(HEAP_R / HEAP_G), wide = 2 * side + 1;
    return Z.seats.map((st, j) => {
      const { x: ox, z: oz } = st.sort, open = new Uint8Array(wide * wide), seen = new Uint8Array(wide * wide), room = EDGE + 0.004;
      const clear = (x, z) => {
        if ((x / (P.FELT_A - Z.edge - CHIP_R)) ** 2 + (z / (P.FELT_B - Z.edge - CHIP_R)) ** 2 > 1) return false;
        for (const q of blocks) {
          const dx = x - q.x, dz = z - q.z, c = Math.cos(q.yaw), n = Math.sin(q.yaw);
          if (Math.hypot(Math.max(0, Math.abs(dx * c - dz * n) - q.hw), Math.max(0, Math.abs(dx * n + dz * c) - q.hd)) < room) return false;
        }
        return Z.seats.every((o, k) => k === j || (Math.hypot(x - o.sort.x, z - o.sort.z) ** 2 - Math.hypot(x - ox, z - oz) ** 2) / (2 * Math.hypot(o.sort.x - ox, o.sort.z - oz)) >= room);
      };
      for (let a = -side; a <= side; a++) for (let b = -side; b <= side; b++) if (Math.hypot(a, b) <= side && clear(ox + a * HEAP_G, oz + b * HEAP_G)) open[(a + side) * wide + b + side] = 1;
      // Only the felt that joins up with the middle of the zone, or the open felt nearest it where a plaque's spot covers it.
      let seed = side * wide + side;
      for (let a = -side; a <= side; a++) for (let b = -side; b <= side; b++) {
        const at = (a + side) * wide + b + side, s0 = Math.floor(seed / wide) - side, s1 = seed % wide - side;
        if (open[at] && (!open[seed] || a * a + b * b < s0 * s0 + s1 * s1)) seed = at;
      }
      const next = [seed], spots = [];
      seen[seed] = 1;
      while (next.length) {
        const at = next.pop();
        if (!open[at]) continue;
        const a = Math.floor(at / wide), b = at % wide;
        spots.push([ox + (a - side) * HEAP_G, oz + (b - side) * HEAP_G]);
        for (const [u, v] of [[a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]]) if (u >= 0 && v >= 0 && u < wide && v < wide && !seen[u * wide + v]) { seen[u * wide + v] = 1; next.push(u * wide + v); }
      }
      let mx = 0, mz = 0;
      for (const [x, z] of spots) { mx += x / spots.length; mz += z / spots.length; }
      spots.sort((a, b) => Math.hypot(a[0] - mx, a[1] - mz) - Math.hypot(b[0] - mx, b[1] - mz));
      return Float32Array.from(spots.flat());
    });
  })());

  // Chip geometry: one cached mesh per colour, so each colour is one draw call. Built at room size; lite (Canvas 2D)
  // drops the spots and uses fewer sides.
  const geometry = M.cached(() => {
    // The printed value's glyphs, centred on the inlay a run of cells at a time, read from the chip's +z side, each cell
    // `px` across and its top at `y`.
    const numeral = (parts, d, px, y, color, emissive) => {
      const text = label(d), G = BL.signGlyphs.SIGN_GLYPHS;
      let cols = -1; for (const ch of text) cols += G[ch][0].length + 1;
      let x = -cols / 2;
      for (const ch of text) {
        const glyph = G[ch], w = glyph[0].length;
        for (let row = 0; row < 5; row++) for (let col = 0; col < w; col++) {
          if (glyph[row][col] !== "1" || col > 0 && glyph[row][col - 1] === "1") continue;
          let run = 1; while (col + run < w && glyph[row][col + run] === "1") run++;
          const x0 = (x + col) * px, z0 = (row - 2.5) * px;
          parts.push(M.box({ w: run * px, h: NUM_H, d: px, color, emissive, offset: { x: x0 + run * px / 2, y: y + NUM_H / 2, z: z0 + px / 2 } }));
        }
        x += w + 1;
      }
    };
    // The plaque: a black slab banded in gold with a gold frame, corner diamonds and its value, in metals that
    // catch the light; the visitor's own also mirrors the room as the hall's floor does (`gloss`).
    const plaque = lite => {
      const W = 2 * P.PLAQUE_HW, L = 2 * P.PLAQUE_HD, h = CHIP_H, y = h + 0.0002, GOLD = "#e6b53c", parts = [
        M.bevelBox({ w: W, h, d: L, color: COLORS[PLAQUE], offset: { x: 0, y: h / 2, z: 0 } }),
        M.box({ w: W * 1.004, h: h * 0.3, d: L * 1.006, color: GOLD, emissive: 0.3, offset: { x: 0, y: h / 2, z: 0 } })];
      const flat = (w, d, x, z) => parts.push(M.box({ w, h: NUM_H, d, color: GOLD, emissive: 0.4, offset: { x, y: y + NUM_H / 2, z } }));
      const fw = W * 0.9, fd = L * 0.84, t = 0.005;
      for (const s of [-1, 1]) { flat(fw, t, 0, s * (fd - t) / 2); flat(t, fd, s * (fw - t) / 2, 0); }
      if (!lite) {
        for (const a of [-1, 1]) for (const b of [-1, 1]) parts.push(M.moved(M.turnedY(M.box({ w: 0.009, h: NUM_H, d: 0.009, color: GOLD, emissive: 0.4, offset: { x: 0, y: y + NUM_H / 2, z: 0 } }), Math.PI / 4), a * W * 0.385, 0, b * L * 0.31));
        numeral(parts, PLAQUE, 0.0118, y, "#f7cf5a", 0.55);
      }
      const geo = M.merge(...parts); geo.castShadow = false;
      if (!lite) geo.tintedMetal = 0.5;
      return geo;
    };
    const make = lite => DENOMS.map((_, d) => {
      if (d === PLAQUE) return plaque(lite);
      const segments = lite ? 10 : d >= 5 ? 28 : 20, r = CHIP_R, h = CHIP_H, lip = h * 0.06, o = HIGH[d - 5];
      // The inlay stands lip proud of the body but within CHIP_H, so a chip GAP over it never cuts into it.
      if (o) {
        const inR = r * 0.6, g = o.glow, parts = [
          M.lathe({ segments, profile: [[0, 0], [r, 0], [r, h - lip], [r * 0.95, h - lip]], color: COLORS[d] }),
          M.lathe({ segments, profile: [[r * 0.95, h - lip], [r * 0.95, h - lip * 0.3], [r * 0.84, h - lip * 0.3], [r * 0.84, h - lip]], color: o.rim, emissive: g }),
          M.lathe({ segments, profile: [[r * 0.84, h - lip], [inR, h - lip]], color: COLORS[d] }),
          M.lathe({ segments, profile: [[inR, h - lip], [inR, h], [inR * 0.9, h]], color: o.rim, emissive: g }),
          M.lathe({ segments, profile: [[inR * 0.9, h], [0, h]], color: o.inlay })];
        if (!lite) {
          for (let k = 0; k < 8; k++) parts.push(M.turnedY(M.box({ w: r * 0.22, h: h * 0.84, d: SPOT_D, color: o.spot, emissive: g, offset: { x: 0, y: h * 0.5, z: r * Math.sqrt(1 - 0.11 * 0.11) - SPOT_D / 2 } }), k / 8 * Math.PI * 2));
          for (let k = 0; k < 12; k++) parts.push(M.turnedY(M.box({ w: r * 0.06, h: NUM_H, d: r * 0.1, color: o.pip, emissive: g, offset: { x: 0, y: h - lip + NUM_H / 2, z: r * 0.72 } }), (k + 0.5) / 12 * Math.PI * 2));
          let cols = -1; for (const ch of label(d)) cols += BL.signGlyphs.SIGN_GLYPHS[ch][0].length + 1;
          numeral(parts, d, Math.min(r * NUM_PX, inR * 1.5 / cols), h, o.ink, o.inkGlow);
        }
        const geo = M.merge(...parts); geo.castShadow = false;
        return geo;
      }
      const inR = r * 0.62;
      const parts = [M.lathe({ segments, profile: [[0, 0], [r, 0], [r, h - lip], [inR, h - lip]], color: COLORS[d] }),
        M.lathe({ segments, profile: [[inR, h - lip], [inR, h], [0, h]], color: INLAY[d] })];
      if (!lite) for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2;
        parts.push(M.turnedY(M.box({ w: r * 0.26, h: h * 0.8, d: SPOT_D, color: SPOTS[d], offset: { x: 0, y: h * 0.5, z: r * Math.sqrt(1 - 0.13 * 0.13) - SPOT_D / 2 } }), a));
      }
      if (!lite) numeral(parts, d, r * NUM_PX, h, INK[d], 0);
      const geo = M.merge(...parts); geo.castShadow = false;
      return geo;
    });
    return { full: make(false), lite: make(true) };
  });

  // The polish over the top plaque of a pile: a planar reflection, so one for the visitor's own pile alone (scene-poker.js).
  // In its node's xy plane facing +z, as the hall's floor's is.
  const gloss = M.cached(() => {
    const w = P.PLAQUE_HW * 0.985, d = P.PLAQUE_HD * 0.975;
    return { verts: [-w, -d, 0, w, -d, 0, w, d, 0, -w, d, 0], faces: [{ i: [0, 1, 2, 3], color: [0, 0, 0], emissive: 0 }], lines: [], castShadow: false, reflector: true, gloss: 1.3, trimReflectionInstances: true };
  });
  // Every seat's zone frame to table-local: (u, v) in zone q.
  const toX = (q, u, v) => q.x + Math.cos(q.yaw) * u + Math.sin(q.yaw) * v;
  const toZ = (q, u, v) => q.z - Math.sin(q.yaw) * u + Math.cos(q.yaw) * v;

  // The rules' numbers as bucket amounts (`out`, BUCKETS long), from one snapshot: each seat's stack, its bet in front
  // of it and the pot piles; returns how many pot piles there are. A bet in front is the round's bet, or, once the round
  // is over, a bet no one else matched (it goes back to its owner at the hand's end, as `settle` refunds it). The swept
  // pot splits into side pots at the levels of players all in for less than the most committed. At showdown the rules
  // have already paid every award into the stacks.
  const targets = (s, out) => {
    out.fill(0);
    // (bets left in by a seat gone mid-hand are in the pot with no seat of their own: they lie on the main pile)
    let most = 0, potN = 0, dead = s.result ? 0 : s.pot;
    if (dead) for (let j = 0; j < SEATS; j++) if (s.seats[j]) dead -= s.seats[j].totalBet;
    if (!(dead > 0)) dead = 0;
    for (let j = 0; j < SEATS; j++) {
      const p = s.seats[j]; if (!p) continue;
      out[j] = p.stack; dead += p.dead || 0;
      if (s.result) continue;
      let other = 0;
      for (let i = 0; i < SEATS; i++) if (i !== j && s.seats[i] && s.seats[i].totalBet - (s.seats[i].dead || 0) > other) other = s.seats[i].totalBet - (s.seats[i].dead || 0);
      const uncalled = p.totalBet - (p.dead || 0) - other; // a dead blind is never called, so never comes back
      out[BET + j] = uncalled > p.roundBet ? uncalled : p.roundBet;
      const committed = p.totalBet - (p.dead || 0) - out[BET + j];
      if (committed > most) most = committed;
    }
    if (s.result || most === 0 && !dead) return s.result ? 0 : potN;
    // Levels: every all-in contender's live commitment under the most, then the most; a dead blind (`dead`, which the
    // rules' `settle` keeps out of the levels) goes to the main pile.
    let level = 0;
    for (;;) {
      let next = most;
      for (let j = 0; j < SEATS; j++) {
        const p = s.seats[j]; if (!p || !p.inHand || p.folded || p.stack > 0) continue;
        const c = p.totalBet - (p.dead || 0) - out[BET + j];
        if (c > level && c < next) next = c;
      }
      let amount = level === 0 ? dead : 0;
      for (let j = 0; j < SEATS; j++) {
        const p = s.seats[j]; if (!p) continue;
        const c = p.totalBet - (p.dead || 0) - out[BET + j];
        amount += (c < next ? c : next) - (c < level ? c : level);
      }
      // A ninth level cannot happen at nine seats (the top level would have one contributor, uncalled); keep it whole.
      if (potN < POTS) out[POT + potN++] = amount; else out[POT + POTS - 1] += amount;
      level = next;
      if (level >= most) break;
    }
    return potN;
  };
  // The hand's end, first beat: the last bets swept into the result's pots (consecutive pots with the same winners as
  // one pile), an uncalled bet left in front of its owner, every stack as it was before the awards. `cur` is the bets as
  // they lie (a fold win keeps the winner's own bet in front). Writes each pile's award to each winner into `award`
  // (POTS x SEATS) and returns the number of piles.
  const settleInto = (s, cur, out, award) => {
    out.fill(0); award.fill(0);
    const res = s.result, refund = !res.revealed ? res.pots[0].winners[0] : -1, unit = R.chipOf(s.blinds ? s.blinds[0] : R.SMALL);
    let piles = 0, last = null;
    for (let j = 0; j < SEATS; j++) if (s.seats[j]) out[j] = s.seats[j].stack - res.awards[j];
    for (let p = 0; p < res.pots.length; p++) {
      const pot = res.pots[p], winners = pot.winners;
      if (pot.refund) { out[BET + winners[0]] += pot.amount; continue; }
      let same = !!last && last.length === winners.length;
      for (let n = 0; same && n < winners.length; n++) if (last[n] !== winners[n]) same = false;
      let k = piles - 1;
      if (!same && piles < POTS) { k = piles++; last = winners; }
      out[POT + k] += pot.amount;
      const share = Math.floor(pot.amount / winners.length / unit) * unit;
      // `settle` lists a pot's winners from left of the button: the odd chips go to the first, the table's smallest chip at a time.
      let left = pot.amount - share * winners.length;
      for (let n = 0; n < winners.length; n++) { const odd = left < unit ? left : unit; left -= odd; award[k * SEATS + winners[n]] += share + odd; }
    }
    if (refund >= 0) {
      const keep = Math.max(0, Math.min(cur[BET + refund], res.awards[refund]) - out[BET + refund]);
      out[BET + refund] += keep; out[POT] -= keep; award[refund] -= keep;
    }
    return piles;
  };

  // A flight's route: delay, its stagger a chip, the time it takes and its arc. A chip committed straight from a stack to
  // the pot stops in front of its seat first, as a bet does, then is swept with the rest. A sweep's chips all start
  // within SWEEP_SPREAD s. An all in is pushed by its sitter's arms (pokerTells' PUSH), its chips moving from PUSH_IN to
  // PUSH_OUT of that tell, and a sweep it sets off waits for it. Awards go one after another, AWARD_FROM after the hold,
  // each for AWARD_TIME, all within AWARD_ALL, so one dealer can push each in its turn.
  const PUSH = 0, SWEEP = 1, SPLIT = 2, AWARD = 3, BACK = 4, OTHER = 5;
  const ROUTE = [[0, 0.03, 0.38, 0.02], [0.55, 0.012, 0.55, 0.04], [0.2, 0.004, 0.45, 0.03], [0.1, 0.008, 0.85, 0.015], [0.2, 0.03, 0.45, 0.03], [0.1, 0.01, 0.5, 0.04]];
  const LEND = 10, SETTLE_HOLD = 1.25, SORT_LIFT = 0.06, SORT_FLY = 0.42, SORT_REST = 0.25, SORT_MOST = 5, SWEEP_TIME = 0.9, SWEEP_SPREAD = 0.25, PUSH_IN = 0.15, PUSH_OUT = 0.85, AWARD_FROM = 0.1, AWARD_TIME = 0.85, AWARD_ALL = 3;
  const REST = 1, MOVE = 2, SHRINK = 3, GROW = 4, FLIP = 5;
  // The one place the dealer's own gesture starts (poker-deal.js, #955), as the chips it moves do and for as long as they
  // move: "sweep" of the bets into the pot (seat -1, the pot's middle) or "push" of an award to seat `seat` (its winnings
  // pile), at (x, z) in the world. Nothing happens without it; the chips move by themselves either way.
  const dealerGesture = (table, kind, seat, x, z, seconds) => { BL.pokerDeal?.chipGesture?.(table, kind, seat, x, z, seconds); };

  // One table's chips. `root` is the table group the pool hangs from (table-local positions).
  // `deal`, the table's dealer (poker-deal.js) where it has one: a hand's awards wait until it shows the result.
  const createTable = (index, root, geos, deal) => {
    const holder = S.createNode(), heaps = HEAPS(); S.addChild(root, holder);
    const nodes = new Array(CAP), den = new Int8Array(CAP), bucket = new Int16Array(CAP).fill(-1), mode = new Uint8Array(CAP), sorted = new Uint8Array(CAP);
    // Chips in a sitter's hand (`lend`): seat + 1, else 0. They stay in their stack's bucket, at rest, out of its columns.
    const held = new Uint8Array(CAP);
    const ord = new Int32Array(CAP), place = new Int16Array(CAP).fill(-1);
    // Where a chip is (p), where it is going (q), where its flight started (s), its waypoint (v); w yaw, a and k tilt.
    const px = new Float32Array(CAP), py = new Float32Array(CAP), pz = new Float32Array(CAP), pw = new Float32Array(CAP), pa = new Float32Array(CAP), pk = new Float32Array(CAP);
    const qx = new Float32Array(CAP), qy = new Float32Array(CAP), qz = new Float32Array(CAP), qw = new Float32Array(CAP), qa = new Float32Array(CAP), qk = new Float32Array(CAP);
    const sx = new Float32Array(CAP), sy = new Float32Array(CAP), sz = new Float32Array(CAP), sw = new Float32Array(CAP), sa = new Float32Array(CAP), sk = new Float32Array(CAP);
    const vx = new Float32Array(CAP), vy = new Float32Array(CAP), vz = new Float32Array(CAP);
    const t0 = new Float64Array(CAP), d1 = new Float32Array(CAP), hold = new Float32Array(CAP), d2 = new Float32Array(CAP), arc = new Float32Array(CAP), slopeX = new Float32Array(CAP), slopeZ = new Float32Array(CAP), near = new Int16Array(CAP), via = new Uint8Array(CAP);
    const free = new Int16Array(CAP);
    let freeN = CAP;
    for (let c = 0; c < CAP; c++) {
      const n = S.createNode({ geometry: geos[0] }); n.visible = false; nodes[c] = n; S.addChild(holder, n);
      free[c] = CAP - 1 - c;
    }
    const cnt = new Int32Array(BUCKETS * N), want = new Int32Array(BUCKETS * N), amount = new Int32Array(BUCKETS), delta = new Int32Array(BUCKETS);
    // Chips by bucket (`list`, from `first[b]` for `size[b]`, each in arrival order), rebuilt by `gather`.
    const list = new Int16Array(CAP), first = new Int32Array(BUCKETS + 1), size = new Int32Array(BUCKETS), heap = new Int32Array(BUCKETS);
    // Each seat's stacks as they stand: how many (`cols`), each one's colour (`tag`, of MOST a seat) and the style they were
    // laid out for (`laid`); `tidy` says the seat's next layout sorts them afresh.
    const cols = new Uint8Array(SEATS), tag = new Int8Array(SEATS * MOST).fill(-1), laid = new Int8Array(SEATS).fill(-1), tidy = new Uint8Array(SEATS).fill(1), up = new Int32Array(MOST), tags = new Int8Array(MOST), stackOf = new Int32Array(MOST * N), has = new Int32Array(N), gone = new Uint8Array(CAP);
    const style = new Uint8Array(SEATS), loose = new Int32Array(SEATS), sortAt = new Float64Array(SEATS), sortGap = new Float32Array(SEATS), sortFrom = new Float64Array(SEATS).fill(-1), sortEnd = new Int32Array(SEATS);
    const flows = new Int32Array(3 * 96), comp = new Int32Array(N), change = new Int32Array(N), gotLoose = new Int32Array(SEATS), pile = new Int16Array(CAP);
    const stageAmount = new Int32Array(BUCKETS), stageAward = new Int32Array(POTS * SEATS), amounts = new Int32Array(BUCKETS);
    const colCount = new Int32Array(N), colSeen = new Int32Array(N), slotDen = new Int8Array(MOST * ROOM), slotChip = new Int16Array(MOST * ROOM);
    let nearN = 0;
    let step = 1, least = 1, clock = 0, seq = 0, rng = (index + 1) * 0x9e3779b1 >>> 0, potN = 0, dense = false, busy = 0, flowN = 0, used = 0, snapping = false;
    // Chips that have landed from a flight, ever: the table sounds (poker-hud.js) play the difference since they last looked.
    let flown = 0;
    let stagePending = false, stageAt = 0, stageHand = -1, stagePiles = 0;
    const stageIds = new Array(SEATS).fill(null);
    // The dealer's moves still to come, on the table's clock: the sweep's start and end (`sweepAt`, 0 for none), the
    // awards' starts, times and seats (`pushN` of them, `pushed` already given), each seat's last award landing, and the
    // movedN chips the flow being laid moves. `allIn[j]`: seat j's all in came with this snapshot; `anyIn`: any did.
    const sweepAt = new Float64Array(2), pushAt = new Float64Array(96), pushTime = new Float64Array(96), pushSeat = new Int8Array(96), landed = new Float64Array(SEATS), allIn = new Uint8Array(SEATS), moved = new Int16Array(CAP);
    let pushN = 0, pushed = 0, anyIn = false, movedN = 0;
    const point = (kind, seat, q, seconds) => {
      const m = root.world;
      dealerGesture(index, kind, seat, m[0] * q.x + m[8] * q.z + m[12], m[2] * q.x + m[10] * q.z + m[14], seconds);
    };
    const dropGestures = () => { sweepAt[0] = 0; pushN = pushed = 0; };
    // The table's own dice for where a chip lands in a pile: seeded by the table, never Math.random.
    const random = () => { rng = rng + 0x6d2b79f5 >>> 0; let t = rng; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const count = (b, d) => cnt[b * N + d];
    const valueOf = b => { let v = 0; for (let d = 0; d < N; d++) v += cnt[b * N + d] * DENOMS[d]; return v; };
    const release = c => {
      if (mode[c] && mode[c] !== REST) busy--;
      mode[c] = 0; held[c] = 0; bucket[c] = -1; nodes[c].visible = false; free[freeN++] = c; used--;
    };
    const take = () => {
      // Chips still on their way out give their nodes up at once before the pool runs dry.
      if (!freeN) for (let c = 0; c < CAP; c++) if (bucket[c] === -2) release(c);
      if (!freeN) throw new Error("Poker chips: the pool of " + CAP + " is spent");
      used++;
      return free[--freeN];
    };
    const write = (c, k, ky) => {
      const n = nodes[c];
      n.position.x = px[c]; n.position.y = py[c]; n.position.z = pz[c];
      n.rotation.y = pw[c]; n.rotation.x = pa[c]; n.rotation.z = pk[c];
      n.scale.x = n.scale.z = k; n.scale.y = ky;
    };
    const arrive = c => { px[c] = qx[c]; py[c] = qy[c]; pz[c] = qz[c]; pw[c] = qw[c]; pa[c] = qa[c]; pk[c] = qk[c]; nodes[c].geometry = geos[den[c]]; write(c, 1, 1); };
    // Starts chip c from where it is toward its target after `delay`, taking `dur`, arcing `lift` over the felt.
    const fly = (c, delay, dur, lift) => {
      if (mode[c] === FLIP) nodes[c].geometry = geos[den[c]];
      if (mode[c] === REST) busy++;
      mode[c] = MOVE; held[c] = 0;
      sx[c] = px[c]; sy[c] = py[c]; sz[c] = pz[c]; sw[c] = pw[c]; sa[c] = pa[c]; sk[c] = pk[c];
      t0[c] = clock + delay; d1[c] = 0; hold[c] = 0; d2[c] = dur; arc[c] = lift; via[c] = 0;
    };
    // The chip of colour d in bucket b to give up first: one from the winnings pile before a stacked one when `loosely`,
    // else the highest, so a column gives its top chip. One in the sitter's hand goes last.
    const pick = (b, d, loosely) => {
      let best = -1, bestY = -Infinity, bestLoose = -1;
      for (let c = 0; c < CAP; c++) {
        if (bucket[c] !== b || den[c] !== d) continue;
        const l = held[c] ? 0 : loosely && !sorted[c] ? 2 : 1;
        if (l > bestLoose || l === bestLoose && qy[c] > bestY) { best = c; bestY = qy[c]; bestLoose = l; }
      }
      return best;
    };
    const routeOf = (src, dst) => src < BET && dst >= BET && dst < POT ? PUSH : dst >= POT ? (src >= POT ? SPLIT : SWEEP)
      : src >= POT && dst < BET ? AWARD : src >= BET && src < POT && dst < BET ? BACK : OTHER;
    // Moves chip c to bucket dst along route r, the n-th chip of its flow. Winnings pushed to a stack land loose, to be sorted.
    const move = (c, dst, r, n, snap) => {
      const src = bucket[c];
      cnt[src * N + den[c]]--; cnt[dst * N + den[c]]++; bucket[c] = dst;
      sorted[c] = dst < BET && r === AWARD && den[c] !== PLAQUE ? 0 : 1;
      if (!sorted[c]) gotLoose[dst] += DENOMS[den[c]];
      ord[c] = ++seq; place[c] = -1;
      if (snap) return;
      const k = ROUTE[r];
      fly(c, k[0] + k[1] * n, k[2], k[3]);
      moved[movedN++] = c;
    };
    // Times the movedN chips a flow along route r from bucket src just moved, where an arm or the dealer moves them. `at`
    // is an award's flow (-1 for none): each award starts as the one before it ends.
    const timing = (src, r, at) => {
      const tell = BL.pokerTells ? BL.pokerTells.PUSH_TIME : 1, k = ROUTE[r], mine = src < BET && allIn[src];
      const from = PUSH_IN * tell, most = (PUSH_OUT - PUSH_IN) * tell, last = movedN > 1 ? movedN - 1 : 1;
      if (r === PUSH && mine) {
        const step = Math.min(k[1], most * 0.3 / last);
        for (let i = 0; i < movedN; i++) { const c = moved[i]; t0[c] = clock + from + step * i; d2[c] = most - step * (movedN - 1); }
      } else if (r === SWEEP) {
        const start = anyIn ? PUSH_OUT * tell + 0.05 : k[0], step = Math.min(k[1], SWEEP_SPREAD / last);
        for (let i = 0; i < movedN; i++) {
          const c = moved[i], leave = start + step * i;
          t0[c] = clock + leave;
          if (src >= BET) continue;
          // Committed straight from a stack to the pot: by way of the seat's bet spot, then swept with the rest.
          const q = Z.seats[src].bet, spread = Math.min(0.04, (mine ? most * 0.3 : 0.15) / last);
          via[c] = 1; vx[c] = q.x; vz[c] = q.z; vy[c] = FELT;
          const lead = (mine ? from : 0) + spread * i;
          d1[c] = mine ? most - spread * (movedN - 1) : 0.36;
          t0[c] = clock + lead; hold[c] = leave - lead - d1[c];
        }
        if (!sweepAt[0]) { sweepAt[0] = clock + start; sweepAt[1] = 0; }
        const end = clock + start + step * (movedN - 1) + k[2];
        if (end > sweepAt[1]) sweepAt[1] = end;
      } else if (r === AWARD && at >= 0) {
        const time = Math.min(AWARD_TIME, AWARD_ALL / flowN), start = clock + AWARD_FROM + time * pushN, step = Math.min(k[1], time * 0.25 / last), seat = flows[at * 3 + 1];
        for (let i = 0; i < movedN; i++) { const c = moved[i]; t0[c] = start + step * i; d2[c] = time - step * (movedN - 1); }
        pushAt[pushN] = start; pushTime[pushN] = time; pushSeat[pushN++] = seat;
        landed[seat] = start + time;
      }
    };
    // Breaks one chip of colour d in bucket b into chips of the next colour down, stacked where it is and carrying on as
    // it was; false, and nothing done, when the pool has no room to spare for them.
    const split = (b, d) => {
      const n = DENOMS[d] / DENOMS[d - 1], c = pick(b, d, false);
      if (freeN < SPARE + n) return false;
      if (mode[c] === FLIP || mode[c] === GROW) { mode[c] = REST; busy--; arrive(c); }
      den[c] = d - 1; nodes[c].geometry = geos[d - 1]; if (b < BET && sorted[c]) place[c] = -1;
      cnt[b * N + d]--; cnt[b * N + d - 1] += n;
      for (let i = 1; i < n; i++) {
        const e = take(), y = i * STEP;
        den[e] = d - 1; bucket[e] = b; sorted[e] = sorted[c]; ord[e] = ++seq; place[e] = -1; mode[e] = mode[c];
        px[e] = px[c]; py[e] = py[c] + y; pz[e] = pz[c]; pw[e] = pw[c]; pa[e] = pa[c]; pk[e] = pk[c];
        qx[e] = qx[c]; qy[e] = qy[c] + y; qz[e] = qz[c]; qw[e] = qw[c]; qa[e] = qa[c]; qk[e] = qk[c];
        if (mode[c] === MOVE) {
          busy++;
          sx[e] = sx[c]; sy[e] = sy[c] + y; sz[e] = sz[c]; sw[e] = sw[c]; sa[e] = sa[c]; sk[e] = sk[c];
          vx[e] = vx[c]; vy[e] = vy[c]; vz[e] = vz[c];
          t0[e] = t0[c]; d1[e] = d1[c]; hold[e] = hold[c]; d2[e] = d2[c]; arc[e] = arc[c]; via[e] = via[c];
        }
        nodes[e].geometry = geos[d - 1]; nodes[e].visible = true; write(e, 1, 1);
      }
      return true;
    };
    // One flow of value v from src to dst: first the chips src has too many of and dst too few, then any chip of a
    // colour dst lacks; what value is left is made up by change in place. An award (`at` 0 or more),
    // a sweep and a push carry the rest of their chips too, so every pot and every bet is seen to go where it goes, and
    // they change as they get there.
    const flow = (src, dst, v, snap, at) => {
      const r = routeOf(src, dst), all = at >= 0 || r === SWEEP || r === PUSH;
      movedN = 0;
      let n = 0;
      // A stack gives exactly the chips it means to (`stay`), whatever the bet makes of them.
      if (src < BET) for (let d = N - 1; d >= 0; d--) while (DENOMS[d] <= v && count(src, d) > want[src * N + d]) { move(pick(src, d, true), dst, r, n++, snap); v -= DENOMS[d]; }
      for (let pass = 0; pass < (all ? 3 : 2) && v > 0; pass++) for (let d = N - 1; d >= 0 && v > 0; d--) {
        while (DENOMS[d] <= v && (pass > 1 || count(dst, d) < want[dst * N + d]) && count(src, d) > (pass ? 0 : want[src * N + d])) {
          const c = pick(src, d, src < BET);
          move(c, dst, r, n++, snap); v -= DENOMS[d];
        }
      }
      // A share smaller than every chip its pile has left: one is broken into the next colour down, as often as it takes.
      while (all && !snap && v > 0) {
        let d = 0;
        while (d < N && !count(src, d)) d++;
        if (d === N) break;
        if (DENOMS[d] > v) { if (!split(src, d)) break; continue; }
        for (d = N - 1; DENOMS[d] > v || !count(src, d); d--);
        move(pick(src, d, false), dst, r, n++, snap); v -= DENOMS[d];
      }
      if (movedN) timing(src, r, at);
    };
    // A surplus chip still flying to bucket b finishes its flight, over the middle of where it was going, and shrinks there.
    const leave = (c, b) => {
      const q = b >= POT ? Z.pot : b >= BET ? Z.seats[b - BET].bet : sorted[c] ? Z.seats[b].stack : Z.seats[b].sort;
      bucket[c] = -2; qx[c] = q.x; qy[c] = FELT + c % 8 * STEP; qz[c] = q.z;
      // (one of a winner's lies spread out with the rest of the pile)
      if (b < BET && !sorted[c]) { const h = heaps[b], k = Math.floor(random() * Math.min(h.length / 2, 200)) * 2; qx[c] = h[k]; qz[c] = h[k + 1]; qy[c] = FELT + c % 3 * STEP; }
      qw[c] = pw[c]; qa[c] = qk[c] = 0;
    };
    // Change in place: in each bucket a surplus chip turns over into a colour the bucket lacks, the rest of the surplus
    // shrinks away, and only then does what is still missing grow.
    const exchange = snap => {
      for (let b = 0; b < BUCKETS; b++) for (let d = 0; d < N; d++) {
        while (count(b, d) > want[b * N + d]) {
          let c = pick(b, d, b < BET), e = -1;
          for (let k = 0; k < N; k++) if (count(b, k) < want[b * N + k]) { e = k; break; }
          cnt[b * N + d]--;
          // A chip in the sitter's hand stays there: it takes another's colour, and that one goes.
          if (e < 0 && held[c]) for (let x = 0; x < CAP; x++) if (bucket[x] === b && !held[x] && den[x] !== PLAQUE) { den[c] = den[x]; nodes[c].geometry = geos[den[c]]; c = x; break; }
          if (e >= 0) {
            cnt[b * N + e]++; den[c] = e; if (b < BET && sorted[c]) place[c] = -1;
            if (snap || mode[c] === GROW || held[c]) nodes[c].geometry = geos[e];
            else if (mode[c] === REST) { busy++; mode[c] = FLIP; t0[c] = clock; d2[c] = 0.28; }
          } else if (snap) release(c);
          else if (mode[c] === MOVE) leave(c, b);
          else { if (mode[c] === REST) busy++; mode[c] = SHRINK; held[c] = 0; bucket[c] = -2; t0[c] = clock; d2[c] = 0.25; }
        }
      }
      for (let b = 0; b < BUCKETS; b++) {
        // A winner's change lies in its winnings pile only as far as that is worth what was won; the rest stands in its stacks.
        let short = b < BET ? gotLoose[b] : 0;
        if (short) for (let c = 0; c < CAP; c++) if (bucket[c] === b && !sorted[c]) short -= DENOMS[den[c]];
        for (let d = 0; d < N; d++) while (count(b, d) < want[b * N + d]) {
          const c = take();
          den[c] = d; bucket[c] = b; cnt[b * N + d]++; ord[c] = ++seq; place[c] = -1; nodes[c].geometry = geos[d]; nodes[c].visible = true;
          sorted[c] = b < BET && d !== PLAQUE && short >= DENOMS[d] ? 0 : 1;
          if (!sorted[c]) short -= DENOMS[d];
          pw[c] = qw[c] = random() * Math.PI * 2;
          if (snap) mode[c] = REST;
          else { mode[c] = GROW; busy++; t0[c] = clock + 0.15; d2[c] = 0.25; write(c, 0, 0); }
        }
      }
    };

    // Every chip in a bucket, in arrival order, into `list`.
    const gather = () => {
      size.fill(0); loose.fill(0);
      for (let c = 0; c < CAP; c++) { const b = bucket[c]; if (b >= 0) { size[b]++; if (b < BET && !sorted[c]) loose[b]++; } }
      first[0] = 0;
      for (let b = 0; b < BUCKETS; b++) { first[b + 1] = first[b] + size[b]; heap[b] = first[b]; }
      for (let c = 0; c < CAP; c++) {
        const b = bucket[c]; if (b < 0) continue;
        let i = heap[b]++;
        while (i > first[b] && ord[list[i - 1]] > ord[c]) { list[i] = list[i - 1]; i--; }
        list[i] = c;
      }
    };
    // Sets chip c's target; a chip at rest whose target moved glides there.
    const target = (c, x, y, z, w, a, k) => {
      const moved = Math.abs(qx[c] - x) + Math.abs(qy[c] - y) + Math.abs(qz[c] - z) > 1e-5;
      qx[c] = x; qy[c] = y; qz[c] = z; qw[c] = w; qa[c] = a; qk[c] = k;
      if (!moved || snapping) return;
      if (mode[c] === REST) fly(c, 0, 0.22, 0);
      // One already on its way to a stack turns toward its new place from where it is.
      else if (mode[c] === MOVE && bucket[c] < BET && bucket[c] >= 0 && sorted[c] && !via[c] && clock > t0[c]) fly(c, 0, Math.max(0.12, t0[c] + d2[c] - clock), 0);
    };
    // The stack of seat j a chip of colour d goes on, by the stacks' heights `up`: the shortest of its colour, else an empty
    // one kept for no other colour it holds (`has`), else the front one the highest colours share; with one or two stacks, which mix colours, the shortest.
    const stackFor = (j, d) => {
      const n = cols[j], t = j * MOST, mixed = R.STYLE_STACKS[style[j]] < 3;
      let own = -1, open = -1, top = -1, short = 0, highest = true;
      for (let s = 0; s < n; s++) if (up[s] && tag[t + s] > d) highest = false;
      for (let s = 0; s < n; s++) {
        if (up[s] < up[short]) short = s;
        if (tag[t + s] === d && up[s] < TALL && (own < 0 || up[s] < up[own])) own = s;
        if (!up[s] && (tag[t + s] < 0 || !has[tag[t + s]]) && (open < 0 || highest)) open = s;
        if (up[s] && up[s] < TALL && (top < 0 || tag[t + s] >= tag[t + top])) top = s;
      }
      if (mixed) return short;
      if (own >= 0) return own;
      if (open >= 0) { tag[t + open] = d; return open; }
      return top >= 0 ? top : short;
    };
    // Seat j's stack. Chips stay in the stack they stand in, and a new one goes on the one it belongs on, in among its
    // values (low at the bottom), so little else moves as chips come and go. Only when the stacks are due a tidying (`tidy`) are they sorted afresh
    // (`arrange`): low colours first, laid out for the winnings still to come too. Then its winnings pile.
    const stackLayout = j => {
      const q = Z.seats[j].stack, a = first[j], n = size[j], t = j * MOST;
      let plaques = 0;
      slotChip.fill(-1);
      for (let d = 0; d < N; d++) has[d] = cnt[j * N + d];
      if (tidy[j]) {
        colCount.fill(0); slotDen.fill(-1);
        for (let i = a; i < a + n; i++) { const c = list[i]; if (den[c] !== PLAQUE) colCount[den[c]]++; }
        const chosen = R.STYLE_STACKS[style[j]];
        cols[j] = Math.max(arrange(colCount, chosen), chosen); laid[j] = style[j]; tidy[j] = 0;
        for (let s = 0; s < MOST; s++) tag[t + s] = -1;
        for (let g = 0, s = 0; g < GROUPS.n; g++) {
          const tall = GROUPS.tall[g], wide = GROUPS.cols[g], even = Math.floor(tall / wide);
          // (past two stacks, two of one colour differ by a chip or two, as a player's do)
          const lean = chosen < 3 || wide < 2 || even < 4 || even + 2 > TALL ? 0 : (j + g) % 2 ? -1 : 1;
          for (let k = 0, d = GROUPS.from[g]; k < wide; k++, s++) {
            tag[t + s] = d;
            for (let at = 0, h = even + (k < tall % wide ? 1 : 0) + (k === 0 ? lean : k === 1 ? -lean : 0); at < h; at++) {
              while (!colCount[d]) d++;
              colCount[d]--; slotDen[s * ROOM + at] = d;
            }
          }
        }
        for (let i = a; i < a + n; i++) {
          const c = list[i], k = -2 - place[c];
          if (!sorted[c] || den[c] === PLAQUE) continue;
          if (k >= 0 && slotDen[k] === den[c] && slotChip[k] < 0) slotChip[k] = c; else place[c] = -1;
        }
        colSeen.fill(0);
        for (let i = a; i < a + n; i++) {
          const c = list[i], d = den[c]; if (!sorted[c] || d === PLAQUE || place[c] !== -1) continue;
          let k = colSeen[d];
          while (slotDen[k] !== d || slotChip[k] >= 0) k++;
          slotChip[k] = c; colSeen[d] = k + 1;
        }
      } else for (let i = a; i < a + n; i++) { const c = list[i]; if (sorted[c] && den[c] !== PLAQUE && place[c] < -1) slotChip[-2 - place[c]] = c; }
      // Each stack closed up, then the new chips on top.
      for (let s = 0; s < MOST; s++) {
        up[s] = 0;
        for (let k = s * ROOM; k < (s + 1) * ROOM; k++) { const c = slotChip[k]; if (c < 0) continue; slotChip[k] = -1; const to = s * ROOM + up[s]++; slotChip[to] = c; place[c] = -2 - to; }
      }
      // (the plaques before the stack nearest the player's middle, just past the stacks' front row, as they stand now)
      const heap = Z.seats[j].plaques[cols[j] || 1];
      for (let i = a; i < a + n; i++) {
        const c = list[i], d = den[c]; if (!sorted[c]) continue;
        if (d === PLAQUE) { target(c, heap.x, FELT + plaques++ * STEP, heap.z, heap.yaw + Math.PI + ((c * 7) % 5 - 2) * 0.015, 0, 0); continue; }
        if (place[c] !== -1) continue;
        const s = stackFor(j, d), to = s * ROOM + up[s]++;
        slotChip[to] = c; place[c] = -2 - to;
      }
      // Each stack low values at the bottom and high ones on top: a chip that came in over a higher one goes in under it,
      // chips of one value keeping their order.
      for (let s = 0; s < cols[j]; s++) for (let k = s * ROOM + 1; k < s * ROOM + up[s]; k++) {
        const c = slotChip[k]; let i = k;
        for (; i > s * ROOM && den[slotChip[i - 1]] > den[c]; i--) { slotChip[i] = slotChip[i - 1]; place[slotChip[i]] = -2 - i; }
        slotChip[i] = c; place[c] = -2 - i;
      }
      // Chips in the sitter's hand keep their places, those over them standing lower meanwhile.
      const at = COLUMNS[cols[j]];
      for (let s = 0; s < cols[j]; s++) for (let k = 0, level = 0; k < up[s]; k++) {
        const c = slotChip[s * ROOM + k]; if (held[c]) continue;
        target(c, toX(q, at[s].side, at[s].fwd), FELT + level++ * STEP, toZ(q, at[s].side, at[s].fwd), pw[c], 0, 0);
      }
      messy(j, Z.seats[j].sort, 1, 0);
    };
    // Seat j's bet: one tidy pile in front of it, the low colours at the bottom, each chip a hair off true.
    const betLayout = j => {
      const b = BET + j, q = Z.seats[j].bet, a = first[b], n = size[b];
      let level = 0;
      // (its plaques lie under its chips)
      for (let i = a; i < a + n; i++) if (den[list[i]] === PLAQUE) target(list[i], q.x, FELT + level++ * STEP, q.z, q.yaw + Math.PI, 0, 0);
      for (let d = 0; d < PLAQUE; d++) for (let i = a; i < a + n; i++) {
        const c = list[i]; if (den[c] !== d) continue;
        const on = Math.floor(level / HEAP) * 2 * CHIP_R, up = level++ % HEAP;
        const u = (((c * 2654435761) >>> 0) / 4294967296 - 0.5) * 0.012, v = ((((c + 7) * 40503) & 1023) / 1023 - 0.5) * 0.012;
        target(c, toX(q, u, v + on), FELT + up * STEP, toZ(q, u, v + on), pw[c], 0, 0);
      }
    };
    // How high chip c's base must stand, its middle at (x, z) and its underside sloping by (gx, gz), to lie clear over the
    // felt and the `nearN` chips it overlaps (`near`). The clearance between two sloping discs is linear, so its least is
    // at the rim of one inside the other or where the rims cross.
    const restAt = (x, z, gx, gz) => {
      let y = FELT + GAP + CHIP_R * Math.sqrt(gx * gx + gz * gz);
      for (let e = 0; e < nearN; e++) {
        const o = near[e], ox = qx[o] - x, oz = qz[o] - z, ax = slopeX[o], az = slopeZ[o], d2 = ox * ox + oz * oz, d = Math.sqrt(d2);
        // Over the point (u, v) from c's middle: the other's top there less c's own slope.
        const base = qy[o] + CHIP_H * Math.sqrt(1 + ax * ax + az * az) + GAP - ax * ox - az * oz, dx = ax - gx, dz = az - gz, g = Math.sqrt(dx * dx + dz * dz);
        if (g > 1e-6) {
          const ex = dx / g * EDGE, ez = dz / g * EDGE;
          if ((ex - ox) * (ex - ox) + (ez - oz) * (ez - oz) <= EDGE * EDGE) y = Math.max(y, base + dx * ex + dz * ez);
          if ((ox + ex) * (ox + ex) + (oz + ez) * (oz + ez) <= EDGE * EDGE) y = Math.max(y, base + dx * (ox + ex) + dz * (oz + ez));
        } else y = Math.max(y, base);
        if (d > 1e-6) {
          const h = Math.sqrt(Math.max(0, EDGE * EDGE - d2 / 4)) / d, mx = ox / 2, mz = oz / 2;
          y = Math.max(y, base + dx * (mx - oz * h) + dz * (mz + ox * h), base + dx * (mx + oz * h) + dz * (mz - ox * h));
        }
      }
      return y;
    };
    // A splashed pile in the k-th of `shares` equal widths of zone q, from bucket b's chips not in a column: a chip new to
    // the pile takes the lowest of a few spots near the middle, the pile spreading as it holds more, then every chip
    // settles on those before it as low as it will lie, flat or leaning on a neighbour's edge.
    const messy = (b, q, shares, k) => {
      const key = b * 16 + shares, w = q.hw * 2 / shares, a = first[b], n = size[b];
      // A pot's plaques stand squared up to one side of its chips, turned a quarter (their narrow side across) where its
      // share is narrower than a plaque, so the plaques of up to POTS pots stand apart.
      let cu = -q.hw + (k + 0.5) * w, squared = 0;
      if (b >= POT) for (let i = a; i < a + n; i++) if (den[list[i]] === PLAQUE) squared++;
      if (squared) {
        const turned = w / 2 < P.PLAQUE_HW, half = turned ? P.PLAQUE_HD : P.PLAQUE_HW;
        const aside = Math.max(0, Math.min(0.24, w / 2 - half)), x = toX(q, cu - aside, 0), z = toZ(q, cu - aside, 0);
        for (let i = a, up = 0; i < a + n; i++) if (den[list[i]] === PLAQUE) target(list[i], x, FELT + up++ * STEP, z, q.yaw + Math.PI + (turned ? Math.PI / 2 : 0), 0, 0);
        cu += Math.min(aside, w / 2 - CHIP_R);
      }
      const spread = CHIP_R * 1.2 * Math.sqrt(n), ru = Math.min(w / 2 - CHIP_R, spread * 1.25), rv = Math.min(q.hd - CHIP_R, spread * 0.85);
      // Winnings spread over the seat's open felt, wider the more there are.
      const heapAt = b < BET ? heaps[b] : null, spots = heapAt ? Math.min(heapAt.length / 2, Math.ceil(Math.PI * (CHIP_R * 0.8 / HEAP_G) ** 2 * loose[b])) : 0;
      let m = 0;
      for (let i = a; i < a + n; i++) {
        const c = list[i]; if (b < BET ? sorted[c] : squared && den[c] === PLAQUE) continue;
        if (place[c] !== key) {
          place[c] = key; qw[c] = random() * Math.PI * 2;
          let best = Infinity, bx = 0, bz = 0;
          for (let t = 0; t < SPOT_TRIES; t++) {
            let f = Math.sqrt(random()), x, z;
            if (heapAt) { const k = Math.floor(f * f * spots) * 2; x = heapAt[k] + (random() - 0.5) * 0.006; z = heapAt[k + 1] + (random() - 0.5) * 0.006; }
            else { const turn = random() * Math.PI * 2, u = cu + ru * f * Math.cos(turn), v = rv * f * Math.sin(turn); x = toX(q, u, v); z = toZ(q, u, v); }
            let high = FELT;
            for (let e = 0; e < m; e++) { const o = pile[e], dx = qx[o] - x, dz = qz[o] - z; if (dx * dx + dz * dz < 4 * CHIP_R * CHIP_R && qy[o] + CHIP_H > high) high = qy[o] + CHIP_H; }
            const cost = (high - FELT) / CHIP_H + f * f * 0.45;
            if (cost < best) { best = cost; bx = x; bz = z; }
          }
          qx[c] = bx; qz[c] = bz;
        }
        const x = qx[c], z = qz[c];
        nearN = 0;
        for (let e = 0; e < m; e++) { const o = pile[e], dx = qx[o] - x, dz = qz[o] - z; if (dx * dx + dz * dz < 4 * EDGE * EDGE) near[nearN++] = o; }
        let gx = 0, gz = 0, y = restAt(x, z, 0, 0);
        if (nearN) for (let h = 0.16; h > 0.004; h /= 2) for (let more = 4; more > 0; more--) {
          let to = -1, low = y - 1e-6;
          for (let t = 0; t < 8; t++) {
            const ux = gx + h * Math.cos(t * Math.PI / 4), uz = gz + h * Math.sin(t * Math.PI / 4);
            if (ux * ux + uz * uz > LEAN * LEAN) continue;
            const at = restAt(x, z, ux, uz);
            if (at < low) { low = at; to = t; }
          }
          if (to < 0) break;
          gx += h * Math.cos(to * Math.PI / 4); gz += h * Math.sin(to * Math.PI / 4); y = low;
        }
        slopeX[c] = gx; slopeZ[c] = gz; pile[m++] = c;
        // The slope in the chip's own turned frame, as the node's rotation about x and z.
        const cw = Math.cos(qw[c]), sn = Math.sin(qw[c]), tilt = -Math.atan(gx * sn + gz * cw);
        target(c, x, y, z, qw[c], tilt, Math.atan((gx * cw - gz * sn) * Math.cos(tilt)));
      }
    };
    const layout = () => {
      gather();
      for (let j = 0; j < SEATS; j++) { stackLayout(j); betLayout(j); }
      const shares = potN > 1 ? potN : 1;
      for (let k = 0; k < POTS; k++) messy(POT + k, Z.pot, shares, k < shares ? k : shares - 1);
    };

    // Whether seat j's stacks can stand as composition `c`, of value v: enough chips, none too high or far over the rest.
    const stands = (j, c, v) => {
      const stacks = R.STYLE_STACKS[style[j]];
      let total = 0, high = 0, low = Infinity;
      for (let d = 0; d < PLAQUE; d++) total += c[d];
      if (total > FILLED || total < LEAST && v >= LEAST * least || total < 3 * stacks && v >= 3 * stacks * DENOMS[step > 1 ? 2 : 1] || arrange(c, stacks) > stacks || GROUPS.eased) return false;
      for (let g = 0; g < GROUPS.n; g++) { const h = GROUPS.tall[g] / GROUPS.cols[g]; if (h > high) high = h; if (h < low) low = h; }
      return high <= TALL && high - low <= UNEVEN;
    };
    // Whether the stacks seat j has standing can become composition `c`, the chips it lacks gone and the new ones on top: as
    // many stacks as it chose, none past TALL, and past two each one colour, the highest sharing the front one or two only
    // where there are more colours than stacks.
    const joins = (j, c) => {
      const t = j * MOST, n = cols[j], chosen = R.STYLE_STACKS[style[j]], mixed = chosen < 3;
      let colours = 0, total = 0, ok = true, stood = 0, sharing = 0;
      up.fill(0); colCount.fill(0); stackOf.fill(0); gone.fill(0);
      for (let e = 0; e < CAP; e++) if (bucket[e] === j && sorted[e] && place[e] < -1 && den[e] !== PLAQUE) { const s = Math.floor((-2 - place[e]) / ROOM); up[s]++; stackOf[s * N + den[e]]++; colCount[den[e]]++; }
      for (let s = 0; s < n; s++) tags[s] = tag[t + s];
      for (let d = 0; d < PLAQUE; d++) {
        has[d] = c[d];
        if (c[d]) colours++;
        total += c[d];
        // A bet takes the highest chips of the colour, as `pick` does.
        for (let k = colCount[d] - c[d]; k > 0; k--) {
          let e = -1;
          for (let x = 0; x < CAP; x++) if (bucket[x] === j && den[x] === d && sorted[x] && place[x] < -1 && !gone[x] && (e < 0 || held[x] < held[e] || held[x] === held[e] && qy[x] > qy[e])) e = x;
          const s = Math.floor((-2 - place[e]) / ROOM);
          gone[e] = 1; stackOf[s * N + d]--; up[s]--;
        }
      }
      for (let d = 0; d < PLAQUE && ok; d++) for (let k = c[d] - colCount[d]; k > 0 && ok; k--) {
        const s = stackFor(j, d);
        ok = up[s] < TALL && (mixed || tag[t + s] === d || colours > n && d > tag[t + s]);
        up[s]++; stackOf[s * N + d]++;
      }
      for (let s = 0; s < n && ok; s++) {
        let kinds = 0;
        for (let d = 0; d < PLAQUE; d++) if (stackOf[s * N + d]) kinds++;
        if (kinds) stood++;
        if (kinds > 1 && !mixed && ++sharing > (colours > n ? 2 : 0)) ok = false;
      }
      // Each stack is kept for its colour from here on, in whatever order the chips come.
      if (ok && stood >= Math.min(total, chosen)) return true;
      for (let s = 0; s < n; s++) tag[t + s] = tags[s];
      return false;
    };
    // Seat j's composition at value v that leaves the chips it has where they are: less the ones that pay a bet, biggest
    // first, a chip broken where they can't, or with the fewest more. False when its stacks would not stand so.
    const stay = (j, v, out) => {
      let r = v;
      for (let d = 0; d < N; d++) { out[d] = cnt[j * N + d]; r -= out[d] * DENOMS[d]; }
      if (r < 0) {
        r = -r;
        for (let d = N - 1; d >= 0; d--) { const k = Math.min(out[d], Math.floor(r / DENOMS[d])); out[d] -= k; r -= k * DENOMS[d]; }
        if (r) { let d = 0; while (!out[d] || DENOMS[d] < r) d++; out[d]--; r = DENOMS[d] - r; }
      }
      if (r) { greedy(r, change); for (let d = 0; d < N; d++) out[d] += change[d]; }
      return stands(j, out, v) && joins(j, out);
    };
    // A winner keeps the pot's chips as they came, or changed into the fewest, where its stacks stand so; else its stacks
    // are sorted afresh as the pile is pushed, before any of it is stacked.
    const welcome = j => {
      comp.fill(0); change.fill(0);
      for (let d = 0; d < N; d++) comp[d] = cnt[j * N + d];
      let ok = stands(j, comp, amount[j]) && joins(j, comp), won = 0;
      if (!ok) {
        for (let c = 0; c < CAP; c++) if (bucket[c] === j && !sorted[c]) { comp[den[c]]--; won += DENOMS[den[c]]; }
        greedy(won, change);
        for (let d = 0; d < N; d++) comp[d] += change[d];
        ok = stands(j, comp, amount[j]) && joins(j, comp);
      }
      if (ok && laid[j] === style[j] && valueOf(j) === amount[j]) { for (let d = 0; d < N; d++) want[j * N + d] = comp[d]; tidy[j] = 0; }
      else if (!tidy[j]) { fresh(j, amount[j]); for (let d = 0; d < N; d++) want[j * N + d] = comp[d]; }
    };
    // Seat j's stacks of value v sorted afresh, into `comp`.
    const fresh = (j, v) => {
      const stacks = R.STYLE_STACKS[style[j]];
      tidy[j] = 1;
      if (stacks > 2 && sort(v, stacks, step, least, comp)) return;
      compose(j, v, dense, comp, step); shorten(stacks, comp); fill(stacks, comp, step, least);
    };

    // One or two stacks, which mix colours, run from the lowest at the bottom to the highest on top: seat j's chips trade
    // colours where they lie, nothing moving, so the stacks hold its lowest and the winnings still to come its highest.
    const grade = j => {
      const a = first[j], n = size[j];
      colCount.fill(0); slotChip.fill(-1);
      for (let i = a; i < a + n; i++) { const c = list[i]; if (den[c] === PLAQUE) continue; colCount[den[c]]++; if (sorted[c]) slotChip[-2 - place[c]] = c; }
      let d = 0;
      const turn = c => {
        while (!colCount[d]) d++;
        colCount[d]--;
        if (den[c] === d) return;
        den[c] = d;
        if (mode[c] === REST && !held[c]) { busy++; mode[c] = FLIP; t0[c] = clock; d2[c] = 0.28; } else if (mode[c] !== FLIP) nodes[c].geometry = geos[d];
      };
      for (let k = 0; k < slotChip.length; k++) if (slotChip[k] >= 0) turn(slotChip[k]);
      for (let i = a; i < a + n; i++) if (!sorted[list[i]] && den[list[i]] !== PLAQUE) turn(list[i]);
    };

    // Brings the table's chips to `to` (BUCKETS amounts, `piles` pot piles), flowing the flowN explicit flows first.
    const reconcile = (to, piles, snap) => {
      let total = 0;
      for (let b = 0; b < BUCKETS; b++) total += to[b];
      if (total > MAX_TOTAL) throw new Error("Poker chips: a table of " + total + " is past the most the pool shows exactly (" + MAX_TOTAL + ")");
      dense = total > TOTAL; potN = piles; gotLoose.fill(0);
      if (snap) held.fill(0);
      for (let b = 0; b < BUCKETS; b++) {
        if (b >= BET) { compose(b, to[b], dense, comp, step); if (b < POT) shorten(1, comp, HEAP); }
        else if (snap || tidy[b] || laid[b] !== style[b] || !stay(b, to[b], comp)) fresh(b, to[b]);
        for (let d = 0; d < N; d++) want[b * N + d] = comp[d];
        delta[b] = to[b] - valueOf(b); amount[b] = to[b];
      }
      for (let f = 0; f < flowN; f++) { const a = flows[f * 3], b = flows[f * 3 + 1], v = flows[f * 3 + 2]; flow(a, b, v, snap, f); delta[a] += v; delta[b] -= v; }
      flowN = 0;
      // The flows the change implies, in order: pushes from stacks to bets, uncalled bets back, the sweep, chips
      // committed straight from a stack, pots to stacks, pots into each other, then anything left over.
      pair(0, SEATS, BET, POT, true, snap); pair(BET, POT, 0, SEATS, true, snap); pair(BET, POT, POT, BUCKETS, false, snap); pair(0, SEATS, POT, BUCKETS, false, snap);
      pair(POT, BUCKETS, 0, SEATS, false, snap); pair(POT, BUCKETS, POT, BUCKETS, false, snap); pair(BET, POT, 0, SEATS, false, snap); pair(0, SEATS, BET, POT, false, snap);
      pair(POT, BUCKETS, BET, POT, false, snap); pair(0, SEATS, 0, SEATS, false, snap);
      if (!snap) for (let j = 0; j < SEATS; j++) if (gotLoose[j]) welcome(j);
      exchange(snap);
      snapping = snap;
      layout();
      snapping = false;
      if (!snap) for (let j = 0; j < SEATS; j++) if (R.STYLE_STACKS[style[j]] < 3 && size[j]) grade(j);
      if (snap) for (let c = 0; c < CAP; c++) if (mode[c] === REST) arrive(c);
      for (let j = 0; j < SEATS; j++) if (gotLoose[j]) startSort(j, snap);
    };
    const pair = (a0, a1, b0, b1, same, snap) => {
      for (let a = a0; a < a1; a++) for (let b = b0; b < b1; b++) {
        if (same && a - a0 !== b - b0 || delta[a] >= 0 || delta[b] <= 0) continue;
        const v = -delta[a] < delta[b] ? -delta[a] : delta[b];
        flow(a, b, v, snap, -1); delta[a] += v; delta[b] -= v;
      }
    };
    // Seat j stacks its winnings once they have landed: one chip after another, every `sortGap`, each
    // on its way before the last has landed. A big pot takes longer.
    const startSort = (j, snap) => {
      if (!loose[j]) return;
      if (snap) {
        for (let c = 0; c < CAP; c++) if (bucket[c] === j && !sorted[c]) { sorted[c] = 1; ord[c] = ++seq; place[c] = -1; }
        tidy[j] = 1; gather(); snapping = true; stackLayout(j); snapping = false;
        for (let c = 0; c < CAP; c++) if (bucket[c] === j && mode[c] === REST) arrive(c);
        sortAt[j] = 0; return;
      }
      sortGap[j] = Math.min(SORT_MOST, 0.3 + 0.09 * loose[j]) / loose[j];
      if (!sortAt[j]) sortAt[j] = Math.max(clock + ROUTE[AWARD][0] + ROUTE[AWARD][2], landed[j]) + SORT_REST;
    };
    // One chip of seat j's pile onto its stack, its lowest colour first and the top one of that; false while none of
    // that colour is at rest.
    const sortStep = j => {
      let c = -1, low = N;
      for (let e = 0; e < CAP; e++) if (bucket[e] === j && !sorted[e] && den[e] < low) low = den[e];
      for (let e = 0; e < CAP; e++) if (bucket[e] === j && !sorted[e] && den[e] === low && mode[e] === REST && (c < 0 || qy[e] > qy[c])) c = e;
      if (c < 0) return false;
      sorted[c] = 1; ord[c] = ++seq; place[c] = -1;
      fly(c, 0, SORT_FLY, SORT_LIFT);
      gather(); stackLayout(j);
      return true;
    };

    // The rules' snapshot s for this table and the last one (`was`). `calm`: reduced motion, every change at once.
    const sync = (s, was, calm) => {
      step = R.unitOf(s.blinds ? s.blinds[0] : R.SMALL); least = R.chipOf(s.blinds ? s.blinds[0] : R.SMALL);
      if (stagePending && (s.hand !== stageHand || !s.result)) runStage(calm);
      let restyled = false;
      for (let j = 0; j < SEATS; j++) { const st = s.seats[j] ? s.seats[j].style : 0; if (st !== style[j]) { style[j] = st; restyled = true; } }
      if (stagePending) {
        // A newer snapshot of the same hand's end: the stage ends on its numbers, and no pile is pushed to a seat whose
        // player is gone. A seat left, taken or refilled during the hold changes what the felt must add up to, so the
        // stage runs at once, unless the dealer has still to show the result: then it waits for that as `update` does,
        // ending on the newest numbers.
        targets(s, stageAmount);
        let changed = false, was = 0, now = 0;
        for (let j = 0; j < SEATS; j++) if ((s.seats[j] ? s.seats[j].id : null) !== stageIds[j]) { changed = true; for (let k = 0; k < POTS; k++) stageAward[k * SEATS + j] = 0; }
        for (let b = 0; b < BUCKETS; b++) { was += amount[b]; now += stageAmount[b]; }
        if ((changed || was !== now) && (calm || !(deal && deal.beforeResult))) runStage(calm);
        else if (restyled) { for (let j = 0; j < SEATS; j++) if (laid[j] !== style[j]) tidy[j] = 1; layout(); }
        return;
      }
      const snap = calm || !was;
      // A new hand's chips are not the last hand's awards: a push still to come is dropped with it.
      if (snap || was.hand !== s.hand) dropGestures();
      anyIn = false;
      for (let j = 0; j < SEATS; j++) {
        const p = s.seats[j], o = was ? was.seats[j] : null;
        allIn[j] = !snap && p && p.lastAction === "All in" && !(o && was.hand === s.hand && o.lastAction === "All in") ? 1 : 0;
        if (allIn[j]) anyIn = true;
      }
      if (s.result && !snap && was.hand === s.hand && !was.result) {
        // The hand's end in two beats: the bets swept into the result's pots, then each pot pushed to its winners.
        stagePiles = settleInto(s, amount, amounts, stageAward);
        reconcile(amounts, stagePiles, false);
        targets(s, stageAmount);
        for (let j = 0; j < SEATS; j++) stageIds[j] = s.seats[j] ? s.seats[j].id : null;
        stagePending = true; stageAt = Math.max(clock + SETTLE_HOLD, sweepAt[0] ? sweepAt[1] : 0); stageHand = s.hand;
        return;
      }
      reconcile(amounts, targets(s, amounts), snap);
    };
    const runStage = calm => {
      stagePending = false; flowN = 0;
      dropGestures();
      for (let k = 0; k < stagePiles; k++) for (let j = 0; j < SEATS; j++) {
        const v = stageAward[k * SEATS + j]; if (v <= 0) continue;
        flows[flowN * 3] = POT + k; flows[flowN * 3 + 1] = j; flows[flowN * 3 + 2] = v; flowN++;
      }
      reconcile(stageAmount, 0, calm);
    };

    const smooth = u => u * u * (3 - 2 * u);
    const update = dt => {
      clock += dt;
      if (stagePending && clock >= stageAt && !(deal && deal.beforeResult)) runStage(false);
      if (sweepAt[0] && clock >= sweepAt[0]) { point("sweep", -1, Z.pot, sweepAt[1] - sweepAt[0]); sweepAt[0] = 0; }
      for (; pushed < pushN && clock >= pushAt[pushed]; pushed++) point("push", pushSeat[pushed], Z.seats[pushSeat[pushed]].sort, pushTime[pushed]);
      if (pushed === pushN) pushed = pushN = 0;
      for (let j = 0; j < SEATS; j++) if (sortAt[j] && clock >= sortAt[j]) {
        if (!loose[j]) { sortAt[j] = 0; continue; }
        if (sortFrom[j] < 0) sortFrom[j] = clock;
        sortAt[j] = sortStep(j) ? Math.max(sortAt[j] + sortGap[j], clock) : clock + 0.05;
      }
      if (!busy) return;
      for (let c = 0; c < CAP; c++) {
        const m = mode[c];
        if (m < MOVE) continue;
        const t = clock - t0[c];
        if (t < 0) continue;
        if (m !== MOVE) {
          const u = t / d2[c], e = u < 1 ? smooth(u) : 1;
          if (m === SHRINK) { if (u >= 1) release(c); else write(c, 1 - e, 1 - e); continue; }
          px[c] = qx[c]; py[c] = qy[c]; pz[c] = qz[c]; pw[c] = qw[c]; pa[c] = qa[c]; pk[c] = qk[c];
          // A growing chip swells where it lies; a flipping one turns over into its new colour.
          if (m === FLIP && u >= 0.5) nodes[c].geometry = geos[den[c]];
          if (u >= 1) { mode[c] = REST; busy--; write(c, 1, 1); }
          else if (m === GROW) write(c, e, e);
          else write(c, 1, Math.max(0.08, Math.abs(Math.cos(Math.PI * u))));
          continue;
        }
        // To the waypoint, a pause there, then on to the target, arcing over the felt.
        const leg = via[c] ? d1[c] : 0, wait = via[c] ? hold[c] : 0;
        let fx = sx[c], fy = sy[c], fz = sz[c];
        if (via[c]) {
          if (t < leg) {
            const u = smooth(t / leg);
            px[c] = fx + (vx[c] - fx) * u; pz[c] = fz + (vz[c] - fz) * u; py[c] = fy + (vy[c] - fy) * u + 0.02 * Math.sin(Math.PI * t / leg);
            write(c, 1, 1); continue;
          }
          px[c] = fx = vx[c]; py[c] = fy = vy[c]; pz[c] = fz = vz[c];
          if (t < leg + wait) { write(c, 1, 1); continue; }
        }
        const raw = (t - leg - wait) / d2[c];
        if (raw >= 1) {
          arrive(c); flown++;
          if (bucket[c] === -2) { mode[c] = SHRINK; t0[c] = clock; d2[c] = 0.25; } else { mode[c] = REST; busy--; }
          continue;
        }
        const u = smooth(raw);
        px[c] = fx + (qx[c] - fx) * u; py[c] = fy + (qy[c] - fy) * u + arc[c] * Math.sin(Math.PI * raw); pz[c] = fz + (qz[c] - fz) * u;
        pw[c] = sw[c] + (qw[c] - sw[c]) * u; pa[c] = sa[c] + (qa[c] - sa[c]) * u; pk[c] = sk[c] + (qk[c] - sk[c]) * u;
        write(c, 1, 1);
      }
    };
    // How far seat j's hands reach for its winnings pile while it stacks them, 0 to 1: sweeping back and forth, and home at
    // the end of a sweep once the pile is gone.
    const reach = j => {
      if (sortFrom[j] < 0) return 0;
      const t = (clock - sortFrom[j]) / SWEEP_TIME;
      if (!loose[j]) {
        if (!sortEnd[j]) sortEnd[j] = Math.ceil(t);
        if (t >= sortEnd[j]) { sortFrom[j] = -1; sortEnd[j] = 0; return 0; }
      } else sortEnd[j] = 0;
      return (1 - Math.cos(2 * Math.PI * t)) / 2;
    };
    // Lends seat j's sitter LEND chips off the tops of their columns to handle, written into `out` from `at`: half of each
    // of the two colours they hold most of, or as near as those have, and the next colours where the two fall short. False,
    // and none lent, while any of the stack is moving (its winnings on their way to it aside) or with fewer to lift. The rest stay in their
    // places, those over a chip lifted from under them in a mixed tower coming down.
    // (never a chip of a won pot still to be sorted, which `restOf` leaves out too)
    const restOf = new Int32Array(N);
    const topOf = (j, d) => { let top = -1; for (let c = 0; c < CAP; c++) if (bucket[c] === j && den[c] === d && sorted[c] && !held[c] && mode[c] === REST && (top < 0 || qy[c] > qy[top])) top = c; return top; };
    const lend = (j, out, at) => {
      let total = 0, most = 0, next = 0, n = 0;
      restOf.fill(0);
      for (let c = 0; c < CAP; c++) {
        if (bucket[c] !== j || !sorted[c] || den[c] === PLAQUE) continue;
        if (held[c]) return false;
        if (mode[c] !== REST) { if (!loose[j]) return false; continue; }
        restOf[den[c]]++; total++;
      }
      if (total < LEND) return false;
      for (let d = 0; d < N; d++) if (restOf[d] > most) { next = most; most = restOf[d]; } else if (restOf[d] > next) next = restOf[d];
      for (let want = LEND - Math.min(LEND / 2, next); n < LEND; want = LEND - n) {
        let d = 0;
        for (let k = 1; k < N; k++) if (restOf[k] > restOf[d]) d = k;
        for (let i = Math.min(want, restOf[d]); i > 0; i--) { const c = topOf(j, d); held[c] = j + 1; out[at + n++] = c; }
        restOf[d] = 0;
      }
      restack(j);
      return true;
    };
    // Seat j's columns as they now stand, at once.
    const restack = j => {
      gather(); snapping = true; stackLayout(j); snapping = false;
      for (let c = 0; c < CAP; c++) if (bucket[c] === j && mode[c] === REST && !held[c]) arrive(c);
    };
    // Whether chip c is still in seat j's hand: a bet takes it like any other.
    const holds = (j, c) => held[c] === j + 1;
    // Chip c in the hand, at (x, y, z), turned `yaw` and tipped `tilt`.
    const carry = (c, x, y, z, yaw, tilt) => { px[c] = x; py[c] = y; pz[c] = z; pw[c] = yaw; pa[c] = 0; pk[c] = tilt; write(c, 1, 1); };
    // The LEND chips in `out` from `at` back on top of their columns at once, those still in seat j's hand.
    const putBack = (j, out, at) => {
      let any = false;
      for (let i = at; i < at + LEND; i++) { const c = out[i]; if (holds(j, c)) { held[c] = 0; ord[c] = ++seq; any = true; } }
      if (any) restack(j);
    };
    // How many chips seat j's stack holds, its plaques aside.
    const chipsOf = j => { let n = 0; for (let d = 0; d < PLAQUE; d++) n += cnt[j * N + d]; return n; };
    // Every chip where it is going, at once: the hand's end run through, winnings sorted (reduced motion, or a check).
    const settle = () => {
      if (stagePending) runStage(true);
      dropGestures();
      if (held.some(h => h)) { held.fill(0); layout(); }
      for (let j = 0; j < SEATS; j++) if (loose[j]) startSort(j, true);
      for (let c = 0; c < CAP; c++) {
        if (bucket[c] === -2) { release(c); continue; }
        if (mode[c] === FLIP) nodes[c].geometry = geos[den[c]];
        if (mode[c] > REST) { mode[c] = REST; busy--; }
        if (mode[c] === REST) arrive(c);
      }
    };
    // The underside's slope in the table's plane, and how far it lifts or drops the rim, for the checks.
    const slopeOf = c => {
      const lx = Math.tan(qk[c]) / Math.cos(qa[c]), lz = -Math.tan(qa[c]), cw = Math.cos(qw[c]), sn = Math.sin(qw[c]);
      return { gx: lx * cw + lz * sn, gz: lz * cw - lx * sn, tilt: CHIP_R * Math.hypot(lx, lz) };
    };
    return {
      sync, update, reach, settle, lend, holds, carry, putBack, chipsOf,
      value: valueOf,
      // Where seat j's plaques pile, by the stacks it stands in now (pokerModels.ZONES.seats[j].plaques).
      plaqueZone: j => Z.seats[j].plaques[cols[j] || 1],
      // How many plaques seat j's pile holds, 0 while any of them is on its way.
      plaques: j => { const n = cnt[j * N + PLAQUE]; if (n && busy) for (let c = 0; c < CAP; c++) if (bucket[c] === j && den[c] === PLAQUE && mode[c] !== REST) return 0; return n; },
      counts: (b, out) => { for (let d = 0; d < N; d++) out[d] = cnt[b * N + d]; return out; },
      // A chip's bucket, colour, resting place and turn, for the checks; null for a free one.
      chip: c => bucket[c] >= 0 ? { bucket: bucket[c], den: den[c], sorted: !!sorted[c], x: qx[c], y: qy[c], z: qz[c], yaw: qw[c], ...slopeOf(c) } : null,
      dispose: () => S.removeChild(root, holder),
      get used() { return used; }, get busy() { return busy; }, get landed() { return flown; }, get potN() { return potN; }, get dense() { return dense; }, get stagePending() { return stagePending; }, get loose() { return loose; }, holder
    };
  };
  /** The room's chips: one table of chips for each of `tables` (the room's table views), on the lite set for Canvas 2D. */
  const create = (tables, lite = false) => {
    const geos = lite ? geometry().lite : geometry().full;
    const list = tables.map((t, i) => createTable(i, t.root, geos, t.deal));
    return {
      tables: list,
      sync: (i, s, was, calm) => list[i].sync(s, was, calm),
      update: dt => { for (let i = 0; i < list.length; i++) list[i].update(dt); },
      reach: (i, j) => list[i].reach(j),
      settle: () => { for (const t of list) t.settle(); },
      liveGeometry: set => { for (const g of geos) set.add(g); },
      stats: () => { let used = 0, busy = 0; for (const t of list) { used += t.used; busy += t.busy; } return { used, busy, cap: CAP * list.length }; },
      dispose: () => { for (const t of list) t.dispose(); list.length = 0; }
    };
  };
  BL.pokerChips = Object.freeze({ DENOMS, COLORS, CHIP_H, GAP, FELT, STEP, BET, POT, POTS, BUCKETS, TOTAL, CAP, MAX_TOTAL, PLAQUE, TALL, FULL, LEAST, FILLED, HEAPS, fill, sort, arrange, GROUPS, shorten, LEND, SPREAD_LOW, GREEDY_LOW, DENSE_MOST, FEW,
    spread, greedy, stacked, compose, targets, settleInto, geometry, gloss, create });
})();
