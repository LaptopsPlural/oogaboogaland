// Valhodl's saved progress: who may read and write it, what a write may claim, and a stale write's answer; and the
// Keep object's word on each player's level.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createKeepProgressHandler, dataOf, purseOf } from "../src/keep-progress.js";
import { keep } from "../src/games/keep.js";

const SITE = "https://obl.example", P = globalThis.BL.keepProgress;
// A D1 that holds one table in a Map, answering the handler's two statements.
const database = () => {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      return { bind: (...a) => ({
        first: async () => { const r = rows.get(a[0]); return r ? { ...r } : null; },
        run: async () => {
          const [id, data, revision, updated, was, credit] = a, r = rows.get(id);
          if (r && r.revision !== was) return { meta: { changes: 0 } };
          rows.set(id, { data, revision, updated_at: updated, credit });
          return { meta: { changes: 1 } };
        }
      }) };
    }
  };
};
const record = (xp, bananas = 0) => ({ p: { xp, shipXp: 0, mastery: {}, ships: [], upgrades: {} }, purse: { bananas, owned: [], active: null, levels: {}, use: {} }, quests: {} });
const setup = (signedIn = true) => {
  let clock = 1_000_000;
  const env = { SITE_ORIGIN: SITE, DB: database() };
  const handler = createKeepProgressHandler(async () => signedIn ? { player: { id: 7 }, session: {} } : null, () => clock);
  const call = (method, body, origin = SITE) => handler(new Request(`${SITE}/api/keep/progress`, { method, headers: { origin, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env);
  return { env, call, wait: (s) => { clock += s * 1000; } };
};

test("rule: progress is read and written only by its signed-in account, from the site", async () => {
  const { call } = setup(false);
  assert.equal((await call("GET")).status, 401);
  const other = setup();
  assert.equal((await other.call("GET", null, "https://evil.example")).status, 403);
  const first = await (await other.call("GET")).json();
  assert.deepEqual(first, { revision: 0, data: null, summary: null });
});

test("rule: a write is checked whole and refused when malformed", async () => {
  const { call } = setup();
  assert.equal((await call("PUT", { revision: 0, data: { p: { xp: -1, shipXp: 0 }, purse: record(0).purse, quests: {} } })).status, 400);
  assert.equal((await call("PUT", { revision: 0, data: { ...record(10), purse: { bananas: 1, owned: ["nothing"] } } })).status, 400);
  assert.equal(dataOf(record(10)).p.xp, 10);
});
test("rule: a purse saved before the dagger went reads with the sword in its place and its levels on the three", () => {
  const old = purseOf({ bananas: 7, owned: ["dagger", "wand", "staff"], active: "dagger", levels: { wand: 3, staff: 4 }, use: { staff: 3 } });
  assert.deepEqual(old, { v: 2, bananas: 7, owned: ["sword", "wand", "staff"], active: "sword", levels: { wand: 2, staff: 3 }, use: { staff: 2 } });
  assert.deepEqual(purseOf({ bananas: 0, owned: ["dagger", "sword"], active: "sword" }).owned, ["sword"], "one sword, not two");
  assert.equal(purseOf({ v: 2, bananas: 0, owned: ["dagger"], active: null }), null, "a new purse holds no dagger");
  assert.equal(purseOf({ v: 2, bananas: 0, owned: ["sword"], active: null, levels: { sword: 4 } }), null, "nor a fourth level");
});

test("rule: a first write brings in at most the import's worth, and later ones at most what time allows", async () => {
  const { call, wait } = setup();
  const one = await (await call("PUT", { revision: 0, data: record(90000, 99999) })).json();
  assert.equal(one.cut, true);
  assert.ok(one.data.p.xp < 2000 && one.data.purse.bananas === 500, "the import is bounded");
  wait(60);
  const two = await (await call("PUT", { revision: one.revision, data: record(one.data.p.xp + 500, 500) })).json();
  assert.equal(two.cut, false);
  assert.equal(two.data.p.xp, one.data.p.xp + 500);
  wait(1);
  const three = await (await call("PUT", { revision: two.revision, data: record(98000, 500) })).json();
  assert.equal(three.cut, true);
  assert.ok(three.data.p.xp < 98000, "a level 21 claimed at once is cut back");
});

test("regression: back-to-back writes each claimed two minutes' slack and reached level 21 in about fourteen; now they share one pool", async () => {
  const { call, wait } = setup();
  let r = await (await call("PUT", { revision: 0, data: record(0) })).json(), gained = 0;
  for (let i = 0; i < 20; i++) {
    wait(1);
    const next = await (await call("PUT", { revision: r.revision, data: record(r.data.p.xp + 7000, 0) })).json();
    gained += next.data.p.xp - r.data.p.xp; r = next;
  }
  assert.ok(gained <= P.POOL.xp + 20 * P.allowance(1).xp, `twenty writes a second apart gain at most one pool and twenty seconds' play (${gained})`);
  assert.ok(P.levelOf(r.data.p.xp) < 10, "nowhere near level 21");
  wait(P.POOL.xp / P.allowance(1).xp);
  const later = await (await call("PUT", { revision: r.revision, data: record(r.data.p.xp + 5000, 0) })).json();
  assert.equal(later.cut, false, "after two quiet minutes a quest's burst fits again");
});

test("regression: the pool cut Old Gunnar's last quest (4,000 ship XP) for good; a quest done pays its own reward on top, once", async () => {
  const { call, wait } = setup();
  const start = { ...record(5000, 100), p: { ...record(5000).p, shipXp: 20000, done: ["lanes", "outpost", "redgalleon"] } };
  let r = await (await call("PUT", { revision: 0, data: start })).json();
  wait(2);
  const done = { ...r.data, p: { ...r.data.p, xp: r.data.p.xp + 4000, shipXp: r.data.p.shipXp + 4000, done: [...r.data.p.done, "wall"] }, purse: { ...r.data.purse, bananas: r.data.purse.bananas + 2000 } };
  const two = await (await call("PUT", { revision: r.revision, data: done })).json();
  assert.equal(two.cut, false, "the wall's reward is kept whole");
  assert.equal(two.data.p.shipXp, r.data.p.shipXp + 4000);
  wait(2);
  const again = { ...two.data, p: { ...two.data.p, xp: two.data.p.xp + 4000, shipXp: two.data.p.shipXp + 4000 } };
  const three = await (await call("PUT", { revision: two.revision, data: again })).json();
  assert.equal(three.cut, true, "the same quest claimed again is cut back to what time allows");
});

test("rule: the server answers each record's level, rank, ship level and ship rank from what it stored", async () => {
  const { call, wait } = setup();
  const one = await (await call("PUT", { revision: 0, data: { ...record(1000), p: { ...record(1000).p, shipXp: 700 } } })).json();
  assert.deepEqual(one.summary, { level: 4, rank: "Karl", shipLevel: 2, shipRank: "Deckhand", xp: 1000, shipXp: 700 });
  wait(5);
  const read = await (await call("GET")).json();
  assert.deepEqual(read.summary, one.summary);
});

test("rule: a write on an old revision is refused with what is stored", async () => {
  const { call } = setup();
  const one = await (await call("PUT", { revision: 0, data: record(100) })).json();
  const stale = await call("PUT", { revision: 0, data: record(200) });
  assert.equal(stale.status, 409);
  const body = await stale.json();
  assert.equal(body.revision, one.revision);
  assert.equal(body.data.p.xp, 100);
});

test("rule: the Keep object tells the land each player's level and counts their level-ups", () => {
  const game = keep.create(), a = { id: 1 }, b = { id: 2 };
  assert.equal(keep.parse({ t: "lv", lv: 0 }), null);
  assert.equal(keep.parse({ t: "lv", lv: 22 }), null);
  assert.equal(game.message(a, keep.parse({ t: "lv", lv: 3 })), true);
  assert.equal(game.message(a, keep.parse({ t: "lv", lv: 3 })), false);
  game.message(b, keep.parse({ t: "lv", lv: 1 }));
  game.message(a, keep.parse({ t: "lv", lv: 4 }));
  assert.deepEqual(game.state().lv, [[1, 4, 1], [2, 1, 0]]);
  game.leave(a);
  assert.deepEqual(game.state().lv, [[2, 1, 0]]);
  assert.equal(game.save(), null, "levels are never saved");
});

test("rule: the Keep hands on each player's ship, weapon and attacks, checked, and keeps the latest weapon for whoever comes in", () => {
  const game = keep.create(), a = { id: 1, display: "Ann" };
  assert.equal(keep.parse({ t: "ship", k: "raft", x: 0, z: 0, yaw: 0, v: 0, hp: 3, sink: -1 }), null, "no such kind of ship");
  assert.equal(keep.parse({ t: "ship", k: "small", x: "far", z: 0, yaw: 0, v: 0, hp: 3, sink: -1 }), null);
  assert.equal(keep.parse({ t: "arm", id: "spoon", level: 1 }), null);
  assert.equal(keep.parse({ t: "arm", id: "dagger", level: 1 }), null, "the dagger is gone");
  assert.equal(keep.parse({ t: "arm", id: "sword", level: 4 }), null, "three levels a weapon");
  assert.equal(keep.parse({ t: "atk", k: "dance", x: 0, y: 0, z: 0, yaw: 0 }), null);
  const ship = keep.parse({ t: "ship", k: "small", x: 9000, z: -12.3, yaw: 1, v: 5, hp: 3, sink: -1, helm: 1 });
  assert.equal(ship.x, 2000, "held inside the land's bounds");
  assert.deepEqual(game.message(a, ship), { relay: { t: "ship", k: "small", x: 2000, z: -12.3, yaw: 1, v: 5, hp: 3, sink: -1, helm: true, use: false, max: 30 } });
  game.message(a, keep.parse({ t: "arm", id: "sword", level: 3 }));
  const hit = game.message(a, keep.parse({ t: "atk", k: "cast", x: 1, y: 2, z: 3, yaw: 0.5, dx: 0, dy: 0.1, dz: 1, w: "wand", lv: 2 }));
  assert.equal(hit.relay.k, "cast"); assert.equal(hit.relay.w, "wand");
  assert.deepEqual(game.state().ships, [[1, "small", 2000, -12.3, 1, 5, 3, -1, 1, "Ann", 30]]);
  assert.deepEqual(game.state().arms, [[1, "sword", 3]]);
  game.leave(a);
  assert.deepEqual(game.state().arms, [], "the weapon goes with the player");
  assert.deepEqual(game.state().ships, [[1, "small", 2000, -12.3, 1, 5, 3, -1, 0, "Ann", 30]], "the ship stays, steered by nobody");
  game.message(a, keep.parse({ t: "ship", k: "small", off: 1 }));
  assert.deepEqual(game.state().ships, [], "sunk or put away, she is gone");
});

test("rule: one ship and one rowboat a player, kept an hour past their last use and through a restart, and a gun manned by one player alone", () => {
  const game = keep.create(), a = { id: 1, display: "Ann" }, b = { id: 2, display: "Bo" }, c = { id: 3 };
  let now = 1e9;
  const at = (k, x, helm = 1) => keep.parse({ t: "ship", k, x, z: 0, yaw: 0, v: 0, hp: 3, sink: -1, helm });
  game.join(a, now);
  game.message(a, at("small", 10), now);
  game.message(a, at("small", 20), now);
  game.message(a, at("row", 30), now);
  assert.deepEqual(game.state().ships.map((r) => [r[0], r[1], r[2]]), [[1, "small", 20], [1, "row", 30]], "one of each kind a player");
  // The rowboat left at a dock: unused for an hour, it goes as the land ticks.
  game.message(a, at("row", 30, 0), now);
  now += 30 * 60000;
  game.message(a, at("small", 25), now);
  assert.equal(game.step(now), false);
  now += 31 * 60000;
  assert.equal(game.step(now), true, "the rowboat's hour is up");
  assert.deepEqual(game.state().ships.map((r) => r[1]), ["small"]);
  // Standing aboard keeps her.
  game.message(a, keep.parse({ t: "ship", k: "small", x: 25, z: 0, yaw: 0, v: 0, hp: 3, sink: -1, use: 1 }), now + 50 * 60000);
  assert.equal(game.step(now + 70 * 60000), false, "still used 50 minutes on");
  now += 70 * 60000;
  // Guns: one player a gun, and a gun of a ship that is not there is no gun.
  assert.equal(game.message(b, keep.parse({ t: "gun", o: 1, k: "galleon", g: 0 }), now), null, "no galleon of Ann's");
  assert.ok(game.message(b, keep.parse({ t: "gun", o: 1, k: "small", g: 0 }), now).relay);
  assert.equal(game.message(c, keep.parse({ t: "gun", o: 1, k: "small", g: 0 }), now), null, "already manned");
  assert.ok(game.message(c, keep.parse({ t: "gun", o: 1, k: "small", g: 1 }), now).relay);
  assert.deepEqual(game.state().guns, [[2, 1, "small", 0], [3, 1, "small", 1]]);
  game.leave(b);
  assert.deepEqual(game.state().guns, [[3, 1, "small", 1]], "let go as they leave");
  assert.ok(game.message(c, keep.parse({ t: "shot", x: 1, y: 2, z: 3, vx: 4, vy: 5, vz: 6, f: 1 })).relay, "a ball handed on");
  // A crewmate mends her a point at a time, never past her hull.
  game.message(a, keep.parse({ t: "ship", k: "small", x: 25, z: 0, yaw: 0, v: 0, hp: 1, sink: -1, helm: 0, max: 4 }), now);
  assert.ok(game.message(c, keep.parse({ t: "mend", o: 1, k: "small", n: 1 }), now).relay);
  assert.equal(game.state().ships[0][6], 2);
  for (let i = 0; i < 5; i++) game.message(c, keep.parse({ t: "mend", o: 1, k: "small", n: 1 }), now);
  assert.equal(game.state().ships[0][6], 4, "no more than her hull");
  assert.equal(game.message(c, keep.parse({ t: "mend", o: 9, k: "small", n: 1 }), now), null, "no such ship");
  // A restart keeps the ship (steered by nobody) and, past the quest's ten minutes, not the quest.
  const data = game.save(), again = keep.create();
  assert.ok(data, "a ship lying about is a record");
  assert.equal(again.restore(data, now + 20 * 60000, now), true);
  assert.deepEqual(again.state().ships.map((r) => [r[0], r[1], r[8], r[9]]), [[1, "small", 0, "Ann"]]);
  assert.equal(keep.keepMs, 60 * 60000, "the record outlasts its players an hour");
});

test("rule: the Keep runs the land's raiders while anyone is in it, hunting whoever is afloat, and names whose guns sank one", () => {
  const game = keep.create(), a = { id: 1 }, b = { id: 2 };
  assert.equal(game.running(), false, "nobody here: no tick");
  game.join(a);
  assert.equal(game.running(), true);
  const rows = game.state().sea.rows;
  assert.equal(rows.length, globalThis.BL.keepSeaSim.SHARED().length, "a row a raider of no quest");
  // A rowboat beside the first raider's mooring: within a few seconds she hunts it and fires.
  const [x, z] = rows[0];
  game.message(a, keep.parse({ t: "ship", k: "row", x: x + 100, z, yaw: 0, v: 0, hp: 3, sink: -1, helm: 1 }));
  let now = 1e6;
  for (let i = 0; i < 300; i++) game.step(now += 100);
  const sea = game.state().sea;
  assert.equal(sea.rows[0][6], 1, "she hunts the boat");
  assert.ok(sea.ev.some((e) => e[1] === "fire" && e[2] === 0), "and fires on it");
  assert.equal(keep.parse({ t: "hit", r: 999, n: 1 }), null, "no raider past the list");
  game.message(b, keep.parse({ t: "hit", r: 0, n: 2, mine: false }));
  game.message(a, keep.parse({ t: "hit", r: 0, n: 20, mine: true }));
  const sink = game.state().sea.ev.find((e) => e[1] === "sink");
  assert.deepEqual(sink.slice(1), ["sink", 0, 1], "sunk by player 1's own gun");
  game.message(a, keep.parse({ t: "ship", k: "row", off: 1 }));
  game.leave(a);
  assert.equal(game.running(), true, "player 2 is still here");
  game.leave(b);
  assert.equal(game.running(), false, "and once nobody is, no tick");
});

test("rule: the Keep runs the land's enemies for whoever stands near them, and names whose blow brought one down", () => {
  const game = keep.create(), a = { id: 1 }, b = { id: 2 }, F = globalThis.BL.keepFoesSim;
  game.join(a); game.join(b);
  assert.deepEqual(game.state().land.rows, [], "nobody stands near any: none is sent");
  // Player 1 a few metres from the first of Cold Storj's enemies, on its ground: it wakes and comes for them.
  const ogre = game.debug.land.foes[0], q = F.posts()[0].post;
  game.message(a, keep.parse({ t: "pos", x: q.x + 6, y: ogre.y, z: q.z }));
  let now = 1e6;
  // Its grace on standing at its post first (6 s), then it comes.
  for (let i = 0; i < 70; i++) game.step(now += 100);
  const row = game.state().land.rows.find((r) => r[0] === 0);
  assert.ok(row, "it is sent");
  assert.equal(row[10], 1, "it hunts player 1");
  assert.equal(keep.parse({ t: "fhit", f: 9999, n: 1 }), null, "no enemy past the list");
  assert.equal(keep.parse({ t: "pos", x: "a", y: 0, z: 0 }), null, "a stand is checked");
  game.message(b, keep.parse({ t: "fhit", f: 0, n: 3, mine: true }));
  game.message(a, keep.parse({ t: "fhit", f: 0, n: 64, mine: true, push: 2, dx: 1, dz: 0 }));
  const die = game.state().land.ev.find((e) => e[1] === "die");
  assert.deepEqual(die.slice(1), ["die", 0, 1, 0], "brought down by player 1's blow");
  game.message(a, keep.parse({ t: "fhit", f: 0, n: 5, mine: true }));
  assert.equal(game.state().land.ev.filter((e) => e[1] === "die").length, 1, "a fallen one falls once");
  for (let i = 0; i < 700; i++) game.step(now += 100);
  assert.ok(game.state().land.ev.some((e) => e[1] === "home" && e[2] === 0), "and stands at its post again after its time");
  game.message(a, keep.parse({ t: "pos", off: 1 }));
});

test("rule: a saved copy keeps the sailing weapons bought and refuses one it does not know", () => {
  const P = globalThis.BL.keepProgress;
  assert.deepEqual(P.load({ xp: 0, shipXp: 0, gear: ["thor"] }).gear, ["thor"]);
  assert.equal(P.load({ xp: 0, shipXp: 0, gear: ["mjolnir"] }), null);
  assert.deepEqual(P.load({ xp: 0, shipXp: 0 }).gear, [], "an older save has none");
  const short = P.load({ xp: 0, shipXp: 0 });
  assert.equal(P.canBuyGear(short, "thor").ok, false, "not below its ship level");
  const there = P.load({ xp: 0, shipXp: P.SHIP_TOTAL[7] });
  assert.deepEqual(P.canBuyGear(there, "thor"), { ok: true, ship: 7, level: 1, price: 2000 });
});

test("regression: the Keep's raiders fired through a player's smoke screen; one under it is hunted but not fired on", () => {
  const SEA = globalThis.BL.keepSeaSim;
  const sim = SEA.create({ seed: 3 }), w = sim.ships[0], g = w.g;
  const T = { id: 9, x: g.x + Math.cos(g.yaw) * 60, z: g.z - Math.sin(g.yaw) * 60, yaw: g.yaw, v: 0, y: -4.8, r: 4, smoke: true };
  for (let i = 0; i < 300; i++) sim.step(0.1, [T]);
  assert.ok(w.hunting, "she hunts them");
  assert.equal(sim.events.filter((e) => e[1] === "fire").length, 0, "but fires nothing through the smoke");
  T.smoke = false;
  for (let i = 0; i < 300; i++) sim.step(0.1, [T]);
  assert.ok(sim.events.some((e) => e[1] === "fire"), "and fires once it clears");
  const game = keep.create(Date.now(), {}), p = { id: 9, login: "a" };
  game.join(p);
  assert.ok(keep.parse({ t: "ship", k: "small", x: 0, z: 0, yaw: 0, v: 0, hp: 3, max: 3, sink: -1, helm: true, sm: 6 }).sm === 6, "the screen rides the ship's word");
});

test("regression: two tabs' saves each kept one whole copy, so one tab's purchase was undone by the other's ship XP; now each keeps what it added", () => {
  const order = (id, step) => ["active", "hunt", "report", "done"].indexOf(step);
  const base = { p: { ...P.fresh(), xp: 1000, shipXp: 500 }, purse: { v: 2, bananas: 300, owned: ["sword"], active: "sword", levels: { sword: 1 }, use: {} }, quests: { crystal: "active" } };
  // Tab A bought the maul (bananas spent, a weapon owned); tab B earned a little ship XP and moved a quest on.
  const a = { ...base, p: { ...base.p }, purse: { ...base.purse, bananas: 200, owned: ["sword", "axe"], active: "axe" }, quests: { ...base.quests } };
  const b = { ...base, p: { ...base.p, shipXp: 501 }, purse: { ...base.purse }, quests: { crystal: "report" } };
  const m = P.merge(base, b, a, order);
  assert.deepEqual(m.purse.owned, ["sword", "axe"], "A's maul stays");
  assert.equal(m.purse.bananas, 200, "and its price stays spent");
  assert.equal(m.purse.active, "axe", "B never changed the weapon in hand, so A's stands");
  assert.equal(m.p.shipXp, 501, "B's ship XP is added");
  assert.equal(m.quests.crystal, "report", "the further step");
  assert.equal(base.purse.bananas, 300, "nothing given is changed");
});

test("regression: a write could drop a done quest and the next claim it again, paid each time on top of the pool; a done quest now stays done", async () => {
  const { call, wait } = setup();
  const start = { ...record(5000, 100), p: { ...record(5000).p, shipXp: 20000, done: ["lanes", "outpost", "redgalleon", "wall"] } };
  let r = await (await call("PUT", { revision: 0, data: start })).json();
  wait(2);
  const dropped = { ...r.data, p: { ...r.data.p, done: ["lanes", "outpost", "redgalleon"] } };
  const two = await (await call("PUT", { revision: r.revision, data: dropped })).json();
  assert.equal(two.cut, true, "a quest left out is put back, and the page told");
  assert.ok(two.data.p.done.includes("wall"));
  wait(2);
  const claimed = { ...two.data, p: { ...two.data.p, xp: two.data.p.xp + 4000, shipXp: two.data.p.shipXp + 4000 }, purse: { ...two.data.purse, bananas: two.data.purse.bananas + 2000 } };
  const three = await (await call("PUT", { revision: two.revision, data: claimed })).json();
  assert.equal(three.cut, true, "the wall's reward is not paid again");
  assert.ok(three.data.p.shipXp < two.data.p.shipXp + 4000);
});

test("regression: a write saved whose answer was lost, sent again, met a 409 and was merged in twice; the same write id is answered as saved", async () => {
  const { call, wait } = setup();
  const one = await (await call("PUT", { revision: 0, data: record(100, 50), w: "pagewrite.1" })).json();
  wait(5);
  const spend = record(150, 10);
  const two = await (await call("PUT", { revision: one.revision, data: spend, w: "pagewrite.2" })).json();
  assert.equal(two.revision, 2);
  // Its answer never reached the page, which sends the same write (same id, same revision) once more.
  const again = await call("PUT", { revision: one.revision, data: spend, w: "pagewrite.2" });
  assert.equal(again.status, 200, "no 409 for a write already saved");
  const body = await again.json();
  assert.equal(body.again, true);
  assert.equal(body.revision, 2);
  assert.equal(body.data.purse.bananas, 10, "the price spent once");
  const other = await call("PUT", { revision: one.revision, data: spend, w: "pagewrite.3" });
  assert.equal(other.status, 409, "another write on the old revision is still stale");
  assert.equal((await other.json()).unsaved, true, "and, its page's newest write being another, never saved");
  assert.equal((await call("PUT", { revision: 2, data: spend, w: "bad id!" })).status, 400, "a write id is checked");
});

test("regression: two tabs at a count's most merged past it, the copy failed to load and the page put an empty record in its place; the merge now stops at the most", () => {
  const order = () => 0;
  const base = { p: { ...P.fresh(), xp: P.MAX_XP - 10, shipXp: P.MAX_SHIP_XP - 1, mastery: { sword: P.MAX_MASTERY - 1 } }, purse: { v: 2, bananas: 0, owned: ["sword"], active: "sword", levels: {}, use: {} }, quests: {} };
  const tab = () => ({ ...base, p: { ...base.p, xp: P.MAX_XP, shipXp: P.MAX_SHIP_XP, mastery: { sword: P.MAX_MASTERY } }, purse: { ...base.purse } });
  const m = P.merge(base, tab(), tab(), order);
  assert.equal(m.p.xp, P.MAX_XP);
  assert.equal(m.p.shipXp, P.MAX_SHIP_XP);
  assert.equal(m.p.mastery.sword, P.MAX_MASTERY);
  assert.ok(P.load(m.p), "the merge loads");
});

test("regression: a lost write resent after another tab had saved met a 409 and was merged in twice; the server knows its last writes' ids", async () => {
  const { call, wait } = setup();
  const one = await (await call("PUT", { revision: 0, data: record(100, 300), w: "tabaaaaa.1" })).json();
  wait(5);
  // Tab A spends 60 bananas; it is saved, but the answer never reaches A.
  const spend = record(100, 240);
  assert.equal((await call("PUT", { revision: one.revision, data: spend, w: "tabaaaaa.2" })).status, 200);
  wait(5);
  // Tab B writes over it (it had merged A's spend in already).
  const b = await (await call("PUT", { revision: 2, data: record(150, 240), w: "tabbbbbb.1" })).json();
  assert.equal(b.revision, 3);
  // A sends its lost write again, as it sent it.
  const again = await call("PUT", { revision: one.revision, data: spend, w: "tabaaaaa.2" });
  assert.equal(again.status, 200, "known, so not stale");
  const body = await again.json();
  assert.equal(body.again, true);
  assert.equal(body.at, 2, "saved at the revision after the one it was sent on");
  assert.equal(body.revision, 3, "and the record as it stands now");
  assert.equal(body.data.purse.bananas, 240, "the spend once");
  // The page merges only what it played after the copy it sent onto what stands.
  const order = () => 0, mine = record(110, 240);
  const merged = P.merge(spend, mine, body.data, order);
  assert.equal(merged.purse.bananas, 240, "the 60 spent once, not twice");
  assert.equal(merged.p.xp, 160, "B's 50 and A's own 10 after its write");
});

test("regression: only the last eight write ids were kept, so a lost write resent after eight saves elsewhere was merged in twice; each page's newest write is kept", async () => {
  const { call, wait } = setup();
  const order = () => 0;
  const one = await (await call("PUT", { revision: 0, data: record(100, 300), w: "tabaaaaa.1" })).json();
  wait(5);
  // Tab A spends 60 of 300 bananas; it is saved, but the answer never reaches A, which goes offline.
  const spend = record(100, 240);
  assert.equal((await call("PUT", { revision: one.revision, data: spend, w: "tabaaaaa.2" })).status, 200);
  // Another device saves twelve times meanwhile.
  let rev = 2;
  for (let i = 1; i <= 12; i++) { wait(10); rev = (await (await call("PUT", { revision: rev, data: record(100 + i, 240), w: `tabbbbbb.${i}` })).json()).revision; }
  // A comes back and sends its lost write again.
  const again = await call("PUT", { revision: one.revision, data: spend, w: "tabaaaaa.2" });
  assert.equal(again.status, 200, "still known as saved");
  const body = await again.json();
  assert.equal(body.again, true);
  assert.equal(P.merge(spend, record(100, 240), body.data, order).purse.bananas, 240, "the 60 spent once");

  // A write that never arrived, sent again after another page saved: its page's newest write is another, so it is
  // answered as never saved, and the page merges it in once.
  const lost = record(100, 200);
  const stale = await call("PUT", { revision: one.revision, data: lost, w: "tabaaaaa.3" });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).unsaved, true);

  // A new page's first write, lost and sent again after another device saved: nothing past the revision it was sent
  // on has been dropped, so it was never saved either.
  const first = await call("PUT", { revision: one.revision, data: lost, w: "tabccccc.1" });
  assert.equal(first.status, 409);
  assert.equal((await first.json()).unsaved, true, "a first write is known as never saved");
});

test("regression: a new page's lost first write was taken as saved, keeping what it bought and refunding its price; it is known as never saved, and one truly unsure drops whole", async () => {
  const { call, wait } = setup();
  const order = () => 0;
  const start = { ...record(100, 300), purse: { bananas: 300, owned: ["sword"], active: "sword", levels: {}, use: {} } };
  const one = await (await call("PUT", { revision: 0, data: start, w: "tabaaaaa.1" })).json();
  // A new page buys the maul for 200; its first write never arrives.
  const bought = { ...one.data, purse: { ...one.data.purse, bananas: 100, owned: ["sword", "axe"] } };
  wait(5);
  // Another device saves meanwhile.
  const b = await (await call("PUT", { revision: one.revision, data: { ...one.data, p: { ...one.data.p, xp: 150 } }, w: "tabbbbbb.1" })).json();
  const resent = await call("PUT", { revision: one.revision, data: bought, w: "tabccccc.1" });
  assert.equal(resent.status, 409);
  const r = await resent.json();
  assert.equal(r.unsaved, true);
  const merged = P.merge(one.data, bought, r.data, order);
  assert.deepEqual([merged.purse.bananas, merged.purse.owned], [100, ["sword", "axe"]], "bought once, paid once");
  // Thirty-three other pages save after it: what would show it saved is dropped, and it is unsure.
  let rev = b.revision;
  for (let i = 0; i < 33; i++) { wait(1); rev = (await (await call("PUT", { revision: rev, data: r.data, w: `page${String(i).padStart(4, "0")}.1` })).json()).revision; }
  const lone = await (await call("PUT", { revision: one.revision, data: bought, w: "tabddddd.1" })).json();
  assert.equal(lone.unsaved, false, "with entries past its revision dropped, unsure");
  // Taken as saved, its merge brings back neither the price nor the maul.
  const taken = P.merge(bought, { ...bought, p: { ...bought.p, xp: bought.p.xp + 5 } }, lone.data, order);
  assert.deepEqual([taken.purse.bananas, taken.purse.owned], [300, ["sword"]], "neither the spend nor what it bought");
  assert.equal(taken.p.xp, lone.data.p.xp + 5, "what was played after it is kept");
});

test("regression: an unsure write taken as saved kept a rank bought on top of its own at only the later price; the stored copy now shows it was never saved", () => {
  const order = () => 0;
  const at = (hull, bananas, sword) => ({ ...record(100, bananas), p: { ...record(100).p, upgrades: hull ? { small: { hull } } : {} }, purse: { bananas, owned: ["sword"], active: "sword", levels: sword ? { sword } : {}, use: {} } });
  // The account holds hull rank 0 and 1,000 bananas; the lost write bought rank 1 for 200 and the page then rank 2 for 600.
  const stored = at(0, 1000), sent = at(1, 800), mine = at(2, 200);
  assert.equal(P.holds(stored, sent, stored), false, "the stored copy lacks rank 1: never saved");
  const once = P.merge(stored, mine, stored, order);
  assert.deepEqual([once.p.upgrades.small.hull, once.purse.bananas], [2, 200], "both ranks, both paid");
  // Merged against the copy it sent anyway, a rank stacked past one the stored copy lacks is credited only as raised.
  const shy = P.merge(sent, mine, stored, order);
  assert.deepEqual([shy.p.upgrades.small.hull, shy.purse.bananas], [1, 400], "one rank, one price");
  // Weapon levels the same.
  assert.equal(P.holds(at(0, 1000), at(0, 800, 2), at(0, 1000)), false, "a level the stored copy lacks: never saved");
  const lv = P.merge(at(0, 800, 2), at(0, 200, 3), at(0, 1000), order);
  assert.equal(lv.purse.levels.sword, 2, "only the level raised since, on level 1");
  assert.ok(purseOf(lv.purse), "and the purse still loads");
  // Saved after all, the stored copy holds it.
  assert.equal(P.holds(at(1, 800), sent, stored), true);
});

test("regression: a quest step another device moved back made a saved write look never saved, counting its XP twice; quest steps no longer decide", () => {
  const STEPS = { cannon: ["tower", "battle", "report", "done"], outpost: ["sail", "battle", "report", "done"] };
  const order = (id, step) => (STEPS[id] || []).indexOf(step);
  const at = (xp, cannon, outpost) => ({ ...record(xp), quests: { cannon, outpost } });
  // The lost write took both quests to `battle` and earned 50 XP; another device then lost the tower and the siege,
  // moving both back, and saved 20 XP more. The write was saved.
  const base = at(100, "tower", "sail"), sent = at(150, "battle", "battle"), stored = at(170, "tower", "sail");
  assert.equal(P.holds(stored, sent, base), true, "a step moved back is no proof the write was never saved");
  const merged = P.merge(sent, { ...sent, p: { ...sent.p, xp: 155 } }, stored, order);
  assert.equal(merged.p.xp, 175, "the write's 50 XP counted once, with what was played after it");
});
