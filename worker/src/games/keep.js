// The Byzantine Keep as the server holds it, hosted by game-host.js as kind "keep" at the venue "keep": one Durable
// Object of its own (`keep:keep:v1`), apart from the island's room, which nothing reaches until a page walks through
// the land's ₿IFRÖST window. It runs the page's own quest rules (src/js/keep-rules.js, imported unchanged), so every
// puzzle is checked here and a passage opens for everyone in the land at once.
//
// A page sends `act` (a puzzle's id and which of its parts it worked) and, once a minute while it stands in the land,
// `here`. Nothing here runs on a timer: the object wakes for a message and sleeps again. The rules' state is saved
// with each change and each `here` while anything has been touched, so the land keeps its open passages while anyone
// is in it and for game-host.js's `RESUME_MS` after the last has gone; then it is as it was first found. `here` also
// sends the state round again, which puts a page right after the object was restarted under it. The record names no
// account.
//
// It also tells the land each player's level (src/js/keep-progress.js, 1 to its `CAP`): a page sends `lv` as it
// joins and when it levels up, and the state carries `lv`, a row `[id, level, ups]` for each player here, `ups`
// counting the level-ups seen since they came, so the other pages play the beams under them. Kept only while they are
// here and never saved.
//
// And it hands on what each player does that the others must see (game-host.js's relay, `{ t: "r", id, m }`, to every
// other page): `ship`, the player's own ship or rowboat (`k` its kind: `small`, `large`, `galleon` or `row`) and where
// she is, `helm` while they steer or row her, `use` while they stand aboard her, `{ k, off: 1 }` once she is gone (sunk, put away at her stand, or
// replaced by another taken from a stand); `gun`, the gun of someone's ship they man (`o` her owner, `k` her kind, `g`
// the gun, `{ off: 1 }` as they let go, one player a gun, the first to claim it keeping it); `mend`, a point of
// someone's ship's hull a crewmate mended (`o`, `k`, `n`), taken on her row here and by her owner's page; `shot`, a cannon ball fired
// from a ship, for the others to fly; `arm`, the weapon in their hand and its level; `atk`, an attack they made, for
// the others to play its effects. The latest `arm` of each player here is kept (never saved) and goes in the state.
//
// The ships are instances (docs: AGENTS.md, Valhodl): one ship and one rowboat a player at most, taken from a stand
// that stays where it is. They outlast their owner's page: kept while they are used, and for `TTL` after their owner
// last steered, rowed or stood aboard, and saved with the record so a restart keeps them (the kind's `keepMs`); one
// older than that goes, checked as the land ticks and as someone joins, never on a timer. Each row names its owner's
// account and display name, as the island's presence does.
//
// And it runs the land's enemy ships (src/js/keep-sea-sim.js, imported unchanged: the raiders of no quest), so every
// player sees the same: while anyone is in the land it ticks (`tickMs`) and sends the state, the raiders' rows and
// their latest events among it (`sea`: `rows`, `ev`), `stateEvery` ticks. Their marks are the ships and rowboats
// somebody steers or rows (`helm`). A page's hit on a raider comes as `hit { r, n, mine }` (`mine`: their own gun's),
// and a raider sunk names whose it was.
//
// And the land's enemies on Cold Storj, Shards and in the arena (src/js/keep-foes-sim.js, imported unchanged), their
// rows and latest events in the state as `land`. Their marks are the players on foot in the yard, each one's page
// saying where it stands (`pos { x, y, z }`, a few times a second, `{ off: 1 }` once it is no longer there); a page's
// blow on one comes as `fhit { f, n, push, dx, dz, hold, ash, mine }`, and the one that brings it down names whose it
// was.
//
// And ShipWars (src/js/keep-shipwars.js, imported unchanged): the faction sea battle run from the ShipWars dock. Its
// lobby is whoever's page says it stands in a zone there (`pos`); a page sends `swready { on }`, and in a match
// `swship { s, x, z, yaw, v }` (a captain's ship), `swhit { s, n, f }` (a ball of theirs that met an enemy ship, `f` the ship it left from, checked
// and taken off her hull here), `swmend { s, n }` and `swgun { s, g }` / `{ off }`. The state carries the match as
// `sw` and the leaderboard as `swb` (worker/src/shipwars.js: each faction's wins and losses and its top captains),
// read from D1 as the object starts and after each match, whose result is recorded there once. While a match runs
// the raiders keep out of its arena.
import "../../../src/js/keep-rules.js";

import "../../../src/js/keep-progress.js";

import "../../../src/js/keep-layout.js";

import "../../../src/js/keep-sea-sim.js";

import "../../../src/js/keep-foes-sim.js";

import "../../../src/js/keep-shipwars.js";
import { record as recordMatch, board as readBoard } from "../shipwars.js";

const RULES = globalThis.BL.keepRules, CAP = globalThis.BL.keepProgress.CAP, SEA = globalThis.BL.keepSeaSim, SEA_LEVEL = globalThis.BL.keepLayout.SEA, LAND = globalThis.BL.keepFoesSim, SW = globalThis.BL.keepShipWars, ARENA = globalThis.BL.keepLayout.SHIPWARS.arena;
// The raiders keep this far outside ShipWars' arena while a match runs.
const ARENA_CLEAR = 40;
const RAIDERS = SEA.SHARED().length, FOES = LAND.posts().length;
// A stand's word lasts this long without another (a page gone quiet is no mark).
const STAND_MS = 3000;
// The quest's open passages last this long after the land's last save, as game-host.js keeps every other game's record.
const RULES_MS = 10 * 60000;
// What a relayed message may carry: the land's bounds (with room to spare), the kinds of ship, the most guns one
// carries, the weapons and their levels, and the moves an attack is.
const SPAN = 2000, KINDS = ["small", "large", "galleon", "row"], GUNS = 32, WEAPONS = ["sword", "axe", "wand", "staff"], LEVEL_MAX = 3;
const MOVES = ["cut", "release", "cast", "charge", "blast", "cancel", "hold", "unhold"];
// A ship unused this long goes; at most this many in the land at once (one ship and one rowboat a player).
const TTL = 60 * 60000, SHIPS_MAX = 80;
const num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 100) / 100)) : null;
const shipOf = (m) => {
  if (!KINDS.includes(m.k)) return null;
  if (m.off) return { t: "ship", k: m.k, off: true };
  const x = num(m.x, -SPAN, SPAN), z = num(m.z, -SPAN, SPAN), yaw = num(m.yaw, -10, 10), v = num(m.v, -40, 40), hp = Number.isInteger(m.hp) && m.hp >= 0 && m.hp <= 30 ? m.hp : null, sink = num(m.sink, -1, 30);
  return x === null || z === null || yaw === null || v === null || hp === null || sink === null ? null : { t: "ship", k: m.k, x, z, yaw, v, hp, sink, helm: m.helm === true || m.helm === 1, use: m.use === true || m.use === 1, ...((num(m.sm ?? 0, 0, 30) ?? 0) > 0 ? { sm: num(m.sm, 0, 30) } : {}), max: Number.isInteger(m.max) && m.max >= 1 && m.max <= 30 ? m.max : 30 };
};
const mendOf = (m) => Number.isSafeInteger(m.o) && m.o > 0 && KINDS.includes(m.k) && m.k !== "row" && Number.isInteger(m.n) && m.n >= 1 && m.n <= 3 ? { t: "mend", o: m.o, k: m.k, n: m.n } : null;
const gunOf = (m) => {
  if (m.off) return { t: "gun", off: true };
  return Number.isSafeInteger(m.o) && m.o > 0 && KINDS.includes(m.k) && m.k !== "row" && Number.isInteger(m.g) && m.g >= 0 && m.g < GUNS ? { t: "gun", o: m.o, k: m.k, g: m.g } : null;
};
const shotOf = (m) => {
  const x = num(m.x, -SPAN, SPAN), y = num(m.y, -200, 400), z = num(m.z, -SPAN, SPAN), vx = num(m.vx, -200, 200), vy = num(m.vy, -200, 200), vz = num(m.vz, -200, 200);
  return x === null || y === null || z === null || vx === null || vy === null || vz === null ? null : { t: "shot", x, y, z, vx, vy, vz, f: m.f === true || m.f === 1, g: num(m.g ?? 20, 1, 40) };
};
const armOf = (m) => WEAPONS.includes(m.id) && Number.isInteger(m.level) && m.level >= 1 && m.level <= LEVEL_MAX ? { t: "arm", id: m.id, level: m.level } : m.id === null ? { t: "arm", id: null, level: 1 } : null;
const atkOf = (m) => {
  if (!MOVES.includes(m.k)) return null;
  const x = num(m.x, -SPAN, SPAN), y = num(m.y, -200, 400), z = num(m.z, -SPAN, SPAN), yaw = num(m.yaw, -10, 10);
  if (x === null || y === null || z === null || yaw === null) return null;
  const out = { t: "atk", k: m.k, x, y, z, yaw, step: Number.isInteger(m.step) && m.step >= -1 && m.step <= 7 ? m.step : 0, charge: num(m.charge, 0, 1) ?? 0, held: num(m.held, 0, 30) ?? 0 };
  if (m.dx !== undefined) { const dx = num(m.dx, -1, 1), dy = num(m.dy, -1, 1), dz = num(m.dz, -1, 1); if (dx === null || dy === null || dz === null) return null; out.dx = dx; out.dy = dy; out.dz = dz; }
  if (WEAPONS.includes(m.w)) out.w = m.w;
  if (Number.isInteger(m.lv) && m.lv >= 1 && m.lv <= LEVEL_MAX) out.lv = m.lv;
  return out;
};

// A ShipWars match ship's index: at most a ship for every player a side.
const swShip = (s) => Number.isInteger(s) && s >= 0 && s < SW.MAX_SIDE * 2;
/** A page's message as the land reads it: false for one that is not a message at all, null for one to ignore. */
const parse = (m) => {
  if (!m || typeof m !== "object" || Array.isArray(m) || typeof m.t !== "string") return false;
  if (m.t === "here") return { t: "here" };
  if (m.t === "lv") return Number.isInteger(m.lv) && m.lv >= 1 && m.lv <= CAP ? { t: "lv", lv: m.lv } : null;
  if (m.t === "act") return typeof m.id === "string" && RULES.has(m.id) && Number.isInteger(m.part) && m.part >= 0 && m.part < RULES.MAX_PARTS ? { t: "act", id: m.id, part: m.part } : null;
  if (m.t === "ship") return shipOf(m);
  if (m.t === "gun") return gunOf(m);
  if (m.t === "mend") return mendOf(m);
  if (m.t === "shot") return shotOf(m);
  if (m.t === "arm") return armOf(m);
  if (m.t === "atk") return atkOf(m);
  if (m.t === "pos") {
    if (m.off) return { t: "pos", off: true };
    const x = num(m.x, -SPAN, SPAN), y = num(m.y, -200, 400), z = num(m.z, -SPAN, SPAN);
    return x === null || y === null || z === null ? null : { t: "pos", x, y, z };
  }
  if (m.t === "fhit") {
    if (!Number.isInteger(m.f) || m.f < 0 || m.f >= FOES) return null;
    const n = num(m.n ?? 0, 0, 64), push = num(m.push ?? 0, 0, 8), dx = num(m.dx ?? 0, -1, 1), dz = num(m.dz ?? 0, -1, 1), hold = num(m.hold ?? 0, 0, 2);
    return n === null || push === null || dx === null || dz === null || hold === null ? null : { t: "fhit", f: m.f, n, push, dx, dz, hold, ash: m.ash === true, mine: m.mine === true };
  }
  if (m.t === "swready") return { t: "swready", on: m.on === true || m.on === 1 };
  if (m.t === "swship") {
    const x = num(m.x, -SPAN, SPAN), z = num(m.z, -SPAN, SPAN), yaw = num(m.yaw, -10, 10), v = num(m.v, -40, 40);
    return !swShip(m.s) || x === null || z === null || yaw === null || v === null ? null : { t: "swship", s: m.s, x, z, yaw, v };
  }
  if (m.t === "swhit") return swShip(m.s) && typeof m.n === "number" && m.n > 0 && m.n <= 2 && (m.f === undefined || swShip(m.f)) ? { t: "swhit", s: m.s, n: m.n, f: m.f } : null;
  if (m.t === "swmend") return swShip(m.s) && Number.isInteger(m.n) && m.n >= 1 && m.n <= 3 ? { t: "swmend", s: m.s, n: m.n } : null;
  if (m.t === "swgun") return m.off ? { t: "swgun", off: true } : swShip(m.s) && Number.isInteger(m.g) && m.g >= 0 && m.g < GUNS ? { t: "swgun", s: m.s, g: m.g } : null;
  if (m.t === "hit") return Number.isInteger(m.r) && m.r >= 0 && m.r < RAIDERS && typeof m.n === "number" && m.n > 0 && m.n <= 20 ? { t: "hit", r: m.r, n: m.n, mine: m.mine === true } : null;
  return null;
};

const create = (at, env) => {
  const rules = RULES.create(), levels = new Map(), arms = new Map(), here = new Set();
  // ShipWars (src/js/keep-shipwars.js): the match, each player's name for it, and the leaderboard as last read.
  const sw = SW.create({ seed: ((Date.now() * 13) & 0x7fffffff) || 1 }), names = new Map(), db = env && env.DB;
  let swBoard = null;
  const loadBoard = () => { if (db) readBoard(db).then((b) => { swBoard = b; }, () => {}); };
  loadBoard();
  // A match's result goes on the leaderboard once, and the board is read again.
  const settle = () => {
    const r = sw.takeResult();
    if (r && r.winner && db) recordMatch(db, r).then(loadBoard, () => {});
  };
  // `owner:kind` → { owner, name, k, x, z, yaw, v, hp, sink, helm, at }; `owner:kind:gun` → the account manning it.
  const ships = new Map(), guns = new Map();
  const sea = SEA.create({ seed: (Date.now() & 0x7fffffff) || 1 }), land = LAND.create({ seed: ((Date.now() * 7) & 0x7fffffff) || 1 }), stands = new Map();
  let last = 0;
  // Every ship and rowboat somebody steers or rows, as the raiders hunt them: a ship's helm a little over the water, a
  // rowboat's thwart lower.
  // One under a smoke screen its page laid (`sm` on its `ship`, seconds left) is hunted but not fired on.
  const targets = (now = Date.now()) => {
    const out = [];
    for (const s of ships.values()) if (s.helm && s.sink < 0) out.push({ id: s.owner, x: s.x, z: s.z, yaw: s.yaw, v: s.v, y: SEA_LEVEL + (s.k === "row" ? 0.4 : 1.2), r: s.k === "row" ? 2.5 : 4, smoke: (s.smoke || 0) > now });
    return out;
  };
  // Ships unused past their time go, and the guns of a ship gone are let go.
  const expire = (now) => {
    let gone = false;
    for (const [key, s] of ships) if (now - s.at >= TTL) { ships.delete(key); gone = true; }
    if (gone) for (const key of guns.keys()) if (!ships.has(key.slice(0, key.lastIndexOf(":")))) guns.delete(key);
    return gone;
  };
  const freeGuns = (id) => { for (const [key, by] of guns) if (by === id) guns.delete(key); };
  // What a relayed message hands on: itself less its type.
  const relay = (m) => { const { t, ...rest } = m; return { relay: { t, ...rest } }; };
  // A player's level as their page says: a rise counts as a level-up for the others' beams.
  const level = (p, lv) => {
    const was = levels.get(p.id);
    if (was && was.lv === lv) return false;
    levels.set(p.id, { lv, ups: was ? was.ups + (lv > was.lv ? 1 : 0) : 0 });
    return true;
  };
  const ship = (p, m, now) => {
    const key = p.id + ":" + m.k;
    if (m.off) {
      ships.delete(key);
      for (const g of guns.keys()) if (g.startsWith(key + ":")) guns.delete(g);
      return relay(m);
    }
    if (!ships.has(key) && ships.size >= SHIPS_MAX) return null;
    const was = ships.get(key);
    ships.set(key, { owner: p.id, name: p.display || p.login || "", k: m.k, x: m.x, z: m.z, yaw: m.yaw, v: m.v, hp: m.hp, max: m.max, sink: m.sink, helm: m.helm, smoke: m.sm > 0 ? now + m.sm * 1000 : 0, at: m.helm || m.use || !was ? now : was.at });
    return relay(m);
  };
  // A crewmate's mending of someone's ship: a point back on her hull here (her owner's page, if open, takes it too and
  // says her hull from then on), and handed on.
  const mend = (m) => {
    const s = ships.get(m.o + ":" + m.k);
    if (!s || s.sink >= 0) return null;
    s.hp = Math.min(s.max || 30, s.hp + m.n);
    return relay(m);
  };
  const gun = (p, m) => {
    freeGuns(p.id);
    if (m.off) return relay(m);
    const key = m.o + ":" + m.k + ":" + m.g;
    if (!ships.has(m.o + ":" + m.k) || guns.has(key)) return null;
    guns.set(key, p.id);
    return relay(m);
  };
  // A row each, in the state: `[owner, kind, x, z, yaw, v, hp, sink, helm, name, max]`.
  const shipRows = () => [...ships.values()].map((s) => [s.owner, s.k, s.x, s.z, s.yaw, s.v, s.hp, s.sink, s.helm ? 1 : 0, s.name, s.max]);
  return {
    join: (p, now = Date.now()) => { here.add(p.id); expire(now); },
    leave: (p) => {
      stands.delete(p.id); levels.delete(p.id); arms.delete(p.id); here.delete(p.id); freeGuns(p.id);
      sw.gone(p.id); sw.ungun(p.id);
      // Their ships stay where they lie for whoever comes back for them, steered by nobody.
      for (const s of ships.values()) if (s.owner === p.id) s.helm = false;
    },
    /** A page's message, read by `parse`: true when the state should go out and be saved now, `{ relay }` for one
     *  handed on to the other pages alone. */
    message: (p, m, now = Date.now()) => {
      // Anyone heard from is in the land: an object woken from sleep has its sockets back but no `join` for them.
      here.add(p.id);
      names.set(p.id, p.display || p.login || "");
      sw.back(p.id);
      if (m.t === "swready") { sw.ready(p.id, m.on); return false; }
      if (m.t === "swship") { sw.move(p.id, m.s, m.x, m.z, m.yaw, m.v, now / 1000); return false; }
      if (m.t === "swhit") { sw.hit(p.id, m.s, m.n, m.f); settle(); return false; }
      if (m.t === "swmend") { sw.mend(p.id, m.s, m.n); return false; }
      if (m.t === "swgun") { if (m.off) sw.ungun(p.id); else sw.gun(p.id, m.s, m.g); return false; }
      if (m.t === "ship") return ship(p, m, now);
      if (m.t === "gun") return gun(p, m);
      if (m.t === "mend") return mend(m);
      if (m.t === "shot") return relay(m);
      if (m.t === "arm") { arms.set(p.id, m); return relay(m); }
      if (m.t === "atk") return relay(m);
      if (m.t === "pos") { if (m.off) stands.delete(p.id); else stands.set(p.id, { id: p.id, x: m.x, y: m.y, z: m.z, at: Date.now() }); return false; }
      if (m.t === "fhit") { land.hurt(m.f, m.n, m.mine ? p.id : 0, m.push, m.dx, m.dz, m.hold, m.ash); return false; }
      if (m.t === "hit") { sea.hit(m.r, m.n, m.mine ? p.id : 0); return false; }
      return m.t === "act" ? rules.act(m.id, m.part) : m.t === "lv" ? level(p, m.lv) : !rules.pristine() || ships.size > 0;
    },
    /** The raiders run on to now; the state goes out `stateEvery` ticks. */
    step: (now) => {
      const dt = last ? Math.min(1, (now - last) / 1000) : 0; last = now;
      const gone = expire(now);
      sea.step(dt, targets(now), sw.active() ? { x: ARENA.x, z: ARENA.z, r: ARENA.r + ARENA_CLEAR } : null);
      const on = [];
      for (const [id, s] of stands) if (now - s.at > STAND_MS) stands.delete(id); else { s.name = names.get(id) || ""; on.push(s); }
      land.step(dt, on);
      sw.step(dt, on);
      settle();
      return gone;
    },
    running: () => here.size > 0,
    state: () => ({ ...rules.snapshot(), lv: [...levels].map(([id, l]) => [id, l.lv, l.ups]),
      ships: shipRows(), guns: [...guns].map(([key, by]) => { const [o, k, g] = key.split(":"); return [by, +o, k, +g]; }),
      arms: [...arms].map(([id, a]) => [id, a.id, a.level]),
      sea: { rows: sea.rows(), ev: sea.events.slice(-16) }, land: { rows: land.rows(), ev: land.events.slice(-24) },
      sw: sw.state(), swb: swBoard }),
    motion: () => false,
    /** What a restart picks up, or null while nothing has been touched and no ship lies anywhere. */
    save: () => rules.pristine() && !ships.size ? null : JSON.stringify({ rules: rules.pristine() ? null : rules.snapshot(), ships: [...ships.values()] }),
    /** A record saved at `at`: the quest's passages only within `RULES_MS` of it (as every other game's record), the
     *  ships for as long as their own time lasts. */
    restore: (data, now = Date.now(), at = now) => {
      let snap = null;
      try { snap = JSON.parse(data); } catch { return false; }
      if (!snap || typeof snap !== "object") return false;
      // A record saved before the ships were kept is the rules' snapshot alone.
      if (!("ships" in snap)) return now - at < RULES_MS ? rules.load(snap) : false;
      if (snap.rules && now - at < RULES_MS) rules.load(snap.rules);
      if (Array.isArray(snap.ships)) for (const s of snap.ships.slice(0, SHIPS_MAX)) {
        const m = s && typeof s === "object" && Number.isSafeInteger(s.owner) && s.owner > 0 && typeof s.at === "number" ? shipOf(s) : null;
        if (!m || m.off || now - s.at >= TTL) continue;
        ships.set(s.owner + ":" + m.k, { owner: s.owner, name: typeof s.name === "string" ? s.name.slice(0, 64) : "", k: m.k, x: m.x, z: m.z, yaw: m.yaw, v: 0, hp: m.hp, max: m.max, sink: m.sink, helm: false, at: s.at });
      }
      return true;
    },
    debug: { rules, sea, land, ships, guns, sw }
  };
};

export const keep = {
  id: "keep", code: 2, version: 1, venues: ["keep"], tickMs: 100, stateEvery: 2,
  // A record outlasts its players this long, for the ships left lying about (the quest's passages keep only RULES_MS).
  keepMs: TTL,
  limits: { sockets: 40, chars: 320 },
  buckets: { act: { rate: 4, burst: 8 }, here: { rate: 0.1, burst: 2 }, lv: { rate: 0.2, burst: 4 }, ship: { rate: 24, burst: 24 }, gun: { rate: 2, burst: 4 }, mend: { rate: 1, burst: 3 }, shot: { rate: 12, burst: 20 }, arm: { rate: 1, burst: 4 }, atk: { rate: 10, burst: 10 }, hit: { rate: 10, burst: 10 }, pos: { rate: 6, burst: 8 }, fhit: { rate: 20, burst: 30 } , swready: { rate: 2, burst: 6 }, swship: { rate: 24, burst: 24 }, swhit: { rate: 16, burst: 24 }, swmend: { rate: 1, burst: 3 }, swgun: { rate: 2, burst: 4 } },
  bucketOf: (t) => t === "here" || t === "lv" || t === "ship" || t === "gun" || t === "mend" || t === "shot" || t === "arm" || t === "atk" || t === "hit" || t === "pos" || t === "fhit" || t === "swready" || t === "swship" || t === "swhit" || t === "swmend" || t === "swgun" ? t : "act",
  parse, create
};
