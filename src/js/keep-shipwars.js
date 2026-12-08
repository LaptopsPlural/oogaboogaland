// ShipWars, Valhodl's faction sea battle, as the server runs it (worker/src/games/keep.js): two factions, BIG BTC and
// PLEB ARMY, gather in their zones on the ShipWars dock, ready up, and fight in match ships out in the arena. Pure and
// loadable in Node (keep-layout.js's `SHIPWARS`), seeded (`mulberry32`), its clock the time it is stepped.
//
// Phases: `idle` (nobody in a zone), `lobby` (someone is), `countdown`, `battle`, `results`, then idle again.
// The lobby is whoever stands in a zone (`step`'s `people`: `{ id, x, y, z, name }` for every player on foot), each
// ready or not (`ready`). The countdown starts once both factions have someone and everyone in a zone is ready, or
// `T.lobbyWait` s after the first ready with someone ready on each side (those not ready are left out).
// The fleet: a faction's players in the order they came, the first `ceil(n / CREW)` its captains, the rest dealt round
// them as crew; a ship crewed by one is a small longship, by more a great one. Ships are the match's own (index `s`).
// The battle: a captain's page says where their ship is (`move`); a page's ball that met an enemy ship is a `hit`,
// checked here (the shooter in the match and the ship they fire from afloat: the one whose gun they man, else their
// own; the target an enemy afloat and in range; no faster than that ship's guns load) and taken off the target's hull here, which alone says how each ship stands. A ship with no
// hull sinks, a sink for the other faction, and is back at her harbour `T.respawn` s later. From `T.stormAt` the storm
// closes from the arena's edge to `T.stormTo` of it over `T.stormFor`; a ship outside it (or outside the arena before)
// loses `STORM_HURT` of her hull every `T.stormEvery` s. The first faction to `target` sinks wins, else the one ahead
// when `T.battle` runs out, level a draw; a faction with nobody left loses. A player may mend any ship of their
// faction, a point no sooner than `MEND_EACH` s after their last. One gone in the countdown is out of it, and a side
// left empty calls the countdown off.
// Shards hover in the arena (`SHARD.live` at once, inside the storm): the first ship to reach one takes it and its
// effect at once (`KINDS`): `health` a quarter of her hull back; `shield`, `ink` and `ghost` no hit lands on her
// (a ghost fires none either); `fire` her hits 1.5 times and a burn on whoever they land on; `sail` and `reload` her
// page's to apply (faster sailing; guns loading twice as fast, the hit limit here loosened to match); `thor` three
// bolts on the nearest enemy, a tenth of her hull each.
// The result, once (`takeResult`): the winning faction and the captains of its ships as the match ended, for the
// leaderboard; a draw names nobody.
//
// `create({ seed })`, `step(dt, people)`, `ready(id, on)`, `move(id, s, x, z, yaw, v)`, `hit(id, s, n, f)`,
// `mend(id, s, n)`, `gun(id, s, g)` / `ungun(id)`, `gone(id)` / `back(id)`, `factionOf(id)`, `inMatch(id)`,
// `active()` (a match under way), `state()` (what the pages get), `takeResult()`, `events`.
(() => {
  "use strict";
  const scope = typeof window !== "undefined" ? window : globalThis;
  const BL = scope.BL = scope.BL || {};
  const L = BL.keepLayout;
  const mulberry32 = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;

  const FACTIONS = ["bigbtc", "pleb"], NAMES = ["BIG BTC", "PLEB ARMY"];
  const PHASE = { idle: 0, lobby: 1, countdown: 2, battle: 3, results: 4 };
  const T = { countdown: 10, battle: 480, results: 12, lobbyWait: 60, respawn: 12, stormAt: 240, stormFor: 180, stormTo: 0.35, stormEvery: 2, leave: 20, spawnGrace: 1 };
  // The fewest seconds between one player's points of mending, as the page mends (scene-keep.js `REPAIR.each`).
  const MEND_EACH = 4.5;
  // The longest a ball flies (the guns' reach at their muzzle speed), for a hit that lands after its gunner stepped off.
  const FLIGHT = 8;
  const MAX_SIDE = 8, CREW = 3, STORM_HURT = 0.06, RANGE = 175, ZONE_RISE = 1.6, MOVE_SPEED = 45, EVENTS = 32;
  // A match ship by class: her hull, her guns, how long one takes to load (as scene-keep.js `SAIL`), and the circle a
  // shard is taken within.
  const CLASS = { small: { hull: 8, guns: 4, cool: 3, r: 5 }, large: { hull: 14, guns: 8, cool: 4, r: 9 } };
  // The shards: how many hover at once, how long a spot waits to refill, how near the storm's edge and each other
  // they come, each kind's weight and how long its effect lasts (0: at once).
  const SHARD = { live: 6, wait: [20, 30], edge: 0.88, apart: 28, tries: 40 };
  const KINDS = { health: { w: 5, for: 0, part: 0.25 }, shield: { w: 5, for: 10 }, fire: { w: 3, for: 15, harm: 1.5, burn: 3, tick: 1, bite: 0.5 }, sail: { w: 3, for: 10 }, reload: { w: 3, for: 12 }, ink: { w: 3, for: 8 }, ghost: { w: 1.5, for: 5 },
    thor: { w: 1.5, for: 0, reach: 130, bolts: 3, gap: 0.6, part: 0.1 } };
  const KIND_IDS = Object.keys(KINDS), FX = ["shield", "fire", "sail", "reload", "ink", "ghost"];
  const targetFor = (ships) => Math.max(3, ships * 2);

  const create = ({ seed = 1 } = {}) => {
    const S = L.SHIPWARS, rand = mulberry32(seed), events = [];
    let seq = 0, phase = PHASE.idle, t = 0, order = 0, firstReady = -1, target = 3, storm = S.arena.r, stormNext = 0, result = null, pending = null, shardId = 0;
    // The lobby: id → { id, name, f, ready, at }. The match: id → { id, name, f, s, away }, the ships, the score.
    const lobby = new Map(), players = new Map(), ships = [], score = [0, 0], shards = [], bolts = [];
    const say = (e) => { e.unshift(++seq); events.push(e); if (events.length > EVENTS) events.shift(); };
    const zoneOf = (x, y, z) => {
      for (let f = 0; f < 2; f++) { const Z = S.zones[f]; if (x > Z.x0 && x < Z.x1 && z > Z.z0 && z < Z.z1 && Math.abs(y - S.y) < ZONE_RISE) return f; }
      return -1;
    };
    const afloat = (w) => w && w.sink < 0;
    const has = (w, kind) => w.fx[kind] > t;
    const safe = (w) => has(w, "shield") || has(w, "ink") || has(w, "ghost");
    // The ship a ball of a player's left from, named by their page (`from`): one of their faction whose helm is theirs,
    // whose gun they man, or on which they let go of a gun no longer ago than a ball flies (`FLIGHT`). An older page
    // names none: then the ship whose gun they man, else their own.
    const manned = (p, w) => { for (const id of w.guns.values()) if (id === p.id) return true; return false; };
    const firing = (p, from) => {
      if (Number.isInteger(from)) {
        const w = ships[from];
        if (!w || w.f !== p.f) return null;
        return w.captain === p.id || manned(p, w) || t - (p.let.get(w.s) ?? -Infinity) < FLIGHT ? w : null;
      }
      for (const w of ships) if (w.f === p.f && manned(p, w)) return w;
      return ships[p.s];
    };
    // Whoever lets go of a gun on ship `w` is remembered as having fired from her a moment longer.
    const letGo = (id, w) => { const p = players.get(id); if (p) p.let.set(w.s, t); };

    // ---------- the lobby ----------
    const gather = (people) => {
      for (const p of lobby.values()) p.seen = false;
      for (const q of people) {
        const f = zoneOf(q.x, q.y, q.z);
        if (f < 0) continue;
        let p = lobby.get(q.id);
        if (p && p.f !== f) { lobby.delete(q.id); p = null; }
        if (!p) {
          let n = 0;
          for (const o of lobby.values()) if (o.f === f) n++;
          if (n >= MAX_SIDE) continue;
          p = { id: q.id, name: q.name || "", f, ready: false, at: ++order };
          lobby.set(q.id, p);
        }
        p.seen = true;
        if (q.name) p.name = q.name;
      }
      for (const [id, p] of lobby) if (!p.seen) lobby.delete(id);
    };
    const sides = (only) => { const n = [0, 0]; for (const p of lobby.values()) if (!only || p.ready) n[p.f]++; return n; };
    const lobbyStep = (dt, people) => {
      gather(people);
      if (!lobby.size) { phase = PHASE.idle; t = 0; firstReady = -1; return; }
      if (phase === PHASE.idle) { phase = PHASE.lobby; t = 0; firstReady = -1; }
      t += dt;
      const all = sides(false), ready = sides(true), any = ready[0] + ready[1] > 0;
      if (!any) firstReady = -1; else if (firstReady < 0) firstReady = t;
      const everyone = ready[0] === all[0] && ready[1] === all[1] && all[0] > 0 && all[1] > 0;
      const late = firstReady >= 0 && t - firstReady >= T.lobbyWait && ready[0] > 0 && ready[1] > 0;
      if (!everyone && !late) return;
      for (const [id, p] of lobby) if (!p.ready) lobby.delete(id);
      phase = PHASE.countdown; t = 0;
      say(["count"]);
    };

    // ---------- the fleet ----------
    const harbour = (f, slot, n) => {
      const H = S.harbours[f], off = (slot - (n - 1) / 2) * S.berth;
      return { x: H.x + Math.cos(H.yaw) * off, z: H.z - Math.sin(H.yaw) * off, yaw: H.yaw };
    };
    const place = (w) => {
      const at = harbour(w.f, w.slot, w.of);
      w.x = at.x; w.z = at.z; w.yaw = at.yaw; w.v = 0; w.hp = w.max; w.sink = -1; w.down = 0; w.spawned = t; w.movedAt = -1; w.burn = 0; w.tokens = CLASS[w.k].guns;
      for (const k of FX) w.fx[k] = 0;
    };
    const deal = () => {
      players.clear(); ships.length = 0; score[0] = score[1] = 0; shards.length = 0; bolts.length = 0;
      let most = 0;
      for (let f = 0; f < 2; f++) {
        const side = [...lobby.values()].filter((p) => p.f === f).sort((a, b) => a.at - b.at), n = Math.ceil(side.length / CREW), crews = Array.from({ length: n }, () => []);
        side.forEach((p, i) => crews[i < n ? i : (i - n) % n].push(p));
        most = Math.max(most, n);
        crews.forEach((crew, slot) => {
          const k = crew.length > 1 ? "large" : "small", s = ships.length;
          const w = { s, f, slot, of: n, k, max: CLASS[k].hull, captain: crew[0].id, crew: crew.map((p) => p.id), fx: {}, guns: new Map(), x: 0, z: 0, yaw: 0, v: 0, hp: 0, sink: -1, down: 0, spawned: 0, movedAt: -1, burn: 0, burnNext: 0, burnBy: -1, tokens: 0, sinks: 0 };
          ships.push(w);
          for (const p of crew) players.set(p.id, { id: p.id, name: p.name, f, s, away: -1, mended: -Infinity, let: new Map() });
        });
      }
      target = targetFor(most);
      lobby.clear();
    };
    const begin = () => {
      deal();
      phase = PHASE.battle; t = 0; storm = S.arena.r; stormNext = T.stormEvery;
      for (const w of ships) place(w);
      for (let i = 0; i < SHARD.live; i++) shards.push({ id: 0, kind: "", x: 0, z: 0, on: false, wait: 2 + i * 1.5 });
      say(["start"]);
    };

    // ---------- the battle ----------
    const finish = (winner) => {
      phase = PHASE.results; t = 0;
      const caps = [];
      if (winner >= 0) for (const w of ships) if (w.f === winner && w.captain) { const p = players.get(w.captain); if (p) caps.push({ id: p.id, name: p.name }); }
      result = { winner, captains: caps.map((c) => c.name), score: [score[0], score[1]] };
      pending = { winner: winner < 0 ? null : FACTIONS[winner], loser: winner < 0 ? null : FACTIONS[1 - winner], captains: caps };
      say(["end", winner]);
    };
    const sinkShip = (w, byShip, byId) => {
      w.hp = 0; w.sink = 0; w.down = 0; w.v = 0; w.burn = 0; w.guns.clear();
      for (const k of FX) w.fx[k] = 0;
      score[1 - w.f]++;
      if (byShip >= 0) ships[byShip].sinks++;
      say(["sink", w.s, byShip, byId || 0]);
      if (score[1 - w.f] >= target) finish(1 - w.f);
    };
    const hurt = (w, n, byShip, byId) => {
      if (!afloat(w) || !(n > 0)) return false;
      w.hp = Math.max(0, w.hp - n);
      if (w.hp <= 0.01) sinkShip(w, byShip, byId);
      return true;
    };
    const stormRadius = () => {
      const k = Math.max(0, Math.min(1, (t - T.stormAt) / T.stormFor));
      return S.arena.r * (1 - (1 - T.stormTo) * k);
    };
    // A free place for a shard: inside the storm, clear of the others and of every ship.
    const shardSpot = (out) => {
      for (let i = 0; i < SHARD.tries; i++) {
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * storm * SHARD.edge, x = S.arena.x + Math.cos(a) * d, z = S.arena.z + Math.sin(a) * d;
        let ok = true;
        for (const o of shards) if (o.on && Math.hypot(o.x - x, o.z - z) < SHARD.apart) { ok = false; break; }
        if (ok) for (const w of ships) if (afloat(w) && Math.hypot(w.x - x, w.z - z) < SHARD.apart) { ok = false; break; }
        if (ok) { out.x = r1(x); out.z = r1(z); return true; }
      }
      return false;
    };
    const shardKind = () => {
      let total = 0;
      const thor = shards.some((o) => o.on && o.kind === "thor");
      for (const k of KIND_IDS) if (!(thor && k === "thor")) total += KINDS[k].w;
      let pick = rand() * total;
      for (const k of KIND_IDS) { if (thor && k === "thor") continue; pick -= KINDS[k].w; if (pick <= 0) return k; }
      return "health";
    };
    const take = (w, kind) => {
      const K = KINDS[kind];
      say(["take", w.s, kind]);
      if (kind === "health") { w.hp = Math.min(w.max, w.hp + w.max * K.part); return; }
      if (kind === "thor") {
        let best = null, bd = K.reach;
        for (const o of ships) if (o.f !== w.f && afloat(o)) { const d = Math.hypot(o.x - w.x, o.z - w.z); if (d < bd) { bd = d; best = o; } }
        say(["thor", w.s, best ? best.s : -1]);
        if (best) for (let i = 0; i < K.bolts; i++) bolts.push({ at: t + i * K.gap, s: best.s, by: w.s });
        return;
      }
      w.fx[kind] = t + K.for;
      if (kind === "reload") w.tokens = CLASS[w.k].guns * 2;
    };
    const shardStep = (dt) => {
      for (const o of shards) {
        if (!o.on) {
          if ((o.wait -= dt) > 0) continue;
          if (!shardSpot(o)) { o.wait = 1; continue; }
          o.on = true; o.id = ++shardId; o.kind = shardKind();
          continue;
        }
        // Outside the storm now, a shard is lost and comes again inside it.
        if (Math.hypot(o.x - S.arena.x, o.z - S.arena.z) > storm) { o.on = false; o.wait = 3; continue; }
        for (const w of ships) {
          if (!afloat(w) || Math.hypot(w.x - o.x, w.z - o.z) > CLASS[w.k].r) continue;
          o.on = false; o.wait = SHARD.wait[0] + rand() * (SHARD.wait[1] - SHARD.wait[0]);
          take(w, o.kind);
          break;
        }
      }
    };
    // A player gone too long leaves the match: a captain's ship goes to the next of her crew, a ship with nobody left
    // is taken out, and a faction with nobody left loses.
    const drop = (p) => {
      players.delete(p.id);
      const w = ships[p.s];
      if (!w) return;
      w.crew = w.crew.filter((id) => id !== p.id);
      for (const [g, id] of w.guns) if (id === p.id) w.guns.delete(g);
      if (w.captain !== p.id) return;
      w.captain = w.crew[0] || 0;
      if (w.captain) say(["captain", w.s, w.captain]);
      else { w.sink = 0; w.down = 0; w.gone = true; w.hp = 0; say(["gone", w.s]); }
    };
    const battleStep = (dt) => {
      t += dt;
      for (const p of [...players.values()]) if (p.away >= 0 && (p.away += dt) >= T.leave) drop(p);
      const left = [0, 0];
      for (const p of players.values()) left[p.f]++;
      if (!left[0] || !left[1]) { finish(!left[0] && !left[1] ? -1 : left[0] ? 0 : 1); return; }
      storm = stormRadius();
      const hurts = t >= stormNext;
      if (hurts) stormNext += T.stormEvery;
      for (const w of ships) {
        if (w.gone) continue;
        if (w.sink >= 0) { w.sink += dt; if (w.sink >= T.respawn && w.captain) { place(w); say(["spawn", w.s]); } continue; }
        const C = CLASS[w.k];
        w.tokens = Math.min(C.guns * (has(w, "reload") ? 2 : 1), w.tokens + dt * C.guns / C.cool * (has(w, "reload") ? 2 : 1));
        if (w.burn > t && t >= w.burnNext) { w.burnNext += KINDS.fire.tick; hurt(w, KINDS.fire.bite, w.burnBy, 0); if (phase !== PHASE.battle) return; }
        if (hurts && afloat(w) && t - w.spawned > T.spawnGrace && Math.hypot(w.x - S.arena.x, w.z - S.arena.z) > storm) { hurt(w, w.max * STORM_HURT, -1, 0); if (phase !== PHASE.battle) return; }
      }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        if (b.at > t) continue;
        bolts.splice(i, 1);
        const o = ships[b.s];
        if (!afloat(o) || safe(o)) continue;
        say(["bolt", o.s]);
        hurt(o, o.max * KINDS.thor.part, b.by, ships[b.by].captain);
        if (phase !== PHASE.battle) return;
      }
      shardStep(dt);
      if (t >= T.battle) finish(score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1);
    };

    const row = (w) => [w.s, w.f, w.k, w.captain, r1(w.x), r1(w.z), r2(w.yaw), r1(w.v), r1(w.hp), w.max, w.gone ? -2 : w.sink < 0 ? -1 : r1(w.sink), FX.map((k) => w.fx[k] > t ? r1(w.fx[k] - t) : 0), w.crew,
      [...w.guns].map(([g, id]) => [g, id]), w.burn > t ? 1 : 0];
    return {
      events,
      get phase() { return phase; },
      get seq() { return seq; },
      /** The match runs `dt` s on. `people`: every player on foot, `{ id, x, y, z, name }`. */
      step(dt, people) {
        if (phase === PHASE.idle || phase === PHASE.lobby) lobbyStep(dt, people);
        else if (phase === PHASE.countdown) {
          // A side left empty in the countdown (its players gone) calls it off, back to the lobby.
          const n = sides(false);
          if (!n[0] || !n[1]) { phase = lobby.size ? PHASE.lobby : PHASE.idle; t = 0; firstReady = -1; for (const q of lobby.values()) q.ready = false; say(["off"]); }
          else if ((t += dt) >= T.countdown) begin();
        }
        else if (phase === PHASE.battle) battleStep(dt);
        else if ((t += dt) >= T.results) { phase = PHASE.idle; t = 0; players.clear(); ships.length = 0; shards.length = 0; bolts.length = 0; result = null; }
      },
      /** A player in a zone says they are ready, or not. */
      ready(id, on) {
        const p = phase === PHASE.lobby ? lobby.get(id) : null;
        if (!p || p.ready === !!on) return false;
        p.ready = !!on;
        return true;
      },
      /** A captain's word on where their ship is. */
      move(id, s, x, z, yaw, v, now = t) {
        const w = phase === PHASE.battle ? ships[s] : null;
        if (!w || w.captain !== id || !afloat(w)) return false;
        // Just put at her harbour, she is there until her captain's page has her there too.
        if (t - w.spawned < T.spawnGrace && Math.hypot(x - w.x, z - w.z) > 20) return false;
        if (w.movedAt >= 0) { const dt = Math.max(0.05, now - w.movedAt); if (Math.hypot(x - w.x, z - w.z) > MOVE_SPEED * dt + 6) return false; }
        w.x = x; w.z = z; w.yaw = yaw; w.v = v; w.movedAt = now;
        return true;
      },
      /** A page's ball met ship `s`: `n` points, from ship `f`, the one the ball left from (`firing`). True when it landed. */
      hit(id, s, n, f) {
        const p = phase === PHASE.battle ? players.get(id) : null, from = p ? firing(p, f) : null, w = ships[s];
        if (!from || !w || !afloat(from) || !afloat(w) || from.f === w.f || !(n > 0)) return false;
        if (has(from, "ghost") || safe(w)) return false;
        if (Math.hypot(from.x - w.x, from.z - w.z) > RANGE) return false;
        if (from.tokens < 1) return false;
        from.tokens -= 1;
        const fire = has(from, "fire");
        if (fire) { w.burn = t + KINDS.fire.burn; w.burnNext = t + KINDS.fire.tick; w.burnBy = from.s; }
        return hurt(w, Math.min(2, n) * (fire ? KINDS.fire.harm : 1), from.s, id);
      },
      /** A player's mending of a ship of their faction: a point, no sooner than `MEND_EACH` s after their last. */
      mend(id, s, n) {
        const p = phase === PHASE.battle ? players.get(id) : null, w = ships[s];
        if (!p || !w || p.f !== w.f || !afloat(w) || !(n > 0) || t - p.mended < MEND_EACH) return false;
        p.mended = t;
        w.hp = Math.min(w.max, w.hp + 1);
        return true;
      },
      /** A gun of their own faction's ship a player mans: one player a gun, the first to claim it keeping it. */
      gun(id, s, g) {
        const p = phase === PHASE.battle ? players.get(id) : null, w = ships[s];
        if (!p || !w || p.f !== w.f || !afloat(w) || !(g >= 0 && g < CLASS[w.k].guns)) return false;
        const by = w.guns.get(g);
        if (by && by !== id) return false;
        for (const o of ships) for (const [k, who] of o.guns) if (who === id) { o.guns.delete(k); if (o !== w) letGo(id, o); }
        w.guns.set(g, id);
        return true;
      },
      ungun(id) { let any = false; for (const o of ships) for (const [k, who] of o.guns) if (who === id) { o.guns.delete(k); letGo(id, o); any = true; } return any; },
      /** A player's page has gone, or is back. */
      gone(id) {
        // Gone during the countdown, they are out before the fleets are dealt.
        if (phase === PHASE.countdown) { lobby.delete(id); return; }
        const p = players.get(id); if (p && p.away < 0) p.away = 0;
      },
      back(id) { const p = players.get(id); if (p) p.away = -1; },
      factionOf(id) { const p = players.get(id) || lobby.get(id); return p ? p.f : -1; },
      inMatch: (id) => players.has(id),
      shipOf(id) { const p = players.get(id); return p ? p.s : -1; },
      /** A match under way, from the countdown to the results. */
      active: () => phase >= PHASE.countdown,
      /** The ships afloat, for whatever must keep clear of them. */
      ships,
      get storm() { return storm; },
      /** What the pages get. */
      state: () => ({
        phase, t: r1(phase === PHASE.countdown ? T.countdown - t : phase === PHASE.battle ? T.battle - t : phase === PHASE.results ? T.results - t : phase === PHASE.lobby && firstReady >= 0 ? Math.max(0, T.lobbyWait - (t - firstReady)) : 0),
        lobby: [...lobby.values()].map((p) => [p.id, p.f, p.ready ? 1 : 0, p.name]),
        who: [...players.values()].map((p) => [p.id, p.f, p.s, p.name]),
        ships: ships.map(row), score: [score[0], score[1]], target, storm: r1(storm), stormIn: phase === PHASE.battle ? r1(Math.max(0, T.stormAt - t)) : 0,
        shards: shards.filter((o) => o.on).map((o) => [o.id, o.kind, o.x, o.z]),
        ev: events.slice(-16), result
      }),
      /** The match's result for the leaderboard, once. */
      takeResult() { const r = pending; pending = null; return r; }
    };
  };

  BL.keepShipWars = { create, FACTIONS, NAMES, PHASE, T, CLASS, KINDS, FX, SHARD, MAX_SIDE, CREW, RANGE, targetFor };
})();
