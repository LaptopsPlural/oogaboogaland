// The layout every page runs (docs/hud-layout.md): the banner's title, zone line, clock, block height, controls and sound
// buttons give way to a rail of icons at the top right. In order: Sign in while signed out, the bell
// (notification-bell.js), the panels' button (its people icon alone, no name: the list of the panels) and the menu. The
// menu says where the visitor is and when, and holds Map, Controls, Sound, Leave and, at its foot, the account, each
// pressing the control it stands for, so every scene's own wiring is unchanged. Leave goes back to the parent of the
// zone the visitor is in (zone-map.js `parentOf`): where the scene says (`wayOut`), else by the place's Leave button.
// `create()` once a page from the director; it does nothing on a page that asked for the classic banner.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  // The layout this page runs: the new one, or the classic banner for a page opened with `ui=classic` (the suite's,
  // whose checks measure that banner). Nothing is remembered: the key the opt-in kept while the layout was new is let go.
  const choose = (params) => {
    try { localStorage.removeItem("ooga-ui"); } catch { /* Storage may be unavailable. */ }
    return params.get("ui") === "classic" ? "classic" : "next";
  };

  const create = () => {
    const off = { close() {}, dispose() {}, open() {}, active: false };
    if (document.body.dataset.ui !== "next") return off;
    const $ = (id) => document.getElementById(id);
    const rail = $("rail"), people = $("rail-people"), button = $("rail-menu");
    const panel = $("game-menu"), place = $("game-menu-place"), time = $("game-menu-time");
    const account = $("game-menu-account"), accountLabel = $("game-menu-account-label");
    const accountName = $("game-menu-account-name"), accountButton = $("game-menu-account-button");
    const leaveItem = $("game-menu-leave"), mapItem = $("game-menu-map"), hereList = $("game-menu-here");
    const destination = $("destination-hud"), sheetNode = $("sheet");
    const signIn = $("account-top"), bell = $("notification-bell");
    // The bell and Sign in join the rail, left of the panels' button, for as long as the page lives.
    rail.prepend(signIn, bell);
    rail.hidden = false;
    const listeners = [];
    const on = (node, type, fn, options) => { node.addEventListener(type, fn, options); listeners.push(() => node.removeEventListener(type, fn, options)); };

    // The drawer has no tabs under this layout. The panels' button opens the list of the panels (#people-menu), a menu
    // with no title under the button, sized to its rows; a row opens its panel as its tab did, clearing its count, in a
    // window of its own while another panel is up (sheet.js), or brings its window to the front, and the list goes. The
    // button opens the list again for the next. Each panel stays up until the × on its carved title closes it. Signed
    // out, the panels that need a sign-in are listed too, greyed out (`LOCKED`); the panels that are up are marked.
    const peopleMenu = $("people-menu"), peopleList = $("people-menu-list");
    const ABOUT = { bananas: "Donations and the top donors", roster: "Everyone who builds the island", players: "Who is online, and where",
      chat: "Message everyone on the island", poker: "The tables and your seat", cloud: "Ooga Chat's speakers and listeners" };
    const LOCKED = ["players", "chat", "cloud"];
    const rows = new Map(), closers = [];
    let listed = "", current = "";
    const tabOf = (name) => sheetNode.querySelector(`.sheet-panels [data-tab="${name}"]`);
    // A panel wherever it stands: in the drawer, or in a window of its own beside it.
    const panelOf = (name) => document.querySelector(`.sheet .panel[data-panel="${name}"]`);
    const badge = (node, count) => {
      const text = count > 99 ? "99+" : String(count);
      if (node.hidden !== !count) node.hidden = !count;
      if (node.textContent !== text) node.textContent = text;
    };
    // A row a panel, made as the list first reaches it: the tab's pixel icon, the panel's carved title, what it holds.
    // Named by `data-panel-name`, never `data-tab`, which sheet.js would take for a press on a tab.
    const rowFor = (name) => {
      let row = rows.get(name);
      if (row) return row;
      const node = document.createElement("button"), icon = document.createElement("span"), words = document.createElement("span");
      const title = document.createElement("span"), about = document.createElement("small"), count = document.createElement("span");
      node.type = "button"; node.className = "people-row"; node.dataset.panelName = name;
      icon.className = "people-row-icon";
      const art = tabOf(name)?.querySelector(".sheet-tab-face svg");
      if (art) icon.append(art.cloneNode(true));
      title.className = "people-row-title";
      BL.signGlyphs.letter(title, panelOf(name)?.querySelector(".panel-title h2 [data-sign]")?.getAttribute("aria-label") || tabOf(name)?.getAttribute("aria-label") || name);
      about.textContent = ABOUT[name] || "";
      words.className = "people-row-words"; words.append(title, about);
      count.className = "tab-count"; count.hidden = true;
      node.append(icon, words, count);
      rows.set(name, row = { node, count });
      return row;
    };
    // The × on every panel's title, once.
    const addButtons = () => {
      for (const head of document.querySelectorAll(".sheet .sheet-content > .panel > .panel-title")) {
        if (head.querySelector(":scope > .people-close")) continue;
        const shut = document.createElement("button");
        shut.type = "button"; shut.className = "people-close"; shut.setAttribute("aria-label", "Close"); shut.title = "Close";
        shut.textContent = "\u00d7";
        head.append(shut);
        closers.push(shut);
      }
    };
    const showCounts = () => {
      if (peopleMenu.hidden) return;
      for (const name of BL.sheet.names()) badge(rowFor(name).count, BL.sheet.unread(name));
    };
    const listPanels = () => {
      const open = BL.sheet.names(), signedIn = !!BL.net?.state.me;
      const names = signedIn ? open : BL.sheet.names(true).filter((name) => open.includes(name) || LOCKED.includes(name));
      const key = names.map((name) => open.includes(name) ? name : `${name}!`).join(" ");
      if (key !== listed) {
        listed = key;
        peopleList.replaceChildren(...names.map((name) => {
          const { node } = rowFor(name), shut = !open.includes(name);
          node.disabled = shut;
          if (shut) node.title = "Sign in to open"; else node.removeAttribute("title");
          return node;
        }));
      }
      for (const [name, { node }] of rows) {
        const up = String(!!panelOf(name) && BL.sheet.visible(panelOf(name)));
        if (node.dataset.open !== up) node.dataset.open = up;
      }
      showCounts();
    };
    // Under the rail, its right edge on the menu button's, where every pop-up of the rail stands, inside the window.
    const fitPeople = () => {
      const r = people.getBoundingClientRect(), right = button.getBoundingClientRect().right, width = Math.min(340, window.innerWidth - 16);
      peopleMenu.style.setProperty("--people-menu-top", `${Math.round(r.bottom + 8)}px`);
      peopleMenu.style.setProperty("--people-menu-right", `${Math.round(Math.max(8, Math.min(window.innerWidth - right, window.innerWidth - width - 8)))}px`);
    };
    const onOutsidePeople = (e) => { if (!peopleMenu.contains(e.target) && !people.contains(e.target)) closePeople(); };
    const openPeople = () => {
      if (!peopleMenu.hidden) return;
      close();
      listPanels(); fitPeople();
      peopleMenu.hidden = false;
      showRail();
      window.addEventListener("resize", fitPeople);
      document.addEventListener("pointerdown", onOutsidePeople, true);
      (rows.get(current) || rows.get(BL.sheet.names()[0]))?.node.focus({ preventScroll: true });
    };
    const closePeople = (refocus = true) => {
      if (peopleMenu.hidden) return;
      if (refocus && peopleMenu.contains(document.activeElement)) people.focus({ preventScroll: true });
      peopleMenu.hidden = true;
      showRail();
      window.removeEventListener("resize", fitPeople);
      document.removeEventListener("pointerdown", onOutsidePeople, true);
    };
    const pick = (name) => {
      current = name;
      closePeople(false);
      BL.sheet.selectTab(name, true);
      addButtons();
      panelOf(name)?.querySelector(".people-close")?.focus({ preventScroll: true });
    };
    // The panels' button opens the list, or puts it away; it leaves the panels that are up as they are.
    const togglePeople = () => { if (!peopleMenu.hidden) closePeople(); else openPeople(); };
    // The × closes its own panel's window, wherever it stands beside the drawer.
    on(sheetNode.parentElement, "click", (e) => {
      const shut = e.target.closest(".sheet .people-close");
      if (!shut) return;
      const name = shut.closest(".panel")?.dataset.panel;
      if (name) BL.sheet.closePanel(name);
      people.focus({ preventScroll: true });
    });
    on(peopleList, "click", (e) => {
      const row = e.target.closest(".people-row");
      if (row) pick(row.dataset.panelName);
    });
    // Escape closes the list alone; the scene never hears it.
    on(peopleMenu, "keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation();
      closePeople();
    });
    const offNotices = BL.sheet.subscribeNotices(showCounts);

    // The panels' button shows whether its list is up, whose marks follow the panels while it is.
    const showRail = () => {
      const open = String(!peopleMenu.hidden);
      if (people.getAttribute("aria-pressed") !== open) people.setAttribute("aria-pressed", open);
    };
    on(document, "sheetchange", () => { addButtons(); if (!peopleMenu.hidden) listPanels(); });
    addButtons(); showRail();

    // The menu's facts, read from the banner's own text as the menu opens.
    const visibleText = (selector) => {
      for (const node of document.querySelectorAll(selector)) if (!node.hidden && node.textContent.trim()) return node.textContent.trim();
      return "";
    };
    // The menu's title in the island's carved letters, as the panels' titles are, its words its label: ₿ and an accented
    // letter carved as the plain letter and a · as a dash. A name with any other letter the signs lack stays plain text.
    const carve = (node, name) => {
      if (node.getAttribute("aria-label") === name) return;
      const words = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u20bf/g, "B").replace(/\u00b7/g, "-");
      if ([...words].every((ch) => ch === " " || BL.signGlyphs.SIGN_GLYPHS[ch])) BL.signGlyphs.letter(node, words);
      else { node.removeAttribute("role"); node.textContent = name; }
      node.setAttribute("aria-label", name);
    };
    // The way out of where the visitor stands, back to its parent zone: the place's Leave button, named by its words or,
    // for a place's name alone ("Arcade", "Factory"), back to it, unless the scene says otherwise (`wayOut(banner)`,
    // `{ label, take }` or null: the island and its sub-areas, DSB Land, the Ember Den, Ooga Arcade's arena and hallway).
    let way = null;
    const wayOut = (scene) => {
      const leave = scene && document.querySelector(`.topbar [data-scene="${scene}"] [data-action="leave"], .topbar [data-scene="${scene}"][data-action="leave"]`);
      const words = leave ? leave.textContent.trim() : "";
      const banner = leave ? { label: /^(leave|back|exit)\b/i.test(words) ? words : `Back to the ${words}`, take: () => leave.click() } : null;
      const own = BL.scenes[scene];
      return own && own.wayOut ? own.wayOut(banner) : banner;
    };
    // The place's own items over the menu's (the scene's `menuItems()`, a list of `{ label, pressed, pair, take }`, or
    // nothing): what a screen over the banner would otherwise show beside the rail, such as the Ember Den's 2D table's
    // buttons (scene-poker.js), each pressing its own button as the menu's other items do. Items in a row with the same
    // `pair` stand side by side in one row, as a switch between them (the 3D and 2D views).
    let here = [];
    const listHere = (scene, name) => {
      const own = BL.scenes[scene];
      here = (own && own.menuItems && own.menuItems()) || [];
      hereList.hidden = !here.length;
      hereList.setAttribute("aria-label", name);
      hereList.replaceChildren();
      let pairRow = null;
      here.forEach((item, i) => {
        const row = document.createElement("button");
        row.type = "button"; row.dataset.menu = "here"; row.dataset.index = String(i);
        row.textContent = item.label;
        if (item.pressed) row.setAttribute("aria-pressed", "true");
        if (!item.pair) { pairRow = null; hereList.append(row); return; }
        if (!pairRow || pairRow.dataset.pair !== item.pair) {
          pairRow = document.createElement("div");
          pairRow.className = "game-menu-pair"; pairRow.dataset.pair = item.pair; pairRow.setAttribute("role", "group");
          hereList.append(pairRow);
        }
        pairRow.append(row);
      });
    };
    const render = () => {
      const scene = document.body.dataset.activeScene || "";
      // A game with no line under the banner's title (Ooga Drop, Orbit, Mine, Block Frenzy) goes by its title card's name.
      const card = scene && document.querySelector(`[data-intro="${scene}"][aria-label], #${CSS.escape(scene)}-intro[aria-label]`);
      const name = visibleText(`.brand > p[data-scene="${scene}"]`) || card?.getAttribute("aria-label") || "Ooga Booga Land";
      carve(place, name);
      listHere(scene, name);
      // The clock is drawn in sign letters; its words are on its picture's label ("Local time 9:21 AM EST").
      const clock = ($("world-clock").querySelector("svg")?.getAttribute("aria-label") || "").replace(/^.*time /, "");
      const block = $("world-block-height").textContent.trim();
      time.textContent = [clock, /\d/.test(block) ? `Block ${block}` : ""].filter(Boolean).join(" · ");
      mapItem.hidden = destination.hidden;
      way = wayOut(scene);
      leaveItem.hidden = !way;
      if (way) leaveItem.textContent = way.label;
      // The account is always at the menu's foot; where the page has no accounts its Sign in is greyed out.
      const net = BL.net && BL.net.state, me = net && net.me, accounts = !!(net && net.backend);
      account.hidden = false;
      accountLabel.textContent = me ? "Signed in as" : "Not signed in";
      accountName.textContent = me ? me.display : accounts ? "Sign in to play your own Ooga" : "Sign-in isn't available";
      accountButton.textContent = me ? "Sign out" : "Sign in with GitHub";
      accountButton.dataset.primary = String(!me && accounts);
      accountButton.disabled = !me && !accounts;
    };
    const offNet = BL.net ? BL.net.subscribe(() => { if (!panel.hidden) render(); }) : null;

    // Under the menu button, its right edge on the button's, inside the window.
    const fit = () => {
      const r = button.getBoundingClientRect(), width = Math.min(320, window.innerWidth - 16);
      panel.style.setProperty("--game-menu-top", `${Math.round(r.bottom + 8)}px`);
      panel.style.setProperty("--game-menu-right", `${Math.round(Math.max(8, Math.min(window.innerWidth - r.right, window.innerWidth - width - 8)))}px`);
    };
    const onOutside = (e) => { if (!panel.contains(e.target) && !button.contains(e.target)) close(); };
    const open = () => {
      if (!panel.hidden) return;
      closePeople(false);
      render(); fit();
      panel.hidden = false;
      button.setAttribute("aria-expanded", "true");
      window.addEventListener("resize", fit);
      document.addEventListener("pointerdown", onOutside, true);
      panel.focus({ preventScroll: true });
    };
    const close = () => {
      if (panel.hidden) return;
      if (panel.contains(document.activeElement)) button.focus({ preventScroll: true });
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
      window.removeEventListener("resize", fit);
      document.removeEventListener("pointerdown", onOutside, true);
    };
    // Each item presses what it stands for, once the menu is out of the way.
    const press = (id) => { const node = $(id); if (node) node.click(); };
    const items = {
      map: () => press("destination-hud"),
      controls: () => press("controls-help-button"),
      sound: () => press("environment-sound"),
      leave: () => { if (way) way.take(); },
      here: (row) => here[Number(row.dataset.index)]?.take(),
    };
    on(button, "click", () => { button.blur(); if (panel.hidden) open(); else close(); });
    on(people, "click", () => { people.blur(); togglePeople(); });
    on($("game-menu-close"), "click", close);
    on(accountButton, "click", () => { close(); press("account-top"); });
    on(panel, "click", (e) => {
      const item = e.target.closest("[data-menu]");
      if (!item || !items[item.dataset.menu]) return;
      close();
      items[item.dataset.menu](item);
    });
    // Escape closes the menu alone; the scene never hears it.
    on(panel, "keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation();
      close();
    });
    return {
      active: true,
      open,
      close() { close(); closePeople(false); },
      dispose() {
        close(); closePeople(false);
        if (offNet) offNet();
        offNotices();
        for (const shut of closers) shut.remove();
        closers.length = 0;
        for (const off of listeners) off();
        listeners.length = 0;
      },
    };
  };

  BL.gameMenu = { create, choose };
})();
