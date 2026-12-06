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
  const create = ({ takeInvite, dealerStep, tableAudio, models, avatar, pilot, hud, camera, allowed, saved, save, sound, seatedAudio, balanceChanged, cashReturned, won, calm }) => {
    const PM = BL.pokerModels, places = PM.BLACKJACK, rules = places.map(() => R.create());
    const views = [], summaries = [], lobby = [], masks = new Uint8Array(R.TABLES), revisions = new Int32Array(R.TABLES).fill(-1);
    const panel = document.getElementById("blackjack-panel"), prompt = document.getElementById("blackjack-approach"), list = document.getElementById("blackjack-list");
    const rulesDialog = document.getElementById("blackjack-rules"), optionsDialog = document.getElementById("blackjack-options");
    const status = panel.querySelector("[data-bj-status]"), note = panel.querySelector("[data-bj-note]"), actions = panel.querySelector(".poker-seated-actions");
    const pick = panel.querySelector("[data-bj-seats]"), size = panel.querySelector(".poker-seated-size"), moves = panel.querySelector("[data-bj-moves]");
    const slider = panel.querySelector("[data-bj-slider]"), typed = size.querySelector('[type="text"]'), sizes = [...size.querySelectorAll("[data-bj-size]")];
    const confirmBet = moves.querySelector('[data-bj="bet"]'), refill = panel.querySelector('[data-bj="refill"]');
    const portraitTray = window.matchMedia("(max-width: 700px) and (orientation: portrait)");
    const say = n => n.toLocaleString("en-US");
    // The panel's height, for the rows over it to stand clear (style.css, as the poker seat's own).
    const measure = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (actions.offsetHeight) document.documentElement.style.setProperty("--poker-actions-h", actions.offsetHeight + "px"); }) : null;
    measure?.observe(actions);
    let table = -1, mine = -1, nearby = -1, link = null, live = null, request = -1, busy = false, mode = "first", yaw = 0, pitch = 0;
    let lastLink = "", account = "", closing = false, clock = 0, lastPoll = 0, polling = false, epoch = 0, dead = false;
    let directoryAccount = "", seatCheck = null, checkingSeat = false, glance = 0, glanceYaw = 0, glancePitch = 0;
    const receipt = panel.querySelector("[data-bj-signal]"), option = key => optionsDialog.querySelector('[data-bj="' + key + '"]');
    const pulseKey = "ooga-blackjack-turn-vibration";
    let pulse = false, notifiedRound = -1, notifiedPart = -1;
    try { pulse = localStorage.getItem(pulseKey) === "1"; } catch {}
    const inviteBox = optionsDialog.querySelector("[data-bj-invite]"), invitePeer = inviteBox.querySelector("select");
    const offeredSeat = () => {
      if (mine < 0 || !live?.game || !link || live.leaving) return -1;
      return [mine - 1, mine + 1].find(j => R.fits(live.game.seats, j)) ?? -1;
    };
    const inviteOptions = () => {
      inviteBox.hidden = !link || !account || mine < 0;
      if (inviteBox.hidden) return;
      const was = invitePeer.value, choice = offeredSeat();
      let count = 0;
      for (const peer of BL.net.remotes.values()) {
        if (live?.game?.seats.some(p => p?.login && p.login === peer.login)) continue;
        const id = String(peer.id), label = peer.display || peer.login, old = invitePeer.options[count++];
        if (!old) invitePeer.add(new Option(label, id));
        else if (old.value !== id || old.text !== label) { old.value = id; old.text = label; }
      }
      while (invitePeer.length > count) invitePeer.remove(invitePeer.length - 1);
      if ([...invitePeer.options].some(o => o.value === was)) invitePeer.value = was;
      option("invite").disabled = choice < 0 || !invitePeer.value;
      inviteBox.querySelector("p").textContent = choice < 0 ? "Both neighbouring chairs are occupied." : !invitePeer.value ? "No friends available in this room." :
        "Seat " + (choice + 1) + " beside you · " + live.game.rules.min + "-chip minimum";
    };
    const seatOffer = panel.querySelector(".bj-invited-seat");
    let invitation = null, waitingInvite = null;
    const chairAvailable = () => {
      const s = live?.game, i = invitation;
      return !!i && i.table === table && !!s && R.fits(s.seats, i.seat, i.friend) &&
        s.seats.some(p => p?.person === i.friend && p.login === i.from);
    };
    const paintChair = () => {
      seatOffer.hidden = !invitation || mine >= 0 || !live?.game;
      const available = !seatOffer.hidden && chairAvailable();
      if (table >= 0) models[table].markChair(available ? invitation.seat : -1);
      if (seatOffer.hidden) return;
      const b = seatOffer.querySelector("button"); b.hidden = !available; b.disabled = busy || checkingSeat;
      text(seatOffer.querySelector("span"), available ? "Seat " + (invitation.seat + 1) + " beside " + invitation.name + " · " + live.game.rules.min + "-chip minimum" : "That chair is no longer available beside " + invitation.name + ".");
    };
    const unsubInviteRoster = BL.net.subscribeRoster(() => { if (optionsDialog.open) inviteOptions(); });
    const showOptions = () => {
      inviteOptions();
      const set = currentSetup(), r = current()?.rules;
      for (const b of optionsDialog.querySelectorAll("[data-bj-view]")) b.setAttribute("aria-pressed", String(b.dataset.bjView === (mode === "first" ? "first" : "2d")));
      optionsDialog.querySelector("[data-bj-glances]").disabled = mine < 0 || mode !== "first";
      option("own-cards").setAttribute("aria-pressed", String(glance === 1)); option("upcard").setAttribute("aria-pressed", String(glance === 2));
      option("pulse").setAttribute("aria-pressed", String(pulse)); option("sound").setAttribute("aria-pressed", String(tableAudio.tableSounds));
      option("rules-open").disabled = mine < 0 || !set?.host;
      optionsDialog.querySelector("[data-bj-facts]").textContent = r ? "Bets " + say(r.min) + " to " + say(r.max) + " · " + r.act + "s to act · " + r.pace + "s between hands" : "";
    };
    // The set-up dialog, poker's own: what the host is choosing (`draft`), and whether the table opens on it (`first`).
    const draft = { ...R.DEFAULTS, bots: 2 }, rulePicks = [...rulesDialog.querySelectorAll("[data-bj-rule]")], botCount = rulesDialog.querySelector("output");
    const botSteps = rulesDialog.querySelectorAll("[data-bj-bots]"), rulesNote = rulesDialog.querySelector(".poker-rules-note");
    let first = false, chosen = false;
    const showRules = () => {
      for (const b of rulePicks) b.setAttribute("aria-pressed", String(Number(b.value) === draft[b.dataset.bjRule]));
      botCount.textContent = String(draft.bots);
      botSteps[0].disabled = draft.bots <= 0; botSteps[1].disabled = draft.bots >= R.BOTS_MAX;
      const have = purse();
      rulesNote.textContent = !first ? "Changes start with the next hand. Players already seated keep their chips."
        : (have > 0 ? "You sit with " + say(Math.min(have, draft.stack)) + " of your " + say(have) + " chips. " : "") +
          (currentSetup()?.waiting ? "Another player is waiting: start within a minute, or they set the table up." : "Everyone plays the dealer, not each other.");
    };
    const openRules = on => {
      const { min, max, stack, act, pace, bots } = on ? lastRules || currentSetup() : currentSetup();
      Object.assign(draft, { min, max, stack, act, pace, bots }); first = on;
      rulesDialog.querySelector('[data-bj="rules-done"]').textContent = on ? "Start game" : "Play with these rules";
      rulesDialog.querySelector('[data-bj="rules-cancel"]').textContent = on ? "Stand up" : "Cancel";
      rulesDialog.querySelector("#blackjack-rules-detail").textContent = on ? "You host this table. Choose its rules to start the game." : "You host this table. Changes start with the next hand.";
      showRules();
      if (!rulesDialog.open) rulesDialog.showModal();
    };
    const leaveRules = () => { rulesDialog.close(); if (first) close(); };
    const cancelRules = e => { e.preventDefault(); leaveRules(); };
    const startRules = () => {
      rulesDialog.close(); lastRules = { ...draft };
      if (link) { chosen = first; send({ t: "setup", ...draft }); return; }
      const t = rules[table], set = practice;
      if (!t.setRules(draft)) { set.next = { ...draft }; hud.toast("Your rules start with the next hand."); return; }
      set.bots = t.setBots(draft.bots, botName(table));
      if (set.awaiting) { set.awaiting = false; topUp(); }
      sync(table);
    };
    // A practice table's set-up and the visitor's chips off it; `lastRules`, what they last chose, opens the next table's.
    let practice = null, practiceRest = 0, lastRules = null, held = null;
    const currentSetup = () => link ? live?.setup : practice && { host: true, ...practice, ...rules[table].state.rules };
    const inHand = p => p.stack + R.staked(p);
    const purse = () => {
      if (link) return live?.purse ?? -1;
      const p = views[table]?.seats[mine];
      return p && practice ? practiceRest + Math.max(0, R.BUY - practiceRest - inHand(p)) : -1;
    };
    const topUp = () => {
      const t = rules[table], p = t.state.seats[mine], want = Math.max(0, t.state.rules.stack - inHand(p)), got = Math.min(want, purse());
      practiceRest = Math.max(0, practiceRest - got); t.credit(mine, got);
    };
    const botName = i => j => names[(i*2+j) % names.length]?.name || "Ooga";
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
    const timer = panel.querySelector("[data-bj-clock]"), timerBar = timer.querySelector("i"), timerNum = timer.querySelector("b");
    let shownSeconds = -1, shownDue = 0, span = 1, pendingWin = null;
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
      rules[i].setBots(2, botName(i));
      views[i] = rules[i].snapshot(); models[i].sync(views[i], true); directoryAt(i);
    }
    const current = () => link ? live?.game : views[table];
    const SUITS = ["♣","♦","♥","♠"], RANKS = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"];
    // One card's place, drawn as the poker seat draws them: none yet (undefined), face down (null) or its face.
    const fill = (slot, c) => {
      const key = c === undefined ? "" : String(c);
      if (slot.dataset.key === key) return;
      slot.dataset.key = key; slot.replaceChildren();
      delete slot.dataset.rank; delete slot.dataset.suit; delete slot.dataset.red;
      slot.toggleAttribute("data-empty", c === undefined);
      if (c === undefined) { slot.removeAttribute("role"); slot.removeAttribute("aria-label"); return; }
      slot.setAttribute("role","img"); slot.setAttribute("aria-label",BL.pokerCards.label(c));
      if (c === null) { slot.append(BL.pokerCards.svg(null)); return; }
      slot.dataset.rank = RANKS[c%13]; slot.dataset.suit = SUITS[Math.floor(c/13)]; slot.dataset.red = String(c >= 13 && c < 39);
    };
    const cardRow = (box, cards, least) => {
      while (box.children.length < Math.max(least, cards.length)) { const n = document.createElement("span"); n.className = "poker-seated-card"; box.append(n); }
      for (let k = 0; k < box.children.length; k++) { const n = box.children[k], out = k >= Math.max(least, cards.length); if (n.hidden !== out) n.hidden = out; fill(n, out ? undefined : cards[k]); }
    };
    const total = (cards, done) => { const up = cards.filter(c => c !== null); return !up.length ? "" : done ? String(R.score(up)) : R.totalLabel(up); };
    const boards = {}; for (const el of panel.querySelectorAll("[data-bj-hand]")) boards[el.dataset.bjHand] = { el, name: el.querySelector("span"), total: el.querySelector(".bj-total"), five: el.querySelector(".poker-players-five") };
    const decision = panel.querySelector(".bj-decision"), handTitle = decision.querySelector("[data-bj-active-hand]");
    const handCards = decision.querySelector("[data-bj-active-cards]"), otherHands = decision.querySelector("[data-bj-other-hands]");
    const upcard = decision.querySelector("[data-bj-dealer-card]"), activeTotal = decision.querySelector("[data-bj-active-total]");
    const cardName = c => RANKS[c % 13] + SUITS[Math.floor(c / 13)];
    const showDecision = (s, p, dealer) => {
      decision.hidden = !p || s.phase !== "players" || s.turn !== mine || !p.hands[s.part];
      if (decision.hidden) return;
      const k = s.part, h = p.hands[k], cards = dealer.shown(1 + mine * R.HANDS + k).filter(Number.isInteger);
      const house = dealer.shown(0)[0];
      text(upcard, "Dealer " + (Number.isInteger(house) ? cardName(house) : "…"));
      const title = p.hands.length === 1 ? "Your hand" : "Hand " + (k + 1) + " of " + p.hands.length;
      text(handTitle, title + " · " + say(h.bet) + " chips");
      const key = cards.join(",");
      if (handCards.dataset.cards !== key) {
        handCards.dataset.cards = key;
        handCards.replaceChildren(...cards.map(c => {
          const face = document.createElement("span"); face.textContent = cardName(c);
          face.dataset.red = String(c >= 13 && c < 39); face.setAttribute("aria-label", BL.pokerCards.label(c)); return face;
        }));
      }
      text(activeTotal, cards.length ? total(cards, h.done) : "Dealing");
      otherHands.hidden = p.hands.length === 1;
      if (otherHands.hidden) return;
      text(otherHands, p.hands.map((other, j) => {
        if (j === k) return "";
        const shown = dealer.shown(1 + mine * R.HANDS + j).filter(Number.isInteger);
        return "H" + (j + 1) + " " + (shown.length ? total(shown, other.done) : "…") + (other.done ? " ✓" : "");
      }).filter(Boolean).join("   "));
    };
    const showBoard = (b, cards, name, active = false, done = false, outcome = "") => {
      cardRow(b.five, cards, 5); b.name.textContent = name; b.el.toggleAttribute("data-turn", active);
      const text = total(cards, done); b.total.textContent = outcome ? text + " · " + outcome : text;
      b.total.setAttribute("aria-label", text ? "Total " + text.replace(" / ", " or ") : "");
    };
    const faces = new Map();
    const face = name => { let cave = faces.get(name); if (!cave) faces.set(name, cave = BL.models.caveman(BL.contributors.traitsFor(name))); return cave; };
    const playerRows = Array.from({ length: R.SEATS }, (_, j) => {
      const li = document.createElement("li"); li.className = "poker-players-row"; li.hidden = true;
      li.innerHTML = '<span class="poker-players-pos"></span><span class="poker-players-pfp" aria-hidden="true"><canvas class="poker-players-face" width="96" height="96"></canvas></span><span class="poker-players-who"><b></b><small></small></span><span class="poker-players-cards"></span><span class="poker-players-chips"><b></b><small></small></span>';
      li.firstChild.textContent = String(j+1);
      return { li, who: li.querySelector(".poker-players-who"), face: li.querySelector("canvas"), name: li.querySelector(".poker-players-who b"), note: li.querySelector(".poker-players-who small"), cards: li.querySelector(".poker-players-cards"),
        stack: li.querySelector(".poker-players-chips b"), bet: li.querySelector(".poker-players-chips small"), key: "" };
    });
    panel.querySelector("[data-bj-rows]").replaceChildren(...playerRows.map(q => q.li));
    // Who is in voice at the table, as at a poker table. Whose own Ooga sits at seat j: their id in the room, 0 the visitor, -1 nobody's.
    const personAt = j => {
      if (j === mine) return 0;
      const login = link && live?.game.seats[j]?.login;
      if (login) for (const rec of BL.net.remotes.values()) if (rec.login === login) return rec.id;
      return -1;
    };
    const marks = BL.pokerSeated.voiceMarks(playerRows, personAt, () => table >= 0);
    let listening = 0;
    const people = i => {
      const seats = (i === table && link ? live?.game : i === railAt && railView || summaries[i])?.seats;
      if (seats) for (let j = 0; j < seats.length; j++) if (seats[j] && !seats[j].bot) return true;
      return false;
    };
    // The players' list folded to the visitor's own row, as it opens on a phone.
    const fold = on => { panel.querySelector(".poker-players").toggleAttribute("data-closed", on); panel.querySelector('[data-bj="fold"]').setAttribute("aria-expanded", String(!on)); };
    const recap = panel.querySelector(".bj-recap");
    let settled = null, displayedRound = -1;
    const showSettlement = () => {
      const player = settled?.seats[mine];
      if (!player?.hands.length || settled.round === displayedRound) return;
      const net = R.paid(player) - R.staked(player);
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
      for (const x of player.extras || []) {
        const item = document.createElement("li");
        item.textContent = x.kind + " · " + x.outcome + " · " + x.bet + " wagered, " + x.paid + " returned";
        list.append(item);
      }
      displayedRound = settled.round; recap.hidden = false;
    };
    // The bet being chosen, kept from round to round, always an even amount the table and the stack allow.
    let amount = R.DEFAULTS.min;
    const limits = () => {
      const s = current(), p = s?.seats[mine];
      // Side bets the stack can no longer cover beside the smallest bet are let go, the last chosen first, so they never keep the visitor from betting.
      if (p) for (let k = sidesOn.length - 1; k >= 0 && inHand(p) - sideStake() < s.rules.min; k--) sidesOn[k] = false;
      const most = p ? Math.min(s.rules.max, inHand(p) - sideStake()) : 0;
      return p && most >= s.rules.min ? { min: s.rules.min, max: most - most % 2, wager: p.wager } : null;
    };
    // The side bets chosen, each the table's minimum while on, kept from round to round.
    const sidesOn = [false, false], sideButtons = [...panel.querySelectorAll("[data-bj-side]")];
    const sideStake = () => sidesOn.filter(Boolean).length * (current()?.rules.min || 0);
    const sideBets = () => sidesOn.map(on => on ? current().rules.min : 0);
    const setAmount = n => { const l = limits(); if (l) amount = BL.math.clamp(Math.round(n / 2) * 2 || 0, l.min, l.max); showAmount(); };
    const showAmount = () => {
      const l = limits(), open = !!l && !size.hidden && current().phase === "bets" && !locked;
      if (l) amount = BL.math.clamp(amount, l.min, l.max);
      for (const el of [slider, typed, ...sizes]) el.disabled = !open;
      const p = current()?.seats[mine], sideable = open && !!p?.extras;
      // (one chosen can always be let go while bets are open)
      sideButtons.forEach((b, k) => { b.disabled = sidesOn[k] ? !(p?.extras && current().phase === "bets" && !locked) : !sideable || inHand(p) < amount + sideStake() + current().rules.min; b.setAttribute("aria-pressed", String(sidesOn[k])); text(b, (k ? "21+3 " : "Perfect Pairs ") + say(current()?.rules.min || 0)); });
      if (l) { slider.min = String(l.min); slider.max = String(l.max); }
      slider.value = String(amount);
      if (document.activeElement !== typed) typed.value = say(amount);
      const placed = !!l && l.wager === amount && sideBets().every((n, k) => n === (p.sides?.[k] || 0)), side = sideStake();
      confirmBet.disabled = !open || placed;
      confirmBet.textContent = placed ? "Bet placed" : (l?.wager ? "Change bet to " : "Bet ") + say(amount) + (side ? " + " + say(side) + " side" : "") + " (B)";
    };
    const viewport = window.visualViewport;
    const fitWager = () => {
      const gap = viewport && document.activeElement === typed ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0;
      panel.style.setProperty("--bj-keyboard", gap + "px");
    };
    const endEdit = () => {
      viewport?.removeEventListener("resize",fitWager); viewport?.removeEventListener("scroll",fitWager);
      panel.style.removeProperty("--bj-keyboard");
    };
    const startEdit = () => {
      viewport?.addEventListener("resize",fitWager); viewport?.addEventListener("scroll",fitWager); fitWager();
    };
    const typeAmount = () => { const n = Number(typed.value.replace(/[^0-9]/g, "")); if (n) setAmount(n); typed.value = say(amount); };
    const slideAmount = () => setAmount(Number(slider.value));
    const blurAmount = () => { endEdit(); typeAmount(); };
    const focusAmount = () => { startEdit(); typed.select(); };
    slider.addEventListener("input", slideAmount); typed.addEventListener("focus", focusAmount); typed.addEventListener("blur", blurAmount);
    let locked = false;
    const text = (el, words) => { if (el.textContent !== words) el.textContent = words; };
    const paintRows = (s, dealer) => {
      s.seats.forEach((seat, j) => {
        const row = playerRows[j];
        if (row.li.hidden !== !seat) row.li.hidden = !seat;
        if (!seat) { row.key = ""; return; }
        const own = j === mine, name = own ? avatar.traits.name : seat.login || seat.name;
        if (row.key !== name) { row.key = name; BL.hud.renderFaceIcon(row.face, own ? avatar : face(name), null, 96); }
        const cards = [], totals = [];
        seat.hands.forEach((h, k) => { const shown = dealer.shown(1 + j*R.HANDS + k); if (shown.length) { cards.push(...shown); totals.push(total(shown, h.done)); } });
        const over = !dealer.busy && s.phase === "result", active = !dealer.busy && s.turn === j;
        const net = R.paid(seat) - R.staked(seat), bet = R.staked(seat);
        text(row.name, own ? "You" : seat.name);
        text(row.note, over && seat.hands.length ? seat.hands.map(h => h.outcome).join(" & ") : active ? "Thinking…" : totals.join(" & "));
        // (the newest three; the total says the rest)
        const seen = cards.slice(-3);
        cardRow(row.cards, seen, 0);
        row.cards.toggleAttribute("data-more", seen.length > 2); row.cards.style.setProperty("--n", String(seen.length));
        text(row.stack, say(seat.stack));
        const pill = over && net > 0 ? "+" + say(net) : bet ? say(bet) : "";
        text(row.bet, pill); row.bet.hidden = !pill;
        for (const [kind, on] of [["yours", own], ["turn", active], ["winner", over && net > 0], ["lost", over && net < 0]]) row.li.classList.toggle(kind, on);
      });
    };
    const paint = () => {
      if (table < 0) return;
      balanceChanged();
      const s = current(), set = currentSetup(), ready = !link || link.state === "live", p = s?.seats[mine];
      const dealer = models[table].dealer;
      for (const el of [panel, rulesDialog, optionsDialog]) text(el.querySelector("[data-bj-name]"), "Blackjack " + (table+1));
      // The host chooses the rules once, as they sit; a table handed on closes the dialog it was open in.
      if (!set?.awaiting) chosen = false;
      const choosing = ready && mine >= 0 && !!set?.host && set.awaiting && !live?.leaving;
      if (choosing && !rulesDialog.open && !chosen) openRules(true);
      else if (rulesDialog.open && first && !choosing) { rulesDialog.close(); if (mine >= 0 && set?.awaiting) hud.toast("Setting up this table has passed to the next player."); }
      else if (rulesDialog.open) showRules();
      const sign = dealer.acknowledged;
      receipt.hidden = !sign || !s || s.phase === "bets";
      text(receipt, receipt.hidden ? "" : (s.seats[sign.seat]?.name || "Ooga") + (sign.action === "hit" ? " taps for a hit." : " waves to stand.") + " Dealer acknowledges.");
      locked = dealer.busy || busy || !!live?.pending || !!live?.leaving || !ready || !!set?.awaiting;
      if (p?.hands.length && s.phase === "result") settled = s;
      if (settled && s && (!dealer.busy || s.round !== settled.round || s.phase === "bets")) showSettlement();
      const betting = !p || s.phase === "bets";
      moves.hidden = refill.hidden = !p; size.hidden = !p || !betting;
      for (const b of moves.children) {
        const a = b.dataset.bj;
        b.hidden = (a === "bet") !== betting;
        if (a === "bet") continue;
        const legal = may(a);
        b.toggleAttribute("data-legal", legal);
        b.disabled = locked || !legal;
        if (a === "double") text(b, !b.disabled && p?.hands.length > 1 ? "Double +" + say(p.hands[s.part].bet) : "Double (D)");
        if (a === "split" || a === "double") b.setAttribute("aria-label", (a === "split" ? "Split" : "Double") + (b.disabled ? "" : " for " + p.hands[s.part].bet + " more chips"));
      }
      showAmount();
      const bring = purse(), short = !!p && s.phase === "bets" && inHand(p) < s.rules.min;
      refill.disabled = locked || !p || s.phase !== "bets" || !!p.wager || p.stack >= s.rules.stack ||
        // (chips last heard of at another table may be home by now, and a stack too small to bet must always be able to ask: the bank decides)
        bring <= 0 && !(link && (live.afar > 0 || short));
      pick.hidden = !ready || !s || mine >= 0;
      text(panel.querySelector('[data-bj="leave"]'), p ? "Stand up" : "Walk away");
      paintChair(); if (optionsDialog.open) inviteOptions();
      showDecision(s, ready && p, dealer);
      if (!ready || !s) { text(status, "Connecting"); text(note, link?.refused ? "Connection closed: " + link.refused : "Reaching the live table…"); return; }
      text(panel.querySelector("[data-bj-count]"), s.seats.filter(Boolean).length + " seated" + (listening ? " · " + listening + " listening" : ""));
      s.seats.forEach((seat, j) => { if (seatButtons[j].disabled !== !!seat) seatButtons[j].disabled = !!seat; });
      paintRows(s, dealer); marks.paint();
      showBoard(boards.house, dealer.shown(0), "Dealer", false, s.phase === "result");
      const hands = p ? Math.max(1, p.hands.length) : 0, split = hands > 1;
      [boards.own, boards.split, boards.third, boards.fourth].forEach((b, k) => {
        b.el.hidden = k >= hands;
        if (k >= hands) return;
        const h = p.hands[k];
        showBoard(b, h ? dealer.shown(1 + mine*R.HANDS + k) : [], split ? HAND_NAMES[k] : "Your hand", !dealer.busy && s.turn === mine && s.part === k, !!h?.done, !dealer.busy && h?.outcome || "");
      });
      text(status, set?.awaiting ? "Setting up" : s.phase === "bets" ? !p ? "Taking bets" : p.wager ? "Bet placed" : "Place your bet" : dealer.busy ? "Dealing" :
        s.phase === "dealer" ? "Dealer plays" : s.phase === "result" ? "Round over" : s.turn === mine ? "Your turn" : (s.seats[s.turn]?.name || "Ooga") + " plays");
      text(note, live?.leaving ? "You leave when this round ends." : set?.awaiting ? set.host ? "" : "The host is choosing the table's rules." :
        short ? bring > 0 ? "Top up to bet: the minimum here is " + say(s.rules.min) + "." : live?.afar > 0 ? say(live.afar) + " of your chips are at another table. Stand up there, then top up." : "You have no chips left to bet." :
        !p ? "Choose a seat to play." : s.phase === "bets" ? (dealer.shuffling ? "Shuffling a new shoe · bets " : "Bets ") + say(s.rules.min) + " to " + say(s.rules.max) + ", in even amounts" :
        s.turn === mine && !dealer.busy ? (split ? "Playing hand " + (s.part+1) + " of " + hands : s.actions.includes("double") ? "Doubling adds " + say(p.hands[s.part].bet) : "") :
        s.shoe?.last ? "The cut card is out: the dealer shuffles after this hand." : "");
    };
    // `may`: whether the visitor may make move `a` now: a legal action on their own turn.
    const may = a => {
      const s = current(), p = s?.seats[mine];
      if (!p) return false;
      return s.turn === mine && s.actions.includes(a);
    };
    const HAND_NAMES = ["First hand", "Second hand", "Third hand", "Fourth hand"];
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
        if (!rulesDialog.open && !optionsDialog.open && (pad.state.lookX || pad.state.lookY)) {
          if (glance) setGlance(0);
          const gain = dt * pad.feel.look;
          yaw -= pad.state.lookX * BL.pilot.YAW_RATE * gain;
          pitch = BL.math.clamp(pitch + pad.state.lookY * BL.pilot.PITCH_RATE * gain, -.65, .65);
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
        const tilt = (portrait || sideTray ? Math.atan2(focusY - c.y, Math.hypot(dx, dz)) : -.22) + pitch;
        let dyaw = 0, dpitch = 0;
        if (glance) {
          const state = current(), part = state?.turn === mine ? state.part : 0;
          const card = models[table].dealer.glanceAt(glance === 1 ? 1+mine*R.HANDS+part : 0);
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
      resetDemo(table); if (rules[table].state.seats[j]?.bot) rules[table].leave(j);
      if (!rules[table].join(j, avatar.traits.name, false, 0, clock)) { hud.toast("That chair is occupied."); return; }
      // The visitor hosts: chips come to the table once they have chosen its rules.
      practice = { awaiting: true, waiting: false, bots: 2 }; practiceRest = saved();
      mine = j; pose(); sync(table);
    };
    const award = (i, s) => {
      sound("chip");
      for (let j = 0; j < s.seats.length; j++) {
        const player = s.seats[j];
        if (!player || player.bot) continue;
        const profit = R.paid(player) - R.staked(player);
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
      if (practice?.next && i === table && rules[i].setRules(practice.next)) { practice.bots = rules[i].setBots(practice.next.bots, botName(i)); practice.next = null; }
      views[i] = rules[i].snapshot(); revisions[i] = views[i].version;
      models[i].sync(views[i], checkpoint || (calm() ? "calm" : false)); directoryAt(i);
      if (i === table && !link) wins(i, views[i], before);
      if (i === table) { if (mine >= 0 && !link) save(practiceRest + views[i].seats[mine].stack); paint(); }
    };
    const open = (i, chair=-1, check=null) => {
      if (table >= 0) { if (i !== table) hud.toast("Leave your blackjack table first."); return false; }
      if (!allowed() || !places[i]) return false;
      if (!BL.net.state.me && !secure && !(offered() && chair < 0)) { hud.toast("Secure shuffling is unavailable in this browser."); return false; }
      if (BL.net.state.me && !BL.gameNet.offers("blackjack")) { hud.toast("Live blackjack is unavailable on this server."); return false; }
      fold(portraitTray.matches); recap.hidden = true; chosen = false; recap.open = false; settled = null; displayedRound = -1;
      stopRail(); notifiedRound = notifiedPart = -1; table = i; request = chair; seatCheck = check; checkingSeat = false; glance = glanceYaw = glancePitch = 0; account = presence(); mode = BL.pokerSeated.savedView(); yaw = pitch = 0;
      const token = ++epoch;
      prompt.hidden = true; nearby = -1; panel.hidden = false; hud.tooltip.hide();
      pilot.controls.reset(); pilot.setActive(false); seatedAudio(true);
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
          if (request >= 0) { const j = request; request = -1; if (live.leaving) send({ t: "sit", seat: j }); else if (mine < 0) { if (live.game.seats[j]) movedSeat(); else sit(j,seatCheck); } }
          paint();
        } });
      } else {
        // The host of a practice table sits down before its first wager. Discard the old bots-only exhibition.
        if (chair >= 0) {
          sit(chair,check);
        }
      }
      paint(); panel.focus({preventScroll:true}); return true;
    };
    const resetDemo = i => {
      const t = R.create();
      t.setBots(2, botName(i));
      rules[i] = t; sync(i, true);
    };
    const close = () => {
      invitation = null; seatOffer.hidden = true; if (table >= 0) models[table].markChair(-1);
      if (table < 0 || closing) return;
      closing = true; const token = epoch++;
      for (const d of [rulesDialog, optionsDialog]) if (d.open) d.close();
      const i = table, j = mine;
      if (link) {
        if ((j >= 0 || busy || live?.pending) && account === presence() && !link.refused) {
          departures.set(token, link); link.send({ t: "leave" }); held = j >= 0 ? { token, seat: i * R.SEATS + j } : null;
        } else link.close();
      }
      else if (j >= 0) {
        const t = rules[i];
        let left = t.state.seats[j].stack;
        while (!t.leave(j)) {
          if (t.state.turn === j) t.act(j, "stand", t.state.due, false);
          else t.step(t.state.due);
          left = t.state.seats[j].stack;
        }
        save(practiceRest + left); practice = null; practiceRest = 0;
      }
      if (j >= 0) {
        const p = places[i], s = F.seats[j];
        PM.nearestClear(p.x+s.x+s.nx*1.35, p.z+s.z+s.nz*1.35, avatar, clear);
        Object.assign(avatar.root.position, { x: clear.x, y: avatar.baseY, z: clear.z });
        if (avatar.blackjackSign) { BL.pokerTells.settle(avatar); avatar.blackjackSign = false; }
        PM.standPose(avatar);
      }
      const wasLive = !!link; pendingWin = null; glance = glanceYaw = glancePitch = 0; checkingSeat = false;
      link = live = null; busy = false; table = mine = request = -1; faces.clear(); for (const row of playerRows) row.key = ""; closing = false; lastLink = "";
      panel.hidden = true; seatedAudio(false);
      pilot.controls.reset(); pilot.setActive(true); if (!wasLive && j >= 0) resetDemo(i); else sync(i, wasLive); balanceChanged();
    };
    const command = a => {
      const s = current(); if (!s || mine < 0 || models[table].dealer.busy) return;
      const at = clock, n = amount;
      if (a === "bet" && (confirmBet.disabled || s.phase !== "bets") || a === "refill" && refill.disabled) return;
      if (a !== "bet" && a !== "refill" && !may(a)) return;
      if (link) { send(a === "bet" ? { t: a, n, v: s.version, round: s.round, sides: sideBets() } : a === "refill" ? { t: a } : { t: "act", a, v: s.version }); return; }
      const t = rules[table];
      if (a === "refill") topUp();
      else if (a === "bet") { if (t.bet(mine, n, at, sideBets())) t.botsBet(at); }
      else t.act(mine, a, at);
      sync(table);
    };
    const shortcuts = { h: "hit", s: "stand", d: "double", p: "split", r: "surrender" };
    const submitAmount = e => {
      if (e.key !== "Enter" && e.key !== "Escape" || e.isComposing) return;
      e.preventDefault(); e.stopPropagation(); typed.blur();
      if (e.key === "Enter") command("bet");
    };
    typed.addEventListener("keydown", submitAmount);
    const key = e => {
      if (e.key.toLowerCase() === "g" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== typed && mine >= 0 && mode === "first") {
        e.preventDefault(); setGlance((glance+1)%3); return true;
      }
      if (e.key === "Escape" && glance) { e.preventDefault(); setGlance(0); return true; }
      if (e.key === "Escape") { e.preventDefault(); close(); return true; }
      if (e.key.toLowerCase() === "b" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== typed && mine >= 0) { e.preventDefault(); command("bet"); return true; }
      const s = current(), move = shortcuts[e.key.toLowerCase()];
      if (move && !busy && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== typed &&
          mine >= 0 && may(move)) { e.preventDefault(); command(move); }
      return true;
    };
    const click = e => {
      const side = e.target.closest("[data-bj-side]");
      if (side) { if (!side.disabled) { const k = Number(side.dataset.bjSide); sidesOn[k] = !sidesOn[k]; showAmount(); } return; }
      const picked = e.target.closest("[data-bj-size],[data-bj-rule],[data-bj-bots],[data-bj-view]");
      if (picked) {
        const d = picked.dataset, l = limits();
        if (d.bjSize && l) setAmount(d.bjSize === "min" ? l.min : d.bjSize === "max" ? l.max : d.bjSize === "half" ? amount / 2 : amount * 2);
        else if (d.bjRule) {
          draft[d.bjRule] = Number(picked.value);
          showRules();
        } else if (d.bjBots) { draft.bots = BL.math.clamp(draft.bots + Number(d.bjBots), 0, R.BOTS_MAX); showRules(); }
        else if (d.bjView) { glance = glanceYaw = glancePitch = 0; mode = d.bjView; BL.pokerSeated.saveView(mode); showOptions(); paint(); }
        return;
      }
      const voice = e.target.closest("[data-rail-voice]");
      if (voice) { marks.press(voice); return; }
      const b = e.target.closest("[data-bj]"); if (!b || b.disabled) return;
      const a = b.dataset.bj, i = Number(b.dataset.index);
      if (a === "invite") {
        const seat = offeredSeat(), host = live?.game?.seats[mine], to = Number(invitePeer.value);
        if (seat < 0 || !host?.person || !BL.net.remotes.has(to)) { inviteOptions(); return; }
        if (BL.net.inviteChair(to, table, seat, host.person, live.game.rules.min)) optionsDialog.close();
        else hud.toast("Reconnect to invite a friend.");
        return;
      }
      if (a === "accept-chair") {
        if (chairAvailable()) sit(invitation.seat, { open: true, friend: invitation.friend, pair: false });
        else paintChair();
        return;
      }
      if (a === "options") { showOptions(); optionsDialog.showModal(); return; }
      if (a === "options-done") { optionsDialog.close(); return; }
      if (a === "rules-open") { optionsDialog.close(); openRules(false); return; }
      if (a === "rules-done") { startRules(); return; }
      if (a === "rules-cancel") { leaveRules(); return; }
      if (a === "fold") {
        fold(!b.closest(".poker-players").hasAttribute("data-closed")); return;
      }
      if (a === "sound") { tableAudio.toggleTableSounds(); showOptions(); return; }
      if (a === "pulse") {
        pulse = !pulse;
        try { localStorage.setItem(pulseKey, pulse ? "1" : "0"); } catch {}
        showOptions(); return;
      }
      if (a === "watch" || a === "sit") approach(a === "sit");
      else if (a === "seat") sit(i);
      else if (a === "leave") close();
      else if (a === "own-cards" || a === "upcard" || a === "free-look") { setGlance(a === "own-cards" ? 1 : a === "upcard" ? 2 : 0); optionsDialog.close(); }
      else command(a);
    };
    for (const el of [panel,prompt,rulesDialog,optionsDialog]) el.addEventListener("click", click);
    rulesDialog.addEventListener("cancel", cancelRules); hud.dismissOutside(optionsDialog, () => optionsDialog.close());
    const sitPrompt = prompt.querySelector('[data-bj="sit"]');
    const approach = sitDown => nearby >= 0 && (!sitDown || !sitPrompt.hidden) && open(Math.floor(nearby / R.SEATS), sitDown ? nearby % R.SEATS : -1);
    const step = (dt, canWalk, elapsed, compact) => {
      const invited = takeInvite?.();
      if (invited) {
        waitingInvite = invited;
        if (mine >= 0 || table >= 0 && table !== invited.table) hud.toast("Your chair invitation will open when you leave this table.");
        else if (table < 0) allowed();
      }
      if (waitingInvite && mine < 0 && (table < 0 || table === waitingInvite.table) && presence() && (table === waitingInvite.table || allowed(true))) {
        const offer = waitingInvite; waitingInvite = null;
        if (table === offer.table || open(offer.table)) { invitation = offer; paintChair(); }
      }
      clock += dt*1000;
      if (table >= 0 && account !== presence()) close();
      followFloor();
      for (const [token, old] of departures) if (old.refused) { departures.delete(token); old.close(); cashReturned(); }
      const p = avatar.root.position, next = canWalk && table < 0 ? nearChair(places,p.x,p.z,avatar.bodyRadius+.94) : -1;
      if (next !== nearby) {
        nearby = next; prompt.hidden = next < 0;
        if (next >= 0) prompt.querySelector("p").textContent = "Blackjack " + (Math.floor(next/R.SEATS)+1) +
          " · Seat " + (next%R.SEATS+1);
      }
      if (next >= 0) {
        const i = Math.floor(next/R.SEATS), seats = (railAt === i && railView || summaries[i] || views[i]).seats;
        // (the visitor's own chair, still held for them, is theirs to sit back down in)
        const own = held?.seat === next && departures.has(held.token) || !!BL.net.state.me && lobby[i]?.seats[next%R.SEATS]?.login === BL.net.state.me.login;
        const taken = !!seats[next%R.SEATS] && !own;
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
        const s = current(), heard = link && mine >= 0 ? BL.net.state.tableListeners : 0;
        if (heard !== listening) { listening = heard; paint(); }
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
        // The clock: the player's turn in green, the rest of the table's in its quieter colours, as at a poker table.
        const due = !dealer.busy && s?.due && (s.phase === "players" || s.phase === "bets" && !(link ? live?.setup : practice)?.awaiting) ? s.due : 0;
        // (a turn's clock runs on past its seconds for the cards still in the air)
        const left = due ? BL.math.clamp(due - (link ? link.serverNow() : clock), 0, s.phase === "players" ? s.rules.act * 1000 : Infinity) : 0, secs = Math.ceil(left/1000);
        if (due !== shownDue) { shownDue = due; span = Math.max(1, left); timer.toggleAttribute("data-off", !due); timer.dataset.stage = s?.phase === "bets" && (mine < 0 || s.seats[mine]?.wager) ? "deal" : s?.phase === "bets" || s?.turn === mine ? "green mine" : "green"; shownSeconds = -1; }
        if (due && secs !== shownSeconds) { shownSeconds = secs; timerNum.textContent = secs + "s"; timerBar.style.transform = "scaleX(" + (left/span).toFixed(2) + ")"; }
      }
      if (link && link.state !== lastLink) { lastLink = link.state; if (lastLink !== "live") busy = chosen = false; paint(); }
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
      return p.stack + (s.phase === "result" ? p.wager : R.staked(p));
    };
    const skipped = () => {
      if (link && live) { models[table].sync(live.game, true); paint(); }
      if (railAt >= 0 && railView) models[railAt].sync(railView, true);
    };
    return { open, close, step, skipped, pose, remotePose, figures, view, approach, inPlay, key,
      get rest() { return link ? live?.rest ?? -1 : practiceRest; }, get afar() { return live?.afar || 0; }, get given() { return live?.given ?? -1; }, get active() { return table >= 0; }, get table() { return table; }, get seat() { return mine; }, people, get nearby() { return nearby; },
      accountChanged() { if (directoryAccount !== presence()) waitingInvite = null; if (table >= 0 && account !== presence()) close(); if (directoryAccount !== presence()) {
        stopRail(); directoryAccount = presence(); lobby.length = 0; summaries.length = 0; lastPoll = 0;
        for (let i=0;i<R.TABLES;i++) directoryAt(i);
      } },
      orbit(dx, dy) {
        if (glance) setGlance(0);
        yaw -= dx*.004;
        pitch = BL.math.clamp(pitch + (mine >= 0 && mode === "first" ? -dy : dy)*.004, -.65, .65);
      },
      dispose() { unsubInviteRoster(); stopRail(); close(); marks.dispose(); dead = true; for (const old of departures.values()) old.close(); departures.clear(); directory.dispose(); endEdit(); slider.removeEventListener("input",slideAmount); typed.removeEventListener("keydown",submitAmount);
        typed.removeEventListener("focus",focusAmount); typed.removeEventListener("blur",blurAmount); prompt.hidden = panel.hidden = true; for (const el of [panel,prompt,rulesDialog,optionsDialog]) el.removeEventListener("click", click); rulesDialog.removeEventListener("cancel", cancelRules); measure?.disconnect(); } };
  };
  BL.blackjackTable = { create, nearChair };
})();
