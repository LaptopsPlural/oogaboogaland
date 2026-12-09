// The island's panels in one drawer, their tabs on its rail. It keeps its tab and edge when closed.
// The new layout (docs/hud-layout.md; not under `ui=classic`) has no tabs: there each panel the list of the panels opens while
// another is up stands in a window of its own, made from a copy of the drawer's chrome. Each keeps its panel and place
// when closed and opens there again; a phone keeps one drawer, the others saved and hidden, for a larger screen.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const KEY = "oogaboogaland.sheet.v1", NAMES = ["bananas", "roster", "players", "chat", "cloud", "poker"], DOCKS = ["left", "right", "bottom", "free"], TAB_EDGE = 41;
  // A touch drawer's sticks need this much of the screen left over it.
  const STICK_ROOM = 320;
  // A phone's tabs start 16px in and stop short of the 44px chevron tab at the far right.
  const PHONE_TAB_INSET = 80;
  const visible = (panel) => {
    const owner = panel.closest(".sheet");
    return !!owner && !panel.hidden && !owner.hidden && owner.dataset.open === "true" && !!owner.getClientRects().length;
  };
  const tabFor = (panel) => panel.closest(".sheet")?.querySelector(`[data-tab="${panel.dataset.panel}"]`);
  // Unread counts on the players and chat tabs (#430), and on Ooga Chat's for a hosted chat's requests to speak
  // (cloud-panel.js), belong to the page, not to one scene's sheet: those files keep them, and whichever sheet is up
  // paints them.
  const badges = { players: 0, chat: 0, cloud: 0 };
  // What the counts are of, oldest first, for the banner's bell (notification-bell.js): a line for each sign-in and sign-out (`note`, its `kind`
  // "in" or "out" choosing the line's mark), and for The Commons a line a run of messages, "3 new messages": lines
  // heard one after another with no other notice between them share one. At most NOTICES_KEPT lines; older ones are
  // only counted (`earlier`). A tab's lines go with its count.
  const NOTICES_KEPT = 8;
  const notices = [], earlier = { players: 0, chat: 0, cloud: 0 };
  let paintBadges = null;
  const noticeSubscribers = new Set();
  // A line as the bell words it: a run of messages counted, any other line its own text.
  const worded = (n) => ({ name: n.name, kind: n.kind, text: n.kind === "chat" ? `${n.count > 99 ? "99+" : n.count} new ${n.count === 1 ? "message" : "messages"} in The Commons` : n.text });
  // Subscribers hear the line a change added or grew (the bell's pop-ups), or null for any other change.
  const changed = (added = null) => {
    if (paintBadges) paintBadges();
    const line = added && worded(added);
    for (const fn of noticeSubscribers) fn(line);
  };
  // Runs of messages left side by side, once the line between them has gone, are one run.
  const mend = () => {
    for (let i = notices.length - 1; i > 0; i--) if (notices[i].kind === "chat" && notices[i - 1].kind === "chat") {
      notices[i - 1].count += notices[i].count;
      notices.splice(i, 1);
    }
  };
  const forget = (name) => {
    for (let i = notices.length - 1; i >= 0; i--) if (notices[i].name === name) notices.splice(i, 1);
    earlier[name] = 0;
    mend();
  };
  const trim = () => { if (notices.length > NOTICES_KEPT) earlier[notices.shift().name]++; };
  const setBadge = (name, count) => {
    const more = count - badges[name];
    if (!more) return;
    badges[name] = count;
    let added = null;
    if (!count) forget(name);
    else if (name === "chat" && more > 0) {
      added = notices[notices.length - 1];
      if (added && added.name === "chat") added.count += more;
      else { added = { name, key: null, kind: "chat", text: "", count: more }; notices.push(added); trim(); }
    }
    changed(added);
  };
  // One event on a tab, counted and listed. `key` names a line that `unnote` may take back, count and all.
  const note = (name, text, key = null, kind = "") => {
    const n = { name, key, kind, text, count: 1 };
    notices.push(n);
    badges[name]++;
    trim();
    changed(n);
  };
  const unnote = (name, key) => {
    let i = notices.length - 1;
    while (i >= 0 && (notices[i].name !== name || notices[i].key !== key)) i--;
    if (i >= 0) { notices.splice(i, 1); mend(); }
    else if (earlier[name]) earlier[name]--;
    else return;
    badges[name]--;
    changed();
  };
  // Opening a tab acknowledges that tab, and opening the banner's bell all of them (`acknowledge`). Layout changes leave
  // counts alone.
  const watchViews = (panel, fn) => panel.addEventListener("sheetview", fn);
  const attending = (panel) => visible(panel) && document.hasFocus() && panel.contains(document.activeElement);
  const COUNTED = ["players", "chat", "cloud"];
  // The bell's view of them: the lines newest first (a run of messages worded), how many earlier ones there were and the
  // three counts' sum. `subscribeNotices` hears every change, with the line it added or grew (`changed`).
  const noticeList = () => {
    const lines = [];
    for (let i = notices.length - 1; i >= 0; i--) lines.push(worded(notices[i]));
    return { lines, earlier: earlier.players + earlier.chat + earlier.cloud, unread: badges.players + badges.chat + badges.cloud };
  };
  const subscribeNotices = (fn) => { noticeSubscribers.add(fn); return () => noticeSubscribers.delete(fn); };
  // The visitor read them in the bell: each counted tab hears what opening it says (`sheetview`), so the file that keeps
  // its count clears it, as it does when the tab opens.
  const acknowledge = () => {
    for (const name of COUNTED) if (badges[name]) document.querySelector(`.panel[data-panel="${name}"]`)?.dispatchEvent(new Event("sheetview"));
  };
  const readRect = (rect) => rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)
    && Math.abs(rect.x) <= 100000 && Math.abs(rect.y) <= 100000 && rect.width > 0 && rect.width <= 10000
    && rect.height > 0 && rect.height <= 10000 ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
  // Scene HUDs come and go, but the latest choice belongs to this page even when
  // storage is blocked. Only explicit panel changes update it; game hiding does not.
  let shared = null;
  // A first visit is a readable storage holding no saved layout, judged once a page. The director asks `welcome`
  // a beat after the world shows; any panel choice before then, here or by a shortcut, wins instead.
  let firstVisit = null, live = null;
  // Tabs a scene offers while it needs them (`offer`): the Ember Den's seat (`poker`) while seated in 3D.
  const offered = new Set();
  const create = ({ signal }) => {
    const root = document.getElementById("sheet"), parent = root.parentElement;
    const content = root.querySelector(".sheet-content"), nav = root.querySelector(".sheet-panels");
    const panels = [...content.children], templates = [...nav.children].map((tab) => tab.cloneNode(true));
    const windows = [], listeners = [], bottom = window.matchMedia("(width < 1140px)"), coarse = window.matchMedia("(pointer: coarse)");
    const phone = window.matchMedia("(pointer: coarse) and (max-width: 720px), (pointer: coarse) and (max-height: 500px)");
    // A touch drawer's default height, from style.css: it can be dragged back to this, and the sticks always fit over it.
    const drawerShare = parseFloat(getComputedStyle(root).getPropertyValue("--drawer-share")) / 100;
    const drawerHeight = (b) => Math.ceil(b.height * drawerShare);
    // Where a phone's up tab lifts the drawer: the default, or in landscape, where that shows hardly anything, most of the screen.
    const fullHeight = (b) => b.width > b.height ? Math.ceil(b.height * 0.6) : drawerHeight(b);
    // A phone on its side leaves too short a drawer to stack the Bananas panel's title, a row of its slab and its 44px
    // Feed the Oogas, so while that panel shows there its drawer stands at least BANANA_DRAWER tall (style.css gives
    // the untouched drawer the same), its saved size untouched for the other tabs.
    const BANANA_DRAWER = 200, shortLandscape = window.matchMedia("(pointer: coarse) and (orientation: landscape) and (max-height: 500px)");
    const bananaTall = (w) => w.node === root && w.tab === "bananas" && shortLandscape.matches;
    let serial = 0, gesture = null, suppressClick = false, hidden = false, folded = false, disposed = false, saveTimer = 0;
    if (!shared) {
      try {
        const raw = localStorage.getItem(KEY);
        if (firstVisit === null) firstVisit = raw === null;
        shared = JSON.parse(raw);
      } catch {
        // Storage may be unavailable, which is no first visit: a choice to close could not be remembered.
        if (firstVisit === null) firstVisit = false;
      }
    }
    const saved = shared;
    folded = saved?.folded === true;
    // Online Oogas and The Commons (`chat`) are for signed-in visitors only; Ooga Chat (`cloud`, the last tab) only
    // where the room speaks its audience protocol (cloud-panel.js), so an older backend keeps the panels it had.
    const available = (name) => NAMES.includes(name) && (name === "cloud" ? !!BL.cloudPanel && BL.cloudPanel.available()
      : name === "poker" ? offered.has(name) : name !== "players" && name !== "chat" || !!BL.net.state.me);
    const isOpen = (w) => !folded && w.open && available(w.tab);
    // The window a panel stands in: its tab's, once it is open or has a place of its own. Windows of their own are the
    // new layout's (`apart`), and on a phone its panels all fold into the drawer.
    const apart = () => floating() && !phone.matches;
    const ownerOf = (name) => windows.find((w) => (w === main || apart()) && w.tab === name && (w.open || w.rect || w.kept));
    const notify = () => document.dispatchEvent(new Event("sheetchange"));
    const on = (target, type, fn, options) => {
      target.addEventListener(type, fn, { ...options, signal });
      listeners.push(() => target.removeEventListener(type, fn, options));
    };
    let playing = null, offerBefore = null;
    const save = () => {
      window.clearTimeout(saveTimer); saveTimer = 0;
      if (disposed || playing) return;
      shared = { open: main.open, tab: main.tab, folded, drawer: 2,
        height: savedHeight, rect: main.rect, dock: main.dock, windows: windows.filter((w) => w !== main).map((w) => ({ open: w.open, tab: w.tab, rect: w.rect, dock: w.dock })) };
      try { localStorage.setItem(KEY, JSON.stringify(shared)); } catch { /* Storage may be unavailable. */ }
    };
    const scheduleSave = () => {
      if (!disposed && !saveTimer) saveTimer = window.setTimeout(save, 100);
    };
    const viewport = () => {
      const v = window.visualViewport;
      return { x: v?.offsetLeft || 0, y: v?.offsetTop || 0, width: v?.width || window.innerWidth, height: v?.height || window.innerHeight };
    };
    // No panel stands over the top banner: `foot` is as high as one may reach under its controls (hud.js, fitBanner), and
    // `corner` under the smaller buttons at its right end, for one wholly right of `edge`.
    const banner = { foot: 0, corner: 0, edge: 0 };
    // The highest a panel whose left side is at x may stand, its tabs over it where it docks at the foot (the new layout
    // has none: `floating`).
    const ceiling = (b, dock, x) => dock === "bottom" ? Math.max(b.y, banner.foot) + (floating() ? 0 : TAB_EDGE)
      : Math.max(b.y, x - (dock === "right" ? TAB_EDGE : 0) > banner.edge ? banner.corner : banner.foot);
    const nearestDock = (r) => {
      const b = viewport(), left = Math.abs(r.x - b.x), right = Math.abs(b.x + b.width - r.x - r.width);
      const bottom = Math.abs(b.y + b.height - r.y - r.height);
      return bottom < left && bottom < right ? "bottom" : left < right ? "left" : "right";
    };
    // The new layout (game-menu.js, docs/hud-layout.md) has no tabs to keep on an edge: a window moved stands where it is
    // let go ("free"), `fit` holding it inside the screen and under the banner. Its title row moves it, as a title bar does.
    const floating = () => document.body.dataset.ui === "next";
    const dockAfterMove = (r) => floating() ? "free" : nearestDock(r);
    const titleBar = (target) => floating() && !phone.matches && !target.closest("button, a, input, select, textarea, label, [contenteditable]")
      ? target.closest(".sheet-content > .panel > .panel-title") : null;
    const fit = (w) => {
      w.node.dataset.open = String(isOpen(w));
      // Only the untouched launcher and a folded panel use the default edge.
      // Keep the open rectangle; CSS slides the whole panel and rail to its edge.
      if (!w.rect || w.node === root && folded) {
        for (const name of ["left", "top", "width", "height"]) w.node.style.removeProperty(name);
        w.node.dataset.sized = "false";
        w.node.dataset.dock = bottom.matches ? "bottom" : "right";
        // The sticks need room over the drawer, which the Bananas panel's taller one leaves them too little of.
        if (w.node === root) { root.dataset.sticks = String(!(bottom.matches && bananaTall(w))); parent.style.removeProperty("--drawer-height"); }
        if (phone.matches) w.node.style.setProperty("--sheet-tab-step", `${Math.min(72, (viewport().width - PHONE_TAB_INSET) / Math.max(1, w.tabCount || NAMES.length))}px`);
        else w.node.style.removeProperty("--sheet-tab-step");
        return;
      }
      const b = viewport(), preferred = w.rect, r = w.bounds || (w.bounds = { ...preferred });
      if (!w.dock || w.dock === "free" && !floating()) w.dock = nearestDock(preferred);
      // A phone's panels stay a full-width drawer at the foot of the screen: only their height moves. The dock stays saved.
      const dock = phone.matches ? "bottom" : w.dock, atBottom = dock === "bottom", width = Math.max(1, b.width - (atBottom ? 0 : TAB_EDGE)), foot = b.y + b.height;
      // Fitting a keyboard-reduced viewport must not overwrite the saved size.
      // Minimum sizes belong to explicit resizing, not closing a short default drawer.
      r.width = phone.matches ? width : Math.min(width, Math.max(1, preferred.width));
      r.x = dock === "left" || phone.matches ? b.x : dock === "right" ? b.x + b.width - r.width : Math.max(b.x, Math.min(b.x + b.width - r.width, preferred.x));
      const top = ceiling(b, dock, r.x);
      r.height = Math.min(Math.max(1, foot - top), Math.max(1, preferred.height, atBottom && bananaTall(w) ? BANANA_DRAWER : 0));
      r.y = atBottom ? foot - r.height : Math.max(top, Math.min(foot - r.height, preferred.y));
      w.node.dataset.sized = "true"; w.node.dataset.dock = dock;
      w.node.style.left = `${r.x}px`; w.node.style.top = `${r.y}px`;
      w.node.style.width = `${r.width}px`; w.node.style.height = `${r.height}px`;
      w.node.style.setProperty("--sheet-tab-step", `${Math.min(atBottom ? 72 : 64, (atBottom ? r.width - (phone.matches ? PHONE_TAB_INSET : 0) : r.height - 7) / Math.max(1, w.tabCount || NAMES.length))}px`);
      if (w.node === root) {
        const lift = atBottom && r.height <= Math.max(b.height - STICK_ROOM, drawerHeight(b));
        root.dataset.sticks = String(lift);
        if (lift) parent.style.setProperty("--drawer-height", `${r.height}px`);
        else parent.style.removeProperty("--drawer-height");
      }
    };
    // The window last pressed or opened stands over the others.
    const front = (w) => {
      if (w) { windows.splice(windows.indexOf(w), 1); windows.push(w); }
      for (let j = 0; j < windows.length; j++) windows[j].node.style.zIndex = String((playing ? 90 : 13) + j);
    };
    const observe = new MutationObserver(notify);
    const makeWindow = (node, tab, rect, dock) => {
      const chrome = document.getElementById("sheet-chrome").content.cloneNode(true);
      if (node === root) chrome.querySelector('[data-corner="se"]').id = "sheet-resize";
      node.append(...chrome.children);
      const w = { node, tab, rect, dock: DOCKS.includes(dock) ? dock : null, open: node.dataset.open === "true", nav: node.querySelector(".sheet-panels"), body: node.querySelector(".sheet-body"), content: node.querySelector(".sheet-content") };
      w.tabs = [...w.nav.children];
      windows.push(w);
      observe.observe(node, { attributes: true, attributeFilter: ["data-open", "hidden"] });
      fit(w);
      return w;
    };
    let savedHeight = Number.isFinite(saved?.height) && saved.height > 0 && saved.height <= 10000 ? saved.height : null;
    if (savedHeight) root.style.setProperty("--sheet-height", `${savedHeight}px`);
    else root.style.removeProperty("--sheet-height");
    root.dataset.open = String(saved?.open === true);
    // A phone's closed drawer used to save its size as if the visitor had chosen it; those saves count for nothing.
    const staleDrawer = coarse.matches && saved?.dock === "bottom" && saved?.drawer !== 2;
    const main = makeWindow(root, NAMES.includes(saved?.tab) ? saved.tab : "roster", staleDrawer ? null : readRect(saved?.rect), staleDrawer ? null : saved?.dock);
    const addWindow = (tab, rect, dock, open) => {
      const node = document.createElement("aside"), body = document.createElement("div"), holder = document.createElement("div");
      const tabs = document.createElement("nav");
      node.className = "sheet"; node.dataset.open = String(open);
      node.id = `sheet-window-${++serial}`;
      tabs.className = "sheet-panels"; tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "Island panels");
      for (const template of templates) {
        const button = template.cloneNode(true);
        button.id = `${node.id}-${button.dataset.tab}`;
        for (const child of button.querySelectorAll("[id]")) child.removeAttribute("id");
        tabs.append(button);
      }
      body.className = "sheet-body"; holder.className = "sheet-content";
      body.append(holder); node.append(tabs, body); root.after(node);
      return makeWindow(node, tab, rect, dock);
    };
    // The classic layout has one drawer, and leaves the new layout's windows out of its save.
    if (floating() && Array.isArray(saved?.windows)) for (const entry of saved.windows.slice(0, NAMES.length)) {
      const rect = readRect(entry?.rect);
      // Availability can arrive after /api/me, or change between scenes: a saved window keeps its place meanwhile.
      if (rect && NAMES.includes(entry.tab) && !ownerOf(entry.tab)) addWindow(entry.tab, rect, entry.dock, entry.open !== false);
    }
    const badgeText = (count) => count > 99 ? "99+" : String(count);
    const showBadge = (badge, count) => {
      const text = badgeText(count);
      if (badge.hidden !== !count) badge.hidden = !count;
      if (badge.textContent !== text) badge.textContent = text;
    };
    // Each closed tab's own count; the banner's bell lists them all.
    const showCounts = () => {
      for (const w of windows) for (const badge of w.nav.querySelectorAll(".tab-count")) {
        const tab = badge.closest("[data-tab]"), name = tab.dataset.tab;
        const count = isOpen(w) ? 0 : badges[name] || 0;
        showBadge(badge, count);
        const label = tab.dataset.label || (tab.dataset.label = tab.getAttribute("aria-label"));
        tab.setAttribute("aria-label", count ? `${label}, ${badgeText(count)} new` : label);
      }
    };
    const expand = root.querySelector(".sheet-expand");
    const showExpand = () => {
      const open = isOpen(main), up = !open || main.node.getBoundingClientRect().height < fullHeight(viewport()) - 1;
      const label = !open ? "Open panel" : up ? "Raise panel" : "Close panel";
      expand.dataset.dir = up ? "up" : "down"; expand.title = label; expand.setAttribute("aria-label", label);
    };
    paintBadges = showCounts;
    const refresh = () => {
      // Retain the selected content during the closing slide. The closed body
      // becomes inert immediately and CSS hides it when the slide finishes.
      for (const panel of panels) {
        const owner = available(panel.dataset.panel) && ownerOf(panel.dataset.panel), target = owner || main;
        if (panel.parentElement !== target.content) target.content.append(panel);
        panel.hidden = !owner;
        if (owner) panel.setAttribute("aria-labelledby", owner.tabs.find((t) => t.dataset.tab === owner.tab).id);
      }
      for (const w of windows) {
      const open = isOpen(w);
      let index = 0;
      for (const tab of w.tabs) {
        const name = tab.dataset.tab, selected = open && name === w.tab, owner = ownerOf(name);
        // The drawer's rail keeps the tabs no window of their own holds; a window of its own keeps its own alone.
        tab.hidden = !available(name) || (w === main ? !folded && !!owner && owner !== main : name !== w.tab);
        tab.setAttribute("aria-selected", String(selected)); tab.tabIndex = selected || !open && !tab.hidden && !index ? 0 : -1;
        tab.setAttribute("aria-controls", `${name}-panel`);
        tab.title = phone.matches ? selected ? "Tap to close" : "Tap to open" : selected ? "Click to close · drag to move" : "Click to open · drag to move";
        if (!tab.hidden) tab.style.setProperty("--sheet-tab-index", String(index++));
      }
      w.tabCount = index;
      fit(w);
      w.nav.setAttribute("aria-orientation", w.node.dataset.dock === "bottom" ? "horizontal" : "vertical");
      // A game's fold and a phone gather every panel into the drawer.
      w.node.hidden = hidden || w !== main && (folded || !apart() || !available(w.tab)) || !index;
      w.body.inert = !open || w.node.hidden;
      w.body.setAttribute("aria-hidden", String(w.body.inert));
      }
      showCounts(); showExpand();
      notify();
    };
    const close = (w) => {
      firstVisit = false;
      if (w.node.contains(document.activeElement)) document.activeElement.blur();
      // A phone's untouched drawer stays untouched, so the sticks keep riding above it.
      if (!coarse.matches || w.node.dataset.dock !== "bottom") measure(w);
      else w.kept = true;
      w.open = false;
      refresh(); save();
    };
    const remove = (w) => {
      if (w.node.contains(document.activeElement)) document.activeElement.blur();
      for (const panel of [...w.content.children]) content.append(panel);
      windows.splice(windows.indexOf(w), 1); w.node.remove();
      // Reconnect the bounded set, so a removed window is not kept by the observer.
      observe.disconnect();
      for (const current of windows) observe.observe(current.node, { attributes: true, attributeFilter: ["data-open", "hidden"] });
    };
    const select = (w, name, viewed = false) => {
      if (!available(name)) return;
      firstVisit = false;
      w = ownerOf(name) || w; folded = false;
      w.tab = name; w.open = true; w.node.dataset.open = "true";
      refresh(); front(w); save();
      if (viewed) panels.find((panel) => panel.dataset.panel === name)?.dispatchEvent(new Event("sheetview"));
    };
    // A panel asked for: its own window where it has one, else the drawer, unless the new layout has the drawer up on
    // another panel, when it opens in a window of its own, a step down and left of the window in front, the same size.
    const STEP = 28;
    const show = (name, viewed = false) => {
      if (!available(name)) return;
      const owner = ownerOf(name);
      if (owner || !apart() || !isOpen(main)) { select(owner || main, name, viewed); return; }
      const from = [...windows].reverse().find((w) => isOpen(w) && !w.node.hidden) || main, r = from.node.getBoundingClientRect();
      const w = addWindow(name, { x: r.left - STEP, y: r.top + STEP, width: r.width, height: r.height }, "free", false);
      // Laid out closed first, so it fades in as the drawer does.
      void w.node.offsetWidth;
      select(w, name, viewed);
    };
    const measure = (w) => {
      if (w.rect) return;
      const r = w.node.getBoundingClientRect();
      const transform = getComputedStyle(w.node).transform;
      const offset = transform === "none" ? null : new DOMMatrixReadOnly(transform);
      w.rect = { x: r.left - (offset?.m41 || 0), y: r.top - (offset?.m42 || 0), width: r.width, height: r.height };
      w.dock = w.node.dataset.dock;
      fit(w);
    };
    const finish = () => {
      if (!gesture) return;
      const g = gesture; gesture = null;
      suppressClick = g.moved || !!g.slid;
      if (g.handle.hasPointerCapture(g.id)) g.handle.releasePointerCapture(g.id);
      g.w.node.classList.remove("sheet-moving");
      if (g.moved && g.handle.hidden) g.w.tabs.find((tab) => tab.dataset.tab === g.w.tab).focus({ preventScroll: true });
      if (g.moved) { refresh(); save(); }
    };
    const findWindow = (target) => windows.find((w) => w.node === target.closest?.(".sheet"));
    // A panel's × (game-menu.js) wins over a grip lying over it, its own window's or another's: pointed at, the grip lets
    // the pointer through to the × until the pointer leaves it (`data-yield`), and pressed with no pointing first, as a
    // touch is, it presses the × instead. Content over the × keeps it covered.
    const closeUnder = (grip, x, y) => {
      for (const hit of document.elementsFromPoint(x, y)) {
        if (hit === grip || hit.matches(".sheet, .sheet-edge, .sheet-corner")) continue;
        const shut = hit.closest(".people-close");
        if (shut) return shut;
        if (hit.closest(".sheet-body")) return null;
      }
      return null;
    };
    let yielded = null;
    const unyield = () => { if (yielded) { delete yielded.grip.dataset.yield; yielded = null; } };
    on(window, "pointermove", (e) => {
      if (yielded && !yielded.shut.contains(e.target)) unyield();
      if (gesture || yielded || e.pointerType === "touch") return;
      const grip = e.target.closest?.(".sheet-edge, .sheet-corner"), shut = grip && closeUnder(grip, e.clientX, e.clientY);
      if (shut) { yielded = { grip, shut }; grip.dataset.yield = ""; }
    });
    on(parent, "pointerdown", (e) => {
      const w = findWindow(e.target);
      if (!w || hidden || e.button !== 0 || !e.isPrimary || gesture) return;
      const grip = e.target.closest(".sheet-edge, .sheet-corner"), shut = grip && closeUnder(grip, e.clientX, e.clientY);
      if (shut) { e.preventDefault(); e.stopPropagation(); shut.click(); return; }
      front(w); suppressClick = false; firstVisit = false;
      const handle = e.target.closest("[data-tab], .sheet-drag, .sheet-corner, .sheet-edge, .sheet-panels") || titleBar(e.target);
      if (!handle) return;
      e.preventDefault(); e.stopPropagation();
      handle.focus({ preventScroll: true });
      const r = w.node.getBoundingClientRect();
      gesture = { id: e.pointerId, handle, w, tab: handle.dataset.tab, corner: handle.dataset.corner || handle.dataset.edge,
        x: e.clientX, y: e.clientY, rect: { x: r.left, y: r.top, width: r.width, height: r.height }, moved: false };
      // The locked virtual cursor captures its synthetic pointers itself.
      if (e.isTrusted) handle.setPointerCapture(e.pointerId);
    });
    const resize = (w, r, corner, dx, dy) => {
      const dock = w.node.dataset.dock, b = viewport(), minLeft = b.x + (dock === "right" ? TAB_EDGE : 0), maxRight = b.x + b.width - (dock === "left" ? TAB_EDGE : 0);
      const minTop = ceiling(b, dock, r.x), minWidth = Math.min(300, Math.max(1, maxRight - minLeft)), minHeight = Math.min(coarse.matches && dock === "bottom" ? drawerHeight(b) : 263, Math.max(1, b.y + b.height - minTop));
      let left = r.x, top = r.y, right = r.x + r.width, foot = r.y + r.height;
      if (corner.includes("w")) left = Math.max(minLeft, Math.min(right - minWidth, left + dx));
      else if (corner.includes("e")) right = Math.min(maxRight, Math.max(left + minWidth, right + dx));
      if (corner.includes("n")) top = Math.max(minTop, Math.min(foot - minHeight, top + dy));
      else if (corner.includes("s")) foot = Math.min(b.y + b.height, Math.max(top + minHeight, foot + dy));
      Object.assign(w.rect, { x: left, y: top, width: right - left, height: foot - top });
      fit(w);
      if (w === main) showExpand();
    };
    const raise = () => {
      measure(main);
      const b = viewport(), height = fullHeight(b);
      main.rect.height = height; main.rect.y = b.y + b.height - height;
      refresh(); save();
    };
    on(window, "pointermove", (e) => {
      const g = gesture;
      if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.moved && dx * dx + dy * dy < 36) return;
      // A phone's tabs do not drag: a finger that slides off one has changed its mind.
      if (g.tab && phone.matches) { g.slid = true; return; }
      e.preventDefault(); e.stopPropagation();
      if (!g.moved) {
        g.moved = true;
        if (folded) { folded = false; refresh(); }
        // A tab dragged moves the drawer, open on that tab.
        g.w.node.classList.add("sheet-moving");
        if (g.tab && available(g.tab)) g.w.tab = g.tab;
        g.w.open = true; g.w.node.dataset.open = "true";
        measure(g.w); refresh(); g.rect = { ...g.w.bounds };
      }
      if (g.corner) resize(g.w, g.rect, g.corner, dx, dy);
      else {
        g.w.rect.x = g.rect.x + dx; g.w.rect.y = g.rect.y + dy;
        g.w.bounds.x = g.w.rect.x; g.w.bounds.y = g.w.rect.y;
        if (!phone.matches) g.w.dock = dockAfterMove(g.w.bounds);
        fit(g.w);
      }
    });
    const end = (e) => {
      if (!gesture || e.pointerId !== gesture.id) return;
      e.preventDefault(); e.stopPropagation();
      // A grip let go is still under the pointer, which followed it: it stays unlit until the pointer leaves it.
      const grip = gesture.handle;
      if (grip.matches(".sheet-edge, .sheet-corner") && !("letGo" in grip.dataset)) {
        grip.dataset.letGo = "";
        grip.addEventListener("pointerleave", () => { delete grip.dataset.letGo; }, { once: true });
      }
      finish();
      if (e.type !== "pointerup") suppressClick = false;
    };
    on(window, "pointerup", end); on(window, "pointercancel", end); on(window, "lostpointercapture", end);
    on(window, "blur", () => { finish(); suppressClick = false; });
    on(parent, "click", (e) => {
      const w = findWindow(e.target);
      if (!w) return;
      if (suppressClick && e.detail !== 0) { suppressClick = false; e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (e.target.closest(".sheet-expand")) {
        expand.blur();
        if (!isOpen(main)) select(main, available(main.tab) ? main.tab : "roster", true);
        else if (expand.dataset.dir === "up") raise();
        else close(main);
        return;
      }
      const tab = e.target.closest("[data-tab]");
      if (tab) {
        if (tab.dataset.tab === w.tab && w.node.dataset.open === "true") close(w);
        else select(w, tab.dataset.tab, true);
      }
    });
    on(parent, "keydown", (e) => {
      const w = findWindow(e.target);
      if (!w) return;
      const tab = e.target.closest("[data-tab]"), handle = e.target.closest(".sheet-drag, .sheet-corner, .sheet-edge");
      const arrows = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
      if (tab && (arrows.includes(e.key) || e.key === "Home" || e.key === "End")) {
        e.preventDefault(); e.stopPropagation();
        const tabs = w.tabs.filter((t) => !t.hidden), i = tabs.indexOf(tab);
        const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1) + tabs.length) % tabs.length;
        select(w, tabs[next].dataset.tab, true); tabs[next].focus({ preventScroll: true });
      } else if (handle && arrows.includes(e.key)) {
        e.preventDefault(); e.stopPropagation(); measure(w); firstVisit = false;
        const step = e.shiftKey ? 32 : 10, dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        if (handle.dataset.corner || handle.dataset.edge) resize(w, w.bounds, handle.dataset.corner || handle.dataset.edge, dx, dy);
        else { w.bounds.x += dx; w.bounds.y += dy; w.rect.x = w.bounds.x; w.rect.y = w.bounds.y; if (!phone.matches) w.dock = dockAfterMove(w.bounds); fit(w); }
        refresh(); save();
      }
    });
    on(parent, "dblclick", (e) => {
      const w = findWindow(e.target);
      if (!w || !e.target.closest(".sheet-drag")) return;
      finish(); firstVisit = false;
      if (w === main) {
        w.rect = null; w.dock = null; savedHeight = null;
        root.style.removeProperty("--sheet-height");
      } else { w.rect.width = 380; w.rect.height = 520; }
      fit(w); refresh(); save();
    });
    const layout = () => { finish(); refresh(); scheduleSave(); };
    on(window, "resize", layout); on(bottom, "change", layout); on(phone, "change", layout);
    if (window.visualViewport) { on(window.visualViewport, "resize", layout); on(window.visualViewport, "scroll", layout); }
    on(window, "pagehide", () => { finish(); save(); });
    let signedIn = !!BL.net.state.me, cloud = available("cloud");
    const unsubscribe = BL.net.subscribe(() => {
      if (signedIn === !!BL.net.state.me && cloud === available("cloud")) return;
      signedIn = !!BL.net.state.me; cloud = available("cloud");
      finish();
      refresh(); save();
    });
    refresh();
    front(null);
    // Games start folded without overwriting the visitor's ordinary panel choices.
    const setPlaying = (on) => {
      if (!!playing === !!on) return;
      finish();
      if (on) {
        playing = { folded, windows: windows.map((w) => ({ node: w.node, open: w.open, tab: w.tab })) };
        for (const w of windows) w.open = false;
        folded = true;
        if (document.activeElement?.closest(".sheet")) document.activeElement.blur();
      } else {
        folded = playing.folded;
        for (const w of windows) {
          const was = playing.windows.find((p) => p.node === w.node);
          w.open = was?.open || false;
          if (was) w.tab = was.tab;
        }
        playing = null;
      }
      front(null);
      refresh();
    };
    const api = {
      // The first visit's Bananas, only while panels are neither hidden nor folded for a game.
      welcome() {
        if (!firstVisit || disposed || hidden || playing || folded) return false;
        select(main, "bananas");
        return true;
      },
      setPlaying,
      setBanner(foot, corner, edge) {
        if (foot === banner.foot && corner === banner.corner && edge === banner.edge) return;
        banner.foot = foot; banner.corner = corner; banner.edge = edge;
        refresh();
      },
      // `viewed`, as a tab's own press, says the visitor opened it, so its count clears (`sheetview`).
      selectTab(name, viewed = false) { finish(); show(name, viewed); },
      // The tabs this sheet offers now, in NAMES order (game-menu.js lists them so, Ooga Chat above the Ember Den).
      names: (every = false) => every ? [...NAMES] : NAMES.filter(available),
      // Closes the window a panel stands in (the new layout's × on its title, game-menu.js).
      closePanel(name) {
        const w = ownerOf(name);
        if (w && isOpen(w)) { finish(); close(w); }
      },
      // A scene's tab comes and goes with what it needs: offered, it shows on the rail and, with `open`, opens at once on
      // the panel that holds it; taken back, that panel goes back to the tab and the open or closed state it had before.
      offer(name, on, open = false) {
        if (offered.has(name) === !!on) return;
        finish();
        if (on) {
          offered.add(name);
          offerBefore = open ? { tab: main.tab, open: main.open, folded } : null;
          if (open) show(name); else { refresh(); save(); }
        } else {
          offered.delete(name);
          const before = offerBefore; offerBefore = null;
          // A window of its own goes with its tab. The drawer goes back to the tab it had, or one no window holds.
          for (const w of [...windows]) if (w !== main && w.tab === name) remove(w);
          if (main.tab === name) {
            const free = (tab) => available(tab) && (!ownerOf(tab) || ownerOf(tab) === main);
            main.tab = before && free(before.tab) ? before.tab : NAMES.find(free) || "roster";
            if (before) { main.open = before.open; folded = before.folded; }
          }
          refresh(); save();
        }
      },
      fold() { finish(); firstVisit = false; folded = true; if (document.activeElement?.closest(".sheet")) document.activeElement.blur(); refresh(); save(); },
      escape() {
        const w = [...windows].reverse().find((w) => !w.node.hidden && w.node.dataset.open === "true" && w.node.getClientRects().length);
        if (!w) return false;
        finish(); close(w); return true;
      },
      setHidden(on) { if (hidden === !!on) return; finish(); hidden = !!on; if (hidden && document.activeElement?.closest(".sheet")) document.activeElement.blur(); refresh(); },
      dispose() {
        setPlaying(false); finish(); unyield(); save(); disposed = true; observe.disconnect(); unsubscribe();
        if (paintBadges === showCounts) paintBadges = null;
        for (const off of listeners) off();
        listeners.length = 0;
        for (const panel of panels) { content.append(panel); panel.hidden = !available(panel.dataset.panel) || panel.dataset.panel !== main.tab; }
        for (const w of windows) if (w !== main) w.node.remove();
        main.body.inert = false; main.body.removeAttribute("aria-hidden");
        root.querySelector(".sheet-drag").remove();
        for (const handle of root.querySelectorAll(".sheet-corner, .sheet-edge")) handle.remove();
        root.hidden = false;
        if (live === api) live = null;
        notify();
      }
    };
    live = api;
    return api;
  };
  // Asked once by the director: a missed moment (no sheet up, a game, a choice already made) is not tried again.
  const welcome = () => {
    const opened = !!live && live.welcome();
    firstVisit = false;
    return opened;
  };
  // Opens a tab on the live sheet (cloud-panel.js asks a chat's host there before the banner's Sign out).
  const selectTab = (name, viewed) => { if (live) live.selectTab(name, viewed); };
  // The tabs on offer, and one tab's unread count, for the new layout's list of the panels (game-menu.js).
  const names = (every) => live ? live.names(every) : [];
  const unread = (name) => badges[name] || 0;
  // The new layout's × on a panel's title (game-menu.js) closes that panel's window.
  const closePanel = (name) => { if (live) live.closePanel(name); };
  // Offers or takes back a scene's own tab on the live sheet (poker-seated.js's `poker`).
  const offer = (name, on, open) => { if (live) live.offer(name, on, open); else if (on) offered.add(name); else offered.delete(name); };
  BL.sheet = { create, visible, tabFor, setBadge, note, unnote, watchViews, attending, welcome, selectTab, names, unread, closePanel, offer, notices: noticeList, subscribeNotices, acknowledge };
})();
