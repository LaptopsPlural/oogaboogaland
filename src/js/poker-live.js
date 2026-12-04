// The Ember Den's live tables: `create` follows the external play-chip service over poker-worker.js (the encrypted-deck
// protocol), unless the page asks for the tables the Worker hosts itself (`hosted`), when it follows those instead
// (`createHosted`). Both give scene-poker.js the same face: `tables`, `connect`, `action` and the getters below.
(() => {
  "use strict";
  const BL = window.BL;
  // The hosted tables (worker/src/games/poker.js, #962): every signed-in visitor where the Worker offers the kind
  // (/api/me's `games`). They are the only tables a signed-in visitor plays: no practice while signed in.
  const hosted = () => !!BL.net && !!BL.net.state.me && BL.net.state.games.includes("poker");
  const SUMMARY_MS = 20000;
  const blank = () => BL.pokerRules.create().snapshot();
  const fairOf = phase => phase === "waiting" ? "idle" : phase === "showdown" ? "complete" : "betting";
  // A table the page does not follow, from the lobby's public summary (/api/games/poker): who sits where with what, the
  // pot, the phase and the board; every hand in play face down. It carries no presentation sequence, so the dealer puts it
  // in place from what it shows (`poker-deal.js` `snapOld`) rather than from an empty list of events.
  const fromSummary = (s, i) => {
    const snap = blank();
    delete snap.sequence;
    if (!s || !Array.isArray(s.seats) || s.seats.length !== snap.seats.length) return { ...snap, fairPhase: "idle" };
    snap.phase = typeof s.phase === "string" ? s.phase : "waiting"; snap.hand = Number(s.hand) || 0; snap.pot = Number(s.pot) || 0;
    snap.board = Array.isArray(s.board) ? s.board.slice(0, 5) : [];
    if (Array.isArray(s.blinds) && s.blinds.length === 2 && s.blinds.every(b => b > 0)) snap.blinds = s.blinds.map(Number);
    snap.seats = s.seats.map((x, k) => x ? { id: x.bot ? BL.pokerCarry.botId(i, k) : `seat-${k}`, name: String(x.name), bot: !!x.bot, style: Number.isInteger(x.style) ? x.style : 0, stack: Number(x.stack) || 0,
      inHand: !!x.inHand, folded: !!x.folded, roundBet: Number(x.roundBet) || 0, totalBet: Number(x.totalBet) || 0, lastAction: "", cards: x.inHand ? [null, null] : [] } : null);
    return { ...snap, fairPhase: fairOf(snap.phase) };
  };
  // One table followed at a time over its game-net.js socket (the one the visitor watches or sits at; `watch` moves it),
  // the rest from the lobby's summaries every SUMMARY_MS while shown. The server deals and keeps the clocks, so there is
  // no shuffle to check, no record to export and nothing to start.
  // A table nobody sits at deals nothing on the server: its NPCs play on this page alone, at the page's own practice
  // table (`local`, the rules object scene-poker.js steps as it steps practice), until someone sits there. `tables[i]` is
  // whichever of the two table i is now (`local(i)`); a change calls `swapped(i)` first, and a local hand under way is
  // called off as the server's table takes over, so it never comes back half played.
  const createHosted = (changed, notice, local = null, swapped = () => {}) => {
    const count = BL.pokerCarry.npcSeats.length;
    const snapshots = Array.from({ length: count }, () => ({ ...blank(), fairPhase: "idle" })), revisions = new Array(count).fill(0);
    const remote = snapshots.map((_, i) => ({ snapshot: () => snapshots[i], get version() { return revisions[i]; }, get playing() { return !["waiting", "showdown"].includes(snapshots[i].phase); } }));
    // Whether the server's table i has anyone seated (its host, or anyone in a chair): from the followed table's state,
    // else from the lobby's summaries. Unknown counts as nobody, so the page plays the NPCs until it hears otherwise.
    const served = new Uint8Array(count);
    const tables = remote.map((t, i) => local ? local[i] : t);
    const place = i => {
      const want = !local || served[i] ? remote[i] : local[i];
      if (tables[i] === want) return;
      if (want === remote[i] && local[i].playing) { try { local[i].abort(); } catch { /* nothing dealt to call off */ } }
      tables[i] = want; swapped(i);
    };
    // The table version a move was sent at, until the server's state answers it (moved on, or `you.ack` refusing it).
    let link = null, selected = 0, last = null, failed = false, account = null, summaryTimer = 0, pending = -1;
    // Seated and in the game: not watching from the chair, sitting out or leaving. Only then does a hidden page play on.
    const playing = () => {
      const you = last && last.you, seat = you && you.seat >= 0 ? last.game.seats[you.seat] : null;
      return !!seat && !you.look && !you.standing && seat.state !== "sittingOut";
    };
    const follow = i => {
      if (link) link.close();
      selected = i; last = null; pending = -1;
      link = BL.gameNet.open("poker", `table-${i + 1}`, { keep: playing, state: msg => {
        const s = msg.s;
        if (!s || s.v !== 1 || s.table !== i) return;
        if (pending >= 0 && (s.game.version !== pending || s.you && s.you.ack === pending)) pending = -1;
        // The server keeps the turn's clocks itself (`s.clock`, ms on its clock): they stand in for the rules' own practice
        // clock, which it never ticks, as the panel and seated view draw one, in seconds on the server's clock (`now`), with
        // the table's own action clock (`span`, the host's time to act).
        const c = s.clock;
        served[i] = s.setup && s.setup.hosted || s.game.seats.some(x => x && !x.bot) ? 1 : 0; place(i);
        last = s; snapshots[i] = { ...s.game, clock: c ? { seat: c.seat, actEnd: c.actionAt / 1000, bankEnd: c.bankAt / 1000, bankLeft: (c.bankAt - c.actionAt) / 1000,
          span: s.setup ? s.setup.act : BL.pokerRules.ACT_TIME } : null, fairPhase: fairOf(s.game.phase), ...(s.cut ? { cut: true } : null) }; revisions[i]++; changed();
      } });
      changed();
    };
    const readSummaries = async () => {
      const r = await fetch("/api/games/poker").catch(() => null);
      const body = r && r.ok ? await r.json().catch(() => null) : null;
      if (!body || !body.venues || !link) return;
      for (let i = 0; i < count; i++) if (i !== selected) {
        const v = body.venues[`table-${i + 1}`];
        snapshots[i] = fromSummary(v, i); revisions[i]++;
        served[i] = v && v.people > 0 ? 1 : 0; place(i);
      }
      changed();
    };
    const send = m => { if (failed || !link || !link.send(m)) throw new Error("Wait for the live table to reconnect"); };
    const hand = () => snapshots[selected].hand;
    // A move carries the version it was chosen at; the server refuses it once the table has moved on.
    const act = (a, expectedVersion, n) => {
      if (pending >= 0) throw new Error("Your previous move is still being confirmed");
      const v = Number.isSafeInteger(expectedVersion) ? expectedVersion : snapshots[selected].version;
      send(a === "raise" ? { t: "act", a, n, h: hand(), v } : { t: "act", a, h: hand(), v });
      pending = v; changed();
    };
    return { tables,
      refreshBank: () => link?.send({ t: "balance" }),
      local: i => tables[i] !== remote[i],
      async connect(table) {
        account = BL.net.state.me ? String(BL.net.state.me.id) : null;
        follow(table);
        readSummaries();
        summaryTimer = setInterval(() => { if (!document.hidden) readSummaries(); }, SUMMARY_MS);
      },
      action(name, value, expectedVersion) {
        if (name === "watch") { if (Number.isInteger(value) && value >= 0 && value < count && value !== selected) follow(value); return; }
        // (`look`: the chair alone, watching; the chips, as many as `value` asks for, come with `post` or `wait`, worker/src/games/poker.js)
        const plan = value && (value.plan === "wait" || value.plan === "look") ? value.plan : "post";
        const style = value && Number.isInteger(value.style) ? { style: value.style } : null;
        // (`h`, the hand the chair was seen in: one dealt since does not keep its NPC in it)
        if (name === "seat") send({ t: "sit", seat: value && Number.isInteger(value.seat) ? value.seat : -1, plan, ...style, h: value && Number.isInteger(value.h) ? value.h : hand() });
        else if (name === "join" || name === "quick") send({ t: "sit", plan, ...style });
        // The visitor's chip stacking style, shown on their seat at once; and their table's rules, when they host it.
        else if (name === "chips") send({ t: "style", style: value });
        else if (name === "setup") send({ t: "setup", blinds: value.blinds, act: value.act, bots: value.bots, stack: value.stack, pace: value.pace || 0 });
        // The next hand wanted now: dealt once enough of the players ask.
        else if (name === "deal-now") send({ t: "deal" });
        else if (name === "post" || name === "wait") send({ t: "plan", plan: name, ...(value > 0 ? { chips: value } : null) });
        else if (name === "depart" || name === "stand") send({ t: "stand" });
        else if (name === "refill") send({ t: "refill" });
        // An NPC the visitor's Ooga picks up out of chair `value`: out of the game, as a player who leaves.
        else if (name === "move") send({ t: "move", seat: value });
        // Sitting out and back (at once between hands, else from the next deal; asked again, taken back).
        else if (name === "sitout" || name === "back") send({ t: name });
        // Showing the visitor's cards once a hand they won by folds is over.
        else if (name === "show") send({ t: "show" });
        else if (name === "fold") act("fold", expectedVersion);
        else if (name === "call") { const l = snapshots[selected].legal; act(l && l.check ? "check" : "call", expectedVersion); }
        else if (name === "raise") act("raise", expectedVersion, value);
        else throw new Error("The server deals at these tables; there is nothing to " + name);
      },
      get identity() { return link && link.id > 0 ? `u${link.id}` : ""; },
      get table() { return selected; }, get account() { return account; },
      // A wish to sit out (1) or come back (2) at the next deal, and when a seat sitting out is let go (s on the server's
      // clock, 0 for none), worker/src/games/poker.js.
      get sitWish() { return last && last.you ? last.you.out || 0 : 0; },
      get releaseAt() { return last && last.you && last.you.releaseAt ? last.you.releaseAt / 1000 : 0; },
      // When the next hand is dealt (s on the server's clock, 0 unknown), and who wants it now: `{ votes, need }`, null in a hand.
      get nextAt() { return last && last.nextHandAt ? last.nextHandAt / 1000 : 0; },
      get hurry() { return last && last.hurry && Number.isInteger(last.hurry.need) ? last.hurry : null; }, get hurried() { return !!(last && last.you && last.you.hurried); },
      // Watching from the chair, yet to get chips; and a seat asked for that the server gives once the hand ends.
      get looking() { return !!(last && last.you && last.you.seat >= 0 && last.you.look); },
      // The chips the visitor may still bring to their seat (-1 not counted yet), how many of them free, and a draw under way.
      get purse() { return last && last.you ? last.you.chips : -1; }, get free() { return last && last.you ? last.you.free : 0; },
      // All the visitor's chips but those on their seat here, -1 not counted yet.
      get rest() { return last && last.you && Number.isSafeInteger(last.you.rest) ? last.you.rest : -1; },
      // How many of those are at another table, as last counted.
      get afar() { return last && last.you && last.you.afar > 0 ? last.you.afar : 0; },
      // The total the visitor is topped up to for free, 0 not known yet.
      get full() { return last && last.you && last.you.full || 0; },
      // The cashier's answers so far, and what the last one gave.
      get tops() { return last && last.you && last.you.tops || 0; }, get topped() { return last && last.you && last.you.topped || 0; },
      get buying() { return !!(last && last.you && last.you.buying); },
      get asked() { return !!(last && last.you && last.you.seat < 0 && last.you.pending); },
      get departing() { return !!(last && last.you && last.you.seat >= 0 && last.you.standing); },
      get playing() { return playing(); },
      // The followed table's rules (`{ blinds, act, bots, hosted }`, worker/src/games/poker.js) and whether the visitor hosts it.
      get setup() { return last && last.setup || null; }, get host() { return !!(last && last.you && last.you.host); },
      get fairness() { return { phase: last ? fairOf(last.game.phase) : "idle" }; },
      get connection() { return failed || link && link.state === "refused" ? "failed" : link && link.state === "live" ? "live" : "connecting"; },
      // A move in flight; a dropped link lets it go, since the state after the reconnect answers for the table.
      get busy() { if (pending >= 0 && (!link || link.state !== "live")) pending = -1; return pending >= 0; },
      get deadline() { return last && last.clock ? last.clock.bankAt : null; },
      // The open turn's clocks and the hand's timed events (worker/src/games/poker-play.js), on the server's clock.
      get clock() { return last ? last.clock : null; }, get play() { return last ? last.play || [] : []; },
      // The server's clock, s, the snapshots' `clock` is kept in.
      now: () => link ? link.serverNow() / 1000 : 0,
      get connected() { return !!link && link.state === "live" && !failed; },
      // A seat may post or wait for the big blind here (the external tables take no such choice).
      plans: true, serverDeals: true,
      disconnect(message) { failed = true; if (link) link.close(); changed(); notice(message); },
      dispose() { clearInterval(summaryTimer); if (link) link.close(); link = null; } };
  };
  const external = (changed, notice) => {
    let worker = null, identity = "", revision = 0, fairness = null, connected = false, failed = false;
    let selected = 0, account = null, departing = false;
    let connection = "connecting", deadline = null, nextRequest = 0, pendingRequest = 0, transientNotice = false;
    const lifetime = new AbortController();
    const TABLES = BL.pokerRules.TABLES;
    const snapshots = Array.from({ length: TABLES }, () => BL.pokerRules.create().snapshot());
    const phases = new Array(TABLES).fill("idle");
    const tables = snapshots.map((_, i) => ({ snapshot: () => snapshots[i], get version() { return revision; }, get playing() { return !["idle", "complete", "aborted"].includes(phases[i]); } }));
    const action = (name, value, expectedVersion) => {
      if (!connected || failed || connection !== "live") throw new Error("Wait for the live table to reconnect");
      if (pendingRequest) throw new Error("Your previous move is still being confirmed");
      pendingRequest = ++nextRequest;
      worker.postMessage({ type: "action", requestId: pendingRequest, name, value, expectedVersion }); changed();
    };
    const connect = async table => {
      if (worker) return;
      if (!/^https?:$/.test(location.protocol)) throw new Error("Live tables are available when this floor is served by the poker service");
      const r = await fetch("/poker/api/health", { cache: "no-store", signal: lifetime.signal });
      const health = await r.json().catch(() => ({}));
      if (!r.ok || !health.experimental) throw new Error(health.error || "Live tables are unavailable at this address");
      account = health.account; selected = table;
      worker = new Worker("/poker/worker.js");
      worker.onerror = () => { failed = true; connection = "failed"; fairness = { ...fairness, phase: "failed" }; changed(); notice("Live connection stopped. Reconnect to recover your seat."); };
      worker.onmessage = event => {
        if (failed) return;
        const m = event.data;
        if (m.type === "connected") { identity = m.identity; selected = m.table; connected = true; changed(); }
        if (m.type === "notice") { transientNotice = false; notice(m.message); }
        if (m.type === "progress") { transientNotice = true; notice(m.message); }
        if (m.type === "connection") { connection = m.status; changed(); }
        if (m.type === "fatal") { failed = true; connection = "failed"; fairness = { ...fairness, phase: "failed" }; changed(); notice(m.message); }
        if (m.type === "state") {
          const p = m.packet; departing = !!p.departing; fairness = p.fairness; connection = "live"; deadline = p.deadline;
          if (pendingRequest && p.acknowledged >= pendingRequest) pendingRequest = 0;
          if (transientNotice) { transientNotice = false; notice(""); }
          // A host holds every table under the rules' TABLE_MAX (the chips' pool is sized from it): one past it is a
          // broken host, and the floor stops rather than drawing it.
          if (p.tables.some(t => t.state.seats.reduce((n, seat) => n + (seat ? seat.stack + seat.totalBet : 0), 0) > BL.pokerRules.TABLE_MAX)) {
            failed = true; connection = "failed"; fairness = { ...fairness, phase: "failed" }; changed(); notice("Live table sent more chips than a table holds. Reconnect to recover your seat."); return;
          }
          // A host that keeps no per-seat clock or seat states yet sends neither: no clock, and every seat reads as
          // playing (the panel reads a seat's missing `state` as "playing").
          for (let i = 0; i < TABLES; i++) {
            snapshots[i] = { clock: null, ...p.tables[i].state, fairPhase: p.tables[i].phase }; phases[i] = p.tables[i].phase;
            // A seat's stacking style crosses here from the host: one that is not a style takes the seat's hashed one.
            for (const seat of snapshots[i].seats) if (seat) seat.style = BL.pokerRules.chipStyle(seat.style, seat.id, seat.name);
          }
          revision++; changed();
        }
        if (m.type === "record") {
          const blob = new Blob([JSON.stringify(m.record)], { type: "application/json" }), url = URL.createObjectURL(blob), a = document.createElement("a");
          a.href = url; a.download = `banana-poker-table-${m.record.table + 1}-hand-${m.record.initial.epoch + 1}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      };
      worker.postMessage({ type: "connect", table, account });
    };
    return { tables, connect, action, get identity() { return identity; }, get table() { return selected; }, get account() { return account; }, get departing() { return departing; }, get fairness() { return fairness; }, get connection() { return connection; }, get busy() { return !!pendingRequest; }, get deadline() { return deadline; }, get connected() { return connected && !failed; },
      disconnect(message) { worker?.terminate(); connected = false; failed = true; connection = "failed"; fairness = { ...fairness, phase: "failed" }; changed(); notice(message); },
      dispose() { lifetime.abort(); worker?.terminate(); worker = null; connected = false; } };
  };
  const create = (changed, notice, local, swapped) => hosted() ? createHosted(changed, notice, local, swapped) : external(changed, notice);
  BL.pokerLive = { create, createHosted, hosted };
})();
