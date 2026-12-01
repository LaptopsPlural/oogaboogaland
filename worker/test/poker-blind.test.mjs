// Blind dealing at the opt-in hosted tables (#974; worker/src/games/poker-blind.js, src/js/poker-blind-seat.js): a whole
// hand with two people and the table's NPCs on the real encrypted deck, in which the table never learns a person's hole
// card before the showdown; a missing key and a bad shuffle each a misdeal blaming the right seat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { poker, BLIND_TABLES, FIRST_DEAL_MS, REASONS } from "../src/games/poker.js";
import { KEY_MS } from "../src/games/poker-blind.js";
import "../../src/js/poker-blind-seat.js";

const TABLE = `poker:table-${BLIND_TABLES[0] + 1}:v1`;
const SeatClient = globalThis.BL.pokerBlindSeat;

// A blind table with two people at free seats, their pages' clients wired to it, and a pump that delivers the table's
// messages, lets each page answer and waits for the table's checks, until `done()` or `rounds` run out.
const setup = (now = 1.7e12, tamper = null) => {
  const g = poker.create(now, {}, TABLE, { changed: () => {} });
  const free = g.debug.rules.snapshot(null).seats.map((s, i) => s ? -1 : i).filter((i) => i >= 0);
  const pages = [1, 2].map((id, k) => ({ p: { id, login: `p${id}`, display: `P${id}` }, seat: free[k] }));
  for (const x of pages) {
    g.join(x.p, now);
    g.message(x.p, { t: "sit", seat: x.seat }, now);
    x.client = SeatClient.create({ table: BLIND_TABLES[0], send: (m) => {
      if (tamper && m.t === "bl-shuffle" && x.p.id === tamper) m = { ...m, gates: m.gates.map((gate, i) => i ? gate : { ...gate, proof: [...gate.proof.slice(0, 5), "0".repeat(63) + "1"] }) };
      g.message(x.p, m, clock.now);
    } });
  }
  const clock = { now };
  const deliver = () => { for (const [ids, msg] of g.outbox()) for (const x of pages) if (ids.includes(x.p.id)) x.client.heard(JSON.parse(JSON.stringify(msg))); };
  const pump = async (done, rounds = 200) => {
    for (let r = 0; r < rounds && !done(); r++) {
      g.step(clock.now);
      deliver();
      for (const x of pages) await x.client.act(g.stateFor(x.p).blind, x.seat);
      await g.debug.blind.debug.settled();
      deliver();
    }
  };
  return { g, pages, clock, pump, deliver };
};

test("a blind hand: the people shuffle, the table never sees their hole cards, each opens their own, and the hand settles", { timeout: 180000 }, async () => {
  const { g, pages, clock, pump } = setup();
  const rules = g.debug.rules, before = rules.snapshot(null).seats.reduce((n, s) => n + (s ? s.stack + (s.rack || 0) : 0), 0);
  clock.now += FIRST_DEAL_MS;
  await pump(() => rules.playing && !g.debug.blind.waiting, 400);
  assert.ok(rules.playing, `dealt (phase ${g.debug.blind.phase})`);
  assert.equal(rules.snapshot(null).blind, true);
  // The table knows its NPCs' cards (it holds their keys) and none of the people's.
  const plan = rules.plan();
  for (const x of pages) for (const i of plan.holes[x.seat].positions) assert.equal(rules.known(i), false, `seat ${x.seat}'s card at ${i} unknown to the table`);
  const mine = pages.map((x) => x.client.cards(x.seat, g.stateFor(x.p).blind.mine));
  assert.ok(mine.every((c) => c && c.length === 2 && c.every(Number.isInteger)), JSON.stringify(mine));
  assert.equal(new Set(mine.flat()).size, 4, "four different cards");
  // Nor does the table's saved record hold a person's card or position among what it knows.
  const kept = g.save().rules.known, theirs = new Set(pages.flatMap((x) => plan.holes[x.seat].positions));
  assert.ok(kept.every(([i]) => !theirs.has(i)), JSON.stringify(kept));
  // Play it out: the people check or call, the NPCs act on their clocks, each street waits for its shares.
  for (let r = 0; r < 400 && rules.playing; r++) {
    const s = rules.snapshot(null), who = s.seats[s.turn], x = who && pages.find((y) => `u${y.p.id}` === who.id);
    if (x && !g.debug.blind.waiting) {
      const l = rules.snapshot(who.id).legal;
      g.message(x.p, { t: "act", a: l.check ? "check" : "call", h: s.hand, v: s.version }, clock.now);
    } else clock.now += 2000;
    await pump(() => false, 1);
  }
  const end = rules.snapshot(null);
  assert.equal(end.phase, "showdown", "the hand reached its end");
  assert.ok(end.board.every(Number.isInteger) && end.board.length === 5 || end.result && !end.result.revealed, "the board opened, or the hand was won by folds");
  assert.equal(end.seats.reduce((n, s) => n + (s ? s.stack + (s.rack || 0) : 0), 0), before, "no chip made or lost");
  assert.equal(g.debug.blind.active, false);
});

test("a person whose key never comes is a misdeal: nothing dealt, logged, and they stand at the next hand", { timeout: 30000 }, async () => {
  const { g, pages, clock, pump } = setup();
  clock.now += FIRST_DEAL_MS;
  g.step(clock.now);
  assert.equal(g.debug.blind.phase, "keys");
  await pages[0].client.act(g.stateFor(pages[0].p).blind ?? null, pages[0].seat);
  // (page 1 heard the start; page 2 never answers)
  g.outbox().forEach(([, m]) => pages[0].client.heard(m));
  await pages[0].client.act(g.stateFor(pages[0].p).blind, pages[0].seat);
  await g.debug.blind.debug.settled();
  clock.now += KEY_MS;
  g.step(clock.now);
  const entry = g.keptWrites().map(([, v]) => v).find((v) => v && v.reason);
  assert.equal(entry.reason, "blind-missing");
  assert.deepEqual(entry.seats, [pages[1].seat]);
  assert.ok(REASONS.includes("blind-missing") && REASONS.includes("blind-proof"));
  assert.equal(g.debug.rules.playing, false);
  assert.equal(g.debug.people.get(2).standing, true);
  void pump;
});

test("a shuffle whose proof fails is named by the other page, checked by the table, and its shuffler blamed", { timeout: 120000 }, async () => {
  const { g, pages, clock, pump } = setup(1.7e12, 2);
  clock.now += FIRST_DEAL_MS;
  await pump(() => g.stateFor(pages[0].p).proof.misdeal !== null, 200);
  const entry = g.keptWrites().map(([, v]) => v).find((v) => v && v.reason);
  assert.equal(entry.reason, "blind-proof");
  assert.deepEqual(entry.seats, [pages[1].seat], "the page that sent the bad shuffle, not the one that named it");
});
