// Blind dealing at an opt-in hosted table (#974; docs/poker-blind-deal.md), so the table never sees a person's hidden
// card, and a person who leaves never cancels the hand. The encrypted deck of src/js/poker-crypto.js with the board-key
// escrow of src/js/poker-escrow.js, run by a table's Durable Object (worker/src/games/poker.js) as relay and as the player
// for its NPC seats. Experimental and unaudited.
//
// Setting a hand up, before any card or chip moves. A person who stops answering, or is caught cheating, sits that hand
// out and it starts again without them: nothing to refund, nothing learned. Seats are frozen meanwhile (poker.js), and
// the deal is fixed when it begins.
//   keys     each seat's hand key X, board key B and encryption key E, each with a proof of possession over the hand
//            and seat, and all three signed by the person's device identity (`bl-key`; poker-identity.js); the table
//            makes its NPCs' and proves them the same way. Every page checks every key's proofs and identity before it
//            builds on them, so no key can be chosen to cancel the others out, and pins each player's identity.
//   shuffle  each person in seat order re-encrypts and permutes the deck with a proof (`bl-shuffle`); NPCs never shuffle.
//            The table derives each deck without checking its proofs (`applyShuffle`); a page that finds a switch that
//            fails names it (`bl-bad`), and the table checks that one switch: whoever is wrong is dropped.
//   ack      each page checks every shuffle and signs the deck's digest with the deal it worked out itself from the public
//            table (`bl-ack`; poker-rules.js `dealIn`).
//   escrow   once every page has signed the same deck and deal: each sends the commitments to its board key's split, the
//            table's piece and each other person's piece sealed to them (`bl-escrow`).
//   check    each page opens its pieces and checks them (`bl-check`), within the window. A piece that fails comes with
//            the holder's proof of the secret it shares with the dealer, so the table opens it itself: a bad piece drops
//            the dealer, a good one the complainer. No piece is ever shown to anyone else.
//   bundle   each sends its share of every other seat's hole cards and its conversion of the five board cards to its
//            board key (`bl-bundle`). The table checks them and holds them all until the deal, after the blinds are
//            posted: nobody can see their own cards and then walk away from a hand for free.
// Playing it: board cards open with every seat's board-key share (`bl-bshares`; a folded seat's all five at once). Nobody
// acts while one is owed. A person who has gone (page closed past GONE_MS, or silent past a share's window: `gone`, said
// publicly) is stood in for by the escrow: the table's piece and any `threshold` of the other people's (`bl-partials`).
// A holder who withholds a partial past its window is gone too. At a showdown each contender's own cards (`bl-own`) are
// held until every contender has shown or the window closes, so nobody sees the others' before showing their own; a gone
// contender is shown through the escrow if they converted their hand when they went all in (`bl-allin`), else mucked.
// Too few holders left, or a hand running past HAND_MAX_MS, and the cards can no longer be opened: never a refund while
// anyone in the hand is still here (`rules.forfeit`), so leaving can never undo a losing hand.
import "../../../src/js/poker-crypto.js";
import "../../../src/js/poker-escrow.js";
import "../../../src/js/poker-rules.js";
import "../../../src/js/poker-proof.js";
import "../../../src/js/poker-identity.js";

const C = globalThis.BL.pokerCrypto, E = globalThis.BL.pokerEscrow, R = globalThis.BL.pokerRules, I = globalThis.BL.pokerIdentity;
export const BLIND_PROTOCOL = "ooga-poker-hosted-blind-v4";
// Windows, ms: a page's keys, a page's shuffle (a phone takes many seconds), the checks of every shuffle (ACK_MS and
// ACK_EACH_MS a shuffle), the escrow, the pieces' check, the bundle; a share during play before its holder counts as gone,
// a closed page's grace, the grace after the table restarts, and the longest a hand may run once dealt.
export const KEY_MS = 20000, SHUFFLE_MS = 90000, ACK_MS = 40000, ACK_EACH_MS = 25000, ESCROW_MS = 30000, CHECK_MS = 30000, BUNDLE_MS = 30000;
export const SHARE_MS = 20000, GONE_MS = 8000, RESTORE_GRACE_MS = 60000, HAND_MAX_MS = 20 * 60000;
const HEX64 = /^[0-9a-f]{64}$/, POINT = /^04[0-9a-f]{128}$/;
const isProof = (p) => Array.isArray(p) && p.length === 3 && POINT.test(p[0]) && HEX64.test(p[1]) && HEX64.test(p[2]);
const isSig = (p) => Array.isArray(p) && p.length === 2 && POINT.test(p[0]) && HEX64.test(p[1]);
const pairs = (list, ok) => Array.isArray(list) && list.length <= 64 && list.every((e) => Array.isArray(e) && e.length === 2 && Number.isInteger(e[0]) && e[0] >= 0 && e[0] < 52 && ok(e[1]));

/** A page's blind message as the table reads it, or null. Shapes only; every proof is checked where it is used. */
export const parseBlind = (m) => {
  if (!HEX64.test(m.n)) return null;
  const t = m.t;
  if (t === "bl-key") return POINT.test(m.x) && POINT.test(m.b) && POINT.test(m.e) && isSig(m.px) && isSig(m.pb) && POINT.test(m.id) && /^[0-9a-f]{128}$/.test(m.ids)
    ? { t, n: m.n, x: m.x, b: m.b, e: m.e, px: m.px, pb: m.pb, id: m.id, ids: m.ids } : null;
  if (t === "bl-shuffle") return Array.isArray(m.gates) ? { t, n: m.n, gates: m.gates } : null;
  if (t === "bl-ack") return HEX64.test(m.root) && Number.isInteger(m.dealer) && Array.isArray(m.inHand) && m.inHand.length === R.SEATS && isSig(m.sig) ? { t, n: m.n, root: m.root, dealer: m.dealer, inHand: m.inHand.map(Boolean), sig: m.sig } : null;
  if (t === "bl-bad") return Number.isInteger(m.seat) && Number.isInteger(m.gate) ? { t, n: m.n, seat: m.seat, gate: m.gate } : null;
  if (t === "bl-escrow") {
    if (!Array.isArray(m.commitments) || m.commitments.length > 9 || !m.commitments.every((c) => POINT.test(c))) return null;
    if (!HEX64.test(m.server) || !POINT.test(m.serverPublic) || !Array.isArray(m.sealed) || m.sealed.length > 9 || !m.sealed.every((x) => Array.isArray(x) && x.length === 2 && Number.isInteger(x[0]) && Array.isArray(x[1]) && x[1].length === 2 && x[1].every((v) => typeof v === "string" && v.length <= 200))) return null;
    return { t, n: m.n, commitments: m.commitments, server: m.server, serverPublic: m.serverPublic, sealed: m.sealed };
  }
  if (t === "bl-check") return Array.isArray(m.bad) && m.bad.length <= 8 && m.bad.every((x) => Array.isArray(x) && x.length === 2 && Number.isInteger(x[0]) && isProof(x[1])) ? { t, n: m.n, bad: m.bad } : null;
  if (t === "bl-bundle") return pairs(m.holes, isProof) && pairs(m.conv, isProof) ? { t, n: m.n, holes: m.holes, conv: m.conv } : null;
  if (t === "bl-bshares" || t === "bl-own" || t === "bl-allin") return pairs(m.shares, isProof) ? { t, n: m.n, shares: m.shares } : null;
  if (t === "bl-partials") return Array.isArray(m.partials) && m.partials.length <= 64 && m.partials.every((e) => Array.isArray(e) && e.length === 3 && Number.isInteger(e[0]) && Number.isInteger(e[1]) && isProof(e[2])) ? { t, n: m.n, partials: m.partials } : null;
  return null;
};

/**
 * One table's blind dealing. `rules` is the table's (poker-rules.js); `changed()` tells the table something moved outside
 * a call it made (a queued check finished); `misdeal(at, reason, stage, seats)` logs a refund; `drop(seat)` sits a person
 * out of the hand being set up; `away(seat)` says since when a person's page has been closed, or null; `who(seat)` is the
 * login of the person at a seat, as their own socket says.
 */
export const createBlind = ({ table, rules, changed, misdeal, drop, away, who = () => "" }) => {
  let hand = null, queue = Promise.resolve();
  const out = [];
  const people = () => hand.roster.filter(([, person]) => person).map(([seat]) => seat);
  const holders = () => hand.roster.map(([seat]) => seat);
  const isPerson = (seat) => hand.roster.some(([s, person]) => s === seat && person);
  const ctx = (kind, ...rest) => [hand.context, kind, ...rest];
  const mapOf = (store, seat) => { let m = store.get(seat); if (!m) store.set(seat, m = new Map()); return m; };
  const emit = (e) => {
    if (!hand) return;
    hand.events.push(e);
    out.push([people(), { t: "blind", n: hand.context.nonce, e: [e] }]);
  };
  const run = (job) => { queue = queue.then(job).catch(() => {}).then(() => changed()); return queue; };

  // Setting up again without `without` (sat out of this hand): nothing was dealt, so nothing is refunded or logged. Too
  // few people left, and the next hand is dealt as the table deals any other.
  const restart = (at, without) => {
    for (const seat of without) drop(seat);
    const roster = hand.roster.filter(([seat]) => !without.includes(seat)).map(([seat, person]) => ({ seat, person }));
    emit({ k: "restart", seats: without });
    hand = null;
    if (roster.filter((r) => r.person).length >= 2) begin(at, roster);
  };
  // The cards can no longer be opened (too few holders left, or the hand ran too long): never a refund while anyone in
  // the hand is still here (`rules.forfeit`), so leaving together never undoes a losing hand. Nobody left, a refund.
  const outage = (at, seats) => {
    const snap = rules.snapshot(null), here = [];
    snap.seats.forEach((s, seat) => { if (s && s.inHand && !s.folded && !hand.gone.has(seat)) here.push(s.id); });
    emit({ k: "outage", seats });
    if (here.length) rules.forfeit(here);
    else { misdeal(at, "blind-missing", "after-deal", seats); if (rules.playing) rules.abort(); }
    hand = null;
  };

  // The deal the table will make, worked out from the public table as each page does (poker-rules.js `dealIn`).
  const expectedDeal = () => {
    const s = rules.snapshot(null), d = R.dealIn(s.seats, s.dealer), pos = R.dealPositions(d.dealer, d.inHand);
    return { dealer: d.dealer, inHand: d.inHand, holes: pos.holes, board: pos.board };
  };
  const sameDeal = (a, b) => a.dealer === b.dealer && a.inHand.every((v, i) => v === b.inHand[i]);

  const begin = (at, roster) => {
    const nonce = C.nonce();
    const context = { protocol: BLIND_PROTOCOL, table, nonce, roster: roster.map(({ seat, person }) => [seat, person]) };
    hand = { context, roster: context.roster, phase: "keys", until: at + KEY_MS, keys: new Map(), npcs: new Map(), deck: null, initial: null,
      shufflers: [], shuffleAt: 0, root: "", acks: new Map(), deal: expectedDeal(), plan: null, bundles: new Set(), held: [], escrow: new Map(), server: new Map(),
      checks: new Set(), xs: new Map(), conv: new Map(), bs: new Map(), partials: new Map(), since: new Map(), gone: new Set(), learned: new Set(), owns: [],
      waiting: false, dealtAt: 0, graceUntil: 0, revealUntil: 0, events: [] };
    emit({ k: "start", context });
    // The NPCs' keys, proved as a person's are, so no page has to take the table's word for them.
    const h0 = hand;
    for (const r of roster) if (!r.person) {
      const x = C.player(), b = C.player();
      hand.npcs.set(r.seat, { x, b, xHex: x.checkpoint(), bHex: b.checkpoint() });
      hand.keys.set(r.seat, { x: x.publicKey, b: b.publicKey, e: "" });
    }
    run(async () => {
      for (const [seat, n] of h0.npcs) {
        const px = await n.x.sign("hand-key", [h0.context, seat, n.b.publicKey, ""]), pb = await n.b.sign("board-key", [h0.context, seat]);
        if (hand !== h0) return;
        emit({ k: "key", seat, x: n.x.publicKey, b: n.b.publicKey, e: "", px, pb, npc: true });
      }
    });
  };

  const keysDone = (at) => {
    const joint = C.aggregate(holders().map((seat) => hand.keys.get(seat).x));
    hand.deck = C.initialDeck(joint); hand.initial = hand.deck; hand.aggregate = joint;
    hand.shufflers = people(); hand.shuffleAt = 0; hand.phase = "shuffle"; hand.until = at + SHUFFLE_MS;
  };
  const deckBefore = async (k) => {
    let deck = hand.initial;
    for (const e of hand.events) if (e.k === "shuffle" && e.at < k) deck = await C.applyShuffle(deck, { gates: e.gates });
    return deck;
  };

  // The NPCs' part of the bundle, made by the table: their shares of every other seat's hole cards and their conversions.
  const npcBundles = async () => {
    for (const [seat, n] of hand.npcs) {
      const conv = E.keys(n.xHex, n.bHex).convert, xs = mapOf(hand.xs, seat), cv = mapOf(hand.conv, seat);
      for (const [owner, list] of hand.plan.holes) if (owner !== seat) for (const p of list) xs.set(p, await n.x.share(hand.deck[p], ctx("card", seat, p)));
      for (const p of hand.plan.board) cv.set(p, await conv.share(hand.deck[p], ctx("convert", seat, p)));
      hand.held.push({ k: "bundle", seat, holes: [...xs], conv: [...cv], npc: true });
    }
  };

  // A board card under the board keys alone, once every seat's conversion of it is in.
  const boardCard = (p) => { const convs = holders().map((s) => hand.conv.get(s)?.get(p)); return convs.every(Boolean) ? E.converted(hand.deck[p], convs) : null; };
  // A gone all-in contender's own card with everything but their board key's share: (A, B − Σ others' x·A − S).
  const ownCard = (seat, p) => {
    const others = holders().filter((s) => s !== seat).map((s) => hand.xs.get(s)?.get(p)), conv = hand.conv.get(seat)?.get(p);
    return others.every(Boolean) && conv ? E.converted(hand.deck[p], [...others, conv]) : null;
  };
  const allin = (seat) => (hand.plan.holes.get(seat) || []).every((p) => hand.conv.get(seat)?.has(p));
  const contenders = () => { const snap = rules.snapshot(null); return [...hand.plan.holes.keys()].filter((seat) => { const s = snap.seats[seat]; return s && s.inHand && !s.folded; }); };

  // Everything owed now, by seat: the board-key shares for each dealt board card, and at a showdown each contender's own
  // two cards. Seats outside the hand owe nothing.
  const owedNow = () => {
    const need = new Map(holders().map((seat) => [seat, { b: [], own: [] }]));
    const snap = rules.snapshot(null), dealt = hand.plan.board.slice(0, snap.board.length);
    for (const seat of holders()) for (const p of dealt) if (!hand.bs.get(seat)?.has(p)) need.get(seat).b.push(p);
    if (snap.phase === "reveal") for (const seat of contenders()) for (const p of hand.plan.holes.get(seat)) {
      if (!rules.known(p) && !hand.xs.get(seat)?.has(p) && need.has(seat)) need.get(seat).own.push(p);
    }
    return need;
  };
  // What the escrow stands in for now, [dealer, position]: a gone person's owed board shares, and a gone all-in
  // contender's own two cards (through their board key, converted at the all in).
  const escrowed = () => {
    const list = [];
    for (const [seat, need] of owedNow()) if (hand.gone.has(seat)) {
      for (const p of need.b) list.push([seat, p]);
      if (need.own.length && allin(seat)) for (const p of need.own) if (!hand.bs.get(seat)?.has(p)) list.push([seat, p]);
    }
    return list;
  };
  const escrowCard = (dealer, p) => hand.plan.board.includes(p) ? boardCard(p) : ownCard(dealer, p);
  // The people holding pieces of a gone dealer's board key and still here.
  const pieceHolders = (dealer) => people().filter((s) => s !== dealer && !hand.gone.has(s));

  // A board card (`own` -1), or a contender's own card, opened from every seat's share: [position, card], or null.
  const open = (p, own) => {
    if (own < 0) {
      const card = boardCard(p), bsh = holders().map((s) => hand.bs.get(s)?.get(p));
      return card && bsh.every(Boolean) ? [p, C.openPublic(card, bsh)] : null;
    }
    const others = holders().filter((s) => s !== own).map((s) => hand.xs.get(s)?.get(p));
    if (!others.every(Boolean)) return null;
    const mine = hand.xs.get(own)?.get(p);
    if (mine) return [p, C.openPublic(hand.deck[p], [...others, mine])];
    const card = ownCard(own, p), b = hand.bs.get(own)?.get(p);
    return card && b ? [p, C.openPublic(card, [b])] : null;
  };

  // After any share or move: the NPCs' shares and the table's escrow partials made, the NPCs' own cards learned, the
  // public cards opened, the showdown's hands opened together once every contender has shown (or its window closed), a
  // gone contender mucked, a showdown resolved; then what is still owed and its window.
  const settle = async (at) => {
    const h0 = hand;
    for (let guard = 0; guard < 16 && hand === h0 && hand.phase === "play"; guard++) {
      const need = owedNow();
      let moved = false;
      for (const [seat, n] of hand.npcs) {
        const { b, own } = need.get(seat);
        if (!b.length && !own.length) continue;
        const bs = mapOf(hand.bs, seat), xs = mapOf(hand.xs, seat), made = [];
        for (const p of b) { const proof = await n.b.share(boardCard(p), ctx("board", seat, p)); bs.set(p, proof); made.push([p, proof]); }
        const mine = [];
        for (const p of own) { const proof = await n.x.share(hand.deck[p], ctx("card", seat, p)); xs.set(p, proof); mine.push([p, proof]); }
        if (hand !== h0) return;
        if (made.length) emit({ k: "bshares", seat, shares: made });
        if (mine.length) hand.owns.push({ k: "own", seat, shares: mine });
        moved = true;
      }
      if (moved) continue;
      // The escrow: the table's own partial at once, then a gone person's share once enough holders' partials are in.
      for (const [dealer, p] of escrowed()) {
        const key = `${dealer}:${p}`, got = hand.partials.get(key) || new Map();
        if (!hand.since.has(key)) hand.since.set(key, at);
        if (!got.has(-1)) {
          const card = escrowCard(dealer, p);
          if (!card) continue;
          const proof = await C.player(hand.server.get(dealer)).share(card, ctx("escrow", dealer, -1, p));
          if (hand !== h0) return;
          got.set(-1, proof); hand.partials.set(key, got);
          emit({ k: "partials", partials: [[dealer, -1, p, proof]] });
          moved = true;
        }
        const t = E.threshold(people().length), from = [...got].filter(([holder]) => holder >= 0).slice(0, t);
        if (from.length >= t) { mapOf(hand.bs, dealer).set(p, [E.combine(got.get(-1)[0], from.map(([holder, proof]) => [holder, proof[0]]))]); moved = true; }
      }
      if (moved) continue;
      const plan = rules.plan(), snap = rules.snapshot(null), learn = [];
      for (const [seat, n] of hand.npcs) for (const p of hand.plan.holes.get(seat) || []) {
        if (hand.learned.has(p)) continue;
        const others = holders().filter((s) => s !== seat).map((s) => hand.xs.get(s)?.get(p));
        if (others.every(Boolean)) { learn.push([p, n.x.open(hand.deck[p], others)]); hand.learned.add(p); }
      }
      if (learn.length) { rules.learn(learn); continue; }
      const opens = [];
      plan.board.forEach((p, k) => { if (snap.board[k] === null) { const o = open(p, -1); if (o) opens.push(o); } });
      if (plan.reveal) {
        if (!hand.revealUntil) hand.revealUntil = at + SHARE_MS;
        // Every contender's hand opens together: once all who can show have (or the window has closed).
        const ready = at >= hand.revealUntil || contenders().every((seat) => hand.plan.holes.get(seat).every((p) => rules.known(p) || open(p, seat)));
        if (ready) {
          for (const e of hand.owns.splice(0)) emit(e);
          for (const seat of contenders()) for (const p of hand.plan.holes.get(seat)) if (!rules.known(p)) { const o = open(p, seat); if (o) opens.push(o); }
        }
      }
      if (opens.length) { rules.open(opens); emit({ k: "open", cards: opens }); continue; }
      if (plan.reveal && at >= hand.revealUntil) {
        // A contender who has not shown by the window's end (and cannot be shown through the escrow) is mucked: a hand
        // not shown cannot win.
        const muck = contenders().find((seat) => !hand.plan.holes.get(seat).every((p) => rules.known(p)) && !(hand.gone.has(seat) && allin(seat)));
        if (muck !== undefined) { rules.muck(snap.seats[muck].id); emit({ k: "muck", seat: muck }); continue; }
      }
      if (plan.reveal && plan.holes.every((h) => !h || h.folded || h.positions.every((p) => rules.known(p)))) { rules.resolve(); continue; }
      break;
    }
    if (hand !== h0 || !hand || hand.phase !== "play") return;
    if (!rules.playing) { hand = null; return; }
    // Too few holders for a gone dealer, or the hand has run too long: the cards cannot be opened.
    const short = escrowed().filter(([dealer]) => pieceHolders(dealer).length < E.threshold(people().length));
    if (short.length) { outage(at, [...new Set(short.map(([d]) => d))]); return; }
    if (hand.dealtAt && at - hand.dealtAt >= HAND_MAX_MS) { outage(at, [...hand.gone]); return; }
    const pending = waitingNow();
    if (pending && !hand.waiting) hand.until = at + SHARE_MS;
    hand.waiting = pending;
  };
  const waitingNow = () => [...owedNow()].some(([seat, n]) => !hand.gone.has(seat) && (n.b.length || n.own.length)) || escrowed().length > 0;
  // The commitments' constant term with the table's piece makes the board key.
  const sumOk = (es, B) => { try { const { add, decode, same } = C.math; return same(add(decode(es.commitments[0], true), decode(es.serverPublic, true)), decode(B, true)); } catch { return false; } };
  const serverOk = (es) => { try { return C.math.encode(C.math.mul(C.math.G, BigInt("0x" + es.server))) === es.serverPublic; } catch { return false; } };

  const onMessage = async (seat, m, at) => {
    if (!hand || m.n !== hand.context.nonce || !isPerson(seat)) return;
    // Every check below may wait; whatever it finds applies only to the hand it began in.
    const h0 = hand, live = () => hand === h0;
    const keys = hand.keys.get(seat);
    if (m.t === "bl-key") {
      if (hand.phase !== "keys" || keys) return;
      if ([...hand.keys.values()].some((k) => k.x === m.x || k.b === m.b || k.e && k.e === m.e)) return;
      const login = who(seat);
      if (!await C.signatureValid(m.x, "hand-key", [hand.context, seat, m.b, m.e], m.px) || !await C.signatureValid(m.b, "board-key", [hand.context, seat], m.pb)) return;
      if (!await I.verify(m.id, [hand.context, seat, login, m.x, m.b, m.e], m.ids)) return;
      if (!live() || hand.phase !== "keys" || hand.keys.has(seat)) return;
      hand.keys.set(seat, { x: m.x, b: m.b, e: m.e });
      emit({ k: "key", seat, x: m.x, b: m.b, e: m.e, px: m.px, pb: m.pb, login, id: m.id, ids: m.ids });
      if (hand.keys.size === hand.roster.length) keysDone(at);
      return;
    }
    if (m.t === "bl-shuffle") {
      if (hand.phase !== "shuffle" || hand.shufflers[hand.shuffleAt] !== seat) return;
      let next = null;
      try { next = await C.applyShuffle(hand.deck, { gates: m.gates }); } catch { next = null; }
      if (!live() || hand.phase !== "shuffle" || hand.shufflers[hand.shuffleAt] !== seat) return;
      if (!next) { restart(at, [seat]); return; }
      emit({ k: "shuffle", seat, at: hand.shuffleAt, gates: m.gates });
      hand.deck = next; hand.shuffleAt++;
      if (hand.shuffleAt < hand.shufflers.length) { hand.until = at + SHUFFLE_MS; return; }
      const root = await C.digest(hand.deck);
      if (!live()) return;
      // Seats are frozen while a hand is set up, so the deal fixed at the start still stands.
      if (!sameDeal(hand.deal, expectedDeal())) { restart(at, []); return; }
      hand.root = root; hand.phase = "ack"; hand.until = at + ACK_MS + ACK_EACH_MS * hand.shufflers.length;
      emit({ k: "deck", root });
      return;
    }
    if (m.t === "bl-ack") {
      if (hand.phase !== "ack" || m.root !== hand.root || hand.acks.has(seat)) return;
      if (!await C.signatureValid(keys.x, "ack", [hand.context, m.root, m.dealer, m.inHand], m.sig)) return;
      if (!live() || hand.phase !== "ack" || hand.acks.has(seat)) return;
      // Seats are frozen, so every honest page works out the same deal the table fixed: one that signs another is not.
      if (!sameDeal(hand.deal, m)) { restart(at, [seat]); return; }
      hand.acks.set(seat, true);
      emit({ k: "ack", seat, root: m.root, dealer: m.dealer, inHand: m.inHand, sig: m.sig });
      if (hand.acks.size === people().length) {
        hand.plan = { holes: hand.deal.holes, board: hand.deal.board };
        hand.phase = "escrow"; hand.until = at + ESCROW_MS;
        hand.events = hand.events.filter((e) => e.k !== "shuffle");
        emit({ k: "agreed", deck: hand.deck });
      }
      return;
    }
    if (m.t === "bl-bad") {
      // During the shuffles (each shuffler checks those before it) or the acknowledgment: the table checks the one
      // switch named, and whoever is wrong is dropped.
      if (hand.phase !== "ack" && hand.phase !== "shuffle") return;
      const e = hand.events.find((x) => x.k === "shuffle" && x.seat === m.seat);
      if (!e) { restart(at, [seat]); return; }
      const input = await deckBefore(e.at);
      if (!live()) return;
      const ok = await C.gateValid(input, hand.aggregate, [hand.context, "shuffle", e.at, await C.digest(input)], { gates: e.gates }, m.gate);
      if (live() && (hand.phase === "ack" || hand.phase === "shuffle")) restart(at, [ok ? seat : m.seat]);
      return;
    }
    if (m.t === "bl-escrow") {
      if (hand.phase !== "escrow" || hand.escrow.has(seat)) return;
      const sealed = new Map(m.sealed), others = people().filter((s) => s !== seat);
      const ok = m.commitments.length === E.threshold(people().length) && serverOk(m) && sumOk(m, keys.b) && sealed.size === others.length && others.every((s) => sealed.has(s));
      if (!ok) { restart(at, [seat]); return; }
      hand.server.set(seat, m.server);
      hand.escrow.set(seat, { commitments: m.commitments, serverPublic: m.serverPublic, sealed: m.sealed });
      // Everyone sees the escrow but the table's piece.
      emit({ k: "escrow", seat, commitments: m.commitments, serverPublic: m.serverPublic, sealed: m.sealed });
      if (hand.escrow.size === people().length) { hand.phase = "check"; hand.until = at + CHECK_MS; }
      return;
    }
    if (m.t === "bl-check") {
      if (hand.phase !== "check" || hand.checks.has(seat) || at >= hand.until) return;
      // A piece that will not open: the holder proves the secret it shares with the dealer, the table opens the piece
      // itself and checks it. A bad piece drops the dealer; a good one, the holder who complained of it.
      for (const [dealer, proof] of m.bad) {
        const es = hand.escrow.get(dealer);
        if (!es || dealer === seat || !isPerson(dealer)) continue;
        const binding = { table, n: hand.context.nonce, dealer, holder: seat, commitments: es.commitments };
        if (!await E.ecdhValid(keys.e, hand.keys.get(dealer).e, ctx("ecdh", dealer, seat), proof)) { if (live()) restart(at, [seat]); return; }
        let piece = null;
        try { piece = await E.unsealWith(proof[0], binding, new Map(es.sealed).get(seat)); } catch { piece = null; }
        if (!live() || hand.phase !== "check") return;
        restart(at, [piece && E.pieceValid(es.commitments, seat, piece, hand.keys.get(dealer).b, es.serverPublic) ? seat : dealer]);
        return;
      }
      if (!live() || hand.phase !== "check") return;
      hand.checks.add(seat);
      if (hand.checks.size === people().length) { hand.phase = "bundle"; hand.until = at + BUNDLE_MS; emit({ k: "bundles" }); }
      return;
    }
    if (m.t === "bl-bundle") {
      if (hand.phase !== "bundle" || hand.bundles.has(seat)) return;
      const want = [];
      for (const [owner, list] of hand.plan.holes) if (owner !== seat) want.push(...list);
      const holes = new Map(m.holes), conv = new Map(m.conv);
      let ok = holes.size === want.length && want.every((p) => holes.has(p)) && conv.size === 5 && hand.plan.board.every((p) => conv.has(p));
      for (const p of ok ? want : []) if (!await C.shareValid(keys.x, hand.deck[p], ctx("card", seat, p), holes.get(p))) { ok = false; break; }
      const diff = E.diff(keys.x, keys.b);
      for (const p of ok ? hand.plan.board : []) if (!await C.shareValid(diff, hand.deck[p], ctx("convert", seat, p), conv.get(p))) { ok = false; break; }
      if (!live() || hand.phase !== "bundle" || hand.bundles.has(seat)) return;
      if (!ok) { restart(at, [seat]); return; }
      hand.xs.set(seat, holes); hand.conv.set(seat, conv);
      hand.bundles.add(seat);
      // Held until the deal: no page sees another's shares of its cards before every one is in.
      hand.held.push({ k: "bundle", seat, holes: m.holes, conv: m.conv });
      if (hand.bundles.size === people().length) { await npcBundles(); if (live() && hand.phase === "bundle") { hand.phase = "ready"; emit({ k: "ready" }); } }
      return;
    }
    if (hand.phase !== "play") return;
    const snap = rules.snapshot(null), me = snap.seats[seat];
    if (m.t === "bl-bshares") {
      // A seat's board-key shares: for a dealt board card, or, once it has folded, all five.
      const dealt = new Set(hand.plan.board.slice(0, snap.board.length)), folded = !!(me && me.folded), took = [];
      for (const [p, proof] of m.shares) {
        if (!hand.plan.board.includes(p) || !(dealt.has(p) || folded) || hand.bs.get(seat)?.has(p)) continue;
        const card = boardCard(p);
        if (!card || !await C.shareValid(keys.b, card, ctx("board", seat, p), proof)) return;
        took.push([p, proof]);
      }
      if (!live()) return;
      const bs = mapOf(hand.bs, seat);
      for (const [p, proof] of took) bs.set(p, proof);
      if (took.length) emit({ k: "bshares", seat, shares: took });
      await settle(at);
      return;
    }
    if (m.t === "bl-own") {
      if (snap.phase !== "reveal" || !me || !me.inHand || me.folded) return;
      const mine = hand.plan.holes.get(seat), took = [];
      for (const [p, proof] of m.shares) {
        if (!mine.includes(p) || hand.xs.get(seat)?.has(p)) continue;
        if (!await C.shareValid(keys.x, hand.deck[p], ctx("card", seat, p), proof)) return;
        took.push([p, proof]);
      }
      if (!live()) return;
      const xs = mapOf(hand.xs, seat);
      for (const [p, proof] of took) xs.set(p, proof);
      // Held, and opened with every other contender's at once.
      if (took.length) hand.owns.push({ k: "own", seat, shares: took });
      await settle(at);
      return;
    }
    if (m.t === "bl-allin") {
      // An all-in player's own two cards converted to their board key, so the escrow could show them if they go.
      if (!me || !me.inHand || me.folded || me.stack !== 0) return;
      const mine = hand.plan.holes.get(seat), diff = E.diff(keys.x, keys.b), took = [];
      for (const [p, proof] of m.shares) {
        if (!mine.includes(p) || hand.conv.get(seat)?.has(p)) continue;
        if (!await C.shareValid(diff, hand.deck[p], ctx("convert", seat, p), proof)) return;
        took.push([p, proof]);
      }
      if (!live()) return;
      const cv = mapOf(hand.conv, seat);
      for (const [p, proof] of took) cv.set(p, proof);
      if (took.length) emit({ k: "allin", seat, shares: took });
      return;
    }
    if (m.t === "bl-partials") {
      // A holder's partials for a gone dealer: only what the escrow stands in for now, each proved against its piece.
      const want = new Set(escrowed().map(([d, p]) => `${d}:${p}`)), took = [];
      for (const [dealer, p, proof] of m.partials) {
        const key = `${dealer}:${p}`, es = hand.escrow.get(dealer);
        if (!want.has(key) || hand.partials.get(key)?.has(seat) || !es) continue;
        const card = escrowCard(dealer, p);
        if (!card || !await C.shareValid(E.publicPiece(es.commitments, seat), card, ctx("escrow", dealer, seat, p), proof)) return;
        took.push([key, dealer, p, proof]);
      }
      if (!live()) return;
      for (const [key, dealer, p, proof] of took) {
        const got = hand.partials.get(key) || new Map();
        got.set(seat, proof); hand.partials.set(key, got);
        emit({ k: "partials", partials: [[dealer, seat, p, proof]] });
      }
      await settle(at);
    }
  };

  // Who has gone: a page closed past GONE_MS (not within the grace after a restart), silent past its window while it
  // owes a share, or a holder silent past a partial's window while the escrow still needs it.
  const markGone = (at) => {
    if (!hand || hand.phase !== "play") return false;
    let any = false;
    const gone = (seat) => { hand.gone.add(seat); emit({ k: "gone", seat }); any = true; };
    for (const [seat, need] of owedNow()) {
      if (!isPerson(seat) || hand.gone.has(seat) || !(need.b.length || need.own.length)) continue;
      const closed = away(seat);
      if (closed !== null && at >= hand.graceUntil && at - closed >= GONE_MS || hand.waiting && at >= hand.until) gone(seat);
    }
    for (const [dealer, p] of escrowed()) {
      const key = `${dealer}:${p}`, since = hand.since.get(key), got = hand.partials.get(key);
      if (since === undefined || at - since < SHARE_MS) continue;
      for (const holder of pieceHolders(dealer)) if (!got?.has(holder) && !hand.gone.has(holder)) gone(holder);
    }
    return any;
  };

  return {
    get active() { return !!hand; },
    get ready() { return !!hand && hand.phase === "ready"; },
    /** True while the hand is set up, or waits on shares: no turn's clock runs and nobody acts. */
    get waiting() { return !!hand && (hand.phase !== "play" || waitingNow()); },
    get phase() { return hand ? hand.phase : ""; },
    begin,
    /** The rules have dealt the positions: they must be the ones every page signed for. */
    dealt(at) {
      if (!hand) return;
      const s = rules.snapshot(null);
      if (!sameDeal(hand.deal, { dealer: s.dealer, inHand: s.seats.map((x) => !!(x && x.inHand)) })) {
        // A fault, never a player's doing (seats are frozen): nothing is dealt on it.
        emit({ k: "cancel", reason: "blind-proof", seats: [] });
        misdeal(at, "blind-proof", "after-deal", []);
        if (rules.playing) rules.abort();
        hand = null;
        return;
      }
      hand.phase = "play"; hand.waiting = true; hand.until = at + SHARE_MS; hand.dealtAt = at;
      // The blinds are posted: every page now gets every share of its cards, at once.
      for (const e of hand.held.splice(0)) emit(e);
      emit({ k: "dealt" });
      run(() => settle(at));
    },
    /** The table moved (an act, a street): ask for what is now owed. */
    moved(at) { if (hand && hand.phase === "play") run(() => settle(at)); },
    message(seat, m, at) { run(() => onMessage(seat, m, at)); },
    /** Windows: before the deal whoever has not answered is dropped and setup starts again; during play whoever has
     * gone is stood in for by the escrow, and a hand past its showdown window or HAND_MAX_MS is settled. */
    step(at) {
      if (!hand) return false;
      if (hand.phase === "play") {
        if (markGone(at)) { run(() => settle(at)); return true; }
        if (hand.revealUntil && at >= hand.revealUntil && !hand.revealChecked) { hand.revealChecked = true; run(() => settle(at)); return true; }
        if (hand.dealtAt && at - hand.dealtAt >= HAND_MAX_MS) { run(() => settle(at)); return true; }
        return false;
      }
      if (at < hand.until) return false;
      let late = [];
      if (hand.phase === "keys") late = people().filter((s) => !hand.keys.has(s));
      else if (hand.phase === "shuffle") late = [hand.shufflers[hand.shuffleAt]];
      else if (hand.phase === "ack") late = people().filter((s) => !hand.acks.has(s));
      else if (hand.phase === "escrow") late = people().filter((s) => !hand.escrow.has(s));
      else if (hand.phase === "check") late = people().filter((s) => !hand.checks.has(s));
      else if (hand.phase === "bundle") late = people().filter((s) => !hand.bundles.has(s));
      else return false;
      restart(at, late);
      return true;
    },
    /** A person's view: the phase and window, what the table already has from them (so a lost message is sent again),
     * what they owe now, who has gone, and what the escrow needs of them. */
    view(seat) {
      if (!hand) return null;
      const play = hand.phase === "play", owe = play && isPerson(seat) ? owedNow().get(seat) : null;
      const escrow = play && isPerson(seat) && !hand.gone.has(seat) ? escrowed().filter(([d, p]) => d !== seat && pieceHolders(d).includes(seat) && !hand.partials.get(`${d}:${p}`)?.has(seat)) : [];
      return { n: hand.context.nonce, phase: hand.phase, until: hand.until, shuffler: hand.phase === "shuffle" ? hand.shufflers[hand.shuffleAt] : -1, root: hand.root,
        got: { key: hand.keys.has(seat), ack: hand.acks.has(seat), escrow: hand.escrow.has(seat), check: hand.checks.has(seat), bundle: hand.bundles.has(seat), allin: allinOf(seat) },
        owe: owe ? { b: owe.b, own: owe.own } : null, gone: [...hand.gone], escrow };
    },
    /** Every event of the hand so far, for a page that joins or comes back. */
    history: () => ({ t: "blind", n: hand ? hand.context.nonce : "", e: hand ? hand.events.slice() : [], full: true }),
    /** Messages for the host to send: [[seats], message]. */
    outbox: () => out.splice(0),
    end() { hand = null; },
    // For a restart: a hand being set up is set up again with the pages that come back; one being played keeps what it
    // needs to carry on (the deck, keys, shares, conversions, the table's escrow pieces, the NPCs' keys), and gives every
    // page RESTORE_GRACE_MS to come back before a closed one counts as gone.
    dump() {
      if (!hand || hand.phase !== "play") return null;
      const m2 = (store) => [...store].map(([s, m]) => [s, [...m]]);
      return { context: hand.context, keys: [...hand.keys], npcs: [...hand.npcs].map(([s, n]) => [s, n.xHex, n.bHex]), deck: hand.deck, deal: { dealer: hand.deal.dealer, inHand: hand.deal.inHand },
        escrow: [...hand.escrow], server: [...hand.server], xs: m2(hand.xs), conv: m2(hand.conv), bs: m2(hand.bs), partials: m2(hand.partials), since: [...hand.since],
        gone: [...hand.gone], learned: [...hand.learned], owns: hand.owns, dealtAt: hand.dealtAt, revealUntil: hand.revealUntil, events: hand.events };
    },
    load(d, at = Date.now()) {
      if (!d) { hand = null; return; }
      const m2 = (list) => new Map(list.map(([s, m]) => [s, new Map(m)]));
      const pos = R.dealPositions(d.deal.dealer, d.deal.inHand);
      hand = { context: d.context, roster: d.context.roster, phase: "play", until: at + SHARE_MS, keys: new Map(d.keys),
        npcs: new Map(d.npcs.map(([s, xh, bh]) => [s, { x: C.player(xh), b: C.player(bh), xHex: xh, bHex: bh }])), deck: d.deck, deal: { ...d.deal, holes: pos.holes, board: pos.board },
        plan: { holes: pos.holes, board: pos.board }, escrow: new Map(d.escrow), server: new Map(d.server), xs: m2(d.xs), conv: m2(d.conv), bs: m2(d.bs),
        partials: m2(d.partials), since: new Map((d.since || []).map(([k, v]) => [k, Math.max(v, at)])), gone: new Set(d.gone), learned: new Set(d.learned), owns: d.owns || [],
        waiting: true, dealtAt: d.dealtAt || at, graceUntil: at + RESTORE_GRACE_MS, revealUntil: d.revealUntil ? Math.max(d.revealUntil, at + SHARE_MS) : 0,
        events: d.events, acks: new Map(), bundles: new Set(), checks: new Set(), held: [] };
    },
    debug: { get hand() { return hand; }, settled: () => queue }
  };
  function allinOf(seat) { return !!hand && !!hand.plan && allin(seat); }
};
