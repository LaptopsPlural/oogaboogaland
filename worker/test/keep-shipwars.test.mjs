// ShipWars' rules (src/js/keep-shipwars.js): the lobby on the dock, the fleets it deals, hits the server checks,
// sinks and respawns, the storm, the shards and the result the leaderboard keeps.
import { test } from "node:test";
import assert from "node:assert/strict";
import "../../src/js/keep-layout.js";
import "../../src/js/keep-shipwars.js";
import { keep } from "../src/games/keep.js";

const L = globalThis.BL.keepLayout, SW = globalThis.BL.keepShipWars, S = L.SHIPWARS, P = SW.PHASE, T = SW.T;
const at = (f, id, name = "p" + id) => ({ id, name, x: S.zones[f].x, y: S.y, z: S.zones[f].z });
const run = (m, seconds, people = [], dt = 0.1) => { for (let i = 0; i < Math.round(seconds / dt); i++) m.step(dt, people); };
// A match begun with `a` players for BIG BTC (ids 1..a) and `b` for PLEB ARMY (ids 101..).
const battle = (a, b, seed = 7) => {
  const m = SW.create({ seed }), people = [];
  for (let i = 0; i < a; i++) people.push(at(0, 1 + i));
  for (let i = 0; i < b; i++) people.push(at(1, 101 + i));
  m.step(0.1, people);
  for (const p of people) m.ready(p.id, true);
  run(m, T.countdown + 0.3, people);
  assert.equal(m.phase, P.battle);
  return m;
};
const shipsOf = (m, f) => m.ships.filter((w) => w.f === f);
// Sails ship `w` to (x, z) in steps its captain's page could have made.
const sail = (m, w, x, z) => {
  for (let i = 0; i < 400 && Math.hypot(w.x - x, w.z - z) > 1; i++) {
    const d = Math.hypot(x - w.x, z - w.z), k = Math.min(1, 3 / d);
    m.step(0.1, []);
    assert.ok(m.move(w.captain, w.s, w.x + (x - w.x) * k, w.z + (z - w.z) * k, 0, 8), "a captain's own move is taken");
  }
};

test("the lobby wants someone on each side and everyone ready", () => {
  const m = SW.create({ seed: 1 });
  m.step(0.1, []);
  assert.equal(m.phase, P.idle);
  const one = [at(0, 1)];
  m.step(0.1, one);
  assert.equal(m.phase, P.lobby, "someone in a zone opens the lobby");
  assert.ok(m.ready(1, true));
  run(m, 5, one);
  assert.equal(m.phase, P.lobby, "one faction alone never starts");
  const two = [at(0, 1), at(1, 2), at(1, 3)];
  m.step(0.1, two); m.ready(2, true);
  run(m, 5, two);
  assert.equal(m.phase, P.lobby, "not while someone in a zone is not ready");
  assert.equal(m.ready(9, true), false, "someone outside the zones readies nothing");
  m.ready(3, true); m.step(0.1, two);
  assert.equal(m.phase, P.countdown);
  run(m, T.countdown + 0.2, two);
  assert.equal(m.phase, P.battle);
  assert.equal(m.factionOf(1), 0); assert.equal(m.factionOf(3), 1);
});

test("someone who walks out of their zone is out of the lobby, and the wait starts without the unready", () => {
  const m = SW.create({ seed: 2 });
  m.step(0.1, [at(0, 1), at(1, 2)]); m.ready(1, true);
  m.step(0.1, [at(1, 2)]);
  assert.equal(m.state().lobby.length, 1, "left the zone");
  const people = [at(0, 1), at(0, 4), at(1, 2)];
  m.step(0.1, people); m.ready(1, true); m.ready(2, true);
  run(m, T.lobbyWait - 1, people);
  assert.equal(m.phase, P.lobby);
  run(m, 2, people);
  assert.equal(m.phase, P.countdown, "after the wait it starts with those ready");
  run(m, T.countdown + 0.2, people);
  assert.equal(m.inMatch(4), false, "the one not ready is left out");
  assert.equal(m.inMatch(1), true);
});

test("fleets: a ship for every three, captains first come, class by crew", () => {
  for (const [n, ships, classes] of [[1, 1, ["small"]], [2, 1, ["large"]], [3, 1, ["large"]], [4, 2, ["large", "large"]], [5, 2, ["large", "large"]], [7, 3, ["large", "large", "large"]], [8, 3, ["large", "large", "large"]]]) {
    const m = battle(n, 1), mine = shipsOf(m, 0);
    assert.equal(mine.length, ships, `${n} players`);
    assert.deepEqual(mine.map((w) => w.k), classes, `${n} players' classes`);
    assert.deepEqual(mine.map((w) => w.captain), mine.map((w, i) => 1 + i), "the first to come are captains");
    assert.equal(mine.reduce((sum, w) => sum + w.crew.length, 0), n, "everyone is aboard a ship");
    assert.ok(mine.every((w) => w.crew.length <= SW.CREW));
  }
  const m = SW.create({ seed: 3 }), crowd = [];
  for (let i = 0; i < 11; i++) crowd.push(at(0, 1 + i));
  m.step(0.1, crowd);
  assert.equal(m.state().lobby.length, SW.MAX_SIDE, "a zone holds no more than the most a side");
});

test("a hit lands only from an enemy in range, no faster than the guns load", () => {
  const m = battle(1, 1), a = shipsOf(m, 0)[0], b = shipsOf(m, 1)[0];
  assert.equal(m.hit(1, b.s, 1), false, "out of range across the arena");
  sail(m, a, b.x + 60, b.z);
  assert.equal(m.hit(1, a.s, 1), false, "never their own ship");
  assert.equal(m.hit(55, b.s, 1), false, "nor from someone not in the match");
  const before = b.hp;
  assert.ok(m.hit(1, b.s, 1));
  assert.equal(b.hp, before - 1);
  let landed = 1;
  for (let i = 0; i < 20; i++) if (m.hit(1, b.s, 1)) landed++;
  assert.ok(landed <= SW.CLASS.small.guns + 1, "a burst is no more than her guns");
  assert.equal(m.gun(101, a.s, 0), false, "the other faction mans none of her guns");
  assert.ok(m.gun(1, a.s, 0));
  assert.equal(m.mend(101, a.s, 1), false, "nor mends her");
});

test("a sink scores once, the ship is back at her harbour, and the first to the target wins", () => {
  const m = battle(1, 1), a = shipsOf(m, 0)[0], b = shipsOf(m, 1)[0];
  sail(m, a, b.x + 60, b.z);
  const kill = () => { for (let i = 0; i < 400 && b.sink < 0; i++) { m.hit(1, b.s, 2); m.step(0.5, []); m.move(1, a.s, a.x, a.z, 0, 0); } };
  kill();
  assert.ok(b.sink >= 0);
  assert.deepEqual(m.state().score, [1, 0]);
  assert.equal(m.hit(1, b.s, 2), false, "a sinking ship takes no more");
  run(m, T.respawn + 0.5);
  assert.equal(b.sink, -1); assert.equal(b.hp, b.max);
  assert.ok(Math.hypot(b.x - S.harbours[1].x, b.z - S.harbours[1].z) < 1, "back at her harbour");
  assert.equal(m.move(101, b.s, b.x + 300, b.z, 0, 0), false, "her captain's page cannot throw her across the sea");
  for (let n = 1; n < m.state().target; n++) { sail(m, a, b.x + 60, b.z); kill(); if (m.phase === P.battle) run(m, T.respawn + 0.5); }
  assert.equal(m.phase, P.results);
  const r = m.takeResult();
  assert.equal(r.winner, "bigbtc"); assert.equal(r.loser, "pleb");
  assert.deepEqual(r.captains, [{ id: 1, name: "p1" }]);
  assert.equal(m.takeResult(), null, "the result is handed over once");
  run(m, T.results + 0.5);
  assert.equal(m.phase, P.idle);
});

test("the result names captains alone, a crew member who took the helm among them, and nobody on a draw", () => {
  const m = battle(3, 1), a = shipsOf(m, 0)[0];
  assert.deepEqual(a.crew, [1, 2, 3]);
  m.gone(1);
  run(m, T.leave + 0.5);
  assert.equal(a.captain, 2, "the next of her crew takes the helm");
  m.gone(101);
  run(m, T.leave + 0.5);
  assert.equal(m.phase, P.results, "a faction with nobody left loses");
  const r = m.takeResult();
  assert.equal(r.winner, "bigbtc");
  assert.deepEqual(r.captains.map((c) => c.id), [2], "the one driving at the end, never the crew");
  const d = battle(1, 1);
  for (const w of d.ships) { w.fx.shield = 1e9; }
  for (let i = 0; i < T.battle * 2 + 4 && d.phase === P.battle; i++) { for (const w of d.ships) { w.spawned = d.state().t; } d.step(0.5, []); for (const w of d.ships) if (w.sink < 0) w.hp = w.max; }
  assert.equal(d.phase, P.results);
  const draw = d.takeResult();
  assert.equal(draw.winner, null); assert.deepEqual(draw.captains, []);
});

test("the storm closes after half time and hurts only ships outside it", () => {
  const m = battle(1, 1), a = shipsOf(m, 0)[0], b = shipsOf(m, 1)[0];
  sail(m, a, S.arena.x, S.arena.z);
  run(m, 1);
  assert.equal(m.storm, S.arena.r, "the whole arena until the storm comes");
  const hpB = b.hp;
  run(m, 10);
  assert.equal(b.hp, hpB, "inside the arena nothing hurts");
  while (m.phase === P.battle && m.state().stormIn > 0) m.step(1, []);
  run(m, 110);
  assert.ok(m.storm < S.arena.r, "then it closes");
  assert.ok(b.hp < hpB || b.sink >= 0, "a ship left outside it loses hull");
  assert.equal(a.hp, a.max, "one in the middle loses none");
  run(m, T.stormFor);
  assert.ok(Math.abs(m.storm - S.arena.r * T.stormTo) < 0.5 || m.phase !== P.battle, "down to its least");
});

test("shards: they come inside the arena, the first ship there takes one, and each does its own", () => {
  const m = battle(1, 1), a = shipsOf(m, 0)[0], b = shipsOf(m, 1)[0];
  run(m, 14);
  const st = m.state();
  assert.equal(st.shards.length, SW.SHARD.live);
  for (const [, kind, x, z] of st.shards) { assert.ok(kind in SW.KINDS); assert.ok(Math.hypot(x - S.arena.x, z - S.arena.z) < S.arena.r); }
  const [id, , x, z] = st.shards[0];
  sail(m, a, x, z);
  m.step(0.1, []);
  assert.ok(m.events.some((e) => e[1] === "take" && e[2] === a.s), "she took it");
  assert.equal(m.state().shards.some((o) => o[0] === id), false, "and it is gone");
  // Each effect, set by hand.
  sail(m, a, b.x + 50, b.z);
  a.hp = 2; a.fx.shield = 0;
  const give = (w, kind) => { w.fx[kind] = 1e9; };
  give(b, "shield");
  assert.equal(m.hit(1, b.s, 1), false, "a shield takes the hit");
  b.fx.shield = 0; give(b, "ink");
  assert.equal(m.hit(1, b.s, 1), false, "ink hides her");
  b.fx.ink = 0; give(b, "ghost");
  assert.equal(m.hit(1, b.s, 1), false, "a ghost ship is not hit");
  assert.equal(m.hit(101, a.s, 1), false, "and fires nothing");
  b.fx.ghost = 0; give(a, "fire");
  const was = b.hp;
  assert.ok(m.hit(1, b.s, 1));
  assert.equal(b.hp, was - SW.KINDS.fire.harm, "fire shot does half as much again");
  run(m, SW.KINDS.fire.burn + 0.5); m.move(1, a.s, a.x, a.z, 0, 0);
  assert.ok(b.hp < was - SW.KINDS.fire.harm, "and burns after");
});

test("health is capped at her hull, and Thor's Hammer strikes the nearest enemy three times", () => {
  const m = battle(1, 4, 11), a = shipsOf(m, 0)[0], foes = shipsOf(m, 1);
  // Shards are dealt by weight from the seed: find a match's worth of each by playing its spots.
  const force = (kind) => {
    for (let i = 0; i < 4000; i++) {
      const o = m.state().shards.find((q) => q[1] === kind);
      if (o) return o;
      const any = m.state().shards[0];
      if (any) { sail(m, a, any[2], any[3]); a.hp = Math.min(a.hp, a.max); } else m.step(1, []);
      for (const w of m.ships) { if (w.sink < 0) w.hp = Math.max(w.hp, 1); }
    }
    return null;
  };
  const health = force("health");
  assert.ok(health, "a health shard comes up");
  a.hp = a.max - 0.5;
  sail(m, a, health[2], health[3]); m.step(0.1, []);
  assert.equal(a.hp, a.max, "never past her hull");
  const thor = force("thor");
  assert.ok(thor, "a hammer comes up");
  assert.equal(m.state().shards.filter((o) => o[1] === "thor").length, 1, "one hammer at a time");
  const near = foes[0], far = foes[1];
  // Both toward the arena's middle from the hammer, so neither is out in the storm.
  const cd = Math.hypot(S.arena.x - thor[2], S.arena.z - thor[3]) || 1, ux = (S.arena.x - thor[2]) / cd, uz = (S.arena.z - thor[3]) / cd;
  for (const [w, d] of [[near, 40], [far, 115]]) { w.x = thor[2] + ux * d; w.z = thor[3] + uz * d; w.hp = w.max; w.sink = -1; w.spawned = -99; w.burn = 0; for (const k of SW.FX) w.fx[k] = 0; }
  sail(m, a, thor[2], thor[3]);
  run(m, 2.5);
  assert.ok(m.events.some((e) => e[1] === "thor" && e[3] === near.s), "the nearest enemy is struck");
  assert.ok(Math.abs(near.hp - near.max * (1 - 3 * SW.KINDS.thor.part)) < 0.01, "three bolts, a tenth each");
  assert.equal(far.hp, far.max, "the further one is spared");
});

test("a seed replays a match", () => {
  const play = () => { const m = battle(2, 2, 99); run(m, 40); return JSON.stringify(m.state()); };
  assert.equal(play(), play());
});

test("the Keep's object runs it: zones from where pages stand, a hit by message, the match in the state, the result recorded once", async () => {
  const written = [], db = { prepare: (sql) => ({ sql, bind: (...v) => ({ sql, v, all: async () => ({ results: [] }) }), all: async () => ({ results: [] }) }), batch: async (list) => { written.push(list.map((q) => q.sql)); return []; } };
  const game = keep.create(Date.now(), { DB: db }), a = { id: 1, login: "ann", display: "Ann" }, b = { id: 2, login: "bob" };
  let now = 1e12;
  const send = (p, m) => { const parsed = keep.parse(m); assert.ok(parsed, `${m.t} parses`); return game.message(p, parsed, now); };
  const tick = (seconds) => { for (let i = 0; i < seconds * 10; i++) { now += 100; send(a, { t: "pos", x: S.zones[0].x, y: S.y, z: S.zones[0].z }); send(b, { t: "pos", x: S.zones[1].x, y: S.y, z: S.zones[1].z }); game.step(now); } };
  game.join(a, now); game.join(b, now); game.step(now);
  tick(1);
  assert.deepEqual(game.state().sw.lobby.map((r) => [r[0], r[1], r[3]]), [[1, 0, "Ann"], [2, 1, "bob"]]);
  send(a, { t: "swready", on: true }); send(b, { t: "swready", on: 1 });
  tick(T.countdown + 1);
  const sw = game.debug.sw;
  assert.equal(sw.phase, P.battle);
  assert.equal(keep.parse({ t: "swhit", s: 99, n: 1 }), null, "a ship that cannot be is no message");
  assert.equal(keep.parse({ t: "swhit", s: 1, n: 9 }), null, "nor a hit past a ball's worth");
  const mine = sw.ships[0], foe = sw.ships[1];
  for (let i = 0; i < 600 && Math.hypot(mine.x - foe.x, mine.z - foe.z) > 80; i++) { now += 100; game.step(now); send(a, { t: "swship", s: 0, x: mine.x - 3, z: mine.z, yaw: -1.57, v: 8 }); }
  assert.ok(Math.hypot(mine.x - foe.x, mine.z - foe.z) <= 80, "the captain's ship sails by message");
  // Whatever shards the sail took (the object seeds from the clock) are let go, so the hit stands or falls on its own.
  for (const w of sw.ships) for (const k of SW.FX) w.fx[k] = 0;
  mine.tokens = SW.CLASS[mine.k].guns;
  const hp = foe.hp;
  send(a, { t: "swhit", s: 1, n: 1 });
  assert.equal(foe.hp, hp - 1);
  send(b, { t: "swhit", s: 1, n: 1 });
  assert.equal(foe.hp, hp - 1, "nobody hits their own");
  assert.equal(game.state().sw.ships.length, 2);
  game.leave(b);
  for (let i = 0; i < (T.leave + 1) * 10; i++) { now += 100; game.step(now); }
  assert.equal(sw.phase, P.results);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(written.length, 1, "recorded once");
  assert.ok(written[0].some((q) => q.includes("shipwars_captains")), "with its captain");
  for (let i = 0; i < 50; i++) { now += 100; game.step(now); }
  assert.equal(written.length, 1);
});

test("regression: mending was 3 points a second from a modified page; now a point a player no sooner than the page mends", () => {
  const m = battle(2, 1), a = shipsOf(m, 0)[0];
  a.hp = 2;
  assert.ok(m.mend(2, a.s, 3), "a crewmate mends");
  assert.equal(a.hp, 3, "a point, whatever was claimed");
  assert.equal(m.mend(2, a.s, 1), false, "and not again at once");
  run(m, 5);
  assert.ok(m.mend(2, a.s, 1));
  assert.equal(m.mend(101, a.s, 1), false, "never the other faction");
});

test("regression: a gunner on a friendly ship fired from their own assigned ship; now from the ship whose gun they man, and they mend her too", () => {
  const m = battle(4, 1), [a, b] = shipsOf(m, 0), foe = shipsOf(m, 1)[0];
  // Player 3 is dealt to ship a; they man a gun of ship b, which lies in range while a is far off and sunk.
  const p3 = a.crew.includes(3) ? 3 : a.crew[1];
  sail(m, b, foe.x + 60, foe.z);
  a.sink = 0;
  assert.ok(m.gun(p3, b.s, 1), "a gun of a friendly ship");
  const hp = foe.hp, tokens = b.tokens;
  assert.ok(m.hit(p3, foe.s, 1), "the hit counts from the ship they fire from");
  assert.equal(foe.hp, hp - 1);
  assert.equal(b.tokens, tokens - 1, "and spends her guns");
  b.hp = 3;
  assert.ok(m.mend(p3, b.s, 1), "they mend her as well");
});

test("regression: a player gone in the countdown was dealt in as a phantom captain; now they are out, and a side left empty calls it off", () => {
  const m = SW.create({ seed: 4 }), people = [at(0, 1), at(0, 2), at(1, 101)];
  m.step(0.1, people);
  for (const p of people) m.ready(p.id, true);
  m.step(0.1, people);
  assert.equal(m.phase, P.countdown);
  m.gone(2);
  run(m, T.countdown + 0.3, people);
  assert.equal(m.phase, P.battle);
  assert.equal(m.inMatch(2), false, "the one who left is not dealt in");
  const n = SW.create({ seed: 5 }), two = [at(0, 1), at(1, 101)];
  n.step(0.1, two); n.ready(1, true); n.ready(101, true); n.step(0.1, two);
  assert.equal(n.phase, P.countdown);
  n.gone(101);
  n.step(0.1, [at(0, 1)]);
  assert.equal(n.phase, P.lobby, "the countdown is off with a side gone");
  assert.equal(n.takeResult(), null, "and nobody won anything");
});

test("regression: a gunner who stepped off a friendly ship's gun before the ball landed was scored from their own ship", () => {
  const m = battle(4, 1), [a, b] = shipsOf(m, 0), foe = shipsOf(m, 1)[0];
  const p3 = a.crew[1];
  sail(m, b, foe.x + 60, foe.z);
  a.sink = 0;
  assert.ok(m.gun(p3, b.s, 1));
  m.ungun(p3);
  run(m, 2);
  const hp = foe.hp, tokens = b.tokens;
  assert.ok(m.hit(p3, foe.s, 1, b.s), "the ball in the air still counts from the ship it left");
  assert.equal(foe.hp, hp - 1);
  assert.ok(b.tokens <= tokens, "and from her guns");
  run(m, SW.T.respawn);
  assert.equal(m.hit(p3, foe.s, 1, b.s), false, "long after, a ball from her is no longer theirs");
});

test("regression: for 8 s after letting go of a friendly ship's gun every hit counted from her, a broadside from the player's own helm too; the page now names the ship each ball left", () => {
  const m = battle(4, 1), [a, b] = shipsOf(m, 0), foe = shipsOf(m, 1)[0];
  sail(m, a, foe.x + 60, foe.z);
  sail(m, b, foe.x - 60, foe.z);
  // A's captain mans a gun of B, lets go and fires a broadside from A's own helm.
  const cap = a.captain;
  assert.ok(m.gun(cap, b.s, 2));
  m.ungun(cap);
  run(m, 1);
  const ta = a.tokens, tb = b.tokens;
  assert.ok(m.hit(cap, foe.s, 1, a.s), "the broadside counts from A, whose helm is theirs");
  assert.equal(a.tokens, ta - 1);
  assert.equal(b.tokens, tb, "B's guns are not spent");
  // A gunner fires from B, then mans a gun of A before the ball lands: the ball still left B.
  const p3 = b.crew.find((id) => id !== b.captain) ?? a.crew.find((id) => id !== cap);
  run(m, 4);
  assert.ok(m.gun(p3, b.s, 1));
  assert.ok(m.gun(p3, a.s, 1));
  const tb2 = b.tokens;
  assert.ok(m.hit(p3, foe.s, 1, b.s), "scored from B, the ship the ball left");
  assert.equal(b.tokens, tb2 - 1);
  // A ship whose gun they never manned, nor whose helm is theirs, is no ship of theirs to fire from.
  const other = shipsOf(m, 0).find((w) => w !== a && w !== b);
  if (other) assert.equal(m.hit(p3, foe.s, 1, other.s), false);
  assert.equal(m.hit(p3, foe.s, 1, foe.s), false, "nor the enemy's");
});
