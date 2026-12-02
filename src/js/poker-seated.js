// The Ember Den's seated game in 3D (#959 parts 9 and 14): the visitor plays from their Ooga's own view in the chair,
// first person, with the 2D table panel one button away. This module is the screen-edge HUD for it (the
// table's facts, the visitor's stack, pot and price, the inset of their own hand in either view, the view switch, and
// the betting actions, which act on their turn and while they wait choose the move to make in turn, between hands a
// card with who took the pot and how long until the next deal, and the board's cards in 2D in the middle of the screen while the pointer is over
// them on the felt), the small per-seat labels and the turn marker's countdown drawn on the overlay,
// and the one rule for which hole cards a page may draw face up (`faceCards`). The scene owns the camera, the poses,
// the cards on the felt and the turn marker's node; it hands this module a table snapshot only on a change (`update`)
// and the marker's place each frame (`frame`). `update` writes the DOM only where a line changed; `frame` and `draw`
// allocate nothing.
//
// The rules' snapshot may carry `clock` (null when nobody acts, else `{ seat, actEnd, bankEnd, bankLeft }` in the
// table's own timer time base, milliseconds) and each seat a `state`; without `clock` the turn marker shows with no
// countdown.
(() => {
  "use strict";
  const BL = window.BL;
  const VIEW_KEY = "ooga-poker-seat-view", VIEWS = Object.freeze(["first", "2d"]);
  // The view a visitor last chose, used when they next sit; first person for a first sit. Storage may be refused.
  const savedView = () => { try { const v = localStorage.getItem(VIEW_KEY); return VIEWS.includes(v) ? v : "first"; } catch { return "first"; } };
  const saveView = v => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage refused: the choice lasts the visit */ } };
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const chips = n => number.format(n);
  const STREET = { waiting: "Between hands", preflop: "Pre-flop", flop: "Flop", turn: "Turn", river: "River", reveal: "Showdown", showdown: "Hand complete" };
  // The hole cards a page may draw face up at seat j: the visitor's own (`own`) only while they peek, anyone's the
  // snapshot shows at showdown, never any other. A spectator's and another player's snapshot carry nulls for every
  // hidden card, so even a wrong caller could draw nothing private; this is the page's own second guard.
  const faceCards = (s, j, own, peeking) => {
    const p = s && s.seats[j];
    if (!p || !p.inHand || p.cards.length !== 2 || !p.cards.every(Number.isInteger)) return null;
    if (j === own) return peeking || s.phase === "showdown" && s.result && s.result.revealed && !p.folded ? p.cards : null;
    return s.phase === "showdown" && s.result && s.result.revealed && !p.folded ? p.cards : null;
  };
  // Countdown numbers drawn on the overlay, made once.
  const DIGITS = Array.from({ length: 100 }, (_, i) => String(i)), SECONDS = DIGITS.map(d => d + "s");
  const LABEL_Y = 1.05, MARK_TEXT = 0.16;
  // The board on the felt counts as pointed at BOARD_PAD (metres) outside its cards' edges.
  const BOARD_PAD = 0.06;

  // `act(name, value, version)` runs a table action ("fold", "call", "raise", "auto", "sitout"); `stand()` asks to stand;
  // `emote(id)` sends an emote and answers whether it went; `setView(mode)` asks the scene for a view; `peek(on)` sets
  // the visitor's peek; `canvas` is the 3D canvas, where a press on the visitor's own cards peeks while it is held.
  // The emote row's scrolling, wired on the first visit and kept with the row for the page life.
  let rowScroll = null;
  const create = ({ act, emote, setView, peek, stand, tools, canvas, hud }) => {
    const el = document.querySelector('[data-seated="root"]');
    // What is glanced at now and then lives in the side sheet's Ember Den tab (index.html `#poker-panel`, which sheet.js
    // offers while this shows): the table's facts, the views and the table options, moved there once for the page life.
    // What every turn needs stays over the view: the visitor's hand and numbers, with whose turn it is at their head, and
    // the betting actions, always shown, with the emotes along their panel's top in one row that scrolls as the emoji bars' do
    // (reaction-bar.js `scrolling`: a chevron at each end with more past it, a drag, a wheel); so do the board's strip
    // and the between-hands card.
    const tab = document.getElementById("poker-panel"), pane = tab && tab.querySelector('[data-poker-tab="body"]'), emoteRow = el.querySelector('[data-seated="emote-row"]');
    if (pane) {
      const own = el.querySelector(".poker-seated-own"), turnLine = el.querySelector('[data-seated="turn"]');
      if (own && turnLine) own.prepend(turnLine);
      for (const part of ["info", "corner"]) { const n = el.querySelector(".poker-seated-" + part); if (n) pane.appendChild(n); }
      // Hand history and Options (chip style, pause, practice or live tables and, at a practice table, its computer
      // opponents) open from the tab's top, so the visitor never has to leave the first person for them; Stand up stands
      // beside Sit out with the seat's own options.
      const stand = pane.querySelector('[data-seated-act="stand"]'), group = pane.querySelector(".poker-seated-tools"), sitout = group && group.querySelector('[data-seated-act="sitout"]');
      // The tab outlives a visit, so what goes into it is made on the first visit and found again after.
      if (!pane.querySelector(".poker-tab-open")) {
        const open = document.createElement("div"); open.className = "poker-tab-open"; open.setAttribute("role", "group"); open.setAttribute("aria-label", "Table");
        open.innerHTML = '<button type="button" data-seated-act="tools" data-seated-pane="history">Hand history</button><button type="button" data-seated-act="tools" data-seated-pane="options">Options</button>';
        pane.prepend(open);
      }
      // Under the table's title, over the view buttons.
      const info = pane.querySelector(".poker-seated-info"), open = pane.querySelector(".poker-tab-open");
      if (info && open) info.after(open);
      if (stand && sitout) sitout.after(stand);
      // Hand history or Options in the tab itself, in place of the seat's own controls, with an arrow back to them.
      if (!pane.querySelector(".poker-tab-tools")) {
        const view = document.createElement("div"); view.className = "poker-tab-tools"; view.hidden = true;
        view.innerHTML = '<div class="poker-tab-tools-head"><button type="button" data-seated-act="tools-back" aria-label="Back to your seat">&lt; Back</button></div><div class="poker-tab-tools-body"></div>';
        pane.appendChild(view);
      }
    }
    // The practice table's bot counter, as the 2D panel's: "Computer opponents − N +", with why an end is shut on its
    // buttons. Made for each visit and kept off the page but while Options is open, where it stands under the facts.
    for (const old of document.querySelectorAll('[data-seated="bots"]')) old.remove();
    const botsEl = document.createElement("div"); botsEl.className = "poker-bots"; botsEl.dataset.seated = "bots"; botsEl.setAttribute("role", "group"); botsEl.setAttribute("aria-label", "Computer opponents");
    botsEl.innerHTML = '<span class="poker-bots-label">Computer opponents</span><button type="button" data-seated-act="bot-remove" aria-label="Remove a computer opponent">\u2212</button><output data-seated="bots-count" aria-live="polite">0</output><button type="button" data-seated-act="bot-add" aria-label="Add a computer opponent">+</button><p class="poker-bots-note" data-seated="bots-note"></p>';
    const toolsView = pane && pane.querySelector(".poker-tab-tools"), toolsBody = toolsView && toolsView.querySelector(".poker-tab-tools-body");
    let toolsPane = "";
    const placeBots = () => {
      const options = toolsPane === "options" && toolsBody.querySelector('[data-table-pane="options"]');
      if (options) (options.querySelector(".poker-table-facts") || options.firstChild).after(botsEl); else botsEl.remove();
    };
    const showTools = (on, kind = "history") => {
      if (!toolsView || !toolsView.hidden === on && (!on || kind === toolsPane)) return;
      toolsView.hidden = !on; toolsPane = on ? kind : "";
      for (const part of pane.children) if (part !== toolsView) part.hidden = on;
      if (tools) tools(on ? toolsBody : null, kind);
      // The seat's own two buttons chose the pane, so the docked panes' tabs stay out of sight.
      const nav = on && toolsBody.querySelector(".poker-sheet-nav"); if (nav) nav.hidden = true;
      placeBots();
      const focusOn = on ? toolsView.querySelector('[data-seated-act="tools-back"]') : pane.querySelector('[data-seated-pane="' + (kind || "history") + '"]');
      if (focusOn) focusOn.focus();
    };
    const find = sel => el.querySelector(sel) || (tab && tab.querySelector(sel));
    const narrow = window.matchMedia("(width < 1140px), (pointer: coarse)");
    const findAll = sel => [...el.querySelectorAll(sel), ...(tab ? tab.querySelectorAll(sel) : [])];
    const by = name => find(`[data-seated="${name}"]`);
    const clockEl = by("clock"), clockBar = by("clock-bar"), clockNum = by("clock-num"), handName = by("hand-name");
    clockEl.hidden = false; clockEl.setAttribute("data-off", "");
    // The same clock, wide across the top of the betting buttons, on the visitor's own turn.
    const table = by("table"), street = by("street"), blinds = by("blinds"), turn = by("turn"), stack = by("stack"), pot = by("pot"), call = by("call");
    const hand = by("hand"), result = by("result"), actions = by("actions"), slider = by("slider"), amount = by("amount"), emotes = emoteRow || by("emotes");
    // The betting panel's height for a sheet open at the right to stop above it (style.css `--poker-actions-h`), kept
    // as it changes size, never read a frame.
    const actionsSize = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (actions.offsetHeight) document.documentElement.style.setProperty("--poker-actions-h", actions.offsetHeight + "px"); }) : null;
    if (actionsSize) actionsSize.observe(actions);
    const foldB = find('[data-seated-act="fold"]'), callB = find('[data-seated-act="call"]'), raiseB = find('[data-seated-act="raise"]');
    // Auto deal is in Options (poker-hud.js), A its shortcut here at a practice table (`autoDeal`, `practice`).
    let autoDeal = false, practice = true;
    const peekB = find('[data-seated-act="peek"]'), sitB = find('[data-seated-act="sitout"]');
    const plan = by("plan"), planNote = by("plan-note"), postB = find('[data-seated-act="post"]'), waitB = find('[data-seated-act="wait"]'), backB = find('[data-seated-act="back"]'), refillB = find('[data-seated-act="refill"]');
    // Sit out lives in the seat's row at the panel's foot (moved there once for the page life, out of the side tab's options).
    { const row = plan.querySelector("div"); if (sitB && row && sitB.parentNode !== row) row.prepend(sitB); }
    const botsCount = botsEl.querySelector('[data-seated="bots-count"]'), botsNote = botsEl.querySelector('[data-seated="bots-note"]'), botAddB = botsEl.querySelector('[data-seated-act="bot-add"]'), botRemoveB = botsEl.querySelector('[data-seated-act="bot-remove"]');
    const emoteB = find('[data-seated-act="emote"]'), viewBs = findAll("[data-seated-view]");
    const sizeBs = findAll("[data-seated-size]");
    // The emotes are always shown, so the button that opened them over the view goes.
    if (emoteRow) emoteB.hidden = true;
    const lines = Object.create(null);
    const write = (node, key, text) => { if (lines[key] !== text) { lines[key] = text; node.textContent = text; } };
    let shown = false, view = "first", snap = null, own = -1, version = -1, peekOn = false, peekLatched = false, pointer = -1;
    // Whether the visitor holds cards to peek at, from the scene each frame: without them Peek is off and does nothing.
    let holding = false;
    peekB.disabled = true;
    // The betting choices: on the visitor's turn they act; while they wait to act (`waiting`) the same panel stays up
    // and a press chooses the move to make in turn (`queued`, the scene's pre-action, its raise at `queuedAmount`).
    // `owed` is what a call costs and `lo` to `hi` the raise's street totals, the turn's own or, while waiting, the
    // most they could need: twice the bet (a blind with none), never under the real minimum, to all in.
    const waitNote = by("wait");
    // Between hands: who took the pot and with what, and how long until the next deal, shown from the moment the dealer
    // shows the result (never ahead of it) until the next hand. The lines are made on a table change; the scene says
    // each frame whether the card is up and the seconds left (-1 unknown), and the DOM is written only when those change.
    const betweenEl = by("between"), betweenTitle = by("between-title"), betweenSub = by("between-sub"), betweenNext = by("between-next"), betweenCards = by("between-cards");
    // `deal`: the practice table waits for the visitor to deal (auto deal off), so the card offers Deal next hand.
    const dealB = betweenEl.querySelector('[data-seated-act="start"]');
    // Whose turn the line over the visitor's numbers names (`turnText`), or while the dealer shuffles or deals the hole
    // cards, the seconds that has left (`dealingIn`, -1 while it does neither), from the scene each frame.
    let turnText = "", dealingIn = -1;
    // While the dealer shuffles or deals (`word`, "Shuffling" or "Dealing"), the clock's place counts it down in grey
    // (`left` seconds, its bar from where it began, `dealMax`), and the turn's clock takes the place back once the cards
    // are down; the place stands even when empty (`data-off`), so the panel never changes height.
    let dealMax = 0, dealWord = "";
    const dealing = (left, word = "Dealing") => {
      const seconds = left >= 0 ? Math.ceil(left) : -1;
      // (handing the place back, its last picture stays up until the turn's clock repaints it, so it never blinks out)
      if (seconds < 0) { if (dealingIn >= 0) { dealingIn = -1; dealMax = 0; dealWord = ""; clockStage = ""; clockStep = clockShown = -2; write(turn, "turn", turnText); } return; }
      if (word !== dealWord) { dealWord = word; dealMax = 0; dealingIn = -2; }
      if (left > dealMax) dealMax = left;
      if (seconds !== dealingIn) { dealingIn = seconds; write(turn, "turn", word + " \u00b7 " + seconds + " s"); clockNum.textContent = SECONDS[Math.min(99, seconds)]; }
      const step = dealMax > 0 ? Math.round(left / dealMax * 100) : 0;
      if (clockEl.hasAttribute("data-off")) clockEl.removeAttribute("data-off");
      if (clockStage !== "deal") { clockStage = "deal"; clockEl.dataset.stage = "deal"; }
      if (step !== clockStep) { clockStep = step; clockBar.style.transform = "scaleX(" + step / 100 + ")"; }
    };
    let betweenOn = false, betweenIn = -2, betweenDeal = false, betweenShuffle = -2, titleText = "", subText = "", cardsKey = "", broke = false;
    // `shuffle`: the seconds the dealer's shuffle has left (-1 while it is not shuffling), which the card's last line shows
    // in place of the next hand's countdown.
    const between = (on, seconds, deal = false, shuffle = -1) => {
      if (on && potEls.length > 1 && !potHeld && !reduce.matches && performance.now() - potAt > POT_STEP) lightPot((activePot + 1) % potEls.length);
      deal = on && deal && !broke;
      if (on === betweenOn && seconds === betweenIn && deal === betweenDeal && shuffle === betweenShuffle) return;
      betweenOn = on; betweenIn = seconds; betweenDeal = deal; betweenShuffle = shuffle; betweenEl.hidden = !on; dealB.hidden = !deal;
      if (!on) return;
      write(betweenTitle, "betweenTitle", titleText); write(betweenSub, "betweenSub", subText);
      write(betweenNext, "betweenNext", broke ? "Refill your chips to play the next hand" : shuffle >= 0 ? "Shuffling \u00b7 " + shuffle + " s" : deal ? "" : seconds > 0 ? "Next hand in " + seconds + " s" : seconds === 0 ? "Dealing the next hand" : "The dealer is shuffling");
    };
    // The winning five, from the winner's two cards and the board: the cards of the best five the seven make.
    const bestFive = (hole, board) => {
      const all = hole.concat(board); let best = -1, pick = null;
      for (let a = 0; a < 3; a++) for (let b = a + 1; b < 4; b++) for (let c = b + 1; c < 5; c++)
        for (let d = c + 1; d < 6; d++) for (let e = d + 1; e < 7; e++) {
          const five = [all[a], all[b], all[c], all[d], all[e]], score = BL.pokerRules.evaluate(five).score;
          if (score > best) { best = score; pick = five; }
        }
      return pick;
    };
    // The winning hand in the card, built again only when it changes ("" none). One winner: their two cards over the
    // board's five, the five that make the hand lit and the others dimmed. More than one: the pots one under another as
    // poker settles them, main pot first (`groups`, each { label, rows }, a row [cards, name, hand, won], kept apart since
    // a hosted player names themselves; no label when there is one pot, which the title names), each winner's two cards
    // beside their name, hand and share, lit by their own best five; the board lit for one pot at a time (`lightPot`),
    // stepping to the next every POT_STEP ms while the card is up, or held on the pot pointed at, pressed or focused.
    // Past MANY rows, two columns of smaller cards (one column on a narrow screen), so a full table's split still fits.
    const MANY = 3, POT_STEP = 2600, reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let potEls = [], potFives = [], boardEls = [], activePot = 0, potAt = 0, potHeld = false;
    const lightPot = k => {
      activePot = k; potAt = performance.now();
      for (let i = 0; i < potEls.length; i++) potEls[i].toggleAttribute("data-active", i === k);
      const five = potFives[k];
      for (const n of boardEls) n.toggleAttribute("data-used", five.has(Number(n.dataset.card)));
    };
    const card = (c, row, lit) => {
      const n = document.createElement("span"); n.className = "poker-seated-card"; n.dataset.card = String(c);
      if (lit) n.dataset.used = "";
      n.appendChild(BL.pokerCards.svg(c)); row.appendChild(n);
      return n;
    };
    const showCards = (hole, board, groups) => {
      const key = board ? JSON.stringify([hole, board, groups]) : "";
      if (key === cardsKey) return;
      cardsKey = key; betweenCards.hidden = !board; betweenCards.replaceChildren(); potEls = []; potFives = []; boardEls = []; potHeld = false;
      if (!board) return;
      const top = document.createElement("div"); betweenCards.appendChild(top);
      let read = "";
      if (!groups) {
        // Their pair in the order it lies on the felt (the first on the left), as the visitor's own inset shows theirs;
        // face down over the board as far as it was dealt when they won without showing, the board all lit.
        const shown = hole.every(Number.isInteger), five = new Set(shown ? bestFive(hole, board) : board);
        top.className = "poker-seated-between-row"; card(hole[0], top, !shown || five.has(hole[0])); card(hole[1], top, !shown || five.has(hole[1]));
        potFives.push(five);
        read = shown ? "Winning hand: " + [...five].map(c => BL.pokerCards.label(c)).join(", ") : "Winning hand not shown" + (board.length ? ". Board: " + board.map(c => BL.pokerCards.label(c)).join(", ") : "");
      } else {
        top.className = "poker-seated-between-list";
        let rows = 0;
        groups.forEach((g, k) => {
          const pot = document.createElement("div"); pot.className = "poker-seated-between-pot"; pot.dataset.pot = String(k); pot.tabIndex = 0; top.appendChild(pot);
          if (g.label) { const l = document.createElement("p"); l.className = "poker-seated-between-label"; l.textContent = g.label; pot.appendChild(l); }
          const lit = new Set();
          for (const [cards, who, hand, won] of g.rows) {
            const five = new Set(bestFive(cards, board)); for (const c of five) lit.add(c);
            const pair = document.createElement("div"); pair.className = "poker-seated-between-pair"; pot.appendChild(pair);
            const hold = document.createElement("div"); pair.appendChild(hold); card(cards[0], hold, five.has(cards[0])); card(cards[1], hold, five.has(cards[1]));
            const text = document.createElement("div"); pair.appendChild(text);
            for (const [cls, line] of [["name", who], ["hand", hand], ["won", won]]) { const n = document.createElement("span"); n.className = "poker-seated-between-" + cls; n.textContent = line; text.appendChild(n); }
            read += (g.label ? g.label + ": " : "") + who + ", " + hand + ", " + won + ". ";
            rows++;
          }
          potEls.push(pot); potFives.push(lit);
        });
        betweenCards.toggleAttribute("data-many", rows > MANY);
      }
      // All five of the board's places, an empty slot for each the hand ended before.
      const bottom = document.createElement("div"); bottom.className = "poker-seated-between-row"; betweenCards.appendChild(bottom);
      for (const c of board) boardEls.push(card(c, bottom, false));
      for (let k = board.length; k < 5; k++) { const n = document.createElement("span"); n.className = "poker-seated-card"; n.dataset.empty = ""; bottom.appendChild(n); }
      lightPot(0);
      betweenCards.setAttribute("aria-label", read.trim());
    };
    // Holding a pot: pointing at it, pressing it or focusing it lights the board by it and stops the stepping.
    const holdPot = e => { const pot = e.target instanceof Element && e.target.closest(".poker-seated-between-pot"); if (!pot || !potEls.length) return; potHeld = true; lightPot(Number(pot.dataset.pot)); };
    const releasePot = () => { if (!betweenCards.contains(document.activeElement)) potHeld = false; };
    const POT_EVENTS = [["pointerover", holdPot], ["click", holdPot], ["focusin", holdPot], ["pointerleave", releasePot], ["focusout", releasePot]];
    for (const [type, fn] of POT_EVENTS) betweenCards.addEventListener(type, fn);
    // The result's lines: one winner and what they won, with their hand's name under it; or for more, the pot alone
    // ("Split pot" when one pot is shared, "Side pots" when there are more), their names, hands and shares in the list.
    const HIDDEN = [null, null];
    const resultLines = (s, seat) => {
      const r = s.result, won = [], pots = r.pots.filter(pot => !pot.refund);
      for (let j = 0; j < r.awards.length; j++) if (r.awards[j] && pots.some(pot => pot.winners.includes(j))) won.push(j);
      won.sort((a, b) => r.awards[b] - r.awards[a]);
      const name = j => j === seat ? "You" : r.names[j] || "Seat " + (j + 1);
      let total = 0; for (const pot of pots) total += pot.amount;
      const showsAll = won.length > 0 && r.revealed && won.every(j => s.seats[j] && s.seats[j].cards.length === 2 && s.seats[j].cards.every(Number.isInteger));
      const full = showsAll && s.board.length === 5 && s.board.every(Number.isInteger);
      const handOf = j => BL.pokerRules.evaluate(s.seats[j].cards.concat(s.board)).name;
      if (won.length <= 1) {
        titleText = !won.length ? "Hand complete" : name(won[0]) + (won[0] === seat ? " win " : " wins ") + chips(r.awards[won[0]]);
        // A lone winner who did not show: their two cards face down over the board as far as it was dealt.
        const dealt = s.board.every(Number.isInteger);
        subText = showsAll ? handOf(won[0]) : won.length && dealt ? "Cards not shown" : "";
        if (full) showCards(s.seats[won[0]].cards, s.board, null); else if (won.length && !showsAll && dealt) showCards(HIDDEN, s.board, null); else showCards(null, null, null);
        return;
      }
      // Pots the same players share are shown as one: a folded player's blind makes a level of its own, and its odd chip
      // would otherwise split a plain split pot into a main and a side pot. Each winner's share is the sum of theirs in
      // every pot joined, the odd chips to the first of them, the table's smallest chip at a time, as the rules award them.
      const shown = [], unit = BL.pokerRules.chipOf(s.blinds ? s.blinds[0] : BL.pokerRules.SMALL);
      for (const pot of pots) {
        const key = pot.winners.join(",");
        let entry = shown.find(e => e.key === key);
        if (!entry) shown.push(entry = { key, amount: 0, winners: pot.winners, shares: pot.winners.map(() => 0) });
        entry.amount += pot.amount;
        const share = Math.floor(pot.amount / pot.winners.length / unit) * unit;
        let left = pot.amount - share * pot.winners.length;
        pot.winners.forEach((j, i) => { const odd = Math.min(unit, left); left -= odd; entry.shares[i] += share + odd; });
      }
      titleText = (shown.length > 1 ? "Side pots · " : "Split pot · ") + chips(total);
      subText = "";
      if (full) showCards(null, s.board, shown.map((pot, k) => ({
        label: shown.length > 1 ? (k ? "Side pot " + k : "Main pot") + " · " + chips(pot.amount) : "",
        rows: pot.winners.map((j, i) => [s.seats[j].cards, name(j), handOf(j), "+" + chips(pot.shares[i])])
      })));
      else showCards(null, null, null);
    };
    let waiting = false, idle = true, queued = "", queuedAmount = 0, owed = 0, lo = 0, hi = 0, step = 1, sizedFor = "";
    // Quick bet sizes as street totals, as the 2D panel's (pot sizing includes the call first).
    const sizeNow = preset => preset === "all" ? hi : preset === "half" || preset === "pot" ? Math.max(lo, Math.min(hi, snap.currentBet + Math.round((snap.pot + owed) * (preset === "half" ? 0.5 : 1)))) : lo;
    const queue = name => act("pre", name === "fold" ? "checkFold" : name === "call" ? owed ? "callAny" : "check" : "raise", name === "raise" ? raiseTo() : undefined);
    // A raise already chosen follows the amount as it is changed.
    const requeue = () => { if (waiting && queued === "raise" && raiseTo() !== queuedAmount) act("pre", "raise", raiseTo()); };
    // The per-seat labels (name, then stack, bet and last action), built on a change and drawn every frame.
    const labelName = new Array(9).fill(""), labelInfo = new Array(9).fill(""), labelW = new Float32Array(9), labelOn = new Uint8Array(9);
    let tableAt = -1, labelsWanted = false, nameFont = "", infoFont = "", markFont = "", measure = null;
    // The board cards lying face up on the felt this frame, from the scene (-1 where none is); where the pointer is
    // over the 3D canvas (CSS pixels, -1 off it: a mouse wherever it moves, a finger while it is down); the board's
    // corners on screen; and the cards the 2D strip was last built for (`boardKey`, 0 none).
    const boardAt = new Int8Array(5).fill(-1), quadX = new Float32Array(4), quadY = new Float32Array(4), boardEl = by("board");
    let hoverX = -1, hoverY = -1, boardKey = 0;
    // The turn marker's countdown, from the scene each frame: where the marker stands and the seconds left (-1 none),
    // and whether those seconds are the time bank's.
    const mark = { on: false, x: 0, y: 0, z: 0, seconds: -1, bank: false };
    // The visitor's own cards on screen, for a press that peeks: the four corners of the pair lying on the felt, in CSS
    // pixels (x0, y0 … x3, y3, in order round it), and whether they are on screen (`on`).
    const cardsAt = { quad: new Float32Array(8), on: false };
    // Whether (x, y) lies inside the pair's corners: on the same side of each of the four edges.
    const onCards = (x, y) => {
      const q = cardsAt.quad; let side = 0;
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) & 3, cross = (q[2 * j] - q[2 * i]) * (y - q[2 * i + 1]) - (q[2 * j + 1] - q[2 * i + 1]) * (x - q[2 * i]);
        if (cross * side < 0) return false;
        if (cross) side = cross;
      }
      return side !== 0;
    };
    for (const e of BL.pokerEmotes.EMOTES) {
      const b = document.createElement("button"); b.type = "button"; b.dataset.seatedEmote = e.id; b.textContent = e.emoji; b.setAttribute("aria-label", e.name); b.title = e.name;
      if (emoteRow) b.className = "reaction";
      emotes.appendChild(b);
    }
    // Wired once for the page life: the row and its chevrons outlive a visit, as the tab does.
    if (emoteRow && !rowScroll && BL.reactionBar) rowScroll = BL.reactionBar.scrolling(emoteRow.parentNode, emoteRow);
    const emoteScroll = rowScroll;
    const closeEmotes = () => { if (emoteRow || emotes.hidden) return false; emotes.hidden = true; emoteB.setAttribute("aria-expanded", "false"); return true; };
    if (hud && !emoteRow) hud.dismissOutside(emotes, () => { if (!pressOnEmote) closeEmotes(); pressOnEmote = false; });
    let pressOnEmote = false;
    const notePress = e => { pressOnEmote = e.target instanceof Element && !!e.target.closest('[data-seated-act="emote"]'); };
    window.addEventListener("pointerdown", notePress, true);
    const setPeek = (on, latched = false) => {
      peekOn = !!on && holding; peekLatched = peekOn && latched;
      peekB.setAttribute("aria-pressed", String(peekOn));
      peek(peekOn);
    };
    const raiseTo = () => Number(slider.value);
    const setAmount = v => {
      if (!snap || hi < lo) return;
      const value = BL.pokerRules.snapBet(v, lo, hi, step);
      slider.value = String(value);
      if (document.activeElement !== amount) amount.value = chips(value);
      write(raiseB, "raise", (snap.currentBet ? "Raise to " : "Bet ") + chips(value) + " (R)");
    };
    const onClick = e => {
      const b = e.target.closest("button"); if (!b || b.disabled || !el.contains(b) && !(tab && tab.contains(b))) return;
      // The docked panes' own tabs switch in place (poker-hud.js heard it first); the bot counter follows Options.
      if (b.dataset.sheet && toolsView && toolsView.contains(b)) { toolsPane = b.dataset.sheet; placeBots(); return; }
      if (b.dataset.seatedView) { setView(b.dataset.seatedView); return; }
      if (b.dataset.seatedSize) { setAmount(sizeNow(b.dataset.seatedSize)); requeue(); return; }
      if (b.dataset.seatedEmote) { if (emoteScroll && emoteScroll.dragged(e)) return; closeEmotes(); if (!emote(b.dataset.seatedEmote)) write(result, "result", "Emote not sent. Try again in a moment."); return; }
      const name = b.dataset.seatedAct;
      if (name === "peek") { setPeek(!peekOn, true); return; }
      if (name === "emote") { pressOnEmote = false; if (!closeEmotes()) { emotes.hidden = false; emoteB.setAttribute("aria-expanded", "true"); } return; }
      if (name === "stand") { b.blur(); stand(); return; }
      if (name === "tools") { showTools(true, b.dataset.seatedPane); return; }
      if (name === "tools-back") { showTools(false); return; }
      if (name === "start") { b.blur(); act("start"); return; }
      if (waiting && (name === "fold" || name === "call" || name === "raise")) { queue(name); b.blur(); return; }
      if (name) act(name, name === "raise" ? raiseTo() : 0, version);
      b.blur();
    };
    const onInput = e => { if (e.target === slider) { setAmount(Number(slider.value)); requeue(); } };
    // The amount beside the slider takes a typed one: a press selects it all to type over, and Enter or leaving the field
    // puts what was typed on the turn's range and step (`setAmount`, through the rules' `snapBet`); Escape keeps the
    // amount as it was. The keys typed there stay in the field, never reaching the table's shortcuts.
    const typed = () => { const n = Number(amount.value.replace(/[^\d]/g, "")); if (amount.value.trim() && Number.isFinite(n)) { setAmount(n); requeue(); } amount.value = chips(raiseTo()); };
    const onAmountFocus = () => amount.select();
    const onAmountKey = e => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); typed(); amount.blur(); }
      else if (e.key === "Escape") { e.preventDefault(); amount.value = chips(raiseTo()); amount.blur(); }
    };
    amount.addEventListener("focus", onAmountFocus); amount.addEventListener("keydown", onAmountKey); amount.addEventListener("change", typed); amount.addEventListener("blur", typed);
    for (const host of tab ? [el, tab] : [el]) { host.addEventListener("click", onClick); host.addEventListener("input", onInput); }
    // A press on the visitor's own cards peeks while held (a drag that starts there peeks rather than looks); a press
    // anywhere else is left to the look, so looking round never acts.
    const hover = e => { const r = canvas.getBoundingClientRect(); hoverX = e.clientX - r.left; hoverY = e.clientY - r.top; };
    const unhover = () => { hoverX = hoverY = -1; };
    const down = e => {
      hover(e);
      if (!shown || pointer !== -1 || !cardsAt.on || e.button > 0) return;
      const r = canvas.getBoundingClientRect();
      if (!onCards(e.clientX - r.left, e.clientY - r.top)) return;
      pointer = e.pointerId; e.stopPropagation(); e.preventDefault();
      setPeek(true);
    };
    // A finger lifted points at nothing; a mouse goes on pointing where it is.
    const up = e => { if (e.pointerType !== "mouse") unhover(); if (e.pointerId !== pointer) return; pointer = -1; if (!peekLatched) setPeek(false); };
    canvas.addEventListener("pointerdown", down, true); canvas.addEventListener("pointermove", hover); canvas.addEventListener("pointerleave", unhover);
    window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
    const show = on => {
      if (shown === !!on) return;
      shown = !!on; el.hidden = !shown;
      document.body.toggleAttribute("data-poker-seated-3d", shown);
      document.body.toggleAttribute("data-poker-seated-table", shown && view === "2d");
      // Offered while seated; opened at once only where the sheet stands beside the view (a wide screen with a mouse),
      // never as a drawer over the table.
      if (!shown) showTools(false);
      if (tab && BL.sheet && BL.sheet.offer) BL.sheet.offer("poker", shown, shown && !narrow.matches);
      if (!shown) { closeEmotes(); if (peekOn) setPeek(false); pointer = -1; mark.on = false; labelsWanted = false; boardAt.fill(-1); unhover(); showBoard(false); holding = false; peekB.disabled = true; between(false, -1); }
    };
    // The board's cards in 2D in the middle of the screen, the same faces the dealer has turned up and an empty slot for
    // each still to come, built again only when they change and shown only while the pointer is on the board.
    const showBoard = on => {
      let key = 0;
      if (on) for (let k = 0; k < 5; k++) key = key * 54 + boardAt[k] + 2;
      if (key === boardKey) return;
      boardKey = key; boardEl.hidden = !key;
      boardEl.replaceChildren();
      if (!key) return;
      // All five slots, a card not yet dealt as an empty outline in its place.
      const names = [];
      for (let k = 0; k < 5; k++) {
        const n = document.createElement("span"); n.className = "poker-seated-card"; boardEl.appendChild(n);
        if (boardAt[k] < 0) { n.dataset.empty = ""; continue; }
        n.appendChild(BL.pokerCards.svg(boardAt[k])); names.push(BL.pokerCards.label(boardAt[k]));
      }
      boardEl.setAttribute("aria-label", "Board: " + names.join(", ") + (names.length < 5 ? ", " + (5 - names.length) + (names.length === 4 ? " card" : " cards") + " to come" : ""));
    };
    // Whether the pointer is over the board's cards on the felt this frame: inside the four corners of the cards lying
    // there, as the view projects them.
    const overBoard = project => {
      if (hoverX < 0 || tableAt < 0) return false;
      let first = -1, last = -1;
      for (let k = 0; k < 5; k++) if (boardAt[k] >= 0) { if (first < 0) first = k; last = k; }
      if (first < 0) return false;
      const M = BL.pokerModels, T = M.TABLES[tableAt], slots = M.ZONES.slots, hw = M.CARD_W / 2 + BOARD_PAD, hd = M.CARD_L / 2 + BOARD_PAD;
      const x0 = T.x + Math.min(slots[first].x, slots[last].x) - hw, x1 = T.x + Math.max(slots[first].x, slots[last].x) + hw, z0 = T.z + slots[first].z - hd, z1 = z0 + 2 * hd;
      for (let i = 0; i < 4; i++) {
        const at = project(i === 0 || i === 3 ? x0 : x1, M.FELT_Y, i < 2 ? z0 : z1);
        if (!at) return false;
        quadX[i] = at.x; quadY[i] = at.y;
      }
      let side = 0;
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) & 3, cross = (quadX[j] - quadX[i]) * (hoverY - quadY[i]) - (quadY[j] - quadY[i]) * (hoverX - quadX[i]);
        if (cross * side < 0) return false;
        if (cross) side = cross;
      }
      return true;
    };
    const setMode = mode => {
      view = mode;
      for (const b of viewBs) b.setAttribute("aria-pressed", String(b.dataset.seatedView === mode));
      el.dataset.view = mode;
      document.body.toggleAttribute("data-poker-seated-table", shown && mode === "2d");
      hand.hidden = false;
    };
    // The visitor's own hand in the bottom left's inset, first person and third: its faces (only the snapshot's own,
    // never a peek's rule).
    // Which of the two have come down in front of the visitor this hand (bit k for card k, from the scene each frame,
    // `frame`'s `landed`): the inset shows a card only once it has landed, so the deal turns them up one at a time, and
    // keeps it once it has (the dealer gathering them in, or a fold, takes them off the felt, not out of the hand).
    // `landedHand` is the hand they were counted for.
    let handKey = "", landedBits = 0, landedHand = -1;
    const showHand = s => {
      const p = own >= 0 ? s.seats[own] : null, cards = p && p.inHand && p.cards.length === 2 && p.cards.every(Number.isInteger) ? p.cards : null;
      if (s.hand !== landedHand) { landedHand = s.hand; landedBits = 0; }
      const shown = p && p.inHand ? landedBits : 0;
      // What they hold, under the cards once both are down: the made hand on the board as it lies, before the flop a pair
      // or high card.
      const board = s.board.length >= 3 && s.board.every(Number.isInteger) ? s.board : null;
      const named = cards && shown === 3 ? (p.folded ? "Folded \u00b7 " : "") + (board ? BL.pokerRules.evaluate(cards.concat(board)).name : cards[0] % 13 === cards[1] % 13 ? "Pair" : "High card") : "";
      write(handName, "handName", named);
      // A folded hand greys out, its name with it, until the next hand's cards come.
      const folded = !!p && p.inHand && !!p.folded;
      if (hand.hasAttribute("data-folded") !== folded) { hand.toggleAttribute("data-folded", folded); handName.toggleAttribute("data-folded", folded); }
      // Two places while the visitor sits, empty until each card lands, so the deal fills them one at a time.
      const key = !p ? "" : (cards ? cards[0] + "," + cards[1] : "backs") + ":" + shown;
      if (key === handKey) return;
      handKey = key;
      hand.replaceChildren();
      if (!key) return;
      // Left to right as they lie in front of the visitor: the first card on their left, the second on their right
      // (`pokerModels`' pair, the first at the seat's +x, its left), so the inset reads as a peek at them does.
      for (let i = 0; i < 2; i++) {
        const n = document.createElement("span"); n.className = "poker-seated-card";
        if (!(shown & (1 << i))) { n.dataset.empty = ""; n.setAttribute("aria-label", "No card yet"); n.setAttribute("role", "img"); hand.appendChild(n); continue; }
        const c = cards ? cards[i] : null;
        n.setAttribute("role", "img"); n.setAttribute("aria-label", BL.pokerCards.label(c)); n.appendChild(BL.pokerCards.svg(c)); hand.appendChild(n);
      }
    };
    const labelFonts = () => {
      if (nameFont) return;
      const mono = getComputedStyle(document.documentElement).getPropertyValue("--mono").trim() || "ui-monospace, monospace";
      nameFont = `bold 11px ${mono}`; infoFont = `10px ${mono}`; markFont = `bold 26px ${mono}`;
      measure = document.createElement("canvas").getContext("2d");
    };
    // A change at the table: `s` is its snapshot as the visitor may see it, `seat` their own seat (-1 watching),
    // `index` the table, `opts` { autoDeal, sittingOut, live, labels }.
    const update = (s, seat, index, opts) => {
      if (seat !== own || index !== tableAt) landedHand = -1;
      snap = s; own = seat; version = s.version; tableAt = index;
      const me = seat >= 0 ? s.seats[seat] : null, l = s.legal, mine = !!me && s.turn === seat && !!l;
      write(table, "table", "Table " + (index + 1));
      write(street, "street", STREET[s.phase] || s.phase);
      const button = s.dealer >= 0 ? " · button seat " + (s.dealer + 1) : "";
      const b = s.blinds || [BL.pokerRules.SMALL, BL.pokerRules.BIG];
      write(blinds, "blinds", "Blinds " + chips(b[0]) + " / " + chips(b[1]) + button);
      const acting = s.turn >= 0 ? s.seats[s.turn] : null;
      const alone = !opts.live && !!me && s.seats.every(p => !p || p === me);
      // Sat down at a hosted table before the server has given the visitor the chair (`opts.claim`): its link coming up,
      // then the seat asked for.
      turnText = opts.claim === "connect" ? "Connecting to the table\u2026" : opts.claim ? "Taking your seat\u2026" : mine ? "Your turn" : acting ? (acting.name || "Seat " + (s.turn + 1)) + " to act" : alone ? "Add a bot or wait for players" : s.result ? "" : "Waiting for the deal";
      write(turn, "turn", dealingIn >= 0 ? dealWord + " \u00b7 " + dealingIn + " s" : turnText);
      write(stack, "stack", me ? chips(me.stack) : "—");
      write(pot, "pot", chips(s.pot));
      write(call, "call", mine && l.call ? chips(Math.min(l.call, me.stack)) : "—");
      // Who took the pot is the winner card's to say, not a line here.
      write(result, "result", "");
      // (no result yet: the card only shows before a first hand to deal it, so it says the table is ready)
      if (s.result) resultLines(s, seat); else { titleText = "Ready to deal"; subText = ""; showCards(null, null, null); }
      betweenIn = -2;
      showHand(s);
      // Still to act in a hand under way but not on turn, the choices stay up as the move to make in turn: Check/Fold
      // (a fold once a bet is owed), a check or a call of the bet as it stands, or a raise to the amount chosen. The
      // scene takes it the moment the turn comes and drops it if the bet or the street changes first.
      waiting = !mine && !!me && me.inHand && !me.folded && me.stack > 0 && s.turn >= 0 && !s.result && (me.state || "playing") === "playing" && !opts.held;
      // Between hands, or out of this one, the panel stays where it is with every choice in it disabled (`idle`), so
      // nothing over the view moves from hand to hand.
      idle = !mine && !waiting;
      if (actions.hidden) actions.hidden = false;
      actions.dataset.mode = mine ? "turn" : waiting ? "wait" : "idle"; waitNote.hidden = !waiting;
      queued = waiting ? opts.pre || "" : ""; queuedAmount = queued === "raise" ? opts.preAmount : 0;
      foldB.setAttribute("aria-pressed", String(queued === "checkFold")); callB.setAttribute("aria-pressed", String(queued === "check" || queued === "callAny")); raiseB.setAttribute("aria-pressed", String(queued === "raise"));
      if (mine || waiting) {
        owed = mine ? l.call : Math.min(Math.max(0, s.currentBet - me.roundBet), me.stack);
        step = mine ? l.step || 1 : BL.pokerRules.unitOf(s.blinds ? s.blinds[0] : BL.pokerRules.SMALL);
        // (waiting, the least raise as the rules will reckon it, on the table's step: a bet to meet off it, from an odd
        // all in, would otherwise queue a raise the rules refuse when the turn comes)
        hi = mine ? l.max : me.roundBet + me.stack; lo = mine ? Math.min(l.min, l.max) : Math.min(Math.ceil((s.currentBet ? 2 * s.currentBet : s.blinds ? s.blinds[1] : BL.pokerRules.BIG) / step) * step, hi);
        write(foldB, "fold", (waiting && !owed ? "Check/Fold" : "Fold") + " (F)");
        write(callB, "callB", (owed ? "Call " + chips(Math.min(owed, me.stack)) : "Check") + " (C)");
        raiseB.disabled = mine ? !l.canRaise : hi <= s.currentBet;
        slider.disabled = amount.disabled = raiseB.disabled; for (const b of sizeBs) b.disabled = raiseB.disabled;
        slider.min = String(lo); slider.max = String(hi); slider.step = "1";
        // Each new bet to meet starts the amount at its least (the slider's own middle otherwise stands in for a choice).
        const facing = s.hand + ":" + s.phase + ":" + s.currentBet;
        if (facing !== sizedFor) { sizedFor = facing; slider.value = String(lo); }
        if (queued === "raise") slider.value = String(queuedAmount);
        if (!(Number(slider.value) >= lo && Number(slider.value) <= hi)) slider.value = String(lo);
        setAmount(Number(slider.value));
      } else {
        lo = 0; hi = -1; owed = 0;
        write(foldB, "fold", "Fold (F)"); write(callB, "callB", "Check (C)"); write(raiseB, "raise", "Raise (R)");
        raiseB.disabled = slider.disabled = amount.disabled = true; for (const b of sizeBs) b.disabled = true;
      }
      foldB.disabled = callB.disabled = idle;
      autoDeal = !!opts.autoDeal; practice = !opts.live;
      // How a new seat joins the next hand (post or wait for the big blind), or the way back from sitting out: the
      // seat's own state from the rules (#959 part 10).
      // Out of chips between hands: the free refill, which the next hand waits for.
      const state = me ? me.state || "playing" : "playing", planning = state === "waiting" || state === "postBB" || state === "waitBB";
      broke = !!me && me.stack === 0 && (!!s.result || s.phase === "waiting");
      // The seat's row stays at the panel's foot while seated, its note's line kept even when empty, so nothing over it
      // moves: Sit out while playing, I'm back while sitting out, Post or Wait for the big blind as the seat joins, and
      // the refill when out of chips (a live table has no sitting out, and its row stands empty while playing).
      plan.hidden = !me;
      if (me) {
        write(planNote, "plan", broke ? me.rack ? "Out of chips: refill from your rack" : "Out of chips: refill free" : state === "sittingOut" ? "Sitting out" : state === "waiting" ? "Joining after this hand" : state === "postBB" ? "Posting BB next hand" : planning ? "Waiting for the BB" : "");
        postB.hidden = waitB.hidden = !planning || broke; backB.hidden = state !== "sittingOut" || broke; refillB.hidden = !broke;
        // As the 2D panel's: a refill takes the visitor's own racked chips first, free ones only past them.
        if (broke) write(refillB, "refill", me.rack ? "Refill to " + chips(BL.pokerRules.BUY_IN) + " · your rack" : "Refill chips (free)");
        postB.setAttribute("aria-pressed", String(me.plan === "post")); waitB.setAttribute("aria-pressed", String(me.plan === "wait"));
      }
      // In a hand, Sit out next hand: pressed, it stays lit until the deal it sits the visitor out of (pressed again, it
      // is dropped).
      sitB.setAttribute("aria-pressed", String(!!me && !!me.sitNext)); sitB.hidden = !!opts.live || !me || planning || broke || state === "sittingOut";
      write(sitB, "sitB", "Sit out next hand");
      if (botsEl) {
        botsEl.hidden = !!opts.live;
        const b = BL.pokerCarry.botCounter(s.seats, s.phase !== "waiting" && s.phase !== "showdown");
        write(botsCount, "botsCount", String(b.count)); write(botsNote, "botsNote", b.note);
        botAddB.disabled = !b.add || !!opts.held; botRemoveB.disabled = !b.remove || !!opts.held;
        botAddB.title = b.addWhy; botRemoveB.title = b.removeWhy;
      }
      // Labels: every seated player but the visitor, at the table being shown.
      labelsWanted = !!opts.labels;
      labelFonts();
      for (let j = 0; j < 9; j++) {
        const p = s.seats[j];
        labelOn[j] = p && j !== seat ? 1 : 0;
        if (!labelOn[j]) continue;
        labelName[j] = p.name || "Seat " + (j + 1);
        labelInfo[j] = chips(p.stack) + (p.roundBet ? " · bet " + chips(p.roundBet) : "") + (p.lastAction ? " · " + p.lastAction : p.folded ? " · Fold" : "");
        measure.font = nameFont; const a = measure.measureText(labelName[j]).width;
        measure.font = infoFont; const b = measure.measureText(labelInfo[j]).width;
        labelW[j] = Math.ceil(Math.max(a, b)) + 12;
      }
    };
    // Each frame: the turn marker's place over the acting head and its seconds left, the corners of the visitor's cards
    // on screen (`quad`, null when they hold none or are off screen; copied, so the caller keeps its array), whether
    // they hold any (`held`; a peek under way lets go the moment they do not), and which have landed in front of them
    // (`landed`, bit k for card k), which turns the inset's cards up as they come down.
    // The turn clock over the visitor's own numbers whenever a seat acts, the visitor's included: a bar draining over
    // the turn (`fraction`, 1 to 0; the time bank's in blue once the action clock is out) and the seconds left, green to
    // yellow to red on the visitor's own turn and violet on another seat's, its seconds pulsing red on their own turn's
    // last five; written only when its step, stage or number changes.
    let clockStep = -2, clockStage = "", clockShown = -2;
    const showClock = (seconds, bank, fraction) => {
      if (dealingIn >= 0) return;
      const on = seconds >= 0, mine = on && !!snap && own >= 0 && snap.turn === own;
      if (clockEl.hasAttribute("data-off") === on) clockEl.toggleAttribute("data-off", !on);
      if (!on) { clockStep = -2; return; }
      const step = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
      const stage = (bank ? "bank" : fraction > 0.5 ? "green" : fraction > 0.25 ? "yellow" : "red") + (mine ? " mine" : "");
      if (step !== clockStep) { clockStep = step; clockBar.style.transform = "scaleX(" + step / 100 + ")"; }
      if (stage !== clockStage) { clockStage = stage; clockEl.dataset.stage = stage; }
      if (seconds !== clockShown) { clockShown = seconds; clockNum.textContent = SECONDS[Math.min(99, seconds)]; }
    };
    const frame = (on, x, y, z, seconds, bank, quad, held, landed, fraction = 1) => {
      if (snap && (landed & ~landedBits) && snap.hand === landedHand) { landedBits |= landed; showHand(snap); }
      mark.on = on; mark.x = x; mark.y = y; mark.z = z; mark.seconds = seconds; mark.bank = bank;
      showClock(on ? seconds : -1, bank, fraction);
      cardsAt.on = !!quad; if (quad) cardsAt.quad.set(quad);
      if (holding !== !!held) { holding = !!held; peekB.disabled = !holding; if (!holding && peekOn) setPeek(false); }
    };
    // Board card k as it lies on the felt this frame: its card face up, or -1 while it is not there or not turned.
    const setBoard = (k, card) => { boardAt[k] = card; };
    // The overlay: per-seat labels at chest height (off the felt, under the faces) and the countdown over the marker.
    // The view's projection is at hand here, so the board's 2D strip follows the pointer from here too.
    const draw = (c, project) => {
      if (view === "2d") return;
      if (shown) showBoard(overBoard(project));
      if (!mark.on && !(labelsWanted && shown)) return;
      labelFonts();
      c.save();
      c.textAlign = "left"; c.textBaseline = "alphabetic"; c.lineJoin = "round";
      if (labelsWanted && shown && tableAt >= 0) {
        const T = BL.pokerModels.TABLES[tableAt], seats = BL.pokerModels.SEATS;
        for (let j = 0; j < 9; j++) {
          if (!labelOn[j]) continue;
          const at = project(T.x + seats[j].x, LABEL_Y, T.z + seats[j].z);
          if (!at) continue;
          const w = labelW[j], x = Math.round(at.x - w / 2), y = Math.round(at.y);
          c.fillStyle = j === (snap ? snap.turn : -1) ? "rgba(70,52,16,0.86)" : "rgba(20,40,32,0.78)";
          c.fillRect(x, y, w, 30);
          c.fillStyle = "#f4dda2"; c.font = nameFont; c.fillText(labelName[j], x + 6, y + 12);
          c.fillStyle = "#e9efe3"; c.font = infoFont; c.fillText(labelInfo[j], x + 6, y + 25);
        }
      }
      if (mark.on && mark.seconds >= 0) {
        const at = project(mark.x, mark.y + MARK_TEXT, mark.z);
        if (at) {
          c.font = markFont;
          c.textAlign = "center"; c.lineWidth = 3;
          const n = DIGITS[Math.min(99, mark.seconds)];
          c.strokeStyle = "#142820"; c.strokeText(n, at.x, at.y);
          c.fillStyle = mark.bank ? "#8cdcf9" : mark.seconds <= 5 ? "#ff8a6a" : "#f4dda2"; c.fillText(n, at.x, at.y);
        }
      }
      c.restore();
    };
    // Keys while seated in 3D; looking round (the arrows) is the scene's and never acts. Answers whether it took the key.
    const key = e => {
      if (!shown || e.metaKey || e.ctrlKey || e.altKey) return false;
      const k = e.key.toLowerCase();
      if (k === " ") { if (!e.repeat) setPeek(true); return true; }
      if (e.repeat) return false;
      if (k === "p") { setPeek(!peekOn, true); return true; }
      if (k === "t") { setView("2d"); return true; }
      if (k === "a" && practice) { act("auto", !autoDeal); return true; }
      if (k === "o") { act("sitout", 0, version); return true; }
      if (k === "d" && betweenDeal) { act("start"); return true; }
      if (actions.hidden || idle) return false;
      if (k === "f") { if (waiting) queue("fold"); else act("fold", 0, version); return true; }
      if (k === "c") { if (waiting) queue("call"); else act("call", 0, version); return true; }
      if (k === "r" && !raiseB.disabled) { if (waiting) queue("raise"); else act("raise", raiseTo(), version); return true; }
      const preset = k === "1" ? "min" : k === "2" ? "half" : k === "3" ? "pot" : k === "4" ? "all" : "";
      if (preset && !raiseB.disabled) { setAmount(sizeNow(preset)); requeue(); return true; }
      return false;
    };
    const keyUp = e => { if (shown && e.key === " " && peekOn && !peekLatched) setPeek(false); };
    window.addEventListener("keyup", keyUp, true);
    const dispose = () => {
      if (actionsSize) actionsSize.disconnect();
      show(false);
      for (const host of tab ? [el, tab] : [el]) { host.removeEventListener("click", onClick); host.removeEventListener("input", onInput); }
      amount.removeEventListener("focus", onAmountFocus); amount.removeEventListener("keydown", onAmountKey); amount.removeEventListener("change", typed); amount.removeEventListener("blur", typed);
      canvas.removeEventListener("pointerdown", down, true); canvas.removeEventListener("pointermove", hover); canvas.removeEventListener("pointerleave", unhover);
      window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("pointerdown", notePress, true); window.removeEventListener("keyup", keyUp, true);
      for (const [type, fn] of POT_EVENTS) betweenCards.removeEventListener(type, fn);
      potEls = []; potFives = []; boardEls = [];
      emotes.replaceChildren(); hand.replaceChildren(); handKey = ""; boardEl.replaceChildren(); boardKey = 0; betweenCards.replaceChildren(); cardsKey = "";
      for (const k in lines) delete lines[k];
      snap = null; botsEl.remove();
    };
    return { show, setMode, update, frame, setBoard, between, dealing, draw, key, setPeek, closeEmotes, dispose,
      get shown() { return shown; }, get view() { return view; }, get peeking() { return peekOn; } };
  };
  // The Controls dialog's rows while seated in 3D (`H` is BL.controlsHelp).
  const help = (H, touch) => touch ? [
    H.row([], "Look round the table", "Drag"), H.row([], "Peek at your cards", "Press and hold your cards, or Peek"), H.row([], "See the board's cards up close", "Press and hold the board"),
    H.row([], "Fold, check or call, bet or raise", "Buttons on your turn"), H.row([], "3D first person or the 2D table", "View buttons"),
    H.row([], "Stand up", "Stand up")
  ] : [
    H.row(["f"], "Fold"), H.row(["c"], "Check or call"), H.row(["r"], "Bet or raise to the amount chosen"),
    H.row(["1", "2", "3", "4"], "Bet size: min, half pot, pot, all in"), H.row([" "], "Hold to peek at your cards"), H.row(["p"], "Peek on or off"),
    H.row(["arrowleft", "arrowright", "arrowup", "arrowdown"], "Look round the table"), H.row([], "Look round the table", "Drag"), H.row([], "See the board's cards up close", "Point at the board"),
    H.row(["t"], "Open the table panel"), H.row(["a"], "Auto deal on or off"), H.row(["d"], "Deal the next hand (auto deal off)"), H.row(["o"], "Sit out on or off"),
    H.row(["escape"], "Stand up")
  ];
  BL.pokerSeated = Object.freeze({ VIEWS, VIEW_KEY, savedView, saveView, faceCards, create, help });
})();
