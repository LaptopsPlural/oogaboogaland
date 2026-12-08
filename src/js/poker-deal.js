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
//   reveal: every hand not folded), then (`RESULT`) a hold, its first DECK_DOWN the deck set down by the left hand on
//   top of the burn pile, the collect (the scramble: the board, the hands at the seats, the burn pile and the deck slid
//   face down onto the felt before the dealer, washed round under both fists, squared into one deck between them and
//   lifted into the left hand) and the shuffle (two riffles of halves held flat between the fists, each closed by a
//   bridge and a square, then one cut), after which the table is `ready` for its next hand. `restTime()` is how long
//   that still takes, which the scene's next-hand countdown waits out.
// - the wait before a deal: while the scene says a hand is awaited (`expect`), with the felt clear and the deck whole,
//   the dealer goes on shuffling, riffle after riffle, instead of standing with the deck (a hand's shuffle running on
//   into it from its last riffle, before its cut); the moment something is queued, a chip gesture starts or the hand is
//   no longer awaited, the riffle under way is hurried to its end (IDLE_OUT times as fast), the deck is cut, once, and
//   it goes home to the left hand before the next event plays.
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
  const ARCH_R = -Z.deck.z * 0.92;
  // The dealer leans over its rail by LEAN of chest pitch (agent.js's upright stance stands at 0.16), which brings its
  // shoulders 0.2 m nearer the felt; its belly still clears the rail's outer edge (the unit tier measures it).
  const LEAN = 0.3;
  // Where the hands go, in the table's frame: the left fist below the deck's near edge, the arm angled down to it so the
  // deck, kept level, comes out of the top of the fist between thumb and finger; the right fist resting on the rail at
  // REST_R, at TAKE_UP over the deck's near right end to take its top card.
  const GRIP = Object.freeze({ x: DECK.x, y: DECK.y - 0.1, z: DECK.z - CARD_L / 2 - 0.05 });
  const REST_R = Object.freeze({ x: -0.34, y: P.RAIL_TOP + 0.09, z: -P.RAIL_B }), REST_L = Object.freeze({ x: 0.34, y: REST_R.y, z: REST_R.z });
  const TAKE_X = DECK.x - 0.1, TAKE_Z = DECK.z - 0.05, TAKE_UP = 0.07;
  // The shuffle, in the air over the felt's edge before the dealer: the halves' bottoms' middles at SHUF +-HALF_X (their
  // short ends toward the middle), the hands at their outer ends.
  // The fists hold each half flat at its outer end, FIST from its edge to the fist's middle, halfway up it.
  // The deck and its halves lie turned SHUF_YAW through the shuffle, long side across the table and short ends to the
  // fists (SHUF_HW the half length so turned), the halves end to end with GAP_X between them; the cut sets the top half
  // aside by CUT_X.
  const SHUF = Object.freeze({ x: -0.06, y: 0.95, z: -1.56 }), FIST = 0.03, SHUF_YAW = Math.PI / 2, SHUF_HW = CARD_L / 2, HALF_X = SHUF_HW + 0.02, CUT_X = 2 * SHUF_HW + 0.04;
  // The hands' reach from the new body's shoulders as it leans (measured in the unit tier): a gesture's target is held
  // inside it. The hands ease to their targets at EASE a second.
  const SHOULDER_X = 0.488, SHOULDER_Y = 1.7, SHOULDER_Z = P.DEALER_Z + 0.21, REACH = 1.06, EASE = 24;
  // Event kinds.
  const HOLE = 1, BURN = 2, BOARD = 3, FOLD = 4, REVEAL = 5, HOLD = 6, COLLECT = 7, SHUFFLE = 8, GESTURE = 9, PAUSE = 10, SPREAD = 11, GATHER = 12;
  const KIND = Object.freeze({ HOLE, BURN, BOARD, FOLD, REVEAL, HOLD, COLLECT, SHUFFLE, GESTURE, PAUSE, SPREAD, GATHER });
  // The deck spread face up in order in an arch before the dealer while a table waits for its game (`spread`): turned
  // over and slid out to the arch's left end (SPREAD_MOVE), then run out along it card by card (the rest of SPREAD_T);
  // gathered back the same way in GATHER_T. The arch is ARCH_R round a point ARCH_BACK behind the deck (its top at the
  // felt's middle), from -ARCH_A to ARCH_A of its middle, each card lying along its radius a little over the one before.
  const SPREAD_T = 1.8, SPREAD_MOVE = 0.4, GATHER_T = BL.pokerRules.DEAL.GATHER_ARCH, GATHER_MOVE = 0.35, ARCH_BACK = 0, ARCH_A = 0.95;
  // The wait before each further street of a runout (s), the rules' own (`DEAL.RUNOUT`), which a hosted table's server
  // times its next hand by too (worker/src/games/poker-play.js).
  const RUNOUT = BL.pokerRules.DEAL.RUNOUT;
  // Timings (s, at rate 1): the dealer's pace the server times its clocks by too (poker-rules.js `DEAL`), and the page's
  // own a fold's slide and a hand turned over. The shuffle's stages are each the end of its time: gather into both hands,
  // then twice split, riffle, bridge and square, then a cut (lift the top half aside, set the rest on it, back to the
  // middle), then the deck back to the left hand.
  const { TAKE, BEAT_HOLE, BEAT_BURN, BEAT_BOARD, FLY, FLY_M, BEAT_FOLD, BEAT_REVEAL, SHOW, FOLD_WIN, PICK, BACK, DECK_DOWN, BEAT_DRAW, DRAW_HOLD } = BL.pokerRules.DEAL;
  const { MUCK_SPREAD, MUCK_WASH, MUCK_SQUARE, MUCK_LIFT } = BL.pokerRules.DEAL, MUCK = MUCK_SPREAD + MUCK_WASH + MUCK_SQUARE + MUCK_LIFT;
  // The scramble's patch of felt before the dealer, MUCK_HX by MUCK_HZ either way of MUCK_AT, its cards lying from
  // over the felt, each a level over every card under it that it overlaps or could while it is washed (MUCK_MARGIN round
  // it), at MUCK_THIN of a card's thickness, so no two faces ever meet and the heap stays low; the deck squared up on
  // the felt under where the left hand
  // holds it, then lifted. The fists wash it WASH_TURNS times round, each WASH_R about its own half. After the hold's
  // deck goes down, the left fist rests on the rail at REST_L. The hands may stretch to MUCK_REACH for it.
  const MUCK_AT = Object.freeze({ x: 0.03, z: -1.4 }), MUCK_HX = 0.48, MUCK_HZ = 0.13, MUCK_THIN = 0.4, MUCK_MARGIN = 0.035, WASH_TURNS = 2.5, WASH_R = 0.025, WASH_TURN = 0.12, MUCK_REACH = 1.4;
  const SLIDE = 0.45, TURN = 0.35;
  const { GATHER: SH_GATHER, SPLIT: SH_SPLIT, RIFFLE: SH_RIFFLE, BRIDGE: SH_BRIDGE, SQUARE: SH_SQUARE, CUT: SH_CUT, HOME: SH_HOME } = BL.pokerRules.DEAL;
  const SH_ROUND = SH_SPLIT + SH_RIFFLE + SH_BRIDGE + SH_SQUARE, SH_TIME = SH_GATHER + 2 * SH_ROUND + SH_CUT + SH_HOME;
  // A queue more than LAG seconds behind snaps; behind by more than CATCH it plays up to MAX_RATE times as fast.
  const LAG = 9, CATCH = 1.2, MAX_RATE = 4;
  // The wait's shuffle is left IDLE_OUT times as fast as it plays. The dealer's head turns at most LOOK_MAX either way
  // toward a seat, eased at LOOK_EASE a second; LOOK_FROM is how far ahead of its feet its head leans over the rail.
  const IDLE_OUT = 3, LOOK_MAX = 1.25, LOOK_EASE = 6, LOOK_FROM = 0.25;
  // The farthest a hole card flies (m), for the deal's time left before its last card is down.
  const FLY_REACH = 3;
  // An event's whole time, added up here once (a sum made as an event starts would be a new heap number each time).
  const DUR_HOLE = TAKE + BEAT_HOLE, DUR_BURN = TAKE + BEAT_BURN, DUR_BOARD = TAKE + BEAT_BOARD, DUR_DRAW = TAKE + BEAT_DRAW;
  // Where the cards lie on the felt, flat: each seat's two hole cards and its bet and each board slot, x and z, and each seat's yaw.
  const HOLE_XZ = new Float64Array(SEATS * 4), SEAT_YAW = new Float64Array(SEATS), SLOT_XZ = new Float64Array(10), BET_XZ = new Float64Array(SEATS * 2);
  for (let j = 0; j < SEATS; j++) { BET_XZ[j * 2] = Z.seats[j].bet.x; BET_XZ[j * 2 + 1] = Z.seats[j].bet.z; SEAT_YAW[j] = Z.seats[j].cards.yaw; for (let k = 0; k < 2; k++) { HOLE_XZ[j * 4 + k * 2] = Z.seats[j].hole[k].x; HOLE_XZ[j * 4 + k * 2 + 1] = Z.seats[j].hole[k].z; } }
  for (let k = 0; k < 5; k++) { SLOT_XZ[k * 2] = Z.slots[k].x; SLOT_XZ[k * 2 + 1] = Z.slots[k].z; }
  // The turn of the dealer's head toward each seat's sitter (+ to its left, the table's +x), and of its eyes (-1 to 1, the
  // same way). The head turns at most HEAD_MAX, so it never cranks round to the seats beside it or a couple along; the
  // eyes slide the rest of the way, all of it by EYE_FULL past that.
  const HEAD_MAX = 0.45, EYE_FULL = 0.6;
  const SEAT_LOOK = new Float64Array(SEATS), SEAT_EYE = new Float64Array(SEATS);
  for (let j = 0; j < SEATS; j++) {
    const a = Math.atan2(P.SEATS[j].hipX, P.SEATS[j].hipZ - P.DEALER_Z - LOOK_FROM), m = Math.abs(a);
    SEAT_LOOK[j] = Math.sign(a) * Math.min(m, HEAD_MAX, LOOK_MAX);
    SEAT_EYE[j] = Math.sign(a) * Math.min(1, Math.max(0, (m - HEAD_MAX) / EYE_FULL));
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
  const buildShuffleTable = surfaceY => {
    const supported = surfaceY !== undefined, baseY = supported ? surfaceY : SHUF.y;
    const T = new Float32Array(SH_N * SH_S), POSE = new Float64Array(5), want = new Float64Array(6);
    const mock = () => ({ visible: false, n: 0, position: { x: 0, y: 0, z: 0 }, rotation: { y: 0, z: 0 } });
    const deck = mock(), halfA = mock(), halfB = mock();
    const place = (node, n) => { node.visible = n > 0; node.n = n > 0 ? n : 0; node.position.x = POSE[0]; node.position.y = POSE[1]; node.position.z = POSE[2]; node.rotation.y = POSE[3]; node.rotation.z = POSE[4]; };
    const pose = t => {
      const L = 0, R = 3; let a = 26, bN = 26, mid = 0, ax = SHUF.x + HALF_X, bx = SHUF.x - HALF_X, y = baseY, ra = 0, rb = 0, lift = 0;
      if (t < SH_GATHER) {
        // The deck from the hand to the middle, turning its long side toward the table's middle.
        const u = smooth(t / SH_GATHER);
        POSE[0] = DECK.x + (SHUF.x - DECK.x) * u; POSE[1] = DECK.y + (baseY - DECK.y) * u + 0.04 * bump(u); POSE[2] = DECK.z + (SHUF.z - DECK.z) * u; POSE[3] = DECK_YAW + (SHUF_YAW - DECK_YAW) * u; POSE[4] = 0; place(deck, 52);
        halfA.visible = halfB.visible = false;
        want[L] = deck.position.x + SHUF_HW + 0.05; want[L + 1] = deck.position.y + 0.02; want[L + 2] = deck.position.z - 0.02;
        want[R] = deck.position.x - SHUF_HW - 0.05; want[R + 1] = deck.position.y + 0.02; want[R + 2] = deck.position.z - 0.02;
        return;
      }
      let s = t - SH_GATHER;
      if (s < 2 * SH_ROUND) {
        s %= SH_ROUND;
        if (s < SH_SPLIT) { const u = smooth(s / SH_SPLIT); ax = SHUF.x + HALF_X * u; bx = SHUF.x - HALF_X * u; mid = 0; lift = supported ? 0 : 0.03 * bump(u); a = bN = 26; }
        else if (s < SH_SPLIT + SH_RIFFLE) {
          // The halves tip in and their cards fall together, interleaved, into one stack between them.
          const u = (s - SH_SPLIT) / SH_RIFFLE, k = smooth(u);
          mid = Math.round(52 * k); a = Math.ceil((52 - mid) / 2); bN = 52 - mid - a;
          ax = SHUF.x + HALF_X * (1 - 0.35 * k); bx = SHUF.x - HALF_X * (1 - 0.35 * k); if (supported) {
            // Raise the inner ends to release the cards. Both outer ends stay planted on the cloth.
            ra = .19 * bump(u); rb = -ra; lift = SHUF_HW * Math.sin(ra);
          } else lift = 0.05 * bump(u);
        } else if (s < SH_SPLIT + SH_RIFFLE + SH_BRIDGE) {
          // The bridge: the stack arched up between the hands and let fall.
          const u = (s - SH_SPLIT - SH_RIFFLE) / SH_BRIDGE; mid = 52; a = bN = 0; ra = 0.12 * bump(u); y = baseY + (supported ? SHUF_HW * Math.sin(ra) : 0.07 * bump(u));
        } else { const u = (s - SH_SPLIT - SH_RIFFLE - SH_BRIDGE) / SH_SQUARE; mid = 52; a = bN = 0; ra = supported ? 0 : 0.03 * Math.sin(u * TAU * 2) * (1 - u); }
      } else if (s < 2 * SH_ROUND + SH_CUT) {
        // The cut: the top half lifted aside to the right, the rest set on it, and back to the middle.
        const u = (s - 2 * SH_ROUND) / SH_CUT;
        if (u < 0.4) { const k = smooth(u / 0.4); POSE[0] = SHUF.x - CUT_X * k; POSE[1] = baseY + 26 * PER * (1 - k) + 0.06 * bump(k); POSE[2] = SHUF.z; POSE[3] = SHUF_YAW; POSE[4] = 0; place(halfB, 26); POSE[0] = SHUF.x; POSE[1] = baseY; POSE[2] = SHUF.z; POSE[3] = SHUF_YAW; POSE[4] = 0; place(deck, 26); halfA.visible = false; }
        else if (u < 0.75) { const k = smooth((u - 0.4) / 0.35); POSE[0] = SHUF.x - CUT_X; POSE[1] = baseY; POSE[2] = SHUF.z; POSE[3] = SHUF_YAW; POSE[4] = 0; place(halfB, 26); POSE[0] = SHUF.x - CUT_X * k; POSE[1] = baseY + 26 * PER * k + 0.06 * bump(k); POSE[2] = SHUF.z; POSE[3] = SHUF_YAW; POSE[4] = 0; place(deck, 26); halfA.visible = false; }
        else { const k = smooth((u - 0.75) / 0.25); halfB.visible = halfA.visible = false; POSE[0] = SHUF.x - CUT_X * (1 - k); POSE[1] = baseY; POSE[2] = SHUF.z; POSE[3] = SHUF_YAW; POSE[4] = 0; place(deck, 52); }
        want[L] = deck.position.x + SHUF_HW + 0.05; want[L + 1] = deck.position.y + 0.02; want[L + 2] = SHUF.z - 0.02;
        want[R] = halfB.visible ? halfB.position.x - SHUF_HW - 0.05 : deck.position.x - SHUF_HW - 0.05; want[R + 1] = baseY + 0.04; want[R + 2] = SHUF.z - 0.02;
        return;
      } else {
        // Home: back into the left hand's grip, its long side across the table again.
        const u = smooth((s - 2 * SH_ROUND - SH_CUT) / SH_HOME);
        POSE[0] = SHUF.x + (DECK.x - SHUF.x) * u; POSE[1] = baseY + (DECK.y - baseY) * u; POSE[2] = SHUF.z + (DECK.z - SHUF.z) * u; POSE[3] = SHUF_YAW + (DECK_YAW - SHUF_YAW) * u; POSE[4] = 0; place(deck, 52);
        halfA.visible = halfB.visible = false;
        want[L] = SHUF.x + HALF_X + SHUF_HW + 0.05 + (GRIP.x - SHUF.x - HALF_X - SHUF_HW - 0.05) * u; want[L + 1] = baseY + 0.02 + (GRIP.y - baseY - 0.02) * u; want[L + 2] = SHUF.z + (GRIP.z - SHUF.z) * u;
        want[R] = deck.position.x - SHUF_HW - 0.05 + (REST_R.x - deck.position.x + SHUF_HW + 0.05) * u; want[R + 1] = baseY + 0.04 + (REST_R.y - baseY - 0.04) * u; want[R + 2] = SHUF.z + (REST_R.z - SHUF.z) * u;
        return;
      }
      POSE[0] = ax; POSE[1] = y + lift; POSE[2] = SHUF.z; POSE[3] = SHUF_YAW; POSE[4] = ra; place(halfA, a); POSE[0] = bx; POSE[1] = y + lift; POSE[2] = SHUF.z; POSE[3] = SHUF_YAW; POSE[4] = rb; place(halfB, bN); POSE[0] = SHUF.x; POSE[1] = y; POSE[2] = SHUF.z; POSE[3] = SHUF_YAW; POSE[4] = mid === 52 ? ra : 0; place(deck, mid);
      // Each fist against its half's outer end, halfway up it (the whole stack's once the halves are one).
      const hA = (a || mid) * PER / 2, hB = (bN || mid) * PER / 2;
      want[L] = (a ? ax : SHUF.x) + SHUF_HW + FIST; want[L + 1] = y + lift + hA; want[L + 2] = SHUF.z;
      want[R] = (bN ? bx : SHUF.x) - SHUF_HW - FIST; want[R + 1] = y + lift + hB; want[R + 2] = SHUF.z;
    };
    for (let i = 0; i < SH_N; i++) {
      deck.visible = halfA.visible = halfB.visible = false;
      pose(Math.min(SH_TIME, i / SH_RATE));
      const o = i * SH_S;
      [deck, halfA, halfB].forEach((n, k) => { const q = o + k * 6; T[q] = n.position.x; T[q + 1] = n.position.y; T[q + 2] = n.position.z; T[q + 3] = n.rotation.y; T[q + 4] = n.rotation.z; T[q + 5] = n.visible ? n.n : 0; });
      if (supported) {
        // Keep the knuckles just above the cloth when the fingertips meet the packet edges.
        want[1] = Math.max(want[1], baseY + .07);
        want[4] = Math.max(want[4], baseY + .07);
      }
      for (let k = 0; k < 6; k++) T[o + 18 + k] = want[k];
    }
    return T;
  };
  const shuffleTable = M.cached(() => buildShuffleTable());

  const dealerEyes = agent => {
    const eyes = agent.visualHead && agent.visualHead.geometry ? eyesOf(agent.visualHead.geometry) : null;
    const pupils = eyes ? S.createNode({ geometry: eyes.pupils }) : null;
    if (eyes) S.addChild(agent.visualHead, S.createNode({ geometry: eyes.plate }), pupils);
    return pupils;
  };
  const stack = (root, back) => {
    const n = S.createNode(), body = S.createNode({ geometry: deckGeometry() });
    const top = S.createNode({ geometry: back, scale: { x: K, y: K, z: K } });
    n.body = body; n.top = top; n.visible = false;
    S.addChild(n, body, top); S.addChild(root, n); return n;
  };
  const stackHeight = (node, h, rise = 1) => { node.body.scale.y = h; node.top.position.y = h + HALF * rise; };
  // Both casino games sample the same deck, packet and fist poses through the riffles, bridge and cut.
  const bindShuffle = (T, stacks, want, clock, timeIndex, riseIndex) => () => {
    const time = clock[timeIndex], rise = clock[riseIndex];
    const st = time - SH_GATHER, round = st >= 0 && st < 2 * SH_ROUND ? Math.floor(st / SH_ROUND) : -1;
    const key = round >= 0 && st - round * SH_ROUND >= SH_SPLIT && st - round * SH_ROUND < SH_SPLIT + SH_RIFFLE ? round : -1;
    const f = time * SH_RATE;
    let i = f | 0; if (i > SH_N - 2) i = SH_N - 2;
    const w = f - i, a = i * SH_S, b = a + SH_S;
    for (let k = 0; k < 3; k++) {
      const node = stacks[k], q = a + k * 6, r = b + k * 6, n = T[q + 5];
      node.visible = n > 0; node.position.x = T[q] + (T[r] - T[q]) * w; node.position.y = T[q + 1] + (T[r + 1] - T[q + 1]) * w; node.position.z = T[q + 2] + (T[r + 2] - T[q + 2]) * w;
      node.rotation.y = T[q + 3] + (T[r + 3] - T[q + 3]) * w; node.rotation.z = T[q + 4] + (T[r + 4] - T[q + 4]) * w;
      const h = (n > 0 ? n : 1) * PER; node.body.scale.y = h; node.top.position.y = h + HALF * rise;
    }
    for (let k = 0; k < 6; k++) want[k] = T[a + 18 + k] + (T[b + 18 + k] - T[a + 18 + k]) * w;
    return key;
  };

  // ---- one table's deal -------------------------------------------------------------------------------------------
  const create = table => {
    const geo = P.geometry(), back = geo.back, root = S.createNode(), agent = table.agent, index = table.index;
    S.addChild(table.root, root);
    agent.chest.rotation.x = LEAN;
    // (its suit's chest cloth fitted to that lean now, while the room builds: clanker-dress.js)
    if (agent.wear?.fitted && BL.clankerDress) BL.clankerDress.prepareLean("poker", LEAN);
    // The pool: each card's geometry while it flies (`face`: its face's, or -1 for a back), and its state.
    const nodes = new Array(POOL), FREE = 0, FLYING = 1, RESTING = 2, MUCKED = 3, SPREADC = 4;
    for (let n = 0; n < POOL; n++) { const c = S.createNode({ geometry: back, scale: { x: K, y: K, z: K } }); c.visible = false; nodes[n] = c; S.addChild(root, c); }
    // A stack: its banded body scaled to its height (`tall`) and a card back on top, as large as a dealt card and as thick
    // for the table's rise, so the deck in hand reads as the cards it deals.
    const tall = (node, h) => { node.body.scale.y = h; node.top.position.y = h + HALF * F[RISE]; };
    const deck = stack(root, back), halfA = stack(root, back), halfB = stack(root, back);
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
    // The scramble's cards (pool indices, in the order they go into the deck), each from where it lay (`from`) to its
    // spot on the felt (`to`), its wash's phase (`washPh`) and which fist washes it (`washBy`, 0 the left, 1 the right).
    const muck = new Uint8Array(POOL), washPh = new Float32Array(POOL), washBy = new Uint8Array(POOL);
    const mLvl = new Uint8Array(POOL), mSrc = new Uint8Array(POOL), mArg = new Int8Array(POOL), mUp = new Uint8Array(POOL), M_PILE = 1, M_BOARD = 2, M_SEAT = 3, M_DECK = 4;
    let muckN = 0, muckDone = false, muckBorn = false;
    let bornN = 0;
    const S_DECK = 1, S_SEAT = 2, S_SLOT = 3, S_PILE = 4;
    const L_HOLE = 1, L_BOARD = 2, L_PILE = 3, L_DECK = 4, L_FACE = 5;
    // What the felt shows: each seat's cards landed (bit k for hole card k) and in flight to it, whether they show
    // their faces and which; each board slot's card (-1 unknown) and whether it has landed; the pile's cards in order
    // (pool indices, `pile`), and the deck's count. All of it belongs to the one hand on the felt, `feltHand` (-1 for none).
    const seatOn = new Uint8Array(SEATS), seatFly = new Uint8Array(SEATS), seatFace = new Uint8Array(SEATS), seatCard = new Int8Array(SEATS * 2).fill(-1);
    // A seat whose card on the felt is its draw for the button (cleared as it is collected).
    const seatDraw = new Uint8Array(SEATS);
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
    // The deck set down: how far (F[DOWN], 0 in hand to 1 on the pile) and where (DOWN_X..DOWN_W, its yaw).
    const F = new Float64Array(19), EVT = 0, EVDUR = 1, RATE = 2, SHUFT = 3, PEND = 4, RISE = 5, LEFT = 6, IDLE = 7, IDLE_END = 8, LOOK = 9, EYE = 10, EYE_AT = 11, POSE = new Float64Array(5);
    const DOWN = 12, DOWN_X = 13, DOWN_Y = 14, DOWN_Z = 15, DOWN_W = 16, SPREAD_HX = 17, SPREAD_HZ = 18;
    F[RATE] = 1; F[SHUFT] = -1; F[RISE] = 1; F[IDLE] = -1;
    // The wait's shuffle: its clock in F[IDLE] (-1 while none), whether a hand is awaited (`expect`), and once it is
    // being left, where its last riffle ends (F[IDLE_END]). The head: the turn asked for in F[LOOK].
    let awaited = false, idleOut = false;
    // The spread: asked for (`spreadWant`, from the scene each frame), and queued or lying on the felt (`spreadOn`).
    let spreadWant = false, spreadOn = false;
    const head0 = agent.parts ? agent.parts.head : null;
    // The eyes that slide (`eyesOf`), on the head the dealer is drawn with; null where it has none to slide.
    const pupils = dealerEyes(agent);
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
      const k = smooth(F[DOWN]), up = 0.05 * bump(F[DOWN]);
      deck.position.x = DECK.x + (F[DOWN_X] - DECK.x) * k; deck.position.y = DECK.y + (F[DOWN_Y] - DECK.y) * k + up; deck.position.z = DECK.z + (F[DOWN_Z] - DECK.z) * k;
      deck.rotation.y = DECK_YAW + (F[DOWN_W] - DECK_YAW) * k; deck.rotation.z = 0;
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
        else if (sum) t += kind === HOLE ? (qC[i] > 0 ? DUR_DRAW : DUR_HOLE) : kind === BURN ? DUR_BURN : kind === BOARD ? DUR_BOARD : kind === FOLD ? BEAT_FOLD : kind === REVEAL ? BEAT_REVEAL
          : kind === HOLD || kind === GESTURE || kind === PAUSE ? qT[i] : kind === COLLECT ? (out > 0 ? MUCK : 0) : kind === SHUFFLE ? SH_TIME
          : kind === SPREAD ? SPREAD_T : kind === GATHER ? GATHER_T : 0;
        if (kind === COLLECT) out = 0;
        else if ((kind === HOLE || kind === BURN || kind === BOARD) && !(on && launched)) out++;
      }
      F[PEND] = t;
    };

    // -- the snapshot --
    // Clears the felt and the queue at once: every card back in the deck, squared and shuffled.
    const clearAll = () => {
      head = count = fresh = 0; playing = false; F[EVT] = F[EVDUR] = 0; F[SHUFT] = -1; F[IDLE] = -1; idleOut = false; chip[CDUR] = 0; muckN = 0; muckDone = false; muckBorn = false;
      clearFelt();
    };
    const clearFelt = () => {
      for (let n = 0; n < POOL; n++) { state[n] = FREE; born[n] = 0; nodes[n].visible = false; cardOf[n] = -1; flyHand[n] = -1; unPile(n); }
      spreadOn = false; bornN = 0; feltHand = -1; seatOn.fill(0); seatFly.fill(0); seatFace.fill(0); seatDraw.fill(0); seatCard.fill(-1); boardOn.fill(0); boardCard.fill(-1);
      pileN = 0; toDeck = toPile = 0; deckN = 52; halfA.visible = halfB.visible = false; F[DOWN] = 0;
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
        if (qKind[head] === HOLD) { F[DOWN] = Math.min(1, F[EVT] / DECK_DOWN); showDeck(); }
        else if (qKind[head] === COLLECT) poseMuck();
        else if (qKind[head] === SHUFFLE) { F[SHUFT] = F[EVT]; applyShuffle(); }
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
      // (a snapshot that adds nothing, a version moved by a note or a clock, leaves what is queued as fresh as it was: only
      // something new behind it makes it late)
      if (count > before) fresh = count - before;
      if (count - fresh > 0) pending(count - fresh); else F[PEND] = 0;
      if (F[PEND] > LAG || count >= Q - 2) { F[LEFT] = -1; snapTo(s); }
    };
    const faceOf = c => Number.isInteger(c) ? c : -1;
    const queue = s => {
      const seq = s.sequence;
      if (s.hand !== qHand) {
        // A new hand: the last one's cards collected (from left of its own button) and shuffled first.
        if (spreadOn) { push(GATHER); push(SHUFFLE); spreadOn = false; qClear = true; }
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
        // The draw for the button: a HOLE dealt face up to the seat's first place (its card + 1 in `c`), then a hold
        // (HOLD with `a` 1) while the cards lie up, collected and shuffled before the deal.
        else if (kind === PLAY.DRAW) { push(HOLE, a, 0, 0, (s.draw ? faceOf(s.draw[a]) : -1) + 1); qClear = false; }
        else if (kind === PLAY.DRAWN) { push(HOLD, 1, 0, DRAW_HOLD); push(COLLECT, a); push(SHUFFLE); qClear = true; }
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
    // How many riffles the dealer has begun and cards it has sent off the deck, ever: the table sounds (poker-hud.js)
    // play the difference since they last looked. `riffleKey` is the round whose riffle the shuffle is in (-1 outside one).
    let riffles = 0, cards = 0, riffleKey = -1;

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
      if (kind === HOLE) { F[EVDUR] = qC[head] > 0 ? DUR_DRAW : DUR_HOLE; seatFly[a]++; }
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
      } else if (kind === HOLD || kind === GESTURE || kind === PAUSE) {
        F[EVDUR] = qT[head];
        // The hold's deck goes down on top of the burn pile, square to it, over its highest card.
        if (kind === HOLD && F[DOWN] === 0) {
          let top = -1; for (let i = 0; i < pileN; i++) if (pileLvl[pile[i]] > top) top = pileLvl[pile[i]];
          F[DOWN_X] = Z.burn.x; F[DOWN_Z] = Z.burn.z; F[DOWN_Y] = pileY(top + 1) - HALF * F[RISE]; F[DOWN_W] = Math.PI / 2;
        }
      } else if (kind === COLLECT) {
        // The board from the river back, the hands left of the button round, the burn pile from its top, then the deck.
        srcN = 0;
        for (let k = 4; k >= 0; k--) if (boardOn[k]) { srcKind[srcN] = L_BOARD; srcArg[srcN++] = k; }
        for (let k = 1; k <= SEATS; k++) { const j = (a + k + SEATS) % SEATS; for (let c = 0; c < 2; c++) if (seatOn[j] & (1 << c)) { srcKind[srcN] = L_HOLE; srcArg[srcN++] = j * 2 + c; } }
        for (let k = pileN - 1; k >= 0; k--) { srcKind[srcN] = L_PILE; srcArg[srcN++] = k; }
        F[EVDUR] = srcN ? MUCK : 0;
        if (srcN) startMuck();
      } else if (kind === SHUFFLE) { F[EVDUR] = SH_TIME; F[SHUFT] = 0; deck.visible = false; }
      else if (kind === SPREAD) {
        // Every card off the deck onto the felt, face up, the deck's order its place in the arch.
        F[EVDUR] = SPREAD_T; deckN = 0; deck.visible = false;
        for (let n = 0; n < POOL; n++) { state[n] = SPREADC; cardOf[n] = n; }
      } else if (kind === GATHER) F[EVDUR] = GATHER_T;
    };
    // The card of a deck-drawing event leaving the deck's top.
    const launch = () => {
      const kind = qKind[head], a = qA[head], b = qB[head], n = take();
      launched = 1; cards++;
      deckN--; deck.visible = deckN > 0 && F[SHUFT] < 0;
      // (the pool never runs dry, at most 19 cards on the pile and the rest in flight; were it to, a hole or board card
      // would land at once)
      const up = kind === HOLE ? qC[head] - 1 : -1;
      if (n < 0) { if (kind === HOLE) { seatFly[a]--; seatOn[a] |= 1 << b; if (up >= 0) { seatCard[a * 2 + b] = up; seatFace[a] = 1; seatDraw[a] = 1; } showSeat(a); } else if (kind === BOARD) { boardCard[a] = b; boardOn[a] = 1; showBoard(a); } return; }
      flyHand[n] = qH[head]; fd[n] = 0;
      if (kind === HOLE && up >= 0) { seatCard[a * 2 + b] = up; seatDraw[a] = 1; cardOf[n] = up; arc[n] = 0.1; fly(n, L_FACE, a, b, S_DECK, deckN + 1, 2); }
      else if (kind === HOLE) { cardOf[n] = -1; arc[n] = 0.1; fly(n, L_HOLE, a, b, S_DECK, deckN + 1, 0); }
      else if (kind === BURN) { cardOf[n] = -1; pileLvl[n] = burnLvl; to.set(dest, n * 5); arc[n] = 0.08; fly(n, L_PILE, -1, 0, S_DECK, deckN + 1, 0); }
      else { cardOf[n] = b; arc[n] = 0.12; fly(n, L_BOARD, a, 0, S_DECK, deckN + 1, b >= 0 ? 2 : 0); }
    };
    // The scramble's start: every card on the felt and every card of the deck (where it lies, set down or in hand) a pool
    // card, each noted with where it comes from (`mSrc`: M_PILE, M_BOARD, M_SEAT or M_DECK, and `mArg`), whose poses
    // `update` works out (`muckBorn`), with every other fraction, so nothing here makes one.
    const startMuck = () => {
      muckN = 0; muckDone = false;
      for (let i = 0; i < srcN; i++) {
        const kind = srcKind[i], arg = srcArg[i];
        let n;
        if (kind === L_PILE) { n = pile[arg]; unPile(n); mSrc[n] = M_PILE; mArg[n] = n; }
        else {
          n = take(); if (n < 0) continue;
          if (kind === L_BOARD) { cardOf[n] = boardCard[arg]; mSrc[n] = M_BOARD; mArg[n] = arg; mUp[n] = boardCard[arg] >= 0 ? 1 : 0; boardOn[arg] = 0; showBoard(arg); }
          else { const j = arg >> 1, c = arg & 1; mUp[n] = seatFace[j]; cardOf[n] = seatFace[j] ? seatCard[arg] : -1; mSrc[n] = M_SEAT; mArg[n] = arg; seatOn[j] &= ~(1 << c); if (!seatOn[j]) seatFace[j] = seatDraw[j] = 0; showSeat(j); }
        }
        state[n] = MUCKED; muck[muckN++] = n;
      }
      // The deck, a card at a time from its top down, as it lies.
      for (let i = deckN - 1; i >= 0; i--) {
        const n = take(); if (n < 0) break;
        cardOf[n] = -1; mSrc[n] = M_DECK; mArg[n] = i; mUp[n] = 0; state[n] = MUCKED; muck[muckN++] = n;
      }
      deckN = 0; muckBorn = true;
    };
    // The scramble's cards and deck at F[EVT]: spread (each slid from where it lay, a little after the one before), washed
    // (circling with the fist on its side of the patch), squared into one stack under the deck's place, then the deck
    // lifted into the left hand.
    const poseMuck = () => {
      const t = F[EVT], rest = FELT_Y + LIFT * F[RISE];
      if (muckBorn) {
        // Where each card lies now, and its spot on the felt hashed from the table, the hand and its place.
        muckBorn = false;
        const gap = GAP * F[RISE], seed = (index * 7919 + Math.max(0, feltHand) * 104729) | 0;
        for (let i = 0; i < muckN; i++) {
          const n = muck[i], o = n * 5, kind = mSrc[n], a = mArg[n];
          if (kind === M_PILE) { const c = nodes[n]; from[o] = c.position.x; from[o + 1] = c.position.y; from[o + 2] = c.position.z; from[o + 3] = c.rotation.y; }
          else if (kind === M_BOARD) { from[o] = SLOT_XZ[a * 2]; from[o + 1] = rest; from[o + 2] = SLOT_XZ[a * 2 + 1]; from[o + 3] = Math.PI; }
          else if (kind === M_SEAT) { from[o] = HOLE_XZ[a * 2]; from[o + 1] = rest + (1 - (a & 1)) * gap; from[o + 2] = HOLE_XZ[a * 2 + 1]; from[o + 3] = SEAT_YAW[a >> 1]; }
          else { from[o] = deck.position.x; from[o + 1] = deck.position.y + a * PER + HALF; from[o + 2] = deck.position.z; from[o + 3] = deck.rotation.y; }
          from[o + 4] = mUp[n] ? 0 : Math.PI;
          to[o] = MUCK_AT.x + (hash(seed + i * 5) * 2 - 1) * MUCK_HX; to[o + 2] = MUCK_AT.z + (hash(seed + i * 5 + 1) * 2 - 1) * MUCK_HZ;
          to[o + 3] = hash(seed + i * 5 + 2) * TAU; to[o + 4] = Math.PI;
          // Its level: one over the highest card before it whose outline, grown by MUCK_MARGIN, its own crosses.
          let lvl = 0;
          const ca = Math.cos(to[o + 3]), sa = Math.sin(to[o + 3]);
          for (let k = 0; k < i; k++) {
            const q = muck[k] * 5, cb = Math.cos(to[q + 3]), sb = Math.sin(to[q + 3]), dx = to[q] - to[o], dz = to[q + 2] - to[o + 2], hw = CARD_W / 2 + MUCK_MARGIN, hl = CARD_L / 2 + MUCK_MARGIN;
            // Separating axes: each card's two edges.
            const ab = ca * cb + sa * sb, aB = ca * sb - sa * cb;
            if (Math.abs(dx * ca - dz * sa) > hw + hw * Math.abs(ab) + hl * Math.abs(aB)) continue;
            if (Math.abs(dx * sa + dz * ca) > hl + hw * Math.abs(aB) + hl * Math.abs(ab)) continue;
            if (Math.abs(dx * cb - dz * sb) > hw + hw * Math.abs(ab) + hl * Math.abs(aB)) continue;
            if (Math.abs(dx * sb + dz * cb) > hl + hw * Math.abs(aB) + hl * Math.abs(ab)) continue;
            if (mLvl[muck[k]] + 1 > lvl) lvl = mLvl[muck[k]] + 1;
          }
          mLvl[n] = lvl; to[o + 1] = rest + lvl * gap * MUCK_THIN;
          washPh[n] = hash(seed + i * 5 + 3) * TAU; washBy[n] = to[o] > MUCK_AT.x ? 0 : 1;
          // A turn of the yaw toward the spot's by the short way round.
          to[o + 3] = from[o + 3] + Math.atan2(Math.sin(to[o + 3] - from[o + 3]), Math.cos(to[o + 3] - from[o + 3]));
        }
        deck.visible = false; F[DOWN] = 0;
      }
      if (t < MUCK_SPREAD + MUCK_WASH + MUCK_SQUARE) {
        const spreadLag = MUCK_SPREAD * 0.35 / (muckN > 1 ? muckN - 1 : 1);
        for (let i = 0; i < muckN; i++) {
          const n = muck[i], o = n * 5;
          if (t < MUCK_SPREAD) {
            const u = smooth((t - i * spreadLag) / (MUCK_SPREAD * 0.65));
            POSE[0] = from[o] + (to[o] - from[o]) * u; POSE[1] = from[o + 1] + (to[o + 1] - from[o + 1]) * u + (0.03 + to[o + 1] - rest) * bump(u); POSE[2] = from[o + 2] + (to[o + 2] - from[o + 2]) * u;
            POSE[3] = from[o + 3] + (to[o + 3] - from[o + 3]) * u; POSE[4] = from[o + 4] + (to[o + 4] - from[o + 4]) * u;
          } else if (t < MUCK_SPREAD + MUCK_WASH) {
            // Round with its fist: an orbit WASH_R across, swelling in and dying away over the wash, the card turning with it.
            const w = (t - MUCK_SPREAD) / MUCK_WASH, a = w * TAU * WASH_TURNS * (washBy[n] ? -1 : 1), r = WASH_R * bump(w) * (0.5 + 0.5 * hash(n + 17));
            POSE[0] = to[o] + r * (Math.cos(a + washPh[n]) - Math.cos(washPh[n])); POSE[1] = to[o + 1]; POSE[2] = to[o + 2] + r * (Math.sin(a + washPh[n]) - Math.sin(washPh[n])) * 0.6;
            POSE[3] = to[o + 3] + WASH_TURN * Math.sin(a * 0.5) * bump(w); POSE[4] = Math.PI;
          } else {
            const u = smooth((t - MUCK_SPREAD - MUCK_WASH) / MUCK_SQUARE);
            // (each card thinned to its share of the deck's height as it comes in, so the squared stack is the deck)
            POSE[0] = to[o] + (DECK.x - to[o]) * u; POSE[1] = to[o + 1] + (rest + i * PER - to[o + 1]) * u; POSE[2] = to[o + 2] + (DECK.z - to[o + 2]) * u;
            POSE[3] = to[o + 3] + (DECK_YAW + Math.round((to[o + 3] - DECK_YAW) / Math.PI) * Math.PI - to[o + 3]) * u; POSE[4] = Math.PI;
          }
          drawCard(n);
          // Thin through the spread and the wash; in the squaring, down to a card's share of the deck (PER a card).
          const sq = t < MUCK_SPREAD + MUCK_WASH ? 0 : smooth((t - MUCK_SPREAD - MUCK_WASH) / MUCK_SQUARE);
          nodes[n].scale.y = K * F[RISE] * (MUCK_THIN + (PER / GAP - MUCK_THIN) * sq);
        }
        return;
      }
      // Squared: the pool cards become the deck, lifted from the felt into the left hand.
      if (!muckDone) {
        muckDone = true;
        for (let i = 0; i < muckN; i++) { const n = muck[i]; state[n] = FREE; nodes[n].visible = false; cardOf[n] = -1; }
        muckN = 0; deckN = 52;
      }
      const u = smooth((t - MUCK_SPREAD - MUCK_WASH - MUCK_SQUARE) / MUCK_LIFT);
      deck.visible = true; deck.position.x = DECK.x; deck.position.y = rest - HALF * F[RISE] + (DECK.y - rest + HALF * F[RISE]) * u; deck.position.z = DECK.z; deck.rotation.y = DECK_YAW; deck.rotation.z = 0;
      tall(deck, 52 * PER);
    };
    const finish = () => {
      const kind = qKind[head];
      if (kind === COLLECT) {
        for (let i = 0; i < muckN; i++) { const n = muck[i]; state[n] = FREE; nodes[n].visible = false; cardOf[n] = -1; }
        if (muckN || muckDone) deckN = 52;
        muckN = 0; muckDone = false; F[DOWN] = 0;
        pileN = 0; feltHand = -1; for (let j = 0; j < SEATS; j++) seatCard[j * 2] = seatCard[j * 2 + 1] = -1; boardCard.fill(-1); showDeck();
      }
      if (kind === SHUFFLE) { F[SHUFT] = -1; halfA.visible = halfB.visible = false; showDeck(); }
      if (kind === GATHER) { for (let n = 0; n < POOL; n++) if (state[n] === SPREADC) { state[n] = FREE; nodes[n].visible = false; cardOf[n] = -1; } deckN = 52; showDeck(); }
      // (a table past the view poses no hands, nor the deck on its way down: it lies on the pile by the hold's end)
      if (kind === HOLD && F[DOWN] > 0) { F[DOWN] = 1; showDeck(); }
      playing = false; head = (head + 1) % Q; count--; if (fresh > count) fresh = count;
    };

    // -- the shuffle's pose at F[SHUFT], read from its baked samples --
    const sampleShuffle = bindShuffle(shuffleTable(), [deck, halfA, halfB], want, F, SHUFT, RISE);
    const applyShuffle = () => {
      const key = sampleShuffle();
      if (key >= 0 && key !== riffleKey) riffles++;
      riffleKey = key;
    };

    // -- the free hand's reach, held inside the shoulder's reach --
    const reachR = (o) => {
      const dx = want[o] + SHOULDER_X, dy = want[o + 1] - SHOULDER_Y, dz = want[o + 2] - SHOULDER_Z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > REACH) { const k = REACH / d; want[o] = -SHOULDER_X + dx * k; want[o + 1] = SHOULDER_Y + dy * k; want[o + 2] = SHOULDER_Z + dz * k; }
    };

    // A fist held inside MUCK_REACH of its shoulder (at `sx`, the left's +x) for the scramble, where it stretches further.
    const reachMuck = (o, sx) => {
      const dx = want[o] - sx, dy = want[o + 1] - SHOULDER_Y, dz = want[o + 2] - SHOULDER_Z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > MUCK_REACH) { const k = MUCK_REACH / d; want[o] = sx + dx * k; want[o + 1] = SHOULDER_Y + dy * k; want[o + 2] = SHOULDER_Z + dz * k; }
    };
    // Both fists through the scramble: drawing the cards in over the patch from either side, washing them round on the
    // cards themselves, each on its own half, then pressing in from either end of the squared stack, the left under it
    // to lift it home while the right goes back to the rail.
    const muckHands = () => {
      const L = 0, R = 3, t = F[EVT], top = FELT_Y + 0.035;
      const lx = MUCK_AT.x + MUCK_HX * 0.5, rx = MUCK_AT.x - MUCK_HX * 0.5;
      if (t < MUCK_SPREAD) {
        const u = smooth(t / MUCK_SPREAD), k = bump(u);
        want[L] = REST_L.x + (lx + 0.2 - REST_L.x) * u; want[L + 1] = REST_L.y + (top - REST_L.y) * u + 0.06 * k; want[L + 2] = REST_L.z + (MUCK_AT.z + 0.1 - REST_L.z) * u;
        want[R] = REST_R.x + (rx - 0.2 - REST_R.x) * u; want[R + 1] = REST_R.y + (top - REST_R.y) * u + 0.06 * k; want[R + 2] = REST_R.z + (MUCK_AT.z + 0.1 - REST_R.z) * u;
      } else if (t < MUCK_SPREAD + MUCK_WASH) {
        const w = (t - MUCK_SPREAD) / MUCK_WASH, a = w * TAU * WASH_TURNS, r = 0.09 + 0.03 * bump(w), into = w < 0.15 ? smooth(w / 0.15) : 1;
        want[L] = lx + 0.2 * (1 - into) + r * Math.cos(a); want[L + 1] = top; want[L + 2] = MUCK_AT.z + 0.1 * (1 - into) + r * 0.6 * Math.sin(a);
        want[R] = rx - 0.2 * (1 - into) + r * Math.cos(-a + Math.PI); want[R + 1] = top; want[R + 2] = MUCK_AT.z + 0.1 * (1 - into) + r * 0.6 * Math.sin(-a + Math.PI);
      } else if (t < MUCK_SPREAD + MUCK_WASH + MUCK_SQUARE) {
        // In from the patch to either end of the stack forming at the deck's place.
        const u = smooth((t - MUCK_SPREAD - MUCK_WASH) / MUCK_SQUARE), y = FELT_Y + 0.03;
        want[L] = lx + (DECK.x + CARD_W / 2 + FIST - lx) * u; want[L + 1] = top + (y - top) * u; want[L + 2] = MUCK_AT.z + (DECK.z - MUCK_AT.z) * u;
        want[R] = rx + (DECK.x - CARD_W / 2 - FIST - rx) * u; want[R + 1] = top + (y - top) * u; want[R + 2] = MUCK_AT.z + (DECK.z - MUCK_AT.z) * u;
      } else {
        const u = smooth((t - MUCK_SPREAD - MUCK_WASH - MUCK_SQUARE) / MUCK_LIFT), y = FELT_Y + 0.03;
        want[L] = DECK.x + CARD_W / 2 + FIST + (GRIP.x - DECK.x - CARD_W / 2 - FIST) * u; want[L + 1] = y + (GRIP.y - y) * u; want[L + 2] = DECK.z + (GRIP.z - DECK.z) * u;
        want[R] = DECK.x - CARD_W / 2 - FIST + (REST_R.x - DECK.x + CARD_W / 2 + FIST) * u; want[R + 1] = y + (REST_R.y - y) * u; want[R + 2] = DECK.z + (REST_R.z - DECK.z) * u;
      }
    };
    // The spread at `t` of `total` (a gather plays it backward): over its first `move` the deck, turned face up, slides
    // from its place to the arch's left end; then the run reaches card by card to the right end, every card short of it
    // lying where the run has got to. Allocates nothing.
    const poseSpread = (t, total, move) => {
      const rest = FELT_Y + LIFT * F[RISE], gap = GAP * F[RISE], cz = DECK.z - ARCH_BACK, run = t <= move ? 0 : smooth((t - move) / (total - move)) * (POOL - 1);
      const m = t < move ? smooth(t / move) : 1;
      for (let n = 0; n < POOL; n++) {
        if (state[n] !== SPREADC) continue;
        const a = (n < run ? n : run) / (POOL - 1), th = -ARCH_A + 2 * ARCH_A * a;
        const ax = ARCH_R * Math.sin(th), az = cz + ARCH_R * Math.cos(th), ay = rest + (n < run ? n : run) * gap * 0.35 + (n > run ? (n - run) * PER : 0);
        POSE[0] = DECK.x + (ax - DECK.x) * m; POSE[1] = DECK.y + n * PER + (ay - DECK.y - n * PER) * m; POSE[2] = DECK.z + (az - DECK.z) * m;
        POSE[3] = DECK_YAW + (th - DECK_YAW) * m; POSE[4] = Math.PI * (1 - m);
        drawCard(n);
      }
      // The right hand runs the spread along with the cards' head.
      F[SPREAD_HX] = DECK.x + (ARCH_R * Math.sin(-ARCH_A + 2 * ARCH_A * run / (POOL - 1)) - DECK.x) * m;
      F[SPREAD_HZ] = DECK.z + (cz + ARCH_R * Math.cos(-ARCH_A + 2 * ARCH_A * run / (POOL - 1)) - DECK.z) * m;
    };
    /** Spreads the deck face up in an arch before the dealer while `on` (a table waiting for its game), once the felt is
     *  clear and the deck whole; off, gathers it, shuffles, and plays on. A new hand gathers it first by itself. */
    const spread = on => {
      spreadWant = !!on;
      if (on && !spreadOn && !count && !playing && deckN === 52 && toDeck === 0 && F[SHUFT] < 0 && F[IDLE] < 0) { push(SPREAD); spreadOn = true; }
      else if (!on && spreadOn && !count && !playing) { push(GATHER); push(SHUFFLE); spreadOn = false; }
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
      const wanted = awaited && !spreadWant && !spreadOn && !count && !far && chip[CDUR] <= 0;
      if (F[IDLE] < 0 && wanted && !playing && deckN === 52 && toDeck === 0 && F[SHUFT] < 0) { F[IDLE] = 0; idleOut = false; }
      if (F[IDLE] >= 0) {
        let t = F[IDLE];
        if (!idleOut && !wanted) { idleOut = true; F[IDLE_END] = t < SH_GATHER ? SH_GATHER : SH_GATHER + Math.ceil((t - SH_GATHER) / SH_ROUND - 1e-6) * SH_ROUND; }
        if (!idleOut) t += dt;
        else if (t < F[IDLE_END]) { t += dt * IDLE_OUT; if (t > F[IDLE_END]) t = F[IDLE_END]; }
        else t += dt;
        if (idleOut && t >= F[IDLE_END] + SH_CUT + SH_HOME) { F[IDLE] = -1; F[SHUFT] = -1; halfA.visible = halfB.visible = false; showDeck(); }
        else { F[IDLE] = t; F[SHUFT] = idleOut && t >= F[IDLE_END] ? SH_TIME - SH_CUT - SH_HOME + (t - F[IDLE_END]) : t < SH_GATHER ? t : SH_GATHER + (t - SH_GATHER) % SH_ROUND; }
      }
      // Events.
      let left = step;
      while (left > 0) {
        if (!playing) { if (!count || F[IDLE] >= 0 || !canStart()) break; start(); }
        const kind = qKind[head], use = Math.min(left, F[EVDUR] - F[EVT]);
        F[EVT] += use; left -= use;
        if (deckDraw(kind) && !launched && F[EVT] >= TAKE) launch();
        if (kind === HOLD && F[DOWN] < 1) F[DOWN] = F[EVT] < DECK_DOWN ? F[EVT] / DECK_DOWN : 1;
        if (kind === COLLECT) poseMuck();
        if (kind === SPREAD || kind === GATHER) poseSpread(kind === SPREAD ? F[EVT] : GATHER_T - F[EVT], kind === SPREAD ? SPREAD_T : GATHER_T, kind === SPREAD ? SPREAD_MOVE : GATHER_MOVE);
        if (kind === SHUFFLE) {
          F[SHUFT] = F[EVT];
          // A hand awaited with nothing else queued: the shuffle runs on into the wait's from its last riffle, so the deck
          // is cut once, when the shuffling ends.
          if (awaited && count === 1 && !far && F[EVT] >= SH_GATHER + 2 * SH_ROUND) { const t = F[EVT]; finish(); F[IDLE] = t; idleOut = false; F[SHUFT] = t; break; }
        }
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
      if (F[DOWN] >= 1) { want[L] = REST_L.x; want[L + 1] = REST_L.y; want[L + 2] = REST_L.z; }
      if (playing) {
        const kind = qKind[head], u = F[EVDUR] > 0 ? F[EVT] / F[EVDUR] : 1;
        if (deckDraw(kind)) {
          const top = DECK.y + deckN * PER;
          if (!launched) { action = ACTION.take; want[R] = TAKE_X; want[R + 1] = top + TAKE_UP; want[R + 2] = TAKE_Z; }
          else { action = ACTION.follow; const a = qA[head], tx = kind === HOLE ? HOLE_XZ[a * 4 + qB[head] * 2] : kind === BOARD ? SLOT_XZ[a * 2] : dest[0], tz = kind === HOLE ? HOLE_XZ[a * 4 + qB[head] * 2 + 1] : kind === BOARD ? SLOT_XZ[a * 2 + 1] : dest[2], f = (F[EVT] - TAKE) / (F[EVDUR] - TAKE + 0.1), k = f < 1 ? 0.3 * Math.sin(Math.PI * f) : 0; want[R] = TAKE_X + (tx - TAKE_X) * k; want[R + 1] = top + TAKE_UP + 0.03; want[R + 2] = TAKE_Z + (tz - TAKE_Z) * k; }
        } else if (kind === COLLECT) muckHands();
        else if (kind === SPREAD || kind === GATHER) { action = ACTION.follow; want[R] = F[SPREAD_HX]; want[R + 1] = FELT_Y + 0.06; want[R + 2] = F[SPREAD_HZ]; }
        else if (kind === HOLD) {
          // The deck on its way down onto the pile, posed here (a frame here calls nothing that hands a fraction over).
          const d = F[DOWN], k = d * d * (3 - 2 * d), up = d > 0 && d < 1 ? 0.05 * Math.sin(Math.PI * d) : 0;
          deck.position.x = DECK.x + (F[DOWN_X] - DECK.x) * k; deck.position.y = DECK.y + (F[DOWN_Y] - DECK.y) * k + up; deck.position.z = DECK.z + (F[DOWN_Z] - DECK.z) * k;
          deck.rotation.y = DECK_YAW + (F[DOWN_W] - DECK_YAW) * k;
          // The left fist under the deck's near edge as it goes down on the pile, then lifted off it to the rail.
          const off = F[EVT] - DECK_DOWN;
          if (off < 0) { want[L] = GRIP.x + (F[DOWN_X] + 0.02 - GRIP.x) * k; want[L + 1] = GRIP.y + (F[DOWN_Y] + 0.04 - GRIP.y) * k + up; want[L + 2] = GRIP.z + (F[DOWN_Z] - CARD_W / 2 - 0.04 - GRIP.z) * k; }
          else { const g = off < 0.35 ? off / 0.35 : 1, f = g * g * (3 - 2 * g); want[L] = F[DOWN_X] + 0.02 + (REST_L.x - F[DOWN_X] - 0.02) * f; want[L + 1] = F[DOWN_Y] + 0.04 + (REST_L.y - F[DOWN_Y] - 0.04) * f + 0.04 * Math.sin(Math.PI * f); want[L + 2] = F[DOWN_Z] - CARD_W / 2 - 0.04 + (REST_L.z - F[DOWN_Z] + CARD_W / 2 + 0.04) * f; }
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
      if (!(playing && qKind[head] === COLLECT)) reachR(R);
      else { reachMuck(L, SHOULDER_X); reachMuck(R, -SHOULDER_X); }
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
      for (let n = 0; n < POOL; n++) { if (state[n] === FLYING || state[n] === MUCKED) flying++; else if (state[n] === RESTING) resting++; }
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
      /** Seat j's card k (0 or 1) as it lies face up on the felt now (turned over at a showdown), or -1, for the rail. */
      faceAt: (j, k) => seatFace[j] ? seatCard[j * 2 + k] : -1,
      /** Riffles begun and cards sent off the deck since the table was built, for the table sounds. */
      get riffles() { return riffles; }, get cards() { return cards; },
      /** Whether the dealer is shuffling through the wait before a deal. */
      get idling() { return F[IDLE] >= 0; },
      /** Whether the felt is clear, the deck whole and shuffled and nothing queued: the next hand may be dealt. */
      /** The last hand's cards gathered and the deck shuffled at once, with no motion: the next hand is wanted now. */
      hurry: () => { clearAll(); qClear = true; },
      get ready() { return !count && !playing && deckN === 52; },
      // A hand event or its cards and chips still moving after the table clock stops.
      get animating() {
        if (count || chip[CDUR] > 0 || (F[IDLE] >= 0 && idleOut)) return true;
        for (let n = 0; n < POOL; n++) if (state[n] === FLYING) return true;
        return false;
      },
      /** Whether a card is being dealt or is queued to be (bots wait for it before acting). */
      get dealing() { for (let k = 0; k < count; k++) if (deckDraw(qKind[(head + k) % Q])) return true; for (let n = 0; n < POOL; n++) if (state[n] === FLYING && land[n] !== L_DECK && land[n] !== L_PILE) return true; return false; },
      /** Whether the hand's result is still to come: its hold is queued behind events not yet played (poker-chips.js waits
       *  for it before pushing a pot, so no award flies before the board and the hands are shown). */
      get beforeResult() { for (let k = playing ? 1 : 0; k < count; k++) if (qKind[(head + k) % Q] === HOLD) return true; return false; },
      /** What the dealer's hands are at for the table's labels: 1 gathering and shuffling the last hand's cards (a collect
       *  or a shuffle at the queue's head), 2 dealing (a hole card, a burn, a board card or a runout's pause at the head, or
       *  a hole or board card still in the air), 0 else. The wait's shuffle being left (its last riffle, the cut and the
       *  deck home) counts as 1 too. */
      spread,
      /** Whether the deck lies spread in its arch, or is being spread or gathered. */
      get spreading() { if (spreadOn) return true; for (let k = 0; k < count; k++) { const q = qKind[(head + k) % Q]; if (q === SPREAD || q === GATHER) return true; } return false; },
      /** Whether a draw for the button is still to come or under way (its cards queued, held or lying on the felt). */
      get drawAhead() {
        for (let k = 0; k < count; k++) { const i = (head + k) % Q; if (qKind[i] === HOLE && qC[i] > 0 || qKind[i] === HOLD && qA[i] === 1) return true; }
        for (let j = 0; j < SEATS; j++) if (seatDraw[j]) return true;
        return false;
      },
      /** Whether the draw for the button's cards are all out (its winner may be named): none still to be dealt. */
      get drawDealt() { for (let k = 0; k < count; k++) { const i = (head + k) % Q; if (qKind[i] === HOLE && qC[i] > 0) return false; } return true; },
      /** Whether seat `j`'s draw for the button has landed face up in front of it (the rail shows it then). */
      drawLanded: j => seatDraw[j] === 1 && (seatOn[j] & 1) === 1,
      /** Whether seat `j`'s card on the felt is its draw for the button, not a hole card. */
      drawn: j => seatDraw[j] === 1,
      /** Whether the draw for the button is under way: its cards being dealt or lying face up. */
      get drawing() {
        if (count && (qKind[head] === HOLE && qC[head] > 0 || qKind[head] === HOLD && qA[head] === 1)) return true;
        for (let j = 0; j < SEATS; j++) if (seatDraw[j]) return true;
        return false;
      },
      get stage() {
        // (the wait's shuffle, once left, finishing its riffle and cut before the deal)
        if (F[IDLE] >= 0 && idleOut) return 1;
        const kind = count ? qKind[head] : 0;
        if (kind === COLLECT || kind === SHUFFLE || kind === SPREAD || kind === GATHER) return 1;
        if (kind === HOLE || kind === BURN || kind === BOARD || kind === PAUSE) return 2;
        for (let n = 0; n < POOL; n++) if (state[n] === FLYING && (land[n] === L_HOLE || land[n] === L_BOARD)) return 2;
        return 0;
      },
      /** Seconds until the stage at the head (`stage`) is done at the present rate: its run of events, and for the deal the
       *  last hole card's flight (allowed its longest, FLY_REACH metres). 0 with no stage under way. */
      stageLeft: () => {
        if (F[IDLE] >= 0 && idleOut) return Math.max(0, F[IDLE_END] + SH_CUT + SH_HOME - F[IDLE]);
        const kind = count ? qKind[head] : 0, deal = !(kind === COLLECT || kind === SHUFFLE || kind === SPREAD || kind === GATHER);
        let upto = 0;
        while (upto < count) { const k = qKind[(head + upto) % Q]; if (deal ? k !== HOLE && k !== BURN && k !== BOARD && k !== PAUSE : k !== COLLECT && k !== SHUFFLE && k !== SPREAD && k !== GATHER) break; upto++; }
        pending(upto);
        let left = F[PEND] / F[RATE];
        if (deal) { let fly = 0; for (let n = 0; n < POOL; n++) if (state[n] === FLYING && (land[n] === L_HOLE || land[n] === L_BOARD) && fd[n] - ft[n] > fly) fly = fd[n] - ft[n]; left += (upto ? FLY + FLY_M * FLY_REACH : fly) / F[RATE]; }
        return left;
      },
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
   * `seat`'s bet (-1: the bets, across them) in to (x, z), the target in the world, for `seconds`. An award's "push" to its
   * winner is refused: those chips go on their own, with no reach. `table` is the table's index (or the table). False,
   * and nothing happens, when that table has no deal or the move is not a sweep. Allocates nothing.
   */
  const chipGesture = (table, kind, seat, x, z, seconds) => {
    const index = typeof table === "number" ? table : table ? table.index : -1, deal = live[index];
    if (!deal || kind !== "sweep") return false;
    return deal.chipGesture(kind, seat, x, z, seconds);
  };
  BL.pokerDeal = Object.freeze({ create, aim, gesture, chipGesture, deckGeometry, dealerEyes, stack, stackHeight, buildShuffleTable, shuffleTable, bindShuffle, KIND, POOL, PER, GAP, DECK, GRIP, REST_R, SHUF, LEAN, SH_TIME, SHOW, FOLD_WIN, TAKE, PICK, BACK, RUNOUT,
    // The longest a table waits after a contested showdown's result before its next deal may start: the reveal, the
    // hold, the collect and the shuffle (nine hands turned over, 42 cards gathered).
    BETWEEN: 9 * BEAT_REVEAL + TURN + SHOW + MUCK + SH_TIME, MUCK });
})();
