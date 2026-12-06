// Blind dealing at the opt-in hosted tables (#974; worker/src/games/poker-blind.js, src/js/poker-blind-seat.js,
// src/js/poker-escrow.js) on the real encrypted deck: the table never learns a person's hole card, and a person who
// leaves, before the deal or during the hand, all in or not, never cancels it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { poker, BLIND_TABLES, FIRST_DEAL_MS } from "../src/games/poker.js";
import { KEY_MS, GONE_MS, SHARE_MS, RESTORE_GRACE_MS } from "../src/games/poker-blind.js";
import "../../src/js/poker-blind-seat.js";

const TABLE = `poker:table-${BLIND_TABLES[0] + 1}:v1`;
const SeatClient = globalThis.BL.pokerBlindSeat;

// A blind table with people at free seats, their pages' clients wired to it (a page that has `left` hears and says
// nothing), and a pump that delivers the table's messages, lets each page answer and waits for the table's checks.
const setup = ({ count = 2, now = 1.7e12, tamper = null } = {}) => {
  const g = poker.create(now, {}, TABLE, { changed: () => {} });
  const free = g.debug.rules.snapshot(null).seats.map((s, i) => s ? -1 : i).filter((i) => i >= 0);
  const clock = { now };
  const pages = Array.from({ length: count }, (_, k) => ({ p: { id: k + 1, login: `p${k + 1}`, display: `P${k + 1}` }, seat: free[k], left: false }));
  for (const x of pages) {
    g.join(x.p, now);
    g.message(x.p, { t: "sit", seat: x.seat }, now);
    x.client = SeatClient.create({ table: BLIND_TABLES[0], login: x.p.login, send: (m) => {
      if (x.left) return;
      if (tamper === x.p.id && m.t === "bl-shuffle") m = { ...m, gates: m.gates.map((gate, i) => i ? gate : { ...gate, proof: [...gate.proof.slice(0, 5), "0".repeat(63) + "1"] }) };
      // Junk sealed to every holder: the piece inside cannot be opened.
      if (tamper === -x.p.id && m.t === "bl-escrow") m = { ...m, sealed: m.sealed.map(([o, [iv, ct]]) => [o, [iv, "0".repeat(ct.length)]]) };
      g.message(x.p, m, clock.now);
    } });
  }
  const seen = new Set();
  const deliver = () => { for (const [ids, msg] of g.outbox()) { for (const e of msg.e) seen.add(e.k); for (const x of pages) if (!x.left && ids.includes(x.p.id)) x.client.heard(JSON.parse(JSON.stringify(msg))); } };
  const pump = async (done, rounds = 200) => {
    for (let r = 0; r < rounds && !done(); r++) {
      g.step(clock.now);
      deliver();
      for (const x of pages) if (!x.left) { const st = g.stateFor(x.p); await x.client.act(st.blind, x.seat, st.game); }
      await g.debug.blind.debug.settled();
      deliver();
    }
  };
  // Plays the hand out: each page still here checks or calls (or `choose` decides), the NPCs and the gone act on their
  // clocks; `each` after every round.
  const playOut = async (choose = () => null, each = () => {}) => {
    const rules = g.debug.rules;
    for (let r = 0; r < 600 && rules.playing; r++) {
      const s = rules.snapshot(null), who = s.seats[s.turn], x = who && pages.find((y) => `u${y.p.id}` === who.id);
      if (x && !x.left && !g.debug.blind.waiting) {
        const l = rules.snapshot(who.id).legal, pick = choose(x, l, s) || [l.check ? "check" : "call"];
        x.client.action(pick[0], pick[1], x.seat, g.stateFor(x.p).game);
        g.message(x.p, { t: "act", a: pick[0], n: pick[1], h: s.hand, v: s.version }, clock.now);
      } else clock.now += 2000;
      await pump(() => false, 1);
      each();
    }
  };
  const chips = () => g.debug.rules.snapshot(null).seats.reduce((n, s) => n + (s ? s.stack + (s.rack || 0) : 0), 0);
  const misdeals = () => g.keptWrites().map(([, v]) => v).filter((v) => v && v.reason);
  return { g, pages, clock, pump, playOut, chips, misdeals, seen };
};
const dealt = (g) => g.debug.rules.playing;

test("a blind hand: the table never sees a person's hole cards, each opens their own, and it settles with no chip lost", { timeout: 180000 }, async () => {
  const { g, pages, clock, pump, playOut, chips } = setup();
  const rules = g.debug.rules, before = chips();
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 400);
  assert.ok(dealt(g), `dealt (phase ${g.debug.blind.phase})`);
  const plan = rules.plan(), theirs = new Set(pages.flatMap((x) => plan.holes[x.seat].positions));
  assert.ok([...theirs].every((i) => !rules.known(i)), "no person's card known to the table");
  assert.ok(g.save().rules.known.every(([i]) => !theirs.has(i)), "nor in its saved record");
  const mine = pages.map((x) => x.client.cards(x.seat, g.stateFor(x.p).game));
  assert.ok(mine.every((c) => c && c.every(Number.isInteger)) && new Set(mine.flat()).size === 4, JSON.stringify(mine));
  for (const x of pages) assert.deepEqual(SeatClient.layout(g.stateFor(x.p).game).holes.get(x.seat), plan.holes[x.seat].positions);
  await playOut();
  assert.equal(rules.snapshot(null).phase, "showdown");
  assert.equal(chips(), before);
  const rec = g.keptWrites().map(([, r]) => r).find(r => r.kind === "blind");
  assert.ok(rec, "a public blind record is retained");
  const verified = await SeatClient.verify(rec);
  assert.equal(verified.ok, true, JSON.stringify(verified));
  const npc = rec.state.seats.findIndex(s => s && s.bot && s.inHand && !s.folded);
  if (npc >= 0) {
    const missing = structuredClone(rec);
    missing.events = missing.events.filter(e => e.k !== "own" || e.seat !== npc);
    assert.equal((await SeatClient.verify(missing)).ok, false, "an NPC showdown needs its own public opening proofs");
  }
  const bad = structuredClone(rec);
  if (bad.state.board.length) {
    bad.state.board[0] = (bad.state.board[0] + 1) % 52;
    assert.equal((await SeatClient.verify(bad)).ok, false, "invented board card refused");
  }
  const x = pages[0], key = x.client.hand.keys.get(pages[1].seat);
  x.client.heard({ t: "blind", n: x.client.hand.n, e: [{ ...key, e: globalThis.BL.pokerEscrow.encryptionKey().public }] });
  await assert.rejects(x.client.act({ n: x.client.hand.n, phase: "play" }, x.seat, g.stateFor(x.p).game), /replaced/);
});

test("a person who leaves before the deal is dropped and the hand goes on without them: no misdeal", { timeout: 180000 }, async () => {
  const { g, pages, clock, pump, misdeals } = setup({ count: 3 });
  clock.now += FIRST_DEAL_MS;
  g.step(clock.now);
  pages[2].left = true;
  g.leave(pages[2].p, clock.now);
  await pump(() => g.debug.blind.debug.hand && g.debug.blind.debug.hand.keys.size >= g.debug.blind.debug.hand.roster.length - 1, 50);
  clock.now += KEY_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 400);
  assert.ok(dealt(g), "the hand was dealt to the others");
  const seat = g.debug.rules.snapshot(null).seats[pages[2].seat];
  assert.equal(seat.inHand, false, "without the one who left");
  assert.equal(seat.state, "sittingOut");
  assert.deepEqual(misdeals(), []);
});

test("a person who leaves mid-hand is stood in for by the escrow: the hand finishes, no misdeal, no chip lost", { timeout: 180000 }, async () => {
  const { g, pages, clock, pump, playOut, chips, misdeals, seen } = setup();
  const before = chips();
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 400);
  assert.ok(dealt(g));
  pages[1].left = true;
  g.leave(pages[1].p, clock.now);
  clock.now += GONE_MS;
  await playOut();
  const end = g.debug.rules.snapshot(null);
  assert.equal(end.phase, "showdown", "the hand finished");
  assert.deepEqual(misdeals(), [], "no misdeal");
  assert.equal(chips(), before);
  assert.ok(end.seats[pages[1].seat].folded, "the one who left folded or mucked");
  assert.ok(seen.has("gone"), "the table said they had gone");
  if (end.board.length === 5 && end.board.every(Number.isInteger)) assert.ok(seen.has("partials"), "the board opened through the escrow");
});

test("an all-in player who leaves is shown at the showdown through the escrow", { timeout: 180000 }, async () => {
  const { g, pages, clock, pump, playOut, chips, misdeals } = setup();
  const before = chips();
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 400);
  assert.ok(dealt(g));
  let wentAllIn = false, owner = null;
  await playOut((x, l) => {
    if (x === pages[1] && !wentAllIn && l.canRaise) { wentAllIn = true; return ["raise", l.max]; }
    return null;
  }, () => {
    // Once page 2's all in is converted (its own two under its board key), it leaves.
    const h = g.debug.blind.debug.hand, conv = h && h.conv.get(pages[1].seat);
    if (h) owner = h.plan.holes.get(pages[1].seat);
    if (wentAllIn && !pages[1].left && conv && owner && owner.every((p) => conv.has(p))) { pages[1].left = true; g.leave(pages[1].p, clock.now); }
  });
  assert.ok(wentAllIn && pages[1].left, "page 2 went all in and left");
  const end = g.debug.rules.snapshot(null), them = end.seats[pages[1].seat];
  assert.equal(end.phase, "showdown");
  assert.ok(!them.folded && them.cards.every(Number.isInteger), `their hand was shown: ${JSON.stringify(them.cards)}`);
  assert.equal(chips(), before);
  assert.deepEqual(misdeals(), []);
  void pump;
});

test("a shuffle whose proof fails is named by another page, checked by the table, and its shuffler dropped: no misdeal", { timeout: 240000 }, async () => {
  const { g, pages, clock, pump, misdeals } = setup({ count: 3, tamper: 2 });
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 400);
  assert.ok(dealt(g), "dealt to the honest pages");
  assert.equal(g.debug.rules.snapshot(null).seats[pages[1].seat].state, "sittingOut", "the page that sent the bad shuffle sits out");
  assert.deepEqual(misdeals(), []);
});

test("a junk escrow ciphertext is repaired by its dealer revealing only the requested piece", { timeout: 240000 }, async () => {
  const { g, pages, clock, pump, misdeals, seen } = setup({ count: 3, tamper: -2 });
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 600);
  assert.ok(dealt(g), "dealt to the others");
  assert.ok(g.debug.rules.snapshot(null).seats[pages[1].seat].inHand, "the dealer repaired its piece");
  assert.ok(pages.filter((x) => x !== pages[1]).every((x) => g.debug.rules.snapshot(null).seats[x.seat].inHand), "the honest complainer is dealt in");
  assert.ok(seen.has("piece"), "only the requested piece is revealed");
  assert.deepEqual(misdeals(), []);
});

test("a complaint carries no shared encryption point and the dealer answers with its piece", { timeout: 240000 }, async () => {
  const { g, pages, clock, pump, misdeals } = setup({ count: 3 });
  // Page 3 names page 1. No holder ECDH point is sent, even for a false complaint.
  const real = pages[2].client.act;
  pages[2].client.act = async (view, seat, game) => {
    const h = pages[2].client.hand;
    if (view && view.phase === "check" && h && h.enc && !h.lied) {
      h.lied = true;
      const d = pages[0].seat;
      g.message(pages[2].p, { t: "bl-check", n: h.n, bad: [d] }, clock.now);
      return;
    }
    return real(view, seat, game);
  };
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 600);
  assert.ok(dealt(g));
  assert.ok(g.debug.rules.snapshot(null).seats[pages[2].seat].inHand, "the holder accepts the valid piece");
  assert.ok(g.debug.rules.snapshot(null).seats[pages[0].seat].inHand, "the honest dealer plays");
  assert.deepEqual(misdeals(), []);
});

test("a key the table makes up without its proof is refused by every page: nothing is built on it", { timeout: 60000 }, async () => {
  const { g, pages, clock } = setup();
  clock.now += FIRST_DEAL_MS;
  g.step(clock.now);
  for (const [ids, msg] of g.outbox()) for (const x of pages) if (ids.includes(x.p.id)) x.client.heard(msg);
  const n = g.debug.blind.debug.hand.context.nonce, npc = g.debug.blind.debug.hand.roster.find(([, person]) => !person)[0];
  // A rogue NPC key, X = G − ΣX_people, sent with no proof.
  const fake = { t: "blind", n, e: [{ k: "key", seat: npc, x: globalThis.BL.pokerCrypto.player().publicKey, b: globalThis.BL.pokerCrypto.player().publicKey, e: "", npc: true }] };
  for (const x of pages) x.client.heard(fake);
  const h = pages[0].client.hand;
  for (const [seat] of h.context.roster) if (!h.keys.has(seat)) h.keys.set(seat, { x: globalThis.BL.pokerCrypto.player().publicKey, b: globalThis.BL.pokerCrypto.player().publicKey, e: "x" });
  await assert.rejects(pages[0].client.act({ n, phase: "ack", root: "0".repeat(64), got: {} }, pages[0].seat, g.stateFor(pages[0].p).game), /proof/);
});

test("no page can open its own cards before the deal: every share of them is held until the blinds are posted", { timeout: 180000 }, async () => {
  const { g, pages, clock, pump } = setup();
  clock.now += FIRST_DEAL_MS;
  let early = false, sawBundle = false;
  await pump(() => {
    const phase = g.debug.blind.phase;
    if (phase === "bundle" || phase === "ready") {
      sawBundle = true;
      // Nothing of anyone's hole shares has gone out yet, so no page knows its cards, nor what it would walk away from.
      const pos = SeatClient.layout({ dealer: g.debug.blind.debug.hand.deal.dealer, seats: g.debug.blind.debug.hand.deal.inHand.map((v) => v ? { inHand: true } : null) });
      for (const x of pages) {
        const h = x.client.hand;
        for (const s of pages) if (s !== x && h && h.bundles.get(s.seat)?.holes.size) early = true;
        if (h && h.mine && pos.holes.get(x.seat).some((p) => pages.some((s) => s !== x && h.bundles.get(s.seat)?.holes.has(p)))) early = true;
      }
    }
    return dealt(g) && !g.debug.blind.waiting;
  }, 400);
  assert.ok(sawBundle && dealt(g));
  assert.equal(early, false, "no page held another's shares of its cards before the deal");
  assert.ok(pages.every((x) => x.client.cards(x.seat, g.stateFor(x.p).game).every(Number.isInteger)), "each opens its own once dealt");
});

test("more people gone than the escrow allows never refunds a losing hand: the pot goes to whoever is still in it", { timeout: 300000 }, async () => {
  const { g, pages, clock, pump, playOut, chips, misdeals, seen } = setup({ count: 3 });
  const before = chips();
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 600);
  assert.ok(dealt(g));
  const stack0 = g.debug.rules.snapshot(null).seats[pages[0].seat];
  const start = stack0.stack + stack0.totalBet;
  // Two of the three people leave together (threshold 2 of the others): the escrow cannot stand in for both.
  for (const x of pages.slice(1)) { x.left = true; g.leave(x.p, clock.now); }
  clock.now += 2 * GONE_MS;
  await playOut();
  const end = g.debug.rules.snapshot(null);
  assert.equal(end.phase, "showdown", "the hand ended");
  assert.equal(chips(), before, "no chip made or lost");
  if (seen.has("outage")) {
    assert.deepEqual(misdeals(), [], "no refund while someone in the hand is still here");
    const me = end.seats[pages[0].seat];
    if (me.inHand && !me.folded) assert.ok(me.stack >= start, "the player still here lost nothing to the ones who left");
  }
});

test("a holder who withholds the escrow's partials is gone too: the hand never freezes, and the withholder gains nothing", { timeout: 300000 }, async () => {
  const { g, pages, clock, pump, playOut, chips } = setup({ count: 3 });
  const before = chips();
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 600);
  assert.ok(dealt(g));
  // Page 2 will never give a partial; page 3 leaves, so the escrow needs page 2's.
  const real = pages[1].client.act;
  pages[1].client.act = (view, seat, game) => real(view && { ...view, escrow: [] }, seat, game);
  pages[2].left = true;
  g.leave(pages[2].p, clock.now);
  clock.now += GONE_MS;
  await playOut();
  const end = g.debug.rules.snapshot(null);
  assert.equal(end.phase, "showdown", "the hand ended rather than freezing");
  assert.equal(chips(), before);
});

test("while a blind hand is set up, a seat's plan and refills wait, so the deal every page signs cannot be changed", { timeout: 60000 }, async () => {
  const { g, pages, clock } = setup();
  clock.now += FIRST_DEAL_MS;
  g.step(clock.now);
  assert.equal(g.debug.blind.phase, "keys");
  const seat = g.debug.rules.snapshot(null).seats[pages[0].seat], plan = seat.plan;
  g.message(pages[0].p, { t: "plan", plan: plan === "post" ? "wait" : "post" }, clock.now);
  assert.equal(g.debug.rules.snapshot(null).seats[pages[0].seat].plan, plan, "the plan waits");
  assert.equal(g.message(pages[0].p, { t: "refill" }, clock.now), false, "no refill");
  g.message(pages[0].p, { t: "stand" }, clock.now);
  assert.ok(g.debug.rules.snapshot(null).seats[pages[0].seat], "a stand waits too");
});

test("at a showdown no contender's hand opens until every contender has shown, so nobody looks before showing", { timeout: 180000 }, async () => {
  const { g, pages, clock, pump, playOut } = setup();
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 400);
  // Page 2 holds its own cards back at the showdown until page 1's have been taken.
  const real = pages[1].client.act;
  let held = 0, early = false;
  pages[1].client.act = (view, seat, game) => {
    if (game && game.phase === "reveal" && held < 3) {
      held++;
      const mine = g.debug.rules.plan().holes[pages[0].seat].positions;
      if (mine.some((p) => g.debug.rules.known(p)) && g.debug.blind.debug.hand && g.debug.blind.debug.hand.xs.get(pages[0].seat)?.has(mine[0])) early = true;
      return Promise.resolve();
    }
    return real(view, seat, game);
  };
  await playOut();
  if (held) assert.equal(early, false, "page 1's cards stayed closed while page 2 had not shown");
  assert.equal(g.debug.rules.snapshot(null).phase, "showdown");
});

test("failing a setup on purpose doubles how many hands are sat out", () => {
  const g = poker.create(1.7e12, {}, TABLE, { changed: () => {} });
  const free = g.debug.rules.snapshot(null).seats.map((s, i) => s ? -1 : i).filter((i) => i >= 0);
  const p = { id: 9, login: "p9", display: "P9" };
  g.join(p, 1.7e12); g.message(p, { t: "sit", seat: free[0] }, 1.7e12);
  const q = g.debug.people.get(9), drop = (seat) => { q.blindOut = false; g.debug.rules.back(q.seatId); g.debug.blindDrop(seat); };
  drop(free[0]); assert.equal(q.blindSkip, 0);
  drop(free[0]); assert.equal(q.blindSkip, 1);
  drop(free[0]); assert.equal(q.blindSkip, 3);
  assert.equal(g.debug.rules.snapshot(null).seats[free[0]].state, "sittingOut");
});

test("every page sees every player's identity and the same hand code; a different player shown to one page changes its code", { timeout: 180000 }, async () => {
  const { g, pages, clock, pump } = setup();
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 400);
  const ids = pages.map((x) => x.client.identity());
  assert.ok(ids.every((id) => id && id.code && id.people.length === 2), JSON.stringify(ids));
  assert.equal(ids[0].code, ids[1].code, "the same code on every page");
  assert.deepEqual(ids[0].people.map((p) => p.login).sort(), ["p1", "p2"]);
  // Had the table shown page 1 someone else in page 2's seat, page 1's code would not match.
  const I = globalThis.BL.pokerIdentity, other = await I.load("someone-else");
  const forged = ids[0].people.map((p) => p.login === "p2" ? { ...p, id: other.public } : p);
  assert.notEqual(I.code(pages[0].client.hand.root, forged), ids[1].code);
});

test("a player's keys are refused without their identity's signature, or signed for another login", async () => {
  const { g, pages, clock } = setup();
  clock.now += FIRST_DEAL_MS;
  g.step(clock.now);
  const C = globalThis.BL.pokerCrypto, E = globalThis.BL.pokerEscrow, I = globalThis.BL.pokerIdentity, h = g.debug.blind.debug.hand, seat = pages[0].seat;
  const x = C.player(), b = C.player(), e = E.encryptionKey(), px = await x.sign("hand-key", [h.context, seat, b.publicKey, e.public]), pb = await b.sign("board-key", [h.context, seat]), pe = await e.player.sign("encryption-key", [h.context, seat]);
  const wrong = await I.load("not-p1"), ids = await I.sign(wrong, [h.context, seat, "not-p1", x.publicKey, b.publicKey, e.public]);
  assert.equal(poker.parse({ t: "bl-key", n: h.context.nonce, x: x.publicKey, b: b.publicKey, e: e.public, px, pb }), null, "no identity: unreadable");
  g.message(pages[0].p, { t: "bl-key", n: h.context.nonce, x: x.publicKey, b: b.publicKey, e: e.public, px, pb, pe, id: wrong.public, ids }, clock.now);
  await g.debug.blind.debug.settled();
  assert.equal(g.debug.blind.debug.hand.keys.has(seat), false, "signed for another login: refused");
});

test("an identity this browser has not seen for a login, when it pinned another, is said to have changed", async () => {
  const I = globalThis.BL.pokerIdentity, a = await I.load("pin-a"), b = await I.load("pin-b");
  assert.equal(I.status("carol", a.public), "new");
  I.pin("carol", a.public);
  assert.equal(I.status("carol", a.public), "known");
  assert.equal(I.status("carol", b.public), "changed");
  I.pin("carol", b.public);
  assert.equal(I.status("carol", b.public), "known", "a device the player trusts is pinned beside the first");
});

test("a forged showdown, fold or zero stack releases no private hand or future board shares", { timeout: 240000 }, async () => {
  const { g, pages, clock, pump } = setup({ count: 3 });
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 600);
  assert.ok(dealt(g));
  for (let i = 0; i < pages.length; i++) {
    const x = pages[i], st = g.stateFor(x.p), fake = structuredClone(st.game);
    if (i === 0) fake.phase = "reveal";
    if (i === 1) fake.seats[x.seat].folded = true;
    if (i === 2) fake.seats[x.seat].stack = 0;
    await x.client.act(st.blind, x.seat, fake);
    assert.equal(x.client.hand.out.has("own"), false, "showdown alone is not authority to reveal");
    assert.equal(x.client.hand.out.has("allin"), false, "zero stack alone is not a local all-in action");
    assert.equal(x.client.hand.sent.b.size, 0, "a server-reported fold cannot release future streets");
  }
  const x = pages[1], st = g.stateFor(x.p);
  await assert.rejects(x.client.act(st.blind, x.seat, st.game), /reversed/, "an unfold stops the page");
});


test("an outage's settlement: those still in get back what they put in and split what the gone and folded put in", () => {
  const R = globalThis.BL.pokerRules, r = R.create({ racks: true });
  for (const [id, seat] of [["a", 0], ["b", 3], ["c", 6]]) r.join(id, id, false, seat);
  r.start("blind");
  let s = r.snapshot(null);
  // Everyone calls the big blind, then the first to act on the flop bets and one calls.
  for (let i = 0; i < 6 && s.phase === "preflop"; i++) { const who = s.seats[s.turn]; r.act(who.id, r.snapshot(who.id).legal.check ? "check" : "call"); s = r.snapshot(null); }
  const total = s.seats.reduce((n, x) => n + (x ? x.stack + x.totalBet : 0), 0), put = s.seats.map((x) => x ? x.totalBet : 0);
  r.forfeit(["a"]);
  s = r.snapshot(null);
  assert.equal(s.phase, "showdown");
  assert.equal(s.seats.reduce((n, x) => n + (x ? x.stack : 0), 0), total, "no chip made or lost");
  assert.equal(s.result.awards[0], put[0] + put[3] + put[6], "the one still here takes back their own and the gone players'");
  assert.equal(s.result.revealed, false, "no card shown");
});


test("a restored hand gives the entire grace to share and escrow-partial holders", { timeout: 180000 }, async () => {
  const { g, pages, clock, pump } = setup();
  clock.now += FIRST_DEAL_MS;
  await pump(() => dealt(g) && !g.debug.blind.waiting, 400);
  const saved = g.save(), at = clock.now + 1000;
  const back = poker.create(at, {}, TABLE, { changed: () => {} });
  back.restore(saved, at);
  const h = back.debug.blind.debug.hand;
  h.waiting = true; h.until = at + SHARE_MS;
  // Make a street owe shares on the restored table.
  const r = back.debug.rules;
  for (let i = 0; i < 20 && r.snapshot(null).phase === "preflop"; i++) {
    const s = r.snapshot(null), who = s.seats[s.turn];
    r.act(who.id, r.snapshot(who.id).legal.check ? "check" : "call");
  }
  back.debug.blind.step(at + SHARE_MS);
  assert.equal(h.gone.size, 0);
  back.debug.blind.step(at + RESTORE_GRACE_MS);
  assert.ok(h.gone.size > 0);
  void pages;
});
