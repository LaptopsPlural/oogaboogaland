// The Ember Den tab (#poker-panel), there from the moment the visitor walks in: the room's tables, theirs once seated
// (poker-seated.js), how to play, and their own settings (poker-prefs.js, and the table's options poker-hud.js keeps).
// The tables page reads the snapshots the room draws (scene-poker.js `updatePanel`), so it says what the room shows, and
// writes a row only when what it prints changes.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const FACE_PX = 64, SEATS = BL.pokerRules.SEATS, STREET = { preflop: "Pre-flop", flop: "Flop", turn: "Turn", river: "River", showdown: "Between hands" };
  // The felt each table is known by in the room (style.css's dialogs wear the same).
  const FELT = ["#315442", "#4a5240", "#1b4a76", "#544636", "#415a37", "#6d3937", "#3a5a44", "#34374f"];
  const count = (n, one) => n + " " + one + (n === 1 ? "" : "s");
  const el = (tag, kind, text) => { const n = document.createElement(tag); if (kind) n.className = kind; if (text !== undefined) n.textContent = text; return n; };
  const button = (text, act, i, kind) => { const b = el("button", kind, text); b.type = "button"; b.dataset.den = act; if (i !== undefined) b.dataset.table = i; return b; };
  // The hands in order, best first, each by five cards that make it.
  const HANDS = [["Royal flush", "Ace to ten, one suit", "A♠ K♠ Q♠ J♠ 10♠"], ["Straight flush", "Five in a row, one suit", "9♥ 8♥ 7♥ 6♥ 5♥"], ["Four of a kind", "", "Q♠ Q♥ Q♦ Q♣ 4♠"],
    ["Full house", "Three of one, two of another", "K♠ K♥ K♦ 7♣ 7♠"], ["Flush", "Any five of one suit", "A♦ J♦ 8♦ 5♦ 2♦"], ["Straight", "Five in a row", "8♠ 7♥ 6♦ 5♣ 4♠"],
    ["Three of a kind", "", "9♠ 9♥ 9♦ K♣ 3♠"], ["Two pair", "", "J♠ J♦ 6♥ 6♣ A♠"], ["Pair", "", "10♠ 10♥ K♦ 7♣ 2♠"], ["High card", "Nothing else made", "A♠ Q♦ 9♥ 6♣ 3♠"]];
  const miniCards = text => { const row = el("span", "poker-players-five"); for (const card of text.split(" ")) { const n = el("i", "poker-seated-card"), suit = card.slice(-1); n.dataset.rank = card.slice(0, -1); n.dataset.suit = suit; n.dataset.red = String("♥♦".includes(suit)); row.append(n); } return row; };

  const create = ({ action, hud, room, resize, view, recolor }) => {
    const panel = document.getElementById("poker-panel"), tabs = [...panel.querySelectorAll(".den-nav button")];
    const page = panel.querySelector('[data-den-page="tables"]'), play = page.querySelector('[data-den="play"]'), prefs = BL.pokerPrefs;
    const lists = [...page.querySelectorAll(".den-list")], login = page.querySelector(".den-login");
    const narrow = window.matchMedia("(width < 1140px), (pointer: coarse)");
    const rows = [], faces = new Map();
    let state = null, opened = -1, best = -1, shown = "", seated = false;
    const go = name => {
      panel.dataset.den = name;
      for (const b of tabs) b.setAttribute("aria-selected", String(b.dataset.den === name));
      if (name === "tables") paint();
    };
    // Whose face stands for a player: their own Ooga's, by the account the room knows under that name. Null for anyone it
    // does not know (a table not watched names its people by their seats alone), who get the plain Ooga face.
    const oogaOf = name => {
      for (const p of BL.net.remotes.values()) if (p.display === name) return BL.net.characterOf(p.login, p.id)?.handle || p.login;
      return null;
    };
    const faceOf = p => {
      const name = p.me ? state.ooga : oogaOf(p.name);
      if (!name) { const plain = el("span", "den-ooga"); plain.append(BL.nativeIcons.svg("roster")); return plain; }
      if (!faces.has(name)) { const c = el("canvas"); BL.hud.renderFaceIcon(c, BL.models.caveman(BL.contributors.traitsFor(name)), null, FACE_PX); faces.set(name, c); }
      const from = faces.get(name), to = el("canvas"); to.width = from.width; to.height = from.height; to.setAttribute("aria-hidden", "true"); to.getContext("2d").drawImage(from, 0, 0);
      return to;
    };
    for (let i = 0; i < BL.pokerRules.TABLES; i++) {
      const li = el("li", "den-table"), head = button("", "open", i, "den-row"), no = el("span", "den-no", String(i + 1)), words = el("span", "den-words"), name = el("b", "", BL.pokerTableHud.tables[i][0]), note = el("small"), side = el("span", "den-side"), more = el("div", "den-more");
      no.style.background = FELT[i]; head.setAttribute("aria-expanded", "false"); more.hidden = true;
      words.append(name, note); head.append(no, words, side); li.append(head, more);
      rows.push({ li, head, note, side, more, key: "", people: 0, open: 0 });
    }
    // One table as the list says it.
    const read = i => {
      const s = room(i), people = [], chairs = s.seats.filter(p => !p).length, bots = s.seats.filter(p => p && p.bot).length;
      for (const p of s.seats) if (p && !p.bot) people.push({ name: p.id === state.me ? "You" : p.name, me: p.id === state.me, stack: p.stack });
      return { people, bots, chairs, blinds: s.blinds || [BL.pokerRules.SMALL, BL.pokerRules.BIG], street: STREET[s.phase] || "", pot: s.result ? 0 : s.pot };
    };
    const paint = () => {
      if (!state || panel.dataset.den !== "tables" || !BL.sheet.visible(panel)) return;
      // (a table just changed hands has nothing to say until the room reads it again)
      for (let i = 0; i < rows.length; i++) if (!room(i)) return;
      best = -1; const order = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i], t = read(i), big = t.blinds[1], key = JSON.stringify([t, opened === i, state.watching === i, state.seat, state.seat < 0 || state.seat === i, prefs.state.blinds]);
        row.people = t.people.length; row.open = t.chairs; row.bots = t.bots; order.push(i);
        if (key === row.key) continue;
        row.key = key;
        // (an empty table's blinds and bots are whatever its first player picks)
        row.note.textContent = !t.people.length ? "" : `Blinds ${t.blinds[0]}/${big}` + (t.street ? ` · ${t.street}` + (t.pot ? ` · pot ${prefs.amount(t.pot, big)}` : "") : "");
        row.side.replaceChildren(...(t.people.length ? t.people.slice(0, 4).map(faceOf) : [el("span", "", state.seat === i ? "Your table" : t.chairs ? "" : "Full")]));
        row.head.setAttribute("aria-expanded", String(opened === i)); row.more.hidden = opened !== i; row.li.classList.toggle("yours", state.seat === i);
        if (opened !== i) { row.more.replaceChildren(); continue; }
        const who = el("ul", "den-people");
        for (const p of t.people) { const li = el("li"); li.append(faceOf(p), el("span", "", p.name), el("b", "", prefs.amount(p.stack, big))); who.append(li); }
        const line = t.people.length || !t.chairs ? [t.bots ? count(t.bots, "bot") : "", t.chairs ? count(t.chairs, "open seat") : "No open seats"].filter(Boolean).join(" · ") : "Nobody's playing here yet. Sit down to set the blinds and opponents.";
        const acts = el("div", "den-acts");
        if (state.seat === i) acts.append(button("Go to my seat", "seat", i, "poker-primary"));
        else if (state.seat >= 0) acts.append(el("p", "", "Stand up from your table to change seats."));
        else { const sit = button("Sit down", "sit", i, "poker-primary"); sit.disabled = !t.chairs; acts.append(sit, button(state.watching === i ? "Stop watching" : "Watch", "watch", i)); }
        row.more.replaceChildren(...(t.people.length ? [who] : []), el("p", "", line), acts);
      }
      // People first, the fullest table of them on top; the rest in the room's order.
      order.sort((a, b) => rows[b].people - rows[a].people || a - b);
      const now = order.map(i => i + (rows[i].people ? "p" : "")).join();
      if (now !== shown) {
        shown = now;
        lists[0].replaceChildren(...order.filter(i => rows[i].people).map(i => rows[i].li)); lists[1].replaceChildren(...order.filter(i => !rows[i].people).map(i => rows[i].li));
        for (const list of lists) list.previousElementSibling.hidden = !list.children.length;
      }
      best = order.find(i => rows[i].open) ?? -1;
      const [title, sub] = play.children, at = best >= 0 && rows[best], there = best >= 0 ? BL.pokerTableHud.tables[best][0] : "";
      const words = state.seat >= 0 ? ["Back to my seat", BL.pokerTableHud.tables[state.seat][0]]
        : !at ? ["Every table is full", "Wait for a seat to open"]
        : at.people ? ["Play now", `${there} · ${at.people === 1 ? "1 person" : at.people + " people"} playing, ${count(at.open, "seat")} open`]
        : ["Play now", `${there} · ${state.live ? "start a table, others can join" : "a practice table against bots"}`];
      if (title.textContent !== words[0]) title.textContent = words[0];
      if (sub.textContent !== words[1]) sub.textContent = words[1];
      play.disabled = state.seat < 0 && best < 0;
      login.hidden = !BL.net.state.backend || !!BL.net.state.me;
    };
    const press = e => {
      const b = e.target.closest("[data-den]"); if (!b || b === panel || b.disabled) return;
      const i = Number(b.dataset.table), act = b.dataset.den;
      if (tabs.includes(b)) { go(act); return; }
      if (act === "game") {
        for (const choice of page.querySelectorAll('[data-den="game"]')) {
          const selected = choice === b;
          choice.setAttribute("aria-pressed", String(selected));
          document.getElementById(choice.getAttribute("aria-controls")).hidden = !selected;
        }
        return;
      }
      if (act === "open") { opened = opened === i ? -1 : i; paint(); return; }
      b.blur();
      if (act === "seat" || act === "play" && state.seat >= 0) { action("return"); go("seat"); }
      else if (act === "sit") action("den-sit", i);
      else if (act === "watch") action("watch", state.watching === i ? -1 : i);
      else if (act === "play") action("den-sit", best);
      else if (act === "chips") document.getElementById("chips-hud").click();
    };
    const keys = e => {
      const k = tabs.indexOf(e.target), step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (k < 0 || !step) return;
      const open = tabs.filter(b => !b.hidden), next = open[(open.indexOf(e.target) + step + open.length) % open.length];
      e.preventDefault(); e.stopPropagation(); go(next.dataset.den); next.focus();
    };
    // The settings kept here: switches (data-pref), the view to play in (3D or 2D), and the player list's size.
    const settings = document.querySelector('[data-den-page="settings"]'), switches = [...settings.querySelectorAll("[data-pref]")], sizes = [...settings.querySelectorAll("[data-den-size]")], views = [...settings.querySelectorAll("[data-den-view]")], levels = [...settings.querySelectorAll("[data-den-level]")];
    const showSettings = () => {
      for (const s of switches) if (s.type === "checkbox") s.checked = prefs.state[s.dataset.pref]; else s.setAttribute("aria-pressed", String(prefs.state[s.dataset.pref] === (s.value === "1")));
      const k = resize(); for (const b of sizes) b.setAttribute("aria-pressed", String(Number(b.dataset.denSize) === k));
      for (const b of views) b.setAttribute("aria-pressed", String(b.dataset.denView === view()));
      for (const r of levels) { const v = r.dataset.denLevel === "music" ? BL.sound.music : BL.sound.channels().find(c => c.id === r.dataset.denLevel)?.level ?? 1; r.value = String(Math.round(v * 100)); r.style.setProperty("--fill", r.value + "%"); }
    };
    const pick = e => {
      const b = e.target.closest("button");
      if (b && b.dataset.pref) { prefs.set(b.dataset.pref, b.value === "1"); b.blur(); }
      else if (b && b.dataset.denSize) { resize(Number(b.dataset.denSize)); b.blur(); showSettings(); }
      else if (b && b.dataset.denView) { b.blur(); view(b.dataset.denView); showSettings(); }
    };
    const change = e => {
      const s = e.target;
      if (s.dataset.pref) prefs.set(s.dataset.pref, s.checked);
      else if (s.dataset.denLevel) { BL.sound.setLevel(s.dataset.denLevel, Number(s.value) / 100); s.style.setProperty("--fill", s.value + "%"); }
    };
    const help = panel.querySelector(".den-hands");
    if (!help.children.length) for (const [name, note, cards] of HANDS) { const li = el("li"), words = el("span"); words.append(el("b", "", name)); if (note) words.append(el("small", "", note)); li.append(words, miniCards(cards)); help.append(li); }
    const inks = () => { BL.pokerCards.setSuits(prefs.state.suits, recolor); document.body.toggleAttribute("data-poker-suits", prefs.state.suits); };
    const unsubscribe = prefs.subscribe(key => { if (key === "suits") inks(); showSettings(); for (const row of rows) row.key = ""; action("redraw"); paint(); }), unwatch = BL.sound.watch(showSettings);
    panel.addEventListener("click", press); panel.addEventListener("keydown", keys); panel.addEventListener("sheetview", paint);
    settings.addEventListener("click", pick); settings.addEventListener("input", change);
    inks(); showSettings(); go("tables");
    BL.sheet.offer("poker", true, !narrow.matches);
    return {
      // `seat`: the table the visitor sits at, -1 on the floor; `me` their seat's id and `ooga` whose they are; `live` at the live tables;
      // `watching` the table watched from the floor, -1 for none.
      update(next) { state = next; paint(); },
      // Seated in their own view, the tab turns to their seat; back on their feet, to the tables.
      seated(on) {
        if (seated === on) return;
        seated = on; tabs.find(b => b.dataset.den === "seat").hidden = !on;
        go(on ? "seat" : "tables");
      },
      get page() { return panel.dataset.den; }, go, showSettings,
      dispose() {
        unsubscribe(); unwatch(); faces.clear(); for (const list of lists) list.replaceChildren();
        panel.removeEventListener("click", press); panel.removeEventListener("keydown", keys); panel.removeEventListener("sheetview", paint);
        settings.removeEventListener("click", pick); settings.removeEventListener("input", change);
        BL.sheet.offer("poker", false);
      }
    };
  };
  BL.pokerDen = { create };
})();
