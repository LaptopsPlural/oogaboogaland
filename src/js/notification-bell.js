// The banner's bell (docs/review-notices.md): every notification for a signed-in visitor, in one place. Two kinds:
// what happens on the island while they are not looking, which the panels count (sheet.js `notices`: players coming
// online and going, runs of new lines in The Commons, requests to speak in Ooga Chat), and reviews on their own pull
// requests, which the Worker keeps a week (worker/src/review-notices.js) and its room pushes as each comes
// (`net.subscribeReviews`). The bell shows with the count of everything unread; its press opens the list under it,
// which reads them all (signed out, which has none of them, the list says what signing in brings, with Sign in where
// the page has a backend): the reviews are marked seen and each counted tab is told it was looked at
// (`sheet.acknowledge`), as opening it would. An island row opens its tab; a review row opens the review on GitHub in a
// new tab; × removes a review and Clear all removes every review. A new review rings the bell, chimes softly at the
// game sounds' level and is read out politely; the island's own notices already toast. Other tabs of this browser
// follow the reviews over a BroadcastChannel. Nothing runs on a timer: reviews are read on sign-in, on each room welcome
// (a page back from a dropped socket picks up what it missed) and when a tab shown again has not read them for a minute.
// On a desktop in the new layout (`popsUp`) each new one also pops up as a card under the rail (`#notification-pops`), at
// most POP_MAX, newest on top, each gone after POP_MS unless the pointer rests on them: a click opens it as its row in the
// list would (a review is then seen), × puts the card away and leaves it unread under the bell, and opening the list puts
// every card away. The join line the players' tab would toast at the top left (players.js) is left to its card there.
// `create({ button })` wires the button and the `#notifications` markup once a page; `receive`, `open`, `close`,
// `dispose`, `read`, `stats`. Under `debug=1&reviews=fixture` it shows sample reviews and reads none.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const KEEP = 30, ISLAND_KEEP = 12, STALE_MS = 60000, RING_MS = 1400, POP_MAX = 3, POP_MS = 6000, POP_FADE_MS = 300;
  const SIGN_IN = "Sign in to see here when players come online, new lines in The Commons and reviews of your pull requests.";
  const NO_SIGN_IN = "Notifications come with signing in, which this copy of the page can't do.";
  let desktop = null;
  const popsUp = () => document.body.dataset.ui === "next" && (desktop = desktop || window.matchMedia("(min-width: 721px) and (pointer: fine)")).matches;
  const STATES = new Set(["approved", "changes", "commented", "watchtower"]);
  const HEARD = { approved: "approved", changes: "asked for changes", commented: "commented" };
  const CHIP = { approved: "Approved", changes: "Changes requested", commented: "Commented" };
  // Watchtower's mark: a lookout tower, drawn in the banner's stroke.
  const TOWER = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M7 21h10M9 21l1-10h4l1 10M8 11h8M7 7l5-4 5 4v4H7z"/><path d="M12 7v1"/></svg>';
  const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const positive = (v) => Number.isSafeInteger(v) && v > 0;
  const words = (v, max) => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "";
  // A review from the Worker, checked at the boundary; null when it is not one.
  const accept = (n) => {
    if (!object(n) || !positive(n.id) || !positive(n.number) || !STATES.has(n.state) || !Number.isSafeInteger(n.reviewerId) || !Number.isSafeInteger(n.at)) return null;
    if (typeof n.url !== "string" || !n.url.startsWith("https://github.com/") || n.url.length > 300) return null;
    return { id: n.id, repo: words(n.repo, 100), number: n.number, title: words(n.title, 200), reviewer: words(n.reviewer, 39),
      reviewerId: n.reviewerId, state: n.state, verdict: words(n.verdict, 80), url: n.url, at: n.at, seen: n.seen === true };
  };
  // Same review thread: a newer review by the same reviewer replaces one not yet seen, as the Worker keeps them.
  const sameThread = (a, b) => a.repo === b.repo && a.number === b.number && a.reviewerId === b.reviewerId && (a.state === "watchtower") === (b.state === "watchtower");
  // The chip's words and tone: Watchtower's verdict as it wrote it, a reviewer's state otherwise.
  const chipOf = (n) => {
    if (n.state !== "watchtower") return { text: CHIP[n.state], tone: n.state === "approved" ? "good" : n.state === "changes" ? "fix" : "plain" };
    const v = n.verdict;
    if (/malicious/i.test(v)) return { text: "Possible malicious code", tone: "bad" };
    if (!v) return { text: "Reviewed", tone: "plain" };
    return { text: v, tone: /^(no|0) required fix/i.test(v) ? "good" : /required fix/i.test(v) ? "fix" : "plain" };
  };
  const ago = (at, now) => {
    const s = Math.max(0, now - at);
    return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
  };
  const where = (n) => `${n.repo && n.repo !== "oogaboogaland" ? n.repo : ""}#${n.number}`;
  const heading = (n) => n.state === "watchtower" ? "Watchtower reviewed" : `${n.reviewer} ${HEARD[n.state]}`;
  const sample = (now) => [
    { id: 9001, repo: "oogaboogaland", number: 1125, title: "Ember Den table rules and live clock", reviewer: "watchtower", reviewerId: 0, state: "watchtower", verdict: "10 required fixes", url: "https://github.com/OogaBoogaX/oogaboogaland/pull/1125", at: now - 120, seen: false },
    { id: 9002, repo: "oogaboogaland", number: 1122, title: "Poker seat entry in first person", reviewer: "ooga-reviewer", reviewerId: 0, state: "approved", verdict: "", url: "https://github.com/OogaBoogaX/oogaboogaland/pull/1122", at: now - 2400, seen: false },
    { id: 9003, repo: "bananapayserver", number: 88, title: "Lightning invoice expiry follows the kiosk's timer", reviewer: "cave-maintainer", reviewerId: 0, state: "changes", verdict: "", url: "https://github.com/OogaBoogaX/bananapayserver/pull/88", at: now - 9000, seen: false },
    { id: 9004, repo: "oogaboogaland", number: 1118, title: "Merge Rock bridge lanterns flicker less", reviewer: "watchtower", reviewerId: 0, state: "watchtower", verdict: "No required fixes", url: "https://github.com/OogaBoogaX/oogaboogaland/pull/1118", at: now - 90000, seen: true },
  ];

  const create = ({ button }) => {
    const net = BL.net, sheet = BL.sheet, $ = (id) => document.getElementById(id);
    const panel = $("notifications"), islandHead = $("notifications-island-head"), islandList = $("notifications-island");
    const reviewHead = $("notifications-reviews-head"), reviewList = $("notifications-reviews"), empty = $("notifications-empty");
    const clear = $("notifications-clear"), count = $("notification-bell-count"), live = $("notification-bell-live"), pops = $("notification-pops");
    const signin = $("notifications-signin"), signinText = $("notifications-signin-text"), signinGo = $("notifications-signin-go"), foot = $("notifications-foot");
    const params = new URLSearchParams(location.search);
    const fixture = params.get("debug") === "1" && params.get("reviews") === "fixture";
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("ooga-reviews") : null;
    // `island` is what the open list has read from the panels, newest first: kept while it stays open, gone as it closes.
    // `fresh`: the reviews that were unread as the list opened, or came while it was open, which keep their dot meanwhile.
    const fresh = new Set();
    let reviews = [], island = [], account = 0, readAt = 0, reading = null, ringTimer = 0, audio = null, disposed = false;
    // The cards showing, newest first: { key, li, review, timer }.
    const popped = [];
    let hovering = false, popSeq = 0;
    const stats = { reads: 0, pushes: 0, chimes: 0 };
    const unseen = () => { let n = 0; for (const x of reviews) if (!x.seen) n++; return n; };
    const api = (path, init) => fetch(path, { credentials: "same-origin", headers: { accept: "application/json", ...(init && init.body ? { "content-type": "application/json" } : {}) }, ...init });

    const paintButton = () => {
      const n = unseen() + sheet.notices().unread;
      button.hidden = false;
      button.dataset.unseen = String(n > 0);
      count.textContent = n > 99 ? "99+" : String(n);
      count.hidden = n === 0;
      button.title = n ? `Notifications · ${n} new` : "Notifications";
      button.setAttribute("aria-label", n ? `Notifications, ${n} new` : "Notifications");
    };
    const islandRow = (line) => {
      const li = document.createElement("li"), row = document.createElement(line.name ? "button" : "span"), mark = document.createElement("span"), text = document.createElement("span");
      li.className = "notification-row notification-island"; li.dataset.kind = line.kind || "earlier";
      mark.className = "notification-mark"; mark.setAttribute("aria-hidden", "true");
      if (line.kind === "chat") mark.append(BL.nativeIcons.svg("chat"));
      text.className = "notification-text"; text.textContent = line.text;
      row.className = "notification-link";
      if (line.name) { row.type = "button"; row.dataset.tab = line.name; row.title = line.name === "chat" ? "Open The Commons" : line.name === "cloud" ? "Open Ooga Chat" : "Open Online Oogas"; }
      row.append(mark, text); li.append(row);
      return li;
    };
    const reviewRow = (n, now) => {
      const li = document.createElement("li"), link = document.createElement("a"), face = document.createElement("span");
      const body = document.createElement("span"), top = document.createElement("span"), who = document.createElement("span"), when = document.createElement("time");
      const title = document.createElement("span"), chip = document.createElement("span"), drop = document.createElement("button");
      li.className = "notification-row notification-review"; li.dataset.seen = String(n.seen && !fresh.has(n.id)); li.dataset.state = n.state;
      link.className = "notification-link"; link.href = n.url; link.target = "_blank"; link.rel = "noopener noreferrer";
      face.className = "notification-face"; face.setAttribute("aria-hidden", "true");
      if (n.state === "watchtower") { face.dataset.watchtower = "true"; face.innerHTML = TOWER; }
      else if (n.reviewerId > 0) {
        const img = document.createElement("img");
        img.alt = ""; img.width = img.height = 32; img.loading = "lazy"; img.decoding = "async"; img.src = `/api/avatar/${n.reviewerId}`;
        img.addEventListener("error", () => { img.remove(); face.textContent = (n.reviewer[0] || "?").toUpperCase(); }, { once: true });
        face.append(img);
      } else face.textContent = (n.reviewer[0] || "?").toUpperCase();
      body.className = "notification-body"; top.className = "notification-top"; who.className = "notification-who"; who.textContent = heading(n);
      when.className = "notification-when"; when.dateTime = new Date(n.at * 1000).toISOString(); when.textContent = ago(n.at, now);
      title.className = "notification-title"; title.textContent = `${where(n)} ${n.title}`;
      const c = chipOf(n);
      chip.className = "notification-chip"; chip.dataset.tone = c.tone; chip.textContent = c.text;
      top.append(who, when); body.append(top, title, chip); link.append(face, body);
      link.setAttribute("aria-label", `${heading(n)} ${where(n)}, ${n.title}: ${c.text}. Opens on GitHub`);
      drop.type = "button"; drop.className = "notification-drop"; drop.textContent = "×"; drop.dataset.id = String(n.id);
      drop.setAttribute("aria-label", `Remove the review on ${where(n)}`);
      li.append(link, drop);
      return li;
    };
    // The rows, made afresh while the list shows: at most ISLAND_KEEP and KEEP of them.
    const render = () => {
      if (panel.hidden) return;
      const out = !fixture && !net.state.me;
      signin.hidden = !out; foot.hidden = out;
      if (out) {
        signinText.textContent = net.state.backend ? SIGN_IN : NO_SIGN_IN;
        signinGo.hidden = !net.state.backend;
        islandList.replaceChildren(); reviewList.replaceChildren();
        islandHead.hidden = reviewHead.hidden = empty.hidden = true;
        return;
      }
      const now = Math.floor(Date.now() / 1000);
      // A count its tab keeps unread (The Commons in its private view) leads the island's rows.
      const shown = sheet.notices().lines.concat(island).slice(0, ISLAND_KEEP);
      islandList.replaceChildren(...shown.map(islandRow));
      reviewList.replaceChildren(...reviews.map((n) => reviewRow(n, now)));
      islandHead.hidden = !shown.length; reviewHead.hidden = !reviews.length;
      empty.hidden = shown.length + reviews.length > 0;
      clear.disabled = !reviews.length;
    };
    const unpop = (card) => {
      window.clearTimeout(card.timer);
      popped.splice(popped.indexOf(card), 1);
      card.li.remove();
    };
    const unpopAll = () => { while (popped.length) unpop(popped[0]); };
    const fade = (card) => {
      window.clearTimeout(card.timer);
      if (hovering) return;
      card.timer = window.setTimeout(() => { card.li.dataset.gone = "true"; card.timer = window.setTimeout(() => unpop(card), POP_FADE_MS); }, POP_MS);
    };
    // A row of the list as a card of its own; one with the same key (a run of messages growing) gives way to it.
    const pop = (key, li, review = 0) => {
      if (!popsUp() || !panel.hidden) return;
      const was = popped.find((c) => c.key === key);
      if (was) unpop(was);
      li.querySelector(".notification-drop")?.remove();
      const x = document.createElement("button");
      x.type = "button"; x.className = "notification-pop-close"; x.textContent = "×"; x.setAttribute("aria-label", "Put this notification away");
      li.classList.add("notification-pop"); li.append(x);
      const card = { key, li, review, timer: 0 };
      popped.unshift(card); pops.prepend(li);
      while (popped.length > POP_MAX) unpop(popped[popped.length - 1]);
      fade(card);
    };
    // The open list reads what it shows: the panels' notices move into `island`, and the reviews are marked seen.
    let acknowledging = false;
    const readAll = () => {
      // Each tab acknowledged tells the bell again (`onNotices`); this read already takes in what that would.
      if (acknowledging) return;
      const before = sheet.notices();
      if (before.lines.length || before.earlier) {
        acknowledging = true;
        try { sheet.acknowledge(); } finally { acknowledging = false; }
        // A count its tab keeps (The Commons in its private view) stays unread, and `render` lists it from the panels.
        const kept = new Set(sheet.notices().lines.map((l) => l.name));
        const read = before.lines.filter((l) => !kept.has(l.name));
        if (before.earlier) read.push({ name: "", kind: "", text: `${before.earlier} earlier` });
        island = read.concat(island).slice(0, ISLAND_KEEP);
      }
      const ids = [];
      for (const n of reviews) if (!n.seen) { n.seen = true; ids.push(n.id); fresh.add(n.id); }
      if (ids.length) {
        channel?.postMessage({ account, seen: ids });
        if (!fixture) api("/api/reviews/seen", { method: "POST", body: JSON.stringify({ ids }) }).catch(() => {});
      }
    };
    const take = (list) => {
      reviews = list.slice(0, KEEP);
      if (!panel.hidden) readAll();
      paintButton(); render();
    };
    const read = () => {
      if (fixture || !account || !net.state.reviews) return Promise.resolve();
      if (reading) return reading;
      readAt = Date.now(); stats.reads++;
      const asked = account;
      reading = api("/api/reviews").then((res) => res.ok ? res.json() : null).then((data) => {
        if (disposed || asked !== account || !data || !Array.isArray(data.reviews)) return;
        const fresh = [];
        for (const raw of data.reviews) { const n = accept(raw); if (n) fresh.push(n); }
        take(fresh);
      }).catch(() => {}).finally(() => { reading = null; });
      return reading;
    };

    // A soft two-note chime at the game sounds' level (sound.js), only once the browser has let this page make sound.
    const chime = () => {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx || BL.sound.muted || !(navigator.userActivation && navigator.userActivation.hasBeenActive)) return;
      try {
        audio = audio || new Ctx();
        if (audio.state === "suspended") audio.resume().catch(() => {});
        const out = BL.sound.output(audio), t = audio.currentTime + 0.02;
        for (const [f, at] of [[1318.5, 0], [1975.5, 0.11]]) {
          const osc = audio.createOscillator(), gain = audio.createGain();
          osc.type = "sine"; osc.frequency.value = f;
          gain.gain.setValueAtTime(0.0001, t + at);
          gain.gain.exponentialRampToValueAtTime(0.09, t + at + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.55);
          osc.connect(gain); gain.connect(out);
          osc.start(t + at); osc.stop(t + at + 0.6);
        }
        stats.chimes++;
      } catch { /* no sound is no harm */ }
    };
    const ring = () => {
      button.dataset.ring = "true";
      window.clearTimeout(ringTimer);
      ringTimer = window.setTimeout(() => { delete button.dataset.ring; }, RING_MS);
    };
    // One review, pushed by the room or handed on by another tab; `quiet` for one another tab already rang for.
    const receive = (raw, quiet = false) => {
      const n = accept(raw);
      if (!n) return false;
      reviews = reviews.filter((x) => x.id !== n.id && !(sameThread(x, n) && !x.seen));
      reviews.unshift(n);
      if (reviews.length > KEEP) reviews.length = KEEP;
      stats.pushes++;
      if (!quiet) channel?.postMessage({ account, notice: raw });
      if (!panel.hidden) readAll();
      else if (!quiet) {
        ring(); chime();
        live.textContent = `New review on ${where(n)}: ${n.state === "watchtower" ? chipOf(n).text : `${n.reviewer} ${HEARD[n.state]}`}`;
        pop(`review${n.id}`, reviewRow(n, Math.floor(Date.now() / 1000)), n.id);
      }
      paintButton(); render();
      return true;
    };
    const remove = (id) => {
      const card = popped.find((c) => c.review === id);
      if (card) unpop(card);
      const before = reviews.length;
      reviews = reviews.filter((x) => x.id !== id);
      if (reviews.length !== before) { paintButton(); render(); }
    };

    // Under the button, its right edge on the button's as the sound panel hangs, kept on screen on a narrow one; in the
    // new layout's rail, on the rail's right edge (the menu button's), where all its pop-ups stand.
    const place = () => {
      const r = button.getBoundingClientRect(), edge = button.closest(".rail") && document.getElementById("rail-menu");
      const right = (edge || button).getBoundingClientRect().right, width = Math.min(380, window.innerWidth - 16);
      panel.style.setProperty("--notifications-top", `${Math.round(r.bottom + 8)}px`);
      panel.style.setProperty("--notifications-right", `${Math.round(Math.max(8, Math.min(window.innerWidth - right, window.innerWidth - width - 8)))}px`);
    };
    const onOutside = (e) => { if (!panel.contains(e.target) && !button.contains(e.target)) close(); };
    const open = () => {
      if (!panel.hidden || button.hidden) return;
      place(); unpopAll();
      panel.hidden = false;
      button.setAttribute("aria-expanded", "true");
      readAll(); paintButton(); render();
      window.addEventListener("resize", place);
      document.addEventListener("pointerdown", onOutside, true);
      panel.focus({ preventScroll: true });
    };
    function close() {
      if (panel.hidden) return;
      if (panel.contains(document.activeElement)) document.activeElement.blur();
      panel.hidden = true;
      island = []; fresh.clear();
      button.setAttribute("aria-expanded", "false");
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", onOutside, true);
    }
    const onClick = () => { if (panel.hidden) open(); else close(); };
    const onSignIn = () => net.login();
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation();
      close(); button.focus({ preventScroll: true });
    };
    const onList = (e) => {
      const drop = e.target.closest(".notification-drop");
      if (drop) {
        const id = Number(drop.dataset.id);
        remove(id);
        channel?.postMessage({ account, removed: id });
        if (!fixture) api(`/api/reviews/${id}`, { method: "DELETE" }).catch(() => {});
        panel.focus({ preventScroll: true });
        return;
      }
      const tab = e.target.closest("[data-tab]");
      if (tab) { close(); sheet.selectTab(tab.dataset.tab); return; }
      if (e.target.closest("a.notification-link")) window.setTimeout(close, 0);
    };
    const onClear = () => {
      reviews = []; island = []; unpopAll();
      paintButton(); render();
      channel?.postMessage({ account, cleared: true });
      if (!fixture) api("/api/reviews", { method: "DELETE" }).catch(() => {});
      panel.focus({ preventScroll: true });
    };
    // Another tab of this browser, on the same account: a review it heard, saw or removed.
    const onChannel = (e) => {
      const m = e.data;
      if (!object(m) || !account || m.account !== account) return;
      if (m.notice) receive(m.notice, true);
      else if (Array.isArray(m.seen)) { for (const n of reviews) if (m.seen.includes(n.id)) n.seen = true; paintButton(); render(); }
      else if (positive(m.removed)) remove(m.removed);
      else if (m.cleared === true) { reviews = []; paintButton(); render(); }
    };
    // Signed in, out or as someone else: a new account starts empty, with the list closed, and reads its own.
    const onNet = () => {
      const me = net.state.me, id = me ? me.id : 0;
      if (id !== account && !fixture) {
        account = id; reviews = []; island = []; unpopAll(); close();
        if (account) read();
      }
      paintButton(); render();
    };
    const onPush = (notice) => {
      if (!account || fixture) return;
      if (notice === null) read();
      else receive(notice);
    };
    // A panel's notice while the list is open is read at once; otherwise it counts, and a line it adds pops up.
    const onNotices = (line) => {
      if (!panel.hidden) { readAll(); render(); }
      else if (line && !acknowledging) {
        pop(line.kind === "chat" ? "chat" : `island${++popSeq}`, islandRow(line));
        if (popsUp() && line.kind !== "chat") live.textContent = line.text;
      }
      paintButton();
    };
    // A card's click does what its row in the list would; a review opened there is seen.
    const onPops = (e) => {
      const li = e.target.closest(".notification-pop"), card = li && popped.find((c) => c.li === li);
      if (!card) return;
      if (e.target.closest(".notification-pop-close")) { unpop(card); return; }
      const tab = e.target.closest("[data-tab]");
      if (tab) { unpop(card); sheet.selectTab(tab.dataset.tab); return; }
      if (!e.target.closest("a.notification-link")) return;
      unpop(card);
      const n = reviews.find((x) => x.id === card.review);
      if (!n || n.seen) return;
      n.seen = true;
      channel?.postMessage({ account, seen: [n.id] });
      if (!fixture) api("/api/reviews/seen", { method: "POST", body: JSON.stringify({ ids: [n.id] }) }).catch(() => {});
      paintButton(); render();
    };
    // While the pointer rests on the cards none of them goes.
    const onEnter = () => { hovering = true; for (const c of popped) { window.clearTimeout(c.timer); delete c.li.dataset.gone; } };
    const onLeave = () => { hovering = false; for (const c of popped) fade(c); };
    const onVisible = () => { if (document.visibilityState === "visible" && account && Date.now() - readAt > STALE_MS) read(); };

    button.addEventListener("click", onClick);
    panel.addEventListener("keydown", onKey);
    panel.addEventListener("click", onList);
    $("notifications-close").addEventListener("click", close);
    clear.addEventListener("click", onClear);
    signinGo.addEventListener("click", onSignIn);
    pops.addEventListener("click", onPops);
    pops.addEventListener("pointerenter", onEnter);
    pops.addEventListener("pointerleave", onLeave);
    channel?.addEventListener("message", onChannel);
    document.addEventListener("visibilitychange", onVisible);
    const offNet = net.subscribe(onNet), offPush = net.subscribeReviews(onPush), offNotices = sheet.subscribeNotices(onNotices);
    if (fixture) { account = -1; take(sample(Math.floor(Date.now() / 1000))); }
    onNet();

    const dispose = () => {
      disposed = true;
      close(); unpopAll(); offNet(); offPush(); offNotices();
      window.clearTimeout(ringTimer);
      button.removeEventListener("click", onClick);
      panel.removeEventListener("keydown", onKey);
      panel.removeEventListener("click", onList);
      $("notifications-close").removeEventListener("click", close);
      clear.removeEventListener("click", onClear);
      signinGo.removeEventListener("click", onSignIn);
      pops.removeEventListener("click", onPops);
      pops.removeEventListener("pointerenter", onEnter);
      pops.removeEventListener("pointerleave", onLeave);
      channel?.close();
      document.removeEventListener("visibilitychange", onVisible);
      if (audio) audio.close().catch(() => {});
      audio = null;
    };
    return { receive, open, close, dispose, read, stats, get shown() { return !panel.hidden; }, get popped() { return popped.map((c) => c.key); },
      get reviews() { return reviews.map((n) => ({ ...n })); }, get island() { return island.map((l) => ({ ...l })); } };
  };
  BL.notificationBell = { create, accept, chipOf, popsUp };
})();
