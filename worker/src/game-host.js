// One instance of a game the Worker hosts (games.js): a Durable Object per kind and venue, named only by the Worker
// (index.js `handleGame`, which also decides who each player is), holding the sockets of the pages that follow it and
// running the kind's rules on the server's clock. Restricted Ember Den tables verify admission with the room
// and publish suite changes. Each game's ticks and dealing stay local to its instance.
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
// runs down deletes its own, and an alarm set with the first save deletes one left older than `RESUME_MS` (or the
// kind's own `keepMs`: the Keep's ships outlast their players an hour), so no record (it names its players' accounts)
// outlives its game, even when nobody comes back to wake the object. A kind's `restore(data, now, at)` hears when its
// record was saved.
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
// the object then to `step` it, and again for the next, until nothing is due; `run(env, job)` does the work outside the
// object a game asks for (`jobs()`: a poker table's changes to its players' chips), one at a time in order, each answer
// handed back (`ran(job, result, now)`) and the game saved before the next. One that fails is run again, at the next message
// or RETRY_MS on; an account's record of work left undone is offered back to the game by the alarm (`owes`).
import { DurableObject } from "cloudflare:workers";
import { CLOSE_KICK, CLOSE_PROTOCOL, pokerSuites, inspectReporter, playerFromHeaders, takeToken } from "./protocol.js";
import { kindOf } from "./games.js";
import "../../src/js/game-wire.js";

const WIRE = globalThis.BL.gameWire;
const SAVE_MS = 5000, RESUME_MS = 10 * 60000, ACCOUNT = "account:", ACCOUNT_KEEP_MS = 30 * 86400000, RETRY_MS = 5000;

export class GameHost extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // What the inspector hears (inspect-report.js): joins, drops and kicks, and the game's state riding its ticks.
    this.inspect = inspectReporter(ctx, env, "GameHost", () => this.name, () => this.inspectState());
    this.tickDue = 0;
    // Account id → { ws, id, login, display, debug, buckets }.
    this.sockets = new Map();
    this.kind = null;
    this.suite=null;this.suiteIndex=-1;
    this.game = null;
    this.queue = [];
    this.working = null;
    this.name = "";
    this.timer = 0;
    this.ticks = 0;
    this.forgetGeneration = 0;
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
      const suite=await ctx.storage.get("privateSuite");
      if(suite && this.bind(suite.name) && this.suiteIndex>=0)this.suite=suite.state;
      const saved = await ctx.storage.get("game");
      this.stored = !!saved;
      const alarmAt = await ctx.storage.getAlarm();
      this.sweeping = alarmAt !== null;
      this.alarmAt = alarmAt || 0;
      if (saved && typeof saved === "object" && this.bind(saved.name) && Date.now() - saved.at < this.keepMs()) this.game.restore(saved.data, Date.now(), saved.at);
      else if (saved) await ctx.storage.delete("game");
      // The sockets that slept with the object join its game again, so a kind that counts who follows it (a poker
      // table, the island's world) runs for them, each account with its record.
      for (const p of this.sockets.values()) {
        const kept = this.kind.accounts && !p.watcher ? (await ctx.storage.get(ACCOUNT + p.id)) ?? null : null;
        if(this.suite && !pokerSuites.insideSuite(this.suite,p.id)){
          this.sockets.delete(p.id);p.ws.serializeAttachment(null);p.ws.close(CLOSE_KICK,"suite closed");continue;
        }
        this.game.join(p, Date.now(), kept);
      }
      // (not waited on: nothing reaches the object before this returns)
      this.work();
      this.schedule();
      this.wake();
      this.inspect.woke(this.sockets.size);
    });
  }

  // How long a record outlasts its last save: the kind's own, else `RESUME_MS`.
  keepMs() {
    return this.kind && this.kind.keepMs > 0 ? this.kind.keepMs : RESUME_MS;
  }

  // The records' sweep: the game's left `keepMs()` after its last save goes, and each account's left `ACCOUNT_KEEP_MS`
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
      if (saved.name && !this.kind) this.bind(saved.name);
      const keep = this.keepMs();
      if (now - saved.at >= keep) await this.ctx.storage.delete("game");
      else next = Math.min(next, saved.at + keep);
    }
    for (const [key, kept] of await this.ctx.storage.list({ prefix: ACCOUNT })) {
      const at = kept && Number.isFinite(kept.at) ? kept.at : 0;
      if (kept && kept.name && this.bind(kept.name) && this.game.owes && this.game.owes(Number(key.slice(ACCOUNT.length)), kept)) { next = Math.min(next, now + RETRY_MS); continue; }
      const keep = this.kind?.accountKeepMs ?? ACCOUNT_KEEP_MS;
      if (now - at >= keep) await this.ctx.storage.delete(key);
      else next = Math.min(next, at + keep);
    }
    if(this.suite){
      if(pokerSuites.reconcile(this.suite,now,this.game.suiteSettled())){
        await this.ctx.storage.put("privateSuite",{name:this.name,state:this.suite});
      }
      await this.env.ROOM.getByName("island").suiteChanged(this.suiteView());
      next=Math.min(next,pokerSuites.nextDeadline(this.suite,now));
    }
    if (next < Infinity) this.sweep(next);
    await this.work();
  }

  // The game's work outside the object, run in order (see `run` above). Resolves once there is none left, or one failed.
  work() {
    if (!this.game || !this.game.jobs) return null;
    this.queue.push(...this.game.jobs());
    if (!this.working && this.queue.length) this.working = this.runJobs();
    return this.working;
  }

  async runJobs() {
    try {
      while (this.queue.length) {
        const job = this.queue[0];
        let result;
        try { result = await this.kind.run(this.env, job); } catch { this.sweep(Date.now() + RETRY_MS); return; }
        this.queue.shift();
        const now = Date.now(), changed = this.game.ran(job, result, now);
        this.queue.push(...this.game.jobs());
        this.save(now);
        if (changed) this.broadcastState(now);
        this.schedule();
      }
    } finally {
      // (as the queue is found empty, not a moment later: a job handed over in between would wait for the next one)
      this.working = null;
    }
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
    this.highRoller=/^(poker:hr-p|blackjack:hr-b)[1-4]:v1$/.test(name);
    this.suiteIndex=pokerSuites.suiteIndex(name);
    if(this.suiteIndex>=0)this.suite=pokerSuites.emptySuite();
    this.game = kind.create(Date.now(), this.env, name);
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
    if(this.suite && (!who || !pokerSuites.insideSuite(this.suite,who.id)))return new Response("Private suite",{status:403});
    if(this.highRoller && (!who || !await this.env.ROOM.getByName("island").deckGuest(who.id)))return new Response("High Rollers guests only",{status:403});
    const generation = this.forgetGeneration, suiteGeneration=this.suite?.generation;
    if(this.suite){
      const room=this.env.ROOM.getByName("island");
      if(!await room.suitePresent(who.id,this.suiteIndex,suiteGeneration))return new Response("Enter the suite first",{status:403});
    }
    if (who && this.kind.admit) {
      try {
        if (!await this.kind.admit(this.env, who.id, request.headers.get("x-game-session"))) return new Response("Session expired", {status:403});
      } catch { return new Response("Account check unavailable", {status:503}); }
    }
    const kept = who && this.kind.accounts ? (await this.ctx.storage.get(ACCOUNT + who.id)) ?? null : null;
    // Reload the latest owner after admission, then fence deletion across both reads.
    if (this.kind.admit && generation !== this.forgetGeneration) return new Response("Retry connection", {status:503});
    // A record's account came back: its sweep starts over.
    if(this.suite && (this.suite.generation!==suiteGeneration || !pokerSuites.insideSuite(this.suite,who.id)))return new Response("Private suite",{status:403});
    if (kept && this.kind.accountKeepMs !== Infinity) this.keepAccount(who.id, kept, Date.now());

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
    // (`true` from a game's `join` or `leave`: the others are told at once too)
    const told = this.game.join(p, now, kept) === true;
    this.flush();
    this.send(server, { t: "welcome", you: id, kind: this.kind.id, now, tickMs: this.kind.tickMs });
    if (told) this.broadcastState(now); else this.send(server, this.stateMessage(now, p));
    this.schedule();
    this.work();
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
    if(this.highRoller && msg.t==="sit"){
      return this.env.ROOM.getByName("island").deckGuest(p.id).then(ok=>{
        if(this.byWs(ws)!==p)return;
        if(ok)return this.applyMessage(p,msg,Date.now());
        else this.evict(p,"visit ended");
      });
    }
    return this.applyMessage(p,msg,now);
  }

  applyMessage(p,msg,now) {
    // Saved before the state goes out, so a durable kind's page hears only what storage holds.
    // `{ relay }` hands what one page said on to the others (`relay`), nothing kept and no state sent.
    const said = this.game.message(p, msg, now), changed = !!said && !said.relay;
    if (changed) this.save(now);
    this.flush();
    if (changed) { if (!this.kind.stateOnTick) this.broadcastState(now); }
    else if (said && said.relay) this.relay(p, said.relay);
    this.schedule();
    return this.work();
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
    const told = this.game.leave(p, now) === true;
    if (this.kind.durable) this.save(now);
    else this.flush();
    if (told) this.broadcastState(now);
    this.work();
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
    this.forgetGeneration++;
    const p = this.sockets.get(id);
    if (p) this.evict(p, "deleted");
    const now = Date.now(), changed = this.game.forget ? this.game.forget(id, now) : false;
    const privateSession=this.suite?.revision>0;
    if(privateSession)pokerSuites.forget(this.suite,id,now,this.game.suiteSettled());
    if (!this.kind.durable) this.flush();
    else if ((this.stored || changed || this.kind.keepMs !== Infinity) && !await this.save(now)) return false;
    await this.ctx.storage.delete(ACCOUNT + id);
    if(privateSession){
      await this.ctx.storage.put("privateSuite",{name,state:this.suite});
      const deadline=pokerSuites.nextDeadline(this.suite,now);
      if(Number.isFinite(deadline))this.sweep(deadline);
      // Retry the publication even when a previous attempt already removed the id.
      await this.env.ROOM.getByName("island").suiteChanged(this.suiteView());
    }
    if (changed) this.broadcastState(now);
    this.schedule();
    return true;
  }

  // Trusted RPC from the island room. Occupancy gates the socket at the same object that sends cards.
  // Only the room gets member ids. Its hallway broadcast uses the public fields alone.
  ownedStack(name,id,sid) {
    if(!this.bind(name) || !this.game.ownedStack || !Number.isSafeInteger(id) || !sid)return null;
    return this.game.ownedStack(id,sid);
  }

  suiteView() {
    const s=this.suite;
    return {...pokerSuites.summary(s,this.suiteIndex),host:s.host,members:s.occupants.filter(p=>p.present).map(p=>p.id)};
  }

  async changeSuite(name,id,generation,op,arg) {
    if(!this.bind(name) || !this.suite || !Number.isSafeInteger(id) || id<1)return null;
    const now=Date.now(),s=this.suite;
    const ok=pokerSuites.apply(s,id,generation,op,arg,now);
    if(ok) {
      for(const p of this.sockets.values()){
        if(pokerSuites.insideSuite(s,p.id))continue;
        if(op!=="disconnect")this.game.message(p,{t:"stand"},now);
        this.evict(p,"suite closed");
      }
      this.work();this.schedule();
    }
    pokerSuites.reconcile(s,now,this.game.suiteSettled());
    await this.ctx.storage.put("privateSuite",{name,state:s});
    const deadline=pokerSuites.nextDeadline(s,now);
    if(Number.isFinite(deadline))this.sweep(deadline);
    return {ok,...this.suiteView()};
  }

  // Called by the Worker for the lobby (game-summaries.js): the game's short public summary, or null.
  async summary(name, named = false) {
    if (!this.bind(name) || this.highRoller || this.suite || !this.game.summary) return null;
    return this.game.summary(Date.now(), named);
  }

  /** What one page said, handed on to every other page of the instance as `{ t: "r", id, m }`: nothing kept. */
  relay(from, m) {
    const msg = JSON.stringify({ t: "r", id: from.id, m });
    for (const p of this.sockets.values()) if (p !== from) this.send(p.ws, msg);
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
    if (changed || now - this.savedAt >= (this.kind.saveMs ?? SAVE_MS)) this.save(now);
    this.flush();
    if (this.sockets.size) {
      if (this.game.motion(this.frame, now)) this.broadcast(this.bytes.slice(0, WIRE.encode(this.frame, this.bytes)));
      if (changed || this.ticks % this.kind.stateEvery === 0) this.broadcastState(now);
    }
    this.schedule();
    this.work();
    this.wake();
    this.inspect.tick();
  }

  inspectState() {
    const running = !!this.game && this.game.running(Date.now());
    return { status: running ? "running" : this.sockets.size ? "open" : "idle", sockets: this.sockets.size, maxSockets: this.kind ? this.kind.limits.sockets : 0,
      running, savedAt: this.savedAt || null, ...(!this.suite && this.game && this.game.inspect ? { game: this.game.inspect() } : {}) };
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
    const data = this.game.save(), put = {}, gone = [];
    for (const [id, kept] of writes) {
      if (kept === null) gone.push(ACCOUNT + id);
      else { put[ACCOUNT + id] = { ...kept, name: this.name, at: now }; if (this.kind.accountKeepMs !== Infinity) this.sweep(now + (this.kind.accountKeepMs ?? ACCOUNT_KEEP_MS)); }
    }
    if (data !== null) put.game = { name: this.name, at: now, data };
    else if (this.stored) gone.push("game");
    this.stored = data !== null;
    const jobs = [];
    if (this.kind.durable) { if (Object.keys(put).length) jobs.push(this.ctx.storage.put(put)); }
    else if (data !== null) jobs.push(this.ctx.storage.put("game", put.game, { allowUnconfirmed: true }));
    if (gone.length) jobs.push(this.ctx.storage.delete(gone.length === 1 ? gone[0] : gone));
    if (data !== null && this.keepMs() !== Infinity) this.sweep(now + this.keepMs());
    return Promise.all(jobs).then(() => true, (error) => {
      if (!this.kind.durable) return false;
      this.inspect.event("save failed", null, { error: String((error && error.message) || error || "") });
      this.ctx.abort("The game's record was not saved");
      return false;
    });
  }
}
