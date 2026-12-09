// Eight tables in two banks of four, with a central promenade and circulation outside every seat.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene;
  const REAR_WALL_Z = 36.5;
  const PORTAL_Z = REAR_WALL_Z - BL.bifrostModels.MIRROR_Z - 0.05;
  const EXIT_Z = PORTAL_Z + BL.bifrostModels.MIRROR_Z;
  // Every figure in the room is drawn at the game's scale 1: an Ooga of the roster's middle height (1.04) stands 1.625 m,
  // its hip (the leg's pivot, the root) 0.455 m up, the shin folding when the thigh swings forward to sit. The tables and
  // chairs are built for that body: the felt at FELT_Y and the padded rail's top at RAIL_TOP, the chair's seat at
  // SEAT_TOP. A seated figure's root stands at `sitY(height)`: SIT_HIP of its height over the seat, where its legs at
  // the sitting pose's -1.35 just clear the cushion back to the seat's front edge, so they overhang it like lower legs.
  // The dealers and every other clanker in the room stand at DEALER_SCALE, full size: clankers.js's `SCALE`, 1, as on the island.
  const FELT_Y = 0.78, RAIL_TOP = 0.915, SEAT_TOP = 0.47, SIT_HIP = 0.155, DEALER_SCALE = 1;
  const sitY = height => SEAT_TOP + SIT_HIP * height;
  // The cards, chips and dealer button are drawn at CARD_K of their built size, sized for an Ooga's hands: a card
  // CARD_W by CARD_L (0.27 by 0.378 m), a chip CHIP_R round (0.153 m across). The board's five cards lie BOARD_GAP (a
  // centimetre) apart, the way a dealer lays them, so they read as five but run only 1.39 m end to end.
  const CARD_K = 0.45, CARD_W = 0.6 * CARD_K, CARD_L = 0.84 * CARD_K, CHIP_R = 0.17 * CARD_K, BOARD_GAP = 0.01, BOARD_PITCH = CARD_W + BOARD_GAP;
  // Each table drawn at Ooga scale in plan: every radius of the old table (felt 4.38 by 2.8, the rail's inner edge 4.55
  // by 2.95, inlay 4.02 by 2.44, the pedestal) times TABLE_K. The padded rail's tube (0.22 across) and the overhangs past
  // it stay their own size, an Ooga's forearm: the rail's middle 0.11 m out from its inner edge, the stone top reaching
  // 0.09 m past that middle and the walk block 0.19 m. TABLE_K is sized from the felt's zones (ZONES, below): the
  // smallest table, in steps of 0.005, whose felt holds every seat's hole cards, chips, bet, button and sorting pile and the
  // middle's board, pot and side pots and the dealer's deck and burn pile, every zone ZONE_EDGE inside the felt's edge
  // and ZONE_GAP from every other zone (the unit tier holds the room to that).
  const TABLE_K = 0.61;
  const FELT_A = 4.38 * TABLE_K, FELT_B = 2.8 * TABLE_K, RAIL_A = 4.55 * TABLE_K + 0.11, RAIL_B = 2.95 * TABLE_K + 0.11;
  const TOP_A = RAIL_A + 0.09, TOP_B = RAIL_B + 0.09, WALK_A = RAIL_A + 0.19, WALK_B = RAIL_B + 0.19;
  // Nine seats, spread evenly by distance round ZONE_RING (1 m inside the felt's edge, the middle of a seat's zones) over
  // the arc the old layout gave them, the 1.1 radians left over the dealer's, so every seat's zones have the same room on
  // the felt however the ellipse curves (spread round the chairs' ring instead, the zones at the table's ends crowd).
  const ZONE_RING = 1, SEAT_SPAN = Math.PI * 2 - 1.1;
  const seatAngles = (() => {
    const A = FELT_A - ZONE_RING, B = FELT_B - ZONE_RING, N = 2048, a0 = -Math.PI / 2 + 0.55, cum = new Float64Array(N + 1), out = [];
    for (let i = 1; i <= N; i++) { const t0 = a0 + SEAT_SPAN * (i - 1) / N, t1 = a0 + SEAT_SPAN * i / N; cum[i] = cum[i - 1] + Math.hypot(A * (Math.cos(t1) - Math.cos(t0)), B * (Math.sin(t1) - Math.sin(t0))); }
    for (let j = 0, i = 0; j < 9; j++) {
      const want = cum[N] * j / 8;
      while (i < N - 1 && cum[i + 1] < want) i++;
      out.push(a0 + SEAT_SPAN * (i + (want - cum[i]) / (cum[i + 1] - cum[i])) / N);
    }
    return out;
  })();
  // Each chair stands square to the rail's outer edge (EDGE_A by EDGE_B) at its seat's angle, its centre CHAIR_TUCK,
  // CHAIR_SEATED or CHAIR_OUT out from that edge along the edge's normal (the seat's front piping is 0.27 m ahead of the
  // centre). An empty chair is pushed fully in, the seat's front 5 cm under the rail's edge. A seated Ooga's chair stands
  // where every roster Ooga, seated on it as far back as its own legs allow (`seatFwd`), clears the rail, the stone top
  // and the pedestal, its knees and shins in under the table's edge (the unit tier measures every roster Ooga at every
  // seat; the widest, timechainb, sets it). A chair is drawn out to CHAIR_OUT for an Ooga to sit down or stand up.
  // HIP_FWD is a middle-height Ooga's `seatFwd`, for what is laid out once (the seats' `hipX`, the sweat beads).
  const EDGE_A = RAIL_A + 0.11, EDGE_B = RAIL_B + 0.11;
  const CHAIR_TUCK = 0.22, CHAIR_SEATED = 0.52, CHAIR_OUT = 0.7, HIP_FWD = 0.1;
  // A seated Ooga sits back on the cushion, its hip as near the chair's back as lets its shins hang clear of the seat's
  // front (SEAT_FRONT ahead of the chair's centre, SEAT_HALF either side), with 1 cm to spare: the short-legged sit
  // forward, the long-legged back. A belly that would come within a centimetre of the stone top (its underside
  // STONE_UNDER, by the lathe's radius) at any seat takes that spare back a millimetre at a time. Measured once a
  // figure, sitting, from its own legs and body.
  const SEAT_FRONT = 0.27, SEAT_HALF = 0.39, STONE_UNDER = [[0, 0.52], [0.8, 0.52], [0.9, 0.7], [1, 0.7]];
  const undersideAt = r => {
    for (let k = 1; k < STONE_UNDER.length; k++) if (r <= STONE_UNDER[k][0]) { const a = STONE_UNDER[k - 1], b = STONE_UNDER[k]; return a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0]); }
    return Infinity;
  };
  const bellyHits = (pts, fwd) => {
    for (const s of SEATS) {
      const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), hx = s.x - s.nx * fwd, hz = s.z - s.nz * fwd;
      for (let i = 0; i < pts.length; i += 3) {
        const y = pts[i + 1];
        if (y >= FELT_Y - 0.01) continue;
        const x = hx + pts[i] * cy + pts[i + 2] * sy, z = hz - pts[i] * sy + pts[i + 2] * cy, r = Math.hypot(x / TOP_A, z / TOP_B);
        if (r < 1 && y > undersideAt(r) + 0.01) return true;
      }
    }
    return false;
  };
  const seatFwd = cave => {
    if (cave.seatFwd !== undefined) return cave.seatFwd;
    // Measured in the sitting pose at the origin, whatever the figure is doing, and put back as it was.
    const r = cave.root, p = cave.parts, x = r.position.x, y = r.position.y, z = r.position.z, yaw = r.rotation.y, q = r.quaternion;
    const legs = [p.legL, p.legR].filter(Boolean), limbs = [p.legL, p.legR, p.armL, p.armR].filter(Boolean), held = limbs.map(l => [l.geometry, l.rotation.x]);
    sitPose(cave);
    r.position.x = r.position.z = 0; r.position.y = sitY(cave.traits.height); r.rotation.y = 0; r.quaternion = null;
    S.updateWorld(r, null);
    let back = Infinity;
    const body = [], skip = new Set(limbs);
    S.traverseVisible(r, n => {
      const v = n.geometry && (n.geometry.verts || BL.compactGeometry?.storageOf(n.geometry)?.verts);
      if (!v) return;
      for (let q = n; q; q = q.parent) if (skip.has(q)) return;
      const m = n.world;
      for (let i = 0; i < v.length; i += 3) body.push(m[0] * v[i] + m[4] * v[i + 1] + m[8] * v[i + 2] + m[12], m[1] * v[i] + m[5] * v[i + 1] + m[9] * v[i + 2] + m[13], m[2] * v[i] + m[6] * v[i + 1] + m[10] * v[i + 2] + m[14]);
    });
    for (const leg of legs) S.traverseVisible(leg, n => {
      const v = n.geometry && (n.geometry.verts || BL.compactGeometry?.storageOf(n.geometry)?.verts);
      if (!v) return;
      const m = n.world;
      for (let i = 0; i < v.length; i += 3) {
        const lx = m[0] * v[i] + m[4] * v[i + 1] + m[8] * v[i + 2] + m[12], ly = m[1] * v[i] + m[5] * v[i + 1] + m[9] * v[i + 2] + m[13];
        if (ly < SEAT_TOP - 1e-3 && Math.abs(lx) <= SEAT_HALF) back = Math.min(back, m[2] * v[i] + m[6] * v[i + 1] + m[10] * v[i + 2] + m[14]);
      }
    });
    r.position.x = x; r.position.y = y; r.position.z = z; r.rotation.y = yaw; r.quaternion = q;
    limbs.forEach((l, k) => { l.geometry = held[k][0]; l.rotation.x = held[k][1]; });
    S.updateWorld(r, null);
    const least = SEAT_FRONT - back;
    let fwd = Math.min(0.2, Math.max(0.02, least + 0.01));
    while (fwd - 0.001 >= least && bellyHits(body, fwd)) fwd -= 0.001;
    return cave.seatFwd = fwd;
  };
  // A seat's chair: `x`, `z` and the hip `hipX`, `hipZ` where it stands seated, `tuckX`, `tuckZ` pushed in, `outX`,
  // `outZ` drawn out, `edgeX`, `edgeZ` the rail's edge it moves square to and `nx`, `nz` its outward normal there.
  const SEATS = seatAngles.map(a => {
    let nx = Math.cos(a) / EDGE_A, nz = Math.sin(a) / EDGE_B;
    const l = Math.hypot(nx, nz), edgeX = EDGE_A * Math.cos(a), edgeZ = EDGE_B * Math.sin(a);
    nx /= l; nz /= l;
    const x = edgeX + nx * CHAIR_SEATED, z = edgeZ + nz * CHAIR_SEATED;
    return { x, z, yaw: Math.atan2(-nx, -nz), hipX: x - nx * HIP_FWD, hipZ: z - nz * HIP_FWD,
      tuckX: edgeX + nx * CHAIR_TUCK, tuckZ: edgeZ + nz * CHAIR_TUCK, outX: edgeX + nx * CHAIR_OUT, outZ: edgeZ + nz * CHAIR_OUT, edgeX, edgeZ, nx, nz };
  });
  // Enclose the full chair ring, every chair drawn out, and the rail before testing the swept body against either.
  const CHAIR_RADIUS = 0.53;
  const TABLE_HX = Math.max(WALK_A, ...SEATS.map(s => Math.abs(s.outX) + CHAIR_RADIUS)), TABLE_HZ = Math.max(WALK_B, ...SEATS.map(s => Math.abs(s.outZ) + CHAIR_RADIUS));
  // The felt's zones, in the table's frame, each `{ x, z, yaw, hw, hd }`: a rectangle hw either side along its side axis
  // (cos yaw, -sin yaw) and hd either way along its forward axis (sin yaw, cos yaw), which for a seat's zones is its
  // Ooga's facing line, from the rail toward the middle, the side axis to the Ooga's left. What lies in a zone stays in
  // it, however messy or high it piles: cards and chips scatter only inside their zone and pile higher rather than
  // spread past its edge, and a pot pushed to a winner crosses into that one seat's zones only as it is pushed. A
  // seat's (`ZONES.seats[j]`), laid from its seated Ooga's posed hands (the unit tier measures every roster Ooga's at
  // every seat): `cards` (its two hole cards between the arms, at `hole[0]` and `hole[1]`, the first lifted over the
  // second, as near the felt's edge as the pair's footprint allows), `stack` (its chips, in front of its left hand, in
  // any of the stacking styles of `ZONES.styles`), `bet` (its bet, just beyond its cards on its facing line),
  // `button` (the dealer button when the seat deals, beside its bet), `allIn` (where an ALL IN marker lies: the
  // button's place, or beside it on the button's seat) and `sort` (a pot pushed to it, beyond its
  // chips, while it sorts it onto them). The middle's: `board` (its five `slots`, BOARD_GAP apart), `pot` (the pot and
  // every side pot), `deck` (the dealer's deck in hand, over the felt at its rail) and `burn` (every burn and every
  // folded hand in one pile).
  // Their footprints, half-widths along the side axis and half-depths along the forward one. The hole pair: two cards
  // HOLE_OFF either side of its middle. The chips: the widest stacking style, six stacks in two rows.
  // A seat's own zones stand ZONE_OWN apart. The chips' back edge stands at least HAND_IN in from the felt's edge on the
  // facing line, past the farthest any roster Ooga's posed fingers reach in over the felt (about 12.4 cm, the tallest's; the unit
  // tier measures every one at every seat) with a few centimetres more, so the chips stand plainly in front of the hand.
  // The gold betting line (`ZONES.line`, the pinstripe's oval) runs LINE_CLEAR past every seat's cards and chips, so
  // they lie well behind it, and every button and bet lies LINE_CLEAR past its inner stripe (LINE_INNER of the oval), in front of
  // it. Each seat's chips stand square to the felt's edge nearest them, not to the seat's facing line.
  const HOLE_OFF = 0.26 * CARD_K, PAIR_HW = HOLE_OFF + CARD_W / 2, PAIR_HD = CARD_L / 2, CHIP_D = 2 * CHIP_R;
  // A 100K plaque, half its width and depth.
  const PLAQUE_HW = 0.126, PLAQUE_HD = 0.078;
  const STACK_HW = 1.5 * CHIP_D, STACK_HD = CHIP_D;
  const HAND_IN = 0.15, BET_HW = 0.09, BET_HD = 0.1, BUTTON_H = 0.08, SORT_HW = 0.14, SORT_HD = 0.12, ZONE_OWN = 0.02, LINE_CLEAR = 0.035, LINE_INNER = 0.952, PIVOT_U = 0.6, PIVOT_V = 0.1, MAX_TURN = 0.3;
  // The stacking styles, by `pokerRules.STYLE_STACKS`: one to six stacks, each style its columns' middles `{ side, fwd }`
  // from the `stack` zone's, along the side axis (to the Ooga's left) and toward the middle, in the order the chips fill
  // them, low values first: the row nearest the player from the hole cards out, then the row toward the middle.
  // Neighbours touch. Up to three stand in one row, four and six in a square of two rows, and five with the far two set
  // in the near three's hollows.
  const STYLES = (() => {
    const D = CHIP_D, near = -CHIP_D / 2, far = CHIP_D / 2, nested = near + D * Math.sqrt(3) / 2;
    const row = (n, fwd, from = -D) => Array.from({ length: n }, (_, i) => Object.freeze({ side: from + i * D, fwd }));
    const stacks = [row(1, near), row(2, near), row(3, near), [...row(2, near), ...row(2, far)], [...row(3, near), ...row(2, nested, -D / 2)], [...row(3, near), ...row(3, far)]];
    return Object.freeze(BL.pokerRules.STYLE_STACKS.map(n => Object.freeze(stacks[n - 1])));
  })();
  const ZONE_EDGE = 0.03, ZONE_GAP = 0.03, BOARD_Z = -0.1;
  const ZONES = (() => {
    const corners = (x, z, yaw, hw, hd, f) => {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) if (!f(x + c * a * hw + s * b * hd, z - s * a * hw + c * b * hd)) return false;
      return true;
    };
    const onFeltEdge = (x, z) => (x / (FELT_A - ZONE_EDGE)) ** 2 + (z / (FELT_B - ZONE_EDGE)) ** 2 <= 1;
    const zone = (x, z, yaw, hw, hd) => Object.freeze({ x, z, yaw, hw, hd });
    // A seat's zones lie in its Ooga's own frame: square to the rail's edge at the seat, as its chair and the seated Ooga
    // are (`yaw` the seat's, the forward axis the Ooga's facing line and the side axis its left), from where that line
    // crosses the felt's edge.
    const near = SEATS.map(st => {
      const yaw = st.yaw, nx = Math.sin(yaw), nz = Math.cos(yaw), sx = Math.cos(yaw), sz = -Math.sin(yaw);
      // The facing line meets the felt's edge `cross` in from the rail's outer edge.
      const qa = (nx / FELT_A) ** 2 + (nz / FELT_B) ** 2, qb = 2 * (st.edgeX * nx / FELT_A ** 2 + st.edgeZ * nz / FELT_B ** 2), qc = (st.edgeX / FELT_A) ** 2 + (st.edgeZ / FELT_B) ** 2 - 1;
      const cross = (-qb - Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa), ex = st.edgeX + nx * cross, ez = st.edgeZ + nz * cross;
      // A zone u in from the felt's edge along the facing line and v to the Ooga's left, moved in until its corners
      // clear the edge's margin.
      const at = (u, v, hw, hd) => {
        while (!corners(ex + nx * u + sx * v, ez + nz * u + sz * v, yaw, hw, hd, onFeltEdge)) u += 0.0025;
        return zone(ex + nx * u + sx * v, ez + nz * u + sz * v, yaw, hw, hd);
      };
      const depth = q => (q.x - ex) * nx + (q.z - ez) * nz;
      // A zone's four corners, and the gap between two zones (negative where they overlap): the widest separation along
      // either's edge normals.
      const quad = q => { const c = Math.cos(q.yaw), sn = Math.sin(q.yaw); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [q.x + c * a * q.hw + sn * b * q.hd, q.z - sn * a * q.hw + c * b * q.hd]); };
      const gap = (A, B) => {
        const pa = quad(A), pb = quad(B); let best = -Infinity;
        for (const pl of [pa, pb]) for (let i = 0; i < 4; i++) {
          const p0 = pl[i], p1 = pl[(i + 1) % 4], gx = p1[1] - p0[1], gz = p0[0] - p1[0], l = Math.hypot(gx, gz);
          let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
          for (const p of pa) { const d = (p[0] * gx + p[1] * gz) / l; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
          for (const p of pb) { const d = (p[0] * gx + p[1] * gz) / l; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
          best = Math.max(best, b0 - a1, a0 - b1);
        }
        return best;
      };
      // The chips turned square to the felt's edge nearest them (the oval's normal, inward; at the table's ends, where
      // the edge curves furthest from the seat's own line, at most MAX_TURN), about where the left hand
      // rests (PIVOT_U of their half width toward the cards, PIVOT_V behind their back edge), so it stays before them; then
      // moved in along their normal and along their side away from the cards until their corners keep to the felt and
      // they stand ZONE_OWN clear of the cards.
      const square = (q, away) => {
        const edge = Math.atan2(-q.x / FELT_A ** 2, -q.z / FELT_B ** 2), turn = Math.atan2(Math.sin(edge - q.yaw), Math.cos(edge - q.yaw));
        const w = q.yaw + Math.max(-MAX_TURN, Math.min(MAX_TURN, turn)), fx = Math.sin(w), fz = Math.cos(w), ux = Math.cos(w), uz = -Math.sin(w);
        const k = -PIVOT_U * q.hw, back = q.hd + PIVOT_V, bx = q.x + Math.cos(q.yaw) * k - Math.sin(q.yaw) * back, bz = q.z - Math.sin(q.yaw) * k - Math.cos(q.yaw) * back;
        let x = bx - ux * k + fx * back, z = bz - uz * k + fz * back;
        for (;;) {
          if (!corners(x, z, w, q.hw, q.hd, onFeltEdge)) { x += fx * 0.0025; z += fz * 0.0025; continue; }
          if (gap(zone(x, z, w, q.hw, q.hd), away) < ZONE_OWN) { x += ux * 0.0025; z += uz * 0.0025; continue; }
          return zone(x, z, w, q.hw, q.hd);
        }
      };
      // The hole cards between the arms, on the facing line midway between the posed hands, pulled back to the felt's
      // edge as far as the pair's footprint allows. The chip group in front of the left hand, ZONE_OWN to the side of
      // the cards, HAND_IN in from the edge, past the fingers. The bet on the facing line just in front of the betting
      // line (below) with the button beside it, and the sorting pile straight out beyond the chips.
      // The first hole card on the Ooga's left (+x on the side axis), the second on its right, as they are dealt.
      const cards = at(PAIR_HD, 0, PAIR_HW, PAIR_HD);
      const stack = square(at(HAND_IN + STACK_HD, PAIR_HW + ZONE_OWN + STACK_HW, STACK_HW, STACK_HD), cards);
      return { at, depth, gap, sx, sz, cards, stack };
    });
    // The betting line: the felt's oval brought in until every seat's cards and chips lie LINE_CLEAR outside it.
    const cornersOf = (q, f) => corners(q.x, q.z, q.yaw, q.hw, q.hd, f);
    let lineIn = 0;
    const outside = (x, z) => (x / (FELT_A - lineIn + LINE_CLEAR)) ** 2 + (z / (FELT_B - lineIn + LINE_CLEAR)) ** 2 >= 1;
    while (!near.every(n => cornersOf(n.cards, outside) && cornersOf(n.stack, outside))) lineIn += 0.0025;
    const line = Object.freeze({ a: FELT_A - lineIn, b: FELT_B - lineIn, clear: LINE_CLEAR, inner: LINE_INNER });
    const inFront = (x, z) => (x / (line.a * LINE_INNER - LINE_CLEAR)) ** 2 + (z / (line.b * LINE_INNER - LINE_CLEAR)) ** 2 <= 1;
    const seats = near.map(({ at, depth, gap, sx, sz, cards, stack }) => {
      // The first spot on the facing line (or `v` to the Ooga's left of it) whose footprint lies wholly in front of the
      // line's inner stripe, from `u` in.
      const inside = (u, v, hw, hd) => { for (;;) { const q = at(u, v, hw, hd); if (cornersOf(q, inFront)) return q; u = depth(q) + 0.0025; } };
      // The bet just inside the gold line in front of the cards, on the facing line, and the button beside it; an ALL IN
      // marker lies where the button would, or, on the button's seat, on the bet's other side. Each side and how far in
      // (up to 8 cm) is the one that leaves most room (`sides`, chosen below once every seat's zones are laid).
      const bet = inside(depth(cards) + cards.hd + ZONE_OWN + BET_HD, 0, BET_HW, BET_HD), apart = BET_HW + ZONE_GAP + BUTTON_H;
      const sides = [];
      for (const ahead of [0, 0.04, 0.08]) for (const v of [apart, -apart]) sides.push({ q: inside(depth(bet) + ahead, v, BUTTON_H, BUTTON_H), left: v > 0, v, ahead });
      // The 100K plaques (poker-chips.js) pile in front of the chips, before the stack nearest the player's middle (each
      // style's first column, by the cards; the plaque's edge on that stack's outer edge, so the wider plaque keeps off the
      // cards), ZONE_OWN past the front of the front row, whether the style stands one row or two: a spot for each
      // stacking style, `plaques[n]` for n stacks, as poker-chips.js lays the columns out.
      const sc = Math.cos(stack.yaw), ss = Math.sin(stack.yaw), plaques = [];
      BL.pokerRules.STYLE_STACKS.forEach((n, k) => {
        const cols = STYLES[k], u = cols[0].side - CHIP_R + PLAQUE_HW, v = Math.max(...cols.map(p => p.fwd)) + CHIP_R + ZONE_OWN + PLAQUE_HD;
        plaques[n] = zone(stack.x + sc * u + ss * v, stack.z - ss * u + sc * v, stack.yaw, PLAQUE_HW, PLAQUE_HD);
      });
      // The winnings pile straight out in front of the chips, square with them. It is where a pushed pot comes to and the
      // middle of the open felt its chips heap on (poker-chips.js `HEAPS`), which keeps off the plaques' spots.
      const sf = stack.hd + ZONE_OWN + SORT_HD, sort = zone(stack.x + ss * sf, stack.z + sc * sf, stack.yaw, SORT_HW, SORT_HD);
      const hole = Object.freeze([1, -1].map(k => Object.freeze({ x: cards.x + sx * k * HOLE_OFF, z: cards.z + sz * k * HOLE_OFF })));
      return { cards, stack, bet, sort, plaques: plaques.filter(Boolean), byStacks: Object.freeze(plaques), sides, hole, gap, depth, inside };
    }).map((st, j, all) => {
      // The spot furthest from every other zone, its own seat's and every other seat's (and any spot they might take).
      const clear = (q, also) => { let least = also ? st.gap(q, also) : Infinity; all.forEach((o, k) => { for (const z of k === j ? [o.cards, o.stack, o.bet, o.sort, ...o.plaques] : [o.cards, o.stack, o.bet, o.sort, ...o.plaques, ...o.sides.map(c => c.q)]) least = Math.min(least, st.gap(q, z)); }); return least; };
      const pick = (list, also) => { let side = list[0], best = -Infinity; for (const c of list) { const d = clear(c.q, also); if (d > best + 1e-9) { best = d; side = c; } } return side; };
      // (the ALL IN marker on the button's seat: the bet's other side, or just beyond the button, toward the middle)
      const first = pick(st.sides), button = first.q, past = 2 * BUTTON_H + ZONE_OWN;
      const beyond = [0, 0.04].map(more => ({ q: st.inside(st.depth(button) + past + more, first.v, BUTTON_H, BUTTON_H) }));
      const other = pick(st.sides.filter(c => c.left !== first.left).concat(beyond), button).q;
      return Object.freeze({ cards: st.cards, stack: st.stack, bet: st.bet, sort: st.sort, plaques: st.byStacks, button, allIn: Object.freeze([button, other]), hole: st.hole });
    });
    const middle = (x, z, hw, hd) => { while (!corners(x, z, 0, hw, hd, onFeltEdge)) z += 0.005; return zone(x, z, 0, hw, hd); };
    const slots = Object.freeze(Array.from({ length: 5 }, (_, j) => Object.freeze({ x: (2 - j) * BOARD_PITCH, z: BOARD_Z })));
    return Object.freeze({ seats: Object.freeze(seats), board: zone(0, BOARD_Z, 0, 2 * BOARD_PITCH + CARD_W / 2, CARD_L / 2), slots,
      // The pot on the dealer's side of the board, so no pile stands between a player across the table and the board.
      pot: zone(0, BOARD_Z - CARD_L / 2 - 0.04 - 0.25, 0, 0.65, 0.25),
      deck: middle(0.3, -FELT_B + ZONE_EDGE + 0.2, 0.2, 0.2), burn: middle(-0.2, -FELT_B + ZONE_EDGE + 0.2, 0.23, 0.2),
      line, styles: STYLES, edge: ZONE_EDGE, gap: ZONE_GAP, own: ZONE_OWN });
  })();
  // Two banks at x +-11 of four rows ROW_GAP apart about the room's middle: 15 m, so each cross aisle between rows is
  // 15 m less two TABLE_HZ (8.5 m) wide, and holds a gaming table with 2.3 m and more each side.
  const ROW_GAP = 15;
  const TABLES = Array.from({ length: BL.pokerRules.TABLES }, (_, i) => ({ x: i % 2 ? 11 : -11, z: (BL.pokerRules.TABLES / 2 - 1) / 2 * ROW_GAP - Math.floor(i / 2) * ROW_GAP }));
  // The gaming floor's set dressing (poker-games.js): two roulette and two craps tables, one in each bank's outer cross
  // aisles, midway between the first two rows and between the last two, on the bank's line, the kinds alternating corner
  // to corner. The middle aisle (z 0) is left to the fountain and the walk round it, and a straight walk across the room
  // stays open between each outer aisle's gaming tables and the row beyond them (z +-18). Each roulette wheel and each
  // craps table's far wall faces the promenade; the shooter's end is toward the side aisle.
  const BLACKJACK = BL.blackjackFloor.layout();
  const GAMES = Object.freeze([[0, 2, "roulette"], [1, 3, "craps"], [4, 6, "craps"], [5, 7, "roulette"]].map(([a, b, kind]) => {
    const x = TABLES[a].x, inward = x < 0;
    const yaw = (kind === "roulette") === inward ? Math.PI : 0;
    const kit = BL.pokerGames, extra = -kit.STAFF[kind].z + kit.STAFF_DEPTH - kit.FOOT[kind].hz;
    // Centre the felt and the dealer together in the aisle between poker rows.
    return Object.freeze({ kind, x, z: (TABLES[a].z + TABLES[b].z + Math.cos(yaw)*extra) / 2, yaw });
  }));
  // Each table's sign stands at its dealer-side corner beyond the chairs (SIGN_X, SIGN_Z, turned SIGN_YAW), and beside it,
  // STAND_OFF along the sign's line, the small side table its theme piece stands on (the era's object, off the felt):
  // both clear of every chair drawn out and of the walk block, and inside the table's band of the room (the unit tier
  // checks it). The founder's chair at Satoshi's table stands at the other dealer-side corner (FOUNDER, its box's middle).
  const SIGN_X = 3, SIGN_Z = -2.95, SIGN_YAW = -0.6, STAND_OFF = 1.3, STAND_Y = 0.86;
  const STAND_X = SIGN_X + STAND_OFF * Math.cos(SIGN_YAW), STAND_Z = SIGN_Z - STAND_OFF * Math.sin(SIGN_YAW);
  const FOUNDER = Object.freeze({ x: -3.6, z: -3 });
  // The dealer stands 0.43 m behind the rail's outer edge on the gap the chairs leave, which leaves room for a dealer at
  // scale 1 between the two chairs either side, leaning over the rail (poker-deal.js `LEAN`) with its belly clear of it.
  const DEALER_Z = -(RAIL_B + 0.11 + 0.43);
  // Where the dealer's deck is (DEAL_FROM, its zone's middle) and how far from it to the board (DEAL_RUN).
  const DEAL_FROM = ZONES.deck.z, DEAL_RUN = BOARD_Z - ZONES.deck.z;
  const box = (w, h, d, color, x = 0, y = 0, z = 0) => M.bevelBox({ w, h, d, color, offset: { x, y, z } });
  const disk = (radius, bottom, top, color, segments = 48) => M.lathe({ segments, profile: [[0, bottom], [radius, bottom], [radius, top], [0, top]], color });
  const node = (geo, x = 0, y = 0, z = 0) => S.createNode({ geometry: geo, position: { x, y, z } });
  // The dealer button's "D", centred on its top (`top`, the disk's own height) and standing a little proud of it: a stem
  // and a bowl of flat pieces, its head toward +z and its right toward -x, so it reads upright from the seat the button
  // is turned to (the scene turns the button to its seat's facing line).
  // An ALL IN marker's lettering: "ALL" over "IN" in the signs' 3x5 alphabet, laid flat on a chip's top, read as the
  // dealer button's D is, from the seat (the letters' right at -x, their top toward +z).
  // `chipWords` lays any two rows so, in `colour`, C metres a cell; the MISSED BLIND button's are smaller.
  const allInMark = top => chipWords(top, "ALL", "IN", 0.017, "#fff4d6");
  const chipWords = (top, first, second, C, colour) => {
    const geo = M.geometry(), ink = BL.math.hexToRgb(colour), y = top + 0.004, G = BL.signGlyphs.SIGN_GLYPHS;
    const row = (word, top) => {
      const glyphs = [...word].map(ch => G[ch]), width = glyphs.reduce((n, g) => n + g[0].length, 0) + glyphs.length - 1;
      let x0 = -width / 2;
      for (const g of glyphs) {
        for (let r = 0; r < 5; r++) for (let c = 0; c < g[r].length; c++) {
          if (g[r][c] !== "1") continue;
          const a = (x0 + c) * C, b = top - r * C;
          const quad = [[a, b - C], [a + C, b - C], [a + C, b], [a, b]].map(p => M.pushVert(geo, -p[0], y, p[1]));
          M.face(geo, quad, ink);
        }
        x0 += g[0].length + 1;
      }
    };
    row(first, 5.5 * C); row(second, -0.5 * C);
    return geo;
  };
  const dealerMark = top => {
    const geo = M.geometry(), ink = BL.math.hexToRgb("#1d2a33"), y = top + 0.004, X0 = -0.052, X1 = -0.02, H = 0.088, N = 10;
    const piece = points => {
      let area = 0;
      for (let i = 0; i < points.length; i++) { const a = points[i], b = points[(i + 1) % points.length]; area += a[0] * b[1] - a[1] * b[0]; }
      const indices = points.map(p => M.pushVert(geo, -p[0], y, p[1]));
      // With the letter's right at -x, a shape drawn counter-clockwise faces up as it stands.
      if (area < 0) indices.reverse();
      M.face(geo, indices, ink);
    };
    piece([[X0, -H], [X1, -H], [X1, H], [X0, H]]);
    for (let i = 0; i < N; i++) {
      const a = -Math.PI / 2 + Math.PI * i / N, b = -Math.PI / 2 + Math.PI * (i + 1) / N;
      piece([[X1 + 0.05 * Math.cos(a), 0.05 * Math.sin(a)], [X1 + H * Math.cos(a), H * Math.sin(a)], [X1 + H * Math.cos(b), H * Math.sin(b)], [X1 + 0.05 * Math.cos(b), 0.05 * Math.sin(b)]]);
    }
    return geo;
  };
  // A card, chip or button laid on the felt: at CARD_K of its size every way.
  const onFelt = (geo, x = 0, y = 0, z = 0) => { const n = node(geo, x, y, z); n.scale.x = n.scale.y = n.scale.z = CARD_K; return n; };
  // Two cards fanned on the felt, the first (on its player's left) lying on the second: STACK over it (poker-cards.js),
  // so in a peek the left card's curl stands clear of the right one's corner and both corners read; on Canvas 2D sorted
  // as one stack with it, its layers after the second card's, so it stays on top from every side.
  const pairOnFelt = geo => {
    const first = onFelt(geo, 0.26 * CARD_K, BL.pokerCards.STACK * CARD_K), second = onFelt(geo, -0.26 * CARD_K);
    first.layerAnchor = second; first.layerBase = BL.pokerCards.LEVELS + 1;
    return [first, second];
  };
  // How many times its height a card is drawn at distance d from the table's middle, for an eye whose near plane is
  // `near`: enough that the farthest card's print layers, STEP apart (poker-cards.js), stay two 24-bit depth steps
  // apart (d² / (2^23 near) metres), allowing 0.8 for a view down the edge of the frame. 1 to 26 m from the table's
  // middle; at 70 m a card stands about 5 cm tall, under a pixel at that range on a 1080-line screen.
  const CARD_LIFT = 0.007;
  const cardRise = (d, near) => { const far = d + FELT_A; return Math.max(1, far * far / (0.8 * 8388608 * near * BL.pokerCards.STEP * CARD_K)); };
  // A table's cards (the hole pairs, the board, the dealer's dealt cards and burn pile through its deal's `rise`, and
  // the tossed pair through `placeToss`) at that height, every frame.
  // A card lying on the felt has its paper's middle CARD_LIFT over it, times the rise (whose thicker paper would
  // otherwise sink into the felt): flat on it, just clear of the board's spot outlines (SLOT_PAD's frame, 4.5 mm up).
  const riseCards = (t, k) => {
    t.rise = k;
    const y = FELT_Y + CARD_LIFT * k;
    for (let j = 0; j < t.backs.length; j++) { t.backs[j].scale.y = k; t.backs[j].position.y = y; }
    for (let j = 0; j < t.board.length; j++) { t.board[j].scale.y = CARD_K * k; t.board[j].position.y = y; }
    t.deal.rise(k);
  };
  // Banana Club is a white marble hall built from the marble kit, in the colours of its one preset (poker-themes.js).
  const K = BL.pokerMarble, GOLD = K.GOLD, T = BL.pokerThemes.club;
  // Banana Club's fittings, each drawn inside its FURNITURE box: one-offs bake into the shell, and pieces repeated
  // about the room are one geometry each, placed as nodes in `build`. Small plain boxes keep the Canvas 2D sort's
  // faces small; the bottles' glow carries the dim room. Canvas 2D sorts and paints every face on the CPU, so there
  // `lite` (set by the scene from the renderer, before it builds) draws the same fittings with fewer faces.
  let lite = false;
  // Dark walnut stays for the back bar and the sofa frames, oxblood leather for the sofas and the table rails, a nero
  // marble for the bar top; the high-roller inlay is the floor's orange.
  const WOOD = "#3b2519", OXBLOOD = "#5c1a22", ROPE = "#7a1622", NERO = "#2e2a26";
  const flat = (w, h, d, color, x = 0, y = 0, z = 0, emissive = 0) => M.box({ w, h, d, color, emissive, offset: { x, y, z } });
  // A veined marble block at (x, y, z): a moved copy of the kit's cached slab, so a seed is built once however often it is placed.
  const marble = (w, h, d, seed, veins, x, y, z, color = K.WHITE) => M.moved(M.merge(K.slab({ w, h, d, seed, veins, color })), x, y, z);
  // A cord slung along z between two posts, with overlapping links so bends stay closed.
  const cord = (x, za, zb, y, sag, r, color) => {
    const links = [];
    for (let k = 0, n = lite ? 4 : 10; k < n; k++) {
      const z0 = za + (zb - za) * k / n, z1 = za + (zb - za) * (k + 1) / n, y0 = y - Math.sin(k / n * Math.PI) * sag, y1 = y - Math.sin((k + 1) / n * Math.PI) * sag;
      const dy = y1 - y0, dz = z1 - z0, overlap = r / (2 * Math.hypot(dy, dz));
      const ey = dy * overlap, ez = dz * overlap;
      links.push(M.beam(x, y0 - ey, z0 - ez, x, y1 + ey, z1 + ez, r * 2, color));
    }
    return links;
  };
  const clubFurniture = (parts, bars) => {
    // The floor and its gold lines are `poker-floor.js`'s.
    const block = lite ? flat : box;
    for (const f of FURNITURE) {
      if (f.kind === "bar") {
        bars.push(...BL.pokerTerrace.bar(f.x, f.z, lite, true, 2*f.hx-1));
      } else if (f.kind === "cage") {
        // The cashier's booth: a marble counter facing the room under a brass grille with a teller's gap, marble sides and
        // a cream canopy. The valance stays oxblood, so the lit CASHIER sign in front of it reads against dark.
        const x0 = f.x - f.hx, x1 = f.x + f.hx, z0 = f.z - f.hz, z1 = f.z + f.hz;
        for (const z of [f.z - 1.2, f.z + 1.2]) parts.push(marble(0.5, 0.91, 2.4, z < f.z ? 70 : 71, 4, x0 + 0.3, 0.455, z), flat(0.56, 0.04, 2.4, K.BRASS, x0 + 0.3, 0.93, z),
          flat(0.05, 0.05, 2.4, K.BRASS, x0 + 0.3, 2.6, z), block(0.1, 3.4, 2.4, K.WHITE, x1 - 0.05, 1.7, z));
        for (let n = 1; n < 25; n += lite ? 2 : 1) { const z = z0 + n * 0.2; if (Math.abs(z - f.z) > 0.45) parts.push(flat(0.03, 1.65, 0.03, K.BRASS, x0 + 0.3, 1.775, z)); }
        for (const z of [z0 + 0.05, z1 - 0.05]) parts.push(block(1.9, 2.6, 0.1, K.WHITE, f.x, 1.3, z));
        // The back's face to the glass: a gold coping along its top and a darker marble foot.
        parts.push(flat(0.16, 0.05, 4.84, GOLD, x1 - 0.05, 3.425, f.z), flat(0.12, 0.12, 4.82, K.SHADE, x1 - 0.03, 0.06, f.z));
        // (the canopy ends inside the valance, so no two of their faces share a plane)
        for (const z of [f.z - 1.25, f.z + 1.25]) parts.push(flat(1.8, 0.15, 2.48, K.CREAM, f.x + 0.05, 2.675, z + (z < f.z ? 0.01 : -0.01)), flat(0.06, 0.81, 2.5, OXBLOOD, x0 + 0.13, 2.995, z),
          flat(0.04, 0.04, 2.5, K.BRASS, x0 + 0.08, 3.38, z), flat(0.04, 0.04, 2.5, K.BRASS, x0 + 0.08, 2.62, z));
      } else if (f.kind === "highRoller") {
        // The high-roller table's own inlay of Bitcoin-orange marble in 2 m squares, edged in gold (no red on the floor).
        for (let x = f.x - f.hx + 1; x < f.x + f.hx; x += 2) for (let z = f.z - f.hz + 1; z < f.z + f.hz; z += 2) parts.push(flat(2, 0.012, 2, BL.pokerFloor.ORANGE, x, 0.001, z));
        for (let x = f.x - f.hx + 1; x < f.x + f.hx; x += 2) for (const z of [f.z - f.hz + 0.08, f.z + f.hz - 0.08]) parts.push(flat(2, 0.012, 0.1, GOLD, x, 0.008, z));
        for (let z = f.z - f.hz + 1; z < f.z + f.hz; z += 2) for (const x of [f.x - f.hx + 0.08, f.x + f.hx - 0.08]) parts.push(flat(0.1, 0.012, 2, GOLD, x, 0.008, z));
      }
    }
    // Deep red ropes between the outer pairs of posts leave the middle gap open.
    const posts = FURNITURE.filter(f => f.kind === "ropePost");
    for (let i = 0; i < posts.length; i += 2) parts.push(...cord(posts[i].x, posts[i].z, posts[i + 1].z, 0.77, 0.2, 0.025, ROPE));
  };
  // The repeated pieces, each built about its own origin to stand at its box's centre; the sofa's back is at +x.
  // The bar stool's felt top at 0.62, a little under an Ooga's hip, below the 0.95 counter.
  const stool = (leather = OXBLOOD) => M.merge(M.lathe({ segments: lite ? 4 : 12, profile: [[0, 0], [0.19, 0], [0.19, 0.03], [0.05, 0.06], [0.035, 0.08], [0.035, 0.5], [0.14, 0.52], [0, 0.52]], color: GOLD }),
    M.lathe({ segments: lite ? 4 : 12, profile: [[0, 0.52], [0.2, 0.52], [0.2, 0.59], [0.17, 0.62], [0, 0.62]], color: leather }));
  // Oxblood leather on a walnut frame. The lounges' seats are built round where a resident's hip sits (sofa x 0.12,
  // armchair x 0): the cushion at 0.40 runs 0.27 m in front of the hip and the back cushion's face stands where the
  // Ooga's back is, so a resident sits on the cushion against the back with the legs over the front edge.
  const SOFA_CUSHIONS = [-1.17, 0, 1.17];
  // The back rail and arm caps end at SOFA_BACK. Allow 4 mm against the marble coping.
  const SOFA_BACK = .56;
  const sofaX = side => BL.pokerGlazing.innerSideX(side) - side * (SOFA_BACK + .004);
  const sofa = () => M.merge(box(0.72, 0.24, 3.9, WOOD, 0.19, 0.2), box(0.16, 0.6, 3.9, OXBLOOD, SOFA_BACK - .08, 0.55),
    ...[-1, 1].flatMap(sz => [-1, 1].map(sx => flat(0.08, 0.08, 0.08, GOLD, 0.19 + sx * 0.32, 0.04, sz * 1.85))),
    ...SOFA_CUSHIONS.flatMap(z => [box(0.46, 0.08, 1.14, OXBLOOD, 0.08, 0.36, z), box(0.12, 0.4, 1.14, OXBLOOD, 0.36, 0.6, z)]),
    ...[-1, 1].flatMap(s => [box(0.74, 0.26, 0.2, OXBLOOD, 0.19, 0.45, s * 1.87), flat(0.74, 0.03, 0.2, GOLD, 0.19, 0.595, s * 1.87)]));
  // A lounge armchair to sit the sofa's company, in the same oxblood leather on walnut with gold feet and arm caps,
  // built like the sofa about its own origin with its back at +x: seat 0.40, arms 0.56, back 0.85.
  const armchair = () => M.merge(box(0.62, 0.22, 0.86, WOOD, 0.04, 0.19), box(0.45, 0.1, 0.63, OXBLOOD, -0.045, 0.35, 0),
    box(0.18, 0.6, 0.86, OXBLOOD, 0.26, 0.55, 0),
    ...[-1, 1].flatMap(s => [box(0.62, 0.22, 0.11, OXBLOOD, 0.04, 0.42, s * 0.375), flat(0.62, 0.03, 0.11, GOLD, 0.04, 0.545, s * 0.375)]),
    ...[-1, 1].flatMap(sz => [-1, 1].map(sx => flat(0.07, 0.09, 0.07, GOLD, 0.04 + sx * 0.27, 0.045, sz * 0.375))));
  // The low table's marble top at 0.38, its lamps in proportion.
  const lowTable = () => M.merge(marble(0.95, 0.06, 1.75, 80, 2, 0, 0.35, 0), flat(0.97, 0.025, 1.77, GOLD, 0, 0.315),
    ...[-1, 1].flatMap(sz => [-1, 1].map(sx => flat(0.05, 0.3, 0.05, GOLD, sx * 0.4, 0.15, sz * 0.8))), flat(0.08, 0.1, 0.08, "#ffd28a", 0, 0.43, 0, 0.8),
    // A table lamp at each end: a gold foot and stem under a glowing silk shade, so the lounge reads warm against the night.
    ...[-1, 1].flatMap(sz => [flat(0.16, 0.04, 0.16, GOLD, 0, 0.4, sz * 0.6), flat(0.035, 0.36, 0.035, GOLD, 0, 0.6, sz * 0.6),
      flat(0.3, 0.22, 0.3, "#ffd9a0", 0, 0.89, sz * 0.6, 0.95), flat(0.32, 0.02, 0.32, GOLD, 0, 1.01, sz * 0.6)]));
  const ropePost = () => M.lathe({ segments: lite ? 4 : 12, profile: [[0, 0], [0.17, 0], [0.17, 0.035], [0.06, 0.075], [0.035, 0.1], [0.035, 0.79], [0.06, 0.81], [0.075, 0.855], [0.05, 0.895], [0, 0.9]], color: K.BRASS });
  // The dressing kit's palm is a 4 m tree; a potted one grows hub leaf cards from a lathe pot, its crown pulled in to the box.
  const palm = () => {
    const H = BL.hubModels, rand = BL.math.mulberry32(41);
    const pot = M.merge(M.lathe({ segments: lite ? 6 : 12, profile: [[0, 0], [0.2, 0], [0.27, 0.5], [0.3, 0.55], [0.26, 0.55], [0, 0.52]], color: "#2b211b" }),
      M.lathe({ segments: lite ? 6 : 12, profile: [[0.27, 0.47], [0.305, 0.5], [0.305, 0.56], [0.27, 0.56]], color: GOLD }));
    const geo = H.withJungle(pot, g => {
      H.liana(g, [[0, 0.5, 0], [0.02, 1, 0.01], [0, 1.45, 0]], 0.045, 0.03, "#6b4a2b");
      for (const [y, count, size] of lite ? [[0.85, 4, 0.55], [1.35, 4, 0.6]] : [[0.75, 5, 0.5], [1.1, 5, 0.55], [1.45, 6, 0.6]]) H.sprig(g, 0, y, 0, 0, 1, 0, count, size, rand);
    });
    let reach = 0;
    for (let i = 0; i < geo.verts.length; i += 3) if (geo.verts[i + 1] > 0.6) reach = Math.max(reach, Math.hypot(geo.verts[i], geo.verts[i + 2]));
    const k = Math.min(1, 0.33 / reach);
    for (let i = 0; i < geo.verts.length; i += 3) if (geo.verts[i + 1] > 0.6) { geo.verts[i] *= k; geo.verts[i + 2] *= k; }
    return geo;
  };
  // A tiered brass frame for each of the three chandeliers: three rings joined by four slanted arms each to the one
  // above, the top ring's arms meeting a central stem at y 7.6, the stem from the bottom ring's cross up to the vault.
  const CRYSTAL_RINGS = [[2.1, 6.55, 24, 0.17], [1.45, 5.85, 16, 0.15], [0.8, 5.15, 10, 0.13]];
  // Raise each complete fixture by half the former gap from the crown ring to the ridge.
  const CHANDELIER_LIFT = (BL.pokerVault.hang(0) - (CRYSTAL_RINGS[0][1] + CRYSTAL_RINGS[0][3])) / 2;
  const CHANDELIER_LIGHT_Y = 6.15 + CHANDELIER_LIFT;
  const chandelierFrame = () => {
    const ring = (r, y, h) => M.lathe({ segments: lite ? 16 : 48, profile: [[r + 0.08, y], [r + 0.08, y + h], [r - 0.08, y + h], [r - 0.08, y], [r + 0.08, y]], color: T.accent });
    const parts = CRYSTAL_RINGS.map(([r, y, , h]) => ring(r, y, h));
    // The stem rises to a turned knop, and from it a gold chain (a plain rod on the lite set) to a rose under the vault's ridge.
    const top = BL.pokerVault.hang(0) - CHANDELIER_LIFT;
    parts.push(flat(1.76, 0.04, 0.04, T.accent, 0, 5.13), flat(0.04, 0.04, 1.76, T.accent, 0, 5.13));
    if (lite) parts.push(M.beam(0, 5.11, 0, 0, top - 0.1, 0, 0.07, T.accent), disk(0.3, top - 0.1, top, T.accent, 12));
    else parts.push(M.beam(0, 5.11, 0, 0, 9.2, 0, 0.07, T.accent), M.lathe({ segments: 12, color: T.accent, profile: [[0, 9.05], [0.09, 9.08], [0.13, 9.2], [0.09, 9.32], [0, 9.35]] }),
      ...M.chain(0, 9.35, 0, 0, top - 0.12, 0, 0.09, T.accent), disk(0.32, top - 0.12, top, T.accent, 24));
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), [r0, y0, , h0] = CRYSTAL_RINGS[0];
      for (let t = 1; t < 3; t++) { const [r, y, , h] = CRYSTAL_RINGS[t], [ru, yu] = CRYSTAL_RINGS[t - 1]; parts.push(M.beam(c * r, y + h, s * r, c * ru, yu, s * ru, 0.05, T.accent)); }
      parts.push(M.beam(c * r0, y0 + h0, s * r0, c * 0.035, 7.6, s * 0.035, 0.05, T.accent));
    }
    return M.merge(...parts);
  };
  // A brilliant cut with a flat table, kite-shaped crown and alternating pavilion facets.
  // Cool and spectral faces catch the warm light; a second palette uses the same cuts for a mined block.
  const TINTS = ["#e4ffff", "#c3b8ff"];
  const FACETS = ["#ecffff", "#68bfea", "#91a7ef", "#e9bcf4", "#f9ffff", "#48adc2", "#efe3ff", "#577abc"];
  const crystals = () => {
    const gem = (x, top, z, width, length, color) => {
      const g = M.geometry(), depth = width * 1.40, bottom = top - length, sides = lite ? 6 : 8;
      const layer = (r, h, spin) => Array.from({ length: sides }, (_, i) => {
        const a = i * 2*Math.PI/sides + spin;
        return M.pushVert(g, x+r*Math.cos(a), bottom+h, z+r*Math.sin(a));
      });
      const tip = M.pushVert(g,x,bottom,z), girdle = layer(width*0.55,depth*0.68,0);
      const pavilion = layer(width*0.31,depth*0.34,Math.PI/sides);
      const crown = layer(width*0.55,depth*0.73,0), table = layer(width*0.33,depth,Math.PI/sides);
      const offset = color === TINTS[0] ? 0 : 3;
      const facet = (points,i,glow) => M.face(g,points,BL.math.hexToRgb(FACETS[(i+offset)%FACETS.length]),{emissive:glow});
      for (let i=0;i<sides;i++) {
        const k=(i+1)%sides;
        facet([tip,pavilion[i],pavilion[k]],i+3,0.52);
        facet([pavilion[i],girdle[k],pavilion[k]],i+1,0.62);
        facet([pavilion[i],girdle[i],girdle[k]],i,0.74);
        facet([girdle[i],crown[i],crown[k],girdle[k]],i+2,0.88);
        facet([crown[i],table[i],crown[k]],i+4,0.82);
        facet([table[i],table[k],crown[k]],i+1,0.96);
      }
      facet(table.slice().reverse(),0,0.92);
      return M.merge(g,flat(0.018,length-depth,0.018,GOLD,x,top-(length-depth)/2,z));
    };
    const meshes = CRYSTAL_RINGS.map(([r, y, count]) => {
      const parts = [];
      if (lite) for (let k = 0, n = Math.ceil(count / 2); k < n; k++) { const a = k * Math.PI * 2 / n; parts.push(gem(Math.cos(a) * r, y, Math.sin(a) * r, 0.30, 0.6, TINTS[k & 1])); }
      else for (let k = 0; k < count; k++) {
        const a = k * Math.PI * 2 / count, b = (k + 0.5) * Math.PI * 2 / count, ri = r - 0.12;
        parts.push(gem(Math.cos(a) * r, y, Math.sin(a) * r, 0.30, 0.6, TINTS[k & 1]), gem(Math.cos(b) * ri, y - 0.45, Math.sin(b) * ri, 0.30, 0.6, TINTS[(k + 1) & 1]),
          M.beam(Math.cos(b) * (r - 0.07), y, Math.sin(b) * (r - 0.07), Math.cos(b) * ri, y - 0.45, Math.sin(b) * ri, 0.02, TINTS[1], 0.6));
      }
      return M.merge(...parts);
    });
    meshes.push(lite ? gem(0, 4.2, 0, 0.45, 0.9, TINTS[0]) : M.merge(...Array.from({ length: 6 }, (_, k) => gem(0, 4.2 + (6 - k) * 0.4, 0, 0.26 * 0.4 / 0.6, 0.4, TINTS[k & 1])), gem(0, 4.2, 0, 0.45, 0.9, TINTS[0])));
    for (const g of meshes) g.castShadow = false;
    return meshes;
  };
  const amberCrystals = g => {
    const amber = M.geometry();
    amber.verts = g.verts;
    const orange = [[181,62,11],[246,98,13],[247,147,26],[255,176,58]];
    for (const f of g.faces) amber.faces.push(f.emissive ? { ...f, color: orange[(f.color[0]+f.color[1]) % 4], emissive: f.emissive * 0.91 } : f);
    amber.castShadow = false; amber.fogPierce = 1;
    return amber;
  };
  // The shaft widens away from its crystal. Round sections give the renderer a smooth
  // silhouette from every chair, including a view looking almost along the light.
  const RAY_LENGTH = 20;
  const chandelierRay = () => {
    const g = M.geometry(), sides = lite ? 8 : 16, ink = BL.math.hexToRgb("#f7931a");
    let previous = null;
    for (const x of [0, 2, 6, 12, RAY_LENGTH]) {
      const ring = [], radius = .075 + x * .057;
      for (let i = 0; i < sides; i++) {
        const angle = 2 * Math.PI * i / sides;
        ring.push(M.pushVert(g, x, radius * Math.cos(angle), radius * Math.sin(angle)));
      }
      if (previous) for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        M.face(g, [previous[i], previous[j], ring[j], ring[i]], ink, { emissive: 1 });
      }
      previous = ring;
    }
    g.glass = .095; g.lightBeam = RAY_LENGTH * 1.18; g.roundBeam = true;
    g.smooth = true; g.castShadow = false;
    return g;
  };
  // Banana Club's ornate table. Each part is built in the unit space its table node scales (top TOP_A by TOP_B, felt FELT_A by
  // FELT_B, pinstripe 4.02 by 2.44 times TABLE_K; the base and the rail built at size).
  // A turned marble pedestal with gold bands, pulled into an oval under the top; it meets the top at y 0.52. The table
  // stands at an Ooga's height (felt FELT_Y), so the pedestal is drawn shorter in proportion: a lower plinth and a
  // tighter waist, the same bands.
  const pedestal = () => {
    const segments = lite ? 12 : 24, g = M.shaded([
      M.lathe({ segments, color: K.SHADE, profile: [[0, 0], [1.5, 0], [1.5, 0.07], [1.38, 0.1]] }),
      M.lathe({ segments, color: GOLD, profile: [[1.38, 0.1], [1.41, 0.12], [1.38, 0.14], [1.2, 0.155]] }),
      M.lathe({ segments, color: K.WHITE, profile: [[1.2, 0.155], [0.92, 0.23], [0.76, 0.32], [0.88, 0.41], [1.08, 0.465]] }),
      M.lathe({ segments, color: GOLD, profile: [[1.08, 0.465], [1.14, 0.482], [1.12, 0.498]] }),
      M.lathe({ segments, color: K.WHITE, profile: [[1.12, 0.498], [1.22, 0.505], [1.22, 0.52], [0, 0.52]] })
    ]);
    for (let i = 0; i < g.verts.length; i += 3) { g.verts[i] *= 1.7 * TABLE_K; g.verts[i + 2] *= 1.15 * TABLE_K; }
    return g;
  };
  // A padded oxblood rail round the felt: a tube along an oval of RAIL_A by RAIL_B, 0.22 m across and 0.17 m high, out
  // on the top's edge (TOP_A by TOP_B) and clear of the felt (FELT_A by FELT_B), so the button, cards and chips lie
  // inside it. Built at room size, then divided by the rim node's scale (4.5 by 2.92 times TABLE_K).
  const rail = (color = OXBLOOD) => {
    const A = RAIL_A, B = RAIL_B, SX = 4.5 * TABLE_K, SZ = 2.92 * TABLE_K, segments = lite ? 28 : 56, sides = lite ? 5 : 8, across = 0.11, high = 0.085, y = RAIL_TOP - high;
    const geo = M.merge(), rgb = BL.math.hexToRgb(color), rows = [];
    for (let k = 0; k < segments; k++) {
      const t = k / segments * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), l = Math.hypot(c / A, s / B), nx = c / A / l, nz = s / B / l, row = [];
      for (let j = 0; j < sides; j++) {
        const p = j / sides * Math.PI * 2, out = Math.cos(p) * across;
        row.push(M.pushVert(geo, (A * c + nx * out) / SX, y + Math.sin(p) * high, (B * s + nz * out) / SZ));
      }
      rows.push(row);
    }
    const v = geo.verts, at = (i, k) => v[i * 3 + k];
    for (let k = 0; k < segments; k++) for (let j = 0; j < sides; j++) {
      const a = rows[k][j], b = rows[(k + 1) % segments][j], c = rows[(k + 1) % segments][(j + 1) % sides], d = rows[k][(j + 1) % sides];
      // Wind each quad outward: its normal must point away from the tube's middle at that station.
      const ux = at(b, 0) - at(a, 0), uy = at(b, 1) - at(a, 1), uz = at(b, 2) - at(a, 2), wx = at(d, 0) - at(a, 0), wy = at(d, 1) - at(a, 1), wz = at(d, 2) - at(a, 2);
      const t = k / segments * Math.PI * 2, ox = at(a, 0) - A * Math.cos(t) / SX, oy = at(a, 1) - y, oz = at(a, 2) - B * Math.sin(t) / SZ;
      const dot = (uy * wz - uz * wy) * ox + (uz * wx - ux * wz) * oy + (ux * wy - uy * wx) * oz;
      M.face(geo, dot < 0 ? [a, d, c, b] : [a, b, c, d], rgb);
    }
    geo.smooth = true;
    return geo;
  };
  // A gold inlay ring laid on the felt, a broad band and a fine one inside it.
  const inlay = () => {
    const segments = lite ? 32 : 64;
    const y = FELT_Y + 0.004;
    return M.merge(M.lathe({ segments, profile: [[1, y], [0.985, y]], color: GOLD, emissive: 0.2 }),
      M.lathe({ segments, profile: [[0.958, y], [0.952, y]], color: GOLD, emissive: 0.2 }));
  };
  // The board's five card spots outlined on the felt in the pinstripe's gold: a thin frame SLOT_PAD outside each card,
  // SLOT_LINE wide and lying flat at the pinstripe's height, so a card dealt there lies framed by it.
  const SLOT_PAD = 0.012, SLOT_LINE = 0.008;
  const slotOutlines = () => {
    const y = FELT_Y + 0.004, hw = CARD_W / 2 + SLOT_PAD, hd = CARD_L / 2 + SLOT_PAD, parts = [];
    const strip = (w, d, x, z) => parts.push(M.box({ w, h: 0.001, d, color: GOLD, emissive: 0.2, offset: { x, y, z } }));
    for (const slot of ZONES.slots) {
      strip(2 * hw, SLOT_LINE, slot.x, slot.z - hd + SLOT_LINE / 2); strip(2 * hw, SLOT_LINE, slot.x, slot.z + hd - SLOT_LINE / 2);
      strip(SLOT_LINE, 2 * hd - 2 * SLOT_LINE, slot.x - hw + SLOT_LINE / 2, slot.z); strip(SLOT_LINE, 2 * hd - 2 * SLOT_LINE, slot.x + hw - SLOT_LINE / 2, slot.z);
    }
    const geo = M.merge(...parts); geo.castShadow = false;
    return geo;
  };
  // The stone top under the felt, 0.52 thick in the middle; its underside bevels up from 0.8 of its radius to a thin lip
  // at 0.7 from 0.9 out, so a seated Ooga's knees and shins, in under the table's edge, pass below it.
  const stoneTop = (color=T.stone[5],innerCap=0) => M.lathe({ segments: 48, profile: [...STONE_UNDER, [1, FELT_Y - 0.06], [innerCap, FELT_Y - 0.06]], color });
  // A walnut chair with turned legs, an oxblood cushion, a stepped crest and brass finials.
  // Its back stands at -z and the front piping runs 0.27 m forward of the furniture centre.
  const ornateChair = () => {
    const block = lite ? flat : box, segments = lite ? 4 : 6, top = SEAT_TOP;
    const leg = (x, z) => M.moved(M.lathe({ segments, profile: [[0.04, 0], [0.03, 0.18], [0.045, top - 0.11]], color: T.wood }), x, 0, z);
    const finial = x => M.moved(M.lathe({ segments, profile: [[0, 0], [0.045, 0.02], [0.05, 0.055], [0.022, 0.095], [0, 0.12]], color: GOLD, emissive: 0.15 }), x, 0.97, -0.25);
    return M.merge(block(0.75, 0.07, 0.56, T.wood, 0, top - 0.075, -0.01), block(0.68, 0.04, 0.52, OXBLOOD, 0, top - 0.02, 0.01),
      leg(-0.3, 0.22), leg(0.3, 0.22), leg(-0.3, -0.24), leg(0.3, -0.24),
      block(0.07, 0.58, 0.08, T.wood, -0.34, 0.65, -0.25), block(0.07, 0.58, 0.08, T.wood, 0.34, 0.65, -0.25),
      block(0.56, 0.42, 0.06, OXBLOOD, 0, 0.72, -0.21), flat(0.6, 0.04, 0.07, T.wood, 0, 0.5, -0.25),
      block(0.76, 0.06, 0.1, T.wood, 0, 0.94, -0.25), flat(0.44, 0.05, 0.09, T.wood, 0, 0.995, -0.25), flat(0.2, 0.04, 0.08, T.wood, 0, 1.04, -0.25),
      flat(0.4, 0.02, 0.02, GOLD, 0, 0.995, -0.198), finial(-0.34), finial(0.34));
  };
  // The side table a theme piece stands on, beside its table's sign: an oval marble top 0.9 by 0.55 at STAND_Y, a gold
  // band under its edge, on a turned marble pedestal and a dark foot, about its own origin with its long side along x.
  const sideTable = () => {
    const segments = lite ? 10 : 24, g = M.shaded([
      M.lathe({ segments, color: K.SHADE, profile: [[0, 0], [0.24, 0], [0.24, 0.05], [0.18, 0.08]] }),
      M.lathe({ segments, color: K.WHITE, profile: [[0.18, 0.08], [0.1, 0.2], [0.075, 0.45], [0.1, STAND_Y - 0.16], [0.2, STAND_Y - 0.08]] }),
      M.lathe({ segments, color: GOLD, profile: [[0.2, STAND_Y - 0.08], [0.215, STAND_Y - 0.065], [0.2, STAND_Y - 0.05]] }),
      M.lathe({ segments, color: K.WHITE, profile: [[0.2, STAND_Y - 0.05], [1, STAND_Y - 0.05], [1, STAND_Y], [0, STAND_Y]] })
    ]);
    // The top's oval (its edge at radius 1 in the lathe) to 0.45 by 0.275; the pedestal keeps its round section.
    for (let i = 0; i < g.verts.length; i += 3) if (g.verts[i + 1] > STAND_Y - 0.051 && Math.hypot(g.verts[i], g.verts[i + 2]) > 0.21) { g.verts[i] *= 0.45; g.verts[i + 2] *= 0.275; }
    return g;
  };
  const cache = BL.models.scopedMap(), scoped = M.track(() => cache.clear());
  const geometry = () => {
    scoped.use();
    const key = lite ? "gatsby-lite" : "gatsby";
    if (cache.has(key)) return cache.get(key);
    const shell = [], bars = [];
    clubFurniture(shell,bars);
    // The marble floor tiles, wall panels and columns are a few cached geometries placed as nodes in `build`; the walls
    // are `poker-glazing.js`'s glass and the roof `poker-vault.js`'s glass vault, both stood in `build`.
    // Each table lamp's cable hangs from the vault's purlin over its row on a slim gold rod at either end.
    const V = BL.pokerVault;
    for (const p of TABLES) for (const dz of [-1.8 * TABLE_K, 1.8 * TABLE_K]) {
      const top = V.lampHang(p.x);
      shell.push(M.beam(p.x, 8.76, p.z + dz, p.x, top + 0.02, p.z + dz, 0.035, T.accent), flat(0.1, 0.05, 0.1, T.accent, p.x, top - 0.02, p.z + dz));
    }
    for (const x of [-5.2, 5.2]) shell.push(M.beam(x, 7.99, -36.24, x, BL.pokerVault.SPRING + 0.02, -36.46, 0.026, T.accent), flat(0.09, 0.03, 0.09, T.accent, x, BL.pokerVault.SPRING - 0.015, -36.46));
    // Twin rods suspend a stepped brass and opal pendant above each felt.
    const shade = M.merge(
      M.lathe({ segments: lite ? 8 : 16, profile: [[0, 3.45], [0.54, 3.45], [0.54, 3.52], [0.43, 3.57], [0.43, 3.67], [0.26, 3.7], [0.23, 3.82], [0, 3.82]], color: GOLD }),
      M.lathe({ segments: lite ? 8 : 16, profile: [[0, 3.31], [0.31, 3.31], [0.45, 3.45]], color: "#ecd5a2", emissive: 0.68 }));
    for (const p of [...TABLES, ...GAMES]) {
      const dz = GAMES.includes(p) ? 0.6 : 1.8 * TABLE_K;
      for (const sign of [-1, 1]) {
        const z = p.z + sign * dz;
        if (GAMES.includes(p)) shell.push(M.beam(p.x, 8.76, z, p.x, V.lampHang(p.x), z, 0.035, T.accent));
        shell.push(M.beam(p.x, 8.8, z, p.x, 3.81, p.z + sign * 0.15, 0.035, GOLD));
      }
    }
    const jacket = M.merge(box(0.92, 0.96, 0.66, "#292f33", 0, 0.49),
      box(0.31, 0.66, 0.08, "#e6e1ce", 0, 0.62, 0.36),
      box(0.1, 0.48, 0.09, "#e6b634", 0, 0.52, 0.42),
      box(0.18, 0.14, 0.1, "#f7d052", 0, 0.84, 0.42));
    const built = {
      shell: K.staticMesh(M.merge(...shell)), bars, shade, chair: ornateChair(), jacket,
      sleeve: box(0.4, 0.78, 0.43, "#292f33", 0, -0.29, 0.025),
      cuff: box(0.41, 0.12, 0.44, "#e6e1ce", 0, -0.73, 0.025),
      base: pedestal(), stone: stoneTop(), rim: rail(), felt: disk(1, FELT_Y - 0.02, FELT_Y, T.felt), pinstripe: inlay(), slots: slotOutlines(),
      back: BL.pokerCards.geometry(null), chip: disk(0.17, 0, 0.055, "#e2b43c"),
      button: M.merge(disk(0.16, 0, 0.055, "#ece3c7"), dealerMark(0.055)),
      allIn: M.merge(disk(0.17, 0, 0.045, "#b3262b"), disk(0.145, 0.045, 0.05, "#7c1418"), allInMark(0.05)),
      // The MISSED BLIND button, in front of a seat that owes a blind until it posts it (the rules' `owe`).
      missed: M.merge(disk(0.16, 0, 0.04, "#f4efe1"), disk(0.135, 0.04, 0.045, "#d9cfb2"), chipWords(0.045, "MISSED", "BLIND", 0.0095, "#7c1418")),
      vaultRime: [true, false].map(west => K.staticMesh(BL.pokerIce.wallRime(west,lite))),
      vaultSign: BL.pokerIce.sign(lite),
      title: BL.pokerIce.line("GENESIS VAULT", 0.213, "#e0f4ff", lite),
      stool: stool(), tealStool: stool("#28615c"), sofa: sofa(), armchair: armchair(), lowTable: lowTable(),
      // Floor tiles (the floor module's six veined white seeds and two dark ones for the border).
      tiles: BL.pokerFloor.tiles(lite),
      column: K.column({ h: 8.8 }), palm: palm(), post: ropePost(), chandelier: chandelierFrame(), crystals: crystals(), ray: chandelierRay(),
      pinstripeGold: M.lathe({ segments: 64, profile: [[1, FELT_Y + 0.005], [0.993, FELT_Y + 0.005]], color: "#f2cf6e", emissive: 0.45 }),
      cashier: BL.poolModels.carve("CASHIER", { joined:true, cell: 0.12, color: "#ffe1a0", emissive: 1 })
    };
    built.eras = [];
    built.instruments = BL.pokerEraTables.instrumentKit();
    // Each era's felt and rail leather, by table. Its theme piece stands on the side table by its sign (`stand`), off
    // the felt; Satoshi's table also keeps its stitched rail and its founder's chair (`art`).
    built.stand = sideTable();
    for (const [key, felt, leather] of [
      [0,"#315442","#833639"],[1,"#343933","#574538"],[2,"#173b5d","#29344b"],[3,"#484037","#42342d"],
      [4,"#394b33",OXBLOOD],[5,"#5e3635","#5b3532"],[6,"#292d39","#201e28"],[7,"#324049","#353038"]
    ]) {
      let art=key===0 ? M.merge(BL.pokerEraTables.founder(built.chair,FOUNDER.x+0.28,FOUNDER.z),BL.pokerSatoshi.table(RAIL_A,RAIL_B,lite)) : null, sign=BL.pokerEraTables.sign(key);
      if(key===0) sign=M.merge(sign,BL.pokerSatoshi.signTrim());
      built.eras[key] = { felt:disk(1,FELT_Y-.02,FELT_Y,felt), rim:leather===OXBLOOD?built.rim:rail(leather),
        art:art && K.staticMesh(art), sign:K.staticMesh(sign), piece:K.staticMesh(BL.pokerEraTables.piece(key,lite)) };
    }
    const founder=built.eras[0];
    founder.felt=BL.pokerSatoshi.felt(founder.felt,lite,FELT_Y,"#315442");
    founder.top=stoneTop("#74452d",lite ? .81 : 0);
    built.satoshiBay=BL.pokerSatoshi.bay(lite);
    built.cashier.geometry.castShadow = false;
    // The evening hall's haze takes nothing off what glows: the crystals, the lanterns' lit glass and the cashier's
    // sign stay crisp down the hall.
    built.amber = built.crystals.map(amberCrystals);
    for (const g of [...built.crystals, built.cashier.geometry, built.shade]) g.fogPierce = 1;
    cache.set(key, built); return built;
  };
  const card = c => BL.pokerCards.geometry(c);
  // The tells' sweat (poker-tells.js): a pale drop on the brow, then a second running down beside it, two meshes shared
  // by every table, built about a seat's bead node with +z toward the table. The node stands at a seated
  // Ooga's brow for the roster's middle height (1.04): 0.895 m over its seated hip and 0.13 m in front of it.
  const BEAD_Y = sitY(1.04) + 0.895, BEAD_OUT = HIP_FWD + 0.13, NOOP = () => {};
  const beadGeometry = M.cached(() => {
    const drop = (x, y) => M.moved(M.lathe({ segments: 6, profile: [[0, 0.075], [0.016, 0.05], [0.03, 0.02], [0.026, 0.004], [0, 0]], color: "#bfe8ff", emissive: 0.35 }), x, y, 0);
    const one = drop(0.09, 0), two = M.merge(drop(0.09, 0), drop(-0.06, -0.07));
    one.castShadow = two.castShadow = false;
    return { one, two };
  });
  // A table's two tell props, made on first use rather than with the room, so a fresh room's node tree is exactly the
  // one it had before them: a bead node a seat and the tossed card pair (the card backs' geometry; an all in's push moves
  // poker-chips.js's own chips). At most seats + 1 of them a table, each made once on a tell's event and reused for the room's
  // life; level 0 and the hides never make one. Once made, placing writes transforms only.
  const tellProps = (t, g) => {
    const geos = beadGeometry();
    const beadAt = j => {
      if (t.beads[j]) return t.beads[j];
      const s = SEATS[j], bead = node(geos.one, s.x + Math.sin(s.yaw) * BEAD_OUT, BEAD_Y, s.z + Math.cos(s.yaw) * BEAD_OUT);
      bead.rotation.y = s.yaw; bead.visible = false; S.addChild(t.root, bead);
      return t.beads[j] = bead;
    };
    const tossNode = () => {
      if (t.toss) return t.toss;
      const toss = S.createNode();
      S.addChild(toss, ...pairOnFelt(g.back)); toss.visible = false; S.addChild(t.root, toss);
      return t.toss = toss;
    };
    return {
      beadAt,
      setBeads: (j, level) => {
        if (level > 0) { const b = beadAt(j); b.visible = true; b.geometry = level > 1 ? geos.two : geos.one; }
        else if (t.beads[j]) t.beads[j].visible = false;
      },
      // From seat j's card backs (k 0) to the table's middle (k 1), riding up over the board and shrinking to nothing.
      placeToss: (j, k) => {
        k = k > 0 ? (k < 1 ? k : 1) : 0;
        const toss = tossNode(), from = t.backs[j].position, u = 1 - k;
        toss.position.x = from.x * u; toss.position.y = from.y + 0.04 * k; toss.position.z = from.z * u;
        toss.rotation.y = SEATS[j].yaw + k * 0.8;
        toss.scale.x = toss.scale.z = u; toss.scale.y = u * t.rise;
        toss.visible = k < 1;
      },
      hideToss: () => { if (t.toss) t.toss.visible = false; }
    };
  };
  // Canvas 2D's lite set never builds the props; its methods do nothing and `beadAt` gives null.
  const LITE_PROPS = Object.freeze({ beadAt: () => null, setBeads: NOOP, placeToss: NOOP, hideToss: NOOP });
  const LIGHTNING = 2;
  // Where each chair stands, table i's chair j at i * 9 + j, as its centre's distance out from the rail's edge (CHAIR_TUCK
  // to CHAIR_OUT): written by `stepChairs` for the room the scene shows, read by `walkable`.
  const chairOut = new Float32Array(BL.pokerRules.TABLES * 9).fill(CHAIR_TUCK);
  // A chair follows its seat in the table's snapshot, empty or taken, so every page shows the same: when an Ooga comes to
  // sit, its chair is drawn out (at once: the figure sits as it arrives), held there CHAIR_HOLD and slid in to
  // CHAIR_SEATED with the Ooga on it; when the seat empties, the chair slides out, is held and slides fully in.
  // `snap` puts it where it belongs at once (the visit's first look, reduced motion). `chairAt` and `chairHold` are
  // doubles, so a chair reaches its goal exactly and stops (a Float32 never equals 0.7, 0.52 or 0.22).
  const CHAIR_SPEED = 0.9, CHAIR_HOLD = 0.45;
  const seatChair = (t, j, taken, snap) => {
    const was = t.chairTaken[j] === 1;
    t.chairTaken[j] = taken ? 1 : 0;
    if (snap) { t.chairHold[j] = 0; t.chairAt[j] = taken ? CHAIR_SEATED : CHAIR_TUCK; }
    else if (taken !== was) { t.chairHold[j] = CHAIR_HOLD; if (taken) t.chairAt[j] = CHAIR_OUT; }
    placeChair(t, j);
  };
  const placeChair = (t, j) => {
    const s = SEATS[j], d = t.chairAt[j], c = t.chairs[j];
    c.position.x = s.edgeX + s.nx * d; c.position.z = s.edgeZ + s.nz * d;
    chairOut[t.index * SEATS.length + j] = d;
  };
  /** Moves table t's chairs on by dt; returns a mask of the chairs that moved (bit j for chair j). Allocates nothing. */
  const stepChairs = (t, dt) => {
    let moved = 0;
    for (let j = 0; j < SEATS.length; j++) {
      const d = t.chairAt[j], goal = t.chairHold[j] > 0 ? CHAIR_OUT : t.chairTaken[j] ? CHAIR_SEATED : CHAIR_TUCK;
      if (d === goal) { if (t.chairHold[j] > 0) t.chairHold[j] = Math.max(0, t.chairHold[j] - dt); continue; }
      const step = CHAIR_SPEED * dt;
      t.chairAt[j] = goal > d ? Math.min(goal, d + step) : Math.max(goal, d - step);
      placeChair(t, j); moved |= 1 << j;
    }
    return moved;
  };
  /** Writes into `out` (table-local) the hip of an Ooga seated `fwd` ahead of chair j's centre (its `seatFwd`), the
   *  chair standing `d` out from the rail's edge. */
  const chairHip = (j, d, fwd, out) => {
    const s = SEATS[j];
    out.x = s.edgeX + s.nx * (d - fwd); out.z = s.edgeZ + s.nz * (d - fwd);
    return out;
  };
  // The December display's footprint. `holidays()` hands the current set to the crowd, whose page-long lattice is laid
  // with it. `build` takes an optional date (tests); anything that is not a Date means now.
  let holidayTrees = BL.pokerHoliday.treesFor();
  const holidays = () => holidayTrees;
  const build = date => {
    const trees = BL.pokerHoliday.treesFor(date instanceof Date ? date : undefined);
    if (trees !== holidayTrees) { holidayTrees = trees; spotList = null; }
    const geo = geometry(), root = S.createNode(), environment = S.createNode(), tables = [], wallSeats = [];
    const fixtures = S.createNode();
    S.addChild(root, environment, fixtures);
    for (let i = 0; i < TABLES.length; i++) {
      const p = TABLES[i], group = S.createNode({ position: { x: p.x, y: 0, z: p.z } });
      const era = geo.eras[i];
      const top = node(era.top || geo.stone); top.scale.x = TOP_A; top.scale.z = TOP_B;
      const rim = node(era.rim); rim.scale.x = 4.5 * TABLE_K; rim.scale.z = 2.92 * TABLE_K;
      const felt = node(era.felt); felt.scale.x = FELT_A; felt.scale.z = FELT_B;
      if(lite && i===0){ top.depthBias=.52; felt.depthBias=.19; }
      const pinstripe = node(i === HIGH_ROLLER ? geo.pinstripeGold : geo.pinstripe); pinstripe.scale.x = ZONES.line.a; pinstripe.scale.z = ZONES.line.b;
      const base = node(geo.base);
      S.addChild(group, base, top, rim, felt, pinstripe, node(geo.slots));
      // Every chair starts pushed in; `seatChair` and `stepChairs` move it with its seat.
      const chairs = [], chips = [], backs = [];
      for (let j = 0; j < SEATS.length; j++) {
        const s = SEATS[j], z = ZONES.seats[j], chair = node(geo.chair, s.tuckX, 0, s.tuckZ); chair.rotation.y = s.yaw; chairs.push(chair); S.addChild(group, chair);
        const pile = onFelt(geo.chip, z.stack.x, FELT_Y + 0.01, z.stack.z); pile.visible = false; chips.push(pile); S.addChild(group, pile);
        const cards = S.createNode({ position: { x: z.cards.x, y: FELT_Y + CARD_LIFT, z: z.cards.z }, rotation: { x: 0, y: z.cards.yaw, z: 0 } });
        S.addChild(cards, ...pairOnFelt(geo.back)); cards.visible = false; backs.push(cards); S.addChild(group, cards);
      }
      // Deal left to right and print upright as seen from the gorilla's side of the table.
      const board = ZONES.slots.map(slot => { const n = onFelt(geo.back, slot.x, FELT_Y + CARD_LIFT, slot.z); n.rotation.y = Math.PI; n.visible = false; S.addChild(group, n); return n; });
      const button = onFelt(geo.button); S.addChild(group, button); button.visible = false;
      // Each seat's ALL IN marker, thrown in by the dealer while its player is all in (scene-poker.js).
      const allIns = SEATS.map(() => { const n = onFelt(geo.allIn); n.visible = false; S.addChild(group, n); return n; });
      const missed = SEATS.map(() => { const n = onFelt(geo.missed); n.visible = false; S.addChild(group, n); return n; });
      const label = node(era.sign,SIGN_X,0,SIGN_Z);
      label.rotation.y = SIGN_YAW;
      // The theme piece on its side table, turned to face out from the table toward the aisle.
      const stand = node(geo.stand, STAND_X, 0, STAND_Z);
      stand.rotation.y = SIGN_YAW + Math.PI;
      const piece = node(era.piece, 0, STAND_Y, 0); S.addChild(stand, piece);
      if (era.art) S.addChild(base,node(era.art));
      S.addChild(group,label,stand);
      // The dealer, a full-sized gorilla (DEALER_SCALE), its deck and every card it deals poker-deal.js's (`table.deal`).
      const agent = BL.agent.create({ groundAt: () => 0, x: 0, z: DEALER_Z, managed: true, scale: DEALER_SCALE });
      agent.poseManaged(1, 0, 0, DEALER_Z, 0, 0, false, true);
      // (the new body's jacket, shirt, tie, sleeves and cuffs painted on: clanker-dress.js)
      if (agent.wear.fitted) agent.wear.outfit("poker");
      else { S.addChild(agent.parts.torso, node(geo.jacket)); for (const arm of [agent.parts.armR, agent.parts.armL]) S.addChild(arm, node(geo.sleeve), node(geo.cuff)); }
      BL.pokerHoliday.santa(agent);
      S.addChild(group, agent.root);
      S.addChild(root, group);
      const table = { index: i, root: group, base, top, rim, felt, pinstripe, chairs, chips, backs, board, button, allIns, missed, label, plate:label, stand, piece, agent, deal: null,
        chairAt: new Float64Array(SEATS.length).fill(CHAIR_TUCK), chairHold: new Float64Array(SEATS.length), chairTaken: new Uint8Array(SEATS.length),
        beads: SEATS.map(() => null), toss: null, rise: 1, actors: new Array(SEATS.length).fill(null), version: -1 };
      chairOut.fill(CHAIR_TUCK, i * SEATS.length, (i + 1) * SEATS.length);
      table.deal = BL.pokerDeal.create(table);
      tables.push(Object.assign(table, lite ? LITE_PROPS : tellProps(table, geo)));
    }
    const updateInstruments = BL.pokerEraTables.instruments(tables,geo.instruments);
    const sparkle = [], rays = [];
    // The fountain, statues, patterned marble floor, glass vault and glass walls, built once a room on the set `setLite`
    // chose; the hall animates only while its scene is active.
    const hall = BL.pokerHall.build(lite), statues = BL.pokerStatues.build(lite), floor = BL.pokerFloor.build(lite), vault = BL.pokerVault.build(lite);
    const glazing = BL.pokerGlazing.build(lite);
    const satoshiBay=node(geo.satoshiBay,BL.pokerGlazing.WEST_X+.34,0,21.25);
    satoshiBay.glow=1;
    S.addChild(environment, node(geo.shell),satoshiBay);
    for(const section of geo.bars) S.addChild(environment,node(section));
    for (const p of [...TABLES, ...GAMES]) S.addChild(fixtures, node(geo.shade, p.x, 0, p.z));
    S.addChild(environment, floor.root, vault.root, glazing.root);
    if (trees.length) S.addChild(environment, BL.pokerHoliday.build(trees, lite, date instanceof Date ? date : undefined));
    // A colonnade of round columns before the glass.
    for (const side of [-1, 1]) for (const z of BL.pokerGlazing.COLUMN_Z) if (side < 0 || z !== 0) S.addChild(environment, node(geo.column, BL.pokerGlazing.columnX(side,z), 0, z));
    for (let f = 0; f < 3; f++) {
      const z = (f - 1) * 24;
      S.addChild(fixtures, node(geo.chandelier, 0, CHANDELIER_LIFT, z));
      for (let ring = 0; ring < 4; ring++) { const n = node(geo.crystals[ring], 0, CHANDELIER_LIFT, z); n.ring = ring; n.fixture = f; n.prism = n.geometry; n.amber = geo.amber[ring]; sparkle.push(n); S.addChild(fixtures, n); }
      const count = lite ? 4 : 7;
      for (let k = 0; k < count; k++) {
        const a = (k + f * .27) * 2 * Math.PI / count, dx = Math.cos(a), dz = Math.sin(a);
        const x = .8 * dx, y = 4.75 + CHANDELIER_LIFT, startZ = z + .8 * dz;
        // Aim alternating facets across the promenade and the table banks. The end
        // fixtures land their outward-facing beams before the mirror and the vault.
        let run = 12 + 3.5 * (k % 3);
        if (Math.abs(dz) > .001) run = Math.min(run, (Math.sign(dz) * 35.6 - startZ) / dz);
        const ray = node(geo.ray, x, y, startZ);
        ray.rotation.y = -a; ray.rotation.z = -Math.atan2(y, run);
        ray.scale.x = Math.hypot(y, run) / RAY_LENGTH;
        ray.fixture = f;
        ray.midX = x + dx*run*.5; ray.midY = y*.5; ray.midZ = startZ + dz*run*.5;
        ray.visible = false;
        rays.push(ray); S.addChild(fixtures, ray);
      }
    }
    for (const f of FURNITURE) {
      if (f.kind === "bar") for (const dx of f.stools) S.addChild(environment, node(f.x < 0 ? geo.stool : geo.tealStool, f.x + dx, 0, f.z + f.hz + .32));
      else if (f.kind === "sofa" || f.kind === "wallSofa") {
        const n = node(geo.sofa, f.x, 0, f.z), inward = -Math.sign(f.x);
        n.rotation.y = f.x < 0 ? Math.PI : 0; S.addChild(environment, n);
        if (f.kind === "wallSofa") for (const dz of SOFA_CUSHIONS)
          wallSeats.push({ node: n, label: "Couch", x: f.x + inward * .065, z: f.z + dz, yaw: inward * Math.PI / 2, top: .40, floor: 0 });
      }
      // Facing its `yaw`: the piece's front looks down -x, so it turns by a quarter more.
      else if (f.kind === "armchair") { const n = node(geo.armchair, f.x, 0, f.z); n.rotation.y = f.yaw + Math.PI / 2; S.addChild(environment, n); }
      else if (f.kind === "lowTable") S.addChild(environment, node(geo.lowTable, f.x, 0, f.z));
      else if (f.kind === "palm") S.addChild(environment, node(geo.palm, f.x, 0, f.z));
      else if (f.kind === "ropePost") S.addChild(environment, node(geo.post, f.x, 0, f.z));
      else if (f.kind === "cage") {
        // Turned to face the room from the canopy's front, centred on the booth.
        const sign = node(geo.cashier.geometry, f.x - f.hx + 0.22, 3.25, f.z - (geo.cashier.width - 0.24) / 2);
        // (drawn over its board on Canvas 2D, whose faces are sorted whole)
        sign.rotation.y = -Math.PI / 2; sign.depthBias = -1.4; S.addChild(environment, sign);
      }
    }
    S.addChild(environment, hall.root, statues.root);
    // The gaming tables and their staff, on the set this room is built on.
    const games = BL.pokerGames.build(GAMES, { lite, dress: { jacket: geo.jacket, sleeve: geo.sleeve, cuff: geo.cuff }, scale: DEALER_SCALE });
    S.addChild(environment, games.root);
    const blackjack = BL.blackjackFloor.build(BLACKJACK, geo, lite);
    const waterfrontSign = BL.blackjackFloor.wayfinder(lite);
    S.addChild(environment, waterfrontSign);
    for (const t of blackjack) S.addChild(environment, t.root);
    const cashier = BL.pokerCashier.create({ cage: FURNITURE.find(f => f.kind === "cage"), dress: { jacket: geo.jacket, sleeve: geo.sleeve, cuff: geo.cuff }, scale: DEALER_SCALE, lite });
    S.addChild(environment, cashier.root);
    const signY = 6.4;
    for (const sheet of geo.vaultRime) S.addChild(environment, node(sheet, 0, 0, -BL.pokerGlazing.END_Z));
    S.addChild(environment, node(geo.vaultSign, -6, signY, -36.18),
      node(geo.title.geometry, -6, signY, -35.85));
    return { root, updateInstruments, tables, wallSeats, fixtures, sparkle, rays, hall, statues, floor, vault, glazing, games, blackjack, waterfrontSign, cashier };
  };
  // Banana Club's fittings as axis-aligned boxes (centre, half-extents) in room coordinates; the geometry is built from
  // the same table. `solid` ones stop walkers, while the high-roller corner is only a mark round the high-roller table.
  // Beside the tables on the side aisles' side (x 17) and the promenade's (x 5.5), clear of the chairs, the cross aisles'
  // gaming tables, the fountain's ring and the high-roller's ropes.
  const CONVERSATION_SPOTS = [...[-17, 17].flatMap(x => [22.5, 7.5, 0, -7.5].map(z => [x, z])), ...[-5.5, 5.5].flatMap(x => [22.5, 7.5, -7.5].map(z => [x, z])), [-5.5, -22.5]];
  // The high-roller table (MT. GOX, gold pinstripe) at the east bank's back row.
  const HIGH_ROLLER = 7;
  const FURNITURE = Object.freeze([
    { kind: "lift", x: BL.pokerVault.LIFT.x, z: BL.pokerVault.LIFT.z, hx: BL.pokerVault.LIFT.half, hz: BL.pokerVault.LIFT.half, solid: true },
    { kind: "bar", x: 10, z: -34.55, hx: 8, hz: 1.65, solid: true, stools: [-6,-3,0,3,6] },
    // Each table's sign and its theme piece's side table, boxed round as turned (SIGN_YAW).
    ...TABLES.flatMap(t=>[{kind:"eraSign",x:t.x+SIGN_X,z:t.z+SIGN_Z,hx:.85,hz:.65,solid:true},{kind:"eraStand",x:t.x+STAND_X,z:t.z+STAND_Z,hx:.53,hz:.48,solid:true}]),
    {kind:"founderChair",x:TABLES[0].x+FOUNDER.x,z:TABLES[0].z+FOUNDER.z,hx:1.04,hz:.81,solid:true},
    { kind: "cage", x: 22.4, z: 31, hx: 1.0, hz: 2.5, solid: true },
    // The occupied bays sit between plinths. Each couch and its seat targets use the same wall anchor.
    ...[-1, 1].flatMap(side => [-1, 1].map(s =>
      ({ kind: "wallSofa", x: sofaX(side), z: s * (side < 0 ? 13.5 : 12.5), hx: .6, hz: 2, solid: true }))),
    // Keep the west corner beside the Bitcoin book open. Its party sits at the arrival end of the wall.
    // The east lounge backs onto its coping. The west lounge keeps its floor panel on the old wall line,
    // clear of the waterfront blackjack aisle.
    ...[-1, 1].flatMap(side => {
      const x = side < 0 ? -22.6 : sofaX(side), z = BL.pokerFloor.loungeZ(side);
      return [
        { kind: "sofa", x, z, hx: .6, hz: 2, solid: true },
        { kind: "lowTable", x: x - side * 2, z, hx: .5, hz: .9, solid: true },
        { kind: "palm", x: x - side * .3, z: z + side * 2.4, hx: .35, hz: .35, solid: true },
        { kind: "armchair", x: x - side * 3.55, z: z - .9, hx: .45, hz: .48, yaw: side * Math.PI / 2, solid: true },
        { kind: "armchair", x: x - side * 3.55, z: z + .9, hx: .45, hz: .48, yaw: side * Math.PI / 2, solid: true },
        { kind: "armchair", x: x - side * 2, z: z - 2.35, hx: .48, hz: .45, yaw: 0, solid: true },
        { kind: "armchair", x: x - side * 2, z: z + 2.35, hx: .48, hz: .45, yaw: Math.PI, solid: true }
      ];
    }),
    // The high-roller table's ropes on its promenade side, outside its chairs, and its inlay round it.
    ...[-3.1,-1.1,1.1,3.1].map(dz=>({kind:"ropePost", x:TABLES[HIGH_ROLLER].x-4.4, z:TABLES[HIGH_ROLLER].z+dz, hx:.2,hz:.2,solid:true})),
    ...[-2.1,2.1].map(dz=>({kind:"rope", x:TABLES[HIGH_ROLLER].x-4.4,z:TABLES[HIGH_ROLLER].z+dz,hx:.1,hz:1,solid:true})),
    { kind: "highRoller", x: TABLES[HIGH_ROLLER].x, z: TABLES[HIGH_ROLLER].z, hx: 4, hz: 4, solid: false },
    { kind: "hourglass", x: BL.pokerHourglass.X, z: BL.pokerHourglass.Z, hx: BL.pokerHourglass.RADIUS, hz: BL.pokerHourglass.RADIUS, solid: true },
    // The gaming tables (turned only by half turns, so their boxes keep their own half-extents).
    ...GAMES.map((g, game) => ({ kind: "game", game, x: g.x, z: g.z, hx: BL.pokerGames.FOOT[g.kind].hx, hz: BL.pokerGames.FOOT[g.kind].hz, solid: true })),
    // Each statue from its plinth's back edge to as far as it reaches toward the room, and as wide as it reaches, so no
    // head meets a held piece above the plinth.
    ...BL.pokerStatues.SLOTS.map(s => {
      const P = BL.pokerStatues.PLINTH, hx = (P.w / 2 + P.reach) / 2, out = Math.sign(s.x);
      return { kind: "plinth", x: s.x + out * (P.w / 2 - hx), z: s.z, hx, hz: Math.max(P.w / 2, P.side), solid: true };
    })
  ].map(f => Object.freeze(f)));
  const solids = FURNITURE.filter(f => f.solid).concat(BL.blackjackFloor.blocks(BLACKJACK), GAMES.map(g => {
    const p = BL.pokerGames.STAFF[g.kind], c = Math.cos(g.yaw), s = Math.sin(g.yaw);
    return { x: g.x + c*p.x + s*p.z, z: g.z - s*p.x + c*p.z, hx: BL.pokerGames.STAFF_HALF, hz: BL.pokerGames.STAFF_DEPTH };
  }));
  // Most crowd queries are a single stride. Overlap the 6 m cells by 1 m so a short
  // step across a seam still has every possible blocker in its starting cell's list.
  const CELL = 6, PAD = 1, COLS = 8 + BL.pokerFloor.WEST_EXTENSION / CELL, ROWS = 12, GRID_X = -24 - BL.pokerFloor.WEST_EXTENSION, GRID_Z = -36;
  const solidCells = Array.from({ length: COLS * ROWS }, (_, i) => {
    const x = GRID_X + i % COLS * CELL, z = GRID_Z + Math.floor(i / COLS) * CELL;
    return solids.filter(f => f.x + f.hx >= x - PAD && f.x - f.hx <= x + CELL + PAD &&
      f.z + f.hz >= z - PAD && f.z - f.hz <= z + CELL + PAD);
  });
  // The room is rebuilt per visit but this module lives for the page, so the scene puts lite back off in `leave`.
  const setLite = on => { lite = on; K.setLite(on); };
  const F = BL.pokerFountain;
  // Whether the segment, grown by r, crosses box f: a slab test on t in [0, 1], so a zero-length step tests its point.
  const crosses = (ax, az, bx, bz, r, f) => {
    let lo = 0, hi = 1;
    const dx = bx - ax, dz = bz - az, x0 = f.x - f.hx - r, x1 = f.x + f.hx + r, z0 = f.z - f.hz - r, z1 = f.z + f.hz + r;
    if (dx === 0) { if (ax <= x0 || ax >= x1) return false; } else {
      const p = (x0 - ax) / dx, q = (x1 - ax) / dx;
      lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
      if (lo >= hi) return false;
    }
    if (dz === 0) return az > z0 && az < z1;
    const p = (z0 - az) / dz, q = (z1 - az) / dz;
    return Math.max(lo, Math.min(p, q)) < Math.min(hi, Math.max(p, q));
  };
  // `live` tests each chair where it stands (`chairOut`); otherwise every chair is taken as drawn out, for what is laid
  // once and must hold whatever the tables do: the crowd's lattice, its places round the room.
  const walkableAt = (ax, az, bx, bz, actor, live) => {
    const r = actor?.bodyRadius || 0.4;
    // Leave room to reach the glass, but never continue through the wall behind it.
    const rear = Math.abs(bx) < BL.bifrostModels.WINDOW.halfW - r ? REAR_WALL_Z - 0.01 : 35.5 - r;
    if (bx < -23 - BL.pokerFloor.WEST_EXTENSION + r || !BL.pokerTerrace.clear(ax, az, bx, bz, r) || bz < -35.5 + r || bz > rear) return false;
    const vx = bx - ax, vz = bz - az, dd = vx * vx + vz * vz, chairRadius2 = (r + CHAIR_RADIUS) ** 2;
    const rx = WALK_A + r, rz = WALK_B + r, dx = vx / rx, dz = vz / rz, d = dx * dx + dz * dz;
    const left = Math.min(ax, bx) - r - TABLE_HX, right = Math.max(ax, bx) + r + TABLE_HX;
    const near = Math.min(az, bz) - r - TABLE_HZ, far = Math.max(az, bz) + r + TABLE_HZ;
    // A swept ellipse catches a fast step through a table, not just its endpoint.
    for (let i = 0; i < TABLES.length; i++) {
      const t = TABLES[i];
      if (t.x < left || t.x > right || t.z < near || t.z > far) continue;
      const x = (ax - t.x) / rx, z = (az - t.z) / rz;
      const u = d ? Math.max(0, Math.min(1, -(x * dx + z * dz) / d)) : 0;
      if ((x + u * dx) ** 2 + (z + u * dz) ** 2 < 1) return false;
      for (let j = 0; j < SEATS.length; j++) {
        const s = SEATS[j], at = live ? chairOut[i * SEATS.length + j] : CHAIR_OUT;
        const sx = t.x + s.edgeX + s.nx * at, sz = t.z + s.edgeZ + s.nz * at;
        const k = dd ? Math.max(0, Math.min(1, ((sx - ax) * vx + (sz - az) * vz) / dd)) : 0;
        if ((ax + k * vx - sx) ** 2 + (az + k * vz - sz) ** 2 < chairRadius2) return false;
      }
    }
    for (const tree of holidayTrees) if (crosses(ax, az, bx, bz, r, tree)) return false;
    let blockers = solids;
    if (Math.abs(vx) + r <= PAD && Math.abs(vz) + r <= PAD) {
      const col = Math.floor((ax - GRID_X) / CELL), row = Math.floor((az - GRID_Z) / CELL);
      if (col >= 0 && col < COLS && row >= 0 && row < ROWS) blockers = solidCells[row * COLS + col];
    }
    for (let i = 0; i < blockers.length; i++) if (crosses(ax, az, bx, bz, r, blockers[i])) return false;
    // The swept step must clear the Charging Bull’s plinth, including the walker’s own radius.
    const k = dd ? Math.max(0, Math.min(1, ((F.X - ax) * vx + (F.Z - az) * vz) / dd)) : 0;
    return (ax + k * vx - F.X) ** 2 + (az + k * vz - F.Z) ** 2 >= (F.RADIUS + r) ** 2;
  };
  const walkable = (ax, az, bx, bz, y, height, actor) => walkableAt(ax, az, bx, bz, actor, true), walkableNow = walkable;
  const planWalkable = (ax, az, bx, bz, y, height, actor) => walkableAt(ax, az, bx, bz, actor, false);
  /** Writes into `out` the nearest point, on rings 0.5 m apart out to 4 m in sixteen directions, where a body may stand
   *  (`plan`: whatever the chairs do). */
  const nearestClear = (x, z, actor, out, plan = false) => {
    const walkable = plan ? planWalkable : walkableNow;
    out.x = x; out.z = z;
    if (walkable(x, z, x, z, 0, 2, actor)) return out;
    for (let ring = 1; ring <= 8; ring++) {
      const d = ring * 0.5;
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
        if (walkable(px, pz, px, pz, 0, 2, actor)) { out.x = px; out.z = pz; return out; }
      }
    }
    throw new Error(`pokerModels.nearestClear: nothing clear within 4 m of (${x}, ${z})`);
  };
  // The crowd's named places, `{ kind, x, z, yaw, table }` with yaw facing (sin, cos) and `table` -1 off the rails:
  // four rail spots a table, the strolls down the promenade and the side aisles, the door, small conversation groups
  // (`group`, two to four places round a middle, each facing it) in the arrival band, by the fountain and down the
  // promenade, places at the side walls looking out (`glass`, in pairs), the bar stools, places
  // standing at the bar between them, the cage's window, a bouncer's place by each rope, and the lounges' seats
  // (`lounge`, with `seat` "sofa" or "armchair" and `side` -1 or 1), which only their residents sit in. Stools and
  // seats stand inside their furniture, being sat on (a lounge seat where the resident's hip rests on its cushion); a standing spot inside something is moved out (a rail spot along
  // its own line from the table, dropped past 1.5 m). Laid once a page.
  let spotList = null;
  const STAND = { bodyRadius: 0.5 }, STROLL_Z = [30, 15, 0, -15, -30], STROLL_MID = [22.5, 11.25, 7.5, -7.5, -11.25, -22.5];
  const OUT_OF_LOUNGE = { [-30]: -21, [-22.5]: -15 };
  const GROUPS = [[-14, 31.2, 4], [-6, 30.6, 3], [6, 30.6, 4], [14, 31, 3], [0, 4.9, 3], [0, -4.9, 4], [0, 15, 3], [0, -15, 3]], GROUP_R = 0.85;
  // Keep the window watchers beyond the ends of each wall’s spectator couches.
  const GLASS_Z = [22, 10, 3, -10, -23], GLASS_Z_EAST = [22, 15.8, 3, -15.8, -23], GLASS_X = 22.1;
  const spots = () => {
    if (spotList) return spotList;
    const list = [], clear = { x: 0, z: 0 };
    const add = (kind, x, z, yaw, table = -1) => list.push(Object.freeze({ kind, x, z, yaw, table }));
    const stand = (kind, x, z, yaw) => { nearestClear(x, z, STAND, clear, true); add(kind, clear.x, clear.z, yaw); };
    TABLES.forEach((t, i) => {
      // Four lines out from the table's corners (the old layout's 3.4 by 5.3, times TABLE_K), a watcher at the first clear place on
      // each and a second ring a step further back behind the first.
      // At Satoshi's table the two rear-left spectators stand between the dealer and the founder's chair.
      const rearLeft = i === 0 ? -1.0 : -3.4;
      for (const [ox, oz] of [[rearLeft, -5.3], [3.4, -5.3], [-3.4, 5.3], [3.4, 5.3]].map(([x, z]) => [x * TABLE_K, z * TABLE_K])) {
        const len = Math.hypot(ox, oz), ux = ox / len, uz = oz / len;
        let from = 0;
        for (let ring = 0; ring < 2; ring++) for (let d = from; d <= from + 1.5; d += 0.25) {
          const x = t.x + ox + ux * d, z = t.z + oz + uz * d;
          if (planWalkable(x, z, x, z, 0, 2, STAND)) { add("rail", x, z, Math.atan2(-ux, -uz), i); from = d + 1.1; break; }
        }
      }
    });
    // The side aisles' last strolls toward the bar stop short of the lounges (`OUT_OF_LOUNGE`), so nobody stands among
    // the armchairs in front of the women.
    const aisle = (x, z) => {
      // Keep strollers short of the west bar end as well as the occupied seating bay.
      if (x < 0 && z > 0) return -(OUT_OF_LOUNGE[-z] ?? -z);
      return x ? OUT_OF_LOUNGE[z] ?? z : z;
    };
    for (const z of STROLL_Z) for (const x of [-20, 0, 20]) stand("stroll", x, aisle(x, z), 0);
    for (const z of STROLL_MID) for (const x of [-20, 0, 20]) if (x || Math.abs(z) > 6) stand("stroll", x, aisle(x, z), 0);
    for (const x of [-3, 3]) stand("door", x, 33, Math.PI);
    // Three guests face each other in the open aisles.
    for (const [gx, gz] of CONVERSATION_SPOTS) for (let k = 0; k < 3; k++) {
      const a = (k + 0.5) * 2 * Math.PI / 3 + gz * 0.1;
      nearestClear(gx + Math.sin(a) * 0.95, gz + Math.cos(a) * 0.95, STAND, clear, true);
      add("group", clear.x, clear.z, Math.atan2(gx - clear.x, gz - clear.z));
    }
    for (const [gx, gz, n] of GROUPS) for (let k = 0; k < n; k++) {
      const a = (k + 0.5) * 2 * Math.PI / n + gx * 0.1;
      nearestClear(gx + Math.sin(a) * GROUP_R, gz + Math.cos(a) * GROUP_R, STAND, clear, true);
      add("group", clear.x, clear.z, Math.atan2(gx - clear.x, gz - clear.z));
    }
    for (const side of [-1, 1]) for (const z of side < 0 ? GLASS_Z : GLASS_Z_EAST) for (const dz of [-0.6, 0.6]) stand("glass", side * GLASS_X - (side < 0 ? BL.pokerFloor.WEST_EXTENSION : 0), z + dz, side * Math.PI / 2);
    // The gaming tables' places: guests round each, facing it, and the craps shooter's at its end (`slot` its index in
    // `pokerGames.SPOTS`, `role` "guest" or "shooter").
    GAMES.forEach((g, game) => BL.pokerGames.spotsFor(g).forEach((s, slot) => list.push(Object.freeze({ kind: "game", x: s.x, z: s.z, yaw: s.yaw, table: -1, game, slot, role: s.role }))));
    for (const f of FURNITURE) {
      const side = -Math.sign(f.x);
      if (f.kind === "bar") {
        for (const dx of f.stools) add("stool", f.x + dx, f.z + f.hz + .24, Math.PI);
        for(const end of [-1,1])stand("bar",f.x+end*(f.hx-.75),f.z+f.hz+.95,Math.PI);
        for(let i=1;i<f.stools.length;i++){
          const x=f.x+(f.stools[i-1]+f.stools[i])/2;
          if(Math.abs(x)>4)stand("bar",x,f.z+f.hz+.95,Math.PI);
        }
      } else if (f.kind === "sofa") for (const dz of SOFA_CUSHIONS) list.push(Object.freeze({ kind: "lounge", x: f.x + side * .065, z: f.z + dz, yaw: side * Math.PI / 2, table: -1, seat: "sofa", side: -side }));
      else if (f.kind === "armchair") list.push(Object.freeze({ kind: "lounge", x: f.x+.185*Math.sin(f.yaw), z: f.z+.185*Math.cos(f.yaw), yaw: f.yaw, table: -1, seat: "armchair", side: Math.sign(f.x) }));
      else if (f.kind === "cage") add("cage", f.x + side * 1.6, f.z, -side * Math.PI / 2);
      else if (f.kind === "rope") add("rope", f.x + side, f.z, side * Math.PI / 2);
    }
    spotList = Object.freeze(list);
    return spotList;
  };
  // The bar wings', the cage's and the fountain's soft warm lights, eight floats each (x, y, z, range, r, g, b, 0), after
  // the room's HALL_SLOTS (eleven).
  const CLUB_LIGHTS = Float32Array.from([-10, 3, -35.6, 9, 1, 0.7, 0.4, 0, 10, 3, -35.6, 9, 1, 0.7, 0.4, 0, 20.6, 2.4, 31, 7, 1, 0.85, 0.55, 0,
    BL.pokerFountain.X, 3.6, BL.pokerFountain.Z, 6, 0.8, 0.72, 0.56, 0]);
  // The colonnade: a warm light low before each statue's plinth, where its uplight cups stand, so the figures
  // read lit from below against the night through the glass, and the sill and glass round them catch it. After every
  // other light, so a tier that keeps fewer drops them first (the scene counts them only on the tier that keeps all).
  const COLONNADE = Float32Array.from(BL.pokerStatues.SLOTS.flatMap(({ x, z }) => [x - Math.sign(x) * 0.9, 0.25, z, 6, 2.2, 1.7, 1.15, 0]));
  // One warm light a lounge, from its table lamps, after the colonnade's and counted on the top WebGL tier alone with it,
  // so the women on the sofas and in the armchairs read lit, not dark against the night.
  const LOUNGE_LIGHTS = Float32Array.from(FURNITURE.filter(f => f.kind === "lowTable").flatMap(f => [f.x, 1.3, f.z, 6.5, 1.9, 1.35, 0.8, 0]));
  // One warm light a gaming table, from its lamp, after the lounges' and counted on the top WebGL tier alone with them:
  // the four fit the tier's 32 after the 25 before them.
  const GAME_LIGHTS = Float32Array.from(GAMES.flatMap(g => [g.x, 3.6, g.z, 7, 1.6, 1.2, 0.75, 0]));
  // The one sitting pose for a caveman at a table, the same for every figure: the legs forward over the chair and both
  // arms brought forward to the rail. Standing restores the original leg meshes and the crew's resting rotations.
  const SIT_LEGS = -1.35, SIT_ARMS = -0.9, STAND_ARMS = -0.2;
  // Bend the calf in the leg's local space. Cutting crossing faces at the fold keeps
  // the long voxel faces and their shorter neighbours joined along the kneecap.
  const folded = new WeakMap(), straight = new WeakMap();
  const foldedLeg = source => {
    if (folded.has(source)) return folded.get(source);
    const storage = BL.compactGeometry?.storageOf(source), verts = source.verts || storage?.verts;
    if (!verts?.length) return source;
    const out = M.geometry(), c = Math.cos(-SIT_LEGS), s = Math.sin(-SIT_LEGS);
    let bottom = Infinity, top = -Infinity;
    for (let i=1;i<verts.length;i+=3) { bottom=Math.min(bottom,verts[i]); top=Math.max(top,verts[i]); }
    const knee=bottom+(top-bottom)*.40, band=(top-bottom)*.085;
    const cuts=[knee-band,knee+band], raw=Array.from(verts), crossings=new Map();
    const split=(indices,y) => {
      const lower=[], upper=[];
      let a=indices[indices.length-1];
      for (const b of indices) {
        const ay=raw[a*3+1], by=raw[b*3+1];
        if ((ay<y && by>y)||(ay>y && by<y)) {
          const key=Math.min(a,b)+"/"+Math.max(a,b)+"/"+y;
          let n=crossings.get(key);
          if (n===undefined) {
            const f=(y-ay)/(by-ay); n=raw.length/3; crossings.set(key,n);
            raw.push(raw[a*3]+f*(raw[b*3]-raw[a*3]),y,raw[a*3+2]+f*(raw[b*3+2]-raw[a*3+2]));
          }
          lower.push(n); upper.push(n);
        }
        if (by<=y) lower.push(b);
        if (by>=y) upper.push(b);
        a=b;
      }
      return [lower,upper].filter(poly=>poly.length>=3);
    };
    for(let j=0;j<(storage?.count ?? source.faces.length);j++) {
      const f=storage ? BL.compactGeometry.copyFace(source,j) : source.faces[j];
      let pieces=[Array.from(f.i)];
      for(const cut of cuts) pieces=pieces.flatMap(poly=>poly.some(i=>raw[3*i+1]<cut)&&poly.some(i=>raw[3*i+1]>cut)?split(poly,cut):[poly]);
      for(const i of pieces) out.faces.push({...f,i});
    }
    for(let i=0;i<raw.length;i+=3) {
      const y=raw[i+1], z=raw[i+2], k=Math.max(0,Math.min(1,(knee+band-y)/(2*band)));
      out.verts.push(raw[i],y+k*((c-1)*(y-knee)-s*z),z+k*(s*(y-knee)+(c-1)*z));
    }
    out.characterPart=true;
    folded.set(source,out); straight.set(out,source); return out;
  };
  const bendLeg = (leg,on) => {
    const g=leg?.geometry;
    if(g && on && !straight.has(g)) leg.geometry=foldedLeg(g);
    else if(g && !on && straight.has(g)) leg.geometry=straight.get(g);
  };
  const bendKnees = (p,on) => { bendLeg(p.legR,on); bendLeg(p.legL,on); };
  const spectatorLegs = (p, seated) => {
    bendKnees(p, seated);
    const angle = seated ? SIT_LEGS : 0;
    if (p.legL) p.legL.rotation.x = angle;
    if (p.legR) p.legR.rotation.x = angle;
  };
  const sitPose = cave => {
    const p = cave.parts;
    spectatorLegs(p, true);
    if (p.armL) p.armL.rotation.x = SIT_ARMS; if (p.armR) p.armR.rotation.x = SIT_ARMS;
  };
  const standPose = cave => {
    const p = cave.parts;
    spectatorLegs(p, false);
    if (p.armL) p.armL.rotation.x = STAND_ARMS; if (p.armR) p.armR.rotation.x = STAND_ARMS;
  };
  // The point lights the hall changes every frame: one a table, the selected table's first, then the three chandeliers'
  // (from CHANDELIER_SLOT); the fixed lamps follow from HALL_SLOTS.
  const CHANDELIER_SLOT = TABLES.length, HALL_SLOTS = TABLES.length + 3;
  BL.pokerModels = { LIGHTNING, CHANDELIER_LIGHT_Y, CHANDELIER_SLOT, HALL_SLOTS, TABLE_K, CARD_K, CARD_W, CARD_L, CHIP_R, BOARD_GAP, BOARD_PITCH, FELT_A, FELT_B, RAIL_A, RAIL_B, TOP_A, TOP_B, WALK_A, WALK_B, EDGE_A, EDGE_B, TABLE_HX, TABLE_HZ, CHAIR_RADIUS,
    PLAQUE_HW, PLAQUE_HD, CHAIR_TUCK, CHAIR_SEATED, CHAIR_OUT, HIP_FWD, ZONES, ZONE_RING, DEALER_Z, DEAL_FROM, DEAL_RUN, FELT_Y, RAIL_TOP, SEAT_TOP, SIT_HIP, DEALER_SCALE, sitY, BEAD_Y, TABLES, BLACKJACK, ROW_GAP, GAMES, SEATS,
    SIGN_X, SIGN_Z, SIGN_YAW, STAND_X, STAND_Z, STAND_Y, FOUNDER, REAR_WALL_Z, PORTAL_Z, EXIT_Z, FURNITURE, HIGH_ROLLER, geometry, card, CARD_LIFT, cardRise, riseCards, build, holidays, walkable, planWalkable, crosses, setLite, nearestClear,
    chairOut, seatChair, stepChairs, chairHip, seatFwd, SEAT_FRONT, SEAT_HALF, CLUB_LIGHTS, COLONNADE, LOUNGE_LIGHTS, GAME_LIGHTS, spots, bendKnees, spectatorLegs, sitPose, standPose };
})();
