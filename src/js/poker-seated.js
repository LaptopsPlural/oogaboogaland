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
  // A turn clock's colour, wherever it shows (the rail's ring, the gold line's disc, the marker over the acting head and
  // its seconds): the visitor's own turn green to yellow to red as `fraction` (1 to 0) drains, another seat's violet,
  // the time bank blue.
  const CLOCK_COLOURS = Object.freeze({ green: "#4fd08f", yellow: "#f2c14e", red: "#ff6a4a", other: "#b48cff", bank: "#8cdcf9" });
  const stageOf = (mine, bank, fraction) => bank ? "bank" : !mine ? "other" : fraction > 0.5 ? "green" : fraction > 0.25 ? "yellow" : "red";
  // Countdown numbers drawn on the overlay, made once.
  const DIGITS = Array.from({ length: 100 }, (_, i) => String(i)), SECONDS = DIGITS.map(d => d + "s");
  // The marker's seconds stand over its gem (0.2 tall), their foot MARK_TEXT over its point.
  const LABEL_Y = 1.05, MARK_TEXT = 0.27;
  // The board on the felt counts as pointed at BOARD_PAD (metres) outside its cards' edges.
  const BOARD_PAD = 0.06;

  // `act(name, value, version)` runs a table action ("fold", "call", "raise", "auto", "sitout"); `stand()` asks to stand;
  // `emote(id)` sends an emote and answers whether it went; `setView(mode)` asks the scene for a view; `peek(on)` sets
  // the visitor's peek; `canvas` is the 3D canvas, where a press on the visitor's own cards peeks while it is held.
  // The emote row's scrolling, wired on the first visit and kept with the row for the page life.
  let rowScroll = null;
  const create = ({ act, emote, setView, peek, stand, tools, canvas, hud, faceFor = null }) => {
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
    // and Stand up to its right, sharing the row (alone, it takes the row).
    { const row = plan.querySelector("div"), standB = find('[data-seated-act="stand"]'); if (sitB && row && sitB.parentNode !== row) row.prepend(sitB); if (sitB && standB && sitB.nextElementSibling !== standB) sitB.after(standB); }
    // The visitor's turn with its clock, their numbers and the seat's buttons stand at the top of the betting panel,
    // over its emotes, moved there once for the page life; the panel at the bottom left keeps the players and the board.
    let mineEl = actions.querySelector(".poker-seated-mine");
    if (!mineEl) { mineEl = document.createElement("div"); mineEl.className = "poker-seated-mine"; actions.prepend(mineEl); }
    for (const n of [turn, clockEl, el.querySelector(".poker-seated-own > dl, .poker-seated-mine > dl"), result, plan]) if (n) mineEl.appendChild(n);
    const botsCount = botsEl.querySelector('[data-seated="bots-count"]'), botsNote = botsEl.querySelector('[data-seated="bots-note"]'), botAddB = botsEl.querySelector('[data-seated-act="bot-add"]'), botRemoveB = botsEl.querySelector('[data-seated-act="bot-remove"]');
    const emoteB = find('[data-seated-act="emote"]'), viewBs = findAll("[data-seated-view]");
    const sizeBs = findAll("[data-seated-size]");
    // The emote button stands left of Sit out in the seat's row, and opens the emotes along the betting panel's top,
    // folded away until it is pressed (and again when it is pressed again or the visitor leaves the seat).
    const emoteBox = emoteRow && emoteRow.closest(".poker-seated-emote-row");
    if (emoteBox) {
      const row = plan.querySelector("div"); if (row && sitB && emoteB.nextElementSibling !== sitB) sitB.before(emoteB);
      emoteB.hidden = false; emoteBox.hidden = true; emoteB.setAttribute("aria-expanded", "false");
    }
    const lines = Object.create(null);
    const write = (node, key, text) => { if (lines[key] !== text) { lines[key] = text; node.textContent = text; } };
    // The player rail, broadcast style, at the top of the panel at the bottom left: a row a seated player in seat order,
    // each its place (D, SB, BB or its seat), face, name, two card slots (backs while in the hand; faces for the
    // visitor's own and, as `faceCards` allows, anyone's shown at showdown), stack and this round's bet, with the turn,
    // folds, all-ins and the winners marked. Built once a visit; `rail` writes a row only when what it shows changed.
    // Folded away to its header by a press on it, this browser's choice (localStorage RAIL_KEY).
    const RAIL_KEY = "ooga-poker-players", ownPanel = el.querySelector(".poker-seated-own"), railEl = document.createElement("section"), railRows = [];
    railEl.className = "poker-players"; railEl.setAttribute("aria-label", "Players at the table");
    railEl.innerHTML = '<button type="button" class="poker-players-head" data-seated-act="rail" aria-expanded="true"><span>Players</span><b></b><i aria-hidden="true"></i></button><ol class="poker-players-list"></ol>';
    const railHead = railEl.querySelector(".poker-players-head"), railCount = railHead.querySelector("b"), railList = railEl.querySelector("ol");
    for (let j = 0; j < BL.pokerRules.SEATS; j++) {
      const li = document.createElement("li"); li.className = "poker-players-row"; li.hidden = true;
      li.innerHTML = '<span class="poker-players-pos"></span><span class="poker-players-pfp" aria-hidden="true"><canvas class="poker-players-face" width="96" height="96"></canvas><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16.5" pathLength="100"/></svg><b></b></span><span class="poker-players-who"><b></b><small></small></span><span class="poker-players-cards"><span class="poker-seated-card"></span><span class="poker-seated-card"></span></span><span class="poker-players-chips"><b></b><small></small></span>';
      const [pos, pfp, who, cards, chipsBox] = li.children;
      railRows.push({ li, pos, pfp, face: pfp.firstChild, ring: pfp.querySelector("circle"), num: pfp.lastChild, name: who.children[0], note: who.children[1], slots: [...cards.children], stack: chipsBox.children[0], bet: chipsBox.children[1], key: "", cardKey: "-", faceKey: "-" });
      railList.appendChild(li);
    }
    let railOpen = true;
    try { railOpen = localStorage.getItem(RAIL_KEY) !== "0"; } catch { /* storage refused: open */ }
    const setRail = on => { railOpen = on; railEl.toggleAttribute("data-closed", !on); railHead.setAttribute("aria-expanded", String(on)); ownPanel.toggleAttribute("data-rail", on); };
    if (ownPanel) { ownPanel.prepend(railEl); setRail(railOpen); }
    // The panel's top edge is a grip: dragged up or down (or the arrow keys on it) it gives the rail's list more or less
    // of the screen, a row's height at a time from the keys, kept for this browser (localStorage GRIP_KEY); a double
    // press puts it back. The style sheet still holds the list to the room the screen has.
    const GRIP_KEY = "ooga-poker-rail-h", GRIP_MIN = 46, grip = document.createElement("div");
    grip.className = "poker-players-grip"; grip.tabIndex = 0; grip.setAttribute("role", "separator"); grip.setAttribute("aria-orientation", "horizontal");
    grip.setAttribute("aria-label", "Players list height: drag, or use the up and down arrow keys"); grip.title = "Drag to resize";
    const setRailH = h => {
      if (!(h > 0)) { ownPanel.style.removeProperty("--poker-rail-h"); try { localStorage.removeItem(GRIP_KEY); } catch { /* storage refused */ } return; }
      h = Math.round(Math.max(GRIP_MIN, Math.min(railList.scrollHeight, window.innerHeight, h)));
      ownPanel.style.setProperty("--poker-rail-h", h + "px");
      try { localStorage.setItem(GRIP_KEY, String(h)); } catch { /* storage refused: this page only */ }
    };
    let gripY = -1, gripH = 0;
    grip.addEventListener("pointerdown", e => { if (e.button !== 0) return; e.preventDefault(); gripY = e.clientY; gripH = railList.offsetHeight; grip.setPointerCapture(e.pointerId); grip.dataset.drag = ""; });
    grip.addEventListener("pointermove", e => { if (gripY >= 0) setRailH(gripH + gripY - e.clientY); });
    const gripUp = () => { gripY = -1; delete grip.dataset.drag; };
    grip.addEventListener("pointerup", gripUp); grip.addEventListener("pointercancel", gripUp);
    grip.addEventListener("dblclick", () => setRailH(0));
    grip.addEventListener("keydown", e => {
      const d = e.key === "ArrowUp" ? GRIP_MIN : e.key === "ArrowDown" ? -GRIP_MIN : 0;
      if (!d) return;
      e.preventDefault(); e.stopPropagation(); setRailH(railList.offsetHeight + d);
    });
    if (ownPanel) {
      ownPanel.prepend(grip);
      let saved = 0; try { saved = Number(localStorage.getItem(GRIP_KEY)) || 0; } catch { /* storage refused */ }
      if (saved >= GRIP_MIN) ownPanel.style.setProperty("--poker-rail-h", saved + "px");
    }
    // Its right edge is a second grip, for the panel's width: dragged out (or the arrow keys on it) the rail and its board
    // give the width they gain to their cards (the labels growing at 0.4 of their rate), by `--poker-rail-k` from 1 (its 300px) to WIDE_MAX, kept for this
    // browser (localStorage WIDE_KEY); a double press puts it back. The style sheet keeps it inside the screen.
    const WIDE_KEY = "ooga-poker-rail-k", WIDE_MAX = 1.5, WIDE_STEP = 0.1, wgrip = document.createElement("div");
    wgrip.className = "poker-players-wgrip"; wgrip.tabIndex = 0; wgrip.setAttribute("role", "separator"); wgrip.setAttribute("aria-orientation", "vertical");
    wgrip.setAttribute("aria-label", "Players panel width: drag, or use the left and right arrow keys"); wgrip.title = "Drag to widen";
    let railK = 1;
    const widen = (k, keep = true) => {
      railK = Math.round(Math.max(1, Math.min(WIDE_MAX, k)) * 100) / 100;
      if (railK > 1) { ownPanel.style.setProperty("--poker-rail-k", String(railK)); ownPanel.dataset.wide = ""; }
      else { ownPanel.style.removeProperty("--poker-rail-k"); delete ownPanel.dataset.wide; }
      if (keep) try { if (railK > 1) localStorage.setItem(WIDE_KEY, String(railK)); else localStorage.removeItem(WIDE_KEY); } catch { /* storage refused: this page only */ }
    };
    let wideX = -1, wideK = 1, wideW = 300;
    wgrip.addEventListener("pointerdown", e => { if (e.button !== 0) return; e.preventDefault(); wideX = e.clientX; wideK = railK; wideW = ownPanel.offsetWidth; wgrip.setPointerCapture(e.pointerId); wgrip.dataset.drag = ""; });
    wgrip.addEventListener("pointermove", e => { if (wideX >= 0) widen(wideK * (wideW + e.clientX - wideX) / wideW); });
    const wideUp = () => { wideX = -1; delete wgrip.dataset.drag; };
    wgrip.addEventListener("pointerup", wideUp); wgrip.addEventListener("pointercancel", wideUp);
    wgrip.addEventListener("dblclick", () => widen(1));
    wgrip.addEventListener("keydown", e => {
      const d = e.key === "ArrowRight" ? WIDE_STEP : e.key === "ArrowLeft" ? -WIDE_STEP : 0;
      if (!d) return;
      e.preventDefault(); e.stopPropagation(); widen(railK + d);
    });
    if (ownPanel) {
      ownPanel.appendChild(wgrip);
      let saved = 1; try { saved = Number(localStorage.getItem(WIDE_KEY)) || 1; } catch { /* storage refused */ }
      widen(saved, false);
    }
    // The board under the rail, at the panel's foot: the street it is on over the five cards, a slot for each still to come.
    const boardBox = document.createElement("section"); boardBox.className = "poker-players-board"; boardBox.setAttribute("aria-label", "Board");
    boardBox.innerHTML = '<p class="poker-players-stage"><span></span><b></b></p><div class="poker-players-five"></div>';
    const stageEl = boardBox.firstChild.firstChild, potLine = boardBox.firstChild.lastChild, boardSlots = [];
    for (let k = 0; k < 5; k++) { const n = document.createElement("span"); n.className = "poker-seated-card"; boardBox.lastChild.appendChild(n); boardSlots.push(n); }
    let boardSlotKey = "-";
    if (ownPanel) ownPanel.appendChild(boardBox);
    const railCard = (slot, c) => {
      slot.replaceChildren(); delete slot.dataset.rank; delete slot.dataset.suit; delete slot.dataset.red;
      if (c === undefined) { slot.dataset.empty = ""; slot.removeAttribute("aria-label"); return; }
      delete slot.dataset.empty; slot.setAttribute("role", "img"); slot.setAttribute("aria-label", c === null ? "Card face down" : BL.pokerCards.label(c)); slot.appendChild(BL.pokerCards.svg(c));
      // A face in the rail is its rank over its suit, centred and large (the stylesheet hides the drawn face for it).
      if (c === null) return;
      const face = BL.pokerRules.cardName(c);
      slot.dataset.rank = face[0] === "T" ? "10" : face[0]; slot.dataset.suit = face.slice(1); slot.dataset.red = String(c >= 13 && c < 39);
    };
    const rail = (s, seat) => {
      railFresh();
      const R = BL.pokerRules, board = s.board, full = board.length === 5 && board.every(Number.isInteger);
      let seated = 0;
      for (let j = 0; j < railRows.length; j++) {
        const row = railRows[j], p = s.seats[j];
        if (row.li.hidden !== !p) row.li.hidden = !p;
        if (!p) continue;
        seated++;
        const winner = !!p.inHand && !!s.result && s.result.pots.some(q => !q.refund && q.winners.includes(j)), allIn = p.inHand && !p.folded && p.stack === 0 && !s.result;
        const mine = j === seat && p.inHand && p.cards.length === 2 && p.cards.every(Number.isInteger);
        const faces = mine ? p.cards : faceCards(s, j, seat, false);
        const shown = !!faces && full && (!!s.result && !!s.result.revealed || mine);
        const handName = shown ? R.evaluate(faces.concat(board)).name : "";
        const name = s.result && s.result.names && s.result.names[j] || p.name;
        const pos = j === s.dealer ? "D" : j === s.smallBlind ? "SB" : j === s.bigBlind ? "BB" : String(j + 1);
        // (the visitor's own row says what they hold as it stands, the line the big cards under the rail carried)
        const holding = j === seat && !p.folded && lines.handName || "";
        const note = winner ? handName || "Wins the pot" : p.folded ? "Folded" : s.result && handName ? handName : allIn ? holding || "All in" : holding || handName || p.lastAction || (j === s.turn ? "Thinking\u2026" : "");
        const bet = winner ? "+" + chips(s.result.awards[j]) : p.roundBet ? chips(p.roundBet) : "";
        const turnNow = j === s.turn && !s.result;
        const key = pos + "|" + name + "|" + note + "|" + bet + "|" + p.stack + "|" + turnNow + p.folded + allIn + winner + (j === seat);
        if (key !== row.key) {
          row.key = key; row.pos.textContent = pos; row.pos.dataset.kind = pos.length === 1 && pos !== "D" ? "seat" : pos;
          row.name.textContent = name; row.name.title = name; row.note.textContent = note;
          row.stack.textContent = allIn ? "ALL IN" : chips(p.stack); row.bet.textContent = bet; row.bet.hidden = !bet;
          const li = row.li.classList;
          li.toggle("turn", turnNow); li.toggle("folded", !!p.folded); li.toggle("allin", allIn); li.toggle("winner", winner); li.toggle("yours", j === seat);
          li.toggle("lost", !!s.result && !!s.result.revealed && !!p.inHand && !p.folded && !winner);
        }
        // A card shows in the rail only once the dealer has it down on the felt in front of the seat (`railLanded`).
        // The visitor's own cards stay after a fold, faded with their row (`.folded`); anyone else's go with the muck.
        const down = railLanded >> 2 * j & 3;
        const cardKey = !p.inHand ? "" : p.folded && !(j === seat && faces) ? "x" : (faces ? faces.join(",") : "b") + down;
        if (cardKey !== row.cardKey) { row.cardKey = cardKey; for (let k = 0; k < 2; k++) railCard(row.slots[k], cardKey === "" || cardKey === "x" || !(down >> k & 1) ? undefined : faces ? faces[k] : null); }
        const f = faceFor ? faceFor(j, p) : null, faceKey = f ? f.key : "";
        if (faceKey !== row.faceKey) { row.faceKey = faceKey; row.face.hidden = !f; if (f) f.paint(row.face); }
      }
      write(railCount, "railCount", seated + " seated");
      write(stageEl, "stage", STREET[s.phase] || s.phase);
      write(potLine, "potLine", s.pot ? "Pot " + chips(s.pot) : "");
      // The board's cards likewise, each once it lies face up on the felt (`railBoard`).
      let bk = "";
      for (let k = 0; k < 5; k++) bk += (Number.isInteger(board[k]) && railBoard[k] === board[k] ? board[k] : -1) + ",";
      if (bk !== boardSlotKey) { boardSlotKey = bk; for (let k = 0; k < 5; k++) railCard(boardSlots[k], Number.isInteger(board[k]) && railBoard[k] === board[k] ? board[k] : undefined); }
    };
    // What the dealer has put down this hand (`railHand`), kept once down so a card gathered in at the hand's end stays
    // in the rail: each seat's two cards (two bits a seat, from the scene each frame, `setLanded`) and each board card
    // as it lies face up (`setBoard`). The rail is redrawn only when one of them first comes down.
    let railLanded = 0, railHand = -1;
    const railBoard = new Int8Array(5).fill(-1);
    const railFresh = () => {
      if (!snap || snap.hand === railHand) return false;
      railHand = snap.hand; railLanded = 0; railBoard.fill(-1);
      return true;
    };
    const setLanded = mask => {
      const fresh = railFresh(), next = railLanded | mask;
      if (next !== railLanded || fresh) { railLanded = next; if (snap) rail(snap, own); }
    };
    let shown = false, view = "first", snap = null, own = -1, version = -1, peekOn = false, peekLatched = false, pointer = -1;
    // Whether the visitor holds cards to peek at, from the scene each frame: without them Peek is off and does nothing.
    let holding = false;
    peekB.disabled = true;
    // The betting choices: on the visitor's turn they act; while they wait to act (`waiting`) the same panel stays up
    // and a press chooses the move to make in turn (`queued`, the scene's pre-action, its raise at `queuedAmount`).
    // `owed` is what a call costs and `lo` to `hi` the raise's street totals, the turn's own or, while waiting, the
    // most they could need: twice the bet (a blind with none), never under the real minimum, to all in.
    // Between hands: who took the pot and with what, and how long until the next deal, shown from the moment the dealer
    // shows the result (never ahead of it) until the next hand. The lines are made on a table change; the scene says
    // each frame whether the card is up and the seconds left (-1 unknown), and the DOM is written only when those change.
    const betweenEl = by("between"), betweenTitle = by("between-title"), betweenSub = by("between-sub"), betweenNext = by("between-next"), betweenCards = by("between-cards");
    // `deal`: the practice table waits for the visitor to deal (auto deal off), so the card offers Deal next hand.
    const dealB = betweenEl.querySelector('[data-seated-act="start"]');
    // The same, across the betting panel's foot in place of its three buttons in the Table view (style.css), where the
    // table shows the result itself and the card is left out.
    const dealRow = actions.querySelector(".poker-seated-deal-row");
    // Whose turn the line over the visitor's numbers names (`turnText`), or while the dealer shuffles or deals the hole
    // cards, the seconds that has left (`dealingIn`, -1 while it does neither), from the scene each frame.
    let turnText = "", dealingIn = -1;
    // While the dealer shuffles or deals (`word`, "Shuffling" or "Dealing", the line's whole text, the seconds being the
    // clock's), the clock's place counts it down in grey
    // (`left` seconds, its bar from where it began, `dealMax`), and the turn's clock takes the place back once the cards
    // are down; the place stands even when empty (`data-off`), so the panel never changes height.
    let dealMax = 0, dealWord = "";
    const dealing = (left, word = "Dealing") => {
      const seconds = left >= 0 ? Math.ceil(left) : -1;
      // (handing the place back, its last picture stays up until the turn's clock repaints it, so it never blinks out)
      if (seconds < 0) { if (dealingIn >= 0) { dealingIn = -1; dealMax = 0; dealWord = ""; clockStage = ""; clockStep = clockShown = -2; write(turn, "turn", turnText); } return; }
      if (word !== dealWord) { dealWord = word; dealMax = 0; dealingIn = -2; }
      if (left > dealMax) dealMax = left;
      if (seconds !== dealingIn) { dealingIn = seconds; write(turn, "turn", word); clockNum.textContent = SECONDS[Math.min(99, seconds)]; }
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
      betweenOn = on; betweenIn = seconds; betweenDeal = deal; betweenShuffle = shuffle; betweenEl.hidden = !on; dealB.hidden = dealRow.hidden = !deal;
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
    const mark = { on: false, x: 0, y: 0, z: 0, seconds: -1, bank: false, fraction: 1 };
    // The turn timer on the gold betting line in first person: a disc lying on the felt, centred on the line
    // (`ZONES.line`) in front of the acting seat, its ring draining in the clock's colours with the seconds in it.
    // It glides round the line in the order of play to whoever's turn comes next (`lineAt`, the line's angle; `lineGoal`
    // the acting seat's), and comes up where it is after a pause of LINE_REST seconds or more.
    const LINE_DISC = 0.1, LINE_SEGS = 32, LINE_EASE = 6, LINE_REST = 2;
    const lineTheta = new Float32Array(9), lineX = new Float32Array(LINE_SEGS), lineY = new Float32Array(LINE_SEGS);
    const lineCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lineAt = 0, lineSeen = -1e9, lineLast = 0, lineDir = 1, lineFlat = "";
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
    const shut = emoteBox || emotes;
    const closeEmotes = () => { if (shut.hidden) return false; shut.hidden = true; emoteB.setAttribute("aria-expanded", "false"); return true; };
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
      if (b === railHead) { setRail(!railOpen); try { localStorage.setItem(RAIL_KEY, railOpen ? "1" : "0"); } catch { /* storage refused: the choice lasts the visit */ } return; }
      if (b.dataset.seatedSize) { setAmount(sizeNow(b.dataset.seatedSize)); requeue(); return; }
      if (b.dataset.seatedEmote) { if (emoteScroll && emoteScroll.dragged(e)) return; if (!emoteBox) closeEmotes(); if (!emote(b.dataset.seatedEmote)) write(result, "result", "Emote not sent. Try again in a moment."); return; }
      const name = b.dataset.seatedAct;
      if (name === "peek") { setPeek(!peekOn, true); return; }
      if (name === "emote") { pressOnEmote = false; if (!closeEmotes()) { shut.hidden = false; emoteB.setAttribute("aria-expanded", "true"); } return; }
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
      lineFlat = `800 112px ${mono}`;
      const seats = BL.pokerModels.SEATS;
      for (let j = 0; j < 9; j++) lineTheta[j] = Math.atan2(seats[j].edgeZ / BL.pokerModels.EDGE_B, seats[j].edgeX / BL.pokerModels.EDGE_A);
      let d = lineTheta[1] - lineTheta[0];
      d = Math.atan2(Math.sin(d), Math.cos(d)); lineDir = d >= 0 ? 1 : -1;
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
      const b = s.blinds || [BL.pokerRules.SMALL, BL.pokerRules.BIG];
      write(blinds, "blinds", "Blinds " + chips(b[0]) + " / " + chips(b[1]));
      const acting = s.turn >= 0 ? s.seats[s.turn] : null;
      const alone = !opts.live && !!me && s.seats.every(p => !p || p === me);
      // Sat down at a hosted table before the server has given the visitor the chair (`opts.claim`): its link coming up,
      // then the seat asked for.
      // (another seat's turn names that player beside the clock, in its violet, as the ring round their face shows it)
      turnText = opts.claim === "connect" ? "Connecting to the table\u2026" : opts.claim ? "Taking your seat\u2026" : mine ? "Your turn" : acting ? acting.name || "Seat " + (s.turn + 1) : alone ? "Add a bot or wait for players" : s.result ? "Hand complete" : "Waiting for the deal";
      write(turn, "turn", dealingIn >= 0 ? dealWord : turnText); turn.title = turn.textContent;
      write(stack, "stack", me ? chips(me.stack) : "—");
      write(pot, "pot", chips(s.pot));
      write(call, "call", mine && l.call ? chips(Math.min(l.call, me.stack)) : "—");
      // Who took the pot is the winner card's to say, not a line here.
      write(result, "result", "");
      // (no result yet: the card only shows before a first hand to deal it, so it says the table is ready)
      if (s.result) resultLines(s, seat); else { titleText = "Ready to deal"; subText = ""; showCards(null, null, null); }
      betweenIn = -2;
      showHand(s);
      rail(s, seat);
      // Still to act in a hand under way but not on turn, the choices stay up as the move to make in turn: Check/Fold
      // (a fold once a bet is owed), a check or a call of the bet as it stands, or a raise to the amount chosen. The
      // scene takes it the moment the turn comes and drops it if the bet or the street changes first.
      waiting = !mine && !!me && me.inHand && !me.folded && me.stack > 0 && s.turn >= 0 && !s.result && (me.state || "playing") === "playing" && !opts.held;
      // Between hands, or out of this one, the panel stays where it is with every choice in it disabled (`idle`), so
      // nothing over the view moves from hand to hand.
      idle = !mine && !waiting;
      if (actions.hidden) actions.hidden = false;
      actions.dataset.mode = mine ? "turn" : waiting ? "wait" : "idle";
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
      // the refill when out of chips.
      plan.hidden = !me; releaseAt = 0;
      if (me) {
        // Sitting out: the blinds it has missed (the rules' `owe`, posted on coming back) and, at a live table, the wish
        // for the next deal and the time left before the seat is let go (`releaseAt`, counted down in `frame`).
        const owe = me.owe || 0, owed = owe === 3 ? "BB + SB" : owe & 2 ? "BB" : owe ? "SB" : "";
        outNote = state === "sittingOut" ? opts.sitWish === 2 ? "Back next hand" : "Sitting out" + (owed ? " · missed " + owed : "") : "";
        releaseAt = state === "sittingOut" && opts.sitWish !== 2 && opts.releaseAt > 0 && opts.now ? opts.releaseAt : 0; releaseNow = opts.now; releaseShown = -1;
        write(planNote, "plan", broke ? me.rack ? "Out of chips: refill from your rack" : "Out of chips: refill free" : state === "sittingOut" ? outNote : state === "waiting" ? "Joining after this hand" : state === "postBB" ? owe ? "Posting missed " + owed + " next hand" : "Posting BB next hand" : planning ? "Waiting for the BB" : "");
        postB.hidden = waitB.hidden = !planning || broke || !!owe; backB.hidden = state !== "sittingOut" || broke; refillB.hidden = !broke;
        backB.setAttribute("aria-pressed", String(opts.sitWish === 2));
        write(backB, "backB", owed ? "I’m back · post " + owed : "I’m back");
        // As the 2D panel's: a refill takes the visitor's own racked chips first, free ones only past them.
        if (broke) write(refillB, "refill", me.rack ? "Refill to " + chips(BL.pokerRules.BUY_IN) + " · your rack" : "Refill chips (free)");
        postB.setAttribute("aria-pressed", String(me.plan === "post")); waitB.setAttribute("aria-pressed", String(me.plan === "wait"));
      }
      // In a hand, Sit out next hand: pressed, it stays lit until the deal it sits the visitor out of (pressed again, it
      // is dropped).
      sitB.setAttribute("aria-pressed", String(!!me && (!!me.sitNext || opts.sitWish === 1))); sitB.hidden = !me || planning || broke || state === "sittingOut";
      write(sitB, "sitB", "Sit out");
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
    // A live seat sitting out: when the host lets it go (s on the server's clock, `releaseNow`), its note counted down
    // each second in `frame`.
    let releaseAt = 0, releaseNow = null, releaseShown = -1, outNote = "";
    // The acting seat's clock in the rail too: a thin ring draining round their face with the seconds over it, in the
    // bar's colours (the visitor's own turn included), written only when its step, stage or number changes.
    let ringAt = -1, ringStep = -2, ringStage = "", ringShown = -2;
    const showRing = (j, seconds, stage, step) => {
      if (j !== ringAt) {
        if (ringAt >= 0) { railRows[ringAt].pfp.removeAttribute("data-stage"); railRows[ringAt].num.textContent = ""; }
        ringAt = j; ringStep = ringShown = -2; ringStage = "";
      }
      if (j < 0) return;
      const row = railRows[j];
      if (stage !== ringStage) { ringStage = stage; row.pfp.dataset.stage = stage; }
      if (step !== ringStep) { ringStep = step; row.ring.style.strokeDashoffset = String(100 - step); }
      if (seconds !== ringShown) { ringShown = seconds; row.num.textContent = String(Math.min(99, seconds)); }
    };
    const showClock = (seconds, bank, fraction) => {
      const on = seconds >= 0, mine = on && !!snap && own >= 0 && snap.turn === own;
      if (!on || !snap || snap.turn < 0) showRing(-1);
      else showRing(snap.turn, seconds, (bank ? "bank" : fraction > 0.5 ? "green" : fraction > 0.25 ? "yellow" : "red") + (mine ? " mine" : ""), Math.round(Math.max(0, Math.min(1, fraction)) * 100));
      if (dealingIn >= 0) return;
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
      mark.on = on; mark.x = x; mark.y = y; mark.z = z; mark.seconds = seconds; mark.bank = bank; mark.fraction = fraction;
      showClock(on ? seconds : -1, bank, fraction);
      if (releaseAt > 0 && !broke) {
        const left = Math.max(0, Math.ceil(releaseAt - releaseNow()));
        if (left !== releaseShown) { releaseShown = left; write(planNote, "plan", outNote + " · seat kept " + ((left / 60) | 0) + ":" + String(left % 60).padStart(2, "0")); }
      }
      cardsAt.on = !!quad; if (quad) cardsAt.quad.set(quad);
      if (holding !== !!held) { holding = !!held; peekB.disabled = !holding; if (!holding && peekOn) setPeek(false); }
    };
    // Board card k as it lies on the felt this frame: its card face up, or -1 while it is not there or not turned.
    const setBoard = (k, card) => {
      boardAt[k] = card;
      const fresh = railFresh();
      if (card >= 0 && railBoard[k] !== card) { railBoard[k] = card; if (snap) rail(snap, own); }
      else if (fresh && snap) rail(snap, own);
    };
    // The overlay: per-seat labels at chest height (off the felt, under the faces) and the countdown over the marker.
    // The view's projection is at hand here, so the board's 2D strip follows the pointer from here too.
    const draw = (c, project) => {
      if (view === "2d") return;
      if (shown) showBoard(overBoard(project));
      if (!mark.on && !(labelsWanted && shown)) return;
      labelFonts();
      c.save();
      if (shown && mark.on && mark.seconds >= 0 && snap && snap.turn >= 0 && tableAt >= 0) drawLine(c, project);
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
          c.fillStyle = CLOCK_COLOURS[stageOf(!!snap && own >= 0 && snap.turn === own, mark.bank, mark.fraction)]; c.fillText(n, at.x, at.y);
        }
      }
      c.restore();
    };
    // The gold line's timer (see `lineAt`), drawn under the labels: the disc's edge projected point by point, so it lies
    // flat on the felt in perspective, the drain starting from the side toward the table's middle.
    const drawLine = (c, project) => {
      const now = performance.now() / 1000, dt = Math.min(0.1, Math.max(0, now - lineLast)), goal = lineTheta[snap.turn];
      lineLast = now;
      if (now - lineSeen > LINE_REST) lineAt = goal;
      else {
        let d = (goal - lineAt) * lineDir;
        d -= Math.floor(d / (2 * Math.PI)) * 2 * Math.PI;
        if (d > 1e-4) lineAt += lineDir * d * (lineCalm.matches ? 1 : 1 - Math.exp(-LINE_EASE * dt));
      }
      lineSeen = now;
      const M = BL.pokerModels, T = M.TABLES[tableAt], L = M.ZONES.line, y = M.FELT_Y + 0.006;
      const cx = T.x + L.a * Math.cos(lineAt), cz = T.z + L.b * Math.sin(lineAt);
      // The ring starts on the side facing the table's middle and drains clockwise as seen from above.
      const start = Math.atan2(-Math.sin(lineAt) * L.a, -Math.cos(lineAt) * L.b);
      for (let k = 0; k < LINE_SEGS; k++) {
        const a = start + k * 2 * Math.PI / LINE_SEGS, at = project(cx + LINE_DISC * Math.cos(a), y, cz + LINE_DISC * Math.sin(a));
        if (!at) return;
        lineX[k] = at.x; lineY[k] = at.y;
      }
      const centre = project(cx, y, cz);
      if (!centre) return;
      // (copied: the projection may hand back one shared point)
      const sx = centre.x, sy = centre.y;
      let rx = 0, low = 0;
      for (let k = 0; k < LINE_SEGS; k++) { rx = Math.max(rx, Math.abs(lineX[k] - sx)); low = Math.max(low, lineY[k]); }
      if (rx < 4) return;
      // The line in front of the visitor's own chair lies under the view's foot: the disc is lifted just on screen there.
      const lift = Math.min(0, (c.canvas.clientHeight || innerHeight) - 10 - low - rx * 0.4), mx = sx, my = sy + lift;
      if (lift) for (let k = 0; k < LINE_SEGS; k++) lineY[k] += lift;
      const mine = own >= 0 && snap.turn === own, f = Math.max(0, Math.min(1, mark.fraction));
      const colour = CLOCK_COLOURS[stageOf(mine, mark.bank, f)];
      const width = Math.max(2, Math.min(6, rx * 0.16));
      c.lineJoin = "round"; c.lineCap = "round";
      c.beginPath();
      for (let k = 0; k < LINE_SEGS; k++) k ? c.lineTo(lineX[k], lineY[k]) : c.moveTo(lineX[k], lineY[k]);
      c.closePath();
      c.fillStyle = "rgba(10,22,17,0.82)"; c.fill();
      c.lineWidth = width; c.strokeStyle = "rgba(255,255,255,0.14)"; c.stroke();
      const n = Math.round(f * LINE_SEGS);
      if (n > 0) {
        c.beginPath(); c.moveTo(lineX[0], lineY[0]);
        for (let k = 1; k <= n; k++) c.lineTo(lineX[k % LINE_SEGS], lineY[k % LINE_SEGS]);
        if (n >= LINE_SEGS) c.closePath();
        c.strokeStyle = colour; c.stroke();
      }
      // The seconds lie flat on the felt too, read from the acting seat: the felt's frame at the disc (in millimetres, its
      // x to that reader's right and its y toward them, the reader facing the line's inward normal) mapped onto the screen.
      let nx = -L.b * Math.cos(lineAt), nz = -L.a * Math.sin(lineAt);
      const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
      const right = project(cx - nz * LINE_DISC, y, cz + nx * LINE_DISC);
      if (!right) return;
      const ax = right.x - sx, ay = right.y - sy;
      const near = project(cx - nx * LINE_DISC, y, cz - nz * LINE_DISC);
      if (!near) return;
      const k = 1 / (LINE_DISC * 1000);
      c.save();
      c.transform(ax * k, ay * k, (near.x - sx) * k, (near.y - sy) * k, mx, my);
      c.font = lineFlat; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = mark.bank ? "#8cdcf9" : !mine ? "#cdb6ff" : mark.seconds <= 5 ? "#ff8a6a" : "#f4dda2";
      c.fillText(DIGITS[Math.min(99, mark.seconds)], 0, 6);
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
      showRing(-1); snap = null; botsEl.remove(); railEl.remove(); boardBox.remove(); grip.remove(); wgrip.remove();
      if (ownPanel) { ownPanel.removeAttribute("data-rail"); ownPanel.removeAttribute("data-wide"); ownPanel.style.removeProperty("--poker-rail-k"); }
    };
    return { show, setMode, update, frame, setBoard, setLanded, between, dealing, draw, key, setPeek, closeEmotes, dispose,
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
  BL.pokerSeated = Object.freeze({ CLOCK_COLOURS, clockStage: stageOf, VIEWS, VIEW_KEY, savedView, saveView, faceCards, create, help });
})();
