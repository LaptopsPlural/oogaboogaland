// The games the Worker hosts (game-host.js, games.js) and the ghost hunt it hosts (games/ghost-hunt.js, HALLOWEEN): an
// instance is one kind's, its sockets capped and replaced as the room's are, its messages read and limited, its tick
// running only while its game runs and its game picked up again after a restart; and the hunt decides every hit itself,
// from where its players' pages say they stand, rewound to what the shooter's page showed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as protocol from "../src/protocol.js";
import { ghostHunt } from "../src/games/ghost-hunt.js";
import { island, castFrom, applyStats, applyActivity, bananasAt } from "../src/games/island.js";
import CAST_ROWS from "../src/characters.gen.json" with { type: "json" };
import "../../src/js/game-wire.js";

const WIRE = globalThis.BL.gameWire, SIM = globalThis.BL.ghostSim, ST = SIM.STATE;

// A kind for the host's own checks: it says what it hears, runs from `run` to `stop`, and saves how far it stepped.
const echo = {
  id: "echo", code: 9, version: 1, venues: ["here"], tickMs: 50, stateEvery: 2,
  limits: { sockets: 3, chars: 64 },
  buckets: { say: { rate: 2, burst: 2 } }, bucketOf: () => "say",
  parse: (m) => !m || typeof m !== "object" || typeof m.t !== "string" ? false : ["say", "run", "stop"].includes(m.t) ? m : null,
  create: () => {
    let running = false, steps = 0, restored = null;
    const heard = [];
    return {
      join: (p) => heard.push(`join ${p.id}`), leave: (p) => heard.push(`leave ${p.id}`),
      message: (p, m) => { heard.push(`${m.t} ${p.id}`); if (m.t !== "say") running = m.t === "run"; return m.t !== "say"; },
      step: () => { steps++; return false; }, running: () => running,
      state: () => ({ heard: heard.slice(), steps, running, restored }),
      motion: (f, now) => {
        f.kind = 9; f.serverMs = now; f.gameMs = steps * 50; f.count = 1; f.confirms = 0;
        f.rows.set([0, 0, 7, 1, 2, 3, 0, 1]);
        return running;
      },
      save: () => running ? JSON.stringify({ steps }) : null,
      restore: (data) => { restored = JSON.parse(data); running = true; return true; }
    };
  }
};
const KINDS = new Map([[echo.id, echo], [ghostHunt.id, ghostHunt], [island.id, island]]);

// `late` is how many ms after its time each timer fires, as an object's timer does under load.
const harness = ({ stored = new Map(), env = {}, late = () => 0 } = {}) => {
  const clock = { now: 1.7e12 };
  const timers = [], accepted = [];
  const socket = () => ({
    sent: [], bins: [], closed: null, store: null,
    send(m) { if (typeof m === "string") this.sent.push(JSON.parse(m)); else this.bins.push(m); },
    close(code, reason) { this.closed = { code, reason }; },
    serializeAttachment(v) { this.store = v === null ? null : JSON.parse(JSON.stringify(v)); },
    deserializeAttachment() { return this.store; }
  });
  class WebSocketPair { constructor() { this[0] = socket(); this[1] = socket(); } }
  class Response { constructor(body, init = {}) { this.body = body; this.status = init.status; this.webSocket = init.webSocket; } }
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
  const kindOf = (name) => {
    const [kind, venue, version] = String(name).split(":"), k = KINDS.get(kind);
    return k && k.venues.includes(venue) && version === `v${k.version}` ? k : null;
  };
  const source = readFileSync(new URL("../src/game-host.js", import.meta.url), "utf8")
    .replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "").replace(/import\s+"[^"]+";/g, "")
    .replace("export class GameHost", "class GameHost") + "\nglobalThis.GameHost = GameHost;";
  const context = { ...protocol, kindOf, BL: globalThis.BL, WebSocketPair, Response, WebSocketRequestResponsePair: class {}, Date: Clock,
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    Map, Set, Object, JSON, Promise, ArrayBuffer, DataView, Math, String, Number,
    setTimeout: (fn, ms) => { timers.push({ fn, at: clock.now + ms + late(), ms }); return timers.length; }, clearTimeout: () => {} };
  runInNewContext(source, context);
  let ready = null;
  const alarm = { at: null };
  const storage = { list: async ({ prefix, end, reverse, limit }) => {
      let rows = [...stored].filter(([k]) => k.startsWith(prefix) && (!end || k < end)).sort(([a], [b]) => a.localeCompare(b));
      if (reverse) rows.reverse();
      if (limit) rows = rows.slice(0, limit);
      return new Map(rows);
    }, get: async (k) => stored.get(k), put: async (k, v) => {
      if (typeof k === "object") for (const [key, value] of Object.entries(k)) stored.set(key, structuredClone(value));
      else stored.set(k, structuredClone(v));
    }, delete: async (k) => { for (const key of Array.isArray(k) ? k : [k]) stored.delete(key); },
    getAlarm: async () => alarm.at, setAlarm: async (at) => { alarm.at = at; } };
  const ctx = { setWebSocketAutoResponse() {}, blockConcurrencyWhile: (fn) => (ready = fn()), acceptWebSocket: (ws) => accepted.push(ws),
    getWebSockets: () => accepted.filter((ws) => !ws.closed && ws.store), storage };
  const host = new context.GameHost(ctx, env);
  const join = async (id, name = "echo:here:v1", extra = {}) => {
    await ready;
    const before = accepted.length;
    const res = await host.fetch({ headers: new Headers({ upgrade: "websocket", "x-player-id": String(id), "x-player-login": `p${id}`, "x-player-contributor": "1", "x-game-name": name, ...extra }) });
    return { res, ws: accepted[before] };
  };
  const send = (ws, m) => host.webSocketMessage(ws, typeof m === "string" ? m : JSON.stringify(m));
  // Runs every timer due by `ms` from now, in order, the clock moving to each.
  const run = (ms) => {
    const until = clock.now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      if (!timers.length || timers[0].at > until) break;
      const t = timers.shift();
      clock.now = t.at;
      t.fn();
    }
    clock.now = until;
  };
  return { host, join, send, run, timers, stored, clock, alarm, ready: () => ready };
};
const states = (ws) => ws.sent.filter((m) => m.t === "state");

test("an instance is one game's, named by the Worker; a newer socket replaces the older, a full one refuses, a joiner hears the game at once", async () => {
  const h = harness();
  assert.equal((await h.host.fetch({ headers: new Headers({ "x-game-name": "echo:here:v1" }) })).status, 426);
  assert.equal((await h.join(1, "echo:here:v1", { "x-player-contributor": "0" })).res.status, 403, "contributors with an Ooga only");
  assert.equal((await h.join(1, "echo:there:v1")).res.status, 404, "no venue the registry does not name");
  const first = await h.join(1);
  assert.equal(first.res.status, 101);
  assert.equal(first.ws.sent[0].t, "welcome");
  assert.equal(first.ws.sent[0].you, 1);
  assert.deepEqual(states(first.ws).at(-1).s.heard, ["join 1"], "the game as it stands, at once");
  assert.equal((await h.join(2, "ghost-hunt:arena:v1")).res.status, 404, "an instance is only ever the one game");
  const again = await h.join(1);
  assert.deepEqual(first.ws.sent.at(-1), { t: "kick", reason: "replaced" });
  assert.equal(first.ws.closed.code, protocol.CLOSE_KICK);
  assert.equal(again.res.status, 101);
  await h.join(2); await h.join(3);
  const full = await h.join(4);
  assert.deepEqual(full.ws.sent, [{ t: "kick", reason: "full" }], "past the kind's cap a socket is refused");
  assert.equal(h.host.sockets.size, 3);
});

test("an unreadable message closes its socket, an unknown one is ignored, one past its bucket is dropped, and a change goes out at once", async () => {
  const h = harness();
  const a = (await h.join(1)).ws, b = (await h.join(2)).ws;
  await h.send(a, { t: "nope" });
  assert.equal(a.closed, null, "an unknown message is ignored");
  for (let i = 0; i < 4; i++) await h.send(a, { t: "say" });
  await h.send(a, { t: "run" });
  h.clock.now += 1000;
  await h.send(a, { t: "run" });
  const heard = states(b).at(-1).s.heard;
  assert.deepEqual(heard.filter((w) => w === "say 1").length, 2, "past its bucket a page's messages are dropped");
  assert.ok(heard.includes("run 1"), "a change goes to every page at once");
  await h.send(b, "x".repeat(65));
  assert.equal(b.closed.code, protocol.CLOSE_PROTOCOL, "too long");
  await h.send(a, "{not json");
  assert.equal(a.closed.code, protocol.CLOSE_PROTOCOL, "not a message at all");
  assert.equal(h.host.sockets.size, 0);
});

test("the tick runs only while the game runs: motion every tick, the state every few, saved while running and dropped once it stops", async () => {
  const h = harness();
  const a = (await h.join(1)).ws;
  assert.equal(h.timers.length, 0, "an idle game keeps no timer, so the object can sleep");
  await h.send(a, { t: "run" });
  assert.equal(h.timers.length, 1);
  const before = states(a).length;
  h.run(200);
  assert.equal(a.bins.length, 4, "a motion frame every tick");
  const frame = WIRE.frame();
  assert.ok(WIRE.decode(a.bins[0], frame) && frame.kind === 9 && frame.count === 1 && frame.rows[2] === 7 && frame.rows[3] === 1);
  assert.equal(states(a).length - before, 2, "the whole state every `stateEvery` ticks");
  assert.ok(h.stored.has("game"), "saved as it starts");
  h.run(5000);
  assert.ok(JSON.parse(h.stored.get("game").data).steps > 50, "and again every few seconds while it runs");
  await h.send(a, { t: "stop" });
  h.run(500);
  assert.equal(h.timers.length, 0, "stopped, it keeps no timer");
  assert.equal(h.stored.has("game"), false, "and keeps no record");
});

test("a game that does not ask for its next tick (the ghost hunt among them) ticks every tickMs, however late its timer fires", async () => {
  const h = harness({ late: () => 17 });
  const a = (await h.join(1)).ws;
  await h.send(a, { t: "run" });
  h.run(1000);
  assert.ok(h.timers.length === 1 && h.timers[0].ms === 50, "echo's 50 ms, every time");
  assert.equal("nextTickIn" in ghostHunt.create(1.7e12), false, "the hunt keeps every tickMs");
});

test("a record left behind (a restart nobody came back to) is swept once it is past resuming", async () => {
  const h = harness();
  const a = (await h.join(1)).ws;
  await h.send(a, { t: "run" });
  assert.ok(h.stored.has("game") && h.alarm.at === h.clock.now + 10 * 60000, "the first save sets the sweep");
  h.stored.get("game").at = h.clock.now;
  h.clock.now += 5 * 60000;
  await h.host.alarm();
  assert.ok(h.stored.has("game") && h.alarm.at > h.clock.now, "a record still being saved waits for the next sweep");
  h.clock.now += 6 * 60000;
  await h.host.alarm();
  assert.equal(h.stored.has("game"), false, "one past resuming goes");
});

test("an instance started again picks its game up where it was saved, unless the save is long gone", async () => {
  const fresh = harness({ stored: new Map([["game", { name: "echo:here:v1", at: 1.7e12 - 2000, data: JSON.stringify({ steps: 5 }) }]]) });
  await fresh.ready();
  assert.deepEqual(fresh.host.game.state().restored, { steps: 5 });
  assert.equal(fresh.timers.length, 1, "and runs it on");
  const stale = harness({ stored: new Map([["game", { name: "echo:here:v1", at: 1.7e12 - 11 * 60000, data: JSON.stringify({ steps: 5 }) }]]) });
  await stale.ready();
  assert.equal(stale.host.game.state().restored, null);
  assert.equal(stale.timers.length, 0);
  assert.equal(stale.stored.has("game"), false, "and the stale record goes");
});

// ---------- the ghost hunt (HALLOWEEN) ----------
const T0 = 1.7e12;
const hunt = () => {
  const g = ghostHunt.create(T0), sim = g.debug.sim, S = sim.state, rows = new Float64Array(SIM.TARGET_SLOTS * SIM.TARGET_WIDTH);
  const frame = WIRE.frame();
  const t = { now: T0, safe: new Set(), poses: new Map() };
  const say = (p, m) => {
    const parsed = ghostHunt.parse(m);
    return parsed ? g.message(p, parsed, t.now) : parsed;
  };
  const pose = (p, x, y, z, yaw = 0) => { t.poses.set(p, [x, y, z, yaw]); return say(p, { t: "pose", p: [x, y, z, yaw, 1.5] }); };
  const tick = (ms = 50) => {
    t.now += ms;
    for (const [p, [x, y, z, yaw]] of t.poses) say(p, { t: "pose", p: [x, y, z, yaw, 1.5] });
    g.step(t.now);
    for (const id of t.safe) { const q = sim.playerById(id); if (q) q.invulnUntil = S.now + 1e6; }
  };
  const until = (done, ms = 120000) => { for (let i = 0; i < ms / 50 && !done(); i++) tick(); return done(); };
  // The confirmations the hunt's next motion frame carries.
  const confirmations = () => {
    g.motion(frame, t.now);
    const out = [];
    for (let i = 0; i < frame.confirms; i++) out.push(Array.from(frame.confirm.subarray(i * 5, i * 5 + 5)));
    return out;
  };
  const past = (at) => { g.debug.history.sample(at, rows); return rows; };
  let q = 0;
  const shoot = (p, from, to, at, h = [-1, -1, -1]) => {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], l = Math.hypot(...d);
    return say(p, { t: "shot", q: ++q, at, o: from, d: d.map((v) => v / l), l, h, damage: 60 });
  };
  return { g, sim, S, t, say, pose, tick, until, confirmations, past, shoot };
};
const page = (id, debug = false) => ({ id, debug });
// A hunt under way: two hunters standing in the arena, kept from harm, a round on with a ghost to shoot.
const fight = () => {
  const H = hunt(), a = page(1), b = page(2);
  H.pose(a, 0, 0, 4); H.pose(b, 3, 0, -3);
  H.say(a, { t: "start" }); H.say(b, { t: "ready" }); H.say(a, { t: "ready" });
  H.t.safe.add(1); H.t.safe.add(2);
  assert.ok(H.until(() => H.S.state === ST.ACTIVE && H.sim.ghosts.some((g) => g.on && !g.dying)), "a round comes");
  return { H, a, b };
};
// What a line from `from` toward the middle of each open ghost meets, by the rules' own test (ghost-sim.js
// `resolveShot`): the first ghost it meets in the table `ms` ago and, when `clearNow`, meets nothing now, ticking on
// until one does. Its slot, id, middle then and that time.
const MET = { slot: -1, id: 0, along: 0, x: 0, y: 0, z: 0 };
const aimAt = (H, from, ms = 0, clearNow = false) => {
  for (let i = 0; i < 600; i++) {
    const then = H.past(H.S.now - ms).slice(), now = H.past(H.S.now).slice();
    for (let s = 0; s < SIM.TARGET_BRUTES; s++) {
      const o = s * SIM.TARGET_WIDTH;
      if (!(then[o + 5] & SIM.TARGET_OPEN)) continue;
      const c = [then[o + 1], then[o + 2], then[o + 3]], l = Math.hypot(c[0] - from[0], c[1] - from[1], c[2] - from[2]);
      const u = [(c[0] - from[0]) / l, (c[1] - from[1]) / l, (c[2] - from[2]) / l];
      if (!SIM.resolveShot(then, ...from, ...u, SIM.HIT.range, -1, 0, 0.15, MET) || MET.id !== then[o]) continue;
      if (clearNow && SIM.resolveShot(now, ...from, ...u, SIM.HIT.range, -1, 0, 0.15, MET)) continue;
      return { slot: s, id: then[o], r: then[o + 4], then: c, at: H.S.now - ms };
    }
    H.tick();
  }
  return null;
};

test("only a page standing in the arena wakes the herald or readies up, and only a debug account starts past round 1", () => {
  const H = hunt(), a = page(1), b = page(2), dev = page(3, true);
  assert.equal(H.say(a, { t: "start" }), false, "a page that has said nowhere");
  H.pose(a, 40, 0, 0);
  assert.equal(H.say(a, { t: "start" }), false, "a page in the hallway");
  H.pose(a, 0, 0, 4);
  assert.equal(H.say(a, { t: "start" }), false, "nor one that jumped there farther than an Ooga runs, for half a second");
  H.tick(600);
  assert.equal(H.say(a, { t: "start", r: 5 }), true);
  assert.equal(H.S.state, ST.GATHER);
  assert.equal(H.S.round, 1, "a round past the first only for a debug account");
  H.pose(b, 40, 0, 0);
  assert.equal(H.say(b, { t: "ready" }), false, "a spectator cannot ready up");
  const D = hunt();
  D.pose(dev, 0, 0, 4);
  D.say(dev, { t: "start", r: 5 });
  assert.equal(D.S.round, 5);
  assert.equal(D.say(page(4), { t: "pause" }), false, "nor pause");
});

test("the server decides every hit: a page's own damage counts for nothing, a round rewound to what its page showed lands, the same line now misses", () => {
  const { H, a } = fight();
  const from = [0, 1.2, 4], m = aimAt(H, from, 500, true);
  assert.ok(m, "a ghost a line met half a second ago that it meets no longer");
  const g = H.sim.ghosts[m.slot], hp = g.hp, damage = H.sim.shotDamage();
  H.shoot(a, from, m.then, H.S.now + 10);
  assert.equal(g.hp, hp, "aimed where it stood then, but saying it is now: a miss");
  assert.deepEqual(H.confirmations(), []);
  H.shoot(a, from, m.then, m.at);
  assert.ok(g.dying || g.hp === hp - damage, "rewound to then it lands, for the rules' damage, not the page's 60");
  const [c] = H.confirmations();
  assert.deepEqual(c.slice(0, 4), [1, c[1], m.id & 0xffff, damage]);
});

test("a shot from someone not in the hunt, down, or far from where their page said they stand lands nothing", () => {
  const { H, a } = fight();
  const from = [0, 1.2, 4], m = aimAt(H, from), c = page(3);
  assert.ok(m);
  H.pose(c, 0, 0, 4);
  H.shoot(c, from, m.then, m.at);
  H.shoot(a, [12, 1.2, 4], m.then, m.at);
  assert.deepEqual(H.confirmations(), [], "a stranger, and a round from 12 m off its hunter");
  H.sim.playerById(1).frozenUntil = 1e12;
  H.shoot(a, from, m.then, m.at);
  assert.deepEqual(H.confirmations(), [], "a hunter who is down");
});

test("a round the page saw meet a target lands on it when the line passes near; with no such hint the same line misses", () => {
  const { H, a } = fight();
  const from = [0, 1.2, 4];
  let m = null, wide = null;
  for (let i = 0; i < 400 && !wide; i++) {
    m = aimAt(H, from);
    const rows = H.past(H.S.now), [cx, cy, cz] = m.then, dx = cx - from[0], dz = cz - from[2], flat = Math.hypot(dx, dz);
    // A line from the hunter passing about 0.22 m outside the ball: within the hint's pad, outside the nearest test's,
    // and meeting nothing else.
    const e = m.r + 0.22, end = [cx - dz / flat * e, cy, cz + dx / flat * e], l = Math.hypot(end[0] - from[0], end[1] - from[1], end[2] - from[2]);
    const u = [(end[0] - from[0]) / l, (end[1] - from[1]) / l, (end[2] - from[2]) / l];
    if (!SIM.resolveShot(rows, ...from, ...u, SIM.HIT.range, -1, 0, 0.15, MET) && SIM.resolveShot(rows, ...from, ...u, SIM.HIT.range, m.id, 0.3, 0.15, MET)) wide = end;
    else H.tick();
  }
  assert.ok(wide, "a near miss to try");
  H.shoot(a, from, wide, H.S.now);
  assert.deepEqual(H.confirmations(), [], "no hint, no hit");
  H.shoot(a, from, wide, H.S.now, [m.id, -1, -1]);
  assert.equal(H.confirmations().length, 1, "the page's target, near enough the line");
});

test("a hunter's monkeys fire with them from where the rules have them, and a page that drops and comes back is still in the hunt", () => {
  const { H, a } = fight();
  const me = H.sim.playerById(1), from = [0, 1.2, 4], at = { x: 0, y: 0, z: 0 }, aim = { x: 0, y: 0, z: 0 };
  // The left monkey stands where the rules have it; a ghost its rock reaches, and the hunter's own line 1.2 m beside it.
  SIM.monkeyOrigin(0, 0, 4, 0, 1.5, 1, at);
  const m = aimAt(H, [at.x, at.y, at.z]);
  assert.ok(m);
  let end = m.then.slice();
  for (let i = 0; i < 8; i++) {
    SIM.monkeyAim(from[0], from[2], end[0], end[1], end[2], 1, aim);
    end = [end[0] + m.then[0] - aim.x, end[1] + m.then[1] - aim.y, end[2] + m.then[2] - aim.z];
  }
  const monkey = () => H.confirmations().filter((c) => c[4] & 2);
  H.shoot(a, from, end, H.S.now);
  assert.equal(monkey().length, 0, "no monkeys, no monkey's rock");
  me.monkeys = 1;
  H.shoot(a, from, end, H.S.now);
  const [c] = monkey();
  assert.ok(c && c[2] === (m.id & 0xffff), "the left monkey's rock meets what its aim lines up on");
  H.g.leave(a);
  H.t.poses.delete(a);
  H.tick(); H.tick();
  assert.equal(H.sim.playerById(1).here, false, "a page gone is not in the arena");
  H.pose(a, 0, 0, 4);
  H.tick();
  assert.equal(H.sim.playerById(1).inGame, 1, "back again, still in the hunt");
  assert.equal(H.sim.playerById(1).here, true);
});

test("a hunt saved by the server is picked up again with its clock going on from where it stopped", () => {
  const { H } = fight();
  const saved = H.g.save(), at = H.S.now, round = H.S.round;
  const again = ghostHunt.create(T0);
  assert.equal(again.restore(saved, H.t.now + 30000), true);
  const S = again.debug.sim.state;
  assert.equal(S.now, at);
  assert.equal(S.round, round);
  assert.equal(S.epoch, H.t.now + 30000 - at, "thirty seconds down are not thirty seconds of hunt");
  assert.equal(ghostHunt.create(T0).save(), null, "an idle hunt saves nothing");
});

// ---- the island's world (games/island.js) ----
const castRow = (handle, last, login = handle) => ({ handle, github_login: login, display: null, joined_at: "2025-10-01T00:00:00.000Z", last_commit_at: last, look: {} });

test("the island's world runs while a page follows it: a row for every Ooga, quiet while none moves, and no record kept", async () => {
  const h = harness();
  const { res, ws } = await h.join(1, "island:main:v1");
  assert.equal(res.status, 101);
  const cast = states(ws).at(-1).s.cast;
  assert.deepEqual(cast, castFrom(CAST_ROWS).map((c) => c.name), "the cast, in join order, at once");
  h.run(30000);
  const frame = WIRE.frame();
  assert.ok(ws.bins.length > 0 && WIRE.decode(ws.bins.at(-1), frame), "motion frames");
  assert.equal(frame.kind, island.code);
  assert.equal(frame.count, cast.length, "a row an Ooga");
  for (let i = 0; i < frame.count; i++) {
    assert.equal(frame.rows[i * 8 + 1], i, "rows in cast order");
    assert.equal(frame.rows[i * 8 + 2], globalThis.BL.math.fnv1a(cast[i]) & 0xffff, "each row names its Ooga");
  }
  assert.ok(ws.bins.length < 300, `frames skipped while nothing moves (${ws.bins.length} in 30 s at 10 Hz)`);
  assert.equal(h.stored.has("game"), false, "nothing stored");
  h.host.webSocketClose(ws, 1000, "", true);
  const sent = ws.bins.length;
  h.run(5000);
  assert.equal(ws.bins.length, sent, "nobody following, nothing runs");
  assert.equal(h.timers.filter((t) => t.at > h.clock.now).length, 0, "and no timer is left");
});

// Regression: the island's ticks came every 100 ms from whenever the last ran, up to a step after the world's last step
// and late as the object's timer pleased, so its frames stood for moments 50, 100 or 150 ms apart and up to a step
// before they went out: a page had to wait that unevenness out, 260 ms behind instead of under 200.
test("the island's ticks come as its world finishes a step: frames two steps apart, each sent just after the moment it stands for", async () => {
  let seed = 3;
  const h = harness({ late: () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32) * 30 });
  const { ws } = await h.join(1, "island:main:v1");
  h.run(30000);
  const frame = WIRE.frame(), sent = ws.bins.map((b) => (WIRE.decode(b, frame), [frame.serverMs, frame.gameMs])).slice(2);
  assert.ok(sent.length > 10, `frames (${sent.length})`);
  for (let i = 1; i < sent.length; i++) {
    const gap = sent[i][1] - sent[i - 1][1];
    assert.ok(Math.abs(gap / 100 - Math.round(gap / 100)) < 1e-6 && gap > 0, `a whole number of ticks apart (${gap} ms)`);
  }
  // The world's clock starts at 0, so each frame's server time less its world time is a constant plus how far past
  // its moment it went out.
  const lags = sent.map(([serverMs, gameMs]) => serverMs - gameMs), spread = Math.max(...lags) - Math.min(...lags);
  assert.ok(spread <= 32, `sent within the timer's lateness of the moment each stands for (${spread.toFixed(1)} ms spread)`);
});

test("the island's states and caves come from Oogatron's stats, as a page's crew reads them", () => {
  const now = Date.parse("2026-11-20T12:00:00Z"), iso = (ms) => new Date(now - ms).toISOString(), H = 3600e3;
  const cast = castFrom([castRow("ann", iso(400 * 24 * H)), castRow("bob", iso(400 * 24 * H), "BobGH"), castRow("cy", iso(400 * 24 * H)),
    castRow("dee", iso(400 * 24 * H)), castRow("eve", iso(30 * 60e3))]);
  const stats = { meta: { schema_version: 3, org: "OogaBoogaX", generated_at: iso(0) },
    contributors: [{ login: "ann", last_seen_at: iso(10 * 60e3) }, { login: "bobgh", last_seen_at: iso(3 * H) }, { login: "cy", last_seen_at: iso(5 * 24 * H) }],
    repos: [{ name: "lightningfoundry", contributors: [{ login: "ann", last_seen_at: iso(10 * 60e3) }] },
      { name: "somewhere-else", contributors: [{ login: "ann", last_seen_at: iso(20 * 60e3) }] }] };
  assert.ok(applyStats(cast, stats, now) > 0);
  const ISIM = globalThis.BL.islandSim, sim = ISIM.create();
  sim.setCast(cast);
  applyActivity(sim, cast, now);
  const want = (name) => sim.byName(name).want, mask = (name) => sim.byName(name).mask;
  const sites = globalThis.BL.islandLayout.sites, at = (pred) => sites.findIndex(pred);
  assert.equal(want("ann"), 0, "seen ten minutes ago: working");
  assert.equal(mask("ann"), 1 << at((s) => s.repo === "oogaboogax/lightningfoundry") | 1 << at((s) => s.fallback),
    "at the cave of the repository they worked in, and the namesake cave for one with no cave");
  assert.equal(want("bob"), 1, "three hours ago, by the login that owns the Ooga: chilling");
  assert.equal(want("cy"), 2, "five days ago: sleeping");
  assert.equal(want("dee"), 3, "a year ago: away");
  assert.equal(want("eve"), 0, "an Ooga the stats leave out keeps its bundled stamp, as on a page");
});

test("a game that keeps no record writes nothing to storage", async () => {
  const h = harness();
  const { ws } = await h.join(1, "island:main:v1");
  let writes = 0;
  const put = h.host.ctx.storage.put, del = h.host.ctx.storage.delete;
  h.host.ctx.storage.put = async (...a) => { writes++; return put(...a); };
  h.host.ctx.storage.delete = async (...a) => { writes++; return del(...a); };
  h.run(20000);
  assert.equal(writes, 0);
  h.host.webSocketClose(ws, 1000, "", true);
});

test("a world that cannot read Oogatron starts from the stats every deploy bakes into the page, as a page does", async () => {
  const h = harness();
  h.clock.now = Date.parse(globalThis.BL.jumbotronData.meta.generated_at) + 30 * 60e3;
  await h.join(1, "island:main:v1");
  const sim = h.host.game.sim, now = h.clock.now, cast = castFrom(CAST_ROWS), check = globalThis.BL.islandSim.create();
  applyStats(cast, globalThis.BL.jumbotronData, now);
  check.setCast(cast);
  applyActivity(check, cast, now);
  const wants = (s) => s.oogas.map((o) => `${o.name}:${o.want}:${o.mask}`).join(",");
  assert.equal(wants(sim), wants(check), "each Ooga's state and caves as the baked snapshot gives them");
  assert.notEqual(wants(sim), wants((() => { const plain = globalThis.BL.islandSim.create(), bare = castFrom(CAST_ROWS); plain.setCast(bare); applyActivity(plain, bare, now); return plain; })()),
    "which is not the cast's own bundled dates");
});

test("the island's pile comes from bananapayserver: one short socket for its pile, read again every few minutes while the world runs", async () => {
  const at = Date.parse("2026-11-20T12:00:00Z"), sockets = [];
  const socket = () => {
    const on = {};
    return { closed: null, addEventListener(type, fn) { on[type] = fn; }, close(code) { this.closed = code; },
      accept() {
        queueMicrotask(() => {
          on.message({ data: JSON.stringify({ type: "status", open: true }) });
          on.message({ data: JSON.stringify({ type: "pile", bananas: 5000, at, eatPerHour: 60 }) });
        });
      } };
  };
  const DONATIONS = { fetch: async (req) => {
    const ws = socket();
    sockets.push({ path: new URL(req.url).pathname, upgrade: req.headers.get("upgrade"), client: req.headers.get("x-client"), ws });
    return { webSocket: ws };
  } };
  const game = island.create(at, { DONATIONS, SITE_ORIGIN: "https://site.test" }), settle = () => new Promise((r) => setTimeout(r, 5));
  game.join({});
  game.step(at);
  await settle();
  game.step(at + 4 * 60000);
  const check = globalThis.BL.islandSim.create();
  check.setBananas(bananasAt({ bananas: 5000, at, eatPerHour: 60 }, at + 4 * 60000));
  assert.equal(sockets.length, 1);
  assert.deepEqual([sockets[0].path, sockets[0].upgrade, sockets[0].client, sockets[0].ws.closed], ["/donations/socket", "websocket", "island-world", 1000]);
  assert.equal(game.sim.platform, check.platform, "sized by the pile eaten down to now (4,996 bananas four minutes on)");
  assert.notEqual(game.sim.platform, globalThis.BL.islandSim.create().platform, "not the nominal pile");
  game.step(at + 4.5 * 60000); await settle();
  assert.equal(sockets.length, 1, "not again within five minutes");
  game.step(at + 5 * 60000 + 1); await settle();
  assert.equal(sockets.length, 2, "and again after them");
  assert.equal(bananasAt({ bananas: 10, at, eatPerHour: 60 }, at + 3600e3), 0, "never below none");
});


test("kept records retain their kind and cap after an idle table wakes with no game or sockets", async () => {
  const kind = { ...echo, id: "kept-test", kept: { "hand:": 1000 }, keptLimits: { "hand:": 2 }, durable: true,
    create: () => ({ ...echo.create(), keptWrites: () => [] }) };
  KINDS.set(kind.id, kind);
  try {
    const now = 1.7e12, name = "kept-test:here:v1", key = at => "hand:" + String(at).padStart(15, "0") + ":a";
    const stored = new Map([["meta", { name }], [key(now - 1000), { old: true }], [key(now - 500), { old: false }]]);
    const h = harness({ stored }); await h.ready();
    assert.equal(h.host.name, name);
    await h.host.alarm();
    assert.equal(stored.has(key(now - 1000)), false, "expiry is inclusive");
    assert.equal(stored.has(key(now - 500)), true);
    assert.equal(h.alarm.at, now + 500);
    h.host.game.keptWrites = () => [[key(now - 400), {}], [key(now - 300), {}]];
    await h.host.save(now);
    assert.equal(stored.has(key(now - 500)), false, "the cap includes records from the previous instance");
    assert.equal([...stored.keys()].filter(k => k.startsWith("hand:")).length, 2);
    h.clock.now += 1000;
    assert.equal(await h.host.keptRead(name, key(now - 300)), null, "reads enforce expiry even before an alarm");
  } finally { KINDS.delete(kind.id); }
});
