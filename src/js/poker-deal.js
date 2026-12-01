// The Ember Den's dealer at work (#955): every card comes off one deck held in the dealer's left hand and flies to where
// it rests, in the order the rules engine dealt it. `poker-models.js` makes one deal a table in `build` (`create`), whose
// root takes the place of the old loose dealt card under the table's group; `scene-poker.js` feeds it each snapshot
// (`sync`) and steps it once a frame (`update`). Nothing here reads a card a viewer may not see: a hole card is a back
// until the snapshot shows its face at showdown, and a burn or a folded hand is never turned over.
//
// What a table shows is the hand's own presentation sequence (`poker-rules.js` `PLAY`, the snapshot's `sequence`: what
// the engine did, in its order, with no card in it), played back event by event, each queued once with the hand it
// belongs to and the faces it shows (a board card's from the snapshot's public board, a revealed hand's from its
// showdown cards), so a hand queued behind another never shows or loses that other's faces:
// - a new hand: if the felt still holds the last one, it is collected and shuffled first; then the hole cards one at a
//   time as the engine dealt them, from the first seat in the hand left of the button, round twice (`HOLE`), each
//   flying from the deck's top to that seat's first or second hole place (`ZONES.seats[j].hole`);
// - a fold (`FOLD`): the seat's two cards pushed face down onto the burn pile;
// - each street: a burn (`BURN`, the rules' `cursor++`) onto the burn pile, then the flop's three, the turn or the
//   river (`BOARD`), each to its own board slot, turned face up on the way; an all-in runout burns each street the same,
//   and since the rules run its streets out in one go, the dealer waits RUNOUT (`PAUSE`) before each street after the
//   first of them, so the flop, the turn and the river each get their moment;
// - the result: at a contested showdown each live hand turned face up where it lies (`REVEAL`, the engine's public
//   reveal: every hand not folded), then (`RESULT`) a hold, the collect (the board, the hands at the seats and the burn pile, each card flying
//   face down back onto the deck) and the shuffle (two riffles in the hands, each closed by a bridge and a square, then
//   a cut), after which the table is `ready` for its next hand. `restTime()` is how long that still takes, which the
//   scene's next-hand countdown waits out.
// - the wait before a deal: while the scene says a hand is awaited (`expect`), with the felt clear and the deck whole,
//   the dealer goes on shuffling, riffle after riffle, instead of standing with the deck; the moment something is
//   queued, a chip gesture starts or the hand is no longer awaited, the riffle under way is hurried to its end
//   (IDLE_OUT times as fast) and the deck goes home to the left hand before the next event plays.
// A card flies straight from where it is to where it rests, turning to its resting angle and turning over on the way,
// and lands exactly where the card left on the felt is drawn: a hole card on its seat's back (`table.backs[j]`'s two
// children), a board card on its slot (`table.board[k]`), a burn or a folded card as a pool card at its own spot on the
// pile. The burn pile is messy and bounded: each card's spot and angle hashed from the table, the hand and its place in
// the pile, wholly inside `ZONES.burn`, each a few millimetres (`GAP`) above every card under it. The cards on the felt,
// those in flight and the deck always add up to 52.
//
// Every node is made once in `create`: `POOL` (52) pool cards on the card backs' and faces' shared geometries, and three
// stacks on one cached deck geometry (the deck in hand, and the two halves while shuffling), drawn on both renderers.
// `update` allocates nothing. A queue running behind its snapshots plays faster (`rate`), and one more than `LAG`
// seconds behind, or a first look or a session switch (`sync`'s `snap`), starts from the snapshot as a checkpoint: what
// has played is in place at once, never replayed, and what has not goes on from where it stands. How much is still to
// play is the caller's to say (`left`); unknown, everything dealt is in place and a result's public showdown is held from
// the start. Reduced motion plays the deal as ever: a card dealt or a hand folded is the game itself.
//
// The dealer: a full-sized gorilla (`pokerModels.DEALER_SCALE`, 1) leaning over its rail (`LEAN`) with both hands at the
// table's edge: the left holding the deck well out over the felt in a dealer's grip, its fist under the deck's near
// edge, the right resting on the rail, reaching to the deck's top for each card and following it out, each fist put on
// its target by `pokerGames.aim`. `gesture(kind, x, z, seconds)` queues a reach of the
// free hand over the felt for others to use: "sweep" from (x, z) in to the pot, "push" from the pot out to (x, z).
// `chipGesture` is the chips' own (poker-chips.js): it starts at once, over the cards' work, for as long as they move.
// `look(seat)` turns the dealer's head to the seat whose turn it is (-1: back to its work), eased, and only while its
// hands are not dealing, gathering or shuffling, when it watches the cards.
(() => {
  "use strict";
  const BL = window.BL, S = BL.scene, M = BL.models, P = BL.pokerModels, Z = P.ZONES;
  const SEATS = BL.pokerRules.SEATS, PLAY = BL.pokerRules.PLAY, TAU = Math.PI * 2;
  const K = P.CARD_K, CARD_W = P.CARD_W, CARD_L = P.CARD_L, FELT_Y = P.FELT_Y;
  // A card's paper's half thickness (poker-cards.js's 0.004 at CARD_K), and where the felt's cards stand (the table's
  // backs and board, poker-models.js): a seat's first hole card, a board card and the burn pile's lowest card flat on
  // the felt (CARD_LIFT), a seat's first a card's STACK over its second, each pile card GAP (a STACK) over every card
  // it overlaps. Like
  // the felt's own, each card's height and every STACK are raised by the table's `rise` (poker-models.js `cardRise`),
  // so no print layer flickers at any distance; on Canvas 2D the burn pile sorts as one stack (`layerAnchor`, its
  // cards' `layerBase` by height), as the hole pairs do.
  const HALF = 0.004 * K, STACK = BL.pokerCards.STACK, LEVELS = BL.pokerCards.LEVELS, GAP = STACK * K;
  // All three lie flat on the felt (poker-models.js `CARD_LIFT`), raised with the rise as the felt's own cards are.
  const LIFT = P.CARD_LIFT;
  const POOL = 52, Q = 128;
  // The deck in hand: its bottom's middle at DECK, its long side pointing out across the felt (DECK_YAW 0), PER of height a card (a deck
  // drawn as a block, far thinner than 52 of the felt's cards laid on each other), wholly inside ZONES.deck.
  const DECK_YAW = 0, PER = 0.0012;
  const DECK = Object.freeze({ x: Z.deck.x, y: 0.97, z: Z.deck.z });
  // The dealer leans over its rail by LEAN of chest pitch (agent.js's upright stance stands at 0.16), which brings its
  // shoulders 0.2 m nearer the felt; its belly still clears the rail's outer edge (the unit tier measures it).
  const LEAN = 0.3;
  // Where the hands go, in the table's frame: the left fist below the deck's near edge, the arm angled down to it so the
  // deck, kept level, comes out of the top of the fist between thumb and finger; the right fist resting on the rail at
  // REST_R, at TAKE_UP over the deck's near right end to take its top card.
  const GRIP = Object.freeze({ x: DECK.x, y: DECK.y - 0.1, z: DECK.z - CARD_L / 2 - 0.05 });
  const REST_R = Object.freeze({ x: -0.34, y: P.RAIL_TOP + 0.09, z: -P.RAIL_B });
  const TAKE_X = DECK.x - 0.1, TAKE_Z = DECK.z - 0.05, TAKE_UP = 0.07;
  // The shuffle, in the air over the felt's edge before the dealer: the halves' bottoms' middles at SHUF +-HALF_X (their
  // long sides toward the middle), the hands at their outer ends.
  const SHUF = Object.freeze({ x: -0.06, y: 0.95, z: -1.56 }), HALF_X = 0.155;
  // The hands' reach from the new body's shoulders as it leans (measured in the unit tier): a gesture's target is held
  // inside it. The hands ease to their targets at EASE a second.
  const SHOULDER_X = 0.488, SHOULDER_Y = 1.7, SHOULDER_Z = P.DEALER_Z + 0.21, REACH = 1.06, EASE = 24;
  // Event kinds.
  const HOLE = 1, BURN = 2, BOARD = 3, FOLD = 4, REVEAL = 5, HOLD = 6, COLLECT = 7, SHUFFLE = 8, GESTURE = 9, PAUSE = 10;
  const KIND = Object.freeze({ HOLE, BURN, BOARD, FOLD, REVEAL, HOLD, COLLECT, SHUFFLE, GESTURE, PAUSE });
  // The wait before each further street of a runout (s), the rules' own (`DEAL.RUNOUT`), which a hosted table's server
  // times its next hand by too (worker/src/games/poker-play.js).
  const RUNOUT = BL.pokerRules.DEAL.RUNOUT;
  // Timings (s, at rate 1): the dealer's pace the server times its clocks by too (poker-rules.js `DEAL`), and the page's
  // own a fold's slide and a hand turned over. The shuffle's stages are each the end of its time: gather into both hands,
  // then twice split, riffle, bridge and square, then a cut (lift the top half aside, set the rest on it, back to the
  // middle), then the deck back to the left hand.
  const { TAKE, BEAT_HOLE, BEAT_BURN, BEAT_BOARD, FLY, FLY_M, BEAT_FOLD, BEAT_REVEAL, SHOW, FOLD_WIN, PICK, BACK } = BL.pokerRules.DEAL;
  const SLIDE = 0.45, TURN = 0.35;
  const { GATHER: SH_GATHER, SPLIT: SH_SPLIT, RIFFLE: SH_RIFFLE, BRIDGE: SH_BRIDGE, SQUARE: SH_SQUARE, CUT: SH_CUT, HOME: SH_HOME } = BL.pokerRules.DEAL;
  const SH_ROUND = SH_SPLIT + SH_RIFFLE + SH_BRIDGE + SH_SQUARE, SH_TIME = SH_GATHER + 2 * SH_ROUND + SH_CUT + SH_HOME;
  // A queue more than LAG seconds behind snaps; behind by more than CATCH it plays up to MAX_RATE times as fast.
  const LAG = 9, CATCH = 1.2, MAX_RATE = 4;
  // The wait's shuffle is left IDLE_OUT times as fast as it plays. The dealer's head turns at most LOOK_MAX either way
  // toward a seat, eased at LOOK_EASE a second; LOOK_FROM is how far ahead of its feet its head leans over the rail.
  const IDLE_OUT = 3, LOOK_MAX = 1.25, LOOK_EASE = 6, LOOK_FROM = 0.25;
  // An event's whole time, added up here once (a sum made as an event starts would be a new heap number each time).
  const DUR_HOLE = TAKE + BEAT_HOLE, DUR_BURN = TAKE + BEAT_BURN, DUR_BOARD = TAKE + BEAT_BOARD;
  // Where the cards lie on the felt, flat: each seat's two hole cards and its bet and each board slot, x and z, and each seat's yaw.
  const HOLE_XZ = new Float64Array(SEATS * 4), SEAT_YAW = new Float64Array(SEATS), SLOT_XZ = new Float64Array(10), BET_XZ = new Float64Array(SEATS * 2);
  for (let j = 0; j < SEATS; j++) { BET_XZ[j * 2] = Z.seats[j].bet.x; BET_XZ[j * 2 + 1] = Z.seats[j].bet.z; SEAT_YAW[j] = Z.seats[j].cards.yaw; for (let k = 0; k < 2; k++) { HOLE_XZ[j * 4 + k * 2] = Z.seats[j].hole[k].x; HOLE_XZ[j * 4 + k * 2 + 1] = Z.seats[j].hole[k].z; } }
  for (let k = 0; k < 5; k++) { SLOT_XZ[k * 2] = Z.slots[k].x; SLOT_XZ[k * 2 + 1] = Z.slots[k].z; }
  // The turn of the dealer's head toward each seat's sitter (+ to its left, the table's +x), and of its eyes (-1 to 1, the
  // same way). A seat further round than BESIDE (the two right beside the dealer) gets only BESIDE_HEAD of a turn, and
  // the eyes slide over to that side the rest of the way, rather than the head craning round to it.
  const BESIDE = 1.4, BESIDE_HEAD = 0.75;
  const SEAT_LOOK = new Float64Array(SEATS), SEAT_EYE = new Float64Array(SEATS);
  for (let j = 0; j < SEATS; j++) {
    const a = Math.atan2(P.SEATS[j].hipX, P.SEATS[j].hipZ - P.DEALER_Z - LOOK_FROM), side = Math.abs(a) > BESIDE;
    SEAT_LOOK[j] = side ? Math.sign(a) * BESIDE_HEAD : Math.max(-LOOK_MAX, Math.min(LOOK_MAX, a));
    SEAT_EYE[j] = side ? Math.sign(a) : 0;
  }
  // The dealer's eyes, as parts that can slide: the head draws its irises and their glints into its own face, so a plate
  // in the socket's own colour is laid just proud of each socket and the irises and glints, copied from the face, just
  // proud of that, on a node that moves along the head's x. Found from the head's own faces, once a head geometry; null
  // for a head with no such eyes. EYE_SLIDE is how far the irises go to either side, inside the socket.
  const EYE_SLIDE = 0.04, EYE_PROUD = 0.002, eyeParts = new WeakMap();
  const hex = c => "#" + c.map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
  const eyesOf = geo => {
    if (eyeParts.has(geo)) return eyeParts.get(geo);
    const V = geo.verts, boxes = new Map();
    // Every face square to the head's forward axis, gathered by its colour and its plane into its bounds.
    for (const f of geo.faces) {
      const z = V[3 * f.i[0] + 2];
      let flat = true;
      for (const i of f.i) if (Math.abs(V[3 * i + 2] - z) > 1e-4) { flat = false; break; }
      if (!flat || f.i.length < 3) continue;
      const key = f.color.join() + "@" + z.toFixed(4); let b = boxes.get(key);
      if (!b) boxes.set(key, b = { color: f.color, emissive: f.emissive || 0, z, lo: [Infinity, Infinity], hi: [-Infinity, -Infinity], parts: [null, null] });
      // Its two sides kept apart (`parts`: left of the head's middle, right of it), each the bounds of its faces there.
      let x0 = Infinity, x1 = -Infinity;
      for (const i of f.i) { x0 = Math.min(x0, V[3 * i]); x1 = Math.max(x1, V[3 * i]); }
      const part = b.parts[x0 + x1 < 0 ? 0 : 1] || (b.parts[x0 + x1 < 0 ? 0 : 1] = [Infinity, Infinity, -Infinity, -Infinity]);
      for (const i of f.i) {
        const x = V[3 * i], y = V[3 * i + 1];
        part[0] = Math.min(part[0], x); part[1] = Math.min(part[1], y); part[2] = Math.max(part[2], x); part[3] = Math.max(part[3], y);
        b.lo[0] = Math.min(b.lo[0], x); b.lo[1] = Math.min(b.lo[1], y); b.hi[0] = Math.max(b.hi[0], x); b.hi[1] = Math.max(b.hi[1], y);
      }
    }
    // The iris: a coloured (not grey) pair, one square each side, mirrored about the head's middle; the socket the
    // colour on the same plane that holds them with room to slide; the glint a colour on that plane inside the irises.
    let iris = null, socket = null, glint = null;
    for (const b of boxes.values()) {
      const [l, r] = b.parts, c = b.color;
      if (!l || !r || Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 24 || Math.abs(l[0] + r[2]) > 1e-3 || Math.abs(l[2] + r[0]) > 1e-3) continue;
      if (Math.abs((l[2] - l[0]) - (l[3] - l[1])) > 1e-3 || l[2] - l[0] > 0.1) continue;
      for (const s of boxes.values()) if (s !== b && s.z === b.z && s.lo[0] <= b.lo[0] - EYE_SLIDE && s.hi[0] >= b.hi[0] + EYE_SLIDE && s.lo[1] <= b.lo[1] + 1e-4 && s.hi[1] >= b.hi[1] - 1e-4 && s.hi[1] - s.lo[1] < 0.1) { iris = b; socket = s; }
      if (iris) break;
    }
    if (iris) for (const b of boxes.values()) if (b !== iris && b !== socket && b.z === iris.z && b.lo[0] >= iris.lo[0] - 1e-4 && b.hi[0] <= iris.hi[0] + 1e-4 && b.lo[1] >= iris.lo[1] - 1e-4 && b.hi[1] <= iris.hi[1] + 1e-4) glint = b;
    let out = null;
    if (iris) {
      const flat = (b, z, [x0, y0, x1, y1]) => M.box({ w: x1 - x0, h: y1 - y0, d: EYE_PROUD, color: hex(b.color), emissive: b.emissive, offset: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: iris.z + z } });
      const plate = M.characterGeometry(flat(socket, EYE_PROUD / 2, [socket.lo[0], socket.lo[1], socket.hi[0], socket.hi[1]]));
      const pupils = M.characterGeometry(M.merge(...iris.parts.map(r => flat(iris, 1.5 * EYE_PROUD, r)), ...(glint ? glint.parts.filter(Boolean).map(r => flat(glint, 2.5 * EYE_PROUD, r)) : [])));
      out = { plate, pupils };
    }
    eyeParts.set(geo, out);
    return out;
  };
  // Each table's live deal by the table's index (`chipGesture`), from the playing scene's `register` to its `dispose`.
  const live = new Array(BL.pokerRules.TABLES || 8).fill(null);
  const ACTION = { take: 1, follow: 2, chips: 3, rest: 0 };
  const smooth = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
  const bump = u => u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u);
  // A small integer hash, for the burn pile's spots (no Math.random: every page lays the same pile).
  const hash = n => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

  // ---- the deck's one geometry ------------------------------------------------------------------------------------
  // A block a card's size round its rounded outline, from y 0 to 1 (a node scales it to its height), its sides banded
  // like the edges of a stack, open on top: each stack wears a real card back there (`stack` in `create`), the one every
  // dealt card shows, at a dealt card's size. Built at room size, so a deck node scales only its height.
  const deckGeometry = M.cached(() => {
    const g = M.geometry(), W = CARD_W / 2, L = CARD_L / 2, R = 0.034 * K, ring = [];
    const rgb = BL.math.hexToRgb, PAPER = rgb("#fffdf6"), EDGE = rgb("#ddd4c2");
    for (let c = 0; c < 4; c++) {
      const cx = c === 0 || c === 3 ? W - R : -(W - R), cz = c < 2 ? L - R : -(L - R);
      for (let s = 0; s <= 4; s++) { const a = c * Math.PI / 2 + s * Math.PI / 8; ring.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]); }
    }
    const n = ring.length, at = (p, y) => M.pushVert(g, p[0], y, p[1]);
    // A face looking up wants its outline clockwise seen from above (the card's own print's winding), down the other way.
    const up = (pts, y, color) => { const idx = pts.map(p => at(p, y)); let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - a[1] * b[0]; } if (area > 0) idx.reverse(); M.face(g, idx, color); };
    const down = (pts, y, color) => { const idx = pts.map(p => at(p, y)); let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - a[1] * b[0]; } if (area < 0) idx.reverse(); M.face(g, idx, color); };
    down(ring, 0, PAPER);
    const bands = [0, 0.3, 0.36, 0.64, 0.7, 1];
    for (let b = 0; b + 1 < bands.length; b++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, c = b % 2 ? EDGE : PAPER;
      M.face(g, [at(ring[i], bands[b]), at(ring[i], bands[b + 1]), at(ring[j], bands[b + 1]), at(ring[j], bands[b])], c);
    }
    // Outline faces would cost thousands of targets for nothing: the deck is never pickable or outlined.
    return g;
  });

  // ---- the arm aim (poker-games.js's, which poses its croupiers with it) ----------------------------------------------
  const aim = BL.pokerGames.aim;

  // ---- the shuffle, baked once ---------------------------------------------------------------------------------------
  // The shuffle's poses sampled SH_RATE times a second over SH_TIME, each sample SH_S numbers: the deck in hand's, then
  // the two halves' (bottom middle x y z, yaw, roll, cards), then the left fist's and the right's targets (x y z). A table
  // reads them back with straight-line steps between samples, so a frame of the shuffle calls nothing.
  const SH_RATE = 120, SH_S = 24, SH_N = Math.ceil(SH_TIME * SH_RATE) + 2;
  const shuffleTable = M.cached(() => {
    const T = new Float32Array(SH_N * SH_S), POSE = new Float64Array(5), want = new Float64Array(6);
    const mock = () => ({ visible: false, n: 0, position: { x: 0, y: 0, z: 0 }, rotation: { y: 0, z: 0 } });
    const deck = mock(), halfA = mock(), halfB = mock();
    const place = (node, n) => { node.visible = n > 0; node.n = n > 0 ? n : 0; node.position.x = POSE[0]; node.position.y = POSE[1]; node.position.z = POSE[2]; node.rotation.y = POSE[3]; node.rotation.z = POSE[4]; };
    const pose = t => {
      const L = 0, R = 3; let a = 26, bN = 26, mid = 0, ax = SHUF.x + HALF_X, bx = SHUF.x - HALF_X, y = SHUF.y, ra = 0, rb = 0, lift = 0;
      if (t < SH_GATHER) {
        // The deck from the hand to the middle, turning its long side toward the table's middle.
        const u = smooth(t / SH_GATHER);
        POSE[0] = DECK.x + (SHUF.x - DECK.x) * u; POSE[1] = DECK.y + (SHUF.y - DECK.y) * u + 0.04 * bump(u); POSE[2] = DECK.z + (SHUF.z - DECK.z) * u; POSE[3] = DECK_YAW * (1 - u); POSE[4] = 0; place(deck, 52);
        halfA.visible = halfB.visible = false;
        want[L] = deck.position.x + CARD_W / 2 + 0.05; want[L + 1] = deck.position.y + 0.02; want[L + 2] = deck.position.z - 0.02;
        want[R] = deck.position.x - CARD_W / 2 - 0.05; want[R + 1] = deck.position.y + 0.02; want[R + 2] = deck.position.z - 0.02;
        return;
      }
      let s = t - SH_GATHER;
      if (s < 2 * SH_ROUND) {
        s %= SH_ROUND;
        if (s < SH_SPLIT) { const u = smooth(s / SH_SPLIT); ax = SHUF.x + HALF_X * u; bx = SHUF.x - HALF_X * u; mid = 0; lift = 0.03 * bump(u); a = bN = 26; }
        else if (s < SH_SPLIT + SH_RIFFLE) {
          // The halves tip in and their cards fall together, interleaved, into one stack between them.
          const u = (s - SH_SPLIT) / SH_RIFFLE, k = smooth(u);
          ra = -0.42 * bump(Math.min(1, u * 1.2)); rb = -ra; mid = Math.round(52 * k); a = Math.ceil((52 - mid) / 2); bN = 52 - mid - a;
          ax = SHUF.x + HALF_X * (1 - 0.35 * k); bx = SHUF.x - HALF_X * (1 - 0.35 * k); lift = 0.05 * bump(u);
        } else if (s < SH_SPLIT + SH_RIFFLE + SH_BRIDGE) {
          // The bridge: the stack arched up between the hands and let fall.
          const u = (s - SH_SPLIT - SH_RIFFLE) / SH_BRIDGE; mid = 52; a = bN = 0; y = SHUF.y + 0.07 * bump(u); ra = 0.12 * bump(u);
        } else { const u = (s - SH_SPLIT - SH_RIFFLE - SH_BRIDGE) / SH_SQUARE; mid = 52; a = bN = 0; ra = 0.03 * Math.sin(u * TAU * 2) * (1 - u); }
      } else if (s < 2 * SH_ROUND + SH_CUT) {
        // The cut: the top half lifted aside to the right, the rest set on it, and back to the middle.
        const u = (s - 2 * SH_ROUND) / SH_CUT;
        if (u < 0.4) { const k = smooth(u / 0.4); POSE[0] = SHUF.x - 0.32 * k; POSE[1] = SHUF.y + 26 * PER * (1 - k) + 0.06 * bump(k); POSE[2] = SHUF.z; POSE[3] = 0; POSE[4] = 0; place(halfB, 26); POSE[0] = SHUF.x; POSE[1] = SHUF.y; POSE[2] = SHUF.z; POSE[3] = 0; POSE[4] = 0; place(deck, 26); halfA.visible = false; }
        else if (u < 0.75) { const k = smooth((u - 0.4) / 0.35); POSE[0] = SHUF.x - 0.32; POSE[1] = SHUF.y; POSE[2] = SHUF.z; POSE[3] = 0; POSE[4] = 0; place(halfB, 26); POSE[0] = SHUF.x - 0.32 * k; POSE[1] = SHUF.y + 26 * PER * k + 0.06 * bump(k); POSE[2] = SHUF.z; POSE[3] = 0; POSE[4] = 0; place(deck, 26); halfA.visible = false; }
        else { const k = smooth((u - 0.75) / 0.25); halfB.visible = halfA.visible = false; POSE[0] = SHUF.x - 0.32 * (1 - k); POSE[1] = SHUF.y; POSE[2] = SHUF.z; POSE[3] = 0; POSE[4] = 0; place(deck, 52); }
        want[L] = deck.position.x + CARD_W / 2 + 0.05; want[L + 1] = deck.position.y + 0.02; want[L + 2] = SHUF.z - 0.02;
        want[R] = halfB.visible ? halfB.position.x - CARD_W / 2 - 0.05 : deck.position.x - CARD_W / 2 - 0.05; want[R + 1] = SHUF.y + 0.04; want[R + 2] = SHUF.z - 0.02;
        return;
      } else {
        // Home: back into the left hand's grip, its long side across the table again.
        const u = smooth((s - 2 * SH_ROUND - SH_CUT) / SH_HOME);
        POSE[0] = SHUF.x + (DECK.x - SHUF.x) * u; POSE[1] = SHUF.y + (DECK.y - SHUF.y) * u; POSE[2] = SHUF.z + (DECK.z - SHUF.z) * u; POSE[3] = DECK_YAW * u; POSE[4] = 0; place(deck, 52);
        halfA.visible = halfB.visible = false;
        want[L] = SHUF.x + HALF_X + CARD_W / 2 + 0.05 + (GRIP.x - SHUF.x - HALF_X - CARD_W / 2 - 0.05) * u; want[L + 1] = SHUF.y + 0.02 + (GRIP.y - SHUF.y - 0.02) * u; want[L + 2] = SHUF.z + (GRIP.z - SHUF.z) * u;
        want[R] = deck.position.x - CARD_W / 2 - 0.05 + (REST_R.x - deck.position.x + CARD_W / 2 + 0.05) * u; want[R + 1] = SHUF.y + 0.04 + (REST_R.y - SHUF.y - 0.04) * u; want[R + 2] = SHUF.z + (REST_R.z - SHUF.z) * u;
        return;
      }
      POSE[0] = ax; POSE[1] = y + lift; POSE[2] = SHUF.z; POSE[3] = 0; POSE[4] = ra; place(halfA, a); POSE[0] = bx; POSE[1] = y + lift; POSE[2] = SHUF.z; POSE[3] = 0; POSE[4] = rb; place(halfB, bN); POSE[0] = SHUF.x; POSE[1] = y; POSE[2] = SHUF.z; POSE[3] = 0; POSE[4] = mid === 52 ? ra : 0; place(deck, mid);
      want[L] = ax + CARD_W / 2 + 0.05; want[L + 1] = y + lift + 0.03; want[L + 2] = SHUF.z - 0.02;
      want[R] = bx - CARD_W / 2 - 0.05; want[R + 1] = y + lift + 0.03; want[R + 2] = SHUF.z - 0.02;
    };
    for (let i = 0; i < SH_N; i++) {
      deck.visible = halfA.visible = halfB.visible = false;
      pose(Math.min(SH_TIME, i / SH_RATE));
      const o = i * SH_S;
      [deck, halfA, halfB].forEach((n, k) => { const q = o + k * 6; T[q] = n.position.x; T[q + 1] = n.position.y; T[q + 2] = n.position.z; T[q + 3] = n.rotation.y; T[q + 4] = n.rotation.z; T[q + 5] = n.visible ? n.n : 0; });
      for (let k = 0; k < 6; k++) T[o + 18 + k] = want[k];
    }
    return T;
  });

  // ---- one table's deal -------------------------------------------------------------------------------------------
  const create = table => {
    const geo = P.geometry(), back = geo.back, root = S.createNode(), agent = table.agent, index = table.index;
    S.addChild(table.root, root);
    agent.chest.rotation.x = LEAN;
    // The pool: each card's geometry while it flies (`face`: its face's, or -1 for a back), and its state.
    const nodes = new Array(POOL), FREE = 0, FLYING = 1, RESTING = 2;
    for (let n = 0; n < POOL; n++) { const c = S.createNode({ geometry: back, scale: { x: K, y: K, z: K } }); c.visible = false; nodes[n] = c; S.addChild(root, c); }
    // A stack: its banded body scaled to its height (`tall`) and a card back on top, as large as a dealt card and as thick
    // for the table's rise, so the deck in hand reads as the cards it deals.
    const deckGeo = deckGeometry(), stack = () => {
      const n = S.createNode(), body = S.createNode({ geometry: deckGeo }), top = S.createNode({ geometry: back, scale: { x: K, y: K, z: K } });
      n.body = body; n.top = top; n.visible = false; S.addChild(n, body, top); S.addChild(root, n); return n;
    };
    const tall = (node, h) => { node.body.scale.y = h; node.top.position.y = h + HALF * F[RISE]; };
    const deck = stack(), halfA = stack(), halfB = stack();
    // Per pool card: state, its flight (from x y z yaw flip, to x y z yaw flip, arc, time, duration), what it lands as
    // (L_* and an argument), its card (-1 unknown), and for a resting pile card its spot.
    const state = new Uint8Array(POOL), from = new Float32Array(POOL * 5), to = new Float32Array(POOL * 5), arc = new Float32Array(POOL);
    const ft = new Float32Array(POOL), fd = new Float32Array(POOL), land = new Uint8Array(POOL), landA = new Int8Array(POOL), landB = new Int8Array(POOL), cardOf = new Int8Array(POOL);
    // The hand each flying pool card was dealt in (a board card's face learnt later goes only to its own hand's card).
    const flyHand = new Float64Array(POOL).fill(-1);
    // Each burn pile card's height in the pile (the cards it lies over, resting or on their way), its y CARD_LIFT + GAP
    // a level, times the table's rise.
    const pileLvl = new Uint8Array(POOL);
    // A card just launched (`born`, `bornN` of them) flies from where its source says: the deck's top (`srcA` cards under
    // it), a seat's hole place (`srcA` twice the seat and the card), a board slot or its own place on the pile, face up at
    // its start or end as `faceUp`'s bits 1 and 2 say; `topTo` is a gathered card's place in the deck. `update` works the
    // poses out with every other fraction: what a card's launch runs is too seldom called to be compiled, and there each
    // fraction it touched would be a new heap number.
    const born = new Uint8Array(POOL), src = new Uint8Array(POOL), srcA = new Uint8Array(POOL), faceUp = new Uint8Array(POOL), topTo = new Uint8Array(POOL);
    let bornN = 0;
    const S_DECK = 1, S_SEAT = 2, S_SLOT = 3, S_PILE = 4;
    const L_HOLE = 1, L_BOARD = 2, L_PILE = 3, L_DECK = 4, L_FACE = 5;
    // What the felt shows: each seat's cards landed (bit k for hole card k) and in flight to it, whether they show
    // their faces and which; each board slot's card (-1 unknown) and whether it has landed; the pile's cards in order
    // (pool indices, `pile`), and the deck's count. All of it belongs to the one hand on the felt, `feltHand` (-1 for none).
    const seatOn = new Uint8Array(SEATS), seatFly = new Uint8Array(SEATS), seatFace = new Uint8Array(SEATS), seatCard = new Int8Array(SEATS * 2).fill(-1);
    const boardCard = new Int8Array(5).fill(-1), boardOn = new Uint8Array(5), pile = new Int16Array(POOL);
    let pileN = 0, deckN = 52, toDeck = 0, toPile = 0, feltHand = -1;
    // How far the queue has read the sequence: its hand, how many of its numbers (three an event) are queued, that
    // hand's button (the collect gathers from left of it), and whether the felt will be clear once the queue has played.
    let qHand = -1, qSeen = 0, qDealer = 0, qClear = true;
    // The queue: a ring of events (kind, three arguments, a time, the hand it belongs to), with the one playing at `head`.
    // A board card carries its face in `qB` (-1 not yet public), a reveal its seat's two in `qB` and `qC`, a collect its
    // hand's button in `qA`.
    const qKind = new Uint8Array(Q), qA = new Int8Array(Q), qB = new Int8Array(Q), qC = new Int8Array(Q), qT = new Float32Array(Q), qH = new Float64Array(Q);
    // `fresh` is how many at the queue's end the latest snapshot queued: what is queued before them is behind.
    let head = 0, count = 0, fresh = 0, playing = false, launched = 0, evSource = 0;
    // The frame's fractions kept in a typed array, so none is boxed into a new heap number as it changes: the event's
    // time and length, the queue's rate, the shuffle's time (-1 while none), pending's answer; and a pose handed over a call.
    const F = new Float64Array(12), EVT = 0, EVDUR = 1, RATE = 2, SHUFT = 3, PEND = 4, RISE = 5, LEFT = 6, IDLE = 7, IDLE_END = 8, LOOK = 9, EYE = 10, EYE_AT = 11, POSE = new Float64Array(5);
    F[RATE] = 1; F[SHUFT] = -1; F[RISE] = 1; F[IDLE] = -1;
    // The wait's shuffle: its clock in F[IDLE] (-1 while none), whether a hand is awaited (`expect`), and once it is
    // being left, where its last riffle ends (F[IDLE_END]). The head: the turn asked for in F[LOOK].
    let awaited = false, idleOut = false;
    const head0 = agent.parts ? agent.parts.head : null;
    // The eyes that slide (`eyesOf`), on the head the dealer is drawn with; null where it has none to slide.
    const eyes = agent.visualHead && agent.visualHead.geometry ? eyesOf(agent.visualHead.geometry) : null;
    const pupils = eyes ? S.createNode({ geometry: eyes.pupils }) : null;
    if (eyes) S.addChild(agent.visualHead, S.createNode({ geometry: eyes.plate }), pupils);
    // The hands: where each fist is now and where it is going, the free hand's action, and a gesture's path.
    const hand = new Float32Array(6), want = new Float32Array(6), dest = new Float32Array(4);
    // The chips' gesture on the free hand: its time and length (0 for none), and its path's start and end, x and z.
    const chip = new Float64Array(6), CT = 0, CDUR = 1;
    let chipNew = false, chipPush = false, chipSeat = -1;
    let action = ACTION.rest, posedRest = false;
    // Scratch for the collect's sources (kind and argument a card) and a pile spot.
    const srcKind = new Uint8Array(POOL), srcArg = new Int8Array(POOL), spot = new Float32Array(4);
    let srcN = 0, spotLvl = 0, burnLvl = 0;

    // -- poses --
    const pileY = level => FELT_Y + (LIFT + level * GAP) * F[RISE];
    // The burn pile's next spot, into `spot` (x level z yaw): hashed from the table, the hand and its place in the pile,
    // its rotated card wholly inside ZONES.burn, a level over the highest pile card (resting or on its way) it overlaps.
    const pileSpot = place => {
      const seed = (index * 7919 + Math.max(0, feltHand) * 104729 + place * 31) | 0, b = Z.burn;
      const yaw = Math.PI / 2 + (hash(seed) - 0.5) * 0.36, c = Math.abs(Math.cos(yaw)), sn = Math.abs(Math.sin(yaw));
      const hx = c * CARD_W / 2 + sn * CARD_L / 2, hz = sn * CARD_W / 2 + c * CARD_L / 2;
      const x = b.x + (hash(seed + 1) * 2 - 1) * (b.hw - hx), z = b.z + (hash(seed + 2) * 2 - 1) * (b.hd - hz);
      let level = 0;
      for (let n = 0; n < POOL; n++) {
        const under = state[n] === RESTING || state[n] === FLYING && land[n] === L_PILE;
        if (!under) continue;
        const o = n * 5, px = state[n] === RESTING ? nodes[n].position.x : to[o], pz = state[n] === RESTING ? nodes[n].position.z : to[o + 2];
        const dx = px > x ? px - x : x - px, dz = pz > z ? pz - z : z - pz;
        if (dx < hx + CARD_L / 2 && dz < hz + CARD_L / 2 && pileLvl[n] + 1 > level) level = pileLvl[n] + 1;
      }
      spotLvl = level; spot[0] = x; spot[2] = z; spot[3] = yaw;
    };
    // A pool card drawn: its flip (0 face up, pi face down) as the face's geometry turned by it, or past the edge-on
    // half the back's turned by the rest, so it never shows a face's blank underside.
    // (its pose in POSE: x y z yaw flip)
    const drawCard = n => {
      const c = nodes[n], flip = POSE[4]; c.position.x = POSE[0]; c.position.y = POSE[1]; c.position.z = POSE[2]; c.rotation.y = POSE[3]; c.scale.y = K * F[RISE];
      if (flip < Math.PI / 2 && cardOf[n] >= 0) { c.geometry = P.card(cardOf[n]); c.rotation.z = flip; }
      else { c.geometry = back; c.rotation.z = flip - Math.PI; }
      c.visible = true;
    };
    const take = () => { for (let n = 0; n < POOL; n++) if (state[n] === FREE) return n; return -1; };
    // Flies a pool card from its source (`S_*`, its argument, `up` its faces' bits) to where it lands as `kind` with (a, b),
    // over `fd[n]` with an arc `arc[n]` high (set first; no time is a dealt card's, by how far it goes).
    const fly = (n, kind, a, b, source, arg, up) => {
      state[n] = FLYING; ft[n] = 0; land[n] = kind; landA[n] = a; landB[n] = b;
      src[n] = source; srcA[n] = arg; faceUp[n] = up; born[n] = 1; bornN++;
      if (kind === L_DECK) toDeck++;
      if (kind === L_PILE) toPile++;
    };
    // A flying card drawn where its time has it, eased out (its arc too, so it settles onto its place with no last drop).
    const glide = n => {
      const o = n * 5, u = ft[n] < fd[n] ? ft[n] / fd[n] : 1, e = 1 - (1 - u) * (1 - u);
      // (a pile or a seat's first card, which lies on its second, lands at its height for the table's rise this frame)
      if (land[n] === L_PILE) to[o + 1] = FELT_Y + (LIFT + pileLvl[n] * GAP) * F[RISE]; else if (land[n] === L_HOLE || land[n] === L_FACE) to[o + 1] = FELT_Y + (LIFT + (1 - landB[n]) * GAP) * F[RISE];
      POSE[0] = from[o] + (to[o] - from[o]) * e; POSE[1] = from[o + 1] + (to[o + 1] - from[o + 1]) * e + (u < 1 ? arc[n] * Math.sin(Math.PI * e) : 0); POSE[2] = from[o + 2] + (to[o + 2] - from[o + 2]) * e;
      POSE[3] = from[o + 3] + (to[o + 3] - from[o + 3]) * e; POSE[4] = from[o + 4] + (to[o + 4] - from[o + 4]) * u * u * (3 - 2 * u);
      drawCard(n);
    };
    // The felt's own cards shown as they are.
    const showSeat = j => { const g = table.backs[j], on = seatOn[j]; g.visible = on !== 0; for (let k = 0; k < 2; k++) { const c = g.children[k]; c.visible = (on & (1 << k)) !== 0; c.geometry = seatFace[j] && seatCard[j * 2 + k] >= 0 ? P.card(seatCard[j * 2 + k]) : back; } };
    const showBoard = k => { const b = table.board[k]; b.visible = boardOn[k] === 1; if (b.visible) b.geometry = boardCard[k] >= 0 ? P.card(boardCard[k]) : back; };
    const showDeck = () => {
      deck.visible = deckN > 0 && F[SHUFT] < 0;
      deck.position.x = DECK.x; deck.position.y = DECK.y; deck.position.z = DECK.z; deck.rotation.y = DECK_YAW; deck.rotation.z = 0;
      tall(deck, Math.max(deckN, 1) * PER);
    };
    // A card coming to rest on the burn pile: on Canvas 2D sorted as one stack with the pile's first card, after every
    // card lower in the pile.
    const restPile = n => { const c = nodes[n]; c.layerAnchor = pileN ? nodes[pile[0]] : null; c.layerBase = pileLvl[n] * (LEVELS + 1); pile[pileN++] = n; };
    const unPile = n => { const c = nodes[n]; c.layerAnchor = null; c.layerBase = 0; };
    // A card arriving where it rests.
    const arrive = n => {
      const kind = land[n], a = landA[n], b = landB[n];
      if (born[n]) { born[n] = 0; bornN--; }
      if (kind === L_PILE) { state[n] = RESTING; toPile--; restPile(n); return; }
      const card = cardOf[n];
      state[n] = FREE; nodes[n].visible = false; cardOf[n] = -1; flyHand[n] = -1;
      if (kind === L_HOLE) { seatFly[a]--; seatOn[a] |= 1 << b; showSeat(a); }
      else if (kind === L_FACE) { seatFly[a]--; seatOn[a] |= 1 << b; seatFace[a] = 1; showSeat(a); }
      else if (kind === L_BOARD) { boardCard[a] = card; boardOn[a] = 1; showBoard(a); }
      else if (kind === L_DECK) { toDeck--; deckN++; deck.visible = F[SHUFT] < 0; }
    };

    // -- the queue --
    const push = (kind, a = 0, b = 0, t = 0, c = 0) => {
      if (count >= Q) return false;
      const i = (head + count) % Q; qKind[i] = kind; qA[i] = a; qB[i] = b; qC[i] = c; qT[i] = t; qH[i] = qHand; count++;
      return true;
    };
    // How long the queue's first `upto` events, past the first `skip` of them, still have to play at rate 1 (the event
    // playing counted from where it stands), into F[PEND]. A collect takes as long as the cards out by then.
    const pending = (upto, skip = 0) => {
      let t = 0, out = 52 - deckN;
      for (let k = 0; k < upto; k++) {
        const i = (head + k) % Q, kind = qKind[i], on = playing && k === 0, sum = k >= skip;
        if (on) { if (sum && F[EVDUR] > F[EVT]) t += F[EVDUR] - F[EVT]; }
        else if (sum) t += kind === HOLE ? DUR_HOLE : kind === BURN ? DUR_BURN : kind === BOARD ? DUR_BOARD : kind === FOLD ? BEAT_FOLD : kind === REVEAL ? BEAT_REVEAL
          : kind === HOLD || kind === GESTURE || kind === PAUSE ? qT[i] : kind === COLLECT ? (out > 0 ? (out - 1) * PICK + BACK : 0) : kind === SHUFFLE ? SH_TIME : 0;
        if (kind === COLLECT) out = 0;
        else if ((kind === HOLE || kind === BURN || kind === BOARD) && !(on && launched)) out++;
      }
      F[PEND] = t;
    };

    // -- the snapshot --
    // Clears the felt and the queue at once: every card back in the deck, squared and shuffled.
    const clearAll = () => {
      head = count = fresh = 0; playing = false; F[EVT] = F[EVDUR] = 0; F[SHUFT] = -1; F[IDLE] = -1; idleOut = false; chip[CDUR] = 0;
      clearFelt();
    };
    const clearFelt = () => {
      for (let n = 0; n < POOL; n++) { state[n] = FREE; born[n] = 0; nodes[n].visible = false; cardOf[n] = -1; flyHand[n] = -1; unPile(n); }
      bornN = 0; feltHand = -1; seatOn.fill(0); seatFly.fill(0); seatFace.fill(0); seatCard.fill(-1); boardOn.fill(0); boardCard.fill(-1);
      pileN = 0; toDeck = toPile = 0; deckN = 52; halfA.visible = halfB.visible = false;
      for (let j = 0; j < SEATS; j++) showSeat(j);
      for (let k = 0; k < 5; k++) showBoard(k);
      showDeck();
    };
    // A pile card laid at once (a snap).
    const layPile = () => {
      const n = take(); if (n < 0) return;
      const o = n * 5; pileSpot(pileN); pileLvl[n] = spotLvl; to.set(spot, o); to[o + 1] = pileY(spotLvl); to[o + 4] = Math.PI;
      state[n] = RESTING; cardOf[n] = -1; for (let k = 0; k < 5; k++) POSE[k] = to[o + k]; drawCard(n); restPile(n); deckN--;
    };
    // The event at the head done at once, with no motion, and dropped.
    const skipHead = () => {
      const kind = qKind[head], a = qA[head], b = qB[head];
      if (kind <= REVEAL) feltHand = qH[head];
      if (kind === HOLE) { seatOn[a] |= 1 << b; deckN--; showSeat(a); }
      else if (kind === BURN) layPile();
      else if (kind === BOARD) { boardCard[a] = b; boardOn[a] = 1; deckN--; showBoard(a); }
      else if (kind === FOLD) { for (let k = 0; k < 2; k++) if (seatOn[a] & (1 << k)) { deckN++; layPile(); } seatOn[a] = 0; showSeat(a); }
      else if (kind === REVEAL) { seatCard[a * 2] = b; seatCard[a * 2 + 1] = qC[head]; seatFace[a] = 1; showSeat(a); }
      else if (kind === COLLECT) clearFelt();
      head = (head + 1) % Q; count--;
    };
    // Starts from snapshot `s` as a checkpoint with `left` seconds of its presentation still to play: a late arrival, a
    // reconnect or a queue too far behind. Every event that has run out is done at once and never played, the one
    // playing is taken up where it stands, and the rest are queued. With `left` unknown (below 0) everything dealt is in
    // place, and a hand with its result shows its public showdown from the hold's start: no card dealt again, no hand
    // turned over again. (`left` rides in F[LEFT], so no fraction is handed over.)
    const snapTo = s => {
      clearAll();
      qHand = -1; qSeen = 0; qClear = true;
      if (s.sequence) queue(s); else snapOld(s);
      let drop = 0;
      if (F[LEFT] < 0) { if (s.result) while (drop < count && qKind[drop] !== HOLD) drop++; else drop = count; }
      else for (let k = 1; k <= count; k++) { pending(count, k); if (F[PEND] >= F[LEFT] - 1e-9) drop = k; }
      for (; drop > 0; drop--) skipHead();
      pending(count);
      if (count && F[LEFT] >= 0 && F[PEND] > F[LEFT]) {
        // The event under way.
        start(); F[EVT] = Math.min(F[EVDUR], F[PEND] - F[LEFT]);
        if (qKind[head] === COLLECT) while (evSource < srcN && F[EVT] >= evSource * PICK) {
          const n = gather(), t = F[EVT] - (evSource - 1) * PICK;
          if (t >= fd[n]) arrive(n); else ft[n] = t;
        } else if (qKind[head] === SHUFFLE) { F[SHUFT] = F[EVT]; applyShuffle(); }
      }
      fresh = count;
      if (F[SHUFT] < 0) showDeck();
    };
    // A snapshot with no sequence (a host older than it) put in place from what it shows, its result still to be held.
    const snapOld = s => {
      qHand = s.hand; qDealer = s.dealer;
      if (s.phase === "waiting") return;
      qClear = false; feltHand = s.hand;
      for (let j = 0; j < SEATS; j++) {
        const p = s.seats[j];
        if (!p || !p.inHand) continue;
        if (p.folded) { layPile(); layPile(); continue; }
        seatOn[j] = 3; deckN -= 2;
        if (s.result && s.result.revealed && faceOf(p.cards[0]) >= 0 && faceOf(p.cards[1]) >= 0) { seatCard[j * 2] = p.cards[0]; seatCard[j * 2 + 1] = p.cards[1]; seatFace[j] = 1; }
        showSeat(j);
      }
      const shown = s.board.length < 5 ? s.board.length : 5;
      for (let k = 0; k < shown; k++) { boardCard[k] = faceOf(s.board[k]); boardOn[k] = 1; deckN--; showBoard(k); }
      for (let n = shown >= 5 ? 3 : shown >= 4 ? 2 : shown >= 3 ? 1 : 0; n > 0; n--) layPile();
      if (s.result) { push(HOLD, 0, 0, s.result.revealed ? SHOW : FOLD_WIN); push(COLLECT, qDealer); push(SHUFFLE); qClear = true; }
    };
    /**
     * Queues the events of snapshot `s`'s presentation sequence the queue has not read: a new hand's deal (after
     * collecting and shuffling the last), folds, burns and board cards, and the result's reveal, hold, collect and
     * shuffle. `snap` (a first look, a session switch) starts from `s` as a checkpoint. `was` is the table's previous
     * snapshot; `left`, for a checkpoint only, how many seconds of `s`'s presentation are still to play, if the caller knows
     * (`restTime()` as it was, less the time since). A snapshot with no sequence (a host older than it) is only ever a checkpoint.
     */
    const sync = (s, was, snap, left = -1) => {
      F[LEFT] = left;
      if (snap || !was || qHand < 0 || !s.sequence) { snapTo(s); return; }
      const before = count;
      queue(s);
      fresh = count - before;
      if (count - fresh > 0) pending(count - fresh); else F[PEND] = 0;
      if (F[PEND] > LAG || count >= Q - 2) { F[LEFT] = -1; snapTo(s); }
    };
    const faceOf = c => Number.isInteger(c) ? c : -1;
    const queue = s => {
      const seq = s.sequence;
      if (s.hand !== qHand) {
        // A new hand: the last one's cards collected (from left of its own button) and shuffled first.
        if (!qClear) { push(COLLECT, qDealer); push(SHUFFLE); qClear = true; }
        qHand = s.hand; qSeen = 0; qDealer = s.dealer;
      }
      // A board face the table learns after its card was queued or dealt (a sealed table opens it later) goes to that
      // hand's own card only: still queued, in the air, or on the felt while that hand is.
      for (let k = 0; k < s.board.length && k < 5; k++) {
        const c = faceOf(s.board[k]);
        if (c < 0) continue;
        for (let q = 0; q < count; q++) { const i = (head + q) % Q; if (qKind[i] === BOARD && qH[i] === s.hand && qA[i] === k && qB[i] < 0) qB[i] = c; }
        for (let n = 0; n < POOL; n++) if (state[n] === FLYING && land[n] === L_BOARD && landA[n] === k && flyHand[n] === s.hand && cardOf[n] < 0) { cardOf[n] = c; faceUp[n] |= 2; to[n * 5 + 4] = 0; }
        if (feltHand === s.hand && boardOn[k] && boardCard[k] < 0) { boardCard[k] = c; showBoard(k); }
      }
      // A street that comes with an earlier one in the same reading is a runout's: nobody acted between them.
      let street = false, ran = false;
      for (; qSeen + 3 <= seq.length; qSeen += 3) {
        const kind = seq[qSeen], a = seq[qSeen + 1], b = seq[qSeen + 2];
        // A runout's last card lies half that wait before the hands are turned over or the result shown.
        if (ran && (kind === PLAY.REVEAL || kind === PLAY.RESULT)) { ran = false; push(PAUSE, 0, 0, RUNOUT / 2); }
        if (kind === PLAY.HOLE) { push(HOLE, a, b); qClear = false; }
        else if (kind === PLAY.FOLD) push(FOLD, a);
        else if (kind === PLAY.BURN) { if (street) { push(PAUSE, 0, 0, RUNOUT); ran = true; } push(BURN); }
        else if (kind === PLAY.BOARD) { push(BOARD, a, faceOf(s.board[a])); street = true; }
        else if (kind === PLAY.REVEAL) { const p = s.seats[a], c0 = p ? faceOf(p.cards[0]) : -1, c1 = p ? faceOf(p.cards[1]) : -1; if (c0 >= 0 && c1 >= 0) push(REVEAL, a, c0, 0, c1); }
        else if (kind === PLAY.RESULT) { push(HOLD, 0, 0, a ? SHOW : FOLD_WIN); push(COLLECT, qDealer); push(SHUFFLE); qClear = true; }
        // A hand called off (the sealed table's refund): its cards collected, nothing settled.
        else if (kind === PLAY.CANCEL && !qClear) { push(COLLECT, qDealer); push(SHUFFLE); qClear = true; }
      }
    };
    /** Queues a reach of the free hand: "sweep" from (x, z) in to the pot, "push" from the pot out to (x, z), over `seconds`. */
    const gesture = (kind, x, z, seconds) => {
      const i = (head + count) % Q;
      if (!push(GESTURE, kind === "push" ? 1 : 0, 0, Math.max(0.2, seconds))) return false;
      gx[i] = x; gz[i] = z;
      return true;
    };
    /**
     * Starts the free hand on the chips' own move at once, over whatever it is doing, for `seconds`: "sweep" from seat
     * `seat`'s bet (-1: from beside (x, z), across the bets) in to (x, z), or "push" from the pot out to (x, z), in the world.
     * The cards' queue plays on under it. A point past the arm's reach is reached toward. One already running gives way to it.
     */
    const chipGesture = (kind, seat, x, z, seconds) => {
      if (!(seconds > 0)) return false;
      // (kept as it came: `update` works the path out, so nothing here makes a fraction)
      chip[CT] = 0; chip[CDUR] = seconds; chip[4] = x; chip[5] = z; chipNew = true;
      chipPush = kind === "push"; chipSeat = seat >= 0 && seat < SEATS ? seat : -1;
      return true;
    };
    const gx = new Float32Array(Q), gz = new Float32Array(Q);

    // -- playing an event --
    const deckDraw = kind => kind === HOLE || kind === BURN || kind === BOARD;
    // Whether the event at the head may start: a fold or a reveal waits for the seat's cards to land, the collect for
    // every flight.
    const canStart = () => {
      const kind = qKind[head], a = qA[head];
      if (kind === FOLD || kind === REVEAL) return seatFly[a] === 0;
      if (kind === COLLECT || kind === SHUFFLE) { for (let n = 0; n < POOL; n++) if (state[n] === FLYING) return false; return true; }
      return true;
    };
    const start = () => {
      const kind = qKind[head], a = qA[head], b = qB[head];
      playing = true; F[EVT] = 0; launched = 0;
      // A card event puts its hand on the felt (the one before it collected already).
      if (kind <= REVEAL) feltHand = qH[head];
      if (kind === HOLE) { F[EVDUR] = DUR_HOLE; seatFly[a]++; }
      else if (kind === BURN) { F[EVDUR] = DUR_BURN; pileSpot(pileN + toPile); dest.set(spot); burnLvl = spotLvl; }
      else if (kind === BOARD) { F[EVDUR] = DUR_BOARD; }
      else if (kind === FOLD) {
        F[EVDUR] = BEAT_FOLD;
        for (let k = 0; k < 2; k++) {
          if (!(seatOn[a] & (1 << k))) continue;
          const n = take(); if (n < 0) continue;
          cardOf[n] = -1; pileSpot(pileN + toPile); pileLvl[n] = spotLvl; to.set(spot, n * 5);
          seatOn[a] &= ~(1 << k);
          fd[n] = SLIDE; arc[n] = 0.04; fly(n, L_PILE, a, 0, S_SEAT, a * 2 + k, 0);
        }
        showSeat(a);
      } else if (kind === REVEAL) {
        F[EVDUR] = BEAT_REVEAL;
        for (let k = 0; k < 2; k++) {
          if (!(seatOn[a] & (1 << k))) continue;
          const n = take(); if (n < 0) continue;
          seatCard[a * 2 + k] = k ? qC[head] : qB[head];
          cardOf[n] = seatCard[a * 2 + k];
          seatOn[a] &= ~(1 << k); seatFly[a]++;
          fd[n] = TURN; arc[n] = 0.08; fly(n, L_FACE, a, k, S_SEAT, a * 2 + k, 2);
        }
        showSeat(a);
      } else if (kind === HOLD || kind === GESTURE || kind === PAUSE) F[EVDUR] = qT[head];
      else if (kind === COLLECT) {
        // The board from the river back, the hands left of the button round, then the burn pile from its top.
        srcN = 0;
        for (let k = 4; k >= 0; k--) if (boardOn[k]) { srcKind[srcN] = L_BOARD; srcArg[srcN++] = k; }
        for (let k = 1; k <= SEATS; k++) { const j = (a + k + SEATS) % SEATS; for (let c = 0; c < 2; c++) if (seatOn[j] & (1 << c)) { srcKind[srcN] = L_HOLE; srcArg[srcN++] = j * 2 + c; } }
        for (let k = pileN - 1; k >= 0; k--) { srcKind[srcN] = L_PILE; srcArg[srcN++] = k; }
        evSource = 0; F[EVDUR] = srcN ? (srcN - 1) * PICK + BACK : 0;
      } else if (kind === SHUFFLE) { F[EVDUR] = SH_TIME; F[SHUFT] = 0; deck.visible = false; }
    };
    // The card of a deck-drawing event leaving the deck's top.
    const launch = () => {
      const kind = qKind[head], a = qA[head], b = qB[head], n = take();
      launched = 1;
      deckN--; deck.visible = deckN > 0 && F[SHUFT] < 0;
      // (the pool never runs dry, at most 19 cards on the pile and the rest in flight; were it to, a hole or board card
      // would land at once)
      if (n < 0) { if (kind === HOLE) { seatFly[a]--; seatOn[a] |= 1 << b; showSeat(a); } else if (kind === BOARD) { boardCard[a] = b; boardOn[a] = 1; showBoard(a); } return; }
      flyHand[n] = qH[head]; fd[n] = 0;
      if (kind === HOLE) { cardOf[n] = -1; arc[n] = 0.1; fly(n, L_HOLE, a, b, S_DECK, deckN + 1, 0); }
      else if (kind === BURN) { cardOf[n] = -1; pileLvl[n] = burnLvl; to.set(dest, n * 5); arc[n] = 0.08; fly(n, L_PILE, -1, 0, S_DECK, deckN + 1, 0); }
      else { cardOf[n] = b; arc[n] = 0.12; fly(n, L_BOARD, a, 0, S_DECK, deckN + 1, b >= 0 ? 2 : 0); }
    };
    // The collect's next card leaving the felt for the deck's top, the cards already on their way under it.
    const gather = () => {
      const kind = srcKind[evSource], arg = srcArg[evSource++];
      let n, source = S_PILE, up = 0;
      if (kind === L_PILE) { n = pile[arg]; unPile(n); }
      else {
        n = take(); if (n < 0) return n;
        if (kind === L_BOARD) { source = S_SLOT; up = boardCard[arg] >= 0 ? 1 : 0; cardOf[n] = boardCard[arg]; boardOn[arg] = 0; showBoard(arg); }
        else { const j = arg >> 1, c = arg & 1; source = S_SEAT; up = seatFace[j]; cardOf[n] = seatFace[j] ? seatCard[arg] : -1; seatOn[j] &= ~(1 << c); if (!seatOn[j]) seatFace[j] = 0; showSeat(j); }
      }
      topTo[n] = deckN + toDeck + 1;
      fd[n] = BACK; arc[n] = 0.1; fly(n, L_DECK, -1, 0, source, arg, up);
      return n;
    };
    const finish = () => {
      const kind = qKind[head];
      if (kind === COLLECT) { pileN = 0; feltHand = -1; for (let j = 0; j < SEATS; j++) seatCard[j * 2] = seatCard[j * 2 + 1] = -1; boardCard.fill(-1); }
      if (kind === SHUFFLE) { F[SHUFT] = -1; halfA.visible = halfB.visible = false; showDeck(); }
      playing = false; head = (head + 1) % Q; count--; if (fresh > count) fresh = count;
    };

    // -- the shuffle's pose at F[SHUFT], read from its baked samples --
    const SHUFFLE_T = shuffleTable(), stacks = [deck, halfA, halfB];
    const applyShuffle = () => {
      const f = F[SHUFT] * SH_RATE;
      let i = f | 0; if (i > SH_N - 2) i = SH_N - 2;
      const w = f - i, a = i * SH_S, b = a + SH_S, T = SHUFFLE_T;
      for (let k = 0; k < 3; k++) {
        const node = stacks[k], q = a + k * 6, r = b + k * 6, n = T[q + 5];
        node.visible = n > 0; node.position.x = T[q] + (T[r] - T[q]) * w; node.position.y = T[q + 1] + (T[r + 1] - T[q + 1]) * w; node.position.z = T[q + 2] + (T[r + 2] - T[q + 2]) * w;
        node.rotation.y = T[q + 3] + (T[r + 3] - T[q + 3]) * w; node.rotation.z = T[q + 4] + (T[r + 4] - T[q + 4]) * w; tall(node, (n > 0 ? n : 1) * PER);
      }
      for (let k = 0; k < 6; k++) want[k] = T[a + 18 + k] + (T[b + 18 + k] - T[a + 18 + k]) * w;
    };

    // -- the free hand's reach, held inside the shoulder's reach --
    const reachR = (o) => {
      const dx = want[o] + SHOULDER_X, dy = want[o + 1] - SHOULDER_Y, dz = want[o + 2] - SHOULDER_Z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > REACH) { const k = REACH / d; want[o] = -SHOULDER_X + dx * k; want[o + 1] = SHOULDER_Y + dy * k; want[o + 2] = SHOULDER_Z + dz * k; }
    };

    /** Plays the queue and the flights on by dt, and poses the dealer's hands (left alone past the view, `far`). */
    const update = (dt, far) => {
      // Only what earlier snapshots queued counts as behind: the latest one's own deals, result and shuffle play at their pace.
      if (count > fresh) pending(count - fresh); else F[PEND] = 0;
      F[RATE] = F[PEND] > CATCH ? Math.min(MAX_RATE, 1 + (F[PEND] - CATCH) * 0.5) : 1;
      const step = dt * F[RATE];
      // Flights.
      for (let n = 0; n < POOL; n++) {
        if (state[n] !== FLYING || born[n]) continue;
        ft[n] += step;
        if (ft[n] < fd[n]) { glide(n); continue; }
        // (a card landing on the pile stays drawn as itself, where it lands)
        if (land[n] === L_PILE) glide(n);
        arrive(n);
      }
      // The wait before a deal: the shuffle goes on while a hand is awaited and nothing else wants the hands; left, its
      // riffle is hurried to its end and the deck taken home, and only then does the queue play on.
      const wanted = awaited && !count && !far && chip[CDUR] <= 0;
      if (F[IDLE] < 0 && wanted && !playing && deckN === 52 && toDeck === 0 && F[SHUFT] < 0) { F[IDLE] = 0; idleOut = false; }
      if (F[IDLE] >= 0) {
        let t = F[IDLE];
        if (!idleOut && !wanted) { idleOut = true; F[IDLE_END] = t < SH_GATHER ? SH_GATHER : SH_GATHER + Math.ceil((t - SH_GATHER) / SH_ROUND - 1e-6) * SH_ROUND; }
        if (!idleOut) t += dt;
        else if (t < F[IDLE_END]) { t += dt * IDLE_OUT; if (t > F[IDLE_END]) t = F[IDLE_END]; }
        else t += dt;
        if (idleOut && t >= F[IDLE_END] + SH_HOME) { F[IDLE] = -1; F[SHUFT] = -1; halfA.visible = halfB.visible = false; showDeck(); }
        else { F[IDLE] = t; F[SHUFT] = idleOut && t >= F[IDLE_END] ? SH_TIME - SH_HOME + (t - F[IDLE_END]) : t < SH_GATHER ? t : SH_GATHER + (t - SH_GATHER) % SH_ROUND; }
      }
      // Events.
      let left = step;
      while (left > 0) {
        if (!playing) { if (!count || F[IDLE] >= 0 || !canStart()) break; start(); }
        const kind = qKind[head], use = Math.min(left, F[EVDUR] - F[EVT]);
        F[EVT] += use; left -= use;
        if (deckDraw(kind) && !launched && F[EVT] >= TAKE) launch();
        if (kind === COLLECT) while (evSource < srcN && F[EVT] >= evSource * PICK) gather();
        if (kind === SHUFFLE) F[SHUFT] = F[EVT];
        if (F[EVT] >= F[EVDUR] - 1e-9) finish();
        else break;
      }
      // The cards launched: where each comes from and goes to, and drawn at its start.
      const gap = GAP * F[RISE], rest = FELT_Y + LIFT * F[RISE];
      if (bornN) for (let n = 0; n < POOL; n++) {
        if (!born[n]) continue;
        const o = n * 5, a = srcA[n], kind = land[n], lb = landB[n], la = landA[n];
        born[n] = 0; bornN--;
        if (src[n] === S_DECK) { from[o] = DECK.x; from[o + 1] = DECK.y + a * PER + HALF; from[o + 2] = DECK.z; from[o + 3] = DECK_YAW; }
        else if (src[n] === S_SEAT) { from[o] = HOLE_XZ[a * 2]; from[o + 1] = rest + (1 - (a & 1)) * gap; from[o + 2] = HOLE_XZ[a * 2 + 1]; from[o + 3] = SEAT_YAW[a >> 1]; }
        else if (src[n] === S_SLOT) { from[o] = SLOT_XZ[a * 2]; from[o + 1] = rest; from[o + 2] = SLOT_XZ[a * 2 + 1]; from[o + 3] = Math.PI; }
        else { from[o] = to[o]; from[o + 1] = rest + pileLvl[n] * gap; from[o + 2] = to[o + 2]; from[o + 3] = to[o + 3]; }
        if (kind === L_HOLE || kind === L_FACE) { to[o] = HOLE_XZ[la * 4 + lb * 2]; to[o + 1] = rest + (1 - lb) * gap; to[o + 2] = HOLE_XZ[la * 4 + lb * 2 + 1]; to[o + 3] = SEAT_YAW[la]; }
        else if (kind === L_BOARD) { to[o] = SLOT_XZ[la * 2]; to[o + 1] = rest; to[o + 2] = SLOT_XZ[la * 2 + 1]; to[o + 3] = Math.PI; }
        // Into the deck: its top flush with the deck's top as it lands (the cards already on their way under it).
        else if (kind === L_DECK) { to[o] = DECK.x; to[o + 1] = DECK.y + topTo[n] * PER - HALF; to[o + 2] = DECK.z; to[o + 3] = DECK_YAW; }
        else to[o + 1] = rest + pileLvl[n] * gap;
        from[o + 4] = faceUp[n] & 1 ? 0 : Math.PI; to[o + 4] = faceUp[n] & 2 ? 0 : Math.PI;
        const turn = to[o + 3] - from[o + 3];
        to[o + 3] = from[o + 3] + Math.atan2(Math.sin(turn), Math.cos(turn));
        if (fd[n] === 0) { const dx = to[o] - from[o], dz = to[o + 2] - from[o + 2]; fd[n] = FLY + FLY_M * Math.sqrt(dx * dx + dz * dz); }
        glide(n);
      }
      if (F[SHUFT] < 0) tall(deck, (deckN > 1 ? deckN : 1) * PER);
      // The hands.
      const L = 0, R = 3;
      want[L] = GRIP.x; want[L + 1] = GRIP.y; want[L + 2] = GRIP.z;
      want[R] = REST_R.x; want[R + 1] = REST_R.y; want[R + 2] = REST_R.z;
      action = ACTION.rest;
      if (playing) {
        const kind = qKind[head], u = F[EVDUR] > 0 ? F[EVT] / F[EVDUR] : 1;
        if (deckDraw(kind)) {
          const top = DECK.y + deckN * PER;
          if (!launched) { action = ACTION.take; want[R] = TAKE_X; want[R + 1] = top + TAKE_UP; want[R + 2] = TAKE_Z; }
          else { action = ACTION.follow; const a = qA[head], tx = kind === HOLE ? HOLE_XZ[a * 4 + qB[head] * 2] : kind === BOARD ? SLOT_XZ[a * 2] : dest[0], tz = kind === HOLE ? HOLE_XZ[a * 4 + qB[head] * 2 + 1] : kind === BOARD ? SLOT_XZ[a * 2 + 1] : dest[2], f = (F[EVT] - TAKE) / (F[EVDUR] - TAKE + 0.1), k = f < 1 ? 0.3 * Math.sin(Math.PI * f) : 0; want[R] = TAKE_X + (tx - TAKE_X) * k; want[R + 1] = top + TAKE_UP + 0.03; want[R + 2] = TAKE_Z + (tz - TAKE_Z) * k; }
        } else if (kind === COLLECT) {
          // The free hand gathering: out over the board and back in to the deck.
          const k = Math.sin(Math.PI * (u < 1 ? u : 1)); want[R] = REST_R.x + (Z.board.x - 0.2 - REST_R.x) * k; want[R + 1] = REST_R.y + (FELT_Y + 0.1 - REST_R.y) * k; want[R + 2] = REST_R.z + (Z.board.z - 0.4 - REST_R.z) * k;
        } else if (kind === GESTURE) {
          // A sweep reaches out to (x, z) and draws in to the pot; a push starts at the pot and goes out to (x, z).
          const i = head, pushOut = qA[i] === 1, ox = pushOut ? Z.pot.x : gx[i], oz = pushOut ? Z.pot.z : gz[i], tx = pushOut ? gx[i] : Z.pot.x, tz = pushOut ? gz[i] : Z.pot.z;
          const y = FELT_Y + 0.1;
          // (smoothstep written out: a frame here calls nothing that hands a fraction over)
          if (u < 0.2) { const f = u / 0.2, k = f * f * (3 - 2 * f); want[R] = REST_R.x + (ox - REST_R.x) * k; want[R + 1] = REST_R.y + (y - REST_R.y) * k; want[R + 2] = REST_R.z + (oz - REST_R.z) * k; }
          else if (u < 0.85) { const f = (u - 0.2) / 0.65, k = f * f * (3 - 2 * f); want[R] = ox + (tx - ox) * k; want[R + 1] = y; want[R + 2] = oz + (tz - oz) * k; }
          else { const f = u < 1 ? (u - 0.85) / 0.15 : 1, k = f * f * (3 - 2 * f); want[R] = tx + (REST_R.x - tx) * k; want[R + 1] = y + (REST_R.y - y) * k; want[R + 2] = tz + (REST_R.z - tz) * k; }
        } else if (kind === SHUFFLE) applyShuffle();
      } else if (F[IDLE] >= 0) applyShuffle();
      // The head: to the seat on turn while the hands are still, else back to the cards.
      if (head0) {
        const busy = F[SHUFT] >= 0 || playing && (deckDraw(qKind[head]) || qKind[head] === COLLECT), turn = busy ? 0 : F[LOOK];
        head0.rotation.y = far ? turn : head0.rotation.y + (turn - head0.rotation.y) * (1 - Math.exp(-LOOK_EASE * dt));
        if (pupils) {
          const eye = busy ? 0 : F[EYE];
          F[EYE_AT] = far ? eye : F[EYE_AT] + (eye - F[EYE_AT]) * (1 - Math.exp(-LOOK_EASE * dt));
          pupils.position.x = F[EYE_AT] * EYE_SLIDE;
        }
      }
      // The chips' gesture over all of it, on its own time (never the queue's): out from where the hand is, along its
      // path as the chips move, and back to what the cards have it doing.
      if (chip[CDUR] > 0) {
        if (chipNew) {
          chipNew = false;
          const m = table.root.world, dx = chip[4] - m[12], dz = chip[5] - m[14], x = m[0] * dx + m[2] * dz, z = m[8] * dx + m[10] * dz, b = chipSeat * 2;
          chip[4] = x; chip[5] = z;
          chip[2] = chipPush ? Z.pot.x : b >= 0 ? BET_XZ[b] : x - 0.4; chip[3] = chipPush ? Z.pot.z : b >= 0 ? BET_XZ[b + 1] : z;
        }
        chip[CT] += dt;
        const u = chip[CT] / chip[CDUR];
        if (u >= 1) chip[CDUR] = 0;
        else {
          action = ACTION.chips;
          const a = u < 0.2 ? u / 0.2 : 1, b = u < 0.15 ? 0 : u < 0.85 ? (u - 0.15) / 0.7 : 1, c = u < 0.85 ? 0 : (u - 0.85) / 0.15;
          const w = a * a * (3 - 2 * a) * (1 - c * c * (3 - 2 * c)), k = b * b * (3 - 2 * b);
          want[R] += (chip[2] + (chip[4] - chip[2]) * k - want[R]) * w; want[R + 1] += (FELT_Y + 0.1 - want[R + 1]) * w; want[R + 2] += (chip[3] + (chip[5] - chip[3]) * k - want[R + 2]) * w;
        }
      }
      reachR(R);
      if (far) {
        // Past the view the hands rest where they belong, posed once.
        if (posedRest) return;
        for (let k = 0; k < 6; k++) hand[k] = want[k];
        posedRest = true;
      } else {
        posedRest = false;
        const e = 1 - Math.exp(-EASE * dt);
        for (let k = 0; k < 6; k++) hand[k] += (want[k] - hand[k]) * e;
      }
      aim(agent, "armL", hand, 0);
      aim(agent, "armR", hand, 3);
    };
    /** Raises every card's height and the burn pile's levels by `k` (poker-models.js `riseCards`, every frame). */
    const rise = k => {
      F[RISE] = k;
      for (let n = 0; n < POOL; n++) nodes[n].scale.y = K * k;
      deck.top.scale.y = halfA.top.scale.y = halfB.top.scale.y = K * k;
      for (let i = 0; i < pileN; i++) { const n = pile[i]; nodes[n].position.y = pileY(pileLvl[n]); }
    };
    // The hands start where they rest, the deck whole in the left.
    hand[0] = GRIP.x; hand[1] = GRIP.y; hand[2] = GRIP.z; hand[3] = REST_R.x; hand[4] = REST_R.y; hand[5] = REST_R.z;
    clearAll(); aim(agent, "armL", hand, 0); aim(agent, "armR", hand, 3);
    // Every card at the table, for the unit tier: the deck, the felt's and the pool's, which must make 52.
    const tally = () => {
      let felt = 0, flying = 0, resting = 0;
      for (let j = 0; j < SEATS; j++) felt += (seatOn[j] & 1) + ((seatOn[j] >> 1) & 1);
      for (let k = 0; k < 5; k++) felt += boardOn[k];
      for (let n = 0; n < POOL; n++) { if (state[n] === FLYING) flying++; else if (state[n] === RESTING) resting++; }
      return { deck: deckN, felt, flying, pile: resting, total: deckN + felt + flying + resting };
    };
    // The queue as events, oldest first (for the unit tier).
    const events = () => { const out = []; for (let k = 0; k < count; k++) { const i = (head + k) % Q; out.push({ kind: qKind[i], a: qA[i], b: qB[i], c: qC[i], t: qT[i], hand: qH[i] }); } return out; };
    /** The scene that plays this room takes its deal; a room only built (₿IFRÖST's picture) leaves nothing behind. */
    const register = () => { live[index] = api; };
    /** The table's deal is gone with its room: no chip gesture reaches it any more. */
    const dispose = () => { if (live[index] === api) live[index] = null; };
    /** Whether a hand is awaited at the table (the scene's, each frame): while it is, the dealer shuffles on through the wait. */
    const expect = on => { awaited = !!on; };
    /** Turns the dealer's head (and, for a seat right beside it, its eyes) to seat `seat`'s sitter, the seat on turn (-1 for none). */
    const look = seat => { const on = seat >= 0 && seat < SEATS; F[LOOK] = on ? SEAT_LOOK[seat] : 0; F[EYE] = on ? SEAT_EYE[seat] : 0; };
    const api = {
      root, deck, sync, update, gesture, chipGesture, register, dispose, rise, events, tally, nodes, expect, look,
      /** Whether the dealer is shuffling through the wait before a deal. */
      get idling() { return F[IDLE] >= 0; },
      /** Whether the felt is clear, the deck whole and shuffled and nothing queued: the next hand may be dealt. */
      get ready() { return !count && !playing && deckN === 52; },
      /** Whether a card is being dealt or is queued to be (bots wait for it before acting). */
      get dealing() { for (let k = 0; k < count; k++) if (deckDraw(qKind[(head + k) % Q])) return true; for (let n = 0; n < POOL; n++) if (state[n] === FLYING && land[n] !== L_DECK && land[n] !== L_PILE) return true; return false; },
      /** Whether the hand's result is still to come: its hold is queued behind events not yet played (poker-chips.js waits
       *  for it before pushing a pot, so no award flies before the board and the hands are shown). */
      get beforeResult() { for (let k = playing ? 1 : 0; k < count; k++) if (qKind[(head + k) % Q] === HOLD) return true; return false; },
      /** Seconds until the queue has played at its present rate. */
      restTime: () => { pending(count); return F[PEND] / F[RATE]; },
      get rate() { return F[RATE]; }, get action() { return action; }, get pileCount() { return pileN; },
      /** The seat whose folded cards are on their way to the burn pile (a burn's landA is -1), -1 for none, -2 for more than one. */
      get foldSeat() { let seat = -1; for (let n = 0; n < POOL; n++) if (state[n] === FLYING && land[n] === L_PILE && landA[n] >= 0) seat = seat === -1 || seat === landA[n] ? landA[n] : -2; return seat; },
      /** How many folded cards are on their way to the burn pile. */
      get foldCards() { let k = 0; for (let n = 0; n < POOL; n++) if (state[n] === FLYING && land[n] === L_PILE && landA[n] >= 0) k++; return k; }
    };
    return api;
  };
  /** Queues a reach of table `table`'s dealer's free hand ("sweep" or "push", to or from (x, z) in the table's frame). */
  const gesture = (table, kind, x, z, seconds) => table.deal.gesture(kind, x, z, seconds);
  /**
   * The dealer's free hand with the chips as they move (poker-chips.js, #957), started at once: `kind` "sweep" of seat
   * `seat`'s bet (-1: the bets, across them) in to (x, z), or "push" of the pot out to (x, z), the target in the world, for `seconds`.
   * `table` is the table's index (or the table). False, and nothing happens, when that table has no deal. Allocates nothing.
   */
  const chipGesture = (table, kind, seat, x, z, seconds) => {
    const index = typeof table === "number" ? table : table ? table.index : -1, deal = live[index];
    if (!deal || kind !== "sweep" && kind !== "push") return false;
    return deal.chipGesture(kind, seat, x, z, seconds);
  };
  BL.pokerDeal = Object.freeze({ create, aim, gesture, chipGesture, deckGeometry, KIND, POOL, PER, GAP, DECK, GRIP, REST_R, SHUF, LEAN, SH_TIME, SHOW, FOLD_WIN, TAKE, PICK, BACK, RUNOUT,
    // The longest a table waits after a contested showdown's result before its next deal may start: the reveal, the
    // hold, the collect and the shuffle (nine hands turned over, 42 cards gathered).
    BETWEEN: 9 * BEAT_REVEAL + TURN + SHOW + 42 * PICK + BACK + SH_TIME });
})();
