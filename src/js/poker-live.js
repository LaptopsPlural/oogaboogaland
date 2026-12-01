// The Ember Den's live tables: `create` follows the external play-chip service over poker-worker.js (the encrypted-deck
// protocol), unless the page asks for the tables the Worker hosts itself (`hosted`), when it follows those instead
// (`createHosted`). Both give scene-poker.js the same face: `tables`, `connect`, `action` and the getters below.
(() => {
  "use strict";
  const BL = window.BL;
  // The hosted tables (worker/src/games/poker.js, #962): only where the Worker offers the kind (/api/me's `games`) and
  // the page asks for it with ?pokerHosted=1, so practice and the external path stay as they were until they go live.
  const hosted = () => !!BL.net && BL.net.state.games.includes("poker") && new URLSearchParams(location.search).get("pokerHosted") === "1";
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
    snap.seats = s.seats.map((x, k) => x ? { id: x.bot ? BL.pokerCarry.botId(i, k) : `seat-${k}`, name: String(x.name), bot: !!x.bot, stack: Number(x.stack) || 0,
      inHand: !!x.inHand, folded: !!x.folded, roundBet: Number(x.roundBet) || 0, totalBet: Number(x.totalBet) || 0, lastAction: "", cards: x.inHand ? [null, null] : [] } : null);
    return { ...snap, fairPhase: fairOf(snap.phase) };
  };
  // Verifiable dealing (#962, poker-proof.js): before a hand two or more people are dealt into, the table publishes its
  // deck's hash and asks each seated page for a seed. This page commits one while it is shown (a hidden tab passes, so the
  // table never waits on it), keeps it in sessionStorage under the hand's nonce until it is revealed (a reload mid-window
  // still reveals), and keeps its own two cards' openings in localStorage for its last MINE_KEPT hands, so its copy of a
  // record opens them too. Verify fetches the last hand's public record and checks it here; Download saves this page's copy.
  const SEED_KEY = "ooga-poker-seed:", MINE_KEY = "ooga-poker-mine", MINE_KEPT = 50, MISDEAL_SHOWN_MS = 4000;
  const stored = (store, key) => { try { return JSON.parse(store.getItem(key)); } catch { return null; } };
  const storeSet = (store, key, value) => { try { if (value === null) store.removeItem(key); else store.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };
  const keepMine = (table, hand) => {
    if (!hand || !hand.mine || !hand.mine.length) return;
    const list = (stored(localStorage, MINE_KEY) || []).filter(x => x && x.nonce !== hand.nonce);
    list.push({ table, nonce: hand.nonce, mine: hand.mine });
    storeSet(localStorage, MINE_KEY, list.slice(-MINE_KEPT));
  };
  // A record as this page holds it: the public one with this page's own openings added where it kept them.
  const withMine = record => {
    const kept = (stored(localStorage, MINE_KEY) || []).find(x => x && x.nonce === record.nonce);
    if (!kept) return record;
    const have = new Set(record.openings.map(o => o.slot));
    return { ...record, openings: record.openings.concat(kept.mine.filter(o => !have.has(o.slot))), you: kept.mine.map(o => o.slot) };
  };
  const proofWords = check => check.ok ? `Hand checked · ${check.opened} cards match the deck committed before the deal${check.seeds ? ` · shuffled by ${check.seeds} player seed${check.seeds === 1 ? "" : "s"}` : " · dealt without player seeds"}` : `Hand record does not check: ${check.problems[0]}`;
  // One table followed at a time over its game-net.js socket (the one the visitor watches or sits at; `watch` moves it),
  // the rest from the lobby's summaries every SUMMARY_MS while shown. The server deals and keeps the clocks.
  const createHosted = (changed, notice) => {
    const count = BL.pokerCarry.npcSeats.length;
    const snapshots = Array.from({ length: count }, () => ({ ...blank(), fairPhase: "idle" })), revisions = new Array(count).fill(0);
    const tables = snapshots.map((_, i) => ({ snapshot: () => snapshots[i], get version() { return revisions[i]; }, get playing() { return !["waiting", "showdown"].includes(snapshots[i].phase); } }));
    // The table version a move was sent at, until the server's state answers it (moved on, or `you.ack` refusing it).
    let link = null, selected = 0, last = null, failed = false, account = null, summaryTimer = 0, pending = -1;
    // At a blind table (#974, poker-blind-seat.js): this page's seat in the encrypted deck, whose key never leaves it.
    let blindSeat = null, blindWork = false;
    const blindAct = (s) => {
      if (!blindSeat || !s.blind || !s.you || s.you.seat < 0 || blindWork) return;
      blindWork = true;
      blindSeat.act(s.blind, s.you.seat, s.game).catch(e => notice("Blind deal: " + e.message)).finally(() => { blindWork = false; warnIdentity(); if (last && last.blind) blindAct(last); });
    };
    // A player whose device identity this browser has not seen for them before, when it had pinned another: said once a
    // hand, with the code to compare by voice (poker-identity.js).
    let warned = "";
    const warnIdentity = () => {
      const id = blindSeat && blindSeat.identity();
      if (!id || !id.changed.length) return;
      const key = blindSeat.hand.n + id.changed.join(",");
      if (warned === key) return;
      warned = key;
      notice(`${id.changed.join(", ")} ${id.changed.length === 1 ? "is" : "are"} playing from a device this browser has not seen for them. Compare the hand code by voice before trusting this hand.`);
    };
    // This seat's own two cards, opened here, in place of the face-down pair the table sends.
    const ownCards = (s) => {
      if (!blindSeat || !s.blind || s.blind.phase !== "play" || !s.you || s.you.seat < 0) return s.game;
      const cards = blindSeat.cards(s.you.seat, s.game);
      if (!cards || cards.some(c => c === null)) return s.game;
      const seats = s.game.seats.slice(), own = seats[s.you.seat];
      if (own) seats[s.you.seat] = { ...own, cards };
      return { ...s.game, seats };
    };
    // This page's part in the next hand's proof: the nonces it has answered and revealed.
    const answered = new Set(), revealed = new Set();
    const takePart = (i, s) => {
      const p = s.proof, n = p && p.next;
      if (p && p.hand) keepMine(i, p.hand);
      if (!n || !n.you || !link) return;
      if (n.phase === "commit" && n.you.state === "asked" && !answered.has(n.nonce)) {
        answered.add(n.nonce);
        if (document.hidden) { link.send({ t: "seed", n: n.nonce, c: null }); return; }
        const part = BL.pokerProof.commit(i, n.nonce, n.deck, n.you.seat);
        storeSet(sessionStorage, SEED_KEY + n.nonce, part.seed);
        link.send({ t: "seed", n: n.nonce, c: part.commitment });
      }
      if (n.phase === "reveal" && n.you.state === "committed" && !revealed.has(n.nonce)) {
        const seed = stored(sessionStorage, SEED_KEY + n.nonce);
        if (typeof seed !== "string") return;
        revealed.add(n.nonce);
        link.send({ t: "reveal", n: n.nonce, s: seed });
      }
      if (n.phase !== "commit" && n.phase !== "reveal" || n.you.state === "revealed") storeSet(sessionStorage, SEED_KEY + n.nonce, null);
    };
    // The fairness line's phase (poker-hud.js `fairName`): proving the next deal, a misdeal just now, the hand in play
    // shuffled by seeds, without them or by the table alone (one person and NPCs), and a hand recorded.
    const fairPhase = () => {
      const p = last && last.proof, phase = last ? last.game.phase : "waiting", b = last && last.blind;
      // A blind table's setup and shares, in the encrypted deck's own words (poker-hud.js `fairName`).
      if (b) return b.phase === "keys" ? "keys" : b.phase === "shuffle" ? "shuffle" : b.phase !== "play" ? "ack" : last.game.board.some(c => c === null) ? "board" : "betting";
      if (!p) return fairOf(phase);
      if (p.misdeal && Date.now() - p.misdeal.at < MISDEAL_SHOWN_MS) return p.misdeal.reason === "restored-stale" || p.misdeal.reason === "save-failed" || p.misdeal.reason === "deploy" ? "void" : "misdeal";
      if (phase === "waiting" || phase === "showdown") return p.next && p.next.phase !== "ready" ? "shuffle" : p.last ? "complete" : "idle";
      return !p.hand ? "server" : p.hand.seedless ? "seedless" : "betting";
    };
    const record = async () => {
      const id = last && last.proof && last.proof.last;
      if (!id) throw new Error("No hand has been recorded at this table yet");
      const r = await fetch(`/api/games/poker/table-${selected + 1}/hands/${id}`).catch(() => null);
      const body = r && r.ok ? await r.json().catch(() => null) : null;
      if (!body) throw new Error("The hand's record could not be read");
      return withMine(body);
    };
    const follow = i => {
      if (link) link.close();
      selected = i; last = null; pending = -1;
      if (blindSeat) blindSeat.dispose();
      blindSeat = BL.pokerBlindSeat ? BL.pokerBlindSeat.create({ table: i, send: m => link && link.send(m), login: BL.net.state.me ? BL.net.state.me.login : "" }) : null;
      link = BL.gameNet.open("poker", `table-${i + 1}`, { other: msg => { if (msg.t === "blind" && blindSeat) { blindSeat.heard(msg); if (last) { blindAct(last); snapshots[i] = { ...ownCards(last), clock: null, fairPhase: fairOf(last.game.phase) }; revisions[i]++; changed(); } } }, state: msg => {
        const s = msg.s;
        if (!s || s.v !== 1 || s.table !== i) return;
        if (pending >= 0 && (s.game.version !== pending || s.you && s.you.ack === pending)) pending = -1;
        // The server keeps the turn's clocks itself (`s.clock`); the rules' own practice clock, which it never ticks, is
        // left out, so the panel draws no clock that stands still.
        last = s; snapshots[i] = { ...ownCards(s), clock: null, fairPhase: fairOf(s.game.phase) }; revisions[i]++;
        takePart(i, s);
        blindAct(s);
        changed();
      } });
      changed();
    };
    const readSummaries = async () => {
      const r = await fetch("/api/games/poker").catch(() => null);
      const body = r && r.ok ? await r.json().catch(() => null) : null;
      if (!body || !body.venues || !link) return;
      for (let i = 0; i < count; i++) if (i !== selected) { snapshots[i] = fromSummary(body.venues[`table-${i + 1}`], i); revisions[i]++; }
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
      async connect(table) {
        account = BL.net.state.me ? String(BL.net.state.me.id) : null;
        follow(table);
        readSummaries();
        summaryTimer = setInterval(() => { if (!document.hidden) readSummaries(); }, SUMMARY_MS);
      },
      action(name, value, expectedVersion) {
        if (name === "watch") { if (Number.isInteger(value) && value >= 0 && value < count && value !== selected) follow(value); return; }
        const plan = value && value.plan === "wait" ? "wait" : "post";
        if (name === "seat") send({ t: "sit", seat: value && Number.isInteger(value.seat) ? value.seat : -1, plan });
        else if (name === "join" || name === "quick") send({ t: "sit", plan });
        else if (name === "post" || name === "wait") send({ t: "plan", plan: name });
        else if (name === "depart" || name === "stand") send({ t: "stand" });
        else if (name === "refill") send({ t: "refill" });
        else if (name === "fold") act("fold", expectedVersion);
        else if (name === "call") { const l = snapshots[selected].legal; act(l && l.check ? "check" : "call", expectedVersion); }
        else if (name === "raise") act("raise", expectedVersion, value);
        else if (name === "verify") {
          if (value) notice(proofWords(BL.pokerProof.verify(value)));
          else record().then(r => notice(proofWords(BL.pokerProof.verify(r))), e => notice(e.message));
        } else if (name === "export") record().then(r => {
          const url = URL.createObjectURL(new Blob([JSON.stringify(r, null, 1)], { type: "application/json" })), a = document.createElement("a");
          a.href = url; a.download = `ember-den-table-${selected + 1}-hand-${r.hand}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, e => notice(e.message));
        else throw new Error("The server deals at these tables; there is nothing to " + name);
      },
      get identity() { return link && link.id > 0 ? `u${link.id}` : ""; },
      get table() { return selected; }, get account() { return account; },
      get departing() { return !!(last && last.you && last.you.seat >= 0 && last.you.standing); },
      get fairness() {
        const p = last && last.proof, hand = p && (p.hand || p.next);
        const id = last && last.blind && blindSeat ? blindSeat.identity() : null;
        return { phase: last ? fairPhase() : "idle", root: hand ? hand.deck : "", exportable: !!(p && p.last), code: id ? id.code : "", changed: id ? id.changed : [] };
      },
      get connection() { return failed || link && link.state === "refused" ? "failed" : link && link.state === "live" ? "live" : "connecting"; },
      // A move in flight; a dropped link lets it go, since the state after the reconnect answers for the table.
      get busy() { if (pending >= 0 && (!link || link.state !== "live")) pending = -1; return pending >= 0; },
      get deadline() { return last && last.clock ? last.clock.bankAt : null; },
      // The open turn's clocks and the hand's timed events (worker/src/games/poker-play.js), on the server's clock.
      get clock() { return last ? last.clock : null; }, get play() { return last ? last.play || [] : []; },
      get connected() { return !!link && link.state === "live" && !failed; },
      // A seat may post or wait for the big blind here (the external tables take no such choice).
      plans: true,
      disconnect(message) { failed = true; if (link) link.close(); changed(); notice(message); },
      dispose() { clearInterval(summaryTimer); if (blindSeat) blindSeat.dispose(); blindSeat = null; if (link) link.close(); link = null; } };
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
  const create = (changed, notice) => hosted() ? createHosted(changed, notice) : external(changed, notice);
  BL.pokerLive = { create, createHosted, hosted };
})();
