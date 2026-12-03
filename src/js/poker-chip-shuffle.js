// The Ember Den's one-handed chip shuffle: a seated player riffles two short stacks of their own chips together under
// their palm, splits the pile and goes again, whenever they like while seated, until they stop it or stand up; a peek
// only pauses it, the chips settling flat where they are until the hand is back.
// The chips are the seat's own, lent off its columns (poker-chips.js `lend`) and put back after; it adds the table sounds
// (poker-hud.js `tableSound`) and the seated look's reach (poker-tells.js `peek`), and no message: a shuffle goes to the
// room as one bit of the pose (`BIT` of the visual flags, as a peek's `PEEK_BIT`), so everyone in the room, seated or
// walking the floor, sees and hears it at that chair, and a page from before it ignores the bit.
//
// The motion is a real one-handed shuffle's (LOOP 2.70 s, `D` its five phases): grip, lean (the stacks' inner edges are
// lifted, each tipping LEAN outward), riffle (one chip every 0.059 s or so, from the bottom, finger side first and
// then each side in turn, each coming to rest level with its inner rim on the other side's last chip, so the two columns
// mesh upright), push (they slide into each other as one pile), split (the top half to the thumb side). No chip cuts another, and
// it is a real out-shuffle: the colours mix and come back. Sizes are the chip's own before CARD_K (`R`, `H`), scaled by it where they are placed. `solve(tau, out)`
// writes each merged slot's centre and tilt at `tau` of a loop into `out` (4 numbers a slot) and allocates nothing;
// `events(from, to, fn)` calls `fn(kind)` for each chip landing ("shuffle") or squaring tap ("square") in that stretch
// of a loop. Both load in Node with no other module.
//
// `create(opts)` is the room's: one state a chair (on, its time, its chips and their order), the chair's own chips moved
// in the hand at the tables drawn, sound at the table the visitor hears, and the right hand palm down over the chips.
// `want(k, on, now)` starts or stops chair k, at most once every HOLD seconds whichever way, so a flapping bit or a key
// held down floods neither the room nor the sound; `stop(k)` stops it at once, `pause(k, on)` a peek, and `drop(k)` for a chair that
// changed hands; `yield(cave, k)` gives the fist back to an emote or a tell. Nothing allocates past `create`.
(() => {
  "use strict";
  const BL = window.BL;
  const N = 5, T = 2 * N, R = 0.17, H = 0.055, GAP = 0.012, LEAN = 0.3, INTER = 0.05;
  const D = Object.freeze([0.30, 0.35, 0.80, 0.55, 0.70]), B = Object.freeze([0, 0.30, 0.65, 1.45, 2.00, 2.70]), LOOP = B[5];
  const DUR = D[2] * 0.3, STAGGER = (D[2] * 0.96 - DUR) / (T - 1);
  // The pose's visual flags (crew.js `visualState` v[3]): 64 is the seated peek (scene-poker.js PEEK_BIT); 128 is free.
  const BIT = 128, HOLD = 0.6;
  // Each chip lands as its hop comes down (`LANDS`), the pile is tapped square twice (`TAPS`) and the top half is set
  // down at the split's end (`SET`).
  const LANDS = Float32Array.from({ length: T }, (_, k) => B[2] + k * STAGGER + DUR * 0.92);
  const TAPS = Float32Array.of(B[3] + 0.36, B[3] + 0.48), SET = B[4] + D[4] * 0.92;
  // Paused, the chips stand as two level stacks one before the other, clear of the cards' side where the shuffle's lie over
  // their edge: each slot goes there (and back) in SETTLE seconds.
  const SETTLE = 0.3;
  const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
  const smooth = u => { u = clamp01(u); return u * u * (3 - 2 * u); };
  const sstep = (a, b, x) => smooth((x - a) / (b - a));
  // Scratch for `solve`: each chip's eased drop and its share of the held stack's slide down after it.
  const E = new Float32Array(T), SP = new Float32Array(T);
  // Every merged slot's centre (x across the stacks, the thumb side -x; y up from the felt; z) and tilt about z at `tau`
  // seconds into a loop, written into `out` (4 numbers a slot, bottom first); slot k is the finger side's
  // chip k / 2 when k is even, the thumb side's when odd.
  const solve = (tau, out) => {
    let ph = 4;
    for (let i = 0; i < 5; i++) if (tau < B[i + 1]) { ph = i; break; }
    const u = clamp01((tau - B[ph]) / D[ph]);
    // The two stacks' lean, their inner edges lifted and their outer bottom edges on the felt.
    const th = ph < 1 ? 0 : ph === 1 ? LEAN * smooth(u) : LEAN, c = Math.cos(th), s = Math.sin(th), t3 = tau - B[2];
    for (let k = 0; k < T; k++) { const uk = clamp01((t3 - k * STAGGER) / DUR); E[k] = smooth(uk); SP[k] = sstep(0.35, 1, uk); }
    // How far from the middle each interlaced side stands: its rims INTER past it, then pushed all the way in.
    const side = (R - INTER) * (ph < 3 ? 1 : 1 - sstep(0, 0.72, u));
    const eh = ph === 4 ? smooth(u / 0.62) : 0, ed = ph === 4 ? Math.pow(sstep(0.5, 1, u), 1.6) : 0;
    const lift = ph === 4 ? 0.6 * H * Math.sin(Math.PI * clamp01(u / 0.7)) : 0;
    const xTop = -(R + GAP) * eh, xBot = (R + GAP) * eh, yTop = N * H * (1 - ed) + lift * (1 - ed);
    const tiltTop = ph === 4 ? 0.1 * Math.sin(Math.PI * clamp01(u / 0.8)) * (1 - ed) : 0;
    for (let k = 0; k < T; k++) {
      const sg = k % 2 === 0 ? 1 : -1, i = k >> 1;
      let x, y, rot = 0;
      if (ph < 3) {
        // Held: still in its leaning stack, which comes down as the chips under it drop.
        let below = 0;
        for (let q = k % 2; q < k; q += 2) below += SP[q];
        const v = (i - below + 0.5) * H, b = Math.min(i, below | 0), q0 = k % 2 + 2 * b, q1 = Math.min(q0 + 2, k);
        const edge = (q0 + (q1 - q0) * (below - b)) * H * th / LEAN;
        const hx = GAP + R * c + v * s, hy = edge + R * s + v * c;
        // Dropped: it lies level, its inner rim on the other side's last chip.
        const e = E[k];
        x = sg * (hx + (side - hx) * e); y = hy + ((k + 0.5) * H - hy) * e; rot = -sg * th * (1 - e);
      } else if (ph === 3) { x = sg * side; y = (k + 0.5) * H; }
      else if (k < N) { x = xBot; y = (k + 0.5) * H; }
      else { const v = (k - N + 0.5) * H; rot = tiltTop; x = xTop - v * Math.sin(rot); y = yTop + v * Math.cos(rot); }
      out[k * 4] = x; out[k * 4 + 1] = y; out[k * 4 + 2] = 0; out[k * 4 + 3] = rot;
    }
    return out;
  };
  // The loop's sounds in (from, to], both within one loop: a soft click for each chip landing, a tap for each squaring
  // tap and for the top half set down.
  const events = (from, to, fn) => {
    for (let k = 0; k < T; k++) if (LANDS[k] > from && LANDS[k] <= to) fn("shuffle");
    for (let k = 0; k < TAPS.length; k++) if (TAPS[k] > from && TAPS[k] <= to) fn("square");
    if (SET > from && SET <= to) fn("square");
  };
  // One loop's out-shuffle of chair c's order (`ord`, T ids a chair: thumb side then finger side, bottom first): the merged pile (finger side's first chip at the bottom, then each side in turn) is cut, its bottom half the
  // finger side.
  const MERGED = new Int8Array(T);
  const shuffleOnce = (ord, c) => {
    const o = c * T;
    for (let i = 0; i < N; i++) { MERGED[2 * i] = ord[o + N + i]; MERGED[2 * i + 1] = ord[o + i]; }
    for (let i = 0; i < N; i++) { ord[o + N + i] = MERGED[i]; ord[o + i] = MERGED[N + i]; }
  };

  // The room's shuffles. `chips`, the room's chips a table (poker-chips.js `create(...).tables`); `sound(kind, level, pan)`,
  // a click or tap at the visitor's table.
  // The hand is palm down over the chips, its fingers' underside OVER off the pile's top and the fist
  // (thumb aside) centred on it: its own middle, which the arm places, BACK_BY palms nearer the sitter. The chips lie CLEAR of the next seat's.
  const OVER = 0.006, BACK_BY = 0.42, CLEAR = 0.01, FADE = 0.3;
  // A fist's underside in its own frame, as (palm side, toward the knuckles), in the fist's `palm`s: the fingers' folds of
  // hero-body.js `FINGER`, without the thumb.
  const UNDER = [[1, 0.73], [0.84, 0.98], [0.38, 1.35], [0.09, 1.43]];
  const create = ({ chips, sound }) => {
    const P = BL.pokerModels, C = BL.pokerChips, K = P.CARD_K, chairs = chips.length * 9;
    const on = new Uint8Array(chairs), t = new Float64Array(chairs), fade = new Float32Array(chairs), hold = new Float64Array(chairs);
    // The chips in each chair's hand (`got`, T a chair, by `ord`'s ids), whether it has them (`held`), and whether its hand is
    // over chips (`over`, until the reach has faded out).
    const got = new Int16Array(chairs * T), held = new Uint8Array(chairs), over = new Uint8Array(chairs), ord = new Int8Array(chairs * T), posed = new Uint8Array(chairs), slope = new Float32Array(chairs).fill(0.5);
    // Whether a peek has chair k's shuffle paused, and how far its chips have gone to rest.
    const paused = new Uint8Array(chairs), rest = new Float32Array(chairs);
    const reset = c => { for (let i = 0; i < T; i++) ord[c * T + i] = i; };
    // Each chair's shuffle place, table-local (x, z, the sitter's yaw): on the felt on the other side of the cards from its
    // stack, where the right hand rests, the two columns side by side along the felt's edge. The gap between the cards and
    // the next seat's chips is narrower than they are, so they lie over the edge of the cards by as much as keeps them
    // CLEAR of those chips. `top` is the pile's height over the felt now.
    const SPOT = new Float32Array(chairs * 3), top = new Float32Array(chairs).fill(N * H * K), APART = (R + GAP) * K, RK = R * K;
    for (let k = 0; k < chairs; k++) {
      const q = P.ZONES.seats[k % 9].cards, c = Math.cos(q.yaw), sn = Math.sin(q.yaw);
      let u = -(q.hw + CLEAR + APART + RK), v = -q.hd * 2;
      const X = (a, b) => q.x + c * a + sn * b, Z = (a, b) => q.z - sn * a + c * b, felt = a => {
        for (let n = 0; n < 24; n++) if ((X(a + RK * Math.cos(n * Math.PI / 12), v + RK * Math.sin(n * Math.PI / 12)) / P.FELT_A) ** 2 + (Z(a + RK * Math.cos(n * Math.PI / 12), v + RK * Math.sin(n * Math.PI / 12)) / P.FELT_B) ** 2 > 1) return false;
        return true;
      };
      const near = a => P.ZONES.seats.some((seat, i) => i !== k % 9 && Object.values(P.ZONES.styles).some(style => style.columns.some(col => {
        const st = seat.stack, cs = Math.cos(st.yaw), ss = Math.sin(st.yaw);
        return Math.hypot(X(a, v) - st.x - cs * col.side - ss * col.fwd, Z(a, v) - st.z + ss * col.side - cs * col.fwd) < 2 * RK + CLEAR;
      })));
      const settle = () => { v = -q.hd * 2; while (!felt(u - APART) || !felt(u + APART)) v += 0.002; };
      for (settle(); near(u - APART) || near(u + APART); settle()) u += 0.002;
      SPOT[k * 3] = X(u, v); SPOT[k * 3 + 1] = Z(u, v); SPOT[k * 3 + 2] = q.yaw;
    }
    const place = new Float32Array(T * 4);
    // Chair k's chips lent off its stack into its hand, or put back on it.
    const lift = k => { if (chips[(k / 9) | 0].lend(k % 9, got, k * T)) { held[k] = over[k] = 1; t[k] = 0; reset(k); } };
    const putBack = k => { if (held[k]) { chips[(k / 9) | 0].putBack(k % 9, got, k * T); held[k] = 0; } };
    // A bet takes the chips in a hand once the stack has no others.
    const whole = k => { for (let i = 0; i < T; i++) if (!chips[(k / 9) | 0].holds(k % 9, got[k * T + i])) return false; return true; };
    // Stopped, the chips put back at once.
    const stop = k => { on[k] = 0; putBack(k); };
    // Start (`on`) chair k at `now` (seconds), at most once every HOLD seconds, or stop it; answers whether it changed.
    const want = (k, wanted, now) => {
      if (!!wanted === !!on[k] || wanted && now < hold[k]) return false;
      if (wanted) { hold[k] = now + HOLD; on[k] = 1; t[k] = 0; reset(k); } else stop(k);
      return true;
    };
    // A chair whose sitter changed: whatever shuffled there stops now, so the new sitter starts clean.
    const drop = k => { stop(k); fade[k] = 0; hold[k] = 0; posed[k] = 0; over[k] = 0; paused[k] = 0; rest[k] = 0; };
    const pause = (k, is) => { paused[k] = is ? 1 : 0; };
    // The fist given back while an emote's gesture or a tell has the arms: the reach let go, the arms as they set them.
    const yieldTo = (cave, k) => { if (posed[k]) { posed[k] = 0; BL.pokerTells.unreach(cave); turnHand(cave, 0); } };
    // A frame: every shuffle's clock, its sounds where the visitor listens (`listen(i)`, the level 0 to 1 of table i, 0
    // for none, and `panOf`), and its chips in the hand where `drawn(i)` says table i is near enough and motion is allowed
    // (`full`); elsewhere they stay in their stack. One whose chips a bet took lifts others once the stack is at rest.
    let level = 0, panNow = 0;
    const play = kind => sound(kind, level, panNow);
    const update = (dt, view) => {
      for (let k = 0; k < chairs; k++) {
        if (!on[k] && !fade[k]) continue;
        const drawn = view.full && view.drawn((k / 9) | 0);
        if (held[k] && !(on[k] && drawn && whole(k))) putBack(k);
        if (on[k] && drawn && !held[k] && !paused[k]) lift(k);
        if (!drawn) over[k] = 0;
        const going = on[k] && !paused[k] && (held[k] || !drawn);
        if (going && held[k]) over[k] = 1;
        const still = rest[k];
        rest[k] = !held[k] ? 0 : paused[k] ? Math.min(1, still + dt / SETTLE) : Math.max(0, still - dt / SETTLE);
        if (held[k] && rest[k] !== still) draw(k);
        fade[k] = going ? Math.min(1, fade[k] + dt / FADE) : Math.max(0, fade[k] - dt / FADE);
        if (!fade[k]) over[k] = 0;
        // (the chips go on once they are back from their rest)
        if (going && !rest[k] && !still) {
          const i = (k / 9) | 0, was = t[k], now = was + dt, loopWas = was % LOOP;
          t[k] = now;
          level = view.listen(i, k);
          if (level > 0) {
            panNow = view.panOf(k);
            const loopNow = now % LOOP;
            if (loopNow >= loopWas) events(loopWas, loopNow, play); else { events(loopWas, LOOP, play); events(-1, loopNow, play); }
          }
          // A loop finished mixes the colours for the next.
          if (Math.floor(now / LOOP) !== Math.floor(was / LOOP)) shuffleOnce(ord, k);
          if (held[k]) draw(k);
        }
      }
    };
    // Chair k's chips where the shuffle has them now.
    const draw = k => {
      const b = k * 3, table = chips[(k / 9) | 0], yaw = SPOT[b + 2], c = Math.cos(yaw), sn = Math.sin(yaw);
      solve(t[k] % LOOP, place);
      const e = smooth(rest[k]);
      let most = 0;
      for (let m = 0; m < T; m++) {
        if (e) {
          place[m * 4] *= 1 - e; place[m * 4 + 3] *= 1 - e;
          place[m * 4 + 1] += (((m >> 1) + 0.5) * H - place[m * 4 + 1]) * e;
        }
        const on = m % 2 ? (2 * R + GAP) * K * e : 0;
        // (the thumb's side of a right hand is the sitter's left)
        const x = -place[m * 4], y = place[m * 4 + 1], tilt = -place[m * 4 + 3], high = y + H / 2 + R * Math.abs(Math.sin(tilt));
        if (high > most) most = high;
        // A chip stands on the middle of its underside.
        const along = (x + Math.sin(tilt) * H / 2) * K;
        table.carry(got[k * T + ord[k * T + (m % 2 ? 0 : N) + (m >> 1)]], SPOT[b] + c * along + sn * on, C.FELT + (y - Math.cos(tilt) * H / 2) * K, SPOT[b + 1] - sn * along + c * on, yaw, tilt);
      }
      top[k] = most * K;
    };
    // Chair k's figure (`cave`, at table i's seat j; `atTable` when it hangs under the table's node) over its sitting
    // pose this frame: the right fist hovers over the chips (poker-tells.js `handle`), and is let go when the shuffle has faded out. Call after the chair's own pose.
    const REST = Math.PI / 2, DOWN = new Float64Array(3);
    // The right forearm rolled about its own length by `e`, the hand with it, from how it hangs (`REST`, the palm to the
    // body) to palm down.
    const turnHand = (cave, e) => {
      const arm = cave.parts.forearmR, q = cave.parts.armR && cave.parts.armR.quaternion;
      if (!arm) return;
      if (!e && cave.parts.forearmL) cave.parts.forearmL.quaternion = null;
      if (!e || !q) { arm.quaternion = null; return; }
      BACK[0] = -q[0]; BACK[1] = -q[1]; BACK[2] = -q[2]; BACK[3] = q[3];
      BL.math.quat.rotateVec(DOWN, BACK, 0, -1, 0);
      const f = arm.rotation.x, c = Math.cos(f), sn = Math.sin(f), to = Math.atan2(DOWN[0], DOWN[2] * c - DOWN[1] * sn) - REST;
      const r = Math.atan2(Math.sin(to), Math.cos(to)) * e / 2, o = cave.forearmRoll || (cave.forearmRoll = new Float64Array(4));
      o[0] = Math.sin(f / 2) * Math.cos(r); o[1] = Math.cos(f / 2) * Math.sin(r); o[2] = Math.sin(f / 2) * Math.sin(r); o[3] = Math.cos(f / 2) * Math.cos(r);
      arm.quaternion = o;
    };
    const BACK = new Float64Array(4);
    const pose = (cave, k, atTable) => {
      const e = smooth(fade[k]);
      // No fist where no chips are in it (under reduced motion, at a far table): sound alone.
      if (!e || !over[k]) { if (posed[k]) { posed[k] = 0; BL.pokerTells.settle(cave); turnHand(cave, 0); } return; }
      posed[k] = 1;
      const i = (k / 9) | 0, Tb = P.TABLES[i], r = cave.root, ox = atTable ? 0 : Tb.x, oz = atTable ? 0 : Tb.z;
      const c = Math.cos(r.rotation.y), sn = Math.sin(r.rotation.y), sc = r.scale.y || 1;
      // The hand rides the pile's top, dipping to it with each squaring tap: lifted by as far as its underside hangs below
      // its middle with the forearm sloping down as it last did (`slope`, a sine).
      const tau = t[k] % LOOP, up = tau >= B[3] && tau < B[4] ? 0.008 * Math.abs(Math.cos(Math.PI * 2 * (tau - B[3]) / D[3])) : 0;
      const palm = cave.fist ? cave.fist.palm : 0.077, down = slope[k], flat = Math.sqrt(1 - down * down);
      let hang = 0;
      for (let n = 0; n < UNDER.length; n++) hang = Math.max(hang, UNDER[n][0] * flat + UNDER[n][1] * down);
      const yaw = SPOT[k * 3 + 2], back = BACK_BY * palm;
      const x = ox + SPOT[k * 3] - Math.sin(yaw) * back - r.position.x, wz = oz + SPOT[k * 3 + 1] - Math.cos(yaw) * back - r.position.z;
      const y = C.FELT + top[k] + OVER + up + hang * palm - r.position.y;
      BL.pokerTells.handle(cave, e, (x * c - wz * sn) / sc, y / sc, (x * sn + wz * c) / sc);
      turnHand(cave, e);
      const q = cave.parts.armR && cave.parts.armR.quaternion, f = cave.parts.forearmR;
      if (q && f) { BL.math.quat.rotateVec(DOWN, q, 0, -Math.cos(f.rotation.x), -Math.sin(f.rotation.x)); slope[k] = Math.min(0.95, Math.max(0, -DOWN[1])); }
    };
    // Over a peek's own reach, called before it (`take`) and after: the arms go from the shuffle to the cards as it fades
    // out, rather than at once.
    const KEPT = [new Float64Array(8), new Float64Array(8)], bent = new Float64Array(4);
    const bend = (f, out, at) => {
      const q = f.quaternion;
      if (q) for (let i = 0; i < 4; i++) out[at + i] = q[i];
      else { out[at] = Math.sin(f.rotation.x / 2); out[at + 1] = out[at + 2] = 0; out[at + 3] = Math.cos(f.rotation.x / 2); }
    };
    const leaveFor = (cave, k, take) => {
      const p = cave.parts;
      if (!posed[k] || !p.forearmL || !p.forearmR) return;
      for (let n = 0; n < 2; n++) {
        const a = (n ? p.armR : p.armL).quaternion, f = n ? p.forearmR : p.forearmL, to = KEPT[n];
        if (!a) continue;
        if (take) { for (let i = 0; i < 4; i++) to[i] = a[i]; bend(f, to, 4); f.quaternion = null; continue; }
        const own = cave.forearms || (cave.forearms = [new Float64Array(4), new Float64Array(4)]);
        bend(f, bent, 0);
        toward(a, to, 0, smooth(fade[k])); toward(bent, to, 4, smooth(fade[k]));
        own[n].set(bent); f.quaternion = own[n];
      }
    };
    const toward = (q, to, at, e) => {
      const s = q[0] * to[at] + q[1] * to[at + 1] + q[2] * to[at + 2] + q[3] * to[at + 3] < 0 ? -e : e;
      for (let i = 0; i < 4; i++) q[i] += to[at + i] * s - q[i] * e;
      const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      for (let i = 0; i < 4; i++) q[i] /= l;
    };
    return { want, stop, pause, drop, yield: yieldTo, update, pose, leaveFor, spot: SPOT, on: k => !!on[k], shown: k => fade[k] > 0, held: k => !!held[k],
      // How high chair k's chips stand under a peek's hand, 0 with none there.
      under: k => held[k] ? smooth(rest[k]) * N * H * K : 0, time: k => t[k] };
  };
  BL.pokerChipShuffle = Object.freeze({ N, LOOP, D, B, LEAN, BIT, HOLD, LANDS, solve, events, create });
})();
