// Blind dealing at an opt-in hosted table (#974; docs/poker-blind-deal.md), so the table never sees a hidden card. The
// encrypted-deck protocol of src/js/poker-crypto.js (docs/poker-protocol.md), run by a table's Durable Object
// (worker/src/games/poker.js) as relay and as the player for its NPC seats:
//
//   keys     every seat in the hand has a fresh P-256 hand key: each person's page sends its public key with a proof of
//            possession (`bl-key`); the table makes its NPCs' own. The aggregate key gives the starting deck.
//   shuffle  each person in seat order re-encrypts and permutes the deck with a proof (`bl-shuffle`). NPCs do not
//            shuffle: one honest shuffle makes the deck uniform, and the people seated each shuffle. The table derives
//            each deck from the transcript without checking its proofs (`applyShuffle`): checking costs seconds of CPU.
//   ack      every person's page checks every shuffle and acknowledges the final deck's digest (`bl-ack`), or names one
//            that fails (`bl-bad`), which the table then checks itself: whoever is wrong stands, and the hand is a misdeal.
//   deal     the rules deal positions (`start("blind")`). For each hole position every key holder but its owner sends a
//            proved decryption share (`bl-shares`); an owner opens their own cards with their own share, which never
//            leaves them. The table opens its NPCs' cards the same way and teaches the rules them (`learn`).
//   streets  each board position needs every holder's share before anyone acts on it; at a showdown each contender's
//            owner sends the shares for their own two cards. Folded and mucked hands, burns and undealt cards are
//            never opened. The table checks every share it relays (shareValid, a few ms).
//
// N-of-N: a holder who never answers within its window cancels the hand and refunds it (a misdeal, logged), and is
// stood up so the next hand goes on without them. The escrow that would let a hand survive a player leaving (#974's
// layers) is a later step. Every proof check here is async (Web Crypto), so the work is queued and the table hears
// each result through `changed`.
import "../../../src/js/poker-crypto.js";

const C = globalThis.BL.pokerCrypto;
export const BLIND_PROTOCOL = "ooga-poker-hosted-blind-v1";
// Windows, ms: a page's key, a page's shuffle (a phone takes many seconds), every page's checks and acknowledgment, a
// round of card shares.
export const KEY_MS = 20000, SHUFFLE_MS = 90000, ACK_MS = 120000, SHARE_MS = 30000;
const HEX64 = /^[0-9a-f]{64}$/, POINT = /^04[0-9a-f]{128}$/;

/** A page's blind message as the table reads it, or null. Shapes only; every proof is checked where it is used. */
export const parseBlind = (m) => {
  if (!HEX64.test(m.n)) return null;
  if (m.t === "bl-key") return POINT.test(m.key) && Array.isArray(m.proof) && m.proof.length === 2 ? { t: m.t, n: m.n, key: m.key, proof: m.proof } : null;
  if (m.t === "bl-shuffle") return Array.isArray(m.gates) ? { t: m.t, n: m.n, gates: m.gates } : null;
  if (m.t === "bl-ack") return HEX64.test(m.root) ? { t: m.t, n: m.n, root: m.root } : null;
  if (m.t === "bl-bad") return Number.isInteger(m.seat) ? { t: m.t, n: m.n, seat: m.seat } : null;
  if (m.t === "bl-shares") return Array.isArray(m.shares) && m.shares.length <= 26 ? { t: m.t, n: m.n, shares: m.shares } : null;
  return null;
};

/**
 * One table's blind dealing. `rules` is the table's (poker-rules.js), `changed()` tells the table something moved
 * outside a call it made (a queued check finished), `misdeal(at, reason, seats)` logs one, `stand(seat)` stands a
 * person up at the next hand.
 */
export const createBlind = ({ table, rules, changed, misdeal, stand }) => {
  // The hand being set up or played blind: its context, roster ([seat, person]), keys by seat, the NPCs' players, the
  // deck, the shufflers left, the acknowledgments, every share by seat and position, what each holder owes now, the
  // window's end, and the events the pages replay (`events`, the shuffles among them only while the deck is agreed).
  let hand = null, queue = Promise.resolve(), out = [];
  const events = () => hand ? hand.events : [];
  const emit = (e, to = null) => {
    if (!hand) return;
    hand.events.push(e);
    out.push([to || hand.roster.filter(([, person]) => person).map(([seat]) => seat), { t: "blind", n: hand.context.nonce, e: [e] }]);
  };
  const run = (job) => { queue = queue.then(job).catch(() => {}).then(() => changed()); return queue; };
  const people = () => hand.roster.filter(([, person]) => person).map(([seat]) => seat);
  const holders = () => hand.roster.map(([seat]) => seat);
  const shareContext = (seat, index) => [hand.context, "card", seat, index];

  const cancel = (at, reason, blame) => {
    if (!hand) return;
    const dealt = hand.phase === "play";
    emit({ k: "cancel", reason, seats: blame });
    misdeal(at, reason, dealt ? "after-deal" : "before-deal", blame);
    for (const seat of blame) stand(seat);
    if (dealt && rules.playing) rules.abort();
    hand = null;
  };

  const begin = (at, roster) => {
    const nonce = C.nonce();
    const context = { protocol: BLIND_PROTOCOL, table, nonce, roster: roster.map(({ seat, person }) => [seat, person]) };
    const npcs = new Map();
    for (const r of roster) if (!r.person) npcs.set(r.seat, C.player());
    hand = { context, roster: context.roster, phase: "keys", until: at + KEY_MS, keys: new Map(), npcs, deck: null, initial: null,
      shufflers: [], shuffleAt: 0, root: "", acks: new Set(), shares: new Map(), owes: new Map(), events: [] };
    emit({ k: "start", context });
    for (const [seat, p] of npcs) { hand.keys.set(seat, p.publicKey); emit({ k: "key", seat, key: p.publicKey, npc: true }); }
  };

  // Every key in: the aggregate and the starting deck; then each person shuffles in seat order.
  const keysDone = (at) => {
    const keys = holders().map((seat) => hand.keys.get(seat));
    const joint = C.aggregate(keys);
    hand.deck = C.initialDeck(joint); hand.initial = hand.deck; hand.aggregate = joint;
    hand.shufflers = people(); hand.shuffleAt = 0; hand.phase = "shuffle"; hand.until = at + SHUFFLE_MS;
  };

  // What each holder owes now: hole positions (from everyone but the owner) until the hand's own cards are open to their
  // owners, then every unopened board position (from everyone), then at a showdown each contender's own two (from them).
  const owed = () => {
    const plan = rules.plan(), owner = new Map(), need = new Map();
    for (const [seat] of hand.roster) need.set(seat, []);
    plan.holes.forEach((h, seat) => { if (h) for (const p of h.positions) owner.set(p, seat); });
    const has = (seat, p) => hand.shares.get(seat)?.has(p);
    for (const [p, o] of owner) for (const seat of holders()) if (seat !== o && !has(seat, p)) need.get(seat).push(p);
    const snap = rules.snapshot(null);
    plan.board.forEach((p, k) => { if (snap.board[k] === null) for (const seat of holders()) if (!has(seat, p)) need.get(seat).push(p); });
    if (plan.reveal) plan.holes.forEach((h, seat) => { if (h && !h.folded) for (const p of h.positions) if (!has(seat, p)) need.get(seat).push(p); });
    return need;
  };
  const sharesOf = (p) => holders().map((seat) => hand.shares.get(seat)?.get(p)).filter(Boolean);
  const complete = (p) => sharesOf(p).length === holders().length;

  // After any share or any move at the table: the NPCs' shares made, the NPCs' own cards learned, the public cards
  // opened, a showdown resolved; then what is still owed and its window.
  const settle = async (at) => {
    for (let guard = 0; guard < 8 && hand && hand.phase === "play"; guard++) {
      const need = owed();
      let moved = false;
      for (const [seat, p] of hand.npcs) {
        const list = need.get(seat);
        if (!list.length) continue;
        const map = hand.shares.get(seat) || new Map();
        const made = [];
        for (const i of list) { const proof = await p.share(hand.deck[i], shareContext(seat, i)); map.set(i, proof); made.push([i, proof]); }
        hand.shares.set(seat, map);
        emit({ k: "shares", seat, shares: made });
        moved = true;
      }
      if (moved) continue;
      const plan = rules.plan(), snap = rules.snapshot(null);
      // An NPC's own cards, once everyone else's shares for them are in: its key opens them, for the table alone.
      const learn = [];
      plan.holes.forEach((h, seat) => {
        const p = hand.npcs.get(seat);
        if (!h || !p) return;
        for (const i of h.positions) {
          const others = holders().filter((s) => s !== seat).map((s) => hand.shares.get(s)?.get(i));
          if (others.every(Boolean) && !hand.learned.has(i)) { learn.push([i, p.open(hand.deck[i], others)]); hand.learned.add(i); }
        }
      });
      if (learn.length) { rules.learn(learn); continue; }
      const opens = [];
      plan.board.forEach((i, k) => { if (snap.board[k] === null && complete(i)) opens.push([i, C.openPublic(hand.deck[i], sharesOf(i))]); });
      if (plan.reveal) plan.holes.forEach((h) => { if (h && !h.folded) for (const i of h.positions) if (complete(i) && !rules.known(i)) opens.push([i, C.openPublic(hand.deck[i], sharesOf(i))]); });
      if (opens.length) { rules.open(opens); emit({ k: "open", cards: opens }); continue; }
      if (plan.reveal && plan.holes.every((h) => !h || h.folded || h.positions.every((i) => rules.known(i)))) { rules.resolve(); continue; }
      break;
    }
    if (!hand || hand.phase !== "play") return;
    if (!rules.playing && rules.snapshot(null).phase === "showdown") { hand = null; return; }
    const pending = [...owed()].some(([, list]) => list.length);
    if (pending && !hand.waiting) hand.until = at + SHARE_MS;
    hand.waiting = pending;
  };

  const onMessage = async (seat, m, at) => {
    if (!hand || m.n !== hand.context.nonce || !hand.roster.some(([s, person]) => s === seat && person)) return;
    if (m.t === "bl-key") {
      if (hand.phase !== "keys" || hand.keys.has(seat)) return;
      if ([...hand.keys.values()].includes(m.key) || !await C.signatureValid(m.key, "hand-key", [hand.context, seat], m.proof)) return;
      if (!hand || hand.phase !== "keys") return;
      hand.keys.set(seat, m.key);
      emit({ k: "key", seat, key: m.key, proof: m.proof });
      if (hand.keys.size === hand.roster.length) keysDone(at);
      return;
    }
    if (m.t === "bl-shuffle") {
      if (hand.phase !== "shuffle" || hand.shufflers[hand.shuffleAt] !== seat) return;
      let next;
      try { next = await C.applyShuffle(hand.deck, { gates: m.gates }); } catch { cancel(at, "blind-proof", [seat]); return; }
      if (!hand) return;
      emit({ k: "shuffle", seat, at: hand.shuffleAt, gates: m.gates });
      hand.deck = next; hand.shuffleAt++;
      if (hand.shuffleAt < hand.shufflers.length) { hand.until = at + SHUFFLE_MS; return; }
      hand.root = await C.digest(hand.deck);
      if (!hand) return;
      hand.phase = "ack"; hand.until = at + ACK_MS;
      emit({ k: "deck", root: hand.root });
      return;
    }
    if (m.t === "bl-ack") {
      if (hand.phase !== "ack" || m.root !== hand.root) return;
      hand.acks.add(seat);
      if (hand.acks.size === people().length) { hand.phase = "ready"; hand.events = hand.events.filter((e) => e.k !== "shuffle"); emit({ k: "agreed", deck: hand.deck }); }
      return;
    }
    if (m.t === "bl-bad") {
      if (hand.phase !== "ack") return;
      // A page says a shuffle fails its proof: the table checks that one itself, and whoever is wrong stands.
      const e = hand.events.find((x) => x.k === "shuffle" && x.seat === m.seat);
      if (!e) { cancel(at, "blind-proof", [seat]); return; }
      const input = await deckBefore(e.at);
      const ok = await C.verifyShuffle(input, hand.aggregate, [hand.context, "shuffle", e.at, await C.digest(input)], { gates: e.gates }).then(() => true, () => false);
      if (hand) cancel(at, "blind-proof", [ok ? seat : m.seat]);
      return;
    }
    if (m.t === "bl-shares") {
      if (hand.phase !== "play") return;
      const need = owed().get(seat) || [], map = hand.shares.get(seat) || new Map(), took = [];
      for (const entry of m.shares) {
        if (!Array.isArray(entry) || entry.length !== 2) return;
        const [i, proof] = entry;
        if (!need.includes(i) || map.has(i)) return;
        if (!await C.shareValid(hand.keys.get(seat), hand.deck[i], shareContext(seat, i), proof)) { cancel(at, "blind-proof", [seat]); return; }
        took.push([i, proof]);
      }
      if (!hand || hand.phase !== "play") return;
      for (const [i, proof] of took) map.set(i, proof);
      hand.shares.set(seat, map);
      emit({ k: "shares", seat, shares: took });
      await settle(at);
    }
  };
  // The deck as it stood before the k-th shuffle, from the starting deck and the shuffles before it.
  const deckBefore = async (k) => {
    let deck = hand.initial;
    for (const e of hand.events) if (e.k === "shuffle" && e.at < k) deck = await C.applyShuffle(deck, { gates: e.gates });
    return deck;
  };

  return {
    get active() { return !!hand; },
    get ready() { return !!hand && hand.phase === "ready"; },
    /** True while the hand waits on card shares: no turn's clock runs and nobody acts. */
    get waiting() { return !!hand && (hand.phase !== "play" || [...owed().values()].some((list) => list.length)); },
    get phase() { return hand ? hand.phase : ""; },
    begin,
    /** The rules have dealt the positions: ask for the hole shares. */
    dealt(at) { if (!hand) return; hand.phase = "play"; hand.learned = new Set(); hand.waiting = true; hand.until = at + SHARE_MS; run(() => settle(at)); },
    /** The table moved (an act, a street): ask for what is now owed. */
    moved(at) { if (hand && hand.phase === "play") run(() => settle(at)); },
    message(seat, m, at) { run(() => onMessage(seat, m, at)); },
    /** Windows run out: the hand is a misdeal, blaming whoever had not answered. True when it ended one. */
    step(at) {
      if (!hand || at < hand.until) return false;
      let blame = [];
      if (hand.phase === "keys") blame = people().filter((s) => !hand.keys.has(s));
      else if (hand.phase === "shuffle") blame = [hand.shufflers[hand.shuffleAt]];
      else if (hand.phase === "ack") blame = people().filter((s) => !hand.acks.has(s));
      else if (hand.phase === "play" && hand.waiting) blame = [...owed()].filter(([s, list]) => list.length && !hand.npcs.has(s)).map(([s]) => s);
      else return false;
      cancel(at, "blind-missing", blame);
      return true;
    },
    /** A person's view: the phase, the roster, the window's end, and what they owe now. */
    view(seat) {
      if (!hand) return null;
      const need = hand.phase === "play" ? owed().get(seat) || [] : [];
      const holes = hand.phase === "play" ? rules.plan().holes[seat] : null;
      return { n: hand.context.nonce, phase: hand.phase, until: hand.until, shuffler: hand.phase === "shuffle" ? hand.shufflers[hand.shuffleAt] : -1, root: hand.root, owe: need,
        mine: holes ? holes.positions.slice() : null };
    },
    /** Every event of the hand so far, for a page that joins or comes back. */
    history: () => ({ t: "blind", n: hand ? hand.context.nonce : "", e: events().slice(), full: true }),
    /** Messages for the host to send: [[seats], message]. */
    outbox: () => out.splice(0),
    end() { hand = null; },
    // For a restart: a hand not yet dealt is simply set up again; one being played keeps its deck, keys and shares
    // (and the NPCs' keys, the table's own) so it carries on.
    dump() {
      if (!hand || hand.phase !== "play") return null;
      return { context: hand.context, keys: [...hand.keys], npcs: [...hand.npcs].map(([s, p]) => [s, p.checkpoint()]), deck: hand.deck, root: hand.root,
        shares: [...hand.shares].map(([s, m]) => [s, [...m]]), learned: [...hand.learned], until: hand.until, waiting: hand.waiting,
        events: hand.events.filter((e) => e.k !== "shuffle") };
    },
    load(d) {
      if (!d) { hand = null; return; }
      hand = { context: d.context, roster: d.context.roster, phase: "play", until: d.until, keys: new Map(d.keys), npcs: new Map(d.npcs.map(([s, k]) => [s, C.player(k)])),
        deck: d.deck, root: d.root, acks: new Set(), shares: new Map(d.shares.map(([s, m]) => [s, new Map(m)])), learned: new Set(d.learned), waiting: d.waiting, events: d.events };
    },
    debug: { get hand() { return hand; }, settled: () => queue }
  };
};
