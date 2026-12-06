// Ember Den's live tables as the server runs them (#962), hosted by game-host.js as kind "poker" with one venue a table
// ("table-1" on), so each table is a Durable Object of its own. It runs the page's own Hold'em rules
// (src/js/poker-rules.js) and seats the practice tables' NPCs where a practice table seats them (src/js/poker-carry.js
// `preseat`), so a page that walks up to a table and goes live sees the same chairs filled. The server deals: the rules
// shuffle with crypto.getRandomValues (`shuffledDeck`); the deck is kept only in this object's own storage (`save`), never
// sent to a page.
//
// Who sees what: every page gets its own state (`stateFor`), the rules' snapshot as its seat sees it. A player gets their
// own hole cards and nobody else's; a watcher (signed out, or signed in and standing) gets every hole card face down.
// Names: the rules know a person only by a seat label ("Player 3", `label`), which is all a signed-out watcher and the
// public lobby ever see; a signed-in page has the players' display names laid over the labels (`named`). No page gets
// another person's account id: a person's seat id (`u<id>`) goes only to that person, everyone else gets `seat-<n>`.
// Cards turn up only when the rules make them public: the board as it is dealt, the contenders' hands at a showdown.
// Nothing here logs or reports a card (only the table's own record in storage holds them, `save`), and an NPC's think
// time (which would hint at its decision) is never sent.
//
// A page sends `sit { seat }` (signed in only; between hands, or taken at the next hand's start), `stand` (at once
// between hands, else at the next hand's start, its remaining turns checked or folded at once, until a `sit` takes it
// back), `refill` (back to BUY_IN between hands) and `act { a, n, h, v }` (fold, check, call, or raise to `n`, in hand
// `h`, chosen at the table's version `v`). An act whose version is not the table's now is refused, so a repeated tap or a
// late message never plays a later turn (the seat that closes a street often opens the next); the page hears a refusal
// as the state again with `you.ack` set to that version, and holds its buttons until then. One token bucket, POKER.
//
// Presentation (poker-play.js): each state carries `play`, the hand's public events (deal, burns, board, folds, reveals,
// result, collect, shuffle) with their ids and the server times they start and end at, the page's own timings. A turn's
// clock opens only once the cards dealt for it are down, so nobody spends decision time on the dealer's; the timeline is
// kept with the hand, so a page that comes late, or back after a restart, gets the same one.
//
// Time (#959 part 12): every turn has an action clock (ACTION_MS) and, behind it, the player's time bank (BANK_MS,
// carried between hands, BANK_REFILL_MS back every BANK_EVERY hands), drawn on only if their page is connected when the
// action clock runs out. A clock that runs out checks if it may, else folds. An NPC decides at its turn's start with the rules' `botAction`, which reads only its own seat's view, and
// acts after a think time drawn for the spot, always inside its action clock. Hands come HAND_GAP_MS apart. All of it
// runs only while a page follows the table (`running`). With nobody connected the host keeps no timer. A hand with
// nobody but NPCs dealt in sleeps where it stood, and its clocks carry on from there when someone comes back. A hand a
// person is dealt into keeps its absolute deadlines: the host wakes on an alarm as each comes due (`wakeAt`), the
// disconnected people's clocks check or fold for them and the NPCs act, until the hand ends; then nothing is due and no
// alarm is set. A page that comes back finds the clocks where they would have been.
//
// Chips: free, kept per account in this object's storage (game-host.js `accounts`: `account:<id>`, `{ stack }`), written
// when a player sits, stands or refills and at every hand's end, so a reload or a deploy keeps them. While a person is
// seated the table keeps its record (`save`): the rules' whole state (deck, position in it, board, bets, accepted
// actions), the people (seat, stack, bank, standing, pending) and the open turn's clock with an NPC's decision, so a
// restarted object carries on with the same hand, neither replaying nor losing a decision. The kind is `durable`: the
// host writes the record and the accounts' records in one storage put, confirmed before the state goes out, so a hand's
// settlement lands whole or not at all (a failed write resets the object to its last record, from which the hand goes
// on). A hand is lost only when its record is older than the host's RESUME_MS when the object starts again, which the
// wakes above make unlikely; it is then void, its players' records holding their stacks from before it. An NPC-only
// table keeps no record. `forget` drops an account's seat and its record
// (DELETE /api/me); the host sweeps a record nobody has written or joined with for 30 days. Stacks are a table's own:
// an account has one at each table it has sat at. A player whose page has gone stands at a hand's start once it has been gone AWAY_MS.
import "../../../src/js/math.js";
import "../../../src/js/poker-rules.js";
import "../../../src/js/poker-carry.js";
import "../../../src/js/poker-proof.js";
import { createPlay } from "./poker-play.js";
import { createBlind, parseBlind } from "./poker-blind.js";

const RULES = globalThis.BL.pokerRules, CARRY = globalThis.BL.pokerCarry, PROOF = globalThis.BL.pokerProof;
/** The floor's tables: the rules' one count of them (poker-rules.js `TABLES`). */
export const TABLE_COUNT = RULES.TABLES;
export const VENUES = Object.freeze(Array.from({ length: TABLE_COUNT }, (_, i) => `table-${i + 1}`));
const SEATS = RULES.SEATS, BUY_IN = RULES.BUY_IN, MAX_STACK = 1000000000;
export const TICK_MS = 500, ACTION_MS = 15000, BANK_MS = 30000, BANK_REFILL_MS = 5000, BANK_EVERY = 5;
export const HAND_GAP_MS = 6000, FIRST_DEAL_MS = 2000, AWAY_MS = 30000;
// An NPC's think time by the spot, ms (#959): an easy fold or check, a call, and a raise, an all in or a river call;
// now and then a tank on a big spot. Every range ends inside ACTION_MS, so no NPC ever times out.
const THINK_EASY = [400, 1200], THINK_CALL = [800, 2000], THINK_BIG = [1600, 4000], TANK = [4000, 5800], TANK_CHANCE = 0.08;
const ACTIONS = new Set(["fold", "check", "call", "raise"]);
// Verifiable dealing (#962, docs/poker-verifiable-deal.md), only for a hand two or more people would be dealt into.
// From PROOF_LEAD before the deal the table lays its cards out (poker-proof.js `lay`) and publishes the hash of their
// fingerprints; each seated person's connected page commits to a seed (`seed`) within COMMIT_MS, or passes while its
// tab is hidden, then reveals it (`reveal`) within REVEAL_MS; the seeds set the deal order. A commitment that comes late
// is left out. A reveal that never comes, or does not match, throws the hand away before anything is dealt (a misdeal),
// since carrying on without it would let the table choose between deals it can already see; so does a deal no
// commitment came for while someone was asked. A seat whose seed caused a misdeal is not asked again for PAUSE_HANDS
// hands, doubling with every repeat (at most PAUSE_MAX), and plays on meanwhile. Each hand's public record (the
// fingerprints, the seeds, every card opened with its salt) is kept HAND_KEEP_MS, at most HANDS_KEPT a table; each
// misdeal or void hand, MISDEAL_KEEP_MS, at most MISDEALS_KEPT, under a reason from REASONS alone (game-host.js `kept`).
export const COMMIT_MS = 3000, REVEAL_MS = 3000, PROOF_LEAD = COMMIT_MS + REVEAL_MS, PAUSE_HANDS = 3, PAUSE_MAX = 96;
export const HAND_KEEP_MS = 86400000, HANDS_KEPT = 500, MISDEAL_KEEP_MS = 30 * 86400000, MISDEALS_KEPT = 1000;
export const REASONS = Object.freeze(["reveal-missing", "reveal-invalid", "no-seeds", "restored-stale", "save-failed", "deploy", "blind-missing", "blind-proof", "roster-changed"]);
// The experimental encrypted tables (by index). A modified table can still induce disclosure through unsigned
// game state; see poker-blind-deal.md. Every other table deals verifiably (above).
export const BLIND_TABLES = Object.freeze([6, 7]);
// How many clean hands wear one setup miss away (`blindMisses`, whose sit-outs double).
export const BLIND_CLEAN = 10;
/** A moment in a kept key: fixed width, so keys sort by time. */
export const stamp = (at) => String(Math.max(0, Math.floor(at))).padStart(15, "0");
// No seat asked for (`pending`), and any seat.
const NONE = -2, ANY = -1;

/** A page's message as a table reads it: false for one that is not a message at all, null for one to ignore. */
const parse = (m) => {
  if (!m || typeof m !== "object" || Array.isArray(m) || typeof m.t !== "string") return false;
  // A sit may say whether to post the big blind or wait for it (poker-rules.js `PLANS`); `plan` changes that while waiting.
  if (m.t === "sit") return { t: "sit", seat: Number.isInteger(m.seat) && m.seat >= 0 && m.seat < SEATS ? m.seat : ANY, plan: m.plan === "wait" ? "wait" : "post" };
  if (m.t === "plan") return m.plan === "post" || m.plan === "wait" ? { t: "plan", plan: m.plan } : null;
  if (m.t === "stand" || m.t === "refill") return { t: m.t };
  if (m.t.startsWith("bl-")) return parseBlind(m);
  // A seed's commitment (null: the page passes, its tab hidden) and its reveal, for the hand laid out under nonce `n`.
  if (m.t === "seed") return PROOF.isHex(m.n, PROOF.NONCE) && (m.c === null || PROOF.isHex(m.c, PROOF.HASH)) ? { t: "seed", n: m.n, c: m.c } : null;
  if (m.t === "reveal") return PROOF.isHex(m.n, PROOF.NONCE) && PROOF.isHex(m.s, PROOF.SEED) ? { t: "reveal", n: m.n, s: m.s } : null;
  if (m.t === "act") {
    if (!ACTIONS.has(m.a) || !Number.isSafeInteger(m.h) || m.h < 1 || !Number.isSafeInteger(m.v) || m.v < 0) return null;
    if (m.a === "raise" && !(Number.isSafeInteger(m.n) && m.n > 0 && m.n <= MAX_STACK)) return null;
    return { t: "act", a: m.a, n: m.a === "raise" ? m.n : 0, h: m.h, v: m.v };
  }
  return null;
};

/** The stack an account's record keeps, or BUY_IN for none (or one this code did not write). */
const keptStack = (kept) => kept && Number.isSafeInteger(kept.stack) && kept.stack >= 0 && kept.stack <= MAX_STACK ? kept.stack : BUY_IN;
const draw = (range) => range[0] + Math.random() * (range[1] - range[0]);
/** A person's name in the rules and wherever a signed-out page looks: their seat's label. */
const label = (at) => `Player ${at + 1}`;
const PERSON = ["id", "seatId", "name", "connected", "awayAt", "stack", "bank", "hands", "standing", "forgotten", "pending", "ack", "plan", "seedPause", "seedMisses", "blindOut", "blindMisses", "blindSkip", "blindClean", "login"];

const create = (now, env, name = "", host = null) => {
  const venue = String(name).split(":")[1], index = Math.max(0, VENUES.indexOf(venue));
  // With racks: chips of a person's own that do not fit on the felt under TABLE_MAX wait beside it (poker-rules.js).
  const rules = RULES.create({ racks: true });
  CARRY.preseat(rules, index);
  // Account id → { id, seatId, name, connected, awayAt, stack (while standing), bank, hands, standing, forgotten, pending }.
  const people = new Map(), watchers = new Set();
  const publicBlind = msg => ({ ...msg, e: msg.e.map(e => { if (e.k !== "key") return e; const { login, id, ids, ...key } = e; return key; }) });
  // Account id → its record to write ({ stack }), taken by the host (`accountWrites`).
  const writes = new Map();
  let connected = 0, pausedAt = 0, nextHandAt = 0, live = false;
  // The turn on the clock: the table's version it began at, its seat and seat id, whether an NPC holds it, when its
  // clock opens (its cards down, `shown.down`), when its action clock and bank run out, and when it is played (an NPC's decision `act`/`amount` after its think time, or a
  // person's clock running out).
  const turn = { version: -1, seat: -1, id: "", npc: false, startAt: 0, actionAt: 0, bankAt: 0, dueAt: 0, act: "", amount: 0 };
  // What every page's dealer shows, on this clock (poker-play.js).
  const shown = createPlay();
  // The next hand's deal being proved (`proof`: its private layout, the windows and each asked seat's part), the hand in
  // play's private layout and order (`dealt`, for opening its cards) and public record (`record`); the last hand
  // recorded and the last misdeal, for the pages; the kept records' keys, oldest first, and writes for the host.
  let proof = null, dealt = null, record = null, lastHand = "", misdealAt = 0, misdealReason = "", misdealSeq = 0;
  let lastMisdeal = null;
  const misdealTimes = [], keptOut = [];
  // A blind table's dealing (poker-blind.js), set up once `misdeal` and the people are defined (below).
  let blind = null;
  const blindOut = [];
  // An NPC's decision: the rules' own botAction against a table that only records what it would do.
  const decision = { a: "", n: 0 };
  const proxy = { snapshot: (viewer) => rules.snapshot(viewer), act: (_id, a, n) => { decision.a = a; decision.n = n || 0; } };

  const seatOf = (q) => rules.snapshot(null).seats.findIndex((s) => s && s.id === q.seatId);
  // A seated person's chips are their stack on the felt and their rack beside it; `feltOf` the stack alone.
  const seatFor = (q) => rules.snapshot(null).seats.find((x) => x && x.id === q.seatId);
  const stackOf = (q) => { const s = seatFor(q); return s ? s.stack + (s.rack || 0) : q.stack; };
  const feltOf = (q) => { const s = seatFor(q); return s ? s.stack : 0; };
  const personAt = (seatId) => typeof seatId === "string" && seatId[0] === "u" ? people.get(Number(seatId.slice(1))) || null : null;
  const keep = (q, stack) => { if (!q.forgotten) writes.set(q.id, { stack, seedMisses: q.seedMisses | 0, seedPause: q.seedPause | 0 }); };

  const sitDown = (q, wanted) => {
    const seats = rules.snapshot(null).seats;
    let at = wanted >= 0 && !seats[wanted] ? wanted : -1;
    // A chair an NPC holds is given up to a person who asks for it, or when no chair is free.
    if (at < 0 && wanted >= 0 && seats[wanted] && seats[wanted].bot && CARRY.freeSeat(rules, wanted)) at = wanted;
    if (at < 0) at = seats.indexOf(null);
    if (at < 0) { const bot = seats.findIndex((s) => s && s.bot); if (bot >= 0 && CARRY.freeSeat(rules, bot)) at = bot; }
    if (at < 0) return false;
    const stack = q.stack > 0 ? q.stack : BUY_IN;
    rules.join(q.seatId, label(at), false, at, undefined, stack, q.plan === "wait" ? "wait" : "post");
    q.stack = stack; q.pending = NONE; q.standing = false;
    keep(q, stack);
    return true;
  };
  const standUp = (q) => {
    const stack = stackOf(q);
    rules.leave(q.seatId);
    q.stack = stack; q.standing = false;
    keep(q, stack);
  };

  // An action at the table, written into the hand's record when it is one being proved.
  const act = (id, a, n) => {
    const seat = rules.snapshot(null).turn;
    rules.act(id, a, n);
    if (record) record.actions.push([seat, a, a === "raise" ? n : 0]);
  };
  const store = (key, value) => keptOut.push([key, value]);
  // People the next hand would deal in: seated with chips on the felt, not standing or sitting out.
  const nextDeal = () => {
    const s = rules.snapshot(null), d = RULES.dealIn(s.seats, s.dealer);
    return { dealer: d.dealer, seats: s.seats.map((x, i) => d.inHand[i] ? x.id : null) };
  };
  const dealable = () => nextDeal().seats.filter(id => personAt(id)).length;
  const sameProofDeal = () => proof && JSON.stringify(proof.deal) === JSON.stringify(nextDeal());
  const beginProof = (at) => {
    const asked = [], deal = nextDeal();
    for (const q of people.values()) {
      const seat = seatOf(q);
      if (seat < 0 || deal.seats[seat] !== q.seatId || q.standing || q.forgotten) continue;
      asked.push({ seat, id: q.id, state: !q.connected ? "away" : q.seedPause > 0 ? "paused" : "asked", commitment: null, seed: null });
    }
    asked.sort((a, b) => a.seat - b.seat);
    proof = { deal, lay: PROOF.lay(index), phase: "commit", commitEnd: at + COMMIT_MS, revealEnd: 0, asked, mix: null, perm: null };
  };
  // A seat whose seed threw a hand away is not asked again for a while; its pause doubles with each repeat.
  const pause = (e) => {
    const q = people.get(e.id);
    if (!q) return;
    q.seedMisses = (q.seedMisses | 0) + 1;
    q.seedPause = Math.min(PAUSE_MAX, PAUSE_HANDS * 2 ** (q.seedMisses - 1));
    keep(q, stackOf(q));
  };
  /** A misdeal or a void hand, into the table's public log under one of REASONS; anything else throws. */
  const misdeal = (at, reason, stage, seats, voided = null) => {
    if (!REASONS.includes(reason)) throw new Error(`No such misdeal: ${reason}`);
    const key = `misdeal:${stamp(at)}:${misdealSeq++}`;
    // A void hand names the hand it was and opens its whole deck (`voided`: hand, nonce, openings).
    store(key, { v: 1, at, table: index, hand: rules.snapshot(null).hand + (stage === "before-deal" ? 1 : 0), stage, reason, seats, nonce: proof ? proof.lay.nonce : null, ...voided });
    lastMisdeal = { at, reason, seats, nonce: proof ? proof.lay.nonce : null };
    misdealTimes.push(at);
    while (misdealTimes.length && at - misdealTimes[0] > 86400000) misdealTimes.shift();
    misdealAt = at; misdealReason = reason;
  };
  const blindDrop = (seat) => {
    const s = rules.snapshot(null).seats[seat], q = s ? personAt(s.id) : null;
    if (!q) return;
    rules.sitOut(q.seatId); q.blindOut = true;
    q.blindMisses = (q.blindMisses | 0) + 1; q.blindSkip = Math.min(32, 2 ** (q.blindMisses - 1) - 1);
  };
  if (BLIND_TABLES.includes(index)) blind = createBlind({ table: index, rules,
    changed: () => { if (host) host.changed(); },
    misdeal: (at, reason, stage, seats) => misdeal(at, reason, stage, seats),
    // A person who stopped answering while a blind hand was set up sits out of it, and is back once their page is.
    // Each repeat doubles how many hands they sit out (`blindSkip`), so failing setups on purpose only costs them.
    drop: (seat) => blindDrop(seat),
    finished: r => { store(`hand:${stamp(r.at)}:${r.nonce}`, r); lastHand = `${r.at}-${r.nonce}`; if (live && !rules.playing) afterChange(r.endedAt); },
    away: (seat) => { const s = rules.snapshot(null).seats[seat], q = s ? personAt(s.id) : null; return q && !q.connected ? q.awayAt : null; },
    // The login a seat's own socket signed in as: what each page pins that seat's identity under.
    who: (seat) => { const s = rules.snapshot(null).seats[seat], q = s ? personAt(s.id) : null; return q ? q.login : ""; } });
  // A person a blind hand's setup sat out, back once their page answers again (between hands).
  const backIn = (q) => { if (q.blindOut && !(q.blindSkip > 0) && !rules.playing && !(blind && blind.active)) { q.blindOut = false; rules.back(q.seatId); } };
  // Who a blind hand is set up for: every funded seat not sitting out, and whether a person holds it.
  const blindRoster = () => { const s = rules.snapshot(null), d = RULES.dealIn(s.seats, s.dealer); return s.seats.flatMap((x, seat) => d.inHand[seat] ? [{ seat, person: !x.bot }] : []); };
  const settleProof = () => {
    const seeds = [];
    for (const e of proof.asked) if (e.state === "revealed") { seeds.push([e.seat, e.seed]); const q = people.get(e.id); if (q) { q.seedMisses = 0; keep(q, stackOf(q)); } }
    proof.mix = PROOF.mix(index, proof.lay.nonce, proof.lay.deck, seeds);
    proof.perm = PROOF.permutation(proof.mix);
    proof.phase = "done";
  };
  // The windows run on: true when the proof moved (a window closed, a misdeal, the order settled).
  const advanceProof = (at) => {
    if (!proof || proof.phase === "done") return false;
    if (proof.phase === "commit") {
      if (at < proof.commitEnd && proof.asked.some((e) => e.state === "asked")) return false;
      const committed = proof.asked.filter((e) => e.state === "committed"), silent = proof.asked.filter((e) => e.state === "asked");
      if (!committed.length) {
        // Asked, and not one commitment came: the table may not deal by itself while someone could have given a seed.
        if (silent.length) { for (const e of silent) pause(e); misdeal(at, "no-seeds", "before-deal", silent.map((e) => e.seat)); beginProof(at); return true; }
        settleProof();
        return true;
      }
      for (const e of silent) e.state = "late";
      proof.phase = "reveal"; proof.revealEnd = at + REVEAL_MS;
      return true;
    }
    if (at < proof.revealEnd && proof.asked.some((e) => e.state === "committed")) return false;
    const bad = proof.asked.filter((e) => e.state === "committed" || e.state === "invalid");
    if (bad.length) {
      for (const e of bad) pause(e);
      misdeal(at, bad.some((e) => e.state === "invalid") ? "reveal-invalid" : "reveal-missing", "before-deal", bad.map((e) => e.seat));
      beginProof(at);
      return true;
    }
    settleProof();
    return true;
  };
  // An opening of the card dealt `card`: its deal slot, the layout position the order took it from, and its salt.
  const openSlot = (card) => { const slot = dealt.order.indexOf(card), position = dealt.perm[slot]; return { slot, position, card, salt: dealt.lay.salts[position] }; };
  // Every card gone public since the last look (the board, the hands shown at a showdown) opened in the record.
  const openNew = () => {
    if (!record) return;
    const s = rules.snapshot(null), have = new Set(record.openings.map((o) => o.card));
    const add = (c) => { if (c !== null && !have.has(c)) { record.openings.push(openSlot(c)); have.add(c); } };
    for (const c of s.board) add(c);
    if (s.phase === "showdown" && s.result && s.result.revealed) for (const x of s.seats) if (x && x.inHand && !x.folded) for (const c of x.cards) add(c);
  };
  const openRecord = (now) => {
    const s = rules.snapshot(null);
    return { v: PROOF.VERSION, table: index, hand: s.hand, at: now, nonce: dealt.lay.nonce, fingerprints: dealt.lay.fingerprints.slice(), deck: dealt.lay.deck,
      mix: dealt.mix, seedless: dealt.mix === null, seeds: dealt.seeds,
      button: s.dealer, blinds: { small: s.smallBlind, big: s.bigBlind, amounts: [RULES.SMALL, RULES.BIG] },
      // People by seat alone: no name or account id is kept with a record.
      seats: s.seats.map((x) => x ? { name: x.bot ? x.name : null, bot: x.bot, stack: x.stack + x.totalBet, inHand: x.inHand } : null),
      actions: [], openings: [], result: null };
  };
  const closeRecord = () => {
    if (!record) return;
    openNew();
    const s = rules.snapshot(null);
    record.result = s.result ? { revealed: s.result.revealed, awards: s.result.awards.slice(), pots: s.result.pots.map((p) => ({ amount: p.amount, winners: p.winners.slice() })) } : null;
    const key = `hand:${stamp(record.at)}:${record.nonce}`;
    store(key, record);

    lastHand = `${record.at}-${record.nonce}`;
    record = null; dealt = null;
  };

  // Between hands: who stands, who sits, plans applied, the NPCs seated and refilled, before a deal is set up.
  const prepareSeats = (now) => {
    for (const q of people.values()) {
      const seated = seatOf(q) >= 0;
      if (seated && (q.standing || q.forgotten || !q.connected && now - q.awayAt >= AWAY_MS)) standUp(q);
      else if (!seated && q.pending !== NONE && q.connected) sitDown(q, q.pending);
      if ((q.forgotten || !q.connected) && seatOf(q) < 0 && !proof?.asked.some(e => e.id === q.id)) people.delete(q.id);
    }
    // A post or wait chosen during the last hand, applied before this one is dealt.
    for (const q of people.values()) if (q.plan && seatOf(q) >= 0) rules.choose(q.seatId, q.plan);
    CARRY.preseat(rules, index);
    for (const s of rules.snapshot(null).seats) if (s && s.bot && s.stack === 0) rules.refill(s.id);
  };
  const startHand = (now, mode = "") => {
    nextHandAt = 0;
    if (mode === "blind") {
      try { rules.start("blind"); live = true; } catch { blind.end(); nextHandAt = now + HAND_GAP_MS; return; }
      dealt = null; record = null;
      blind.dealt(now);
      return;
    }
    const proved = proof && proof.phase === "done" ? proof : null;
    proof = null;
    const order = proved ? PROOF.dealOrder(proved.lay.cards, proved.perm) : undefined;
    try { rules.start(order); live = true; } catch { nextHandAt = now + HAND_GAP_MS; return; }
    for (const q of people.values()) if (q.seedPause > 0 && rules.snapshot(null).seats.some(s => s && s.id === q.seatId && s.inHand)) { q.seedPause--; keep(q, stackOf(q)); }
    if (!proved) { dealt = null; record = null; return; }
    dealt = { lay: proved.lay, perm: proved.perm, order, mix: proved.mix,
      seeds: proved.asked.map((e) => ({ seat: e.seat, state: e.state, commitment: e.commitment, seed: e.state === "revealed" ? e.seed : null })) };
    record = openRecord(now);
  };
  const handEnded = (now) => {
    live = false;
    closeRecord();
    if (blind) {
      blind.end(now);
      // Whoever a blind setup sat out comes back once their hands sat out are done, if their page is still here; anyone
      // dealt this hand has a clean slate.
      const dealtIn = rules.snapshot(null).seats;
      for (const q of people.values()) {
        if (q.blindOut && q.blindSkip > 0) { q.blindSkip--; continue; }
        // A clean hand played wears one miss away every BLIND_CLEAN hands, so alternating stalls never wipe the slate.
        if (q.blindMisses > 0 && dealtIn.some((x) => x && x.id === q.seatId && x.inHand) && (q.blindClean = (q.blindClean | 0) + 1) >= BLIND_CLEAN) { q.blindMisses--; q.blindClean = 0; }
        if (q.connected) backIn(q);
      }
    }
    // (a runout's waits come before the result is shown, so the gap is counted past them: the result gets its time)
    nextHandAt = now + HAND_GAP_MS + shown.paused;
    for (const q of people.values()) {
      if (seatOf(q) < 0) continue;
      if (++q.hands % BANK_EVERY === 0) q.bank = Math.min(BANK_MS, q.bank + BANK_REFILL_MS);
      keep(q, stackOf(q));
    }
  };

  // The clock for the turn now open, set when the table's version moves on to a new turn: it opens once the cards dealt
  // for it are on the felt. Absolute, so nothing that comes later (a reconnect, a restart) moves it.
  const syncTurn = (now) => {
    // A blind hand waiting on card shares: no turn is open, so no clock runs and nobody acts.
    if (!rules.playing || blind && blind.active && blind.waiting) { turn.version = -1; turn.seat = -1; turn.id = ""; return; }
    if (rules.version === turn.version) return;
    const s = rules.snapshot(null), who = s.seats[s.turn];
    turn.version = rules.version; turn.seat = s.turn; turn.id = who ? who.id : ""; turn.npc = !!who && who.bot;
    turn.startAt = Math.max(now, shown.down); turn.actionAt = turn.startAt + ACTION_MS; turn.bankAt = turn.actionAt;
    if (!who) return;
    if (who.bot) {
      decision.a = "";
      RULES.botAction(proxy, who.id);
      const view = rules.snapshot(who.id), l = view.legal, own = view.seats[view.turn];
      const big = decision.a === "raise" || decision.a === "call" && (l.call >= own.stack || view.board.length === 5);
      const range = decision.a === "fold" || decision.a === "check" ? THINK_EASY : big ? Math.random() < TANK_CHANCE ? TANK : THINK_BIG : THINK_CALL;
      turn.act = decision.a; turn.amount = decision.n; turn.dueAt = turn.startAt + draw(range);
      return;
    }
    const q = personAt(who.id);
    turn.bankAt = turn.actionAt + (q ? q.bank : 0);
    turn.dueAt = !q || q.standing || q.forgotten ? now : turn.actionAt;
  };
  const afterChange = (now) => {
    shown.read(rules.snapshot(null), now);
    openNew();
    if (blind && blind.active && rules.playing) blind.moved(now);
    if (live && !rules.playing) handEnded(now);
    syncTurn(now);
  };
  // Checks if the seat may, else folds: a clock run out, or a player who has asked to stand.
  const passive = (id) => { const l = rules.snapshot(id).legal; if (l) act(id, l.check ? "check" : "fold"); };
  // The turn come due: an NPC's decision, a connected player's action clock running into their bank, or a clock run out
  // (or a stand asked for) checking or folding. True when the table moved.
  const play = (now) => {
    if (turn.npc) {
      try { act(turn.id, turn.act, turn.amount); } catch { passive(turn.id); }
      return true;
    }
    const q = personAt(turn.id), mine = q && !q.standing && !q.forgotten;
    if (mine && q.connected && now < turn.bankAt) { turn.dueAt = turn.bankAt; return false; }
    if (mine) q.bank = Math.max(0, q.bank - Math.max(0, now - turn.actionAt));
    passive(turn.id);
    return true;
  };
  // A person is dealt into the hand under way: its deadlines are absolute and never shifted.
  const peopleInHand = () => rules.playing && rules.snapshot(null).seats.some((s) => s && !s.bot && s.inHand);
  const shift = (d) => {
    if (nextHandAt) nextHandAt += d;
    // A hand that is over stays shown when it was: nobody who comes back sees its payout again.
    if (rules.playing) shown.shift(d);
    if (turn.seat >= 0) { turn.startAt += d; turn.actionAt += d; turn.bankAt += d; turn.dueAt += d; }
  };

  // A signed-in page's view of the labels: each seated person's display name in their place.
  const named = (game) => {
    const names = new Map();
    for (const s of game.seats) { const q = s && !s.bot ? personAt(s.id) : null; if (q) names.set(s.name, q.name); }
    if (!names.size) return;
    const swap = (text) => text.replace(/Player [1-9]/g, (m) => names.get(m) ?? m);
    for (const s of game.seats) if (s && names.has(s.name)) s.name = names.get(s.name);
    game.history = game.history.map(swap);
    if (game.result) game.result.names = game.result.names.map((n) => n && names.has(n) ? names.get(n) : n);
  };
  // What a page sees of the dealing's proof: the next hand's windows and who was asked (and this page's own part), the
  // hand in play's deck hash and, for its player, their own two cards' openings; the last record's id; the last misdeal.
  const proofState = (q, seat) => {
    const out = { last: lastHand || null, misdeal: lastMisdeal || (misdealAt ? { at: misdealAt, reason: misdealReason } : null), next: null, hand: null };
    if (proof) {
      const mine = q ? proof.asked.find((e) => e.id === q.id) : null;
      out.next = { phase: proof.phase === "done" ? "ready" : proof.phase, nonce: proof.lay.nonce, deck: proof.lay.deck, commitEnd: proof.commitEnd, revealEnd: proof.revealEnd,
        seats: proof.asked.map((e) => ({ seat: e.seat, state: e.state })), you: mine ? { seat: mine.seat, state: mine.state } : null };
    }
    if (dealt && record) {
      const own = seat >= 0 ? rules.snapshot(q.seatId).seats[seat] : null;
      out.hand = { nonce: record.nonce, deck: record.deck, seedless: record.seedless, you: record.seeds.find(e => e.seat === seat) || null,
        mine: own && own.inHand ? own.cards.filter((c) => c !== null).map(openSlot) : null };
    }
    return out;
  };
  const stateFor = (p) => {
    const q = p && !p.watcher ? people.get(p.id) || null : null;
    const game = rules.snapshot(q ? q.seatId : null), seat = q ? game.seats.findIndex((s) => s && s.id === q.seatId) : -1;
    if (p && !p.watcher) named(game);
    // No account id but the viewer's own leaves the table.
    game.seats.forEach((s, k) => { if (s && !s.bot && (!q || s.id !== q.seatId)) s.id = `seat-${k}`; });
    return {
      v: 1, table: index, game, watching: connected, nextHandAt: rules.playing ? 0 : nextHandAt,
      // The open turn's clocks; for an NPC only its action clock, never when it will act.
      clock: turn.seat >= 0 ? { seat: turn.seat, startAt: turn.startAt, actionAt: turn.actionAt, bankAt: turn.npc ? turn.actionAt : turn.bankAt } : null,
      // The presentation's events with their ids and times (poker-play.js), so a page starts at the moment shown now.
      play: shown.events,
      proof: proofState(q, seat),
      // A blind table's setup or shares: the phase, its window, and what this seat owes (poker-blind.js `view`).
      blind: blind ? blind.view(seat) : null,
      you: q ? { seat, stack: seat >= 0 ? game.seats[seat].stack : q.stack, bank: q.bank, pending: q.pending !== NONE, standing: q.standing, ack: q.ack } : null
    };
  };

  return {
    join(p, at, kept = null) {
      if (connected++ === 0 && pausedAt) { if (!peopleInHand()) shift(at - pausedAt); pausedAt = 0; }
      if (!rules.playing && !nextHandAt) nextHandAt = at + FIRST_DEAL_MS;
      if (p.watcher) { watchers.add(p.id); if (blind && blind.active) blindOut.push([[p.id], publicBlind(blind.history())]); return; }
      let q = people.get(p.id);
      if (!q) people.set(p.id, q = { id: p.id, seatId: `u${p.id}`, name: String(p.display || p.login).slice(0, 32), login: String(p.login || "").slice(0, 64), connected: false, awayAt: 0,
        stack: keptStack(writes.get(p.id) || kept), seedPause: (writes.get(p.id) || kept)?.seedPause | 0, seedMisses: (writes.get(p.id) || kept)?.seedMisses | 0, bank: BANK_MS, hands: 0, standing: false, forgotten: false, pending: NONE, ack: -1, plan: "post" });
      q.connected = true; q.awayAt = 0; q.login = String(p.login || "").slice(0, 64);
      backIn(q);
      if (blind && blind.active) blindOut.push([[q.id], seatOf(q) >= 0 ? blind.history() : publicBlind(blind.history())]);
    },
    leave(p, at) {
      connected = Math.max(0, connected - 1);
      if (!connected) pausedAt = at;
      if (p.watcher) { watchers.delete(p.id); return; }
      const q = people.get(p.id);
      if (!q) return;
      q.connected = false; q.awayAt = at;
      // Gone while drawing on the bank: the turn is played now.
      if (turn.id === q.seatId && at >= turn.actionAt) turn.dueAt = at;
      if (seatOf(q) < 0 && !proof?.asked.some(e => e.id === q.id)) people.delete(p.id);
    },
    /** A page's message, read by `parse`; true when the table's state should go out now. */
    message(p, m, at) {
      const q = p.watcher ? null : people.get(p.id);
      if (!q) return false;
      const seated = seatOf(q) >= 0;
      if (m.t === "sit") {
        // Seated: a sit takes back a stand asked for in this hand.
        if (seated) {
          if (!q.standing) return false;
          q.standing = false;
          if (turn.id === q.seatId) turn.dueAt = Math.max(at, turn.actionAt);
          return true;
        }
        q.plan = m.plan;
        // A blind hand being set up deals only the seats it has keys for: a new seat waits for the next.
        if (rules.playing || blind && blind.active) { q.pending = m.seat; return true; }
        return sitDown(q, m.seat);
      }
      // Post or wait for the big blind: kept with the person and applied between hands (here, or as the next hand
      // starts), never during one, where a change to the rules' version would restart the turn's clock.
      if (m.t === "plan") {
        const changed = q.plan !== m.plan;
        q.plan = m.plan;
        // While a blind hand is set up the seats are frozen (the deal every page signs is fixed at its start): the choice
        // is kept and applied before the next one.
        if (!seated || rules.playing || blind && blind.active) return changed;
        rules.choose(q.seatId, m.plan);
        return true;
      }
      if (m.t === "stand") {
        if (!seated) { const asked = q.pending !== NONE; q.pending = NONE; return asked; }
        if (!rules.playing && !(blind && blind.active)) { standUp(q); return true; }
        q.standing = true;
        if (turn.id === q.seatId) turn.dueAt = at;
        return true;
      }
      if (m.t === "refill") {
        if (!seated) { if (q.stack >= BUY_IN) return false; q.stack = BUY_IN; keep(q, BUY_IN); return true; }
        if (rules.playing || blind && blind.active || feltOf(q) >= BUY_IN) return false;
        rules.refill(q.seatId);
        keep(q, stackOf(q));
        return true;
      }
      if (m.t.startsWith("bl-")) {
        const seat = seatOf(q);
        backIn(q);
        if (blind && seat >= 0) blind.message(seat, m, at);
        return false;
      }
      if (m.t === "seed" || m.t === "reveal") {
        const e = proof && proof.lay.nonce === m.n ? proof.asked.find((x) => x.id === q.id) : null;
        if (!e) return false;
        if (m.t === "seed") {
          if (proof.phase !== "commit" || e.state !== "asked") return false;
          if (m.c === null) e.state = "passed"; else { e.state = "committed"; e.commitment = m.c; }
        } else {
          if (proof.phase !== "reveal" || e.state !== "committed") return false;
          if (PROOF.seedCommit(index, proof.lay.nonce, proof.lay.deck, e.seat, m.s) === e.commitment) { e.state = "revealed"; e.seed = m.s; } else e.state = "invalid";
        }
        advanceProof(at);
        return true;
      }
      if (!seated) return false;
      // Read: the page hears the state again (`you.ack`), whether the act was taken or refused.
      q.ack = m.v;
      if (m.v !== rules.version || m.h !== rules.snapshot(null).hand || turn.id !== q.seatId || q.standing) return true;
      try { act(q.seatId, m.a, m.n); } catch { return true; }
      if (at > turn.actionAt) q.bank = Math.max(0, q.bank - (at - turn.actionAt));
      afterChange(at);
      return true;
    },
    /** The table to `at`: hands dealt, NPCs played and clocks run out as they come due; true on any change. */
    step(at) {
      let changed = false;
      for (let guard = 0; guard < 64; guard++) {
        if (!rules.playing) {
          // Woken with nobody here (`wakeAt`): the hand is over, and no other is dealt.
          if (!connected) break;
          if (!nextHandAt) nextHandAt = at + FIRST_DEAL_MS;
          if (!(blind && blind.active)) {
            prepareSeats(at);
            // A changed button or dealt roster invalidates even a completed proof.
            if (proof && !sameProofDeal()) {
              const seats = nextDeal().seats;
              const left = proof.asked.filter(e => e.state === "committed" && seats[e.seat] !== `u${e.id}`);
              for (const e of left) pause(e);
              misdeal(at, "roster-changed", "before-deal", left.map(e => e.seat));
              proof = null; changed = true;
            }
          }
          // A blind table sets up its hand for two or more people (poker-blind.js); it deals once every page agrees the deck.
          if (blind && (blind.active || at >= nextHandAt && dealable() >= 2)) {
            if (!blind.active) {
              prepareSeats(at);
              const roster = blindRoster();
              if (roster.filter((r) => r.person).length >= 2) { blind.begin(at, roster); changed = true; }
            }
            if (blind.active) {
              if (blind.step(at)) { changed = true; nextHandAt = at + FIRST_DEAL_MS; continue; }
              if (!blind.ready) break;
              startHand(at, "blind");
              changed = true;
              afterChange(at);
              continue;
            }
          }
          // The next hand's deal is proved first when two or more people would be dealt in (`beginProof`).
          if (!blind && !proof && at >= nextHandAt - PROOF_LEAD && dealable() >= 2) { beginProof(at); changed = true; }
          if (advanceProof(at)) changed = true;
          if (at < nextHandAt || proof && proof.phase !== "done") break;
          startHand(at);
          changed = true;
          afterChange(at);
          continue;
        }
        if (blind && blind.active && blind.step(at)) { changed = true; afterChange(at); continue; }
        syncTurn(at);
        if (turn.seat < 0 || at < turn.dueAt) break;
        if (!play(at)) continue;
        changed = true;
        afterChange(at);
      }
      // Moved with nobody here (an alarm): the pause a return shifts by is from now, not from when the last page left.
      if (changed && !connected) pausedAt = at;
      return changed;
    },
    running: () => connected > 0,
    nextTickIn(at) {
      let due = rules.playing ? turn.seat >= 0 ? turn.dueAt : at + TICK_MS : nextHandAt || at + FIRST_DEAL_MS;
      if (blind && blind.active) due = Math.min(due, at + TICK_MS);
      if (!rules.playing && proof && proof.phase !== "done") due = Math.min(due, proof.phase === "commit" ? proof.commitEnd : proof.revealEnd);
      else if (!rules.playing && !proof && nextHandAt) due = Math.min(due, nextHandAt - PROOF_LEAD);
      return Math.max(1, due - at);
    },
    stateFor,
    state: () => stateFor(null),
    motion: () => false,
    /** When a hand a person is dealt into next comes due while nobody follows the table (the host's alarm), else 0. */
    wakeAt(at) {
      if (connected || !peopleInHand()) return 0;
      syncTurn(at);
      return turn.seat >= 0 ? Math.max(turn.dueAt, 1) : at;
    },
    /** The table's record while a person is seated (null otherwise): enough to carry on the same hand after a restart. */
    save() {
      if (![...people.values()].some((q) => seatOf(q) >= 0)) return null;
      return { v: 1, rules: rules.dump(), people: [...people.values()].map((q) => PERSON.map((k) => q[k])), turn: { ...turn }, nextHandAt, live, pausedAt, shown: shown.dump(),
        // The proof's private parts (layout, salts, seeds) are kept only while their hand needs them, for recovery.
        proof, dealt, record, lastHand, misdealAt, misdealReason, lastMisdeal, blind: blind ? blind.dump() : null };
    },
    restore(data, at) {
      if (!data || data.v !== 1) return;
      rules.load(data.rules);
      people.clear();
      for (const row of data.people) {
        const q = Object.fromEntries(PERSON.map((k, i) => [k, row[i]]));
        // Every socket went with the old object: whoever was here is away from now, until their page joins again.
        if (q.connected) q.awayAt = at;
        q.connected = false;
        q.seedPause |= 0; q.seedMisses |= 0;
        people.set(q.id, q);
      }
      Object.assign(turn, data.turn);
      if (data.shown) shown.load(data.shown);
      nextHandAt = data.nextHandAt; live = data.live; pausedAt = data.pausedAt || at;
      proof = data.proof || null; dealt = data.dealt || null; record = data.record || null; lastHand = data.lastHand || "";
      misdealAt = data.misdealAt || 0; misdealReason = data.misdealReason || "";
      lastMisdeal = data.lastMisdeal || null;
      if (blind) blind.load(data.blind || null, at);
      // A blind hand not yet dealt is set up again with the pages that come back.
      // Every page went with the old object: a proof under way starts over with them.
      if (proof && proof.phase !== "done") proof = null;
    },
    /** Messages for particular pages, as [[account ids], message] (a blind table's events, game-host.js `outbox`). */
    outbox() {
      const out = blindOut.splice(0);
      if (blind) for (const [seats, msg] of blind.outbox()) {
        const ids = [];
        for (const seat of seats) { const st = rules.snapshot(null).seats[seat], q = st ? personAt(st.id) : null; if (q && q.connected) ids.push(q.id); }
        if (ids.length) out.push([ids, msg]);
        const observers = [...watchers, ...[...people.values()].filter(q => q.connected && !ids.includes(q.id)).map(q => q.id)];
        if (observers.length) out.push([observers, publicBlind(msg)]);
      }
      return out;
    },
    /** The kept records written or dropped since the last call, as [key, value or null] pairs (game-host.js `kept`). */
    keptWrites: () => keptOut.splice(0),
    /** A record too old to resume (game-host.js): a hand it had dealt verifiably is void, and the log opens its whole
     * deck, so nobody has to trust that it was not thrown away for how it would have run. */
    voided(data, at) {
      if (data && data.blind && blind) {
        const fresh = rules.dump();
        rules.load(data.rules); blind.load(data.blind, at); blind.expire(at); rules.load(fresh);
        return;
      }
      if (!data || !data.dealt || !data.record) return;
      const d = data.dealt;
      lastMisdeal = data.lastMisdeal || null;
      misdeal(at, "restored-stale", "after-deal", [], { ...data.record, at,
        openings: d.perm.map((position, slot) => ({ slot, position, card: d.lay.cards[position], salt: d.lay.salts[position] })) });
    },
    /** The accounts' records changed since the last call, as [account id, record] pairs (game-host.js writes them). */
    accountWrites() {
      const out = [...writes];
      writes.clear();
      return out;
    },
    /** Drops an account (DELETE /api/me): its seat at once between hands, else at the next hand's start, its turns
     * checked or folded meanwhile, and nothing more written for it. True when the table changed. */
    forget(id, at) {
      writes.delete(id);
      const q = people.get(id);
      if (!q) return false;
      q.forgotten = true; q.pending = NONE;
      if (seatOf(q) < 0) { people.delete(id); return false; }
      if (!rules.playing && !(blind && blind.active)) { standUp(q); people.delete(id); return true; }
      if (turn.id === q.seatId) turn.dueAt = at;
      return true;
    },
    /** The table's public summary for the lobby: who sits where with what, the pot and the phase; never a card in hand. */
    summary(at) {
      const s = rules.snapshot(null);
      let seated = 0, free = 0;
      const seats = s.seats.map((x) => {
        if (!x) { free++; return null; }
        if (!x.bot) seated++;
        return { name: x.name, bot: x.bot, stack: x.stack, roundBet: x.roundBet, totalBet: x.totalBet, inHand: x.inHand, folded: x.folded };
      });
      return { v: 1, table: index, hand: s.hand, phase: s.phase, pot: s.pot, board: s.board, seats, people: seated, free, watching: connected, at };
    },
    /** What the Inspector shows of a table: never a card. */
    inspect() {
      const s = rules.snapshot(null);
      return { hand: s.hand, phase: s.phase, people: s.seats.filter((x) => x && !x.bot).length, npcs: s.seats.filter((x) => x && x.bot).length, watching: connected,
        // Misdeals and void hands in the last day: an unusual rate is the owner's to look into.
        misdeals: misdealTimes.length, proving: proof ? proof.phase : null };
    },
    debug: { rules, people, turn, get proof() { return proof; }, get record() { return record; }, misdeal, get blind() { return blind; }, blindDrop }
  };
};

export const poker = {
  id: "poker", code: 3, version: 1, venues: VENUES, tickMs: TICK_MS, stateEvery: 40,
  // Anyone may watch (a signed-out page follows as a watcher); the host keeps a record for each account (`accounts`);
  // the Worker serves the tables' summaries for the lobby (`lobby`, game-summaries.js).
  // `durable`: the host writes the game's record and the accounts' records together, confirmed before the state goes out.
  watchers: true, accounts: true, lobby: true, durable: true,
  // Kept records (game-host.js `kept`), each prefix swept that long after the moment in its key.
  kept: { "hand:": HAND_KEEP_MS, "misdeal:": MISDEAL_KEEP_MS },
  keptLimits: { "hand:": HANDS_KEPT, "misdeal:": MISDEALS_KEPT },
  // At most 24 watchers a table; the other sockets are signed-in players', and a player takes a watcher's place.
  // A blind table's shuffle transcript is a few hundred KB (260 proved switches); every other message is short.
  limits: { sockets: 48, watchers: 24, chars: 400000 },
  buckets: { poker: { rate: 4, burst: 8 } },
  bucketOf: () => "poker",
  parse, create
};
