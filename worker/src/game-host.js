// One instance of a game the Worker hosts (games.js): a Durable Object per kind and venue, named only by the Worker
// (index.js `handleGame`, which also decides who each player is), holding the sockets of the pages that follow it and
// running the kind's rules on the server's clock. Nothing here touches the island's room: a busy game slows no one
// else's presence, voice or chat, and each instance runs on its own.
//
// From the room's patterns (room.js): hibernatable sockets with attachments, one socket per account (a newer one kicks
// the older with `replaced`), a cap on sockets (`full`), per-socket token buckets (protocol.js `takeToken`), and the
// false/null convention for unreadable and unwanted messages. Pages send JSON text; nothing else is read.
//
// The tick: a setTimeout chain that runs only while the kind says it runs (`running`), each call a `step` the kind
// keeps to its own fixed steps, so an idle instance has no timer and can hibernate (billed only while awake). It comes
// every `tickMs`, unless the game asks for its next one itself (`nextTickIn(now)`, ms, at most two ticks away): the
// island's world does, so each frame goes out as its world finishes a step; the ghost hunt does not. Every tick
// it sends the kind's motion (game-wire.js bytes, when the kind writes one) to every socket; every `stateEvery` ticks,
// and at once whenever something changed, its state as JSON text (`{ t: "state", now, s }`), which a page joining gets
// at once too. While the game runs it saves the kind's record every `SAVE_MS` and on every change, so an instance
// started again (a deploy drops every socket and restarts every object) picks the game up where it stopped; a game that
// runs down deletes its own, and an alarm set with the first save deletes one left older than `RESUME_MS`, so no record
// (it names its players' accounts) outlives its game, even when nobody comes back to wake the object.
//
// Optional, per kind: `stateFor(p)` gives each page a state of its own (a poker table's hole cards go only to their
// owner), in place of one `state()` for everyone; `watchers` lets a page with no sign-in follow (the Worker vouches for
// nobody: it gets a negative id of its own, never an account's, and can only watch), at most `limits.watchers` of them,
// and a signed-in player arriving at a full instance takes the oldest watcher's place rather than being refused;
// `accounts` keeps a record per account apart from the game's record (`account:<id>`), read as a player joins
// (`join(p, now, kept)`), written as the game hands them over (`accountWrites()`), deleted with the account
// (`forgetAccount`, DELETE /api/me), and swept by the alarm `ACCOUNT_KEEP_MS` after it was last written or its
// account last joined, so none outlives its account for long even if the deletion never reached it; `summary(now)` is
// a short public read for the Worker (`summary`), which wakes the object but starts nothing; `durable` writes the game's
// record and the accounts' records in one put, confirmed (no `allowUnconfirmed`) before the state that follows goes out,
// so a page never hears of a change storage lost (a failed write resets the object to its last record); `wakeAt(now)`
// names a moment the game must reach with nobody connected (a poker hand a person is dealt into), and the alarm wakes
// the object then to `step` it, and again for the next, until nothing is due; `kept` names key prefixes for records the
// game keeps apart from its own (a poker table's hand records and misdeal log), each `{ prefix: ms }`: the game hands
// them over with `keptWrites()` (`[key, value or null]`, the key's moment right after its prefix, `stamp`), they go out
// with its record, the alarm deletes each `ms` after its moment, and the Worker reads them (`keptRead`, `keptRecent`).
// A record found too old to resume is handed to the game's `voided(data, now)` first, which may keep word of it.
import { DurableObject } from "cloudflare:workers";
import { CLOSE_KICK, CLOSE_PROTOCOL, inspectReporter, playerFromHeaders, takeToken } from "./protocol.js";
import { kindOf } from "./games.js";
import "../../src/js/game-wire.js";

const WIRE = globalThis.BL.gameWire;
const SAVE_MS = 5000, RESUME_MS = 10 * 60000, ACCOUNT = "account:", ACCOUNT_KEEP_MS = 30 * 86400000;
// A kept key's moment: the 15 digits after its prefix.
const keptAt = (key, prefix) => Number(key.slice(prefix.length, prefix.length + 15));
// Storage takes at most 128 keys in one delete.
const deleteAll = async (storage, keys) => { for (let i = 0; i < keys.length; i += 128) await storage.delete(keys.slice(i, i + 128)); };

export class GameHost extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // What the inspector hears (inspect-report.js): joins, drops and kicks, and the game's state riding its ticks.
    this.inspect = inspectReporter(ctx, env, "GameHost", () => this.name, () => this.inspectState());
    this.tickDue = 0;
    // Account id → { ws, id, login, display, debug, buckets }.
    this.sockets = new Map();
    this.kind = null;
    this.game = null;
    this.name = "";
    this.timer = 0;
    this.ticks = 0;
    this.savedAt = 0;
    this.stored = false;
    this.sweeping = false;
    this.alarmAt = 0;
    this.frame = WIRE.frame();
    this.bytes = new ArrayBuffer(WIRE.size(WIRE.MAX_ROWS, WIRE.MAX_CONFIRMS));
    const debug = String(env.GAME_DEBUG_IDS || "").split(",").map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
    this.debugIds = new Set(debug);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      for (const ws of ctx.getWebSockets()) {
        const a = ws.deserializeAttachment();
        if (!a || !Number.isSafeInteger(a.id) || !this.bind(a.name)) continue;
        this.sockets.set(a.id, this.record(ws, a));
      }
      const meta = await ctx.storage.get("meta");
      if (meta) this.bind(meta.name);
      const saved = await ctx.storage.get("game");
      this.stored = !!saved;
      const alarmAt = await ctx.storage.getAlarm();
      this.sweeping = alarmAt !== null;
      this.alarmAt = alarmAt || 0;
      if (saved && typeof saved === "object" && this.bind(saved.name) && Date.now() - saved.at < RESUME_MS) this.game.restore(saved.data, Date.now());
      else if (saved) {
        if (this.kind && this.game.voided && saved.data) {
          this.game.voided(saved.data, Date.now());
          await this.putKept(Date.now());
        }
        await ctx.storage.delete("game");
      }
      if (!meta && this.kind && this.kind.kept) await ctx.storage.put("meta", { name: this.name });
      // The sockets that slept with the object join its game again, so a kind that counts who follows it (a poker
      // table, the island's world) runs for them, each account with its record.
      for (const p of this.sockets.values()) {
        const kept = this.kind.accounts && !p.watcher ? (await ctx.storage.get(ACCOUNT + p.id)) ?? null : null;
        this.game.join(p, Date.now(), kept);
      }
      this.schedule();
      this.wake();
      this.inspect.woke(this.sockets.size);
    });
  }

  // The records' sweep: the game's left `RESUME_MS` after its last save goes, and each account's left `ACCOUNT_KEEP_MS`
  // (or one with no stamp); the alarm is set again for the next to come due.
  async alarm() {
    this.sweeping = false;
    const now = Date.now();
    let next = Infinity;
    // A game due to move with nobody connected moves now, and its record (and any settlement) is written first.
    if (this.game && this.game.wakeAt && !this.game.running(now)) {
      const due = this.game.wakeAt(now);
      if (due && due <= now && this.game.step(now) && !await this.save(now)) throw new Error("The game's record was not saved");
      const again = this.game.wakeAt(now);
      if (again) next = again;
    }
    const saved = await this.ctx.storage.get("game");
    if (saved) {
      if (now - saved.at >= RESUME_MS) await this.ctx.storage.delete("game");
      else next = Math.min(next, saved.at + RESUME_MS);
    }
    for (const [key, kept] of await this.ctx.storage.list({ prefix: ACCOUNT })) {
      const at = kept && Number.isFinite(kept.at) ? kept.at : 0;
      if (now - at >= ACCOUNT_KEEP_MS) await this.ctx.storage.delete(key);
      else next = Math.min(next, at + ACCOUNT_KEEP_MS);
    }
    // Kept records past their time, read by key range alone; then the oldest left sets the next sweep.
    for (const [prefix, ms] of Object.entries((this.kind && this.kind.kept) || {})) {
      const old = await this.ctx.storage.list({ prefix, end: prefix + String(Math.max(0, now - ms + 1)).padStart(15, "0") });
      if (old.size) await deleteAll(this.ctx.storage, [...old.keys()]);
      for (const key of (await this.ctx.storage.list({ prefix, limit: 1 })).keys()) next = Math.min(next, keptAt(key, prefix) + ms);
    }
    if (next < Infinity) this.sweep(next);
  }

  // The alarm at `at`, unless one is already set as soon.
  sweep(at) {
    if (this.sweeping && this.alarmAt <= at) return;
    this.sweeping = true;
    this.alarmAt = at;
    Promise.resolve(this.ctx.storage.setAlarm(at)).catch(() => { this.sweeping = false; });
  }

  // The kind this object is, from its name (the Worker's `x-game-name`, kept in every socket's attachment and the saved
  // record): true once bound, and only ever to one name.
  bind(name) {
    if (this.kind) return name === this.name;
    const kind = kindOf(name);
    if (!kind) return false;
    this.name = name;
    this.kind = kind;
    // A kind that finishes work later (a blind poker table's proof checks) says so through `changed`.
    this.game = kind.create(Date.now(), this.env, name, { changed: () => this.later() });
    return true;
  }

  record(ws, a) {
    return { ws, id: a.id, login: a.login, display: a.display, watcher: !!a.watcher, debug: this.debugIds.has(a.id), buckets: Object.create(null) };
  }

  async fetch(request) {
    if (request.headers.get("upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const who = playerFromHeaders(request.headers), name = request.headers.get("x-game-name") || "";
    const watching = !who && request.headers.get("x-game-watcher") === "1";
    if (who ? !who.contributor : !watching) return new Response("Contributors with an Ooga only", { status: 403 });
    if (!this.bind(name)) return new Response("No such game", { status: 404 });
    if (watching && !this.kind.watchers) return new Response("Sign in first", { status: 403 });
    const kept = who && this.kind.accounts ? (await this.ctx.storage.get(ACCOUNT + who.id)) ?? null : null;
    // A record's account came back: its sweep starts over.
    if (kept) this.keepAccount(who.id, kept, Date.now());

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const id = who ? who.id : this.watcherId();
    this.ctx.acceptWebSocket(server, [String(id)]);
    const older = who && this.sockets.get(id);
    if (older) this.evict(older, "replaced");
    // A signed-in player is never refused for watchers: the oldest makes room. Watchers have their own cap.
    if (who && this.sockets.size >= this.kind.limits.sockets) {
      for (const w of this.sockets.values()) if (w.watcher) { this.evict(w, "full"); break; }
    }
    if (this.sockets.size >= this.kind.limits.sockets || !who && this.watcherCount() >= this.kind.limits.watchers) {
      this.inspect.event("full", who || { id, login: "" });
      this.send(server, { t: "kick", reason: "full" });
      server.close(CLOSE_KICK, "full");
      return new Response(null, { status: 101, webSocket: client });
    }
    const a = who ? { id, login: who.login, display: who.display, name } : { id, login: "", display: "", name, watcher: true };
    server.serializeAttachment(a);
    const p = this.record(server, a), now = Date.now();
    this.sockets.set(id, p);
    this.inspect.event("join", p, { replaced: !!older });
    this.game.join(p, now, kept);
    this.flush();
    this.send(server, { t: "welcome", you: id, kind: this.kind.id, now, tickMs: this.kind.tickMs });
    this.send(server, this.stateMessage(now, p));
    this.sendOutbox();
    this.schedule();
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    const p = this.byWs(ws);
    if (!p) return;
    this.inspect.count("in");
    if (typeof message !== "string" || message.length > this.kind.limits.chars) { this.close(p, "unreadable message"); return; }
    let raw;
    try { raw = JSON.parse(message); } catch { this.close(p, "unreadable message"); return; }
    const msg = this.kind.parse(raw);
    if (msg === false) { this.close(p, "unreadable message"); return; }
    if (!msg) return;
    const now = Date.now(), name = this.kind.bucketOf(msg.t), b = this.kind.buckets[name];
    const bucket = p.buckets[name] || (p.buckets[name] = { tokens: b.burst, at: now });
    if (!takeToken(bucket, b.rate, now, b.burst)) return;
    // Saved before the state goes out, so a durable kind's page hears only what storage holds.
    const changed = this.game.message(p, msg, now);
    if (changed) this.save(now);
    this.flush();
    this.sendOutbox();
    if (changed) this.broadcastState(now);
    this.schedule();
  }

  // On this compatibility date close handlers must not call ws.close() (room.js).
  webSocketClose(ws, code, reason, wasClean) {
    const p = this.byWs(ws);
    if (p) this.drop(p, "closed", { code, said: reason, clean: wasClean });
  }

  webSocketError(ws, error) {
    const p = this.byWs(ws);
    if (p) this.drop(p, "error", { error: String((error && error.message) || error || "") });
  }

  byWs(ws) {
    const a = ws.deserializeAttachment();
    const p = a && this.sockets.get(a.id);
    return p && p.ws === ws ? p : null;
  }

  drop(p, reason = "closed", detail = null) {
    if (this.sockets.get(p.id) !== p) return;
    this.inspect.event("leave", p, { reason, ...detail });
    this.sockets.delete(p.id);
    const now = Date.now();
    this.game.leave(p, now);
    if (this.kind.durable) this.save(now);
    else this.flush();
    this.wake();
  }

  // The alarm set for the game's next due moment while nobody follows it (`wakeAt`).
  wake() {
    if (!this.game || !this.game.wakeAt || this.game.running(Date.now())) return;
    const at = this.game.wakeAt(Date.now());
    if (at) this.sweep(at);
  }

  close(p, reason) {
    this.drop(p, "protocol", { code: CLOSE_PROTOCOL });
    try { p.ws.close(CLOSE_PROTOCOL, reason); } catch { /* already closed */ }
  }

  evict(p, reason) {
    this.drop(p, reason, { code: CLOSE_KICK });
    this.send(p.ws, { t: "kick", reason });
    try {
      p.ws.serializeAttachment(null);
      p.ws.close(CLOSE_KICK, reason);
    } catch { /* already closed */ }
  }

  send(ws, msg) {
    try { ws.send(typeof msg === "string" || msg instanceof ArrayBuffer ? msg : JSON.stringify(msg)); } catch { /* closing */ }
  }

  broadcast(msg) {
    for (const p of this.sockets.values()) this.send(p.ws, msg);
  }

  stateMessage(now, p) {
    return JSON.stringify({ t: "state", now, s: this.game.stateFor ? this.game.stateFor(p, now) : this.game.state() });
  }

  // The state to every page: one message for all, or each page its own when the kind keeps some of it private.
  broadcastState(now) {
    if (!this.game.stateFor) { this.broadcast(this.stateMessage(now)); return; }
    for (const p of this.sockets.values()) this.send(p.ws, this.stateMessage(now, p));
  }

  watcherCount() {
    let n = 0;
    for (const p of this.sockets.values()) if (p.watcher) n++;
    return n;
  }

  // An account's record, stamped now, and the sweep set for it. Not waited on, as `save`.
  keepAccount(id, data, now) {
    Promise.resolve(this.ctx.storage.put(ACCOUNT + id, { ...data, at: now })).catch(() => {});
    this.sweep(now + ACCOUNT_KEEP_MS);
  }

  // A watcher's id: negative, so never an account's, and not one a socket here holds.
  watcherId() {
    let id;
    do id = -1 - Math.floor(Math.random() * 0x7fffffff); while (this.sockets.has(id));
    return id;
  }

  // The accounts' records the game has changed, written (or deleted, for null) in order. Not waited on, as `save`.
  flush() {
    if (!this.game || !this.game.accountWrites) return;
    const now = Date.now(), writes = this.game.accountWrites();
    // A durable kind's go with its record, in one write.
    if (this.kind.durable) { if (writes.length) this.save(now, writes); return; }
    for (const [id, data] of writes) {
      if (data === null) Promise.resolve(this.ctx.storage.delete(ACCOUNT + id)).catch(() => {});
      else this.keepAccount(id, data, now);
    }
  }

  // Called by the Worker (DELETE /api/me, api.js): the account's socket is closed, the game lets go of it, and its record
  // goes. `name` is this object's, as the Worker named it; true once done.
  async forgetAccount(name, id) {
    if (!this.bind(name) || !this.kind.accounts || !Number.isSafeInteger(id) || id <= 0) return false;
    const p = this.sockets.get(id);
    if (p) this.evict(p, "deleted");
    const now = Date.now(), changed = this.game.forget ? this.game.forget(id, now) : false;
    if (!this.kind.durable) this.flush();
    else if (!await this.save(now)) return false;
    await this.ctx.storage.delete(ACCOUNT + id);
    if (changed) this.broadcastState(now);
    this.schedule();
    return true;
  }

  // Something the game finished outside a call (`changed`): saved, its messages sent, the state out, the tick set.
  later() {
    const now = Date.now();
    this.save(now);
    this.flush();
    this.sendOutbox();
    this.broadcastState(now);
    this.schedule();
  }

  // The game's messages for particular pages (`outbox()`: [[account ids], message]).
  sendOutbox() {
    if (!this.game || !this.game.outbox) return;
    for (const [ids, msg] of this.game.outbox()) {
      const text = JSON.stringify(msg);
      for (const id of ids) { const p = this.sockets.get(id); if (p) this.send(p.ws, text); }
    }
  }

  // The kept records' prefix a key is under, or "".
  keptPrefix(key) {
    if (typeof key !== "string" || !this.kind.kept) return "";
    for (const prefix of Object.keys(this.kind.kept)) if (key.startsWith(prefix)) return prefix;
    return "";
  }

  // The kept records the game handed over: written or deleted, each swept when its time is up. Its own put, for when
  // nothing else is being saved (a void hand found as the object starts).
  async putKept(now) {
    const put = this.kind.kept ? { meta: { name: this.name } } : {}, gone = [];
    const prefixes = this.takeKept(now, put, gone);
    if (Object.keys(put).length) await this.ctx.storage.put(put);
    if (gone.length) await deleteAll(this.ctx.storage, gone);
    await this.trimKept(prefixes);
  }

  // Limits survive an empty table and never ride in the game's frequently written state.
  async trimKept(prefixes) {
    for (const prefix of prefixes || []) {
      const limit = this.kind.keptLimits && this.kind.keptLimits[prefix];
      if (!limit) continue;
      const newest = await this.ctx.storage.list({ prefix, reverse: true, limit });
      if (newest.size < limit) continue;
      const end = [...newest.keys()].pop();
      for (;;) {
        const old = await this.ctx.storage.list({ prefix, end, limit: 128 });
        if (!old.size) break;
        await deleteAll(this.ctx.storage, [...old.keys()]);
      }
    }
  }

  takeKept(now, put, gone) {
    const prefixes = new Set();
    if (!this.game || !this.game.keptWrites) return prefixes;
    for (const [key, value] of this.game.keptWrites()) {
      const prefix = this.keptPrefix(key);
      if (!prefix) continue;
      if (value === null) { gone.push(key); delete put[key]; continue; }
      put[key] = value; prefixes.add(prefix);
      this.sweep(keptAt(key, prefix) + this.kind.kept[prefix]);
    }
    return prefixes;
  }

  // Called by the Worker (game-summaries.js): one kept record by its key, or null.
  async keptRead(name, key) {
    if (!this.bind(name) || !this.keptPrefix(key)) return null;
    const prefix = this.keptPrefix(key);
    if (Date.now() - keptAt(key, prefix) >= this.kind.kept[prefix]) return null;
    return (await this.ctx.storage.get(key)) ?? null;
  }

  // Called by the Worker: a prefix's newest kept records, at most 50.
  async keptRecent(name, prefix, limit = 50) {
    if (!this.bind(name) || !this.kind.kept || !Object.hasOwn(this.kind.kept, prefix)) return [];
    const n = Math.min(50, Math.max(1, Number.isInteger(limit) ? limit : 50));
    return [...(await this.ctx.storage.list({ prefix, reverse: true, limit: n }))].filter(([key]) => Date.now() - keptAt(key, prefix) < this.kind.kept[prefix]).map(([, value]) => value);
  }

  // Called by the Worker for the lobby (game-summaries.js): the game's short public summary, or null.
  async summary(name) {
    if (!this.bind(name) || !this.game.summary) return null;
    return this.game.summary(Date.now());
  }

  schedule() {
    if (this.timer || !this.game || !this.game.running(Date.now())) return;
    const asked = this.game.nextTickIn ? this.game.nextTickIn(Date.now()) : NaN;
    const ms = asked > 0 ? Math.min(asked, 2 * this.kind.tickMs) : this.kind.tickMs;
    this.tickDue = Date.now() + ms;
    this.timer = setTimeout(() => this.tick(), ms);
  }

  tick() {
    this.timer = 0;
    const now = Date.now(), changed = this.game.step(now);
    this.ticks++;
    this.inspect.count("ticks");
    this.inspect.peak("late", now - this.tickDue);
    if (changed || now - this.savedAt >= SAVE_MS) this.save(now);
    this.flush();
    this.sendOutbox();
    if (this.sockets.size) {
      if (this.game.motion(this.frame, now)) this.broadcast(this.bytes.slice(0, WIRE.encode(this.frame, this.bytes)));
      if (changed || this.ticks % this.kind.stateEvery === 0) this.broadcastState(now);
    }
    this.schedule();
    this.inspect.tick();
  }

  inspectState() {
    const running = !!this.game && this.game.running(Date.now());
    return { status: running ? "running" : this.sockets.size ? "open" : "idle", sockets: this.sockets.size, maxSockets: this.kind ? this.kind.limits.sockets : 0,
      running, savedAt: this.savedAt || null, ...(this.game && this.game.inspect ? { game: this.game.inspect() } : {}) };
  }

  // The Inspector, when a viewer connects: report now.
  inspectWatch(until) {
    this.inspect.watch(until);
  }

  // The kind's record while its game runs, deleted once it has run down. Not waited on: a lost save costs only a
  // restart's resume, and holding the frames back for it would cost every player. A durable kind's goes in one put with
  // the accounts' records the game hands over (or `writes`, already taken), confirmed: the output gate holds whatever
  // the object sends after it until storage has it, and a write that fails resets the object to its last record, so
  // nothing is reported done that storage lost. Any rejection at all (a value storage will not take rejects without
  // breaking the gate) is reported and resets the object the same way. The returned promise says whether storage has
  // it, for the alarm (which fails, so the runtime tries it again) and an account's deletion (which the Worker retries).
  save(now, writes = this.kind.durable && this.game.accountWrites ? this.game.accountWrites() : []) {
    this.savedAt = now;
    const data = this.game.save(), put = this.kind.kept ? { meta: { name: this.name } } : {}, gone = [];
    for (const [id, kept] of writes) {
      if (kept === null) gone.push(ACCOUNT + id);
      else { put[ACCOUNT + id] = { ...kept, at: now }; this.sweep(now + ACCOUNT_KEEP_MS); }
    }
    if (data !== null) put.game = { name: this.name, at: now, data };
    else if (this.stored) gone.push("game");
    this.stored = data !== null;
    const kept = {};
    const prefixes = this.takeKept(now, this.kind.durable ? put : kept, gone);
    const jobs = [];
    if (this.kind.durable) { if (Object.keys(put).length) jobs.push(this.ctx.storage.put(put)); }
    else {
      if (data !== null) jobs.push(this.ctx.storage.put("game", put.game, { allowUnconfirmed: true }));
      if (Object.keys(kept).length) jobs.push(this.ctx.storage.put(kept, { allowUnconfirmed: true }));
    }
    if (gone.length) jobs.push(this.ctx.storage.delete(gone.length === 1 ? gone[0] : gone));
    if (data !== null) this.sweep(now + RESUME_MS);
    return Promise.all(jobs).then(() => this.trimKept(prefixes)).then(() => true).catch((error) => {
      if (!this.kind.durable) return false;
      this.inspect.event("save failed", null, { error: String((error && error.message) || error || "") });
      this.ctx.abort("The game's record was not saved");
      return false;
    });
  }
}
