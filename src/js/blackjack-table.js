// Walking up to the waterfront row, watching a dealer and playing from an Ooga's chair.
(() => {
  "use strict";
  const BL = window.BL, R = BL.blackjackRules, F = BL.blackjackFloor;
  const nearChair = (places, x, z, reach) => {
    let found = -1, best = reach * reach;
    for (let i = 0; i < places.length; i++) {
      const t = places[i];
      if (Math.abs(x-t.x) > 4+reach || Math.abs(z-t.z) > 3+reach) continue;
      for (let j = 0; j < F.seats.length; j++) {
        const p = F.seats[j], d = (x-t.x-p.x)**2 + (z-t.z-p.z)**2;
        if (d <= best) { best = d; found = i * R.SEATS + j; }
      }
    }
    return found;
  };
  const create = ({ dealerStep, tableAudio, models, avatar, pilot, hud, camera, allowed, saved, save, sound, seatedAudio, balanceChanged, cashReturned, won, calm }) => {
    const PM = BL.pokerModels, places = PM.BLACKJACK, rules = places.map(() => R.create());
    const views = [], summaries = [], lobby = [], masks = new Uint8Array(R.TABLES), revisions = new Int32Array(R.TABLES).fill(-1);
    const panel = document.getElementById("blackjack-panel"), prompt = document.getElementById("blackjack-approach"), list = document.getElementById("blackjack-list");
    const hands = panel.querySelector("[data-bj-hands]"), status = panel.querySelector("[data-bj-status]"), controls = panel.querySelector("[data-bj-controls]");
    const pick = panel.querySelector("[data-bj-seats]"), wager = controls.querySelector("input"), buttons = controls.querySelectorAll("[data-bj]");
    const wagerBox = controls.querySelector(".bj-wager"), presets = wagerBox.querySelectorAll("[data-chips]");
    const portraitTray = window.matchMedia("(max-width: 700px) and (orientation: portrait)");
    const limit = wagerBox.querySelector("#bj-limit"), confirmBet = controls.querySelector('[data-bj="bet"]');
    const menu = panel.querySelector(".bj-menu"), options = panel.querySelector('[data-bj="options"]');
    const showOptions = on => { menu.hidden = !on; options.setAttribute("aria-expanded", String(on)); };
    let table = -1, mine = -1, nearby = -1, link = null, live = null, request = -1, busy = false, mode = "first", yaw = 0, pitch = 0;
    let lastLink = "", account = "", closing = false, clock = 0, lastPoll = 0, polling = false, epoch = 0, dead = false;
    let directoryAccount = "", seatCheck = null, checkingSeat = false, glance = 0, glanceYaw = 0, glancePitch = 0;
    const glances = panel.querySelector("[data-bj-glances]"), glanceButtons = glances.querySelectorAll("[aria-pressed]"), receipt = panel.querySelector("[data-bj-signal]");
    const pulseOption = menu.querySelector('[data-bj="pulse"]'), soundOption = menu.querySelector('[data-bj="sound"]');
    const pulseKey = "ooga-blackjack-turn-vibration";
    let pulse = false, notifiedRound = -1, notifiedPart = -1;
    try { pulse = localStorage.getItem(pulseKey) === "1"; } catch {}
    const showFeedback = () => {
      pulseOption.setAttribute("aria-pressed", String(pulse));
      soundOption.setAttribute("aria-pressed", String(tableAudio.tableSounds));
      pulseOption.textContent = "Turn vibration " + (pulse ? "on" : "off");
      soundOption.textContent = "Table sounds " + (tableAudio.tableSounds ? "on" : "off");
    };
    let rail = null, railAt = -1, railView = null, railRetry = 0;
    const stopRail = () => { rail?.close(); rail = railView = null; railAt = -1; };
    const followFloor = () => {
      let wanted = -1, distance = 8*8;
      if (table < 0 && !document.hidden && offered()) for (let i=0;i<places.length;i++) {
        if (!summaries[i]) continue;
        const p = places[i], d = (p.x-camera.position.x)**2 + (p.z-camera.position.z)**2;
        if (d < distance) { wanted = i; distance = d; }
      }
      if (rail?.refused) { stopRail(); railRetry = clock + 20000; }
      if (wanted === railAt || clock < railRetry) return;
      stopRail(); if (wanted < 0) return;
      railAt = wanted;
      rail = BL.gameNet.open("blackjack","blackjack-"+(wanted+1), { rail:true, state: m => {
        if (dead || wanted !== railAt || !m.s?.game) return;
        const state = m.s.game;
        models[wanted].sync(state, document.hidden || !railView || state.version < railView.version || calm()); railView = state;
      } });
    };
    const secure = !!globalThis.crypto?.getRandomValues;
    const departures = new Map();
    const timer = panel.querySelector("[data-bj-clock]");
    let shownSeconds = -1, pendingWin = null;
    const clear = {}, names = BL.contributors.activeRoster;
    const offered = () => BL.net.state.games.includes("blackjack");
    const presence = () => String(BL.net.state.me?.id || "");
    directoryAccount = presence();
    const button = (text, key, n) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.dataset.bj = key;
      if (n !== undefined) b.dataset.index = String(n);
      return b;
    };
    const seatButtons = Array.from({length:R.SEATS}, (_,j) => button("Seat " + (j+1), "seat", j));
    pick.replaceChildren(...seatButtons);
    const directory = BL.blackjackDirectory.create(list, (i,j,check) => open(i,j,check));
    const directoryAt = i => {
      const me = presence(), online = offered();
      if (me && online) {
        const state = table === i && link && live ? live.game : lobby[i];
        directory.update(i,state,state ? "live" : lobby[i] === undefined ? "loading" : "unavailable");
      } else if (online && summaries[i]) directory.update(i,summaries[i],"watch");
      else directory.update(i,views[i],"practice");
    };
    for (let i = 0; i < R.TABLES; i++) {
      for (const j of [1, 5]) rules[i].join(j, names[(i*2+j) % names.length]?.name || "Ooga", true, R.BUY);
      views[i] = rules[i].snapshot(); models[i].sync(views[i], true); directoryAt(i);
    }
    const current = () => link ? live?.game : views[table];
    const ranks = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"], suits = ["♣","♦","♥","♠"];
    const row = (label, values, score, kind, active = false, outcome = "") => {
      const hand = document.createElement("section"), heading = document.createElement("div");
      hand.className = "bj-hand bj-" + kind; hand.classList.toggle("bj-playing", active);
      const title = document.createElement("span"), total = document.createElement("b");
      title.textContent = label; total.textContent = score; total.className = "bj-total";
      total.setAttribute("aria-label", "Total " + score.replace(" / ", " or ")); heading.append(title,total); hand.append(heading);
      const strip = document.createElement("div"); strip.className = "bj-cards";
      for (const c of values) {
        const card = document.createElement("span"); card.className = "bj-card";
        card.setAttribute("role","img"); card.setAttribute("aria-label",BL.pokerCards.label(c));
        if (c === null) { card.classList.add("bj-back"); card.append(BL.pokerCards.svg(null)); }
        else {
          const suit = Math.floor(c/13), rank = document.createElement("b"), pip = document.createElement("i");
          card.classList.toggle("bj-red", suit === 1 || suit === 2);
          rank.textContent = ranks[c%13]; pip.textContent = suits[suit]; card.append(rank,pip);
        }
        strip.append(card);
      }
      hand.append(strip);
      if (outcome) { const note = document.createElement("small"); note.textContent = outcome; hand.append(note); }
      return hand;
    };
    const recap = panel.querySelector(".bj-recap");
    let settled = null, displayedRound = -1;
    const showSettlement = () => {
      const player = settled?.seats[mine];
      if (!player?.hands.length || settled.round === displayedRound) return;
      const net = player.hands.reduce((sum,h) => sum + h.paid - h.bet, 0);
      const result = net > 0 ? "+" + net + " chips" : net < 0 ? "−" + Math.abs(net) + " chips" : "Even";
      recap.querySelector("summary").textContent = "Round " + settled.round + " · " + result;
      const list = recap.querySelector("ul");
      list.replaceChildren();
      const dealerTotal = R.score(settled.dealer);
      for (const [i,h] of player.hands.entries()) {
        const item = document.createElement("li");
        const label = player.hands.length > 1 ? "Hand " + (i+1) + " · " : "";
        item.textContent = label + h.outcome + " · " + R.score(h.cards) + " vs dealer " + dealerTotal +
          " · " + h.bet + " wagered, " + h.paid + " returned";
        list.append(item);
      }
      displayedRound = settled.round; recap.hidden = false;
    };
    const showAmount = () => {
      const p = current()?.seats[mine]; if (!p || wagerBox.hidden) return;
      const max = Math.min(R.MAX, p.stack + p.wager), amount = wager.valueAsNumber;
      const valid = Number.isInteger(amount) && amount >= R.MIN && amount <= max && amount % 2 === 0;
      const unchanged = valid && amount === p.wager;
      wager.max = String(max);
      limit.textContent = max < R.MIN ? "Refill chips to wager." : "Even amounts · " + R.MIN + "–" + (max - max % 2).toLocaleString("en-US") + " chips";
      confirmBet.disabled = wager.disabled || !valid || unchanged;
      confirmBet.textContent = unchanged ? "Bet placed" : valid ? (p.wager ? "Change bet to " : "Bet ") + amount.toLocaleString("en-US") + " chips" : "Place bet";
      for (const b of presets) {
        b.disabled = wager.disabled || Number(b.dataset.chips) > max;
        b.setAttribute("aria-pressed", String(Number(b.dataset.chips) === amount));
      }
    };
    const viewport = window.visualViewport;
    const custom = wagerBox.querySelector("[data-bj-custom]");
    const editAmount = open => {
      custom.setAttribute("aria-expanded", String(open));
      wager.closest("label").hidden = limit.hidden = !open;
      if (open) wager.focus();
    };
    const fitWager = () => {
      const gap = viewport && document.activeElement === wager ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0;
      if (gap > 0) {
        panel.style.setProperty("--bj-keyboard", gap + "px");
        panel.style.setProperty("--bj-visible", viewport.height + "px");
      } else {
        panel.style.removeProperty("--bj-keyboard"); panel.style.removeProperty("--bj-visible");
      }
    };
    const endEdit = () => {
      viewport?.removeEventListener("resize",fitWager); viewport?.removeEventListener("scroll",fitWager);
      panel.style.removeProperty("--bj-keyboard"); panel.style.removeProperty("--bj-visible");
    };
    const startEdit = () => {
      viewport?.addEventListener("resize",fitWager); viewport?.addEventListener("scroll",fitWager); fitWager();
    };
    wager.addEventListener("input", showAmount); wager.addEventListener("focus",startEdit); wager.addEventListener("blur",endEdit);
    const paint = () => {
      if (table < 0) return;
      panel.querySelector("strong").textContent = "Blackjack " + (table+1);
      balanceChanged();
      const s = current(), ready = !link || link.state === "live", p = s?.seats[mine];
      const dealer = models[table].dealer;
      panel.querySelector("[data-bj-balance]").textContent = p ? p.stack.toLocaleString("en-US") + " chips" : "";
      panel.classList.toggle("bj-your-turn", !!p && s.turn === mine && !dealer.busy);
      glances.hidden = !p || mine < 0 || mode !== "first";
      for (const [n,b] of glanceButtons.entries()) b.setAttribute("aria-pressed", String(glance === n+1));
      const sign = dealer.acknowledged;
      receipt.hidden = !sign || !s || s.phase === "bets";
      const message = receipt.hidden ? "" : (s.seats[sign.seat]?.name || "Ooga") +
        (sign.action === "hit" ? " taps for a hit." : " waves to stand.") + " Dealer acknowledges.";
      if (receipt.textContent !== message) receipt.textContent = message;
      const locked = dealer.busy || busy || !!live?.pending || !!live?.leaving || !ready;
      if (p?.hands.length && s.phase === "result") settled = s;
      if (settled && s && (!dealer.busy || s.round !== settled.round || s.phase === "bets")) showSettlement();
      const betting = !!p && s.phase === "bets";
      panel.classList.toggle("bj-betting", betting);
      panel.classList.toggle("bj-split", p?.hands.length === 2);
      controls.hidden = !p; wagerBox.hidden = !betting; wager.disabled = custom.disabled = locked;
      for (const b of buttons) {
        const a = b.dataset.bj;
        b.hidden = a === "bet" ? !betting : a === "refill" ? !betting || p.wager > 0 || p.stack >= R.BUY : !p || s.turn !== mine || !s.actions.includes(a);
        b.disabled = locked;
        if (!b.hidden && (a === "split" || a === "double")) {
          const stake = p.hands[s.part].bet;
          b.firstChild.nodeValue = (a === "split" ? "Split" : "Double") + " (+" + stake + ") ";
          b.setAttribute("aria-label", (a === "split" ? "Split" : "Double") + " for " + stake + " more chips");
        }
      }
      showAmount();
      pick.hidden = !ready || !s || mine >= 0 || s.seats.every(Boolean);
      hands.replaceChildren();
      timer.textContent = ""; shownSeconds = -1;
      if (!ready || !s) { status.textContent = link?.refused ? "Table connection closed · " + link.refused : "Connecting to the live table…"; return; }
      const up = dealer.shown(0);
      if (up.length) hands.append(row("Dealer", up, R.totalLabel(up.filter(c => c !== null)), "house"));
      s.seats.forEach((seat, j) => {
        if (!pick.hidden) {
          const choice = seatButtons[j], label = (link && !account ? "Practice · seat " : "Seat ") + (j+1);
          if (choice.hidden !== !!seat) choice.hidden = !!seat;
          if (choice.textContent !== label) choice.textContent = label;
        }
        if (!seat) return;
        if (j !== mine && mode !== "2d" && mine >= 0) return;
        for (let k = 0; k < seat.hands.length; k++) {
          const h = seat.hands[k], visible = dealer.shown(1 + j*2 + k);
          if (!visible.length) continue;
          const active = !dealer.busy && s.turn === j && s.part === k;
          const label = (j === mine ? "Your hand" : seat.name) + (seat.hands.length > 1 ? " " + (k+1) : "");
          const outcome = !dealer.busy && h.outcome ? h.outcome + (h.paid ? " · " + h.paid + " returned" : "") : "";
          hands.append(row(label, visible, R.totalLabel(visible), j === mine ? "own" : "guest", active, outcome));
        }
      });
      const phase = s.phase === "bets" ? p?.wager ? p.wager + " chips wagered" : mine >= 0 ? "Place your wager" : "Open for bets"
        : dealer.busy ? "Dealer handling cards" : s.phase === "dealer" ? "Dealer plays" : s.phase === "result" ? "Round complete" : s.turn === mine ? (p.hands.length > 1 ? "Your turn · Hand " + (s.part+1) + " of " + p.hands.length : "Your turn") : (s.seats[s.turn]?.name || "Ooga") + " plays";
      const notice = (p ? "" : "Watching · ") + phase;
      if (status.textContent !== notice) status.textContent = notice;
      panel.querySelector('[data-bj="view"]').textContent = mode === "first" ? "Table view" : "First person";
      panel.querySelector('[data-bj="leave"]').textContent = p ? "Stand up" : "Walk the floor";
    };
    const pose = () => {
      if (mine < 0 || table < 0) return false;
      const t = places[table], s = F.seats[mine], r = avatar.root;
      r.position.x = t.x + s.x - s.nx*.08; r.position.z = t.z + s.z - s.nz*.08; r.position.y = PM.sitY(avatar.traits.height);
      r.rotation.y = s.yaw; PM.sitPose(avatar); models[table].dealer.poseSignal(avatar,mine); return true;
    };
    const setGlance = n => {
      if (mine < 0 || mode !== "first") return;
      glance = n === glance ? 0 : n;
      paint();
    };
    const view = dt => {
      if (table < 0) return;
      // The crew has just updated the walking rig. Seat it before reading the eye or publishing its position.
      if (mine >= 0) pose();
      const t = places[table], c = camera.position, aim = camera.target;
      camera.up = null; camera.orthoMix = 0;
      if (mine >= 0 && mode === "first") {
        // The walking pilot is paused at a table. The pad has already applied stick swap, dead zone and inversion.
        const pad = BL.gamepad;
        if (pad.context === "poker" && (pad.state.rx || pad.state.ry)) {
          if (glance) setGlance(0);
          const gain = dt * pad.feel.look;
          yaw -= pad.state.rx * BL.pilot.YAW_RATE * gain;
          pitch = BL.math.clamp(pitch + pad.state.ry * BL.pilot.PITCH_RATE * gain, -.65, .65);
        }
        const s = F.seats[mine], eye = avatar.root.position;
        c.x = eye.x - .22*s.nx; c.z = eye.z - .22*s.nz; c.y = eye.y + avatar.traits.height*.87;
        // Keep the shuffle in the exposed part of the screen at every seat, including the ends of the arc.
        const portrait = portraitTray.matches, sideTray = !portrait && innerWidth <= 1050;
        const aspect = innerWidth / Math.max(1, innerHeight);
        camera.fov = Math.max(1.08, pilot.eyeFov(), portrait ? Math.min(1.5, 2 * Math.atan(.34 / aspect)) : 0);
        const dx = t.x - c.x, dz = t.z + (portrait || sideTray ? -.38 : models[table].agent.root.position.z) - c.z;
        const inset = sideTray ? Math.atan(.35 * aspect * Math.tan(camera.fov / 2)) : 0;
        const heading = Math.atan2(dx, dz) + inset + yaw;
        const focusY = F.FELT_Y + (sideTray ? .48 : 0);
        const tilt = (portrait || sideTray ? Math.atan2(focusY - c.y, Math.hypot(dx, dz)) : -.08) + pitch;
        let dyaw = 0, dpitch = 0;
        if (glance) {
          const state = current(), part = state?.turn === mine ? state.part : 0;
          const card = models[table].dealer.glanceAt(glance === 1 ? 1+mine*2+part : 0);
          const dx = t.x + (card ? card.x : glance === 1 ? s.cardX : -.09) - c.x;
          const dz = t.z + (card ? card.z : glance === 1 ? s.cardZ : -.38) - c.z;
          const turn = Math.atan2(dx,dz) - heading;
          dyaw = Math.atan2(Math.sin(turn),Math.cos(turn));
          dpitch = Math.atan2((card?.y ?? .808)-c.y,Math.hypot(dx,dz)) - tilt;
        }
        const blend = calm() ? 1 : 1 - Math.exp(-14*dt);
        const delta = dyaw-glanceYaw;
        glanceYaw += Math.atan2(Math.sin(delta),Math.cos(delta))*blend;
        glancePitch += (dpitch-glancePitch)*blend;
        if (!glance && Math.abs(Math.sin(glanceYaw/2)) < .0001) glanceYaw = 0;
        if (!glance && Math.abs(glancePitch) < .0001) glancePitch = 0;
        aim.x = c.x + Math.sin(heading+glanceYaw); aim.z = c.z + Math.cos(heading+glanceYaw);
        aim.y = c.y + Math.tan(tilt+glancePitch);
      } else {
        const angle = yaw;
        c.x = t.x + 4.5*Math.sin(angle); c.z = t.z + 4.5*Math.cos(angle);
        c.y = (mode === "2d" ? 7 : 3.2) + pitch; aim.x = t.x; aim.y = .8; aim.z = t.z; camera.fov = 1.04;
      }
    };
    const send = msg => {
      if (busy || !link?.send(msg)) return false;
      busy = true; paint(); return true;
    };
    const movedSeat = () => { hud.toast("The seating changed. Choose another open chair."); };
    const sit = (j, check = null) => {
      if (table < 0 || mine >= 0 || j < 0 || j >= R.SEATS) return;
      if (check && !R.fits(current().seats,j,check.friend,check.pair)) { movedSeat(); return; }
      if (link && !account) {
        const i = table;
        close(); open(i, j); return;
      }
      if (pilot.player !== avatar) { pilot.possess(avatar); if (pilot.player !== avatar) return; pilot.setActive(false); }
      if (link) { checkingSeat = send({ t: "sit", seat: j, ...check }); return; }
      if (!rules[table].state.seats[j]) resetDemo(table);
      if (!rules[table].join(j, avatar.traits.name, false, Math.max(R.BUY, saved()))) { hud.toast("That chair is occupied."); return; }
      mine = j; pose(); save(rules[table].state.seats[j].stack); sync(table);
    };
    const award = (i, s) => {
      sound("chip");
      for (let j = 0; j < s.seats.length; j++) {
        const player = s.seats[j];
        if (!player || player.bot) continue;
        const profit = player.hands.reduce((total, h) => total + h.paid - h.bet, 0);
        if (profit > 0) won(i, player.name, profit, j === mine);
      }
    };
    const wins = (i, s, before) => {
      if (!before || before.phase === "result" || s.phase !== "result" || table !== i) return;
      if (models[i].dealer.busy) pendingWin = s;
      else award(i, s);
    };
    const sync = (i, checkpoint = false) => {
      const before = views[i];
      views[i] = rules[i].snapshot(); revisions[i] = views[i].version;
      models[i].sync(views[i], checkpoint || (calm() ? "calm" : false)); directoryAt(i);
      if (i === table && !link) wins(i, views[i], before);
      if (i === table) { if (mine >= 0 && !link) save(views[i].seats[mine].stack); paint(); }
    };
    const open = (i, chair=-1, check=null) => {
      if (table >= 0 || !allowed() || !places[i]) return false;
      if (!BL.net.state.me && !secure && !(offered() && chair < 0)) { hud.toast("Secure shuffling is unavailable in this browser."); return false; }
      if (BL.net.state.me && !BL.gameNet.offers("blackjack")) { hud.toast("Live blackjack is unavailable on this server."); return false; }
      editAmount(false); recap.hidden = true; recap.open = false; settled = null; displayedRound = -1;
      menu.querySelector(".bj-rules").open = false;
      stopRail(); notifiedRound = notifiedPart = -1; table = i; request = chair; seatCheck = check; checkingSeat = false; glance = glanceYaw = glancePitch = 0; account = presence(); mode = BL.pokerSeated.savedView(); yaw = pitch = 0;
      const token = ++epoch;
      prompt.hidden = true; nearby = -1; showOptions(false); panel.hidden = false; hud.tooltip.hide(); hud.setPanelsHidden(true);
      pilot.controls.reset(); pilot.setActive(false); BL.net.setPokerVoice(BL.pokerRules.TABLES+i); seatedAudio(true);
      if (account || offered() && summaries[i] && chair < 0) {
        link = BL.gameNet.open("blackjack", "blackjack-" + (i+1), { keep: () => mine >= 0, state: m => {
          if (dead || !m.s?.game) return;
          if (token !== epoch) {
            const old = departures.get(token);
            if (!old) return;
            if (m.s.seat < 0 && !m.s.pending) { departures.delete(token); old.close(); cashReturned(); }
            else if (m.s.seat >= 0 && !m.s.leaving) old.send({ t: "leave" });
            return;
          }
          const previous = live; live = m.s; busy = false; mine = live.seat; pose();
          models[i].sync(live.game, document.hidden || !previous || previous.game.version > live.game.version || (calm() ? "calm" : false));
          directoryAt(i);
          if (checkingSeat) {
            checkingSeat = false;
            if (mine < 0 && !live.pending) movedSeat();
          }
          wins(i, live.game, previous?.game);
          if (request >= 0) { const j = request; request = -1; if (mine < 0) { if (live.game.seats[j]) movedSeat(); else sit(j,seatCheck); } }
          paint();
        } });
      } else {
        // The host of a practice table sits down before its first wager. Discard the old bots-only exhibition.
        if (chair >= 0 && !rules[i].state.seats[chair]) {
          sit(chair,check);
        }
      }
      paint(); panel.focus({preventScroll:true}); return true;
    };
    const resetDemo = i => {
      const t = R.create();
      for (const j of [1,5]) t.join(j, rules[i].state.seats[j]?.name || "Ooga", true, R.BUY);
      rules[i] = t; sync(i, true);
    };
    const close = () => {
      if (table < 0 || closing) return;
      closing = true; const token = epoch++;
      const i = table, j = mine;
      if (link) {
        if ((j >= 0 || busy || live?.pending) && account === presence() && !link.refused) {
          departures.set(token, link); link.send({ t: "leave" });
        } else link.close();
      }
      else if (j >= 0) {
        const t = rules[i];
        while (!t.leave(j)) {
          if (t.state.turn === j) t.act(j, "stand", t.state.due, false);
          else t.step(t.state.due);
          save(t.state.seats[j].stack);
        }
      }
      if (j >= 0) {
        const p = places[i], s = F.seats[j];
        PM.nearestClear(p.x+s.x+s.nx*1.35, p.z+s.z+s.nz*1.35, avatar, clear);
        Object.assign(avatar.root.position, { x: clear.x, y: avatar.baseY, z: clear.z });
        if (avatar.blackjackSign) { BL.pokerTells.settle(avatar); avatar.blackjackSign = false; }
        PM.standPose(avatar);
      }
      const wasLive = !!link; pendingWin = null; glance = glanceYaw = glancePitch = 0; checkingSeat = false;
      link = live = null; busy = false; table = mine = request = -1; closing = false; lastLink = "";
      panel.hidden = true; hud.setPanelsHidden(false); BL.net.setPokerVoice(null); seatedAudio(false);
      pilot.controls.reset(); pilot.setActive(true); sync(i, wasLive); balanceChanged();
    };
    const command = a => {
      const s = current(); if (!s || mine < 0 || models[table].dealer.busy) return;
      const n = wager.valueAsNumber, at = clock;
      if (a === "bet" && (!Number.isInteger(n) || n < R.MIN || n > R.MAX || n%2 || n > s.seats[mine].stack + s.seats[mine].wager)) { hud.toast("Choose an even wager from 2 to 1,000 within your stack."); return; }
      if (a === "bet") editAmount(false);
      if (link) { send(a === "bet" ? { t: a, n, v: s.version, round: s.round } : a === "refill" ? { t: a } : { t: "act", a, v: s.version }); return; }
      const t = rules[table];
      if (a === "refill" && t.state.phase === "bets" && !t.state.seats[mine].wager) t.credit(mine, Math.max(0, R.BUY - t.state.seats[mine].stack));
      else if (a === "bet") { if (t.bet(mine, n, at)) t.botsBet(at); }
      else t.act(mine, a, at);
      sync(table);
    };
    const shortcuts = { h: "hit", s: "stand", d: "double", p: "split" };
    const submitAmount = e => {
      if (e.key !== "Enter" || e.isComposing || wagerBox.hidden) return;
      e.preventDefault();
      if (!confirmBet.disabled) { wager.blur(); command("bet"); }
    };
    wager.addEventListener("keydown", submitAmount);
    const key = e => {
      if (e.key.toLowerCase() === "g" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== wager && mine >= 0 && mode === "first") {
        e.preventDefault(); setGlance((glance+1)%3); return true;
      }
      if (e.key === "Escape" && glance) { e.preventDefault(); setGlance(0); return true; }
      if (e.key === "Escape") { e.preventDefault(); close(); return true; }
      const s = current(), move = shortcuts[e.key.toLowerCase()];
      if (move && !busy && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== wager &&
          mine >= 0 && s?.turn === mine && s.actions.includes(move)) { e.preventDefault(); command(move); }
      return true;
    };
    const click = e => {
      if (e.target.closest("[data-bj-custom]")) { editAmount(limit.hidden); return; }
      const preset = e.target.closest("[data-chips]");
      if (preset && !preset.disabled) { wager.value = preset.dataset.chips; editAmount(false); showAmount(); return; }
      const b = e.target.closest("[data-bj]"); if (!b || b.disabled) return;
      const a = b.dataset.bj, i = Number(b.dataset.index);
      if (a === "options") { showFeedback(); showOptions(menu.hidden); return; }
      if (a === "sound") { tableAudio.toggleTableSounds(); showFeedback(); return; }
      if (a === "pulse") {
        pulse = !pulse;
        try { localStorage.setItem(pulseKey, pulse ? "1" : "0"); } catch {}
        showFeedback(); return;
      }
      if (b.closest(".bj-menu")) { showOptions(false); options.focus(); }
      if (a === "watch" || a === "sit") approach(a === "sit");
      else if (a === "seat") sit(i);
      else if (a === "leave") close();
      else if (a === "own-cards" || a === "upcard" || a === "free-look") setGlance(a === "own-cards" ? 1 : a === "upcard" ? 2 : 0);
      else if (a === "view") { glance = glanceYaw = glancePitch = 0; mode = mode === "first" ? "2d" : "first"; BL.pokerSeated.saveView(mode); paint(); }
      else command(a);
    };
    for (const el of [panel,prompt]) el.addEventListener("click", click);
    const sitPrompt = prompt.querySelector('[data-bj="sit"]');
    const approach = sitDown => nearby >= 0 && (!sitDown || !sitPrompt.hidden) && open(Math.floor(nearby / R.SEATS), sitDown ? nearby % R.SEATS : -1);
    const step = (dt, canWalk, elapsed, compact) => {
      clock += dt*1000;
      if (table >= 0 && account !== presence()) close();
      followFloor();
      for (const [token, old] of departures) if (old.refused) { departures.delete(token); old.close(); cashReturned(); }
      const p = avatar.root.position, next = canWalk && table < 0 ? nearChair(places,p.x,p.z,avatar.bodyRadius+.94) : -1;
      if (next !== nearby) {
        nearby = next; prompt.hidden = next < 0;
        if (next >= 0) prompt.querySelector("p").textContent = "Blackjack " + (Math.floor(next/R.SEATS)+1) +
          " · Seat " + (next%R.SEATS+1) + " · " + R.MIN + "-chip minimum";
      }
      if (next >= 0) {
        const i = Math.floor(next/R.SEATS), seats = (railAt === i && railView || summaries[i] || views[i]).seats;
        const taken = !!seats[next%R.SEATS];
        if (sitPrompt.hidden !== taken) sitPrompt.hidden = taken;
      }
      for (let i = 0; i < R.TABLES; i++) {
        const dealer = models[i].dealer, changed = dealer.changed, cards = dealer.cards, riffles = dealer.riffles;
        const distance2 = (camera.position.x - places[i].x) ** 2 + (camera.position.z - places[i].z) ** 2;
        const focused = i === table || i === railAt;
        models[i].chipDetail(compact && !focused && distance2 > 14*14);
        const advance = dealerStep(BL.pokerRules.TABLES + i, dt, elapsed, distance2, focused);
        if (advance) dealer.update(advance, !focused && distance2 > 25 * 25);
        if (i === table) {
          if (dealer.cards !== cards) sound("card");
          if (dealer.riffles !== riffles) sound("riffle");
          if (changed !== dealer.changed) paint();
          if (pendingWin && !dealer.busy) {
            const result = pendingWin; pendingWin = null; award(i, result);
          }
        }
        if (!secure || link && i === table || summaries[i] && i !== table) continue;
        const t = rules[i];
        if (table !== i && Math.abs(p.x-places[i].x) + Math.abs(p.z-places[i].z) > 30) continue;
        if (t.state.phase === "bets" && !t.state.due && (table !== i || mine < 0)) t.botsBet(clock);
        t.step(clock);
        if (t.state.version !== revisions[i]) sync(i);
      }
      if (table >= 0) {
        const s = current();
        const dealer = models[table].dealer;
        if (mine >= 0 && s?.turn === mine && s.phase === "players" && !dealer.busy && dealer.invited(s) &&
            (!link || link.state === "live" && !live.pending && !live.leaving) &&
            (notifiedRound !== s.round || notifiedPart !== s.part)) {
          notifiedRound = s.round; notifiedPart = s.part;
          if (!document.hidden) {
            tableAudio.dealerTurnSound();
            if (pulse) BL.gamepad.rumble(.12, .24, 85);
          }
        }
        if (!dealer.busy && s?.due && (s.phase === "bets" || s.phase === "players")) {
          const secs = Math.max(0, Math.ceil((s.due - (link ? link.serverNow() : clock))/1000));
          if (secs !== shownSeconds) { timer.textContent = secs + "s"; shownSeconds = secs; }
        }
      }
      if (link && link.state !== lastLink) { lastLink = link.state; if (lastLink !== "live") busy = false; paint(); }
      if (!document.hidden && Date.now() >= lastPoll && offered() && !polling) {
        lastPoll = Date.now() + 20000; poll();
      }
    };
    const poll = async () => {
      polling = true;
      const who = presence();
      try {
        const res = await fetch("/api/games/blackjack" + (who ? "?seating=1" : ""));
        if (!res.ok) throw new Error("directory unavailable");
        const data = await res.json(); if (dead || who !== presence() || !data.venues || !offered()) return;
        for (let i = 0; i < R.TABLES; i++) {
          const state = data.venues["blackjack-" + (i+1)];
          const wasHosted = !!summaries[i]; lobby[i] = state || null;
          summaries[i] = state?.seats?.some(s => s && !s.bot) ? state : null;
          if (i !== table && (i !== railAt || !summaries[i]) && (summaries[i] || wasHosted)) models[i].sync(summaries[i] || views[i], true);
          directoryAt(i);
        }
      } catch {
        if (!dead && who === presence()) for (let i=0;i<R.TABLES;i++) { lobby[i] = null; directoryAt(i); }
      } finally { polling = false; }
    };
    const remotePose = (cave,rec) => {
      const chair = nearChair(places,rec.x,rec.z,.3);
      if (chair < 0 || !cave.root.visible) return false;
      const i = Math.floor(chair/R.SEATS), j = chair % R.SEATS;
      masks[i] |= 1 << j; PM.sitPose(cave); models[i].dealer.poseSignal(cave,j); return true;
    };
    const figures = () => {
      for (let i=0;i<R.TABLES;i++) models[i].figures(table === i ? mine : -1, masks[i]);
      masks.fill(0);
    };
    const inPlay = () => {
      const s = current(), p = s?.seats[mine];
      if (!p) return 0;
      return p.stack + p.wager + (s.phase === "players" || s.phase === "dealer" ? p.hands.reduce((sum, h) => sum + h.bet, 0) : 0);
    };
    const skipped = () => {
      if (link && live) { models[table].sync(live.game, true); paint(); }
      if (railAt >= 0 && railView) models[railAt].sync(railView, true);
    };
    return { open, close, step, skipped, pose, remotePose, figures, view, approach, inPlay, key,
      get rest() { return link ? live?.rest ?? -1 : 0; }, get afar() { return live?.afar || 0; }, get given() { return live?.given ?? -1; }, get active() { return table >= 0; }, get seat() { return mine; }, get nearby() { return nearby; },
      accountChanged() { if (table >= 0 && account !== presence()) close(); if (directoryAccount !== presence()) {
        stopRail(); directoryAccount = presence(); lobby.length = 0; summaries.length = 0; lastPoll = 0;
        for (let i=0;i<R.TABLES;i++) directoryAt(i);
      } },
      orbit(dx, dy) {
        if (glance) setGlance(0);
        yaw -= dx*.004;
        pitch = BL.math.clamp(pitch + (mine >= 0 && mode === "first" ? -dy : dy)*.004, -.65, .65);
      },
      dispose() { stopRail(); close(); dead = true; for (const old of departures.values()) old.close(); departures.clear(); directory.dispose(); endEdit(); wager.removeEventListener("input",showAmount); wager.removeEventListener("keydown",submitAmount);
        wager.removeEventListener("focus",startEdit); wager.removeEventListener("blur",endEdit); prompt.hidden = panel.hidden = true; for (const el of [panel,prompt]) el.removeEventListener("click", click); } };
  };
  BL.blackjackTable = { create, nearChair };
})();
