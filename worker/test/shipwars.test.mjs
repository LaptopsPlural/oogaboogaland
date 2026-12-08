// ShipWars' leaderboard (worker/src/shipwars.js) over the migrations' own tables: a match recorded once, the top
// five captains a faction in order, crew never among them, and a deleted account's rows gone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { record, board, handleShipWars } from "../src/shipwars.js";

const fresh = () => {
  const db = memoryD1(new URL("../migrations/", import.meta.url));
  for (let id = 1; id <= 8; id++) db.raw.prepare("INSERT INTO players (id, login, display, created_at, last_login_at) VALUES (?, ?, ?, 0, 1)").run(id, "login" + id, id === 2 ? "Bea" : null);
  return db;
};
const win = (winner, ids) => ({ winner, loser: winner === "bigbtc" ? "pleb" : "bigbtc", captains: ids.map((id) => ({ id, name: "x" })) });

test("rule: a match is a win and a loss, and a win for each winning captain", async () => {
  const db = fresh();
  assert.equal(await record(db, win("pleb", [1, 2]), 100), true);
  assert.equal(await record(db, win("pleb", [2]), 200), true);
  assert.equal(await record(db, win("bigbtc", [3]), 300), true);
  assert.equal(await record(db, { winner: null, loser: null, captains: [] }, 400), false, "a draw records nothing");
  assert.equal(await record(db, win("pleb", [999]), 500), true, "a captain with no account keeps no entry");
  const b = await board(db);
  assert.deepEqual([b.factions.pleb.wins, b.factions.pleb.losses, b.factions.bigbtc.wins, b.factions.bigbtc.losses], [3, 1, 1, 3]);
  assert.deepEqual(b.factions.pleb.top, [{ name: "Bea", login: "login2", wins: 2 }, { name: "login1", login: "login1", wins: 1 }]);
  assert.deepEqual(b.factions.bigbtc.top, [{ name: "login3", login: "login3", wins: 1 }]);
});

test("rule: the board lists five a faction, most wins first and the latest win first among equals", async () => {
  const db = fresh();
  for (let id = 1; id <= 7; id++) await record(db, win("bigbtc", [id]), id * 10);
  await record(db, win("bigbtc", [4]), 999);
  const top = (await board(db)).factions.bigbtc.top;
  assert.deepEqual(top.map((r) => r.login), ["login4", "login7", "login6", "login5", "login3"]);
  assert.equal(top[0].wins, 2);
});

test("rule: deleting an account takes its wins off the board, and the route answers anyone", async () => {
  const db = fresh();
  await record(db, win("pleb", [5]), 10);
  db.raw.prepare("DELETE FROM players WHERE id = 5").run();
  assert.deepEqual((await board(db)).factions.pleb.top, []);
  const res = await handleShipWars(new Request("https://obl.example/api/shipwars"), { DB: db });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).factions.pleb.wins, 1, "the faction's tally stays");
  assert.equal((await handleShipWars(new Request("https://obl.example/api/shipwars", { method: "POST" }), { DB: db })).status, 405);
  assert.equal((await handleShipWars(new Request("https://obl.example/api/shipwars"), {})).status, 503);
});

test("regression: GET /api/shipwars read D1 on every request; now one read goes in the edge cache and the next is served from it", async () => {
  const { createShipWars } = await import("../src/shipwars.js");
  const db = fresh(), store = new Map(), cache = { match: async (k) => store.get(k.url) || null, put: async (k, r) => { store.set(k.url, r); } };
  let reads = 0;
  const counting = { prepare: (sql) => { reads++; return db.prepare(sql); } };
  const waits = [], ctx = { waitUntil: (p) => waits.push(p) }, handler = createShipWars(() => cache);
  const one = await handler(new Request("https://obl.example/api/shipwars?x=1"), { DB: counting }, ctx);
  await Promise.all(waits);
  assert.equal(one.status, 200);
  const after = reads;
  const two = await handler(new Request("https://obl.example/api/shipwars?y=2"), { DB: counting }, ctx);
  assert.equal(two.status, 200);
  assert.equal(reads, after, "the second, whatever its query, is the cache's");
});
