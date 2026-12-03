// The Ember Den's tells and fidgets: the body language every seated figure shows without anyone choosing it, worked
// out on each page from public table state alone. `view(snapshot, out)` is the one door: it copies a table's public
// fields into a preallocated view (`makeView`), and nothing else here is handed a snapshot, so no tell can follow what a
// seat holds. `create(tables, seats)` keeps one tell state a chair (`table * seats + seat`) in typed arrays, `step`
// advances one table's chairs from its view, firing each event tell once on its trigger's edge, and `pose(cave, state,
// chair, lookYaw)` acts out the chair's running tell or fidget over the sitting pose applied this frame, as
// `pokerEmotes.gesture` does: it writes only the arms' x and y and the head's x and y, and at `t <= 0` or `t >= 1` writes
// exactly the sitting pose's arms (x -0.9, y 0) and a level head; the first pose after a tell or fidget stops, cut short
// or run out, settles to that pose, and with nothing running it writes nothing. A look at its own hand is neither: a
// chair takes one only as the turn reaches it, at most once a betting round and not every time (`peekLift` says how far
// it is up), and `peek` places the arms of whoever looks, a fist either side of a point the scene gives. `botHold(view)` is the extra wait a
// practice bot takes facing a big bet, from the bet's public size alone. Think times: `thinkKind(view, action, allIn)`
// sorts a decision already made into its spot (THINK.EASY a check or fold, THINK.CALL a call, THINK.BIG a raise, an all
// in, the river or a big bet faced), `tempo(name)` is a player's own pace hashed from its name (0.75 to 1.3), and
// `think(kind, name, u, tank, tankU, actLeft, bankLeft)` the seconds a decision takes from three draws in [0, 1): the
// spot's range (easy 0.4 to 1.2 s, call 0.8 to 2, big 1.6 to 4) times the tempo, and now and then (TANK_CHANCE) a tank on a big
// spot of TANK_MIN to TANK_MAX s; always THINK_MARGIN inside the action clock left, a tank alone dipping up to DIP_MAX s
// into the time bank, so a computer opponent never times out. Allocates nothing past `create` and `makeView`.
// Loads in Node; depends on no other module but for `peek`, which asks the crew's arm solver (`BL.crew.reachArm`).
(() => {
  "use strict";
  const BL = window.BL;
  // KNOCK is a check: the right hand raps the table twice, and nothing else at the table does (no fidget drums the rail
  // and no emote knocks), so two raps always mean a check.
  const TELL = Object.freeze({ NONE: 0, GULP: 1, TOSS: 2, PUSH: 3, CHEER: 4, SLUMP: 5, KNOCK: 6 });
  const FIDGET = Object.freeze({ NONE: 0, RIFFLE: 1, LOOK: 3 });
  const SWEAT_AT = 5, SWEAT_MORE = 10, BIG_BET = 0.5, BOT_HOLD = 1.0;
  const GULP_TIME = 0.9, TOSS_TIME = 0.7, PUSH_TIME = 1.0, CHEER_TIME = 1.6, SLUMP_TIME = 2.4, KNOCK_TIME = 0.8, FIDGET_TIME = 1.2;
  const FIDGET_GAP_MIN = 4, FIDGET_GAP_MAX = 11;
  // A look at its own hand (#959): a seat may take one only as the turn reaches it, at most once a betting round
  // (PEEK_FIRST of the time before the flop, PEEK_AGAIN after it), PEEK_TIME long: up over its first PEEK_IN, down over
  // its last PEEK_OUT, and let go at once when the turn moves on. Never at a chair someone drives themselves (`driven`:
  // the visitor's and a signed-in player's, whose own looks the scene draws), under `calm`, or while a table is held
  // (`hold`: its hands are still being dealt).
  const PEEK_TIME = 2, PEEK_IN = 0.22, PEEK_OUT = 0.18, PEEK_FIRST = 0.5, PEEK_AGAIN = 0.15, PEEK_START = 1e-4;
  const ROUND = new Map([["preflop", 1], ["flop", 2], ["turn", 3], ["river", 4]]);
  const roundOf = phase => ROUND.get(phase) || 0;
  // A check's two raps (s into its KNOCK): the hand up, down on the felt at RAPS[0], a short bounce, down again at
  // RAPS[1], and there until the tell lets go. `knockLift` is how far the arm is raised (rad) that far in.
  const RAPS = [0.36, 0.52], KNOCK_UP = 0.5, KNOCK_BOUNCE = 0.2;
  const knockLift = s => {
    const [a, b] = RAPS, mid = (a + b) / 2;
    if (s < 0.22) { const u = s / 0.22; return KNOCK_UP * u * u * (3 - 2 * u); }
    if (s < a) { const u = (s - 0.22) / (a - 0.22); return KNOCK_UP * (1 - u * u); }
    if (s < mid) { const u = (s - a) / (mid - a); return KNOCK_BOUNCE * (1 - (1 - u) * (1 - u)); }
    if (s < b) { const u = (s - mid) / (b - mid); return KNOCK_BOUNCE * (1 - u * u); }
    return 0;
  };
  const TIME = [0, GULP_TIME, TOSS_TIME, PUSH_TIME, CHEER_TIME, SLUMP_TIME, KNOCK_TIME];
  // `lastAction` as a small code, so a chair remembers what it last saw without holding a string; any other text is 9.
  const ACTION = new Map([["", 0], ["Fold", 1], ["All in", 2], ["Call", 3], ["Check", 4], ["Bet", 5], ["Raise", 6], ["Small blind", 7], ["Big blind", 8]]);
  const FOLD = 1, ALL_IN = 2, CHECK = 4, BET = 5, RAISE = 6;
  const codeOf = text => { const c = ACTION.get(text); return c === undefined ? 9 : c; };
  const count = n => typeof n === "number" ? n : n.length;

  // The public view: phase, hand number, whose turn, pot, current bet, whether the hand has a result, and a seat's
  // public fields. `won` is true for a seat index named in a pot's `winners` that is not a refund of an uncalled bet.
  const makeView = seats => ({
    phase: "", hand: 0, turn: -1, pot: 0, currentBet: 0, ended: false,
    seats: Array.from({ length: count(seats) }, () => ({ seated: false, roundBet: 0, stack: 0, lastAction: "", inHand: false, folded: false, bot: false, won: false }))
  });
  const view = (snapshot, out) => {
    out.phase = snapshot.phase; out.hand = snapshot.hand; out.turn = snapshot.turn; out.pot = snapshot.pot; out.currentBet = snapshot.currentBet;
    const result = snapshot.result, seats = snapshot.seats;
    out.ended = !!result;
    for (let i = 0; i < out.seats.length; i++) {
      const s = seats[i], o = out.seats[i];
      o.won = false;
      if (!s) { o.seated = false; o.roundBet = 0; o.stack = 0; o.lastAction = ""; o.inHand = false; o.folded = false; o.bot = false; continue; }
      o.seated = true; o.roundBet = s.roundBet; o.stack = s.stack; o.lastAction = s.lastAction; o.inHand = s.inHand; o.folded = s.folded; o.bot = s.bot;
    }
    if (result) for (let p = 0; p < result.pots.length; p++) {
      const pot = result.pots[p];
      if (pot.refund) continue;
      for (let w = 0; w < pot.winners.length; w++) { const o = out.seats[pot.winners[w]]; if (o) o.won = true; }
    }
    return out;
  };

  // `tables` and `seats` are counts, or the room's arrays of them.
  const create = (tables, seats) => {
    const nt = count(tables), n = count(seats), chairs = nt * n;
    return {
      tables: nt, seats: n,
      kind: new Uint8Array(chairs), t: new Float32Array(chairs), sweat: new Uint8Array(chairs),
      fidget: new Uint8Array(chairs), fidgetT: new Float32Array(chairs), turnFor: new Float32Array(chairs),
      // The event tell waiting out a running toss or push; seconds to the next fidget (-1 until drawn); the last action
      // seen; and whether the last pose wrote a tell or fidget, so the next idle one settles.
      next: new Uint8Array(chairs), gap: new Float32Array(chairs).fill(-1), action: new Uint8Array(chairs), posed: new Uint8Array(chairs),
      // A look: how far through it the chair is (0 none), whether the chair has had its chance this betting round, and
      // the chairs someone drives themselves.
      peek: new Float32Array(chairs), peeked: new Uint8Array(chairs), driven: new Uint8Array(chairs),
      // A table's betting round last seen, and whether its looks wait (the scene's, while its hands are dealt).
      round: new Uint8Array(nt), hold: new Uint8Array(nt),
      // A table: the hand, turn and result last seen (hand -1 until the first step, which only takes the table in), and
      // whether anything still runs at it.
      hand: new Float64Array(nt).fill(-1), turn: new Int16Array(nt).fill(-1), ended: new Uint8Array(nt), busy: new Uint8Array(nt)
    };
  };
  const reset = (state, chair) => {
    state.kind[chair] = 0; state.t[chair] = 0; state.next[chair] = 0; state.sweat[chair] = 0; state.turnFor[chair] = 0;
    state.fidget[chair] = 0; state.fidgetT[chair] = 0; state.gap[chair] = -1; state.posed[chair] = 0;
    state.peek[chair] = 0; state.peeked[chair] = 0;
  };
  // A table this page stops stepping and may come back to: its next step takes it in afresh and fires nothing. Its
  // chairs are cleared; settling their figures is the caller's.
  const forget = (state, table) => {
    state.hand[table] = -1; state.turn[table] = -1; state.ended[table] = 0; state.busy[table] = 0; state.round[table] = 0;
    for (let s = 0, base = table * state.seats; s < state.seats; s++) { reset(state, base + s); state.action[base + s] = 0; }
  };
  // An event tell replaces a gulp, a fidget, or a cheer or slump (the last hand's); a running toss or push plays out and
  // the newest event tell waits behind it.
  const event = (state, k, kind) => {
    const running = state.kind[k];
    if (running === TELL.TOSS || running === TELL.PUSH) { state.next[k] = kind; return; }
    state.kind[k] = kind; state.t[k] = 0; state.fidget[k] = 0; state.fidgetT[k] = 0; state.peek[k] = 0;
  };
  // A gulp never cuts a toss or push short; it replaces anything else.
  const gulp = (state, k) => {
    const running = state.kind[k];
    if (running === TELL.TOSS || running === TELL.PUSH) return;
    state.kind[k] = TELL.GULP; state.t[k] = 0; state.fidget[k] = 0; state.fidgetT[k] = 0; state.peek[k] = 0;
  };
  // A big bet: the seat on turn has half the pot or more to call, and a seat has bet, raised, or gone all in for at
  // least the current bet. A blind is not a bet, nor is a short stack's all in for less than the bet (the rules call
  // that call "All in" too), so the first to act before the flop, facing only the big blind, is not facing one.
  const facesBigBet = v => {
    if (v.turn < 0 || !(v.pot > 0) || v.currentBet - v.seats[v.turn].roundBet < BIG_BET * v.pot) return false;
    for (let i = 0; i < v.seats.length; i++) {
      const s = v.seats[i];
      if (!s.seated) continue;
      const c = codeOf(s.lastAction);
      if (c === BET || c === RAISE || c === ALL_IN && s.roundBet >= v.currentBet) return true;
    }
    return false;
  };
  const botHold = v => v.turn >= 0 && v.seats[v.turn].bot && facesBigBet(v) ? BOT_HOLD : 0;
  const THINK = Object.freeze({ EASY: 0, CALL: 1, BIG: 2 });
  const THINK_RANGE = [0.4, 1.2, 0.8, 2, 1.6, 4], TANK_CHANCE = 0.08, TANK_MIN = 4, TANK_MAX = 6.4, DIP_MAX = 2.5, THINK_MARGIN = 0.3;
  const tempo = name => {
    let h = 0x811c9dc5;
    for (let i = 0; i < name.length; i++) { h ^= name.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return 0.75 + 0.55 * ((h >>> 0) / 4294967296);
  };
  const thinkKind = (v, action, allIn) => action === "raise" || allIn || v.phase === "river" || facesBigBet(v) ? THINK.BIG : action === "call" ? THINK.CALL : THINK.EASY;
  const think = (kind, name, u, tank, tankU, actLeft, bankLeft) => {
    const lo = THINK_RANGE[kind * 2], hi = THINK_RANGE[kind * 2 + 1];
    let t = (lo + (hi - lo) * u) * tempo(name), limit = actLeft - THINK_MARGIN;
    if (kind === THINK.BIG && tank < TANK_CHANCE) { t = TANK_MIN + (TANK_MAX - TANK_MIN) * tankU; limit += Math.min(DIP_MAX, Math.max(0, bankLeft - THINK_MARGIN)); }
    return Math.max(0, Math.min(t, limit));
  };

  const step = (state, table, v, dt, rand, calm) => {
    const n = state.seats, base = table * n, turn = v.turn, ended = v.ended ? 1 : 0;
    // The first sight of a table only takes it in: what has already happened fires nothing.
    if (state.hand[table] === -1) {
      state.hand[table] = v.hand; state.turn[table] = turn; state.ended[table] = ended; state.round[table] = roundOf(v.phase);
      for (let s = 0; s < n; s++) state.action[base + s] = v.seats[s].seated ? codeOf(v.seats[s].lastAction) : 0;
      return;
    }
    const newHand = v.hand !== state.hand[table], moved = turn !== state.turn[table], round = roundOf(v.phase);
    // A new betting round gives every chair its chance of a look again.
    if (newHand || round !== state.round[table]) { state.round[table] = round; for (let s = 0; s < n; s++) state.peeked[base + s] = 0; }
    // Nobody acting, nothing new and nothing running: no work.
    if (turn < 0 && !newHand && !moved && ended === state.ended[table] && !state.busy[table]) return;
    if (newHand) {
      // The last hand's actions and waiting tells are dropped; its cheers and slumps run on until a new tell needs them.
      state.hand[table] = v.hand; state.ended[table] = 0;
      for (let s = 0; s < n; s++) { state.action[base + s] = 0; state.next[base + s] = 0; }
    }
    // The turn starts again when it moves, a hand begins, or the seat on turn acts and keeps it.
    const restart = moved || newHand || turn >= 0 && codeOf(v.seats[turn].lastAction) !== state.action[base + turn];
    if (restart) for (let s = 0; s < n; s++) { state.turnFor[base + s] = 0; state.sweat[base + s] = 0; }
    const gulpAt = restart && facesBigBet(v) ? turn : -1;
    const result = ended && !state.ended[table];
    let busy = 0;
    for (let s = 0; s < n; s++) {
      const k = base + s, seat = v.seats[s];
      if (state.kind[k]) {
        state.t[k] += dt / TIME[state.kind[k]];
        if (state.t[k] >= 1) { state.kind[k] = state.next[k]; state.t[k] = 0; state.next[k] = 0; }
      }
      if (state.fidget[k] && (state.fidgetT[k] += dt / FIDGET_TIME) >= 1) { state.fidget[k] = 0; state.fidgetT[k] = 0; }
      if (state.peek[k] > 0) {
        // The turn gone, a look lets go from wherever it has got to.
        if (s !== turn && state.peek[k] < 1 - PEEK_OUT) state.peek[k] = 1 - PEEK_OUT * Math.min(1, state.peek[k] / PEEK_IN);
        if (!state.hold[table] && (state.peek[k] += dt / PEEK_TIME) >= 1) state.peek[k] = 0;
      }
      if (!seat.seated) {
        state.peek[k] = 0; state.peeked[k] = 0;
        state.kind[k] = 0; state.t[k] = 0; state.next[k] = 0; state.fidget[k] = 0; state.fidgetT[k] = 0;
        state.sweat[k] = 0; state.turnFor[k] = 0; state.gap[k] = -1; state.action[k] = 0;
        continue;
      }
      // After the running tells advance, so a tell started this step stands at t 0; before the actions, so an event
      // tell seen in the same step replaces the gulp.
      if (s === gulpAt) gulp(state, k);
      // The turn reaching a seat in the hand is its one chance this betting round of a look; a gulp comes first.
      else if (s === turn && restart && !calm && !state.peeked[k] && !state.driven[k] && !state.kind[k] && seat.inHand && !seat.folded && round) {
        state.peeked[k] = 1;
        if (rand() < (round === 1 ? PEEK_FIRST : PEEK_AGAIN)) state.peek[k] = PEEK_START;
      }
      const code = codeOf(seat.lastAction);
      if (code !== state.action[k]) {
        state.action[k] = code;
        if (code === FOLD) event(state, k, TELL.TOSS);
        else if (code === ALL_IN) event(state, k, TELL.PUSH);
        else if (code === CHECK) event(state, k, TELL.KNOCK);
      }
      if (result) {
        if (seat.won) event(state, k, TELL.CHEER);
        else if (seat.inHand && seat.stack === 0) event(state, k, TELL.SLUMP);
      }
      if (s === turn) {
        const on = state.turnFor[k] += dt;
        // Bots never sweat.
        state.sweat[k] = seat.bot ? 0 : on >= SWEAT_MORE ? 2 : on >= SWEAT_AT ? 1 : 0;
      }
      // Fidgets: only while someone else is acting, the seat is in the hand and no tell runs at it.
      if (calm || s === turn || state.kind[k]) { state.fidget[k] = 0; state.fidgetT[k] = 0; }
      else if (turn >= 0 && seat.inHand) {
        if (state.gap[k] < 0) state.gap[k] = FIDGET_GAP_MIN + rand() * (FIDGET_GAP_MAX - FIDGET_GAP_MIN);
        else if ((state.gap[k] -= dt) <= 0) {
          state.fidget[k] = seat.folded || rand() >= 0.5 ? FIDGET.LOOK : FIDGET.RIFFLE;
          state.fidgetT[k] = 0;
          state.gap[k] = FIDGET_GAP_MIN + rand() * (FIDGET_GAP_MAX - FIDGET_GAP_MIN);
        }
      }
      if (state.kind[k] || state.fidget[k] || state.next[k] || state.peek[k]) busy = 1;
    }
    state.turn[table] = turn; state.ended[table] = ended; state.busy[table] = busy;
  };

  // The sitting pose's arms and a level head; +x on the head bows it, -x on an arm brings it forward and up, +y turns
  // the right arm (at -x) toward the middle and -y the left, and +y on the head turns it to the figure's left.
  const SIT_ARMS = -0.9, TAU = Math.PI * 2, LOOK_MAX = 1.0;
  const PEEK_BOW = 0.45, PEEK_LEAN = 0.32, PEEK_OUT_X = 0.7, POLE_Y = -1, POLE_Z = -0.5;
  // One arm of a look: its fist from where the sitting pose has it (the forearm bent `fore`, as it was) toward the
  // point (x, y, z) in the figure's own frame by `e`, through the crew's arm solver, the elbow easing out to `side`.
  const reachOne = (cave, arm, forearm, out, fore, e, x, y, z, side) => {
    const E = cave.elbow, k = cave.armScale, c = Math.cos(SIT_ARMS), sn = Math.sin(SIT_ARMS);
    const hy = E.y - E.length * Math.cos(-fore), hz = E.z + E.length * Math.sin(-fore);
    const sx = arm.position.x, sy = arm.position.y + k * (hy * c - hz * sn), sz = arm.position.z + k * (hy * sn + hz * c);
    BL.crew.reachArm(cave, arm, forearm, out, sx + (x - sx) * e, sy + (y - sy) * e, sz + (z - sz) * e, side * PEEK_OUT_X * e, POLE_Y, POLE_Z);
  };
  // A look held at `e` (0 to 1) over the sitting pose, for whoever takes one: the visitor's own Ooga, another player's
  // while its pose carries the flag, and a chair's own (`peekLift`). The fists go `w` either side of the point (x, y, z),
  // given in the figure's own frame (its root's), and the head bows to it, the body leaning in by `lean` of PEEK_LEAN
  // (0 keeps it upright). A body with no elbows swings its arms in.
  const peek = (cave, e, x, y, z, w, lean = 1) => {
    const p = cave.parts;
    leanIn(cave, PEEK_LEAN * e * lean + (cave.handLean || 0));
    if (p.head) p.head.rotation.x = PEEK_BOW * e + PEEK_LEAN * e * lean;
    if (!cave.modelled || !p.armL || !p.armR || !p.forearmL || !p.forearmR) {
      if (p.armL) { p.armL.rotation.x = SIT_ARMS - 0.62 * e; p.armL.rotation.y = -0.3 * e; }
      if (p.armR) { p.armR.rotation.x = SIT_ARMS - 0.62 * e; p.armR.rotation.y = 0.3 * e; }
      return;
    }
    let r = cave.peekReach;
    if (!r) r = cave.peekReach = { l: new Float32Array(4), r: new Float32Array(4), foreL: 0, foreR: 0, on: false };
    if (!r.on) { r.on = true; r.foreL = p.forearmL.rotation.x; r.foreR = p.forearmR.rotation.x; }
    reachOne(cave, p.armL, p.forearmL, r.l, r.foreL, e, x + w, y, z, 1);
    reachOne(cave, p.armR, p.forearmR, r.r, r.foreR, e, x - w, y, z, -1);
  };
  // A sitter's right fist busy at (x, y, z), in the figure's own frame, by `e` (the chip shuffle), the body leaning in as
  // far as the arm is too short (`handLean`, kept through a peek), the left fist staying where it rests.
  const HANDLE_LEAN = 0.5;
  const handle = (cave, e, x, y, z) => {
    const p = cave.parts, R = p.armR, A = p.armL;
    if (!cave.modelled || !A || !R || !p.forearmL || !p.forearmR) { if (R) { R.rotation.x = SIT_ARMS - 0.3 * e; R.rotation.y = 0; } return; }
    leanIn(cave, 0);
    const E = cave.elbow, reach = 0.98 * cave.armScale * (Math.hypot(E.y, E.z) + E.length), ay = A.position.y, az = A.position.z, ry = R.position.y, rz = R.position.z, dx = x - R.position.x;
    let a = 0;
    for (; a < HANDLE_LEAN; a += 0.01) {
      const c = Math.cos(a), sn = Math.sin(a), dy = y - (ry * c - rz * sn), dz = z - (ry * sn + rz * c);
      if (dx * dx + dy * dy + dz * dz <= reach * reach) break;
    }
    leanIn(cave, cave.handLean = a * e);
    if (p.head) p.head.rotation.x = PEEK_BOW * e;
    let r = cave.peekReach;
    if (!r) r = cave.peekReach = { l: new Float32Array(4), r: new Float32Array(4), foreL: 0, foreR: 0, on: false };
    if (!r.on) { r.on = true; r.foreL = p.forearmL.rotation.x; r.foreR = p.forearmR.rotation.x; }
    const k = cave.armScale, c = Math.cos(SIT_ARMS), sn = Math.sin(SIT_ARMS), hy = E.y - E.length * Math.cos(-r.foreL), hz = E.z + E.length * Math.sin(-r.foreL);
    BL.crew.reachArm(cave, A, p.forearmL, r.l, A.position.x, ay + k * (hy * c - hz * sn), az + k * (hy * sn + hz * c), 0, POLE_Y, POLE_Z);
    reachOne(cave, R, p.forearmR, r.r, r.foreR, e, x, y, z, -1);
  };
  // A look leans the upper body over the pair, turned about the hip (the root's origin) so the legs stay in the chair:
  // the torso, the shoulders and the head go forward and down by `a`, from where they sat (kept in `peekLean` the
  // first time), so the fists reach either side of the pair. Whatever is in hand (a guest's clutch or glass, on the
  // club's place) is set down meanwhile, since both hands are busy.
  const LEAN_PARTS = ["torso", "armL", "armR", "head"];
  const leanIn = (cave, a) => {
    const p = cave.parts;
    let L = cave.peekLean;
    if (!L) L = cave.peekLean = { base: new Float32Array(8), on: false, club: false };
    if (!L.on) {
      L.on = true;
      for (let n = 0; n < 4; n++) { const q = p[LEAN_PARTS[n]]; if (q) { L.base[n * 2] = q.position.y; L.base[n * 2 + 1] = q.position.z; } }
      L.club = !!(p.club && p.club.visible);
    }
    const c = Math.cos(a), sn = Math.sin(a);
    for (let n = 0; n < 4; n++) {
      const q = p[LEAN_PARTS[n]]; if (!q) continue;
      const py = L.base[n * 2], pz = L.base[n * 2 + 1];
      q.position.y = py * c - pz * sn; q.position.z = py * sn + pz * c;
    }
    if (p.torso) p.torso.rotation.x = a;
    if (p.club && L.club) p.club.visible = false;
  };
  const leanOut = cave => {
    const L = cave.peekLean, p = cave.parts;
    if (!L || !L.on) return;
    L.on = false;
    for (let n = 0; n < 4; n++) { const q = p[LEAN_PARTS[n]]; if (q) { q.position.y = L.base[n * 2]; q.position.z = L.base[n * 2 + 1]; } }
    if (p.torso) p.torso.rotation.x = 0;
    if (p.club && L.club) p.club.visible = true;
  };
  // The arms a look placed, given back to the sitting pose: its turns let go and the forearms bent as they were.
  const unreach = cave => {
    const r = cave.peekReach, p = cave.parts;
    leanOut(cave); cave.handLean = 0;
    if (!r || !r.on) return;
    r.on = false;
    if (p.armL.quaternion === r.l) p.armL.quaternion = null;
    if (p.armR.quaternion === r.r) p.armR.quaternion = null;
    p.forearmL.rotation.x = r.foreL; p.forearmR.rotation.x = r.foreR;
  };
  // How far a chair's running look has its hand lifted (0 when it runs none), which the scene draws: the pair bent and
  // the fists at it (`peek`).
  const peekLift = (state, chair) => {
    const t = state.peek[chair];
    if (!(t > 0 && t < 1) || state.kind[chair]) return 0;
    const u = t < PEEK_IN ? t / PEEK_IN : t > 1 - PEEK_OUT ? (1 - t) / PEEK_OUT : 1;
    return u * u * (3 - 2 * u);
  };
  const turnPart = (part, x, y) => { if (part) { part.rotation.x = x; part.rotation.y = y; } };
  const settle = cave => { const p = cave.parts; unreach(cave); turnPart(p.armL, SIT_ARMS, 0); turnPart(p.armR, SIT_ARMS, 0); turnPart(p.head, 0, 0); };
  // A running tell wins over a fidget; the scene leaves a chair to its chosen emote's gesture instead of calling this.
  // One function that hands no fraction to another, and writes the parts itself: a helper taking the angles boxes them
  // whenever the caller's inlining budget leaves it out of line.
  const pose = (cave, state, chair, lookYaw) => {
    const kind = state.kind[chair], fidget = state.fidget[chair], look = peekLift(state, chair);
    if (!kind && !fidget && !look) { if (state.posed[chair]) { state.posed[chair] = 0; settle(cave); } return; }
    state.posed[chair] = 1;
    // A look wins over a fidget; its arms are the scene's to place (`peek`), over the sitting pose written here.
    if (look) { const p = cave.parts; turnPart(p.armL, SIT_ARMS, 0); turnPart(p.armR, SIT_ARMS, 0); turnPart(p.head, PEEK_BOW * look, 0); return; }
    unreach(cave);
    const t = kind ? state.t[chair] : state.fidgetT[chair];
    if (!(t > 0 && t < 1)) { settle(cave); return; }
    // In over the first fifth and out over the last, smoothstepped.
    const u = t < 0.2 ? t / 0.2 : t > 0.8 ? (1 - t) / 0.2 : 1, e = u * u * (3 - 2 * u);
    let lx = SIT_ARMS, ly = 0, rx = SIT_ARMS, ry = 0, hx = 0, hy = 0;
    if (kind === TELL.GULP) {
      // The head dips once and the shoulders hunch, both hands drawn in.
      rx = lx = SIT_ARMS + 0.12 * e; ry = 0.22 * e; ly = -ry;
      hx = 0.32 * e * Math.sin(Math.PI * t);
    } else if (kind === TELL.TOSS) {
      // The right hand flicks forward once, over the tossed pair's slide; the left stays put.
      const flick = Math.sin(Math.PI * (t < 0.6 ? t / 0.6 : 1));
      rx = SIT_ARMS - e * 0.65 * flick; ry = 0.3 * e * flick; hx = 0.08 * e;
    } else if (kind === TELL.PUSH) {
      // Both arms reach out wide and sweep in together, pushing the stack to the middle.
      rx = lx = SIT_ARMS - 0.7 * e; ry = e * (0.45 * (1 - t) - 0.1); ly = -ry; hx = 0.1 * e;
    } else if (kind === TELL.CHEER) {
      rx = lx = SIT_ARMS - e * (1.75 + 0.3 * Math.abs(Math.sin(TAU * 2 * t))); hx = -0.2 * e;
    } else if (kind === TELL.SLUMP) {
      // Head down and arms dropped to the sides, a slow sag.
      rx = lx = SIT_ARMS + 0.75 * e; ry = -0.1 * e; ly = -ry; hx = e * (0.5 + 0.05 * Math.sin(TAU * t));
    } else if (kind === TELL.KNOCK) {
      // A check: the right hand lifts and raps the table twice, coming down on the felt at RAPS (the knocks the table
      // sounds play then); the left stays put.
      rx = SIT_ARMS - knockLift(t * KNOCK_TIME); ry = 0.25 * e;
    } else if (fidget === FIDGET.RIFFLE) {
      // The right hand over its chips, riffling: held at one height and only drifting a little from side to side, so it
      // never bobs at the felt as a check's raps do.
      rx = SIT_ARMS - 0.1 * e; ry = e * (0.15 + 0.04 * Math.sin(TAU * t)); hx = 0.12 * e;
    } else if (fidget === FIDGET.LOOK) {
      hy = e * (lookYaw > LOOK_MAX ? LOOK_MAX : lookYaw < -LOOK_MAX ? -LOOK_MAX : lookYaw);
    }
    const p = cave.parts;
    if (p.armL) { p.armL.rotation.x = lx; p.armL.rotation.y = ly; }
    if (p.armR) { p.armR.rotation.x = rx; p.armR.rotation.y = ry; }
    if (p.head) { p.head.rotation.x = hx; p.head.rotation.y = hy; }
  };
  BL.pokerTells = Object.freeze({
    TELL, RAPS, FIDGET, SWEAT_AT, SWEAT_MORE, BIG_BET, GULP_TIME, TOSS_TIME, PUSH_TIME, CHEER_TIME, SLUMP_TIME, KNOCK_TIME, FIDGET_TIME,
    FIDGET_GAP_MIN, FIDGET_GAP_MAX, PEEK_TIME, PEEK_IN, PEEK_OUT, PEEK_FIRST, PEEK_AGAIN, BOT_HOLD, makeView, view, create, step, pose, settle, botHold, reset, forget, peek, handle, peekLift,
    unreach, THINK, THINK_RANGE, TANK_CHANCE, TANK_MIN, TANK_MAX, DIP_MAX, THINK_MARGIN, tempo, thinkKind, think
  });
})();
