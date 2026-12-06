// Verifiable dealing (#962, src/js/poker-proof.js, docs/poker-verifiable-deal.md): the algorithms against Node's own
// SHA-256 and fixed vectors, and the hosted table's commit and reveal windows, misdeals, pauses, records and void hands.
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { poker, COMMIT_MS, REVEAL_MS, PROOF_LEAD, PAUSE_HANDS, REASONS, HAND_GAP_MS, FIRST_DEAL_MS } from "../src/games/poker.js";
import { createGameSummaries } from "../src/game-summaries.js";
import "../../src/js/poker-proof.js";

const P = globalThis.BL.pokerProof;
const TABLE = "poker:table-1:v1";
const label = (text) => Buffer.concat([Buffer.from(text), Buffer.of(0)]);
const sha = (...parts) => createHash("sha256").update(Buffer.concat(parts)).digest("hex");

test("SHA-256 here is Node's and Web Crypto's, at every length round a block's edges", async () => {
  for (const n of [0, 1, 31, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000, 4096]) {
    const bytes = webcrypto.getRandomValues(new Uint8Array(n));
    const ours = P.toHex(P.sha256(bytes));
    assert.equal(ours, createHash("sha256").update(bytes).digest("hex"), `length ${n}`);
    assert.equal(ours, Buffer.from(await webcrypto.subtle.digest("SHA-256", bytes)).toString("hex"), `length ${n}, Web Crypto`);
  }
});

test("the fingerprints, deck hash, seed commitments, mix and permutation match the document's vectors", () => {
  const nonce = "00112233445566778899aabbccddeeff", salt = (i) => i.toString(16).padStart(2, "0").repeat(32);
  const cards = Array.from({ length: 52 }, (_, i) => (i * 7) % 52);
  const fps = cards.map((c, p) => P.fingerprint(4, nonce, p, c, salt(p)));
  // The byte layout, from Node's hash alone.
  assert.equal(fps[0], sha(label("ooga-poker-card-v1"), Buffer.of(4), Buffer.from(nonce, "hex"), Buffer.of(0), Buffer.of(0), Buffer.from(salt(0), "hex")));
  assert.equal(fps[0], "1e7ee3fea19eac14f44d6f32c8faadfe154e1fb3a944f1e3cb995eb1a880d885");
  assert.equal(fps[51], "95c6df4b9a1941ace2a7767760c48efa050fe711a0267ab4ec66d51e173a93f8");
  const deck = P.deckHash(4, nonce, fps);
  assert.equal(deck, sha(label("ooga-poker-deck-v1"), Buffer.of(4), Buffer.from(nonce, "hex"), ...fps.map((f) => Buffer.from(f, "hex"))));
  assert.equal(deck, "366fb46d3e29a4454e1d898a0b8f4a145313d8cf151169656f43745699a6aa87");
  const s1 = "11".repeat(32), s2 = "22".repeat(32);
  assert.equal(P.seedCommit(4, nonce, deck, 1, s1), "b4064143978dc0cae6b252bc392e2ac6676832e36954fab8dab0df0811676ceb");
  assert.equal(P.seedCommit(4, nonce, deck, 6, s2), "403f2e1fd8676350a66fcebf0d7d8c9438fb31a92e1ea757ea35cd8af5f9db84");
  const m = P.mix(4, nonce, deck, [[6, s2], [1, s1]]);
  assert.equal(m, sha(label("ooga-poker-mix-v1"), Buffer.of(4), Buffer.from(nonce, "hex"), Buffer.from(deck, "hex"), Buffer.of(1), Buffer.from(s1, "hex"), Buffer.of(6), Buffer.from(s2, "hex")), "seeds in seat order, each with its seat");
  assert.equal(m, "f361cd4d2a1c9822548112589bd280f3caf36239244d60874ab9ec833b51aecf");
  assert.deepEqual(P.permutation(m), [5, 7, 35, 12, 37, 14, 15, 44, 50, 27, 25, 22, 47, 29, 43, 33, 45, 34, 17, 1, 39, 19, 40, 8, 11, 48, 42, 32, 10, 2, 31, 13, 26, 30, 16, 36, 0, 4, 21, 38, 24, 18, 3, 46, 23, 41, 9, 6, 49, 28, 20, 51]);
  assert.deepEqual(P.permutation(null), Array.from({ length: 52 }, (_, i) => i), "no seeds: the layout's own order");
  assert.throws(() => P.mix(4, nonce, deck, [[1, s1], [1, s2]]), /twice/);
  // The same seed copied into another seat makes a different commitment, and two equal seeds never cancel out.
  assert.notEqual(P.seedCommit(4, nonce, deck, 1, s1), P.seedCommit(4, nonce, deck, 2, s1));
  assert.notEqual(P.mix(4, nonce, deck, [[1, s1], [2, s1]]), null);
});

test("a record checks: a tampered card, a moved position or a seed that does not match its commitment is found", () => {
  const L = P.lay(2), seeds = [[3, P.randomHex(32)], [5, P.randomHex(32)]], m = P.mix(2, L.nonce, L.deck, seeds), perm = P.permutation(m), order = P.dealOrder(L.cards, perm);
  const record = () => ({ v: 1, table: 2, nonce: L.nonce, fingerprints: L.fingerprints.slice(), deck: L.deck, mix: m,
    seeds: seeds.map(([seat, seed]) => ({ seat, state: "revealed", commitment: P.seedCommit(2, L.nonce, L.deck, seat, seed), seed })),
    openings: [0, 1, 9, 10, 11].map((slot) => ({ slot, position: perm[slot], card: order[slot], salt: L.salts[perm[slot]] })) });
  assert.deepEqual(P.verify(record()), { ok: true, problems: [], opened: 5, seeds: 2 });
  const card = record(); card.openings[2].card = (card.openings[2].card + 1) % 52;
  assert.equal(P.verify(card).ok, false);
  const moved = record(); moved.openings[0].position = perm[1];
  assert.equal(P.verify(moved).ok, false);
  const seed = record(); seed.seeds[0].seed = P.randomHex(32);
  assert.equal(P.verify(seed).ok, false);
  const fp = record(); fp.fingerprints[40] = P.randomHex(32);
  assert.match(P.verify(fp).problems[0], /deck's hash/);
});

// A table with two people seated (and table 1's NPCs), its proof begun.
const table = (now = 1.7e12) => {
  const g = poker.create(now, {}, TABLE), a = { id: 1, login: "a", display: "A" }, b = { id: 2, login: "b", display: "B" };
  g.join(a, now); g.join(b, now);
  g.message(a, { t: "sit", seat: 2 }, now);
  g.message(b, { t: "sit", seat: 7 }, now);
  now += FIRST_DEAL_MS;
  g.step(now);
  return { g, a, b, now };
};
const proofOf = (g, p) => g.stateFor(p).proof;
const page = (g, p, now) => {
  const n = proofOf(g, p).next, mine = P.commit(0, n.nonce, n.deck, n.you.seat);
  return { mine, commit: () => g.message(p, { t: "seed", n: n.nonce, c: mine.commitment }, now), reveal: () => g.message(p, { t: "reveal", n: n.nonce, s: mine.seed }, now) };
};

test("two people: the seeds they commit and reveal set the deal order, and the hand's record checks", () => {
  const { g, a, b, now } = table();
  const n = proofOf(g, a).next;
  assert.equal(n.phase, "commit");
  assert.deepEqual(n.you, { seat: 2, state: "asked" });
  assert.ok(!("cards" in n) && !("salts" in n) && JSON.stringify(g.stateFor(a)).indexOf(g.debug.proof.lay.salts[0]) < 0, "no layout or salt goes to a page");
  // (the test's table is index 0)
  const pa = { mine: P.commit(0, n.nonce, n.deck, 2) }, pb = { mine: P.commit(0, n.nonce, n.deck, 7) };
  g.message(a, { t: "seed", n: n.nonce, c: pa.mine.commitment }, now);
  assert.equal(proofOf(g, a).next.phase, "commit", "the window waits for everyone asked");
  g.message(b, { t: "seed", n: n.nonce, c: pb.mine.commitment }, now);
  assert.equal(proofOf(g, a).next.phase, "reveal", "every commitment in: the reveals open at once");
  const lay = g.debug.proof.lay;
  g.message(a, { t: "reveal", n: n.nonce, s: pa.mine.seed }, now);
  g.message(b, { t: "reveal", n: n.nonce, s: pb.mine.seed }, now);
  g.step(now);
  const rules = g.debug.rules, s = rules.snapshot(null);
  assert.ok(rules.playing, "dealt once the order is settled");
  const perm = P.permutation(P.mix(0, n.nonce, n.deck, [[2, pa.mine.seed], [7, pb.mine.seed]])), order = P.dealOrder(lay.cards, perm);
  assert.deepEqual(rules.snapshot("u1").seats[2].cards, [order[0], order[4]], "seat 2 is first after the dealer: slots 0 and 4 of four");
  // Each player's state carries their own two cards' openings, and only theirs.
  const mine = proofOf(g, a).hand.mine;
  assert.deepEqual(mine.map((o) => o.card), rules.snapshot("u1").seats[2].cards);
  assert.ok(mine.every((o) => P.opens(0, n.nonce, lay.fingerprints, o.position, o.card, o.salt)));
  assert.equal(g.stateFor({ id: -5, watcher: true }).proof.hand.mine, null);
  assert.equal(s.board.length, 0);
  // Play the hand out by checking and calling; the record kept at its end checks.
  for (let t = now, i = 0; rules.playing && i < 200; i++) {
    t += 500;
    const v = rules.snapshot(null), who = v.seats[v.turn];
    if (who && !who.bot) { const l = rules.snapshot(who.id).legal; g.message(who.id === "u1" ? a : b, { t: "act", a: l.check ? "check" : "call", h: v.hand, v: v.version }, t); }
    else g.step(t + 6000);
  }
  const kept = g.keptWrites().filter(([k]) => k.startsWith("hand:"));
  assert.equal(kept.length, 1);
  const [key, rec] = kept[0];
  assert.equal(key, `hand:${String(rec.at).padStart(15, "0")}:${n.nonce}`);
  assert.equal(proofOf(g, a).last, `${rec.at}-${n.nonce}`);
  const check = P.verify(rec);
  assert.ok(check.ok && check.seeds === 2 && check.opened >= 5, JSON.stringify(check));
  assert.ok(rec.actions.length > 0 && rec.result && rec.seats.every((x) => !x || x.bot || x.name === null), "actions and pots kept, people by seat alone");
  assert.ok(!rec.openings.some((o) => o.slot === 8), "a burn is never opened");
  assert.equal(g.save().dealt, null, "the layout and salts go once the hand is settled");
});

test("a reveal that never comes, or does not match, is a misdeal: nothing is dealt, the seat's seed is paused and its pause doubles", () => {
  let { g, a, b, now } = table();
  const ka = page(g, a, now), kb = page(g, b, now);
  ka.commit(); kb.commit(); ka.reveal();
  now += REVEAL_MS;
  g.step(now);
  let st = proofOf(g, a);
  assert.equal(st.misdeal.at, now);
  assert.equal(st.misdeal.reason, "reveal-missing");
  assert.deepEqual(st.misdeal.seats, [7]);
  assert.equal(st.misdeal.nonce, g.keptWrites()[0][1].nonce);
  assert.equal(g.debug.rules.playing, false, "nothing was dealt");
  assert.equal(st.next.phase, "commit", "a fresh layout is asked for at once");
  assert.deepEqual(st.next.seats.find((x) => x.seat === 7), { seat: 7, state: "paused" });
  assert.equal(g.debug.people.get(2).seedPause, PAUSE_HANDS);
  // B paused, A alone gives the seed; the hand is dealt with it.
  const again = page(g, a, now);
  again.commit(); again.reveal();
  g.step(now);
  assert.ok(g.debug.rules.playing);
  assert.equal(g.debug.people.get(2).seedPause, PAUSE_HANDS - 1, "a hand dealt counts down the pause");
  // An invalid reveal from A: reveal-invalid, and A's second miss doubles nothing for B.
  const t2 = table();
  const x = page(t2.g, t2.a, t2.now), y = page(t2.g, t2.b, t2.now);
  x.commit(); y.commit(); y.reveal();
  t2.g.message(t2.a, { t: "reveal", n: proofOf(t2.g, t2.a).next.nonce, s: P.randomHex(32) }, t2.now);
  t2.g.step(t2.now);
  assert.equal(proofOf(t2.g, t2.a).misdeal.reason, "reveal-invalid");
  // (as if A's pause had run out by the next hand's proof)
  t2.g.debug.people.get(1).seedPause = 0;
  t2.g.debug.proof.asked.find((e) => e.seat === 2).state = "asked";
  const x2 = page(t2.g, t2.a, t2.now), y2 = page(t2.g, t2.b, t2.now);
  x2.commit(); y2.commit(); y2.reveal();
  t2.g.step(t2.now + REVEAL_MS);
  assert.equal(t2.g.debug.people.get(1).seedPause, 2 * PAUSE_HANDS, "a repeat miss doubles the pause");
});

test("no commitment while someone was asked is a misdeal; everyone passing deals without seeds, marked; a late one is left out", () => {
  let { g, a, b, now } = table();
  now += COMMIT_MS;
  g.step(now);
  assert.equal(proofOf(g, a).misdeal.reason, "no-seeds");
  assert.deepEqual(proofOf(g, a).next.seats.map((x) => x.state), ["paused", "paused"], "the silent seats are paused, so it cannot loop");
  g.step(now);
  g.step(now + 1);
  assert.ok(g.debug.rules.playing, "with nobody asked the hand is dealt without seeds");
  assert.equal(proofOf(g, a).hand.seedless, true);
  // Both pass: dealt without seeds, no misdeal.
  const t2 = table(), n = proofOf(t2.g, t2.a).next;
  t2.g.message(t2.a, { t: "seed", n: n.nonce, c: null }, t2.now);
  t2.g.message(t2.b, { t: "seed", n: n.nonce, c: null }, t2.now);
  t2.g.step(t2.now);
  assert.ok(t2.g.debug.rules.playing && proofOf(t2.g, t2.a).hand.seedless && proofOf(t2.g, t2.a).misdeal === null);
  // A commits, B is late: B is dealt in, its seed left out, and a commitment after the window is refused.
  const t3 = table(), k = page(t3.g, t3.a, t3.now);
  k.commit();
  t3.g.step(t3.now + COMMIT_MS);
  const late = page(t3.g, t3.b, t3.now);
  assert.equal(late.commit(), false, "no commitment once the window has closed");
  k.reveal();
  t3.g.step(t3.now + COMMIT_MS);
  assert.ok(t3.g.debug.rules.playing && t3.g.debug.rules.snapshot(null).seats[7].inHand);
  assert.equal(t3.g.debug.record.seeds.find((x) => x.seat === 7).state, "late");
});

test("one person with NPCs, or NPCs alone, deal at once with no proof", () => {
  const now = 1.7e12, g = poker.create(now, {}, TABLE), a = { id: 1, login: "a", display: "A" };
  g.join(a, now);
  g.message(a, { t: "sit", seat: 2 }, now);
  g.step(now + FIRST_DEAL_MS);
  assert.ok(g.debug.rules.playing);
  assert.equal(proofOf(g, a).next, null);
  assert.equal(proofOf(g, a).hand, null);
});

test("a misdeal is only ever one of the listed reasons, each kept in the log", () => {
  const { g } = table();
  assert.deepEqual([...REASONS], ["reveal-missing", "reveal-invalid", "no-seeds", "restored-stale", "save-failed", "deploy", "blind-missing", "blind-proof", "roster-changed"]);
  assert.throws(() => g.debug.misdeal(1, "felt-like-it", "after-deal", []), /No such misdeal/);
});

test("a hand found too old to resume is void, and its log entry opens the whole deck", () => {
  let { g, a, b, now } = table();
  const ka = page(g, a, now), kb = page(g, b, now);
  ka.commit(); kb.commit(); ka.reveal(); kb.reveal();
  g.step(now);
  g.keptWrites();
  const saved = JSON.parse(JSON.stringify(g.save()));
  assert.ok(saved.dealt && saved.record, "a hand under way is saved with its layout, for recovery");
  const fresh = poker.create(now, {}, TABLE);
  fresh.voided(saved, now + 3600000);
  const [[key, entry]] = fresh.keptWrites();
  assert.ok(key.startsWith("misdeal:") && entry.reason === "restored-stale" && entry.stage === "after-deal" && entry.hand === saved.record.hand && entry.nonce === saved.record.nonce);
  assert.equal(entry.openings.length, 52);
  assert.equal(P.verify(entry).ok, true, "the full void record can be verified without the private saved state");
  assert.ok(entry.openings.every((o) => P.opens(0, saved.record.nonce, saved.record.fingerprints, o.position, o.card, o.salt)), "every card checks against the fingerprints published");
  // A restored table carries on the same hand, its proof intact.
  const back = poker.create(now, {}, TABLE);
  back.restore(saved, now + 1000);
  assert.equal(back.debug.record.nonce, saved.record.nonce);
});

test("the Worker serves a kept hand record by its id and the misdeal log, cached at the edge", async () => {
  const at = Date.now() - 3600000, calls = [], record = { v: 1, hand: 3 }, entries = [{ reason: "no-seeds" }];
  const stub = { keptRead: async (name, key) => { calls.push(["read", name, key]); return key.endsWith(":" + "ab".repeat(16)) ? record : null; }, keptRecent: async (name, prefix) => { calls.push(["recent", name, prefix]); return entries; } };
  const cache = new Map(), store = { match: async (r) => cache.get(r.url), put: async (r, res) => { cache.set(r.url, res); } };
  const env = { GAMES: { idFromName: (n) => n, get: () => stub } }, ctx = { waitUntil: () => {} };
  const handle = createGameSummaries(() => store);
  const get = (path) => handle(new Request("https://oogabooga.land" + path), env, new URL("https://oogabooga.land" + path), ctx);
  const ok = await get(`/api/games/poker/table-1/hands/${at}-${"ab".repeat(16)}`);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), record);
  assert.match(ok.headers.get("cache-control"), /must-revalidate/);
  assert.ok(Number(/max-age=(\d+)/.exec(ok.headers.get("cache-control"))[1]) <= 23 * 3600);
  assert.deepEqual(calls[0], ["read", TABLE, `hand:${String(at).padStart(15, "0")}:${"ab".repeat(16)}`]);
  assert.equal((await get(`/api/games/poker/table-1/hands/1-${"cd".repeat(16)}`)).status, 404);
  assert.equal((await get("/api/games/poker/table-1/hands/nope")).status, 404);
  assert.equal((await get("/api/games/poker/table-99/misdeals")).status, 404);
  assert.equal((await get("/api/games/ghost-hunt/arena/misdeals")).status, 404, "only a kind that keeps records");
  cache.set(`https://oogabooga.land/api/games/poker/table-1/hands/1-${"ab".repeat(16)}`, new Response("cached"));
  assert.equal((await get(`/api/games/poker/table-1/hands/1-${"ab".repeat(16)}`)).status, 404, "an expired record cannot be revived from the edge cache");
  const log = await get("/api/games/poker/table-1/misdeals");
  assert.deepEqual(await log.json(), { entries });
  assert.match(log.headers.get("cache-control"), /max-age=15/);
});

test("the proof's windows set the table's next tick, so a page's commitment or a closing window is never late", () => {
  const { g, now } = table();
  assert.ok(g.nextTickIn(now) <= COMMIT_MS);
  assert.ok(PROOF_LEAD === COMMIT_MS + REVEAL_MS && HAND_GAP_MS >= PROOF_LEAD, "both windows fit in the gap between hands");
});


test("unused seeds check, while malformed, repeated and out-of-range seed seats fail without throwing", () => {
  const l = P.lay(0), base = { v: 1, table: 0, nonce: l.nonce, deck: l.deck, fingerprints: l.fingerprints, mix: null, openings: [] };
  for (const state of ["passed", "late", "paused", "away"]) {
    const seed = { seat: 2, state, commitment: null, seed: null };
    assert.equal(P.verify({ ...base, seeds: [seed] }).ok, true, state);
    assert.equal(P.verify({ ...base, seeds: [{ ...seed, commitment: "ab".repeat(32) }] }).ok, false);
  }
  for (const seat of [-1, 9, 300, 1.5]) assert.equal(P.verify({ ...base, seeds: [{ seat, state: "revealed", commitment: "ab".repeat(32), seed: "cd".repeat(32) }] }).ok, false);
  const seed = { seat: 2, state: "away", commitment: null, seed: null };
  assert.equal(P.verify({ ...base, seeds: [seed, seed] }).ok, false);
  assert.equal(P.verify({ ...base, seeds: [{ ...seed, state: "committed" }] }).ok, false);
});

test("a pending sitter is included before deciding to prove, and a changed ready roster starts a fresh proof", () => {
  const now = 1.7e12, g = poker.create(now, {}, TABLE), a = { id: 1, login: "a" }, b = { id: 2, login: "b" };
  g.join(a, now); g.join(b, now); g.message(a, { t: "sit", seat: 2 }, now); g.step(now + FIRST_DEAL_MS);
  g.message(b, { t: "sit", seat: 7 }, now + FIRST_DEAL_MS);
  let at = now + FIRST_DEAL_MS;
  for (let i = 0; i < 100 && g.debug.rules.playing; i++) { at += 60000; g.step(at); }
  // Once the solo hand ends, pending seats must already be included in the next proof.
  assert.ok(g.debug.proof && g.debug.proof.asked.some(e => e.id === b.id));
  const t = table(), pa = page(t.g, t.a, t.now), pb = page(t.g, t.b, t.now);
  pa.commit(); pb.commit(); pa.reveal(); pb.reveal();
  const nonce = t.g.debug.proof.lay.nonce;
  const c = { id: 3, login: "c" };
  t.g.join(c, t.now); t.g.message(c, { t: "sit", seat: 5 }, t.now); t.g.step(t.now);
  assert.equal(t.g.debug.rules.playing, false);
  assert.notEqual(t.g.debug.proof.lay.nonce, nonce);
  assert.ok(t.g.debug.proof.asked.some(e => e.id === c.id));
});

test("a seed penalty survives standing, disconnecting and a new table instance", () => {
  const { g, a, b, now } = table(), pa = page(g, a, now), pb = page(g, b, now);
  pa.commit(); pb.commit(); pa.reveal(); g.step(now + REVEAL_MS);
  const kept = new Map(g.accountWrites()).get(b.id);
  assert.equal(kept.seedPause, PAUSE_HANDS);
  g.message(b, { t: "stand" }, now + REVEAL_MS); g.leave(b, now + REVEAL_MS);
  const fresh = poker.create(now, {}, TABLE);
  fresh.join(b, now, kept);
  assert.equal(fresh.debug.people.get(b.id).seedPause, PAUSE_HANDS);
  assert.equal(fresh.debug.people.get(b.id).seedMisses, 1);
});


test("the page compares kept hole openings even when the public showdown already opens those slots", async () => {
  const l = P.lay(0), opening = { slot: 0, position: 0, card: l.cards[0], salt: l.salts[0] };
  const record = { v: 1, table: 0, nonce: l.nonce, deck: l.deck, fingerprints: l.fingerprints, mix: null, seeds: [], openings: [opening] };
  const saved = new Map([["ooga-poker-mine", JSON.stringify([{ table: 0, nonce: l.nonce, mine: [{ ...opening, card: (opening.card + 1) % 52 }] }])]]);
  const notices = [], BL = { pokerProof: P, pokerRules: globalThis.BL.pokerRules, pokerCarry: { npcSeats: [[]] } };
  runInNewContext(readFileSync(new URL("../../src/js/poker-live.js", import.meta.url), "utf8"), {
    window: { BL }, localStorage: { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) },
    setTimeout, clearTimeout, setInterval, clearInterval
  });
  const page = BL.pokerLive.createHosted(() => {}, message => notices.push(message));
  page.action("verify", record);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(notices.at(-1), /disagrees with your hole cards/);
  saved.set("ooga-poker-mine", JSON.stringify([{ table: 0, nonce: l.nonce, mine: [opening] }]));
  page.action("verify", record);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(notices.at(-1), /Hand checked/);
  page.dispose();
});
