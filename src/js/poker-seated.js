// The Ember Den's seated game in 3D (#959 parts 9 and 14): the visitor plays from their Ooga's own view in the chair,
// first or third person, with the 2D table panel one button away. This module is the screen-edge HUD for it (the
// table's facts, the visitor's stack, pot and price, the third person's inset of their own hand, the view switch, and
// on their turn the betting actions), the small per-seat labels and the turn marker's countdown drawn on the overlay,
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
  const VIEW_KEY = "ooga-poker-seat-view", VIEWS = Object.freeze(["first", "third", "2d"]);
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
  // Quick bet sizes as street totals, as the 2D panel's (pot sizing includes the call first).
  const sizeOf = (s, preset) => {
    const l = s.legal; if (!l || !l.canRaise) return 0;
    const floor = Math.min(l.min, l.max);
    let amount = floor;
    if (preset === "all") amount = l.max;
    else if (preset === "half" || preset === "pot") amount = s.currentBet + Math.round((s.pot + l.call) * (preset === "half" ? 0.5 : 1));
    return Math.max(floor, Math.min(l.max, amount));
  };
  // Countdown numbers drawn on the overlay, made once.
  const DIGITS = Array.from({ length: 100 }, (_, i) => String(i));
  const LABEL_Y = 1.05, MARK_TEXT = 0.16;

  // `act(name, value, version)` runs a table action ("fold", "call", "raise", "auto", "sitout"); `stand()` asks to stand;
  // `emote(id)` sends an emote and answers whether it went; `setView(mode)` asks the scene for a view; `peek(on)` sets
  // the visitor's peek; `canvas` is the 3D canvas, where a press on the visitor's own cards peeks while it is held.
  const create = ({ act, emote, setView, peek, stand, canvas, hud }) => {
    const el = document.querySelector('[data-seated="root"]');
    const by = name => el.querySelector(`[data-seated="${name}"]`);
    const table = by("table"), street = by("street"), blinds = by("blinds"), turn = by("turn"), stack = by("stack"), pot = by("pot"), call = by("call");
    const hand = by("hand"), result = by("result"), actions = by("actions"), slider = by("slider"), amount = by("amount"), emotes = by("emotes");
    const foldB = el.querySelector('[data-seated-act="fold"]'), callB = el.querySelector('[data-seated-act="call"]'), raiseB = el.querySelector('[data-seated-act="raise"]');
    const peekB = el.querySelector('[data-seated-act="peek"]'), autoB = el.querySelector('[data-seated-act="auto"]'), sitB = el.querySelector('[data-seated-act="sitout"]');
    const plan = by("plan"), planNote = by("plan-note"), postB = el.querySelector('[data-seated-act="post"]'), waitB = el.querySelector('[data-seated-act="wait"]'), backB = el.querySelector('[data-seated-act="back"]');
    const emoteB = el.querySelector('[data-seated-act="emote"]'), viewBs = Array.from(el.querySelectorAll("[data-seated-view]"));
    const sizeBs = Array.from(el.querySelectorAll("[data-seated-size]"));
    const lines = Object.create(null);
    const write = (node, key, text) => { if (lines[key] !== text) { lines[key] = text; node.textContent = text; } };
    let shown = false, view = "first", snap = null, own = -1, version = -1, peekOn = false, peekLatched = false, pointer = -1;
    // The per-seat labels (name, then stack, bet and last action), built on a change and drawn every frame.
    const labelName = new Array(9).fill(""), labelInfo = new Array(9).fill(""), labelW = new Float32Array(9), labelOn = new Uint8Array(9);
    let tableAt = -1, labelsWanted = false, nameFont = "", infoFont = "", markFont = "", measure = null;
    // The turn marker's countdown, from the scene each frame: where the marker stands and the seconds left (-1 none),
    // and whether those seconds are the time bank's.
    const mark = { on: false, x: 0, y: 0, z: 0, seconds: -1, bank: false };
    // The visitor's own cards on screen, for a press that peeks: middle and radius in CSS pixels (r 0 when off screen).
    const cardsAt = { x: 0, y: 0, r: 0 };
    for (const e of BL.pokerEmotes.EMOTES) {
      const b = document.createElement("button"); b.type = "button"; b.dataset.seatedEmote = e.id; b.textContent = e.emoji; b.setAttribute("aria-label", e.name); emotes.appendChild(b);
    }
    const closeEmotes = () => { if (emotes.hidden) return false; emotes.hidden = true; emoteB.setAttribute("aria-expanded", "false"); return true; };
    if (hud) hud.dismissOutside(emotes, () => { if (!pressOnEmote) closeEmotes(); pressOnEmote = false; });
    let pressOnEmote = false;
    const notePress = e => { pressOnEmote = e.target instanceof Element && !!e.target.closest('[data-seated-act="emote"]'); };
    window.addEventListener("pointerdown", notePress, true);
    const setPeek = (on, latched = false) => {
      peekOn = !!on; peekLatched = peekOn && latched;
      peekB.setAttribute("aria-pressed", String(peekOn));
      peek(peekOn);
    };
    const raiseTo = () => Number(slider.value);
    const setAmount = v => {
      if (!snap || !snap.legal) return;
      const l = snap.legal, value = Math.max(Math.min(l.min, l.max), Math.min(l.max, Math.round(v)));
      slider.value = String(value);
      write(amount, "amount", chips(value));
      write(raiseB, "raise", (snap.currentBet ? "Raise to " : "Bet ") + chips(value) + " (R)");
    };
    const onClick = e => {
      const b = e.target.closest("button"); if (!b || b.disabled || !el.contains(b)) return;
      if (b.dataset.seatedView) { setView(b.dataset.seatedView); return; }
      if (b.dataset.seatedSize) { setAmount(sizeOf(snap, b.dataset.seatedSize)); return; }
      if (b.dataset.seatedEmote) { closeEmotes(); if (!emote(b.dataset.seatedEmote)) write(result, "result", "Emotes need the live room."); return; }
      const name = b.dataset.seatedAct;
      if (name === "peek") { setPeek(!peekOn, true); return; }
      if (name === "emote") { pressOnEmote = false; if (!closeEmotes()) { emotes.hidden = false; emoteB.setAttribute("aria-expanded", "true"); } return; }
      if (name === "auto") { act("auto", b.getAttribute("aria-pressed") !== "true"); return; }
      if (name === "stand") { b.blur(); stand(); return; }
      if (name) act(name, name === "raise" ? raiseTo() : 0, version);
      b.blur();
    };
    const onInput = e => { if (e.target === slider) setAmount(Number(slider.value)); };
    el.addEventListener("click", onClick); el.addEventListener("input", onInput);
    // A press on the visitor's own cards peeks while held (a drag that starts there peeks rather than looks); a press
    // anywhere else is left to the look, so looking round never acts.
    const down = e => {
      if (!shown || pointer !== -1 || !cardsAt.r || e.button > 0) return;
      const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (Math.hypot(x - cardsAt.x, y - cardsAt.y) > cardsAt.r) return;
      pointer = e.pointerId; e.stopPropagation(); e.preventDefault();
      setPeek(true);
    };
    const up = e => { if (e.pointerId !== pointer) return; pointer = -1; if (!peekLatched) setPeek(false); };
    canvas.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
    const show = on => {
      if (shown === !!on) return;
      shown = !!on; el.hidden = !shown;
      document.body.toggleAttribute("data-poker-seated-3d", shown);
      if (!shown) { closeEmotes(); if (peekOn) setPeek(false); pointer = -1; mark.on = false; labelsWanted = false; }
    };
    const setMode = mode => {
      view = mode;
      for (const b of viewBs) b.setAttribute("aria-pressed", String(b.dataset.seatedView === mode));
      el.dataset.view = mode;
      hand.hidden = mode !== "third";
    };
    // The visitor's own hand in the third person's inset: its faces (only the snapshot's own, never a peek's rule).
    let handKey = "";
    const showHand = s => {
      const p = own >= 0 ? s.seats[own] : null, cards = p && p.inHand && p.cards.length === 2 && p.cards.every(Number.isInteger) ? p.cards : null;
      const key = cards ? cards[0] + "," + cards[1] : p && p.inHand ? "backs" : "";
      if (key === handKey) return;
      handKey = key;
      hand.replaceChildren();
      if (!key) return;
      for (let i = 0; i < 2; i++) {
        const n = document.createElement("span"); n.className = "poker-seated-card";
        const c = cards ? cards[i] : null;
        n.setAttribute("role", "img"); n.setAttribute("aria-label", BL.pokerCards.label(c)); n.appendChild(BL.pokerCards.svg(c)); hand.appendChild(n);
      }
    };
    const labelFonts = () => {
      if (nameFont) return;
      const mono = getComputedStyle(document.documentElement).getPropertyValue("--mono").trim() || "ui-monospace, monospace";
      nameFont = `bold 11px ${mono}`; infoFont = `10px ${mono}`; markFont = `bold 16px ${mono}`;
      measure = document.createElement("canvas").getContext("2d");
    };
    // A change at the table: `s` is its snapshot as the visitor may see it, `seat` their own seat (-1 watching),
    // `index` the table, `opts` { autoDeal, sittingOut, live, labels }.
    const update = (s, seat, index, opts) => {
      snap = s; own = seat; version = s.version; tableAt = index;
      const me = seat >= 0 ? s.seats[seat] : null, l = s.legal, mine = !!me && s.turn === seat && !!l;
      write(table, "table", "Table " + (index + 1));
      write(street, "street", STREET[s.phase] || s.phase);
      const button = s.dealer >= 0 ? " · button seat " + (s.dealer + 1) : "";
      write(blinds, "blinds", "Blinds 5 / 10" + button);
      const acting = s.turn >= 0 ? s.seats[s.turn] : null;
      write(turn, "turn", mine ? "Your turn" : acting ? (acting.name || "Seat " + (s.turn + 1)) + " to act" : s.result ? "" : "Waiting for the deal");
      write(stack, "stack", me ? chips(me.stack) : "—");
      write(pot, "pot", chips(s.pot));
      write(call, "call", mine ? l.call ? chips(Math.min(l.call, me.stack)) : "Check" : "—");
      write(result, "result", s.result ? resultLine(s) : "");
      showHand(s);
      actions.hidden = !mine;
      if (mine) {
        write(foldB, "fold", "Fold (F)");
        write(callB, "callB", (l.check ? "Check" : "Call " + chips(Math.min(l.call, me.stack))) + " (C)");
        raiseB.disabled = !l.canRaise;
        slider.disabled = raiseB.disabled; for (const b of sizeBs) b.disabled = raiseB.disabled;
        slider.min = String(Math.min(l.min, l.max)); slider.max = String(l.max); slider.step = "1";
        if (!(Number(slider.value) >= l.min && Number(slider.value) <= l.max)) slider.value = String(Math.min(l.min, l.max));
        setAmount(Number(slider.value));
      }
      autoB.setAttribute("aria-pressed", String(!!opts.autoDeal)); autoB.hidden = !!opts.live;
      // How a new seat joins the next hand (post or wait for the big blind), or the way back from sitting out: the
      // seat's own state from the rules (#959 part 10).
      const state = me ? me.state || "playing" : "playing", planning = state === "waiting" || state === "postBB" || state === "waitBB";
      plan.hidden = !(planning || state === "sittingOut");
      if (!plan.hidden) {
        write(planNote, "plan", state === "sittingOut" ? "Sitting out: you are not dealt in" : state === "waiting" ? "You sat down mid-hand and join when it ends" : state === "postBB" ? "You post the big blind and play the next hand" : "You play from the hand the big blind reaches you");
        postB.hidden = waitB.hidden = !planning; backB.hidden = state !== "sittingOut";
        postB.setAttribute("aria-pressed", String(me.plan === "post")); waitB.setAttribute("aria-pressed", String(me.plan === "wait"));
      }
      sitB.setAttribute("aria-pressed", String(state === "sittingOut")); sitB.hidden = !!opts.live || !me;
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
    const resultLine = s => {
      const r = s.result; let best = -1, most = 0;
      for (let j = 0; j < r.awards.length; j++) if (r.awards[j] > most) { most = r.awards[j]; best = j; }
      return best < 0 ? "Hand complete" : (j => (r.names[j] || "Seat " + (j + 1)) + " collects " + chips(most))(best);
    };
    // Each frame: the turn marker's place over the acting head and its seconds left, and where the visitor's cards are.
    const frame = (on, x, y, z, seconds, bank, cx, cy, cr) => {
      mark.on = on; mark.x = x; mark.y = y; mark.z = z; mark.seconds = seconds; mark.bank = bank;
      cardsAt.x = cx; cardsAt.y = cy; cardsAt.r = cr;
    };
    // The overlay: per-seat labels at chest height (off the felt, under the faces) and the countdown over the marker.
    const draw = (c, project) => {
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
      if (k === "v") { setView(view === "first" ? "third" : "first"); return true; }
      if (k === "a" && !autoB.hidden) { act("auto", autoB.getAttribute("aria-pressed") !== "true"); return true; }
      if (k === "o") { act("sitout", 0, version); return true; }
      if (actions.hidden) return false;
      if (k === "f") { act("fold", 0, version); return true; }
      if (k === "c") { act("call", 0, version); return true; }
      if (k === "r" && !raiseB.disabled) { act("raise", raiseTo(), version); return true; }
      const preset = k === "1" ? "min" : k === "2" ? "half" : k === "3" ? "pot" : k === "4" ? "all" : "";
      if (preset && !raiseB.disabled) { setAmount(sizeOf(snap, preset)); return true; }
      return false;
    };
    const keyUp = e => { if (shown && e.key === " " && peekOn && !peekLatched) setPeek(false); };
    window.addEventListener("keyup", keyUp, true);
    const dispose = () => {
      show(false);
      el.removeEventListener("click", onClick); el.removeEventListener("input", onInput);
      canvas.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("pointerdown", notePress, true); window.removeEventListener("keyup", keyUp, true);
      emotes.replaceChildren(); hand.replaceChildren(); handKey = "";
      for (const k in lines) delete lines[k];
      snap = null;
    };
    return { show, setMode, update, frame, draw, key, setPeek, closeEmotes, dispose,
      get shown() { return shown; }, get view() { return view; }, get peeking() { return peekOn; } };
  };
  // The Controls dialog's rows while seated in 3D (`H` is BL.controlsHelp).
  const help = (H, touch) => touch ? [
    H.row([], "Look round the table", "Drag"), H.row([], "Peek at your cards", "Press and hold your cards, or Peek"),
    H.row([], "Fold, check or call, bet or raise", "Buttons on your turn"), H.row([], "First or third person, or the table panel", "View buttons"),
    H.row([], "Stand up", "Stand up")
  ] : [
    H.row(["f"], "Fold"), H.row(["c"], "Check or call"), H.row(["r"], "Bet or raise to the amount chosen"),
    H.row(["1", "2", "3", "4"], "Bet size: min, half pot, pot, all in"), H.row([" "], "Hold to peek at your cards"), H.row(["p"], "Peek on or off"),
    H.row(["arrowleft", "arrowright", "arrowup", "arrowdown"], "Look round the table"), H.row([], "Look round the table", "Drag"),
    H.row(["v"], "First or third person"), H.row(["t"], "Open the table panel"), H.row(["a"], "Auto deal on or off"), H.row(["o"], "Sit out on or off"),
    H.row(["escape"], "Stand up")
  ];
  BL.pokerSeated = Object.freeze({ VIEWS, VIEW_KEY, savedView, saveView, faceCards, sizeOf, create, help });
})();
