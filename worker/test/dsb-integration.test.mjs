import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as protocol from "../src/protocol.js";
import * as studio from "../src/studio-policy.js";
import { sfuClient, turnCredentials } from "../src/sfu.js";
import { getPlayer } from "../src/db.js";

const zones = ["dsb-outside", "dsb-studio", "dsb-maxis", "dsb-without-rulers", "dsb-proof-of-ink", "dsb-big-bitcoin", "dsb-meme-factory", "dsb-stackchain", "dsb-svrn"];
test("every DSB venue isolates voice from other venues, hub and Bifrost", () => {
  const player = (id, zone) => ({ id, zone, body: `ooga-${id}`, voice: { sub: "receive", track: "mic" } });
  for (const zone of zones) {
    assert.deepEqual(protocol.parseClientMessage(JSON.stringify({ t: "zone", name: zone })), { t: "zone", name: zone });
    const peers = [player(1, zone), player(2, zone), ...zones.filter(z => z !== zone).map((z, i) => player(i + 3, z)), player(20, "outside"), player(21, "scene-bifrost")];
    assert.deepEqual(protocol.voicePeers(peers).get(1), [2]);
    peers[0].zone = "scene-bifrost";
    assert.deepEqual(protocol.voicePeers(peers).get(1), [21]);
    peers[0].body = null;
    assert.deepEqual(protocol.voicePeers(peers).get(1), []);
  }
});

// Execute the real room methods with a minimal Cloudflare host, sockets and SFU mocked.
const roomClass = (extra = {}) => {
  const source = readFileSync(new URL("../src/room.js", import.meta.url), "utf8")
    .replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "")
    .replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";
  const context = { ...protocol, ...studio, getPlayer, DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }, WebSocketRequestResponsePair: class {}, sfuClient, turnCredentials, CAST_ROWS: [{ handle: "YellowBrokeIt", github_login: "YellowBrokeIt" }], Date, Map, Set, Response, Promise, setTimeout, clearTimeout, ...extra };
  runInNewContext(source, context);
  // Rooms built here without the constructor (Object.create) take the inspector's reporter switched off, as the
  // constructor gives one without INSPECTOR_IDS.
  context.Room.prototype.inspect = protocol.inspectReporter(null, {}, "Room", () => "", () => null);
  context.Room.prototype.world = protocol.worldReporter(null, {}, () => null);
  context.Room.prototype.catalog = protocol.roomCatalog.create({}, context.CAST_ROWS, protocol.castIndex);
  context.Room.prototype.env = {};
  return context.Room;
};
test("room broadcasts DSB zone changes, persists them and keeps ownership enforcement", () => {
  const Room = roomClass(), room = Object.create(Room.prototype), sent = [];
  room.sockets = new Map();
  room.hockeyTables = [null, null, null];
  room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map(); room.voiceSig = new Map();
  let attachment;
  const ws = { deserializeAttachment: () => ({ id: 1 }), serializeAttachment: value => { attachment = value; }, send: text => sent.push(JSON.parse(text)) };
  const player = room.record(ws, { id: 1, login: "YellowBrokeIt", display: "Yellow", body: "YellowBrokeIt", x: -45, y: 40, z: -43, yaw: 0 });
  room.players.set(1, player);
  room.webSocketMessage(ws, JSON.stringify({ t: "zone", name: "dsb-svrn" }));
  assert.equal(room.view(player).zone, "dsb-svrn");
  assert.equal(attachment.zone, "dsb-svrn");
  assert.ok(sent.some(m => m.t === "zone" && m.id === 1 && m.name === "dsb-svrn"));
  room.webSocketMessage(ws, JSON.stringify({ t: "body", name: "gorilla:YellowBrokeIt" }));
  assert.equal(player.body, "gorilla:YellowBrokeIt");
  assert.equal(attachment.body, player.body);
  const g = [4, 1.8, 12.5, 1, -0.5, 0];
  room.scheduleFlush = () => {};
  room.webSocketMessage(ws, JSON.stringify({ t: "pose", x: -45, y: 55, z: -43, yaw: 0.7, g }));
  // Within a second of the body change the pose waits for the room's pose save (POSE_SAVE_MS).
  clearTimeout(room.poseTimer); room.savePoses();
  assert.deepEqual(attachment.g, g);
  assert.deepEqual(room.view(player).g, g, "late joiners see the companion's current climbing stance");
  assert.equal(room.view(player).y, 55, "the room keeps an elevated companion pose");
  room.snapshot();
  const state = sent.filter(m => m.t === "state").at(-1);
  assert.deepEqual(state.ps, [1, -45, 55, -43, 0.7], "legacy position records keep five fields");
  assert.deepEqual(state.gs, [1, ...g]);
  assert.equal(state.gxs, undefined, "an older page's companion sends no extra, and none is relayed");
  const gx = [0, 12, 40, 85, 0];
  room.webSocketMessage(ws, JSON.stringify({ t: "pose", x: -45, y: 55, z: -43, yaw: 0.7, g, gx }));
  clearTimeout(room.poseTimer); room.savePoses();
  assert.deepEqual(attachment.gx, gx, "the new body's haul survives hibernation");
  assert.deepEqual(room.view(player).gx, gx, "late joiners see the haul too");
  room.snapshot();
  assert.deepEqual(sent.filter(m => m.t === "state").at(-1).gxs, [1, ...gx], "the extra is relayed in its own runs, gs unchanged");
  assert.deepEqual(sent.filter(m => m.t === "state").at(-1).gs, [1, ...g]);
  room.webSocketMessage(ws, JSON.stringify({ t: "pose", x: -45, y: 55, z: -43, yaw: 0.7, g: [5, 0, 12.5, 0, 0, 0] }));
  assert.ok(room.dirty, "changing stance with no positional movement still schedules a snapshot");
  assert.equal(player.gx, null, "a pose with locomotion and no extra has none");
  room.webSocketMessage(ws, JSON.stringify({ t: "body", name: "YellowBrokeIt" }));
  assert.equal(player.g, null, "switching back to the Ooga clears companion state");
  room.webSocketMessage(ws, JSON.stringify({ t: "pose", x: -45, y: 40, z: -43, yaw: 0, g }));
  assert.equal(player.g, null, "Ooga poses cannot install companion locomotion");
  room.webSocketMessage(ws, JSON.stringify({ t: "body", name: "someone-else" }));
  assert.equal(player.body, null);
  assert.ok(sent.some(m => m.t === "release" && m.reason === "not-yours"));
  room.webSocketMessage(ws, JSON.stringify({ t: "zone", name: "scene-bifrost" }));
  assert.equal(room.view(player).zone, "scene-bifrost");
});

test("room passes DSB wallets to the pages in their zone, and hands the live ones to whoever walks in", () => {
  const Room = roomClass(), room = Object.create(Room.prototype), now = Date.now();
  room.sockets = new Map();
  room.hockeyTables = [null, null, null];
  room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map(); room.voiceSig = new Map();
  room.scheduleFlush = () => {};
  const join = (id, login, zone) => {
    const sent = [];
    const ws = { deserializeAttachment: () => ({ id }), serializeAttachment() {}, send: text => sent.push(JSON.parse(text)) };
    const p = room.record(ws, { id, login, display: login, contributor: true, body: login, x: 0, y: 0, z: 0, yaw: 0, zone });
    room.players.set(id, p);
    return { ws, p, sent };
  };
  const send = (who, msg) => { who.p.walletBucket = null; room.webSocketMessage(who.ws, JSON.stringify({ t: "wallet", ...msg })); };
  const heard = (who) => who.sent.filter(m => m.t === "wallet" || m.t === "wallets");
  const owner = join(1, "YellowBrokeIt", "dsb-outside"), near = join(2, "w-s-bitcoin", "dsb-outside"), hub = join(3, "NickDaGreek", "outside"), store = join(4, "bc1gui", "dsb-free-wallets");
  send(owner, { k: "take", u: 7, l: 2, f: 21 });
  const [taken] = heard(near);
  assert.deepEqual(taken.w.slice(0, 4), [1, 7, 2, "c"], "a player in the same zone sees it carried");
  assert.ok(Math.abs(taken.w[11] - (now + 21000)) < 1000, "and its fuse's end on the room's clock");
  assert.equal(heard(hub).length + heard(owner).length, 0, "nobody else, and not the owner, hears it");
  send(owner, { k: "throw", u: 7, f: 18, x: 1, y: 0, z: 2, vx: 1, vy: 2, vz: 3 });
  assert.deepEqual(heard(near).at(-1).w.slice(3, 10), ["f", 1, 0, 2, 1, 2, 3]);
  send(owner, { k: "take", u: 8, l: 0, f: 21 });
  send(owner, { k: "take", u: 9, l: 0, f: 21 });
  assert.equal(heard(near).at(-1).w[1], 8, "one carried at a time");
  room.webSocketMessage(owner.ws, JSON.stringify({ t: "zone", name: "dsb-free-wallets" }));
  assert.deepEqual(heard(store).at(-1).w.slice(1, 4), [8, 0, "c"], "the one carried walks into the store with its owner");
  room.webSocketMessage(hub.ws, JSON.stringify({ t: "zone", name: "dsb-outside" }));
  assert.deepEqual(heard(hub).at(-1).list.map(w => w.slice(1, 4)), [[7, 2, "f"]], "walking in shows the live ones there, not those carried elsewhere");
  send(owner, { k: "blast", u: [7] });
  assert.deepEqual(heard(near).at(-1), { t: "wallet", k: "blast", id: 1, u: [7] }, "a blast reaches the zone where the wallet lay");
  assert.equal(heard(store).some(m => m.k === "blast"), false);
  assert.deepEqual(Array.from(owner.p.wallets, w => w.u), [8], "and the room forgets it");
  send(owner, { k: "down", u: 8, f: 15, x: 0, y: 0, z: 0 });
  for (let u = 20; u < 30; u++) { send(owner, { k: "take", u, l: 0, f: 21 }); send(owner, { k: "down", u, f: 20, x: 0, y: 0, z: 0 }); }
  assert.equal(owner.p.wallets.length, protocol.WALLET_CAP, "at most WALLET_CAP live at once");
  const before = heard(store).length;
  owner.p.walletBucket = null;
  for (let i = 0; i < 20; i++) room.webSocketMessage(owner.ws, JSON.stringify({ t: "wallet", k: "up", u: 8, f: 10 }));
  assert.equal(heard(store).length - before, protocol.WALLET_BURST, "a burst past the bucket is dropped");
  room.webSocketMessage(owner.ws, JSON.stringify({ t: "body", name: "gorilla:YellowBrokeIt" }));
  send(owner, { k: "up", u: 8, f: 9 });
  room.webSocketMessage(near.ws, JSON.stringify({ t: "zone", name: "outside" }));
  send(near, { k: "take", u: 1, l: 0, f: 21 });
  assert.equal(heard(store).length - before, protocol.WALLET_BURST, "a gorilla, or a player out of DSB, sends none");
});

test("room carries an Ooga's jetpack to every page and drops it with the body", () => {
  const Room = roomClass(), room = Object.create(Room.prototype), sent = [];
  room.sockets = new Map();
  room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map(); room.voiceSig = new Map();
  let attachment;
  const ws = { deserializeAttachment: () => ({ id: 1 }), serializeAttachment: value => { attachment = value; }, send: text => sent.push(JSON.parse(text)) };
  const player = room.record(ws, { id: 1, login: "YellowBrokeIt", display: "Yellow", body: "YellowBrokeIt", x: 0, y: 0, z: 0, yaw: 0 });
  room.players.set(1, player);
  room.scheduleFlush = () => {};
  const state = () => sent.filter(m => m.t === "state").at(-1);
  room.webSocketMessage(ws, JSON.stringify({ t: "pose", x: 1, y: 6, z: 1, yaw: 0, j: 5 }));
  assert.equal(attachment.j, 5, "a room that sleeps wakes with the jetpack still on");
  assert.equal(room.view(player).j, 5, "late joiners see it");
  room.snapshot();
  assert.deepEqual(state().ps, [1, 1, 6, 1, 0], "position records keep five fields");
  assert.deepEqual(state().js, [1, 5]);
  room.webSocketMessage(ws, JSON.stringify({ t: "pose", x: 1, y: 6, z: 1, yaw: 0 }));
  assert.equal(player.j, 0, "a pose without one takes it off");
  assert.ok(room.dirty, "taking it off without moving still schedules a snapshot");
  room.snapshot();
  assert.equal("js" in state(), false, "with nobody wearing one the snapshot carries none");
  room.webSocketMessage(ws, JSON.stringify({ t: "pose", x: 1, y: 6, z: 1, yaw: 0, j: 3 }));
  room.webSocketMessage(ws, JSON.stringify({ t: "body", name: "gorilla:YellowBrokeIt" }));
  assert.equal(player.j, 0, "another body starts without it");
  room.webSocketMessage(ws, JSON.stringify({ t: "pose", x: 1, y: 6, z: 1, yaw: 0, j: 3 }));
  assert.equal(player.j, 0, "a gorilla never wears one");
});

test("room carries an Ooga's weapons and relays its shots and strikes to its own zone alone", () => {
  const Room = roomClass(), room = Object.create(Room.prototype);
  room.sockets = new Map();
  room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map(); room.voiceSig = new Map();
  room.scheduleFlush = () => {};
  const join = (id, login, zone) => {
    const sent = [], store = {};
    const ws = { deserializeAttachment: () => ({ id }), serializeAttachment: value => { store.a = value; }, send: text => sent.push(JSON.parse(text)) };
    const p = room.record(ws, { id, login, display: login, body: login, x: 0, y: 0, z: 0, yaw: 0, zone });
    room.players.set(id, p);
    return { ws, p, sent, store };
  };
  const shooter = join(1, "YellowBrokeIt", "outside"), near = join(2, "w-s-bitcoin", "outside"), away = join(3, "NickDaGreek", "dsb-outside");
  const w = 2 | 4 | 12 << 3;
  room.webSocketMessage(shooter.ws, JSON.stringify({ t: "pose", x: 1, y: 0, z: 1, yaw: 0, w }));
  assert.equal(shooter.store.a.w, w, "a room that sleeps wakes with the weapon still in hand");
  assert.equal(room.view(shooter.p).w, w, "late joiners see it");
  room.snapshot();
  assert.deepEqual(near.sent.filter(m => m.t === "state").at(-1).ws, [1, w]);
  const a = [1, 1.5, 1, 20, 1, 5];
  room.webSocketMessage(shooter.ws, JSON.stringify({ t: "shot", a }));
  room.webSocketMessage(shooter.ws, JSON.stringify({ t: "swing" }));
  assert.deepEqual(near.sent.filter(m => m.t === "shot" || m.t === "swing"), [{ t: "shot", id: 1, a }, { t: "swing", id: 1 }],
    "a player in the same zone sees the shot and the strike");
  assert.equal(away.sent.some(m => m.t === "shot" || m.t === "swing"), false, "another zone hears neither");
  assert.equal(shooter.sent.some(m => m.t === "shot" || m.t === "swing"), false, "the shooter's own page already drew them");
  for (let i = 0; i < 20; i++) room.webSocketMessage(shooter.ws, JSON.stringify({ t: "shot", a }));
  assert.equal(near.sent.filter(m => m.t === "shot").length, 6, "a burst past the bucket is dropped");
  room.webSocketMessage(shooter.ws, JSON.stringify({ t: "body", name: "gorilla:YellowBrokeIt" }));
  assert.equal(shooter.p.w, 0, "another body starts empty-handed");
  const before = near.sent.length;
  shooter.p.shotBucket = shooter.p.swingBucket = null;
  room.webSocketMessage(shooter.ws, JSON.stringify({ t: "shot", a }));
  room.webSocketMessage(shooter.ws, JSON.stringify({ t: "swing" }));
  room.webSocketMessage(shooter.ws, JSON.stringify({ t: "pose", x: 1, y: 0, z: 1, yaw: 0, w }));
  assert.equal(near.sent.slice(before).some(m => m.t === "shot" || m.t === "swing"), false, "a gorilla neither shoots nor swings for others");
  assert.equal(shooter.p.w, 0, "nor holds a weapon");
});

test("voice lists survive the room sleeping and follow a microphone published again", () => {
  const Room = roomClass();
  const socket = (id, store) => ({ sent: [], deserializeAttachment: () => store.a, serializeAttachment(value) { store.a = JSON.parse(JSON.stringify(value)); }, send(text) { this.sent.push(JSON.parse(text)); } });
  const stores = { 1: {}, 2: {} }, sockets = { 1: socket(1, stores[1]), 2: socket(2, stores[2]) };
  const wake = () => {
    const room = Object.create(Room.prototype);
    room.sockets = new Map();
    room.sfu = {};
    room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map();
    for (const id of [1, 2]) if (stores[id].a) room.players.set(id, room.record(sockets[id], stores[id].a));
    return room;
  };
  const room = Object.create(Room.prototype);
  room.sockets = new Map();
  room.sfu = {};
  room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map();
  for (const id of [1, 2]) {
    const p = room.record(sockets[id], { id, login: `p${id}`, display: `p${id}`, body: id === 1 ? "gorilla:ooga-1" : "ooga-2", g: id === 1 ? [4, 1.8, 12, 1, 0, 0] : null, zone: "factory.hall", x: 0, y: 0, z: 0, yaw: 0 });
    p.voice = { pub: `pub${id}`, sub: `sub${id}`, track: "mic", gen: 10 + id };
    room.players.set(id, p);
    sockets[id].serializeAttachment(room.attachment(p));
  }
  room.updateVoice();
  const last = (id) => sockets[id].sent.filter((m) => m.t === "voice").at(-1);
  assert.deepEqual(last(1), { t: "voice", peers: [2], gens: [12] });
  // Asleep and woken: the room still knows what it sent, so nothing repeats...
  const woken = wake();
  assert.equal(woken.players.get(1).body, "gorilla:ooga-1");
  assert.deepEqual(woken.players.get(1).g, [4, 1.8, 12, 1, 0, 0], "hibernation preserves a companion's locomotion");
  const before = sockets[1].sent.length;
  woken.updateVoice();
  assert.equal(sockets[1].sent.length, before);
  // ...and when the other leaves, the list that just went empty is sent (it used to be assumed sent).
  woken.players.delete(2);
  woken.updateVoice();
  assert.deepEqual(last(1), { t: "voice", peers: [], gens: [] });
  // The other back with a microphone published again: a new count, so the listener pulls it anew.
  const back = woken.record(sockets[2], { id: 2, login: "p2", display: "p2", body: "ooga-2", zone: "factory", x: 0, y: 0, z: 0, yaw: 0 });
  back.voice = { pub: "pub2b", sub: "sub2b", track: "mic", gen: 99 };
  woken.players.set(2, back);
  woken.updateVoice();
  assert.deepEqual(last(1), { t: "voice", peers: [2], gens: [99] }, "the tunnel and the hall share voice");
});

test("SFU stays unavailable without secrets and uses bounded upstream calls with mocked transport", async t => {
  assert.equal(sfuClient({}), null);
  const original = globalThis.fetch, calls = [];
  const deadlines = [];
  t.mock.method(AbortSignal, "timeout", ms => { deadlines.push(ms); return new AbortController().signal; });
  globalThis.fetch = async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => ({ sessionId: "fixture" }) }; };
  try {
    const client = sfuClient({ REALTIME_APP_ID: "fixture-app", REALTIME_SECRET: "fixture-only" });
    await client.newSession(); await client.newTracks("fixture", { tracks: [] });
    await client.renegotiate("fixture", "fixture-sdp"); await client.closeTracks("fixture", ["0"]);
    assert.deepEqual(calls.map(c => c.options.method), ["POST", "POST", "PUT", "PUT"]);
    assert.ok(calls.every(c => c.url.startsWith("https://rtc.live.cloudflare.com/v1/apps/fixture-app/sessions/")));
    assert.equal(JSON.parse(calls[3].options.body).force, true);
    await client.getSession("fixture");
    assert.deepEqual(deadlines, [5000, 5000, 5000, 5000, 5000], "request-path SFU calls keep their existing deadlines");
    await client.closeTracks("fixture", ["0"], true); await client.getSession("fixture", true);
    assert.ok(deadlines[5] > 5000 && deadlines[5] < 10000 && deadlines[6] > 5000 && deadlines[6] < 10000,
      "only background cleanup allows the longer transport response deadline");
    globalThis.fetch = async () => ({ ok: false, status: 410, json: async () => ({ errorCode: "session_error" }) });
    await assert.rejects(client.getSession("fixture"), err => err.status === 410 && err.code === "session_error",
      "a terminal upstream response reaches cleanup instead of being obscured as a local timeout");
  } finally { globalThis.fetch = original; }
});

test("TURN credentials require the active room token and return only a temporary TLS relay", async () => {
  const Room = roomClass(), room = Object.create(Room.prototype);
  room.sockets = new Map();
  const player = { id: 1, login: "YellowBrokeIt", connectionToken: "active" };
  room.players = new Map([[1, player]]);
  room.env = { REALTIME_APP_ID: "test-app", REALTIME_SECRET: "test-app-secret", REALTIME_TURN_KEY_ID: "test-key", REALTIME_TURN_TOKEN: "test-token" };
  const request = token => new Request("https://example.test/voice/ice", { method: "POST", headers: { "x-player-id": "1", "x-room-token": token } });
  const original = globalThis.fetch, calls = [], tls = "turns:turn.cloudflare.com:443?transport=tcp";
  let replaced = false, moved = false;
  globalThis.fetch = async (url, options) => {
    // As workerd does: its fetch has no "error" redirect mode and throws on it.
    if (options.redirect !== undefined && options.redirect !== "follow" && options.redirect !== "manual") throw new TypeError(`Invalid redirect value ${options.redirect}`);
    calls.push({ url, options });
    if (replaced) room.players.set(1, { id: 1, connectionToken: "replacement" });
    if (moved) return new Response(null, { status: 307, headers: { location: "https://attacker.example/" } });
    return Response.json({ iceServers: [{ urls: ["turn:turn.cloudflare.com:53?transport=udp", tls], username: "temporary", credential: "limited" }] });
  };
  try {
    assert.deepEqual(await (await room.voiceRequest("ice", request("active"))).json(), {}, "relay stays disabled without its limiter");
    room.env.VOICE_ICE_LIMITER = {};
    assert.equal((await room.voiceRequest("ice", request("wrong"))).status, 409);
    assert.equal(calls.length, 0);
    const res = await room.voiceRequest("ice", request("active"));
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), { iceServers: [{ urls: tls, username: "temporary", credential: "limited" }], ttl: 7200 });
    assert.equal(calls[0].url, "https://rtc.live.cloudflare.com/v1/turn/keys/test-key/credentials/generate-ice-servers");
    assert.equal(calls[0].options.headers.authorization, "Bearer test-token");
    assert.equal(calls[0].options.redirect, "manual");
    assert.equal(JSON.parse(calls[0].options.body).ttl, 7200);
    room.env.REALTIME_TURN_TTL = "300";
    assert.equal((await (await room.voiceRequest("ice", request("active"))).json()).ttl, 300);
    assert.equal(JSON.parse(calls[1].options.body).ttl, 300);
    moved = true;
    assert.deepEqual(await (await room.voiceRequest("ice", request("active"))).json(), {}, "a redirect is no relay, never followed");
    moved = false;
    let evicted = false;
    room.evict = (p, reason) => { evicted = p === player && reason === "revoked"; };
    player.login = "not-a-contributor";
    assert.equal((await room.voiceRequest("ice", request("active"))).status, 403);
    assert.ok(evicted); assert.equal(calls.length, 3, "revoked accounts cannot mint relay credentials");
    player.login = "YellowBrokeIt";
    replaced = true;
    assert.equal((await room.voiceRequest("ice", request("active"))).status, 409);
  } finally { globalThis.fetch = original; }
});

const studioRoom = () => {
  const Room = roomClass(), room = Object.create(Room.prototype);
  room.sockets = new Map();
  room.hockeyTables = [null, null, null];
  room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map(); room.studio = studio.studioState(1000); room.env = { STUDIO_HOST_IDS: "1,3" }; room.cleanupJobs = [];
  room.doorQueue = []; room.doorActive = null; room.doorPasses = new Map(); room.roomLocks = new Map(); room.sweepAt = 0;
  const pending = [], storage = new Map();
  room.ctx = { waitUntil: p => pending.push(p), storage: { put: async (k, v) => storage.set(k, structuredClone(v)), getAlarm: async () => null, setAlarm: async () => {} } };
  room.sfu = { closeTracks: async (_session, mids) => ({ tracks: mids.map(mid => ({ mid })) }), getSession: async () => ({ tracks: [] }) };
  const add = (id, fields = {}) => {
    const ws = { sent: [], send(text) { this.sent.push(JSON.parse(text)); }, serializeAttachment() {} };
    const p = room.record(ws, { id, login: `synthetic-${id}`, contributor: true, zone: studio.STUDIO_ZONE, x: -2.4, y: .75, z: -2.1, body: `synthetic-${id}`, connectionToken: `token-${id}`, ...fields });
    room.players.set(id, p); return p;
  };
  const call = (p, op, body) => room.voiceRequest(op, new Request(`https://example.test/voice/${op}`, { method: "POST", headers: { "x-player-id": String(p.id), "x-room-token": p.connectionToken }, body: JSON.stringify(body) }));
  return { room, add, call, pending, storage };
};

test("Studio host, seat, playback and transfer permissions remain separate from NPC host", () => {
  const { room, add } = studioRoom(), host = add(1), attendee = add(2), next = add(3);
  room.hostId = 2;
  room.studioCommand(attendee, { action: "claim" }); assert.equal(room.studio.hostId, 0);
  room.studioCommand(host, { action: "claim", commandId: "claim1" }); assert.equal(room.studio.hostId, 1);
  const { revision, epoch } = room.studio;
  room.studioCommand(host, { action: "claim", commandId: "claim2" });
  assert.equal(room.studio.revision, revision, "a second claim by the host (a double click) changes nothing"); assert.equal(room.studio.epoch, epoch);
  room.studioCommand(attendee, { action: "seat", seat: 0 }); assert.equal(attendee.studioSeat, 0);
  room.studioCommand(next, { action: "seat", seat: 0 }); assert.equal(next.studioSeat, undefined);
  assert.equal(studio.studioCanSpeak(room.studio, attendee), true);
  room.studioCommand(host, { action: "mode", mode: "presentation" });
  assert.equal(studio.studioCanSpeak(room.studio, attendee), false);
  room.studioCommand(attendee, { action: "play" }); assert.equal(room.studio.playing, false);
  room.studioCommand(host, { action: "transfer", id: 2 }); assert.equal(room.studio.hostId, 1);
  room.studioCommand(host, { action: "transfer", id: 3 }); assert.equal(room.studio.hostId, 3);
  room.leaveStudio(next); assert.equal(room.studio.mode, "suspended"); assert.equal(room.studio.playing, false);
});

test("Studio receive-only listener hears host but unseated/presentation microphones are denied", async () => {
  const { room, add, call } = studioRoom(), host = add(1), listener = add(2, { body: null });
  room.studio.hostId = 1; room.studio.mode = "presentation";
  host.voice = { pub: "host", track: "mic", sub: "h", gen: 1 };
  room.sfu.newSession = async () => ({ sessionId: "listener" });
  assert.equal((await call(listener, "session", { kind: "sub" })).status, 200);
  assert.deepEqual(protocol.voicePeers([...room.players.values()], room.studio).get(2), [1]);
  const hostVoice = () => host.ws.sent.filter(m => m.t === "voice").at(-1);
  assert.deepEqual(hostVoice().peers, []);
  assert.equal(hostVoice().listeners, 1, "a receive-only audience must keep the host microphone live");
  const sent = host.ws.sent.length;
  room.updateVoice(); assert.equal(host.ws.sent.length, sent, "unchanged listener counts are not rebroadcast");
  await call(listener, "leave", {});
  assert.equal(hostVoice().listeners, 0, "the final receiver departure is sent even with no publishers");
  await call(listener, "session", { kind: "sub" });
  assert.equal(hostVoice().listeners, 1, "receive-only rejoin updates the speaker's gate");
  await call(host, "leave", {});
  const beforeRestart = host.ws.sent.length;
  await call(host, "session", { kind: "sub" });
  assert.ok(host.ws.sent.length > beforeRestart, "a fresh receiver must receive its current audience even when the list is unchanged");
  assert.equal(hostVoice().listeners, 1);
  assert.equal((await call(listener, "session", { kind: "pub" })).status, 403);
  const stale = await room.voiceRequest("session", new Request("https://example.test", { method: "POST", headers: { "x-player-id": "2", "x-room-token": "old-tab" }, body: '{}' }));
  assert.equal(stale.status, 409);
});

test("presentation revokes existing publications and subscriptions without trusting attendees", async () => {
  const { room, add, pending } = studioRoom(), host = add(1), speaker = add(2), listener = add(3);
  room.studio.hostId = 1; room.studio.mode = "discussion"; speaker.studioSeat = 0;
  speaker.voice = { pub: "speaker-session", pubMid: "0", track: "mic", gen: 1, mids: {} };
  listener.voice = { sub: "listener-session", mids: { "7": 2 }, gen: 0 };
  const closed = []; room.sfu.closeTracks = async (session, mids) => { closed.push([session, mids]); return { tracks: mids.map(mid => ({ mid })) }; };
  room.studioCommand(host, { action: "mode", mode: "presentation" });
  assert.equal(speaker.voice.pub, null); assert.equal(speaker.voice.track, null);
  await Promise.all(pending); await room.retryCleanup();
  assert.ok(closed.some(([s, mids]) => s === "speaker-session" && mids.includes("0")));
  assert.ok(closed.some(([s, mids]) => s === "listener-session" && mids.includes("7")));
});

test("simulated 8/16/32-account Studio sessions preserve audience, moderation, transfer and cleanup", async t => {
  for (const count of [8, 16, 32]) await t.test(`${count} authenticated fixture accounts; mocked SFU transport`, async () => {
    const { room, add, call, pending } = studioRoom();
    const players = Array.from({ length: count }, (_, i) => add(i + 1));
    const host = players[0], sessions = new Map(); let serial = 0;
    const settle = async () => { while (pending.length) await Promise.all(pending.splice(0)); await room.retryCleanup(); };
    room.sfu.newSession = async () => { const sessionId = `fixture-${++serial}`; sessions.set(sessionId, new Map()); return { sessionId }; };
    room.sfu.newTracks = async (session, body) => {
      const owned = sessions.get(session);
      const tracks = body.tracks.map(track => {
        const mid = track.location === "local" ? track.mid : `r${owned.size}`;
        owned.set(mid, { ...track, mid, status: "active" });
        return { ...track, mid };
      });
      return { tracks, sessionDescription: { type: "answer", sdp: "simulated SDP; no media transport" } };
    };
    room.sfu.closeTracks = async (session, mids) => ({ tracks: mids.map(mid => { const track = sessions.get(session)?.get(mid); if (track) track.status = "inactive"; return { mid }; }) });
    room.sfu.getSession = async session => ({ tracks: [...(sessions.get(session)?.values() || [])] });
    const publish = async p => {
      assert.equal((await call(p, "session", { kind: "pub" })).status, 200);
      assert.equal((await call(p, "publish", { mid: "0", sdp: "simulated offer" })).status, 200);
      assert.equal((await call(p, "live", {})).status, 200);
    };
    const pull = async p => {
      const already = new Set(Object.values(p.voice.mids || {}));
      const ids = protocol.voicePeers([...room.players.values()], room.studio).get(p.id).filter(id => !already.has(id));
      assert.equal((await call(p, "pull", { ids })).status, 200);
    };
    const active = location => [...sessions.values()].flatMap(tracks => [...tracks.values()]).filter(track => track.status === "active" && track.location === location).length;
    room.studioCommand(host, { action: "claim" });
    room.studioCommand(host, { action: "mode", mode: "presentation" });
    for (const p of players) assert.equal((await call(p, "session", { kind: "sub" })).status, 200);
    await publish(host);
    for (const p of players) await pull(p);
    assert.equal(active("remote"), count - 1);
    const hostState = () => host.ws.sent.filter(m => m.t === "voice").at(-1);
    assert.equal(hostState().listeners, count - 1);
    assert.deepEqual(hostState().peers, [], "a host can speak to a wholly receive-only audience");
    room.studioCommand(host, { action: "mode", mode: "discussion" });
    for (let i = 1; i < players.length; i++) {
      const p = players[i], seat = studio.studioSeats[i - 1]; Object.assign(p, seat);
      room.studioCommand(p, { action: "seat", seat: i - 1 });
      assert.equal(studio.studioCanSpeak(room.studio, p), true);
      await publish(p);
    }
    for (const p of players) { await pull(p); assert.equal(Object.keys(p.voice.mids).length, count - 1); }
    assert.equal(active("remote"), count * (count - 1));
    room.studioCommand(host, { action: "mode", mode: "presentation" }); await settle();
    assert.equal(active("local"), 1); assert.equal(active("remote"), count - 1);
    assert.ok(players.slice(1).every(p => !p.voice.pub && !p.voice.track));
    room.studioCommand(host, { action: "mode", mode: "qa" });
    const guest = players[1]; room.studioCommand(guest, { action: "raise" }); room.studioCommand(host, { action: "invite", id: guest.id });
    assert.equal(guest.voice.pub, null, "invitation never publishes without the guest's request");
    await publish(guest); for (const p of players) await pull(p);
    room.studioCommand(guest, { action: "lower" }); await settle();
    assert.equal(active("local"), 1); assert.equal(active("remote"), count - 1);
    const epoch = room.studio.epoch;
    room.studioCommand(host, { action: "transfer", id: 3 }); await settle();
    assert.equal(room.studio.hostId, 3); assert.equal(room.studio.epoch, epoch + 1);
    assert.ok(players.every(p => !p.voice.pub), "transfer requires fresh microphone consent");
    await publish(players[2]); for (const p of players) await pull(p);
    room.leaveStudio(players[2]); await settle();
    assert.equal(room.studio.mode, "suspended"); assert.equal(active("local"), 0); assert.equal(active("remote"), 0);
    for (const p of players) assert.equal((await call(p, "leave", {})).status, 200);
    await settle();
    assert.ok(room.cleanupJobs.every(job => job.inspect && job.mids.length === 0), "empty sessions retain ownership during the late-allocation inspection window");
    for (const job of room.cleanupJobs) job.inspectUntil = 0; // Advance beyond the existing bounded inspection window, without sleeping.
    await room.retryCleanup(); assert.equal(room.cleanupJobs.length, 0);
    assert.equal(active("local"), 0); assert.equal(active("remote"), 0);
  });
});

test("late publication cannot resurrect a revoked microphone and its allocated MID is closed", async () => {
  const { room, add, call } = studioRoom(), host = add(1), speaker = add(2);
  room.studio.hostId = 1; room.studio.mode = "discussion"; speaker.studioSeat = 0;
  speaker.voice.pub = "pending-session";
  let finish; room.sfu.newTracks = () => new Promise(resolve => { finish = resolve; });
  const closed = []; room.sfu.closeTracks = async (session, mids) => { closed.push([session, mids]); return { tracks: mids.map(mid => ({ mid })) }; };
  const request = call(speaker, "publish", { sdp: "synthetic", mid: "0" });
  await new Promise(resolve => setImmediate(resolve));
  room.studioCommand(host, { action: "mode", mode: "presentation" });
  finish({ tracks: [{ mid: "9" }], sessionDescription: { type: "answer", sdp: "synthetic" } });
  assert.equal((await request).status, 409); await room.retryCleanup();
  assert.equal(speaker.voice.track, null);
  assert.ok(closed.some(([s, mids]) => s === "pending-session" && mids.includes("9")));
});

test("failed and uncertain closures retain durable cleanup ownership for retry", async () => {
  const { room, storage } = studioRoom();
  room.sfu.closeTracks = async () => ({ tracks: [{ mid: "0", errorCode: "temporarily_unavailable" }] });
  await room.queueClose("synthetic-session", ["0"]);
  assert.equal(room.cleanupJobs.length, 1); assert.equal(storage.get("voiceCleanup").length, 1);
  room.sfu.closeTracks = async () => ({ tracks: [{ mid: "0" }] });
  await room.retryCleanup(); assert.equal(room.cleanupJobs.length, 0);
  let active = true;
  room.sfu.getSession = async () => ({ tracks: [{ mid: "4", status: active ? "active" : "inactive" }] });
  room.sfu.closeTracks = async (_session, mids) => { active = false; return { tracks: mids.map(mid => ({ mid })) }; };
  await room.queueClose("uncertain-session", [], true);
  assert.equal(room.cleanupJobs.length, 1); assert.deepEqual([...room.cleanupJobs[0].mids], []);
  room.cleanupJobs[0].inspectUntil = 0; await room.retryCleanup(); assert.equal(room.cleanupJobs.length, 0);
});

test("an inspection timeout still closes known tracks and retains unknown allocations for recovery", async () => {
  const { room, storage } = studioRoom(), closed = [];
  room.sfu.getSession = async () => { throw new DOMException("Timed out", "TimeoutError"); };
  room.sfu.closeTracks = async (_session, mids) => {
    closed.push([...mids]);
    return { tracks: mids.map(mid => ({ mid, errorCode: "close_track_error" })) };
  };
  await room.queueClose("uncertain", ["0"], true);
  assert.deepEqual(closed, [["0"]], "a failed inspection cannot starve a known close");
  assert.deepEqual(storage.get("voiceCleanup")[0].mids, [], "already-closed MIDs are not retried");
  room.cleanupJobs[0].inspectUntil = 0;
  await room.retryCleanup();
  assert.equal(room.cleanupJobs.length, 1, "the elapsed inspection window does not make a timeout proof of absence");
  assert.equal(closed.length, 1, "only the unresolved inspection is retried");
  room.sfu.getSession = async () => ({ tracks: [{ mid: "late", status: "active" }] });
  room.sfu.closeTracks = async (_session, mids) => { closed.push([...mids]); return { tracks: mids.map(mid => ({ mid })) }; };
  await room.retryCleanup();
  assert.deepEqual(closed, [["0"], ["late"]], "recovered inspection accounts for the late allocation");
  assert.deepEqual(storage.get("voiceCleanup"), []);

  room.sfu.getSession = async () => { const error = new Error("gone"); error.status = 404; throw error; };
  await room.queueClose("gone", ["1"], true);
  assert.equal(closed.length, 2, "an explicitly absent session needs no close");
  assert.equal(room.cleanupJobs.length, 0);
});

test("cleanup retires confirmed expired SFU sessions but keeps other failures", async () => {
  const { room, storage } = studioRoom();
  const fail = (status, code) => async () => { const error = new Error("fixture"); error.status = status; error.code = code; throw error; };
  // Cloudflare documents 410 for `session_error` alone, so any 410 confirms it, its body's code or none (sfu.js `sessionGone`).
  for (const [status, code] of [[410, "session_error"], [410, undefined], [410, "other"], [404, undefined]]) for (const inspect of [true, false]) {
    room.sfu.getSession = fail(status, code);
    room.sfu.closeTracks = fail(status, code);
    await room.queueClose("expired", ["0"], inspect);
    assert.equal(room.cleanupJobs.length, 0, "both inspection and close can confirm a retired session");
    assert.deepEqual(storage.get("voiceCleanup"), []);
  }
  for (const [status, code] of [[425, "session_error"], [503, "session_error"], [0, undefined]]) {
    room.sfu.getSession = fail(status, code); room.sfu.closeTracks = fail(status, code);
    await room.queueClose("unresolved", ["0"], true);
    assert.equal(room.cleanupJobs.length, 1, "an unrelated status/code must not release ownership");
    assert.deepEqual([...room.cleanupJobs[0].mids], ["0"]);
  }
});

test("receive-only Studio departure forcibly closes subscriptions and moderation survives reentry", async () => {
  const { room, add, pending } = studioRoom(), host = add(1), listener = add(2, { body: null });
  room.studio.hostId = 1; room.studio.mode = "discussion";
  host.voice = { pub: "host-pub", pubMid: "0", track: "mic", gen: 1 };
  listener.voice = { sub: "listener-sub", mids: { "5": 1 }, gen: 0 };
  const closed = []; room.sfu.closeTracks = async (session, mids) => { closed.push([session, mids]); return { tracks: mids.map(mid => ({ mid })) }; };
  listener.ws.deserializeAttachment = () => ({ id: 2 });
  room.webSocketMessage(listener.ws, JSON.stringify({ t: "zone", name: "outside" }));
  await Promise.all(pending); await room.retryCleanup();
  assert.ok(closed.some(([session, mids]) => session === "listener-sub" && mids.includes("5")));
  listener.zone = studio.STUDIO_ZONE; listener.body = "synthetic"; listener.studioSeat = 0;
  room.studioCommand(host, { action: "revoke", id: 2 });
  room.leaveStudio(listener); listener.zone = studio.STUDIO_ZONE; listener.studioSeat = 0;
  assert.equal(studio.studioCanSpeak(room.studio, listener), false);
  const rejoined = { ...listener, studioRevoked: false }; assert.equal(studio.studioCanSpeak(room.studio, rejoined), false);
});

test("banned accounts lose their socket and media on the bounded account sweep", async () => {
  const { room, add, pending } = studioRoom(), host = add(1);
  room.studio.hostId = 1; room.studio.mode = "presentation";
  host.voice = { pub: "banned-pub", pubMid: "0", track: "mic", gen: 1 };
  host.ws.close = () => {};
  room.ctx.getWebSocketAutoResponseTimestamp = () => null;
  room.env.DB = { prepare: () => ({ bind: () => ({ first: async () => ({ id: 1, banned_at: 1 }) }) }) };
  const closed = []; room.sfu.closeTracks = async (session, mids) => { closed.push([session, mids]); return { tracks: mids.map(mid => ({ mid })) }; };
  await room.alarm(); await Promise.all(pending); await room.retryCleanup();
  assert.equal(room.players.size, 0); assert.equal(room.studio.mode, "suspended");
  assert.ok(closed.some(([session]) => session === "banned-pub"));
});

test("transfer closes both host microphones and rejects the old in-flight publication", async () => {
  const { room, add, call, pending } = studioRoom(), host = add(1), next = add(3);
  room.studio.hostId = 1; room.studio.mode = "discussion"; host.studioSeat = 0;
  host.voice.pub = "old-host"; next.voice.pub = "new-host"; next.voice.pubMid = "1";
  let finish; room.sfu.newTracks = () => new Promise(resolve => { finish = resolve; });
  const closed = []; room.sfu.closeTracks = async (session, mids) => { closed.push([session, mids]); return { tracks: mids.map(mid => ({ mid })) }; };
  const request = call(host, "publish", { sdp: "synthetic", mid: "0" });
  await new Promise(resolve => setImmediate(resolve));
  room.studioCommand(host, { action: "transfer", id: 3 });
  finish({ tracks: [{ mid: "0" }] });
  assert.equal((await request).status, 409); await Promise.all(pending); await room.retryCleanup();
  assert.equal(host.voice.track, null); assert.equal(next.voice.pub, null);
  assert.ok(closed.some(([session]) => session === "new-host"));
});

test("inspection retention never closes successful MIDs twice and partial results retain only failures", async () => {
  const { room } = studioRoom(), active = new Set(["0", "1"]), calls = [];
  room.sfu.getSession = async () => ({ tracks: [...active].map(mid => ({ mid, status: "active" })) });
  let first = true;
  room.sfu.closeTracks = async (_session, mids) => {
    calls.push([...mids]);
    return { tracks: mids.map(mid => {
      assert.ok(active.has(mid), "must not close an already inactive MID");
      if (mid === "1" && first) return { mid, errorCode: "retry" };
      active.delete(mid); return mid === "0" ? { mid, errorCode: "close_track_error" } : { mid };
    }) };
  };
  await room.queueClose("synthetic", ["0", "1"], true);
  assert.deepEqual([...room.cleanupJobs[0].mids], ["1"]);
  first = false; await room.retryCleanup();
  assert.deepEqual(calls, [["0", "1"], ["1"]]);
  assert.deepEqual([...room.cleanupJobs[0].mids], []);
  room.cleanupJobs[0].inspectUntil = 0; await room.retryCleanup();
  assert.equal(room.cleanupJobs.length, 0); assert.equal(calls.length, 2);
  room.sfu.closeTracks = async () => ({});
  await room.queueClose("malformed", ["2"]);
  assert.deepEqual([...room.cleanupJobs[0].mids], ["2"], "missing acknowledgements retain ownership");
});

test("reviewed catalogue rejects arbitrary sources and playback uses each clip's duration", () => {
  assert.deepEqual(studio.STUDIO_SOURCES.map(row => row.id), ["sample", "sample-quiet"]);
  const sample = studio.STUDIO_SOURCES[0];
  for (const changed of [{ url: "https://unapproved.invalid/video.mp4" }, { url: "/media/../secret.mp4" }, { duration: Infinity }, { duration: -1 }, { captions: "https://unapproved.invalid/captions.vtt" }]) assert.deepEqual(studio.validateStudioCatalogue([{ ...sample, ...changed }]), []);
  assert.deepEqual(studio.validateStudioCatalogue([sample, sample]), []);
  assert.equal(protocol.parseClientMessage(JSON.stringify({ t: "studio", action: "source", source: "https://unapproved.invalid/video.mp4" })), null);
  const { room, add } = studioRoom(), host = add(1);
  room.studioCommand(host, { action: "claim" });
  room.studioCommand(host, { action: "source", source: "sample-quiet" });
  assert.equal(room.studio.source, "sample-quiet");
  room.studioCommand(host, { action: "seek", position: 10 }); assert.equal(room.studio.position, 0);
  room.studioCommand(host, { action: "seek", position: 8 }); assert.equal(room.studio.position, 8);
  room.studioCommand(host, { action: "play" }); assert.equal(room.studio.position, 0);
  assert.equal(studio.studioPosition({ ...room.studio, position: 7, at: 1000, playing: true }, 4000), 8);
});

test("explicit empty or malformed host configuration fails closed, including an existing host", async () => {
  assert.equal(studio.studioHostAllowed({}, 321615163), false, "missing configuration never grants an implicit host");
  for (const value of ["", " ", "1,bad", "1,", "0,1", "-1,1", "1.0", "9007199254740992", 1]) assert.equal(studio.studioHostAllowed({ STUDIO_HOST_IDS: value }, 1), false);
  assert.equal(studio.studioHostAllowed({ STUDIO_HOST_IDS: "1, 3" }, 3), true);
  const { room, add, call } = studioRoom(), host = add(1);
  room.studio.hostId = 1; room.studio.mode = "presentation";
  room.env.STUDIO_HOST_IDS = "";
  room.studioCommand(host, { action: "play" }); assert.equal(room.studio.hostId, 0); assert.equal(room.studio.playing, false);
  room.studio.hostId = 1; room.studio.mode = "presentation";
  assert.equal((await call(host, "session", { kind: "pub" })).status, 403); assert.equal(room.studio.mode, "suspended");
});

test("Q&A requires a raised hand and host invitation, with explicit restoration and fresh mic consent", async () => {
  const { room, add, call } = studioRoom(), host = add(1), speaker = add(2), next = add(3);
  const command = (p, msg) => { p.studioBucket = null; room.studioCommand(p, msg); };
  command(host, { action: "claim" }); command(speaker, { action: "seat", seat: 0 });
  command(host, { action: "mode", mode: "qa" });
  assert.equal(studio.studioCanSpeak(room.studio, speaker), false);
  assert.equal((await call(speaker, "session", { kind: "pub" })).status, 403);
  command(host, { action: "invite", id: 2 }); assert.deepEqual([...room.studio.invited], []);
  command(speaker, { action: "raise" }); command(speaker, { action: "raise" }); assert.deepEqual([...room.studio.hands], [2]);
  command(speaker, { action: "invite", id: 2 }); assert.equal(studio.studioCanSpeak(room.studio, speaker), false);
  command(host, { action: "invite", id: 2 }); assert.equal(studio.studioCanSpeak(room.studio, speaker), true); assert.equal(speaker.voice.pub, null);
  assert.deepEqual([...room.studio.hands], []);
  command(speaker, { action: "lower" }); assert.equal(studio.studioCanSpeak(room.studio, speaker), false);
  command(speaker, { action: "raise" }); command(host, { action: "invite", id: 2 });
  command(host, { action: "revoke", id: 2 }); assert.deepEqual([...room.studio.invited], []); assert.equal(studio.studioCanSpeak(room.studio, speaker), false);
  command(speaker, { action: "restore", id: 2 }); assert.equal(studio.studioCanSpeak(room.studio, speaker), false);
  command(host, { action: "restore", id: 2 }); assert.equal(speaker.studioRevoked, false); assert.equal(studio.studioCanSpeak(room.studio, speaker), false, "restore does not invite or activate a mic");
  command(speaker, { action: "raise" }); command(host, { action: "invite", id: 2 });
  command(speaker, { action: "stand" }); assert.deepEqual([...room.studio.invited], []); assert.deepEqual([...room.studio.hands], []);
  command(speaker, { action: "seat", seat: 0 }); command(speaker, { action: "raise" }); command(host, { action: "invite", id: 2 });
  command(host, { action: "revoke", id: 3 }); command(host, { action: "transfer", id: 3 }); assert.equal(room.studio.hostId, 1, "revoked target requires explicit restore before transfer");
  command(host, { action: "restore", id: 3 }); command(host, { action: "transfer", id: 3 }); assert.equal(room.studio.hostId, next.id); assert.deepEqual([...room.studio.invited], []); assert.deepEqual([...room.studio.hands], []);
});

test("Studio wake migrates old snapshots, clamps catalogue edits and rechecks configured host permissions", async () => {
  const Room = roomClass();
  const wake = async (saved, ids) => {
    const pending = [];
    const attachments = [
      { id: 1, login: "synthetic-host", contributor: true, zone: studio.STUDIO_ZONE, body: "synthetic-host" },
      { id: 2, login: "synthetic-attendee", contributor: true, zone: studio.STUDIO_ZONE, body: "synthetic-attendee", studioSeat: 0 }
    ];
    const sockets = attachments.map(a => ({ deserializeAttachment: () => a, serializeAttachment() {}, send() {} }));
    const ctx = { setWebSocketAutoResponse() {}, getWebSockets: () => sockets, blockConcurrencyWhile: fn => pending.push(fn()), waitUntil: p => pending.push(p), storage: { get: async key => Array.isArray(key) ? new Map() : key === "studio" ? structuredClone(saved) : undefined, put: async () => {} } };
    const room = new Room(ctx, { STUDIO_HOST_IDS: ids }); await Promise.all(pending); return room;
  };
  const legacy = { ...studio.studioState(1000), hostId: 1, mode: "presentation", source: "sample-quiet", position: 99, playing: false };
  delete legacy.hands; delete legacy.invited;
  const disabled = await wake(legacy, "");
  assert.equal(disabled.studio.hostId, 0); assert.equal(disabled.studio.mode, "suspended"); assert.equal(disabled.studio.position, 8);
  assert.deepEqual([...disabled.studio.hands], []); assert.deepEqual([...disabled.studio.invited], []);
  const qa = await wake({ ...studio.studioState(1000), hostId: 1, mode: "qa", hands: [99], invited: [2, 99] }, "1");
  assert.deepEqual([...qa.studio.hands], []); assert.deepEqual([...qa.studio.invited], [2]); assert.equal(studio.studioCanSpeak(qa.studio, qa.players.get(2)), true);
  const removed = await wake({ ...legacy, source: "removed-video", playing: true }, "1");
  assert.equal(removed.studio.source, studio.STUDIO_SOURCES[0].id); assert.equal(removed.studio.playing, false); assert.equal(removed.studio.position, 0);
});

test("High Rollers room sends two visitors and a late arrival the same manifest and authoritative recovery",async()=>{
  let now=10000;
  const Room=roomClass({Date:class extends Date{static now(){return now;}},setTimeout:()=>1,clearTimeout:()=>{}});
  const room=Object.create(Room.prototype),saved=new Map();
  const accounts=new Map([[1,100000],[2,99999],[3,150000]]);
  room.env={DB:{prepare:()=>({bind:id=>({first:async()=>({chips:accounts.get(id),play:"{}",revision:1})})})}};
  room.ctx={storage:{put:async(k,v)=>saved.set(k,structuredClone(v))}};
  room.sockets=new Map();room.players=new Map();room.rollers=protocol.rollers.fresh();room.pinTries=new Map();room.chatBuckets=new Map();
  const join=id=>{
    const sent=[],ws={serializeAttachment(){},send:raw=>sent.push(JSON.parse(raw))};
    const p=room.record(ws,{id,login:"YellowBrokeIt",body:"YellowBrokeIt",zone:"emberden",x:-16,y:0,z:-28});
    room.players.set(id,p);room.sockets.set(ws,p);
    return {p,sent,call:()=>room.webSocketMessage(ws,JSON.stringify({t:"lift",floor:0}))};
  };
  const a=join(1),b=join(2);
  await b.call();assert.ok(b.sent.some(m=>m.error?.includes("100,000")));
  await a.call();await a.call();
  assert.equal(room.rollers.trip.riders.length,1);
  assert.equal(room.rollerPose(a.p,{x:4,y:1,z:5}),false);
  accounts.set(1,20);
  const c=join(3);room.showRollers(c.p);
  const last=who=>who.sent.filter(m=>m.t==="rollers" && m.trip).at(-1);
  assert.deepEqual(last(a).trip,last(b).trip);assert.deepEqual(last(a).trip,last(c).trip);
  assert.ok(last(a).admitted && !last(b).admitted);
  assert.ok(!JSON.stringify(last(b)).includes("chips"));
  room.rollers=structuredClone(saved.get("rollers"));
  now=room.rollers.trip.end;room.advanceRollers();
  assert.ok(room.deckGuest(1));
  Object.assign(b.p,{x:-6,y:15.2,z:-48.5});
  await room.rollerEntry(b.p,null);
  const held=b.sent.at(-1).held;
  assert.equal(held.id,2);
  assert.deepEqual(a.sent.at(-1).held,c.sent.at(-1).held);
  now=held.impact;room.advanceRollers();
  assert.equal(c.sent.at(-1).pane.broken,true);
  assert.equal(room.rollerPose(b.p,{x:0,y:15,z:0}),false);
  now=held.end;room.advanceRollers();
  assert.equal(b.p.y,0);assert.equal(b.p.x,4.5);
  assert.ok(room.rollerPose(b.p,{x:4.5,y:0,z:-26}));
});

test("suite grants permit a doorway crossing, never a direct jump, another guest or a stale generation",async()=>{
  const Room=roomClass(),room=Object.create(Room.prototype),saved=[];
  room.players=new Map();room.sockets=new Map();room.suiteViews=[];room.updateVoice=()=>{};room.saveAttachment=()=>{};
  room.ctx={storage:{put:async(k,v)=>saved.push(structuredClone(v))}};
  const add=id=>{
    const messages=[],ws={send:t=>messages.push(JSON.parse(t))};
    const p={ws,id,messages,x:-17.5,z:0,y:-7.8,zone:"emberden",body:"visitor"};
    room.players.set(id,p);room.sockets.set(ws,p);return p;
  };
  const host=add(1),visitor=add(2);
  const view={index:0,revision:2,generation:1,available:false,opened:123,host:1,members:[1]};
  await room.suiteChanged(view);
  assert.equal(visitor.messages[0].admitted,false);
  assert.equal(visitor.messages[0].members,undefined);
  assert.equal(visitor.messages[0].host,false);
  const door={x:-18.5,y:-7.8,z:0};
  host.suiteEntry={index:0,generation:1};
  assert.equal(room.suitePose(visitor,door),false);
  assert.equal(room.suitePose(host,{...door,x:-27}),false);
  assert.equal(room.suitePose(host,{...door,j:1}),false);
  assert.equal(room.suitePresent(1,0,1),false);
  assert.equal(room.suitePose(host,door),true);
  Object.assign(host,door);
  assert.equal(room.suitePresent(1,0,1),true);
  assert.equal(room.suitePresent(1,0,2),false);
  await room.suiteChanged({...view,members:[],revision:3});
  await room.suiteChanged(view);
  assert.equal(room.suitePresent(1,0,1),false);
  assert.equal(saved.length,2);
});

test("treasury visitors share one timed machine movement, including arrivals and cancellation", () => {
  const Room=roomClass(), room=Object.create(Room.prototype);
  room.env={};room.sockets=new Map();room.players=new Map();room.chatBuckets=new Map();room.pinTries=new Map();
  const add=(id,zone)=>{
    const heard=[],ws={send:text=>heard.push(JSON.parse(text)),serializeAttachment() {}};
    const p=room.record(ws,{id,zone,login:"YellowBrokeIt",body:"YellowBrokeIt",x:-21.5,y:0,z:-47});
    room.players.set(id,p);room.sockets.set(ws,p);
    return {p,heard};
  };
  const a=add(1,"emberden"), b=add(2,"emberden"), outside=add(3,"outside");
  const activate=p=>room.webSocketMessage(p.ws,JSON.stringify({t:"treasury",index:0}));
  activate(outside.p);assert.equal(a.heard.length,0);
  a.p.y=-7.8;activate(a.p);assert.equal(a.heard.length,0);
  a.p.y=0;activate(a.p);assert.equal(a.heard.length,1);assert.deepEqual(a.heard,b.heard);
  activate(a.p);activate(b.p);assert.equal(a.heard.length,1);assert.equal(outside.heard.length,0);
  const late=add(4,"emberden");room.showExhibits(late.p);assert.deepEqual(late.heard,a.heard);
  const action=a.heard[0];
  assert.deepEqual(Object.keys(action).sort(),["at","index","on","t"]);
  assert.equal(room.record(a.p.ws,room.attachment(a.p)).exhibit.at,action.at);
  room.scheduleFlush=()=>{};a.p.savedAt=0;
  room.webSocketMessage(a.p.ws,JSON.stringify({t:"pose",x:0,y:0,z:-31,yaw:0}));
  assert.deepEqual(b.heard.at(-1),{...action,on:false});assert.deepEqual(late.heard,b.heard);
  assert.equal(a.p.exhibit,null);
});

// Regression: a table voice choice survives hibernation, but never a scene change.
test("room scopes poker voice to Ember Den and clears it on departure", () => {
  const Room = roomClass(), room = Object.create(Room.prototype);
  room.sockets = new Map();
  room.hockeyTables = [null, null, null];
  room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map(); room.sfu = {};
  let attachment;
  const ws = { deserializeAttachment: () => ({ id: 1 }), serializeAttachment: value => { attachment = value; }, send() {} };
  const player = room.record(ws, { id: 1, login: "YellowBrokeIt", display: "Fixture", body: "YellowBrokeIt", zone: "outside" });
  room.players.set(1, player);
  const send = message => room.webSocketMessage(ws, JSON.stringify(message));
  send({ t: "poker-voice", table: 2 }); assert.equal(player.pokerVoice, null);
  send({ t: "zone", name: "emberden" }); send({ t: "poker-voice", table: 2 });
  assert.equal(attachment.pokerVoice, 2);
  assert.equal(room.record(ws, attachment).pokerVoice, 2);
  assert.equal(room.view(player).zone, "emberden");
  send({ t: "zone", name: "outside" });
  assert.equal(attachment.pokerVoice, null);
  send({ t: "zone", name: "emberden" }); assert.equal(player.pokerVoice, null);
  // The table a spectator stands by survives a hibernation, and goes with the zone.
  send({ t: "poker-voice", table: null, near: 4 });
  assert.deepEqual([attachment.pokerVoice, attachment.pokerNear, room.record(ws, attachment).pokerNear], [null, 4, 4]);
  send({ t: "zone", name: "outside" }); assert.equal(attachment.pokerNear, null);
});

// The merged rules: the Studio's bodiless listeners and permitted speakers, and Ember Den table voice, hold together.
test("voicePeers keeps Studio listener and speaker rules and Ember Den table isolation together", () => {
  const s = { ...studio.studioState(1000), hostId: 1, mode: "presentation" };
  const voice = (track = "mic") => ({ sub: "receive", pub: "publish", track });
  const players = [
    { id: 1, zone: studio.STUDIO_ZONE, body: "ooga-1", voice: voice() },
    { id: 2, zone: studio.STUDIO_ZONE, body: null, voice: voice(null) },
    { id: 3, zone: studio.STUDIO_ZONE, body: "ooga-3", studioSeat: 0, voice: voice() },
    { id: 4, zone: "emberden", body: "ooga-4", pokerVoice: 1, voice: voice() },
    { id: 5, zone: "emberden", body: "ooga-5", pokerVoice: 2, voice: voice() },
    { id: 6, zone: "emberden", body: "ooga-6", pokerVoice: 1, voice: voice() },
    { id: 7, zone: "emberden", body: "ooga-7", pokerVoice: null, voice: voice() },
    { id: 8, zone: "emberden", body: null, pokerVoice: 1, voice: voice() },
  ];
  const peers = protocol.voicePeers(players, s);
  assert.deepEqual(peers.get(2), [1], "a bodiless Studio listener hears the host only, not an unpermitted attendee");
  assert.deepEqual(peers.get(3), [1]);
  assert.deepEqual(peers.get(1), [], "a presentation attendee microphone is not heard");
  assert.deepEqual(peers.get(4), [6, 7], "same table hears each other, and the floor's spectators");
  assert.deepEqual(peers.get(5), [7], "a player at another table is not heard");
  assert.deepEqual(peers.get(7), [], "the walking floor does not hear the tables");
  assert.deepEqual(peers.get(8), [], "outside the Studio a bodiless page hears nobody");
  assert.ok(!peers.get(6).includes(8));
  s.mode = "discussion";
  assert.deepEqual(protocol.voicePeers(players, s).get(2), [1, 3], "a seated attendee is heard once discussion permits it");
  players[2].zone = "emberden"; players[2].pokerVoice = 2;
  assert.deepEqual(protocol.voicePeers(players, s).get(5), [3, 7], "Studio permission never widens Ember Den table voice");
});

test("a pull keeps still-eligible tracks, closes the rest through cleanup and records only kept MIDs", async () => {
  const { room, add, call, pending } = studioRoom();
  const listener = add(2, { zone: "emberden", pokerVoice: 1 }), a = add(1, { zone: "emberden", pokerVoice: 1 }), b = add(3, { zone: "emberden", pokerVoice: 1 }), c = add(4, { zone: "emberden", pokerVoice: 1 });
  listener.voice = { ...listener.voice, sub: "receive" };
  a.voice = { ...a.voice, pub: "pub-a", track: "mic", gen: 1 };
  b.voice = { ...b.voice, pub: "pub-b", track: "mic", gen: 1 };
  c.voice = { ...c.voice, pub: "pub-c", track: "mic", gen: 1 };
  let answer; room.sfu.newTracks = () => new Promise(resolve => { answer = resolve; });
  const closed = []; room.sfu.closeTracks = async (session, mids, background) => {
    assert.equal(background, false, "a pull's inline close must not take the longer background deadline");
    closed.push([session, [...mids]]); return { tracks: mids.map(mid => ({ mid })) };
  };
  const request = call(listener, "pull", { ids: [1, 3, 4, 3] });
  await new Promise(resolve => setImmediate(resolve));
  b.pokerVoice = 2; // moved to another table while the SFU answered
  c.voice.pub = "pub-c2"; // published again
  answer({ tracks: [{ sessionId: "pub-a", mid: "a" }, { sessionId: "pub-b", mid: "b" }, { sessionId: "pub-c", mid: "c" }], sessionDescription: { type: "answer", sdp: "x" }, requiresImmediateRenegotiation: true });
  const response = await request, body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.tracks.map(t => [t.id, t.mid]), [[1, "a"]]);
  assert.equal(body.requiresImmediateRenegotiation, true);
  assert.deepEqual({ ...listener.voice.mids }, { a: 1 }, "only kept tracks occupy the receiver's slots");
  await Promise.all(pending);
  assert.deepEqual(closed, [["receive", ["b", "c"]]]);
  assert.equal(room.cleanupJobs.length, 0);
  // A receiver replaced mid-flight gets the whole request refused and every allocated track closed.
  room.sfu.newTracks = () => new Promise(resolve => { answer = resolve; });
  const replaced = call(listener, "pull", { ids: [1] });
  await new Promise(resolve => setImmediate(resolve));
  listener.voice.sub = "another"; listener.voice.version = (listener.voice.version || 0) + 1;
  answer({ tracks: [{ sessionId: "pub-a", mid: "z" }] });
  assert.equal((await replaced).status, 409);
  assert.deepEqual(closed.at(-1), ["receive", ["z"]]);
});

test("a Studio pull drops a microphone the host stopped permitting mid-flight", async () => {
  const { room, add, call } = studioRoom(), host = add(1), speaker = add(3, { studioSeat: 0 }), listener = add(2, { body: null });
  room.studio.hostId = 1; room.studio.mode = "discussion";
  host.voice = { ...host.voice, pub: "pub-host", track: "mic", gen: 1 };
  speaker.voice = { ...speaker.voice, pub: "pub-seat", track: "mic", gen: 1 };
  listener.voice = { ...listener.voice, sub: "receive" };
  let answer; room.sfu.newTracks = () => new Promise(resolve => { answer = resolve; });
  const closed = []; room.sfu.closeTracks = async (session, mids) => { closed.push([session, [...mids]]); return { tracks: mids.map(mid => ({ mid })) }; };
  const request = call(listener, "pull", { ids: [1, 3] });
  await new Promise(resolve => setImmediate(resolve));
  room.studioCommand(host, { action: "mode", mode: "presentation" });
  answer({ tracks: [{ sessionId: "pub-host", mid: "h" }, { sessionId: "pub-seat", mid: "s" }] });
  const body = await (await request).json();
  assert.deepEqual(body.tracks.map(t => t.id), [1]);
  assert.deepEqual({ ...listener.voice.mids }, { h: 1 });
  assert.ok(closed.some(([session, mids]) => session === "receive" && mids.includes("s")));
});

test("the alarm wakes at the earliest of sweep, door expiry and cleanup retry, and retries cleanup on every wake", async () => {
  const { room, add } = studioRoom(); add(1);
  const now = Date.now(), alarms = [];
  room.ctx.storage.setAlarm = async at => alarms.push(at);
  room.ctx.getWebSocketAutoResponseTimestamp = () => null;
  room.sweepAt = now + 60000;
  assert.equal(room.nextAlarm(now), now + 60000);
  room.doorPasses.set("cycle", { cycle: "cycle", door: "sphere-1", exp: now + 30000, id: 1 });
  assert.equal(room.nextAlarm(now), now + 30000);
  room.cleanupJobs = [{ session: "s", revision: 0, mids: ["0"], midVersions: { 0: 0 }, inspect: false, inspectUntil: 0 }];
  room.cleanupAt = now + 5000;
  assert.equal(room.nextAlarm(now), now + 5000);
  // Cleanup that outlives every player still schedules its retry.
  const players = room.players; room.players = new Map();
  assert.equal(room.nextAlarm(now), now + 5000);
  room.cleanupJobs = []; assert.equal(room.nextAlarm(now), null);
  room.players = players;
  // An early wake (sweep not due) still retries cleanup, and failures keep a retry scheduled.
  let attempts = 0; room.sfu.closeTracks = async () => { attempts++; throw new Error("upstream"); };
  room.cleanupJobs = [{ session: "s", revision: 0, mids: ["0"], midVersions: { 0: 0 }, inspect: false, inspectUntil: 0 }];
  room.cleanupAt = 0;
  await room.alarm();
  assert.equal(attempts, 1);
  assert.equal(room.sweepAt, now + 60000, "an early wake does not run the account sweep");
  assert.equal(room.cleanupJobs.length, 1);
  assert.ok(alarms.at(-1) <= room.cleanupAt && alarms.at(-1) <= now + 30000);
  room.doorPasses.clear(); room.sfu.closeTracks = async (_s, mids) => ({ tracks: mids.map(mid => ({ mid })) });
  await room.alarm();
  assert.equal(attempts, 1); assert.equal(room.cleanupJobs.length, 0); assert.equal(room.cleanupAt, 0);
  assert.equal(alarms.at(-1), room.sweepAt);
});

test("a new cleanup repairs an overdue registered alarm without postponing a healthy earlier wake", async () => {
  const { room } = studioRoom(), writes = [];
  const now = Date.now();
  let registered = now - protocol.SWEEP_MS - 1;
  room.ctx.storage.getAlarm = async () => registered;
  room.ctx.storage.setAlarm = async at => { registered = at; writes.push(at); };
  room.sfu.getSession = async () => { throw new Error("upstream unavailable"); };
  await room.queueClose("uncertain", [], true);
  assert.ok(writes[0] >= now, "a stale platform deadline is explicitly rearmed");
  assert.equal(room.cleanupJobs.length, 1, "repairing the alarm never discards unresolved resources");
  registered = Date.now() + 1000;
  room.cleanupAt = Date.now() + protocol.SWEEP_MS;
  writes.length = 0;
  await room.scheduleAlarm();
  assert.equal(writes.length, 0, "an earlier pending wake is preserved");
});

test("a slow cleanup pass advances the sweep from completion instead of scheduling another overdue alarm", async t => {
  const { room, add } = studioRoom();
  let now = Date.now(), registered;
  t.mock.method(Date, "now", () => now);
  add(1, { login: "YellowBrokeIt", body: "YellowBrokeIt" });
  room.ctx.getWebSocketAutoResponseTimestamp = () => null;
  room.ctx.storage.setAlarm = async at => { registered = at; };
  room.sweepAt = now;
  room.cleanupJobs = [{ session: "slow", at: now, mids: ["0"], revision: 0, midVersions: { 0: 0 } }];
  room.sfu.closeTracks = async (_session, mids, background) => {
    assert.equal(background, true, "the alarm's cleanup uses the longer background deadline");
    now += protocol.SWEEP_MS + 1000;
    return { tracks: mids.map(mid => ({ mid })) };
  };
  await room.alarm();
  assert.equal(room.cleanupJobs.length, 0);
  assert.equal(room.sweepAt, now + protocol.SWEEP_MS);
  assert.equal(registered, room.sweepAt, "the next alarm is in the future after a long pass");
});

// Regression (#193 review): stored cleanup made SFU calls inside the constructor's blockConcurrencyWhile, where two
// stuck 10 s jobs pass the 30 s limit and reset the island's only room. The block loads the jobs; an alarm due now retries.
test("a woken room defers stored cleanup outside its constructor's block, and without an SFU sets no alarm for it", async () => {
  let inBlock = false, callsInBlock = 0, closed = 0, configured = false;
  const sfu = {
    getSession: async () => { if (inBlock) callsInBlock++; return { tracks: [] }; },
    closeTracks: async (_session, mids) => { if (inBlock) callsInBlock++; closed++; return { tracks: mids.map(mid => ({ mid })) }; },
  };
  const Room = roomClass({ sfuClient: () => configured ? sfu : null });
  const saved = new Map([["voiceCleanup", [{ session: "stored", revision: 0, mids: ["0"], midVersions: { 0: 0 }, inspect: true, inspectUntil: 0 }]]]);
  const alarms = []; let block = null;
  const ctx = {
    setWebSocketAutoResponse() {}, getWebSockets: () => [], getWebSocketAutoResponseTimestamp: () => null, waitUntil() {},
    blockConcurrencyWhile: fn => { inBlock = true; block = fn().finally(() => { inBlock = false; }); return block; },
    storage: { get: async key => Array.isArray(key) ? new Map(key.filter(k => saved.has(k)).map(k => [k, structuredClone(saved.get(k))])) : structuredClone(saved.get(key)), put: async (k, v) => saved.set(k, structuredClone(v)), getAlarm: async () => alarms.at(-1) ?? null, setAlarm: async at => alarms.push(at) },
  };
  const disabled = new Room(ctx, {});
  await block;
  assert.equal(disabled.cleanupJobs.length, 1, "the stored job is loaded without an SFU");
  assert.equal(disabled.cleanupAt, 0, "missing SFU configuration leaves no immediate cleanup deadline");
  assert.equal(alarms.length, 0, "missing SFU configuration sets no immediate wake alarm");
  const now = Date.now();
  assert.equal(disabled.nextAlarm(now), null, "an empty room without an SFU has nothing to wake for");
  for (let i = 0; i < 2; i++) {
    await disabled.alarm();
    assert.equal(alarms.length, 0, "a wake sets no alarm for cleanup it cannot run, so it never spins");
    assert.equal(disabled.cleanupJobs.length, 1, "cleanup ownership is retained without an SFU");
    assert.deepEqual(disabled.cleanupJobs, saved.get("voiceCleanup"));
  }
  assert.equal(closed, 0);
  configured = true; alarms.length = 0;
  const before = Date.now(), room = new Room(ctx, {});
  await block;
  assert.equal(callsInBlock, 0, "no SFU call inside the block");
  assert.equal(room.cleanupJobs.length, 1, "the stored job is loaded");
  assert.ok(alarms.length && alarms.at(-1) <= Date.now() && alarms.at(-1) >= before, "an alarm is set for now");
  await room.alarm();
  assert.equal(closed, 1); assert.equal(room.cleanupJobs.length, 0); assert.deepEqual(saved.get("voiceCleanup"), []);
});

// Regression (#193 review): a job the SFU kept refusing was retried for good, waking a room nobody was in every minute.
test("cleanup the SFU keeps refusing is given up after CLEANUP_MS, and an empty room stops waking for it", async () => {
  const { room } = studioRoom(), alarms = [];
  room.ctx.storage.setAlarm = async at => alarms.push(at);
  room.ctx.getWebSocketAutoResponseTimestamp = () => null;
  let attempts = 0; room.sfu.closeTracks = async () => { attempts++; throw new Error("upstream"); };
  room.cleanupJobs = [{ session: "s", at: Date.now(), revision: 0, mids: ["0"], midVersions: { 0: 0 }, inspect: false, inspectUntil: 0 }];
  await room.alarm();
  assert.equal(attempts, 1); assert.equal(room.cleanupJobs.length, 1, "a refused job is kept for its retry");
  assert.notEqual(room.nextAlarm(), null, "an empty room still wakes to retry it");
  room.cleanupJobs[0].at = Date.now() - protocol.CLEANUP_MS - 1;
  await room.alarm();
  assert.equal(attempts, 1, "a job past CLEANUP_MS is dropped without another SFU call");
  assert.equal(room.cleanupJobs.length, 0); assert.equal(room.nextAlarm(), null, "nothing is left to wake an empty room for");
});

// Regression (#193 review): command ids restart at studio-1 with each DSB visit's controller, and the room replayed the
// last visit's results for them, so a seat came back "ok" with nobody seated. Nothing resends a command; none is replayed.
test("a command id seen on an earlier visit is a new command: it acts, and nothing about it rides the attachment", () => {
  const { room, add } = studioRoom(), attendee = add(2);
  room.studioCommand(attendee, { action: "seat", seat: 0, commandId: "studio-1" }); assert.equal(attendee.studioSeat, 0);
  room.studioCommand(attendee, { action: "stand", commandId: "studio-2" }); assert.equal(attendee.studioSeat, undefined);
  room.studioCommand(attendee, { action: "seat", seat: 0, commandId: "studio-1" });
  assert.equal(attendee.studioSeat, 0, "the second visit's first command is not answered with the first visit's");
  const results = attendee.ws.sent.filter(m => m.t === "studio-result");
  assert.deepEqual(results.map(r => r.commandId), ["studio-1", "studio-2", "studio-1"], "each result still names its command");
  assert.equal("studioResults" in room.attachment(attendee), false);
});

// Regression (#193 review): every command carried the room-wide revision, which seats, stands and hands bump, so a host's
// pause failed whenever someone sat down, and two attendees sitting at once got one refusal. Only transport checks a view.
test("seat and hand changes never refuse host transport or another seat; a stale playback view is refused", () => {
  const { room, add } = studioRoom(), host = add(1), a = add(2), b = add(4);
  room.studioCommand(host, { action: "claim" });
  const view = { revision: room.studio.revision, playback: room.studio.playbackRevision };
  room.studioCommand(a, { action: "seat", seat: 0, ...view }); room.studioCommand(b, { action: "seat", seat: 1, ...view });
  assert.equal(a.studioSeat, 0); assert.equal(b.studioSeat, 1, "two attendees sitting from one view both sit");
  room.studioCommand(host, { action: "play", ...view }); assert.equal(room.studio.playing, true, "a seat change does not refuse play");
  room.studioCommand(host, { action: "pause", ...view });
  assert.equal(room.studio.playing, true, "a view from before the play is stale for transport");
  assert.equal(host.ws.sent.filter(m => m.t === "studio-result").at(-1).ok, false);
  room.studioCommand(host, { action: "pause", revision: room.studio.revision, playback: room.studio.playbackRevision }); assert.equal(room.studio.playing, false);
});

// Regression (#193 review): every Studio change sent studio-state to every player on the island.
test("Studio state goes to players in the Studio only; entering sends it", () => {
  const { room, add } = studioRoom(), host = add(1), outside = add(5, { zone: "dsb-outside" });
  room.studioCommand(host, { action: "claim" });
  room.studioCommand(host, { action: "mode", mode: "presentation" });
  assert.equal(outside.ws.sent.filter(m => m.t === "studio-state").length, 0);
  assert.ok(host.ws.sent.some(m => m.t === "studio-state"));
});

// Regression (#193 review): every Studio message read D1 before its rate limit, so a flood cost a D1 read a message.
test("a Studio command past the rate limit is refused before its account read", async () => {
  const { room, add, pending } = studioRoom(), attendee = add(2);
  let reads = 0;
  room.env.DB = { prepare: () => { reads++; return { bind: () => ({ first: async () => ({ id: 2, banned_at: null }) }) }; } };
  attendee.ws.deserializeAttachment = () => ({ id: 2 });
  for (let i = 0; i < 9; i++) room.webSocketMessage(attendee.ws, JSON.stringify({ t: "studio", action: "stand", commandId: `burst-${i}` }));
  await Promise.all(pending);
  assert.equal(reads, 8, "only commands within the limit read the account");
  const results = attendee.ws.sent.filter(m => m.t === "studio-result");
  assert.equal(results.length, 9, "every command still gets its result");
  assert.deepEqual(results.filter(r => !r.ok).map(r => r.commandId), ["burst-8"]);
});

// An old, unrelated SFU connection must not put every player's signalling behind its cleanup.
test("slow retired-session cleanup does not block leave, rejoin or active subscription closure", { timeout: 2000 }, async () => {
  const { room, add, call, pending, storage } = studioRoom(), player = add(1, { zone: "outside" });
  player.voice = { pub: "old-pub", sub: "old-sub", pubMid: "0", mids: { "1": 2 }, track: "mic", gen: 1 };
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  const closed = [];
  room.sfu.closeTracks = async (session, mids) => { closed.push(session); if (session === "unrelated") await blocked; return { tracks: mids.map(mid => ({ mid })) }; };
  room.sfu.newSession = async () => ({ sessionId: "replacement" });
  const cleaning = room.queueClose("unrelated", ["3"]);
  try {
    assert.equal((await call(player, "leave", {})).status, 200);
    assert.equal(player.voice.track, null);
    assert.ok(player.ws.sent.some(m => m.t === "voice" && m.peers.length === 0));
    assert.equal((await call(player, "session", { kind: "sub" })).status, 200);
    player.voice.mids = { "4": 2 };
    assert.equal((await call(player, "close", { mids: ["4"] })).status, 200);
    assert.ok(closed.includes("replacement"));
    assert.ok(storage.get("voiceCleanup").some(job => job.session === "unrelated"), "the delayed cleanup remains durably owned");
  } finally { release(); await cleaning; await Promise.all(pending); }
});

test("leave persists cleanup and notifies peers before its own SFU close completes", { timeout: 2000 }, async () => {
  const { room, add, call, pending, storage } = studioRoom(), player = add(1, { zone: "outside" }), listener = add(2, { zone: "outside" });
  player.voice = { pub: "leaving", pubMid: "0", track: "mic", gen: 1 };
  listener.voice = { sub: "listener", mids: {} };
  room.updateVoice();
  let release; const blocked = new Promise(resolve => { release = resolve; });
  room.sfu.closeTracks = async (_session, mids, background) => {
    assert.equal(background, true, "deferred departure cleanup uses the longer background deadline");
    await blocked; return { tracks: mids.map(mid => ({ mid })) };
  };
  try {
    assert.equal((await call(player, "leave", {})).status, 200);
    assert.equal(listener.ws.sent.filter(m => m.t === "voice").at(-1).peers.length, 0);
    assert.ok(storage.get("voiceCleanup").some(job => job.session === "leaving"));
  } finally { release(); await Promise.all(pending); }
});

test("concurrent cleanup of one session closes newly queued MIDs before acknowledging them", { timeout: 2000 }, async () => {
  const { room } = studioRoom();
  let release, started; const firstStarted = new Promise(resolve => { started = resolve; });
  const blocked = new Promise(resolve => { release = resolve; });
  const closed = []; let active = 0, maximum = 0;
  room.sfu.closeTracks = async (_session, mids) => {
    active++; maximum = Math.max(maximum, active); closed.push([...mids]);
    if (closed.length === 1) { started(); await blocked; }
    active--; return { tracks: mids.map(mid => ({ mid })) };
  };
  const first = room.queueClose("same-session", ["0"]); await firstStarted;
  const second = room.queueClose("same-session", ["1"]);
  release(); await Promise.all([first, second]);
  assert.equal(maximum, 1, "SFU mutations for one receiver remain serialized");
  assert.deepEqual(closed, [["0"], ["1"]]);
  assert.equal(room.cleanupJobs.length, 0);
});

test("a close queued while another is on its way never sweeps a session a listener still holds", async () => {
  const { room, add } = studioRoom();
  const listener = add(2, { zone: "outside" });
  listener.voice = { ...listener.voice, sub: "receive", mids: { 2: 4, 3: 5 } };
  const closed = []; let release;
  room.sfu.getSession = async () => ({ tracks: [{ mid: "2", status: "active" }, { mid: "3", status: "active" }] });
  room.sfu.closeTracks = async (_session, mids) => { closed.push([...mids]); if (closed.length === 1) await new Promise(resolve => { release = resolve; }); return { tracks: mids.map(mid => ({ mid })) }; };
  const first = room.queueClose("receive", ["0"]);
  await new Promise(resolve => setImmediate(resolve));
  const second = room.queueClose("receive", ["1"]);
  await new Promise(resolve => setImmediate(resolve));
  release();
  await Promise.all([first, second]);
  assert.deepEqual(closed, [["0"], ["1"]], "the voices the listener still hears are left alone");
  // A session nobody holds any more is still swept for whatever is left on it.
  const swept = []; room.sfu.closeTracks = async (_session, mids) => { swept.push([...mids]); return { tracks: mids.map(mid => ({ mid })) }; };
  room.sfu.getSession = async () => ({ tracks: [{ mid: "7", status: "active" }] });
  await room.queueClose("retired", [], true);
  assert.deepEqual(swept, [["7"]]);
});

test("a speaker the room closed on a listener reads as new when it comes back, so the page pulls it again", () => {
  const { room, add } = studioRoom();
  const listener = add(2, { zone: "outside" }), speaker = add(4, { zone: "outside" });
  room.sfu.closeTracks = async (_session, mids) => ({ tracks: mids.map(mid => ({ mid })) });
  listener.voice = { ...listener.voice, sub: "receive", mids: { a: 4 } };
  speaker.voice = { ...speaker.voice, pub: "pub", track: "mic", gen: 1 };
  room.updateVoice();
  const gens = () => listener.ws.sent.filter(m => m.t === "voice").at(-1).gens;
  assert.deepEqual(gens(), [1]);
  speaker.zone = "arcade.hall";
  room.enforceStudio();
  assert.deepEqual({ ...listener.voice.mids }, {}, "the room closed it");
  speaker.zone = "outside";
  room.updateVoice();
  assert.deepEqual(gens(), [2], "the same publication, but no longer the track this page holds");
});

test("a poker table hears a spectator on the floor: the player is told which voice is the rail's, and the spectator, hearing nobody, that someone hears them", () => {
  const { room, add } = studioRoom(), voice = id => ({ pub: `pub-${id}`, sub: `sub-${id}`, track: "mic", gen: 1, mids: {}, pubMid: "0" });
  const seated = add(1, { zone: "emberden", pokerVoice: 2 }), floor = add(2, { zone: "emberden", pokerVoice: null });
  seated.voice = voice(1); floor.voice = voice(2);
  room.updateVoice();
  const heard = p => p.ws.sent.filter(m => m.t === "voice").at(-1);
  assert.deepEqual([heard(seated).peers, heard(seated).rail, heard(seated).ears], [[2], [2], undefined]);
  assert.deepEqual([heard(floor).peers, heard(floor).rail, heard(floor).ears], [[], undefined, 1]);
  // Beside the table, the spectator hears the player, and the player still hears them as the rail's.
  floor.pokerNear = 2; room.updateVoice();
  assert.deepEqual([heard(seated).rail, heard(floor).peers, heard(floor).rail, heard(floor).ears], [[2], [1], undefined, undefined]);
  assert.deepEqual([heard(seated).near, heard(floor).table, heard(floor).near], [1, [1], undefined], "the player is told how many hear them, the spectator whose voices are the table's");
  // Sitting down at the same table, the spectator is a tablemate like any other.
  floor.pokerVoice = 2; floor.sent = null;
  room.updateVoice();
  assert.deepEqual([heard(seated).peers, heard(seated).rail, heard(floor).peers, heard(floor).ears], [[2], undefined, [1], undefined]);
});

// Rule (#1025): in the Ember Den a listener gets near players every snapshot, far walkers every POSE_EVERY-th, players
// seated at other tables only when their chair changes; elsewhere every snapshot holds everyone, as before.
test("Ember Den snapshots go by distance and table, and stop once everyone stands still", async () => {
  const { POSE_EVERY } = await import("../src/protocol.js");
  // This harness hands the room every protocol export, so check the room imports the ones it reads.
  const imports = readFileSync(new URL("../src/room.js", import.meta.url), "utf8").match(/import\s*\{([\s\S]*?)\}\s*from\s*"\.\/protocol\.js"/)[1];
  for (const name of ["poseTier", "TIERED_GROUPS", "POSE_FULL", "POSE_REDUCED", "POSE_HELD", "POSE_EVERY"]) assert.match(imports, new RegExp(`\\b${name}\\b`), `room.js imports ${name}`);
  const { room, add } = studioRoom();
  room.inspect = { count() {}, peak() {}, tick() {} }; room.scheduleFlush = () => {};
  const me = add(1, { zone: "emberden", x: 0, y: 0, z: 0 });
  const near = add(2, { zone: "emberden", x: 5, y: 0, z: 0 });
  const far = add(3, { zone: "emberden", x: 30, y: 0, z: 0 });
  const seated = add(4, { zone: "emberden", x: 0, y: 0.1, z: 40, pokerVoice: 3 });
  const outside = add(5, { zone: "outside", x: 0, y: 0, z: 0 });
  const ids = p => { const m = p.ws.sent.filter(m => m.t === "state").at(-1); p.ws.sent.length = 0; if (!m) return []; const out = []; for (let i = 0; i < m.ps.length; i += 5) out.push(m.ps[i]); return out; };
  const tick = () => { room.dirty = true; room.snapshot(); };
  tick();
  assert.deepEqual(ids(me), [1, 2, 3, 4, 5], "the first snapshot holds everyone (another group's players as before)");
  assert.deepEqual(ids(outside), [1, 2, 3, 4, 5], "outside a tiered group, everyone every time");
  const step = () => { for (const p of [near, far, seated]) { p.x += 0.1; p.poseSeq = (p.poseSeq || 0) + 1; } };
  const got = [];
  for (let i = 0; i < POSE_EVERY * 2; i++) { step(); tick(); got.push(ids(me)); ids(outside); }
  assert.ok(got.every(g => g.includes(2)), "a near player every snapshot");
  assert.equal(got.filter(g => g.includes(3)).length, 2, "a far walker every POSE_EVERY-th");
  assert.ok(got.every(g => g.includes(4)), "a seated player whose spot moves is still sent");
  // Seated and still at another table: nothing more of them.
  for (const p of [near, far]) p.poseSeq++;
  tick(); assert.ok(!ids(me).includes(4));
  // Standing by that table, its players come back at full.
  me.pokerNear = [3, 5]; tick(); assert.ok(ids(me).includes(4));
  // Everyone still: the far walker's last step still arrives, then nothing keeps the snapshots coming.
  me.pokerNear = null;
  far.x += 1; far.poseSeq++;
  room.dirty = true;
  for (let i = 0; i <= POSE_EVERY && room.dirty; i++) room.snapshot();
  assert.equal(room.players.get(1).seen.get(3).x, far.x, "the far walker's last spot was sent");
  room.snapshot();
  assert.equal(room.dirty, false, "nothing owed once everyone was sent where they stand");
  // A seated player reconnecting to the same chair (a new record) is sent again, though the chair matches what was sent.
  tick(); ids(me);
  const back = add(4, { zone: "emberden", x: seated.x, y: seated.y, z: seated.z, pokerVoice: 3 });
  assert.notEqual(back, seated);
  tick(); assert.ok(ids(me).includes(4), "a new record is sent fresh");
  assert.ok(![...room.players.get(1).seen.values()].some(v => typeof v.key !== "number"), "an entry keeps a key, never a record");
});
