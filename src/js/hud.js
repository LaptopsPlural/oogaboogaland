(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { iconRenderer: iconRendererMod } = BL;
  const { formatLarge } = BL.game;
  const { createNode, addChild, createCamera, boundsOf } = BL.scene;
  // Contributing Oogas is roster-panel.js's, shared with the Ooga Chat app: its rows, their order (this browser's Sorted
  // by choice, `ooga-roster-sort`), Show away and the stats strip. This file hands it the island's contributors and their
  // faces, and keeps the presence, host and voice marks on its rows.
  const { STATE_LABELS } = BL.rosterPanel;
  const stampOf = (contributor) => contributor.lastContributionAt || contributor.lastCommitAt;
  // Local control is online only while signed in; remote presence remains independent. An NPC ghost track
  // (npc-ghosts.js) shows its own activity (a gorilla its Ooga's), never online: the player driving that character
  // is a separate body, which carries the online dot itself.
  const statusFor = (cave) => {
    const actor = cave.tooltipOwner || cave;
    const online = !cave.ghostTrack && (cave.remoteControlled || actor.remoteControlled
      || !!BL.net.state.me && (cave.controlled || actor.humanControlled));
    return online ? "online" : actor.state === "away" ? "chilling" : actor.state;
  };
  const $ = (id) => document.getElementById(id);
  let donationStats = null, liveDonors = null;
  const setDonationStats = (stats) => {
    donationStats = stats;
    if (liveDonors) liveDonors(true);
  };
  const currentDonationRate = () => {
    const live = BL.donationRate.current, saved = BL.donations.state.tally?.rate;
    return live && (!saved || live.at >= saved.at) ? live : saved;
  };
  let valuedSats, valuedPrice, donatedValueText = "";
  // The panel and pile label share today's value, including precision and
  // missing-price handling. Cache formatting for the pile's overlay loop.
  const donationValueText = () => {
    const tally = BL.donations.real ? BL.donations.state.tally : donationStats;
    const sats = tally ? BL.donations.real ? tally.sats : tally.totalSats : null;
    const price = currentDonationRate()?.usdPerBtc;
    if (!donatedValueText || sats !== valuedSats || price !== valuedPrice) {
      valuedSats = sats; valuedPrice = price;
      donatedValueText = BL.bananaPanel.valueText(sats, price);
    }
    return donatedValueText;
  };
  const MESSAGE_FADE_MS = 300;
  // The window width from which the top buttons stand as large as the equipment row's, each named inside it.
  const WIDE_BANNER = 1100;
  // The page's one message list (`#message-log`), which every scene's HUD, the director and The Commons share: plain
  // text at the lower left, each new line coming in at the bottom and pushing the older up, at most `LOG_MAX` at once
  // (the oldest going as another comes), each fading after `LOG_LIFE_MS`. The same text as the newest line counts up
  // on it (×2) instead of adding one, and a line given a `key` (`toast(text, key)`) is written over in place while it
  // shows (`toastShown`). Its elements are a pool of `LOG_MAX`, reused.
  const LOG_MAX = 10, LOG_LIFE_MS = 8000;
  const logFree = [], logLive = [];
  const logLine = () => {
    let li = logFree.pop();
    if (!li) {
      li = document.createElement("li");
      li.className = "message-line";
      li.append(document.createElement("b"), document.createElement("span"), document.createElement("i"));
      li.timer = 0; li.gone = 0;
    }
    return li;
  };
  const logDrop = (li) => {
    window.clearTimeout(li.timer); window.clearTimeout(li.gone);
    const i = logLive.indexOf(li);
    if (i >= 0) logLive.splice(i, 1);
    li.remove();
    li.removeAttribute("data-gone");
    // Its words go with it, so a pooled line keeps nobody's chat.
    li.key = ""; li.text = ""; li.name = ""; li.count = 0; li.chat = false; li.style.color = "";
    for (const c of li.children) c.textContent = "";
    logFree.push(li);
  };
  const logLife = (li) => {
    window.clearTimeout(li.timer); window.clearTimeout(li.gone);
    li.removeAttribute("data-gone");
    li.timer = window.setTimeout(() => { li.dataset.gone = "true"; li.gone = window.setTimeout(() => logDrop(li), MESSAGE_FADE_MS); }, LOG_LIFE_MS);
  };
  const logWrite = (li, name, text) => {
    li.children[0].textContent = name ? name + ": " : "";
    li.children[0].hidden = !name;
    li.children[1].textContent = text;
    li.children[2].textContent = li.count > 1 ? ` ×${li.count}` : "";
  };
  const logPush = (name, text, key, color = "") => {
    const box = $("message-log");
    if (!box) return;
    const label = String(text == null ? "" : text), last = logLive[logLive.length - 1];
    if (key) {
      const was = logLive.find((li) => li.key === key);
      if (was) { was.text = label; was.count = 1; logWrite(was, name, label); logLife(was); return; }
    } else if (last && !last.key && last.text === label && last.name === name) {
      last.count++; logWrite(last, name, label); logLife(last); return;
    }
    while (logLive.length >= LOG_MAX) logDrop(logLive[0]);
    const li = logLine();
    li.key = key || ""; li.text = label; li.name = name; li.count = 1;
    li.style.color = color;
    logWrite(li, name, label);
    box.append(li);
    logLive.push(li);
    logLife(li);
  };
  const toast = (text, key) => logPush("", text, key);
  const toastShown = (key, text) => logLive.some((li) => li.key === key && li.text === text && !li.dataset.gone);
  /** A Commons line in the list too, its speaker's name before it, in `color` (another player's own, chat.js). */
  const chatLine = (name, text, color) => { logPush(String(name || ""), text, "", color || ""); const li = logLive[logLive.length - 1]; if (li) li.chat = true; };
  /** Every Commons line out of the list at once, timers and words and all (a sign-out clears this page's transcript). */
  const clearChat = () => { for (let i = logLive.length - 1; i >= 0; i--) if (logLive[i].chat) logDrop(logLive[i]); };
  // Page-owned recovery stays through scene visits, beside ordinary toasts such as payment notices.
  let reloadOffered = false;
  const offerReload = (message = "Ooga Booga Land was updated") => {
    if (reloadOffered) return;
    reloadOffered = true;
    const box = $("reload-notice"), reload = document.createElement("button");
    reload.type = "button"; reload.className = "link"; reload.textContent = "Reload";
    reload.addEventListener("click", () => location.reload(), { once: true });
    box.replaceChildren(`${message} · `, reload);
    box.hidden = false;
    $("message-stack").append(box);
    box.classList.add("show");
  };
  // A newer version live (deferred.js `stale`): besides the reload above, a line at the foot of every side-panel tab, as
  // Ooga Chat's own (its device line), which moves with its panel between the sheet's windows. Its × hides every copy
  // until the page reloads; the reload above stays.
  let updateOffered = false;
  const offerUpdate = () => {
    offerReload();
    if (updateOffered) return;
    updateOffered = true;
    const lines = [];
    // By id, wherever each panel stands: a tab dragged into a window of its own lives beside #sheet, not in it.
    for (const panel of document.querySelectorAll("#bananas-panel, #roster-panel, #players-panel, #chat-panel, #cloud-panel")) {
      const line = document.createElement("p"), words = document.createElement("span"), take = document.createElement("button"), hide = document.createElement("button");
      line.className = "reload-line";
      line.setAttribute("role", "status");
      words.textContent = "A newer Ooga Booga Land is ready.";
      take.type = hide.type = "button";
      take.className = "link";
      take.textContent = "Reload";
      take.addEventListener("click", () => location.reload(), { once: true });
      hide.className = "reload-line-close";
      hide.textContent = "×";
      hide.title = "Hide this until the page reloads";
      hide.setAttribute("aria-label", hide.title);
      hide.addEventListener("click", () => { for (const el of lines) el.remove(); }, { once: true });
      line.append(words, take, hide);
      lines.push(line);
      panel.append(line);
    }
  };
  const BOARD_STATE_KEY = "oogaboogaland.oogatron.windows.v1";
  const MAX_FLOATING_BOARDS = 12;
  const readBoardState = () => {
    try {
      const state = JSON.parse(localStorage.getItem(BOARD_STATE_KEY));
      if (!state || state.version !== 1 || !Array.isArray(state.windows)) return null;
      const windows = [];
      for (const entry of state.windows.slice(0, MAX_FLOATING_BOARDS)) {
        if (!entry || !Number.isFinite(entry.x) || entry.x < 0 || !Number.isFinite(entry.y) || entry.y < 0
          || !Number.isFinite(entry.width) || entry.width <= 0 || typeof entry.paused !== "boolean") continue;
        const screen = entry.screen;
        if (!screen || !["recent", "totals", "repo", "leaderboard"].includes(screen.name)) continue;
        const params = {};
        let valid = true;
        for (const key of ["name", "repo", "type"]) {
          const value = screen.params?.[key];
          if (value === undefined) continue;
          if (typeof value !== "string" || value.length > 256) { valid = false; break; }
          params[key] = value;
        }
        if (!valid || screen.name === "repo" && !params.name
          || screen.name === "leaderboard" && !["commits", "prs", "reviews", "issues", "comments"].includes(params.type)) continue;
        const filters = {};
        for (const kind of ["repos", "users", "types"]) {
          const values = entry.filters?.[kind];
          filters[kind] = Array.isArray(values) ? [...new Set(values.slice(0, kind === "types" ? 6 : 512)
            .filter((value) => typeof value === "string" && value.length <= 256
              && (kind !== "types" || ["commit", "pr", "review", "merge", "issue", "comment"].includes(value))))] : null;
        }
        windows.push({ x: entry.x, y: entry.y, width: entry.width, paused: entry.paused, screen: { name: screen.name, params }, filters, rollup: entry.rollup === true,
          controlsHidden: entry.controlsHidden === true });
      }
      return { windows, lastUsed: Number.isInteger(state.lastUsed) ? state.lastUsed : -1,
        lastWidth: Number.isFinite(state.lastWidth) && state.lastWidth > 0 ? state.lastWidth : 440 };
    } catch { return null; }
  };
  // Sign headings and the panel tabs' icons: sign-glyphs.js and native-icons.js draw them, shared with the Ooga Chat
  // app. The tabs fill before sheet.js copies them for its windows.
  const { lettering: signLettering, letter: letterSign } = BL.signGlyphs;
  for (const el of document.querySelectorAll("[data-sign]")) letterSign(el);
  BL.nativeIcons.fill(document);
  // Icons are rasterized once into an offscreen canvas.
  const ICON_PX = 48;
  const renderIcon = (item) => {
    const canvas = document.createElement("canvas");
    const iconRenderer = iconRendererMod.createRenderer(canvas, { width: ICON_PX, height: ICON_PX, transparent: true });
    const iconRoot = createNode();
    const node = item.buildNode();
    const bounds = boundsOf(node.geometry);
    const fit = 0.62 / Math.max(bounds.radius, 0.05);
    Object.assign(node.scale, { x: fit, y: fit, z: fit });
    Object.assign(node.position, { x: -bounds.center[0] * fit, y: -bounds.center[1] * fit, z: -bounds.center[2] * fit });
    if (item.rotation) Object.assign(node.rotation, item.rotation);
    addChild(iconRoot, node);
    const iconCamera = createCamera({ fov: 32, near: 0.1, far: 20 });
    Object.assign(iconCamera.position, { x: 1.6, y: 1.4, z: 2.4 });
    Object.assign(iconCamera.target, { x: 0, y: 0, z: 0 });
    iconRenderer.render(iconRoot, iconCamera);
    iconRenderer.dispose();
    return canvas;
  };
  // Draw the carried item's actual geometry, including likenesses and skins.
  // This owns only temporary icon nodes; the character's item is never reparented.
  const renderPrimaryIcon = (canvas, geometry, tall = false) => {
    const renderer = iconRendererMod.createRenderer(canvas, { width: ICON_PX, height: ICON_PX, transparent: true });
    const root = createNode(), pivot = createNode(), item = createNode({ geometry });
    const bounds = boundsOf(geometry), fit = (tall ? 0.52 : 0.67) / Math.max(bounds.radius, 0.05);
    item.scale.x = item.scale.y = item.scale.z = fit;
    item.position.x = -bounds.center[0] * fit;
    item.position.y = -bounds.center[1] * fit;
    item.position.z = -bounds.center[2] * fit;
    pivot.rotation.z = 0.55;
    addChild(root, pivot); addChild(pivot, item);
    const camera = createCamera({ fov: 32, near: 0.1, far: 20 });
    camera.position.x = 0.8; camera.position.y = 0.45; camera.position.z = 2.7;
    camera.target.x = camera.target.y = camera.target.z = 0;
    renderer.render(root, camera);
    renderer.dispose();
  };
  const copyPortraitNode = (source, portraitRoot, portraitGeometry, excluded = null) => {
    if (source.portraitHidden) return null;
    const copy = createNode({ geometry: source === portraitRoot ? portraitGeometry : source.geometry });
    Object.assign(copy.position, source.position);
    Object.assign(copy.rotation, source.rotation);
    Object.assign(copy.scale, source.scale);
    copy.visible = source.visible;
    for (const child of source.children) if (child.visible && !child.portraitHidden && !excluded?.has(child)) addChild(copy, copyPortraitNode(child, portraitRoot, portraitGeometry, excluded));
    return copy;
  };
  const renderFaceIcon = (canvas, cave, gorilla = null, px = ICON_PX, unlit = false) => {
    const renderer = iconRendererMod.createRenderer(canvas, { width: px, height: px, transparent: true, unlit });
    const source = gorilla ? gorilla.visualHead || gorilla.parts.head : cave.parts.head, geometry = gorilla ? source.geometry : cave.portraitHead;
    const root = createNode(), head = copyPortraitNode(source, source, geometry);
    const bounds = boundsOf(geometry), fit = (!gorilla && cave.traits.gasMask ? 0.68 : 0.78) / Math.max(bounds.radius, 0.05);
    head.position.x = head.position.y = head.position.z = 0;
    head.rotation.x = head.rotation.y = head.rotation.z = 0;
    head.scale.x = head.scale.y = head.scale.z = fit;
    head.position.x = -bounds.center[0] * fit;
    head.position.y = -bounds.center[1] * fit;
    head.position.z = -bounds.center[2] * fit;
    addChild(root, head);
    const camera = createCamera({ fov: 28, near: 0.1, far: 20 });
    // Caveman faces are built on +Z. Keep the portrait square to that plane so
    // the mode button reads as a face instead of another angled item icon.
    camera.position.x = camera.position.y = 0;
    camera.position.z = 2.7;
    camera.target.x = camera.target.y = camera.target.z = 0;
    renderer.render(root, camera);
    renderer.dispose();
  };
  // An Ooga standing square to the view, whole, as it stands posed now: its built parts copied (hidden ones left out)
  // and turned to face the camera, `w` by `h` pixels. A podium's portraits (HALLOWEEN: the arcade's ghost hunt's winners).
  const renderBodyIcon = (canvas, cave, w, h, weapons = true) => {
    const renderer = iconRendererMod.createRenderer(canvas, { width: w, height: h, transparent: true });
    const excluded = weapons ? null : new Set([cave.parts.club, cave.parts.gun]);
    const root = createNode(), body = copyPortraitNode(cave.root, null, null, excluded), tall = cave.bodyHeight;
    body.visible = true;
    body.position.x = body.position.z = 0;
    body.position.y = cave.baseY;
    body.rotation.x = body.rotation.y = body.rotation.z = 0;
    addChild(root, body);
    // Back far enough that the view's 28 degrees take in 1.2 of its height, for room over its head and under its feet.
    const camera = createCamera({ fov: 28, near: 0.1, far: 40 }), fit = tall * 0.6 / Math.tan(14 * Math.PI / 180);
    camera.position.x = 0; camera.position.y = tall * 0.55; camera.position.z = fit;
    camera.target.x = 0; camera.target.y = tall * 0.5; camera.target.z = 0;
    renderer.render(root, camera);
    renderer.dispose();
  };
  const create = ({ roster, healthEnabled = false, signal = null, escapeHeld = null }) => {
    const lifetime = signal ? null : new AbortController();
    signal = signal || lifetime.signal;
    // The Bananas panel's markup (banana-panel.js, shared with the Ooga Chat app): built and lettered on the first visit,
    // then kept for the page life, before the panel's actions are gathered.
    if (!$("bananas-panel").querySelector(".banana-slab")) for (const sign of BL.bananaPanel.build($("bananas-panel"), { ids: true }).querySelectorAll("[data-sign]")) letterSign(sign);
    // So too the title, Sorted by and list of Contributing Oogas (roster-panel.js), once a page.
    if (!$("roster-panel").querySelector("[data-roster]")) for (const sign of BL.rosterPanel.build($("roster-panel"), { ids: true }).querySelectorAll("[data-sign]:not([aria-label])")) letterSign(sign);
    const el = {
      rosterPanel: $("roster-panel"),
      donationMessageLabel: $("donation-message-label"),
      bananaPanel: $("bananas-panel"),
      subtitle: $("subtitle"),
      topbar: document.querySelector(".topbar"), brand: document.querySelector(".brand"), stage: $("stage"),
      clock: $("world-clock"), block: $("world-block"),
      equipment: $("equipment-hud"), equipmentRow: document.querySelector(".weapon-equipment-row"), attack: $("attack-hud"),
      micNote: $("mic-note"),
      actions: [...document.querySelectorAll("[data-action]")],
      board: $("board-modal"), boardTitle: $("board-title"), boardScreen: $("board-screen"), boardCaption: $("board-caption"), boardNote: $("board-note"),
      boardDots: $("board-dots"), boardPrev: $("board-prev"), boardNext: $("board-next"), boardHelp: $("board-help"),
      boardHead: $("board-head"), boardPause: $("board-pause"), boardResize: $("board-resize"),
      act: $("act"),
      mode: $("mode-hud"),
      modeDestination: $("destination-hud"),
      modeDestinationLabel: $("destination-hud-label"),
      modeFree: $("freeroam-icon"),
      modeFace: $("mode-face-icon"),
      modeHealth: $("mode-health"),
      modeHealthFill: $("mode-health-fill"),
      modeDestinationName: $("detached-destination-name"),
      primary: $("primary-hud"),
      primaryIcon: $("primary-icon"),
      gorillaSmash: $("gorilla-smash-hud"),
      gorillaStrength: $("gorilla-strength"),
      gorillaStrengthFill: $("gorilla-strength-fill"),
      weapon: $("weapon-hud"),
      weaponToggle: $("weapon-hud"),
      weaponReadout: $("weapon-readout"),
      weaponLabel: $("weapon-ammo-label"),
      weaponAmmo: $("weapon-ammo-count"),
      weaponCompact: $("weapon-ammo-compact"),
      weaponMagazine: $("weapon-magazine"),
      weaponBananas: [...$("weapon-magazine").querySelectorAll(".weapon-banana")],
      magazine: $("magazine-hud"),
      magazineIcon: $("magazine-hud").querySelector(".magazine-icon"),
      magazineFront: $("magazine-front"),
      magazineAmmo: $("magazine-ammo"),
      magazineBananas: [...$("magazine-front").querySelectorAll(".magazine-banana")],
      magazineLowAmmo: $("magazine-ammo-low"),
      magazineRearBananas: [...$("magazine-back").querySelectorAll(".magazine-banana")],
      jetpack: $("jetpack-hud"),
      jetpackCompactFuel: $("jetpack-fuel-compact"),
      jetpackCompactFill: $("jetpack-fuel-compact-fill"),
      messageStack: $("message-stack"),
      tooltip: $("tooltip"),
      tooltipText: $("tooltip-text"),
      tooltipHealth: $("tooltip-health"),
      tooltipHealthFill: $("tooltip-health-fill"),
      hint: $("hint"),
      sheet: $("sheet"),
      presets: [...document.querySelectorAll("[data-preset]")],
      recipe: $("recipe"),
      recipeText: $("recipe-text")
    };
    const favicon = new Image();
    favicon.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = favicon.width;
      canvas.height = favicon.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(favicon, 0, 0);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < image.data.length; i += 4) {
        const brightness = Math.max(image.data[i], image.data[i + 1], image.data[i + 2]);
        const alpha = Math.max(0, Math.min(1, (brightness - 24) / 56));
        image.data[i + 3] = Math.round(alpha * 255);
        if (alpha > 0 && alpha < 1) for (let color = 0; color < 3; color++) image.data[i + color] = Math.min(255, image.data[i + color] / alpha);
      }
      ctx.putImageData(image, 0, 0);
      el.modeFree.src = canvas.toDataURL("image/png");
    };
    favicon.src = document.querySelector('link[rel="icon"][sizes="64x64"]').href;
    const sheet = BL.sheet.create({ signal });
    sheet.setPlaying(document.body.classList.contains("arcade-game"));
    el.primary.hidden = true;
    el.gorillaSmash.hidden = true;
    el.mode.hidden = true;
    el.mode.dataset.health = String(healthEnabled);
    el.modeHealth.hidden = true;
    el.weapon.hidden = true;
    el.magazine.hidden = true;
    el.jetpack.hidden = true;
    const listeners = [];
    const on = (target, type, fn, opts) => {
      target.addEventListener(type, fn, typeof opts === "boolean" ? { capture: opts, signal } : { ...opts, signal });
      listeners.push(() => target.removeEventListener(type, fn, opts));
    };
    // Fit each environment's controls between the title and clock when their actual visible widths allow it.
    // Observers only schedule a pass after layout or equipment changes; ammo and animation never poll it.
    const bannerScene = document.body.dataset.activeScene;
    {
      const presets = el.topbar.querySelector(`.presets[data-scene="${bannerScene}"]`);
      let bannerFrame = 0;
      const bannerStyle = (node, property, value) => {
        if (node.style.getPropertyValue(property) !== value) node.style.setProperty(property, value);
      };
      // A box measured in the stage's own layout, which the banner's controls are placed in: a cabinet zoom's scale and
      // offset on the stage (Cloud Hopper's ride up out of the glass) never reach them, and nothing measures again once
      // the zoom lets go, since a transform resizes nothing the observers watch.
      const stage = { left: 0, top: 0, k: 1 };
      const inStage = (node) => {
        const r = node.getBoundingClientRect();
        return { left: (r.left - stage.left) / stage.k, right: (r.right - stage.left) / stage.k,
          top: (r.top - stage.top) / stage.k, bottom: (r.bottom - stage.top) / stage.k, width: r.width / stage.k };
      };
      // The new layout (game-menu.js): the rail at the top right, and at the top left the equipment row (beside the rail
      // when it fits, else under it) with the place's own strip after it or under it; the messages stand under them all.
      const fitNext = () => {
        const box = el.stage.getBoundingClientRect();
        stage.left = box.left; stage.top = box.top; stage.k = el.stage.offsetWidth ? box.width / el.stage.offsetWidth : 1;
        // The edges keep the same gap as the rail does (style.css `--ui-gap`).
        // On a wider screen the equipment stands as tall as the rail's buttons; a phone's, a little shorter, as it was.
        const railNode = $("rail"), phone = window.innerWidth <= 720;
        let rail = inStage(railNode), count = 0, buttonHeight = 0;
        for (const button of el.equipmentRow.children) if (!button.hidden && getComputedStyle(button).display !== "none") { count++; buttonHeight = Math.max(buttonHeight, button.offsetHeight); }
        const scale = phone || !buttonHeight ? 0.8 : Math.min(0.9, (rail.bottom - rail.top) / buttonHeight);
        // The rail's buttons stand as far apart as the equipment's do on screen (their gap at the row's scale), measured
        // again after, so everything placed from the rail's edge sees it.
        bannerStyle(railNode, "--rail-gap", `${(parseFloat(getComputedStyle(el.equipmentRow).columnGap) || 8) * scale}px`);
        rail = inStage(railNode);
        const gutter = parseFloat(getComputedStyle(document.body).getPropertyValue("--ui-gap")) || 6;
        const banner = phone ? "compact" : "full";
        if (el.equipment.dataset.banner !== banner) el.equipment.dataset.banner = banner;
        bannerStyle(el.equipment, "--hub-equipment-scale", String(scale));
        // As many of the equipment's buttons as fit left of the rail stand on its row, and the rest wrap onto rows under
        // them, as far apart down as across (style.css: `--hub-equipment-wrap` is that room in the row's own pixels).
        bannerStyle(el.equipmentRow, "--hub-equipment-wrap", `${Math.max(0, (rail.left - gutter * 2) / scale)}px`);
        // `free`: where the rail's row is free from, left of the rail (the mic note stands there where it fits, `placeMic`);
        // `last…`: the last row of buttons, where the place's own strip goes on where it fits.
        let rowTop = rail.top, rowBottom = rail.bottom, rowRight = gutter, free = gutter, rows = 0;
        let lastTop = rail.top, lastBottom = rail.bottom, lastRight = gutter;
        if (count) {
          const top = (rail.top + rail.bottom - buttonHeight * scale) / 2;
          bannerStyle(el.equipment, "--hub-equipment-top", `${top}px`);
          bannerStyle(el.equipment, "--hub-equipment-left", `${gutter}px`);
          rowTop = Math.min(rowTop, top);
          for (const button of el.equipmentRow.children) {
            if (button.hidden || getComputedStyle(button).display === "none") continue;
            const at = inStage(button);
            if (!rows || at.top > lastBottom - 1) { rows++; lastTop = at.top; lastBottom = at.bottom; lastRight = gutter; }
            lastBottom = Math.max(lastBottom, at.bottom); lastRight = Math.max(lastRight, Math.ceil(at.right));
            if (rows === 1) free = lastRight;
            rowRight = Math.max(rowRight, lastRight); rowBottom = Math.max(rowBottom, at.bottom);
          }
        }
        let controlsBottom = rowBottom, controlsRight = rowRight;
        if (presets && !presets.hidden && getComputedStyle(presets).display !== "none" && presets.offsetHeight) {
          // After the equipment's last row where it fits there (left of the rail on the rail's row), else on a row of its
          // own under them.
          const onRail = rows <= 1, left = lastRight + (count ? 12 : 0);
          const beside = left + presets.offsetWidth <= (onRail ? rail.left : el.stage.offsetWidth) - gutter;
          const top = !beside ? rowBottom + 8 : onRail ? (rail.top + rail.bottom - presets.offsetHeight) / 2 : (lastTop + lastBottom - presets.offsetHeight) / 2;
          const from = beside ? left : gutter;
          bannerStyle(presets, "--banner-presets-top", `${top}px`);
          bannerStyle(presets, "--banner-presets-left", `${from}px`);
          bannerStyle(presets, "--banner-presets-width", `${Math.max(0, (beside && onRail ? rail.left : window.innerWidth) - from - gutter)}px`);
          controlsBottom = Math.max(controlsBottom, top + presets.offsetHeight);
          controlsRight = Math.max(controlsRight, Math.ceil(from + presets.offsetWidth));
          if (beside && onRail) free = Math.ceil(from + presets.offsetWidth);
        }
        const bottom = `${controlsBottom + 8}px`;
        bannerStyle(el.messageStack, "--hub-equipment-bottom", bottom);
        bannerStyle(el.micNote, "--hub-equipment-bottom", bottom);
        bannerStyle(document.body, "--banner-controls-bottom", bottom);
        micRow = { left: free, right: rail.left, top: rail.top, bottom: rail.bottom, below: controlsBottom + 8, width: el.stage.offsetWidth };
        placeMic();
        // The rail's corner, from its left edge to the screen's right, which a screen over the banner leaves it (the
        // Ember Den's table view, poker-panel.css).
        bannerStyle(document.body, "--rail-room", `${Math.ceil(el.stage.offsetWidth - rail.left)}px`);
        // As high as a panel may reach: as far under the buttons as the highest of them stands under the screen's top
        // (under the rail alone, as far as the rail stands).
        const foot = Math.round(controlsBottom + rowTop);
        bannerStyle(document.body, "--banner-foot", `${foot}px`);
        sheet.setBanner(foot, Math.round(rail.bottom + rail.top), controlsRight);
      };
      const fitBanner = () => {
        bannerFrame = 0;
        if (document.body.dataset.activeScene !== bannerScene) return;
        if (document.body.dataset.ui === "next") { fitNext(); return; }
        // The Sign in button's and the bell's room, set before the clock is measured: the clock stands clear of them. The
        // bell stands left of the Sign in button where that shows (`--hub-banner-bell-slot`, the buttons right of it).
        const accountWidth = accountTop().offsetWidth, bellWidth = bellTop().offsetWidth;
        bannerStyle(el.topbar, "--hub-banner-account", `${(accountWidth ? accountWidth + 8 : 0) + (bellWidth ? bellWidth + 8 : 0)}px`);
        bannerStyle(el.topbar, "--hub-banner-bell-slot", accountWidth ? "3" : "2");
        const box = el.stage.getBoundingClientRect();
        stage.left = box.left; stage.top = box.top; stage.k = el.stage.offsetWidth ? box.width / el.stage.offsetWidth : 1;
        const brand = inStage(el.brand), clock = inStage(el.clock), block = inStage(el.block);
        const topbar = getComputedStyle(el.topbar), row = getComputedStyle(el.equipmentRow);
        const fontSize = parseFloat(getComputedStyle(el.clock).fontSize) || 22;
        const scale = Math.max(0.7, Math.min(0.85, 0.7 + (fontSize - 13) / 60));
        const leftEdge = brand.right + 12, measured = Math.min(clock.left, block.width ? block.left : clock.left) - 12 - leftEdge;
        // The clock stands left of the two buttons and the Sign in button, so it moves with their width. Work out the room
        // there would be beside the small buttons and beside the wide ones, so the choice never depends on the last one.
        const topEdge = Math.min(brand.top, clock.top, block.top), bottomEdge = Math.max(brand.bottom, clock.bottom, block.bottom);
        const narrowSide = Math.round(Math.max(28, Math.min(36, bottomEdge - topEdge))), wideSide = Math.round(78 * scale);
        const shownWidth = parseFloat(topbar.getPropertyValue("--hub-banner-button-w")) || parseFloat(topbar.getPropertyValue("--hub-banner-button")) || 36;
        const buttons = 2 + (accountWidth ? 1 : 0) + (bellWidth ? 1 : 0);
        const narrowRoom = measured + buttons * (shownWidth - narrowSide), wideRoom = measured + buttons * (shownWidth - wideSide);
        let presetWidth = 0, presetCount = 0;
        if (presets && !presets.hidden && getComputedStyle(presets).display !== "none") {
          for (const button of presets.children) {
            if (button.hidden || getComputedStyle(button).display === "none") continue;
            presetWidth += button.offsetWidth; presetCount++;
          }
          presetWidth += Math.max(0, presetCount - 1) * (parseFloat(getComputedStyle(presets).columnGap) || 0);
        }
        let compactWidth = 0, count = 0, expanded = false;
        for (const button of el.equipmentRow.children) {
          if (button.hidden || getComputedStyle(button).display === "none") continue;
          compactWidth += button === el.weapon ? 78 : button.offsetWidth;
          if (button === el.weapon) expanded = button.dataset.equipped === "true" && button.dataset.skin !== "ghost";
          count++;
        }
        compactWidth += Math.max(0, count - 1) * (parseFloat(row.columnGap) || 0);
        const presetSpace = presetWidth + (presetCount && count ? 12 : 0);
        // On a wide screen with the row in the banner the top buttons stand as large as the row's, each named inside it.
        const fullWidth = (compactWidth + (expanded ? 140 : 0)) * scale + presetSpace;
        const wide = window.innerWidth >= WIDE_BANNER && fullWidth <= wideRoom;
        const banner = wide || fullWidth <= narrowRoom ? "full" : compactWidth * scale + presetSpace <= narrowRoom ? "compact" : "below";
        const paddingLeft = parseFloat(topbar.paddingLeft) || 0, paddingRight = parseFloat(topbar.paddingRight) || 0;
        // Below the title (a phone), the row sits close under the banner's text and near the screen's left edge, still
        // inside a notch's safe area.
        const belowLeft = Math.max(4, paddingLeft - 4);
        const top = banner === "below" ? bottomEdge + 4 : (topEdge + bottomEdge - 52 * scale) / 2;
        // The controls and sound buttons at the top right. With the row below the title (a phone) they take its buttons'
        // size and margins: as tall as they are, 4px from the top and right edges and from each other, inside any safe
        // area. Otherwise they stand in line with the row: as tall as the banner's text (28 to 36px), their tops level with
        // the row's buttons' tops, 8px from the right edge (past any safe area) and from each other.
        const below = banner === "below", paddingTop = parseFloat(topbar.paddingTop) || 0;
        const side = below || wide ? Math.round(52 * scale) : narrowSide;
        bannerStyle(el.topbar, "--hub-banner-button", `${side}px`);
        bannerStyle(el.topbar, "--hub-banner-button-w", `${wide ? wideSide : side}px`);
        if (el.topbar.dataset.bannerLabels !== String(wide)) el.topbar.dataset.bannerLabels = String(wide);
        bannerStyle(el.topbar, "--hub-banner-button-top", `${below ? Math.max(4, paddingTop - 6) : Math.round(top * 10) / 10}px`);
        bannerStyle(el.topbar, "--hub-banner-button-right", below ? `${Math.max(4, paddingRight - 4)}px` : "calc(var(--safe-right) + 8px)");
        bannerStyle(el.topbar, "--hub-banner-button-gap", `${below ? 4 : 8}px`);
        if (el.equipment.dataset.banner !== banner) el.equipment.dataset.banner = banner;
        bannerStyle(el.equipment, "--hub-equipment-scale", String(scale));
        bannerStyle(el.equipment, "--hub-equipment-left", `${banner === "below" ? belowLeft : leftEdge}px`);
        bannerStyle(el.equipment, "--hub-equipment-top", `${top}px`);
        bannerStyle(el.equipment, "--hub-equipment-width", `${Math.max(0, window.innerWidth - paddingLeft - paddingRight) / scale}px`);
        const equipmentHeight = count ? el.equipmentRow.offsetHeight * scale : 0;
        let controlsBottom = top + equipmentHeight, controlsRight = Math.ceil(leftEdge + (compactWidth + (expanded ? 140 : 0)) * scale);
        if (presets && presetCount) {
          const presetTop = banner === "below" ? top + equipmentHeight + (count ? 8 : 0) : (topEdge + bottomEdge - 28) / 2;
          const equipmentWidth = (compactWidth + (banner === "full" && expanded ? 140 : 0)) * scale;
          const presetLeft = banner === "below" ? belowLeft : leftEdge + equipmentWidth + (count ? 12 : 0);
          bannerStyle(presets, "--banner-equipment-right", `${inStage(el.equipmentRow).left + equipmentWidth + 8}px`);
          bannerStyle(presets, "--banner-presets-top", `${presetTop}px`);
          bannerStyle(presets, "--banner-presets-left", `${presetLeft}px`);
          bannerStyle(presets, "--banner-presets-width", `${Math.max(0, window.innerWidth - presetLeft - paddingRight)}px`);
          controlsBottom = Math.max(controlsBottom, presetTop + presets.offsetHeight);
          controlsRight = Math.ceil(presetLeft + presetWidth);
        }
        const bottom = `${Math.max(bottomEdge, controlsBottom) + 8}px`;
        bannerStyle(el.messageStack, "--hub-equipment-bottom", bottom);
        bannerStyle(el.micNote, "--hub-equipment-bottom", bottom);
        // Where the banner's controls end, for a scene's own strip under them (Ooga Mine's).
        bannerStyle(document.body, "--banner-controls-bottom", bottom);
        // As high as a panel may reach: as far under the banner's buttons as they stand under the screen's top.
        const foot = Math.round(Math.max(bottomEdge, controlsBottom) + (below ? 4 : top));
        bannerStyle(document.body, "--banner-foot", `${foot}px`);
        sheet.setBanner(foot, below ? foot : Math.round(Math.max(clock.bottom, block.bottom, top + side + top)), controlsRight);
      };
      const scheduleBanner = () => {
        if (!bannerFrame) bannerFrame = window.requestAnimationFrame(fitBanner);
      };
      const bannerResize = new ResizeObserver(scheduleBanner), bannerEquipment = new MutationObserver(scheduleBanner);
      // Cabinet zooms resize the stage without changing the viewport or the title's own size.
      for (const node of [el.topbar, el.brand, el.clock, el.block, el.equipmentRow, accountTop(), bellTop(), $("rail")]) bannerResize.observe(node);
      if (presets) {
        bannerResize.observe(presets);
        bannerEquipment.observe(presets, { attributes: true, subtree: true, childList: true, characterData: true, attributeFilter: ["hidden", "disabled"] });
      }
      for (const button of el.equipmentRow.children) bannerEquipment.observe(button, {
        attributes: true, attributeFilter: button === el.weapon ? ["hidden", "data-equipped", "data-skin"] : ["hidden"]
      });
      on(window, "resize", scheduleBanner);
      listeners.push(() => {
        bannerResize.disconnect();
        bannerEquipment.disconnect();
        window.cancelAnimationFrame(bannerFrame);
        if (presets) for (const property of ["--banner-presets-top", "--banner-presets-left", "--banner-presets-width", "--banner-equipment-right"]) presets.style.removeProperty(property);
        delete el.equipment.dataset.banner;
        for (const property of ["--hub-equipment-scale", "--hub-equipment-left", "--hub-equipment-top", "--hub-equipment-width"]) el.equipment.style.removeProperty(property);
        el.messageStack.style.removeProperty("--hub-equipment-bottom");
        el.micNote.style.removeProperty("--hub-equipment-bottom");
        document.body.style.removeProperty("--banner-controls-bottom");
        document.body.style.removeProperty("--banner-foot");
        for (const property of ["--hub-banner-button", "--hub-banner-button-w", "--hub-banner-button-top", "--hub-banner-button-right", "--hub-banner-button-gap", "--hub-banner-account", "--hub-banner-bell-slot"]) el.topbar.style.removeProperty(property);
        delete el.topbar.dataset.bannerLabels;
      });
      scheduleBanner();
    }
    let hintTimer = 0, hintHideTimer = 0, copyTimer = 0;
    // Contributing Oogas (roster-panel.js, shared with the Ooga Chat app), its rows kept for the page life. The island
    // hands it its contributors, their contribution state and age (contributors.js), their faces from this page's own
    // renderer and the presence the scene reports.
    const onCloud = (name) => {
      for (const c of BL.net.state.clouds) if (c.character === name) return true;
      return false;
    };
    // An invited guest's avatar (contributors.js `addInvited`) is no contributor's, so it is left off the list.
    const rosterPanel = BL.rosterPanel.create(el.rosterPanel, {
      roster: roster.filter((contributor) => !contributor.invited), stamp: stampOf, login: (contributor) => loginOf(contributor), joinedAt: (contributor) => joinedAt(contributor, BL.characters.get(contributor.name)),
      stateFor: (contributor) => BL.contributors.contributionStateFor(contributor), ageLabel: (contributor) => BL.contributors.contributionAgeLabel(contributor),
      stats: () => liveStats || BL.jumbotronData, face: faceOf,
      // A scene's local driver needs a signed-in account; remote drivers and the room's signed-in identities remain
      // online independently.
      // An Ooga Chat speaker on a cloud (`net.state.clouds`) wears Ooga Chat's purple dot, as their row in Online Oogas does.
      online: (row) => onCloud(row.contributor.name) ? "cloud" : row.sceneOnline && !!BL.net.state.me || row.remoteOnline || row.netOnline,
      // The visitor's own mark mutes and unmutes their microphone; anyone else's mutes them for this visitor.
      voice: (button) => {
        if (button.dataset.self === "true") BL.voice.toggle();
        else BL.voice.muteLocal(button.dataset.login, button.getAttribute("aria-pressed") !== "true");
      }
    });
    const rosterRows = rosterPanel.rows, setRosterRow = rosterPanel.setRow, showOnline = rosterPanel.showOnline;
    listeners.push(() => rosterPanel.dispose());
    listeners.push(BL.net.subscribeClouds(() => { for (const row of rosterRows.values()) showOnline(row); }));
    // Contribution data and its age stay live even in rooms with only one local Ooga.
    // Preserve the scene's presence flags when refreshing activity across the whole panel.
    const refreshRosterActivity = () => {
      if (document.hidden) return;
      for (const row of rosterRows.values()) setRosterRow(row.contributor.name, null, null, row.sceneOnline, row.remoteOnline);
    };
    listeners.push(BL.contributors.subscribe(refreshRosterActivity));
    const rosterTimer = window.setInterval(refreshRosterActivity, 60000);
    listeners.push(() => window.clearInterval(rosterTimer));
    on(document, "visibilitychange", refreshRosterActivity);
    // The page-level pass updates presence without changing contribution order.
    liveRows = rosterRows;
    // A fresh oogatron reading refills every open stats strip.
    listeners.push(BL.oogatronLive.subscribe((event) => {
      if (event.type !== "stats") return;
      liveStats = BL.activityRepos.normalizeStats(event.stats);
      rosterPanel.statsChanged();
    }));
    liveOnline = showOnline;
    showVoices();
    // The Bananas panel (banana-panel.js, shared with the Ooga Chat app) fills from donations.js; here its price is the
    // 2140data socket's while it or the pile's value shows, and the demo's tally stands in while donations are simulated.
    const bananas = BL.bananaPanel.create(el.bananaPanel, { demo: () => donationStats, rate: currentDonationRate,
      visible: () => BL.sheet.visible(el.bananaPanel) });
    let stopBananaRate = null, pileValueVisible = false;
    const watchBananaRate = () => {
      const visible = !document.hidden && (pileValueVisible || BL.sheet.visible(el.bananaPanel));
      if (visible && !stopBananaRate) stopBananaRate = BL.donationRate.watch(bananas.showRate);
      else if (!visible && stopBananaRate) { stopBananaRate(); stopBananaRate = null; }
      if (visible) bananas.showRate();
    };
    const setPileValueVisible = (visible) => {
      if (pileValueVisible === visible) return;
      pileValueVisible = visible;
      watchBananaRate();
    };
    const bananaRateObserver = new MutationObserver(watchBananaRate);
    bananaRateObserver.observe(el.bananaPanel, { attributes: true, attributeFilter: ["hidden"] });
    bananaRateObserver.observe(el.sheet, { attributes: true, attributeFilter: ["data-open", "hidden"] });
    on(document, "visibilitychange", watchBananaRate);
    on(document, "sheetchange", watchBananaRate);
    listeners.push(() => {
      bananaRateObserver.disconnect();
      if (stopBananaRate) stopBananaRate();
      bananas.dispose();
    });
    watchBananaRate();
    // The donation popup's message field names the API's bar.
    const showMessageBar = () => {
      el.donationMessageLabel.textContent = `Banana message (up to 280 characters, with a tip of ${BL.bananaPanel.BANANA_COUNT.format(BL.donations.messageMinSats)} sats or more)`;
    };
    listeners.push(BL.donations.subscribeState(showMessageBar));
    showMessageBar();
    liveDonors = bananas.refresh;
    const setStats = (stats) => {
      setDonationStats(stats);
    };
    let actLabel = el.act.textContent;
    const setAct = (label) => {
      if (label === actLabel) return;
      actLabel = label;
      el.act.textContent = label;
    };
    let actionHandler = null;
    const DETACHED_NAMES = { pile: "Pile", lab: "Lab", mirror: "Mirror", underground: "HQ", basement: "Basement", mempool: "Mempool", factory: "LN Factory", arcade: "Ooga Arcade", bca: "B.C.A.", gate: "North gate", bifrost: "₿IFRÖST", timechain: "TC Sphere", repos: "Merge Rock" };
    let destinationLabels = DETACHED_NAMES;
    let destinationNames = [];
    let detachedPreset = "pile", detachedNameShown = false, detachedSelectionShown = false, areaLabel = "";
    el.modeDestination.disabled = false;
    el.modeDestination.title = "Map · choose a destination";
    el.modeDestinationLabel.textContent = "Map. Choose a destination";
    const setDestinations = (names, labels = DETACHED_NAMES) => {
      destinationLabels = labels;
      destinationNames = names.filter(name => destinationLabels[name]);
      if (!destinationLabels[detachedPreset] && destinationNames.length) detachedPreset = destinationNames[0];
      el.modeDestination.hidden = !modeVisible || !destinationNames.length;
    };
    const mapProvider = {
      names: () => destinationNames, label: name => destinationLabels[name], selected: () => detachedPreset,
      controlled: () => document.body.dataset.activeScene === "hub" && !!(modeActor || gorillaEntry),
      travels: () => document.body.dataset.activeScene === "hub" && !!gorillaEntry,
      available: () => modeVisible && destinationNames.length > 0 && !el.modeDestination.hidden,
      position: () => (gorillaEntry || modeActor)?.root.position || null,
      travel: name => actionHandler ? actionHandler("mode-preset", name) : false
    };
    BL.destinationMap.connect(mapProvider);
    let destinationAnchored = false, destinationX = 0, destinationY = 0, destinationZ = 0;
    let destinationLabelTimer = 0;
    const showDestinationLabel = text => {
      if (el.modeDestinationName.textContent !== text) el.modeDestinationName.textContent = text;
      window.clearTimeout(destinationLabelTimer);
      el.modeDestinationName.classList.toggle("show", !!text);
      destinationLabelTimer = text ? window.setTimeout(() => {
        destinationLabelTimer = 0;
        el.modeDestinationName.classList.remove("show");
      }, 3000) : 0;
    };
    const showAreaLabel = () => showDestinationLabel(areaLabel);
    const fadeDetachedName = (force = false) => {
      // Looking or zooming at an arrival does not leave that place.
      // Scenes with an anchor expire it from actual travel instead.
      if (destinationAnchored && !force) return;
      if (!detachedNameShown && !detachedSelectionShown) return;
      destinationAnchored = false;
      detachedNameShown = false;
      detachedSelectionShown = false;
      showAreaLabel();
    };
    const setAreaLabel = (name, position = null) => {
      const changed = areaLabel !== name;
      areaLabel = name;
      if (destinationAnchored && position
        && (position.x - destinationX) ** 2 + (position.y - destinationY) ** 2 + (position.z - destinationZ) ** 2 > 2.25) fadeDetachedName(true);
      if (!detachedNameShown && changed) showAreaLabel();
    };
    const setDetachedView = (name, announce = false, position = null) => {
      if (!destinationLabels[name]) return;
      detachedPreset = name;
      destinationAnchored = !!position;
      if (position) { destinationX = position.x; destinationY = position.y; destinationZ = position.z; }
      detachedSelectionShown = true;
      if (!announce) return;
      detachedNameShown = true;
      showDestinationLabel(destinationLabels[name]);
    };
    let gorillaEntry = null, gorillaView = "orbit", gorillaCombat = false, gorillaCombatEnabled = true;
    let modeName = "", modeGeometry = null, modeSelected = false, modeCombat = false, modeView = "", modeHealth = -1, modeHealthMax = 0, modeGorilla = false;
    let modeActor = null, modeCombatEnabled = true, modeVisible = true;
    const setMode = (cave, combat = false, view = cave ? "orbit" : "detached", visible = true, combatEnabled = true) => {
      const gorilla = gorillaEntry ? gorillaEntry.gorilla : null;
      modeActor = gorilla ? null : cave;
      modeVisible = visible;
      if (gorilla) { cave = gorillaEntry.owner; combat = gorillaCombat; view = gorillaView; visible = true; combatEnabled = gorillaCombatEnabled; }
      const selected = !!cave, name = selected ? cave.traits.name : "", shown = selected ? cave.traits.display : "";
      if (!visible) fadeDetachedName(true);
      const identityChanged = selected !== modeSelected || selected && name !== modeName || !!gorilla !== modeGorilla;
      const stateChanged = combat !== modeCombat || view !== modeView || combatEnabled !== modeCombatEnabled;
      const showMode = visible;
      if (el.mode.hidden === showMode) el.mode.hidden = !showMode;
      const showDestinations = visible && destinationNames.length > 0;
      if (el.modeDestination.hidden === showDestinations) el.modeDestination.hidden = !showDestinations;
      const geometry = selected ? (gorilla ? (gorilla.visualHead || gorilla.parts.head).geometry : cave.parts.head.geometry) : null;
      if (selected && (identityChanged || geometry !== modeGeometry)) {
        renderFaceIcon(el.modeFace, cave, gorilla);
        el.mode.dataset.portrait = "face-crop";
        modeName = name;
        modeGeometry = geometry;
      }
      if (!!gorilla !== modeGorilla) { modeGorilla = !!gorilla; el.mode.dataset.gorilla = String(modeGorilla); }
      if (selected !== modeSelected) {
        modeSelected = selected;
        el.mode.dataset.selected = String(selected);
      }
      if (el.modeFace.hidden === selected) el.modeFace.hidden = !selected;
      const showHealth = healthEnabled && selected;
      if (el.modeHealth.hidden === showHealth) el.modeHealth.hidden = !showHealth;
      if (showHealth) {
        const sourceHealth = gorilla ? gorillaEntry.health : cave && cave.health;
        const healthMax = sourceHealth ? sourceHealth.max : BL.crew.HEALTH_MAX;
        const health = sourceHealth ? Math.max(0, Math.min(healthMax, sourceHealth.value)) : healthMax;
        if (health !== modeHealth || healthMax !== modeHealthMax) {
          modeHealth = health;
          modeHealthMax = healthMax;
          el.modeHealthFill.style.transform = `scaleY(${health / healthMax})`;
          el.modeHealth.setAttribute("aria-valuemax", String(healthMax));
          el.modeHealth.setAttribute("aria-valuenow", String(Math.ceil(health)));
        }
      }
      if (stateChanged) { modeCombat = combat; modeView = view; modeCombatEnabled = combatEnabled; }
      if (identityChanged || stateChanged) {
        el.mode.dataset.shooter = String(selected && combat && combatEnabled);
        el.mode.dataset.combat = String(selected && combat);
        el.mode.dataset.view = selected ? view : "detached";
        el.mode.setAttribute("aria-pressed", String(selected && combat));
        const look = combatEnabled || gorilla ? combat ? "combat" : "carry" : combat ? "cursor look" : "drag to look";
        const change = combatEnabled || gorilla ? "combat or carry mode" : "cursor look or click-and-drag look";
        el.mode.setAttribute("aria-label", gorilla
          ? `${shown}'s gorilla; ${view} view; ${look}. Press to switch ${change}`
          : selected
          ? `${shown}; ${view} view; ${look}. Press to switch ${change}`
          : "Choose an Ooga. Open the Oogas panel");
        el.mode.title = gorilla ? `${shown}'s gorilla · ${view} · ${look}` : selected ? `${shown} · ${view} · ${look}` : "Choose an Ooga";
      }
    };
    setDetachedView(detachedPreset);
    let primaryShown = false, primarySelected = false, primaryAiming = false, primaryHeld = false;
    let primaryGeometry = null, primaryPointer = -1, primaryKey = "";
    const finishPrimary = (cancel) => {
      if (primaryPointer < 0 && !primaryKey) return;
      const pointer = primaryPointer;
      primaryPointer = -1; primaryKey = "";
      if (pointer >= 0 && el.primary.hasPointerCapture(pointer)) el.primary.releasePointerCapture(pointer);
      if (actionHandler) actionHandler(cancel ? "weapon-primary-cancel" : "weapon-primary-up");
    };
    // The AK button's press, held from its pointer's down to its up (its handlers are with the primary's).
    let weaponPointer = -1;
    const finishWeapon = (cancel) => {
      if (weaponPointer < 0) return;
      const pointer = weaponPointer;
      weaponPointer = -1;
      if (el.weapon.hasPointerCapture(pointer)) el.weapon.releasePointerCapture(pointer);
      if (actionHandler) actionHandler(cancel ? "weapon-secondary-cancel" : "weapon-secondary-up");
    };
    // The attack button's press (`#attack-hud`, under the right stick on a phone on its side), held as the weapon
    // button it stands for is: the AK in hand fires while it is held, the club charges its swing (pilot.js
    // `weapon-attack-down`). Shown while either weapon button is, and named for what it does.
    let attackPointer = -1, attackLabel = "";
    const finishAttack = (cancel) => {
      if (attackPointer < 0) return;
      const pointer = attackPointer;
      attackPointer = -1;
      if (el.attack.hasPointerCapture(pointer)) el.attack.releasePointerCapture(pointer);
      if (actionHandler) actionHandler(cancel ? "weapon-attack-cancel" : "weapon-attack-up");
    };
    const syncAttack = () => {
      const shown = !el.primary.hidden || !el.weapon.hidden;
      if (el.attack.hidden === shown) el.attack.hidden = !shown;
      if (!shown) finishAttack(true);
      const label = weaponEquipped || el.primary.hidden ? "Shoot!" : "Hit!";
      if (label !== attackLabel) { attackLabel = label; el.attack.textContent = label; el.attack.setAttribute("aria-label", label === "Shoot!" ? "Shoot" : "Hit"); }
    };
    // (`power`, a swing's strength, is no longer shown: the club's button is the club alone)
    const setPrimary = (available, selected, geometry, charge = 0, held = false, power = 1, aiming = false, ownerName = "") => {
      if (!available || !selected && primarySelected || geometry !== primaryGeometry) finishPrimary(true);
      if (available !== primaryShown) {
        primaryShown = available;
      }
      if (el.primary.hidden !== (!available || !!gorillaEntry)) el.primary.hidden = !available || !!gorillaEntry;
      if (available && geometry !== primaryGeometry) {
        renderPrimaryIcon(el.primaryIcon, geometry, ownerName === "timechainb");
        primaryGeometry = geometry;
      }
      if (selected !== primarySelected || aiming !== primaryAiming) {
        primarySelected = selected; primaryAiming = aiming;
        el.primary.dataset.equipped = String(selected);
        el.primary.setAttribute("aria-pressed", String(selected));
        el.primary.title = !selected ? "Equip primary melee weapon (1)" : "Melee weapon · 0.2s between swings for full power · hold for double damage (1)";
        el.primary.setAttribute("aria-label", !selected ? "Equip primary melee weapon" : "Melee weapon · allow 0.2 seconds between swings for full power, then hold for double damage");
      }
      if (held !== primaryHeld) {
        primaryHeld = held;
        el.primary.dataset.charging = String(held);
      }
      syncAttack();
    };
    let weaponShown = false, weaponEquipped = false, weaponAmmo = -1, weaponDisplayAmmo = -1, weaponReloading = false, weaponCanReload = false, weaponUnlimited = false;
    let magazineCount = 0, magazineHigh = -1, magazineLow = -1, magazineCanSwap = false;
    let magazineHighReloading = false, magazineLowReloading = false;
    let weaponTotal = -1, weaponLabelAmmo = -1, weaponLabelEquipped = false, weaponName = "AK-47";
    const refreshWeaponSummary = () => {
      const total = weaponUnlimited ? Infinity : Math.max(0, weaponAmmo) + (magazineCount ? Math.max(0, magazineHigh) : 0) + (magazineCount > 1 ? Math.max(0, magazineLow) : 0);
      const shown = !gorillaEntry && weaponShown && weaponEquipped && magazineCount > 0;
      if (el.magazine.hidden === shown) el.magazine.hidden = !shown;
      const disabled = !shown || !magazineCanSwap;
      if (el.magazine.disabled !== disabled) el.magazine.disabled = disabled;
      if (total !== weaponTotal) {
        weaponTotal = total;
        el.weaponCompact.firstChild.data = weaponUnlimited ? "∞" : String(total);
        el.weaponCompact.dataset.level = total === 0 ? "empty" : total <= 5 ? "low" : "ok";
      }
      const labelAmmo = weaponEquipped ? weaponDisplayAmmo : total;
      if (labelAmmo !== weaponLabelAmmo || weaponEquipped !== weaponLabelEquipped) {
        weaponLabelAmmo = labelAmmo; weaponLabelEquipped = weaponEquipped;
        el.weaponToggle.setAttribute("aria-label", weaponUnlimited ? `${weaponEquipped ? "Fire" : "Equip"} ${weaponName}; unlimited ammunition` : weaponEquipped ? `Fire ${weaponName}; ammo ${labelAmmo} of 30 rounds` : `Equip ${weaponName}; ${total} rounds total`);
      }
      syncAttack();
    };
    // HALLOWEEN: the ghost hunt's gun shows its own icon and name on the one weapon button ("" is the AK's).
    const setWeaponSkin = (skin) => {
      const name = skin === "ghost" ? "ghost blaster" : "AK-47";
      if (name === weaponName) return;
      weaponName = name;
      el.weapon.dataset.skin = skin;
      el.weaponToggle.title = weaponEquipped ? `Fire ${name}` : `Equip ${name} (2)`;
      weaponLabelAmmo = -1;
      refreshWeaponSummary();
    };
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const showWeaponAmmo = (ammo) => {
      if (ammo === weaponDisplayAmmo) return;
      weaponDisplayAmmo = ammo;
      el.weaponAmmo.firstChild.data = weaponUnlimited ? "∞" : `${ammo} / 30`;
      el.weaponMagazine.setAttribute("aria-valuenow", String(ammo));
      el.weaponMagazine.setAttribute("aria-valuetext", weaponUnlimited ? "Unlimited ammunition" : `${ammo} of 30 rounds`);
      el.weaponMagazine.dataset.level = weaponUnlimited ? "ok" : ammo === 0 ? "empty" : ammo <= 5 ? "low" : "ok";
      refreshWeaponSummary();
    };
    const clearWeaponLoad = () => {
      for (const banana of el.weaponBananas) {
        banana.classList.remove("weapon-banana--loading");
        banana.style.removeProperty("animation-delay");
      }
    };
    on(el.weaponMagazine, "animationstart", (event) => {
      if (event.animationName !== "weapon-banana-load" || !weaponShown || !weaponEquipped) return;
      const banana = event.target.closest(".weapon-banana");
      if (!banana.classList.contains("weapon-banana--loading") || banana.dataset.filled !== "true") return;
      // A banana credits three rounds at once; the readout follows each
      // already-loaded slot as its staggered fill actually appears.
      showWeaponAmmo(Math.min(weaponAmmo, Math.max(weaponDisplayAmmo, el.weaponBananas.indexOf(banana) + 1)));
    });
    on(el.weaponMagazine, "animationend", (event) => {
      if (event.animationName !== "weapon-banana-load") return;
      const banana = event.target.closest(".weapon-banana");
      banana.classList.remove("weapon-banana--loading");
      banana.style.removeProperty("animation-delay");
    });
    on(reducedMotion, "change", () => {
      if (!reducedMotion.matches) return;
      clearWeaponLoad();
      showWeaponAmmo(weaponAmmo);
    });
    const setWeapon = (available, equipped, ammo, reloading = false, canReload = false, unlimited = false) => {
      const modeChanged = weaponUnlimited !== unlimited;
      if (modeChanged) {
        weaponUnlimited = unlimited;
        weaponDisplayAmmo = weaponTotal = weaponLabelAmmo = -1;
      }
      ammo = Math.max(0, Math.min(30, Math.floor(ammo)));
      const animateReload = !unlimited && available && weaponShown && equipped && weaponEquipped && weaponAmmo >= 0
        && ammo > weaponAmmo && ammo <= weaponAmmo + 3 && (reloading || weaponReloading) && !reducedMotion.matches;
      if (modeChanged || (!available && weaponShown) || (!equipped && weaponEquipped) || ammo !== weaponAmmo && !animateReload) clearWeaponLoad();
      if (available !== weaponShown) {
        weaponShown = available;
      }
      if (el.weapon.hidden !== (!available || !!gorillaEntry)) el.weapon.hidden = !available || !!gorillaEntry;
      if (el.weapon.hidden) finishWeapon(true);
      if (equipped !== weaponEquipped) {
        weaponEquipped = equipped;
        el.weapon.dataset.equipped = String(equipped);
        el.weaponToggle.setAttribute("aria-pressed", String(equipped));
        el.weaponToggle.setAttribute("aria-expanded", String(equipped));
        el.weaponToggle.title = equipped ? `Fire ${weaponName}` : `Equip ${weaponName} (2)`;
        el.weaponReadout.setAttribute("aria-hidden", String(!equipped));
      }
      if (modeChanged || reloading !== weaponReloading || canReload !== weaponCanReload) {
        weaponReloading = reloading;
        weaponCanReload = canReload;
        el.weapon.dataset.reloading = String(reloading);
        el.weapon.dataset.canReload = String(canReload);
        el.weaponLabel.firstChild.data = reloading ? "Reloading" : "Ammo";
        el.weaponMagazine.title = unlimited ? "Unlimited ammunition; firing does not consume rounds" : reloading ? "Stay near the pile to keep reloading; leave its range to stop" : canReload ? "Press Space to reload beside the pile; its level stays the same" : "Each slot is 1 round. Press Space beside the pile to reload.";
      }
      if (ammo === weaponAmmo) {
        if (modeChanged || !available || !equipped || reducedMotion.matches) showWeaponAmmo(ammo);
        refreshWeaponSummary(); return;
      }
      const from = Math.max(0, Math.min(ammo, weaponAmmo)), to = weaponAmmo < 0 ? 30 : Math.max(ammo, weaponAmmo);
      weaponAmmo = ammo;
      if (!animateReload) showWeaponAmmo(ammo);
      for (let i = from; i < to; i++) {
        const banana = el.weaponBananas[i];
        banana.dataset.filled = String(i < ammo);
        banana.classList.toggle("weapon-banana--loading", animateReload);
        if (animateReload) banana.style.animationDelay = `${(i - from) * 70}ms`;
        else banana.style.removeProperty("animation-delay");
      }
      refreshWeaponSummary();
    };
    const setMagazine = (count, firstAmmo, secondAmmo, canSwap, reloadingIndex = -1) => {
      const button = el.magazine;
      firstAmmo = Math.max(0, Math.min(30, Math.floor(firstAmmo)));
      secondAmmo = Math.max(0, Math.min(30, Math.floor(secondAmmo)));
      const front = count > 1 && secondAmmo > firstAmmo ? 1 : 0;
      const high = count ? front ? secondAmmo : firstAmmo : 0, low = count > 1 ? front ? firstAmmo : secondAmmo : 0;
      const highReloading = count > 0 && reloadingIndex === front, lowReloading = count > 1 && reloadingIndex === 1 - front;
      canSwap = count > 0 && canSwap && reloadingIndex < 0;
      if (count === magazineCount && high === magazineHigh && low === magazineLow && canSwap === magazineCanSwap
        && highReloading === magazineHighReloading && lowReloading === magazineLowReloading) return;
      if (count !== magazineCount) {
        magazineCount = count;
        button.dataset.count = String(count);
        button.dataset.owned = String(count > 0);
        el.magazineIcon.setAttribute("viewBox", count === 2 ? "0 0 32 32" : "2 0 32 32");
        el.magazineFront.setAttribute("transform", count === 2
          ? "translate(11.15 16) scale(0.86) rotate(20) scale(-1 1) translate(-12 -17)"
          : "translate(16 16) scale(0.94) rotate(20) scale(-1 1) translate(-12 -17)");
      }
      magazineCanSwap = canSwap;
      magazineHighReloading = highReloading; magazineLowReloading = lowReloading;
      button.dataset.reloading = String(highReloading);
      el.magazineLowAmmo.dataset.reloading = String(lowReloading);
      button.title = reloadingIndex >= 0 ? "Loading spare magazines; stay near the banana pile"
        : canSwap ? "Click or press R to use the fullest spare. Each banana is 6 rounds."
        : "Equip the AK-47 to swap magazines";
      button.setAttribute("aria-label", `${count} spare magazine${count === 1 ? "" : "s"}; ${high} of 30 rounds${count > 1 ? ` fullest, ${low} of 30 rounds lowest` : ""}${reloadingIndex >= 0 ? "; reloading" : canSwap ? "; click to use the fullest spare" : ""}`);
      if (high !== magazineHigh) {
        const filled = Math.round(high / 6), previous = Math.round(magazineHigh / 6);
        for (let i = 0; i < el.magazineBananas.length; i++) if (magazineHigh < 0 || (i < filled) !== (i < previous)) el.magazineBananas[i].dataset.filled = String(i < filled);
        magazineHigh = high;
        el.magazineAmmo.firstChild.data = String(high);
        button.dataset.level = high === 0 ? "empty" : high <= 5 ? "low" : "ok";
      }
      if (low !== magazineLow) {
        const filled = Math.round(low / 6), previous = Math.round(magazineLow / 6);
        for (let i = 0; i < el.magazineRearBananas.length; i++) if (magazineLow < 0 || (i < filled) !== (i < previous)) el.magazineRearBananas[i].dataset.filled = String(i < filled);
        magazineLow = low;
        el.magazineLowAmmo.firstChild.data = String(low);
        el.magazineLowAmmo.dataset.level = low === 0 ? "empty" : low <= 5 ? "low" : "ok";
      }
      refreshWeaponSummary();
    };
    let jetpackShown = false, jetpackEquipped = false, jetpackBlocked = false, jetpackPercent = -1, jetpackLevel = "";
    const setJetpack = (owned, equipped, fuel, blocked = false) => {
      if (owned !== jetpackShown) {
        jetpackShown = owned;
      }
      if (el.jetpack.hidden !== (!owned || blocked || !!gorillaEntry)) el.jetpack.hidden = !owned || blocked || !!gorillaEntry;
      if (equipped !== jetpackEquipped || blocked !== jetpackBlocked) {
        jetpackEquipped = equipped;
        jetpackBlocked = blocked;
        el.jetpack.disabled = blocked;
        el.jetpack.dataset.equipped = String(equipped);
        el.jetpack.setAttribute("aria-pressed", String(equipped));
        el.jetpack.setAttribute("aria-label", blocked ? "Jetpack unavailable underground" : equipped ? "Take off jetpack" : "Put on jetpack");
        el.jetpack.title = blocked ? "Jetpack unavailable underground" : "";
      }
      if (!owned) return;
      const percent = Math.ceil(fuel * 100);
      const level = fuel < 0.2 ? "low" : "ok";
      if (level !== jetpackLevel) {
        jetpackLevel = level;
        el.jetpackCompactFuel.dataset.level = level;
      }
      if (percent === jetpackPercent) return;
      jetpackPercent = percent;
      el.jetpackCompactFill.style.transform = `scaleY(${percent / 100})`;
      el.jetpackCompactFuel.setAttribute("aria-valuenow", String(percent));
    };
    const setGorilla = (entry, view = "orbit", combat = false, combatEnabled = true) => {
      if (entry === gorillaEntry && view === gorillaView && combat === gorillaCombat && combatEnabled === gorillaCombatEnabled) return;
      if (entry !== gorillaEntry) { finishPrimary(true); finishWeapon(true); }
      gorillaEntry = entry;
      gorillaView = view;
      gorillaCombat = combat;
      gorillaCombatEnabled = combatEnabled;
      el.gorillaSmash.hidden = !entry || !combatEnabled;
      el.primary.hidden = !primaryShown || !!entry;
      el.weapon.hidden = !weaponShown || !!entry;
      el.jetpack.hidden = !jetpackShown || jetpackBlocked || !!entry;
      refreshWeaponSummary();
      setMode(null);
    };
    const setGorillaSmashPower = (power, returning = false, throwing = false) => {
      const percent = Math.round(Math.max(0, Math.min(throwing ? 1 : 5, power)) * (throwing ? 100 : 40));
      el.gorillaSmash.dataset.returning = String(returning);
      el.gorillaStrengthFill.style.transform = `scaleY(${percent / (throwing ? 100 : 200)})`;
      el.gorillaStrength.setAttribute("aria-label", throwing ? "Ooga throw power" : "Ground smash power");
      el.gorillaStrength.setAttribute("aria-valuemax", throwing ? "100" : "200");
      el.gorillaStrength.setAttribute("aria-valuenow", String(percent));
      el.gorillaStrength.setAttribute("aria-valuetext", throwing ? `${percent}% throw power` : `${percent}% of normal smash damage`);
      el.gorillaSmash.setAttribute("aria-label", throwing ? "Throw Ooga; hold click to charge, release to throw" : "Ground smash; hold for double damage");
      el.gorillaSmash.title = throwing ? "Throw Ooga · hold click to charge, release to throw" : "Ground smash · hold for double damage (1)";
    };
    const setSubtitle = (text) => {
      el.subtitle.textContent = text;
    };
    const onAction = (fn) => {
      actionHandler = fn;
    };
    // The Worker build marks its pages so a failed account lookup cannot turn a real tip into a demo.
    const workerPage = document.documentElement.dataset.workerPage === "1";
    const openFeed = () => {
      if (!BL.donations.real && (workerPage || BL.net.state.backend)) {
        toast("Donations are unavailable right now. Try again shortly.");
        return;
      }
      BL.donationPopup.open(!BL.donations.real);
    };
    const floatingBoards = [];
    let panelsHidden = false;
    const stackBoards = () => {
      for (let i = 0; i < floatingBoards.length; i++) floatingBoards[i].setLayer(20 + i);
    };
    let boardWindowId = 0;
    let lastBoard = null, lastBoardWidth = 550, boardSaveTimer = 0, boardSavingEnabled = false, boardSavingSuspended = false;
    const saveBoardState = () => {
      window.clearTimeout(boardSaveTimer);
      boardSaveTimer = 0;
      if (!boardSavingEnabled || boardSavingSuspended) return;
      if (lastBoard) lastBoardWidth = lastBoard.width;
      try {
        localStorage.setItem(BOARD_STATE_KEY, JSON.stringify({ version: 1, lastWidth: lastBoardWidth,
          lastUsed: floatingBoards.indexOf(lastBoard), windows: floatingBoards.map((popup) => popup.snapshot()) }));
      } catch { /* Storage may be unavailable or full. */ }
    };
    const scheduleBoardSave = () => {
      if (boardSavingEnabled && !boardSavingSuspended && !boardSaveTimer) boardSaveTimer = window.setTimeout(saveBoardState, 100);
    };
    on(window, "pagehide", saveBoardState);
    const createBoardWindow = (node, floatingId = 0, saved = null) => {
      const el = { board: node };
      const ids = {
        boardTitle: "board-title", boardScreen: "board-screen", boardCaption: "board-caption", boardNote: "board-note", boardLinks: "board-links",
        boardDots: "board-dots", boardPrev: "board-prev", boardNext: "board-next", boardHelp: "board-help",
        boardHead: "board-head", boardPause: "board-pause", boardResize: "board-resize",
        boardFilter: "board-filter", boardFilterMenu: "board-filter-menu", boardFilterList: "board-filter-list", boardRollup: "board-rollup",
        boardFilterRepos: "board-filter-repos", boardFilterUsers: "board-filter-users", boardFilterTypes: "board-filter-types"
      };
      for (const key in ids) el[key] = node.querySelector(`[id="${ids[key]}"]`);
      const boardNav = node.querySelector(".board-nav"), boardCenter = node.querySelector(".board-center");
      if (floatingId) {
        node.id += `-${floatingId}`;
        for (const child of node.querySelectorAll("[id]")) child.id += `-${floatingId}`;
        node.setAttribute("aria-labelledby", el.boardTitle.id);
        el.boardScreen.tabIndex = 0;
        el.boardScreen.setAttribute("role", "button");
        el.boardScreen.setAttribute("aria-label", "Toggle Oogatron header and footer");
      }
      el.boardFilter.setAttribute("aria-controls", el.boardFilterMenu.id);
      el.boardFilterRepos.setAttribute("aria-controls", el.boardFilterList.id);
      el.boardFilterUsers.setAttribute("aria-controls", el.boardFilterList.id);
      el.boardFilterTypes.setAttribute("aria-controls", el.boardFilterList.id);
      const boardListeners = [];
      const on = (target, type, fn, options) => {
        target.addEventListener(type, fn, typeof options === "boolean" ? { capture: options, signal } : { ...options, signal });
        boardListeners.push(() => target.removeEventListener(type, fn, options));
      };
      // Each window copies a readable board's canvas and owns its controls.
      // A board is any object with `title`, `help`, `canvas`, `count`, `index`, `caption`, `note`, `version` and
      // `go(index)`, plus optional `wide` and `captionAbove` layouts and a `link` out ({ href, label }, opened in a new tab). The dialog copies the canvas, captions the page, lays one dot per page and pages with the
      // chevrons, the dots and the arrow keys; it never learns what a board shows, so a board can change freely.
      // `updateBoard` repaints whenever the open board's version moves. `expanded` gives a screen more viewport space,
      // and `plain` with it gives a page that says its own note nearly all of it (the note stays for a screen reader).
      // Optional `hover(x,y)`, `dragStart(x,y)`, `dragMove(x,y)`, `dragEnd(cancelled)` and `onClose()` keep interactive
      // canvases in their own pixel coordinates; a captured drag suppresses its following click.
      // A `floating` board also supplies `paused` and `setPaused`, and keeps island input available.
      let board = null, boardShown = -1, boardDots = -1;
      let controlsHidden = saved?.controlsHidden === true;
      let filterTab = "repos", filterShown = -1;
      const filterTabs = [el.boardFilterRepos, el.boardFilterUsers, el.boardFilterTypes];
      const typeLabels = { commit: "Commits", pr: "Pull requests", review: "Reviews", merge: "Merges", issue: "Issues", comment: "Comments" };
      const filterOptions = () => filterTab === "repos" ? board.repos : filterTab === "users" ? board.users : board.types;
      const filterKey = (entry) => filterTab === "repos" ? entry.name : filterTab === "users" ? entry.login : entry;
      const paintFilters = () => {
        filterShown = board.filterVersion;
        const selected = board.filters[filterTab];
        const active = document.activeElement;
        const focusedChoice = el.boardFilterList.contains(active) ? active.dataset.filterChoice : null;
        const focusedValue = focusedChoice ? active.value : null;
        const rows = [];
        const row = (value, text, checked, all = false) => {
          const label = document.createElement("label"), input = document.createElement("input"), caption = document.createElement("span");
          input.type = "checkbox"; input.checked = checked; input.value = value;
          input.dataset.filterChoice = all ? "all" : "one";
          caption.textContent = text;
          label.append(input, caption); rows.push(label);
        };
        row("", filterTab === "repos" ? "All repos" : filterTab === "users" ? "All contributors" : "All types", selected === null, true);
        for (const entry of filterOptions()) {
          const key = filterKey(entry);
          const label = filterTab === "repos" ? key
            : filterTab === "users" ? BL.characters.displayOf(key) : typeLabels[key];
          row(key, label, selected === null || selected.includes(key));
        }
        const scroll = el.boardFilterList.scrollTop;
        el.boardFilterList.replaceChildren(...rows);
        el.boardFilterList.scrollTop = scroll;
        if (focusedChoice) for (const input of el.boardFilterList.querySelectorAll("input")) {
          if (input.dataset.filterChoice === focusedChoice && input.value === focusedValue) { input.focus({ preventScroll: true }); break; }
        }
        el.boardFilterList.setAttribute("aria-labelledby", filterTabs.find((tab) => tab.dataset.filterTab === filterTab).id);
        for (const tab of filterTabs) {
          const active = tab.dataset.filterTab === filterTab;
          tab.setAttribute("aria-selected", String(active)); tab.tabIndex = active ? 0 : -1;
        }
      };
      const positionFilters = () => {
        const screen = el.boardScreen, play = el.boardPause, menu = el.boardFilterMenu;
        // Match the screen's edges and stop at the play button's bottom.
        menu.style.left = `${screen.offsetLeft}px`;
        menu.style.top = `${screen.offsetTop}px`;
        menu.style.width = `${screen.offsetWidth}px`;
        menu.style.height = `${play.offsetTop + play.offsetHeight - screen.offsetTop}px`;
      };
      const showFilters = (open) => {
        el.boardFilterMenu.hidden = !open;
        el.boardFilter.setAttribute("aria-expanded", String(open));
        if (open) { paintFilters(); positionFilters(); }
      };
      // Geometry and pointer state belong to this window for this visit.
      const boardRatio = 550 / 368;
      const width = saved?.width ?? lastBoard?.width ?? lastBoardWidth;
      const boardWindow = { x: saved?.x ?? 0, y: saved?.y ?? 0, width, height: width / boardRatio, placed: !!saved };
      const boardBounds = { left: 0, top: 0, right: 0, bottom: 0 };
      const overlapsBoard = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const readBoardBounds = () => {
        const r = el.boardScreen.getBoundingClientRect();
        boardBounds.left = r.left; boardBounds.top = r.top;
        boardBounds.right = r.right; boardBounds.bottom = r.bottom;
      };
      const interactBoard = () => {
        if (!floatingId) return;
        lastBoard = controller;
        lastBoardWidth = boardWindow.width;
        const index = floatingBoards.indexOf(controller);
        if (index >= 0 && index !== floatingBoards.length - 1) {
          floatingBoards.splice(index, 1);
          floatingBoards.push(controller);
        }
        // Keep pressed controls and pointer capture attached while raising the window.
        stackBoards();
        scheduleBoardSave();
      };
      const paintBoardControls = () => {
        el.board.classList.toggle("board-controls-hidden", controlsHidden);
        el.boardScreen.setAttribute("aria-expanded", String(!controlsHidden));
        el.boardScreen.title = controlsHidden ? "Show header and footer" : "Hide header and footer";
      };
      const toggleBoardControls = () => {
        if (!board?.floating) return;
        interactBoard();
        controlsHidden = !controlsHidden;
        showFilters(false);
        paintBoardControls();
        scheduleBoardSave();
      };
      let screenPointer = -1, suppressScreenPick = false;
      const screenPoint = { x: 0, y: 0 };
      const pointOnBoard = (e) => {
        const r = el.boardScreen.getBoundingClientRect(), src = board.canvas;
        screenPoint.x = (e.clientX - r.left - el.boardScreen.clientLeft) * src.width / el.boardScreen.clientWidth;
        screenPoint.y = (e.clientY - r.top - el.boardScreen.clientTop) * src.height / el.boardScreen.clientHeight;
      };
      const finishScreenPointer = (cancelled) => {
        if (screenPointer < 0) return;
        const id = screenPointer; screenPointer = -1;
        if (el.boardScreen.hasPointerCapture(id)) el.boardScreen.releasePointerCapture(id);
        board?.dragEnd?.(cancelled);
        suppressScreenPick = true;
        updateBoard();
      };
      on(el.boardScreen, "pointerdown", e => {
        if (screenPointer >= 0) { finishScreenPointer(true); e.preventDefault(); return; }
        suppressScreenPick = false;
        if (!board?.dragStart || e.button !== 0 || !e.isPrimary) return;
        pointOnBoard(e);
        if (!board.dragStart(screenPoint.x, screenPoint.y)) return;
        screenPointer = e.pointerId;
        // The virtual menu cursor owns capture for the synthetic events it routes.
        if (e.isTrusted) el.boardScreen.setPointerCapture(e.pointerId);
        e.preventDefault(); e.stopPropagation(); updateBoard();
      });
      on(el.boardScreen, "pointermove", e => {
        if (!board) return;
        if (e.pointerId === screenPointer) {
          pointOnBoard(e); board.dragMove(screenPoint.x, screenPoint.y);
          e.preventDefault(); e.stopPropagation(); updateBoard();
        } else if (board.hover) {
          pointOnBoard(e); board.hover(screenPoint.x, screenPoint.y); updateBoard();
        }
      });
      on(el.boardScreen, "pointerleave", () => { if (screenPointer < 0 && board?.hover) { board.hover(-1, -1); updateBoard(); } });
      on(el.boardScreen, "pointerup", e => {
        if (e.pointerId !== screenPointer) return;
        pointOnBoard(e); board.dragMove(screenPoint.x, screenPoint.y);
        finishScreenPointer(false); e.preventDefault(); e.stopPropagation();
      });
      for (const type of ["pointercancel", "lostpointercapture"]) on(el.boardScreen, type, e => { if (e.pointerId === screenPointer) finishScreenPointer(true); });
      on(window, "blur", () => finishScreenPointer(true));
      on(document, "visibilitychange", () => { if (document.hidden) finishScreenPointer(true); });
      on(el.boardScreen, "click", (e) => {
        if (suppressScreenPick) { suppressScreenPick = false; e.preventDefault(); return; }
        // A board that takes picks (the Sphere's room directory) hears where on its picture the press landed, and
        // answers "close" when that is done with it.
        if (board?.pick) {
          pointOnBoard(e);
          if (board.pick(screenPoint.x, screenPoint.y) === "close") closeBoard();
          else updateBoard();
          return;
        }
        if (!board?.floating) return;
        toggleBoardControls();
        el.boardScreen.blur();
      });
      on(el.boardScreen, "keydown", (e) => {
        if (!board?.floating || e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault(); e.stopPropagation();
        if (!e.repeat) toggleBoardControls();
      });
      let boardPointer = -1, boardHandle = null, boardResizing = false;
      let boardStartX = 0, boardStartY = 0, boardStartLeft = 0, boardStartTop = 0, boardStartWidth = 0;
      const layoutBoard = () => {
        const w = window.innerWidth, h = window.innerHeight, b = boardWindow;
        const maxWidth = Math.min(w, h * boardRatio);
        b.width = Math.min(maxWidth, Math.max(Math.min(260, maxWidth), b.width));
        b.height = b.width / boardRatio;
        b.x = Math.max(0, Math.min(w - b.width, b.x));
        el.board.style.width = `${b.width}px`;
        el.board.style.height = `${b.height}px`;
        el.board.style.left = `${b.x}px`;
        el.board.style.setProperty("--board-scale", String(Math.min(b.width, 550) / 440));
        // The footer may sit below the viewport; keep the black display itself in view.
        const screenBottom = el.boardScreen.getBoundingClientRect().bottom - el.board.getBoundingClientRect().top;
        b.y = Math.max(0, Math.min(h - screenBottom, b.y));
        el.board.style.top = `${b.y}px`;
        readBoardBounds();
        if (!el.boardFilterMenu.hidden) positionFilters();
      };
      const moveBoard = (x, y) => {
        const b = boardWindow, left = b.x, top = b.y;
        const r = { ...boardBounds };
        b.x = x; b.y = y;
        layoutBoard();
        let dx = b.x - left, dy = b.y - top, movedX = 0, movedY = 0;
        // Sweep the black display, then slide along contact. A fast pointer must
        // not jump through a neighbour, and transparent controls are not walls.
        for (let pass = 0; pass < 3 && (dx || dy); pass++) {
          let time = 1, stopX = false, stopY = false;
          for (const popup of floatingBoards) {
            if (popup === controller) continue;
            const other = popup.bounds;
            // Old or overcrowded layouts must still allow an overlap to separate.
            if (overlapsBoard(r, other)) continue;
            const l = r.left + movedX, t = r.top + movedY, right = r.right + movedX, bottom = r.bottom + movedY;
            if (!dx && (right <= other.left || l >= other.right) || !dy && (bottom <= other.top || t >= other.bottom)) continue;
            const enterX = dx > 0 ? (other.left - right) / dx : dx < 0 ? (other.right - l) / dx : -Infinity;
            const leaveX = dx > 0 ? (other.right - l) / dx : dx < 0 ? (other.left - right) / dx : Infinity;
            const enterY = dy > 0 ? (other.top - bottom) / dy : dy < 0 ? (other.bottom - t) / dy : -Infinity;
            const leaveY = dy > 0 ? (other.bottom - t) / dy : dy < 0 ? (other.top - bottom) / dy : Infinity;
            const enter = Math.max(enterX, enterY), leave = Math.min(leaveX, leaveY);
            if (enter < 0 || enter > time || enter >= leave) continue;
            if (enter < time) { stopX = false; stopY = false; }
            time = enter;
            stopX ||= enterX >= enterY;
            stopY ||= enterY >= enterX;
          }
          // Leave a subpixel clearance so layout rounding cannot turn contact
          // into an existing overlap on the next pointer event.
          const travelX = dx * time, travelY = dy * time;
          movedX += travelX - (stopX ? Math.sign(travelX) * Math.min(0.02, Math.abs(travelX)) : 0);
          movedY += travelY - (stopY ? Math.sign(travelY) * Math.min(0.02, Math.abs(travelY)) : 0);
          dx = stopX ? 0 : dx * (1 - time);
          dy = stopY ? 0 : dy * (1 - time);
        }
        b.x = left + movedX; b.y = top + movedY;
        el.board.style.left = `${b.x}px`; el.board.style.top = `${b.y}px`;
        readBoardBounds();
      };
      const resizeBoard = (width) => {
        const before = { ...boardWindow }, bounds = { ...boardBounds };
        const maxWidth = window.innerWidth - boardWindow.x;
        boardWindow.width = Math.min(maxWidth, Math.max(Math.min(260, maxWidth), width));
        layoutBoard();
        for (const popup of floatingBoards) {
          if (popup === controller || overlapsBoard(bounds, popup.bounds) || !overlapsBoard(boardBounds, popup.bounds)) continue;
          boardWindow.x = before.x; boardWindow.y = before.y; boardWindow.width = before.width;
          layoutBoard();
          break;
        }
      };
      const placeBoard = () => {
        if (!floatingBoards.some(popup => popup !== controller && overlapsBoard(boardBounds, popup.bounds))) return;
        const b = boardWindow, width = boardBounds.right - boardBounds.left, height = boardBounds.bottom - boardBounds.top;
        const offsetX = boardBounds.left - b.x, offsetY = boardBounds.top - b.y;
        const maxX = window.innerWidth - b.width, maxY = window.innerHeight - offsetY - height;
        const xs = [b.x, 0, maxX], ys = [b.y, 0, maxY];
        for (const popup of floatingBoards) {
          if (popup === controller) continue;
          xs.push(popup.bounds.left - width - offsetX - 0.02, popup.bounds.right - offsetX + 0.02);
          ys.push(popup.bounds.top - height - offsetY - 0.02, popup.bounds.bottom - offsetY + 0.02);
        }
        const candidate = { left: 0, top: 0, right: 0, bottom: 0 };
        let best = Infinity, bestX = b.x, bestY = b.y;
        for (const x of xs) for (const y of ys) {
          if (x < 0 || x > maxX || y < 0 || y > maxY) continue;
          const distance = (x - b.x) ** 2 + (y - b.y) ** 2;
          if (distance >= best) continue;
          candidate.left = x + offsetX; candidate.top = y + offsetY;
          candidate.right = candidate.left + width; candidate.bottom = candidate.top + height;
          if (floatingBoards.some(popup => popup !== controller && overlapsBoard(candidate, popup.bounds))) continue;
          best = distance; bestX = x; bestY = y;
        }
        b.x = bestX; b.y = bestY;
        layoutBoard();
      };
      const finishBoardPointer = () => {
        const id = boardPointer, handle = boardHandle;
        boardPointer = -1;
        boardHandle = null;
        if (handle && handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
        if (id >= 0) scheduleBoardSave();
      };
      const startBoardPointer = (e, resizing) => {
        if (!board?.floating || boardPointer >= 0 || e.button !== 0 || !e.isPrimary) return;
        if (!resizing && e.target.closest("button")) return;
        interactBoard();
        e.preventDefault();
        e.stopPropagation();
        document.activeElement?.blur();
        boardPointer = e.pointerId;
        boardHandle = resizing ? el.boardResize : el.boardHead;
        boardResizing = resizing;
        boardStartX = e.clientX; boardStartY = e.clientY;
        boardStartLeft = boardWindow.x; boardStartTop = boardWindow.y;
        boardStartWidth = boardWindow.width;
        // The locked virtual cursor already captures its synthetic pointer itself.
        if (e.isTrusted) boardHandle.setPointerCapture(e.pointerId);
      };
      on(el.boardHead, "pointerdown", (e) => startBoardPointer(e, false));
      on(el.boardResize, "pointerdown", (e) => startBoardPointer(e, true));
      on(el.board, "pointerdown", (e) => {
        if (board?.floating) {
          interactBoard();
          if (!e.target.closest("button, input, label")) e.preventDefault();
        }
      });
      on(el.board, "pointermove", (e) => {
        if (e.pointerId !== boardPointer) return;
        e.preventDefault(); e.stopPropagation();
        if (boardResizing) {
          // Project the pointer's motion onto the fixed-ratio corner diagonal.
          const dx = e.clientX - boardStartX, dy = e.clientY - boardStartY;
          resizeBoard(boardStartWidth + (dx + dy / boardRatio) / (1 + 1 / (boardRatio * boardRatio)));
        } else {
          moveBoard(boardStartLeft + e.clientX - boardStartX, boardStartTop + e.clientY - boardStartY);
        }
      });
      const endBoardPointer = (e) => {
        if (e.pointerId !== boardPointer) return;
        e.preventDefault(); e.stopPropagation();
        finishBoardPointer();
      };
      on(el.board, "pointerup", endBoardPointer);
      on(el.board, "pointercancel", endBoardPointer);
      on(el.board, "lostpointercapture", endBoardPointer);
      on(window, "blur", finishBoardPointer);
      on(window, "resize", () => {
        if (board?.floating && !panelsHidden) { layoutBoard(); placeBoard(); scheduleBoardSave(); }
      });
      on(el.boardResize, "keydown", (e) => {
        let step;
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") step = -20;
        else if (e.key === "ArrowRight" || e.key === "ArrowDown") step = 20;
        else return;
        e.preventDefault(); e.stopPropagation();
        interactBoard();
        resizeBoard(boardWindow.width + step);
        scheduleBoardSave();
      });
      const paintBoardPause = () => {
        el.boardPause.setAttribute("aria-label", board.paused ? "Resume screen cycling" : "Pause screen cycling");
        el.boardPause.setAttribute("aria-pressed", String(board.paused));
      };
      const paintBoard = () => {
        boardShown = board.version;
        const src = board.canvas, screen = el.boardScreen;
        if (screen.width !== src.width || screen.height !== src.height) {
          screen.width = src.width;
          screen.height = src.height;
          screen.style.setProperty("--board-ratio", String(src.width / src.height));
        }
        screen.getContext("2d").drawImage(src, 0, 0);
        el.boardCaption.textContent = board.caption;
        el.boardNote.textContent = board.note || "";
        el.boardNote.hidden = !!board.floating || !board.note;
        // A board's links out, one anchor each under its note, made the first time a board needs that many.
        const links = board.links || [];
        el.boardLinks.hidden = !links.length;
        for (let i = el.boardLinks.children.length; i < links.length; i++) {
          const a = document.createElement("a");
          a.className = "board-link";
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.referrerPolicy = "no-referrer";
          el.boardLinks.append(a);
        }
        for (let i = 0; i < el.boardLinks.children.length; i++) {
          const a = el.boardLinks.children[i];
          a.hidden = i >= links.length;
          if (i < links.length) { a.href = links[i].href; a.textContent = links[i].label; }
        }
        if (board.floating || board.carousel) paintBoardPause();
        if (board.floating) {
          el.boardRollup.checked = board.rollup;
          el.boardFilter.dataset.active = String(board.rollup || board.filters.repos !== null || board.filters.users !== null || board.filters.types !== null);
          if (!el.boardFilterMenu.hidden && filterShown !== board.filterVersion) paintFilters();
        }
        if (boardDots !== board.count) {
          boardDots = board.count;
          const dots = [];
          for (let i = 0; i < board.count; i++) {
            const dot = document.createElement("button");
            dot.type = "button";
            dot.className = "board-dot";
            dot.dataset.page = String(i);
            dot.setAttribute("aria-label", `Page ${i + 1}`);
            dots.push(dot);
          }
          el.boardDots.replaceChildren(...dots);
          el.boardDots.hidden = el.boardPrev.hidden = el.boardNext.hidden = !board.floating && board.count < 2;
          el.boardPrev.disabled = el.boardNext.disabled = board.count < 2;
        }
        for (const dot of el.boardDots.children) dot.setAttribute("aria-current", String(+dot.dataset.page === board.index));
        if (!el.boardFilterMenu.hidden) positionFilters();
        if (floatingId) scheduleBoardSave();
      };
      const openBoard = (next) => {
        finishScreenPointer(true); finishBoardPointer();
        board?.onClose?.(); suppressScreenPick = false;
        if (el.board.open && !!board?.floating !== !!next.floating) el.board.close();
        board = next;
        boardDots = -1;
        letterSign(el.boardTitle, board.title);
        el.board.classList.toggle("board-wide", !!board.wide);
        el.board.classList.toggle("board-expanded", !!board.expanded);
        el.board.classList.toggle("board-plain", !!board.plain);
        el.board.classList.toggle("board-floating", !!board.floating);
        el.board.classList.toggle("board-caption-above", !!board.captionAbove);
        el.board.classList.toggle("board-carousel", !!board.carousel);
        el.boardScreen.classList.toggle("board-pickable", !!board.pick && board.pickable);
        if (board.floating) {
          paintBoardControls();
          boardCenter.prepend(el.boardCaption);
          el.boardHead.insertBefore(el.boardDots, el.boardHead.lastElementChild);
        } else if (board.carousel) {
          el.boardScreen.before(el.boardCaption);
          boardCenter.prepend(el.boardPause);
          el.boardHead.insertBefore(el.boardDots, el.boardHead.lastElementChild);
        } else if (board.captionAbove) {
          el.boardScreen.before(el.boardCaption);
          boardCenter.prepend(el.boardDots);
        } else {
          boardCenter.prepend(el.boardCaption);
          boardNav.after(el.boardDots);
        }
        el.boardCaption.hidden = !!board.floating || !!board.hideCaption;
        el.boardPause.hidden = !board.floating && !board.carousel;
        el.boardResize.hidden = !board.floating;
        el.boardFilter.hidden = !board.floating;
        showFilters(false);
        el.boardHelp.hidden = !!board.floating || !board.help;
        el.boardHelp.textContent = board.help;
        if (board.floating) {
          if (!boardWindow.placed) {
            const offset = ((floatingId - 1) % 6) * 24;
            boardWindow.x = (window.innerWidth - boardWindow.width) / 2 + offset;
            boardWindow.y = (window.innerHeight - boardWindow.height) / 2 + offset;
            boardWindow.placed = true;
          }
        } else {
          el.board.removeAttribute("style");
        }
        if (board.update) board.update();
        paintBoard();
        if (!el.board.open) {
          if (board.floating) {
            el.board.show();
            document.activeElement?.blur();
          } else el.board.showModal();
        }
        if (board.floating) { layoutBoard(); placeBoard(); }
      };
      const closeBoard = () => {
        finishScreenPointer(true); finishBoardPointer();
        const closing = board;
        board = null;
        closing?.onClose?.();
        if (el.board.open) el.board.close();
        if (floatingId) {
          if (lastBoard === controller) { lastBoardWidth = boardWindow.width; lastBoard = null; }
          for (const off of boardListeners) off();
          boardListeners.length = 0;
          closing?.dispose();
          el.board.remove();
          el.boardScreen.width = el.boardScreen.height = 0;
          const index = floatingBoards.indexOf(controller);
          if (index >= 0) floatingBoards.splice(index, 1);
          stackBoards();
          scheduleBoardSave();
        }
      };
      const updateBoard = (elapsed) => {
        if (board?.update) board.update(elapsed);
        if (board && board.version !== boardShown) paintBoard();
      };
      // A key a board takes for itself (the directory's numbers): true when it did, "close" when done with it too.
      const boardKey = (key) => {
        const took = board.key(key);
        if (took === "close") closeBoard();
        else if (took) updateBoard();
        return !!took;
      };
      const pageBoard = (step) => {
        if (!board) return;
        finishScreenPointer(true);
        board.go((board.index + step + board.count) % board.count);
        updateBoard();
      };
      on(el.board, "keydown", (e) => {
        interactBoard();
        if (e.target.closest(".board-filter-menu")) {
          if (e.key === "Escape") { showFilters(false); el.boardFilter.focus(); }
          else return;
        }
        else if (e.key === "Escape") {
          if (!el.boardFilterMenu.hidden) showFilters(false);
          else closeBoard();
        }
        else if (e.key === "ArrowLeft") pageBoard(-1);
        else if (e.key === "ArrowRight") pageBoard(1);
        else if (!(board?.key && !e.repeat && boardKey(e.key))) return;
        e.preventDefault();
        e.stopPropagation();
      });
      on(el.boardFilterMenu, "click", (e) => {
        const tab = e.target.closest("[data-filter-tab]");
        if (!tab) return;
        interactBoard(); filterTab = tab.dataset.filterTab;
        el.boardFilterList.scrollTop = 0;
        paintFilters();
      });
      on(el.boardFilterMenu, "keydown", (e) => {
        if (!e.target.closest("[data-filter-tab]") || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault(); e.stopPropagation();
        const current = filterTabs.findIndex((tab) => tab.dataset.filterTab === filterTab);
        const next = e.key === "Home" ? 0 : e.key === "End" ? filterTabs.length - 1
          : (current + (e.key === "ArrowRight" ? 1 : filterTabs.length - 1)) % filterTabs.length;
        filterTab = filterTabs[next].dataset.filterTab;
        paintFilters();
        filterTabs[next].focus();
      });
      on(el.boardFilterList, "change", (e) => {
        const input = e.target.closest("[data-filter-choice]");
        if (!input) return;
        interactBoard();
        const choices = filterOptions().map(filterKey);
        let values;
        if (input.dataset.filterChoice === "all") values = input.checked ? null : [];
        else {
          const selected = new Set(board.filters[filterTab] ?? choices);
          if (input.checked) selected.add(input.value); else selected.delete(input.value);
          values = choices.every((key) => selected.has(key)) ? null : [...selected];
        }
        board.setFilter(filterTab, values);
        updateBoard();
        scheduleBoardSave();
      });
      on(el.boardRollup, "change", () => {
        if (!board?.floating) return;
        interactBoard();
        board.setRollup(el.boardRollup.checked);
        updateBoard();
        scheduleBoardSave();
      });
      on(el.boardDots, "click", (e) => {
        const dot = e.target.closest(".board-dot");
        if (!dot || !board) return;
        interactBoard(); finishScreenPointer(true);
        dot.blur();
        board.go(+dot.dataset.page);
        updateBoard();
      });
      on(el.board, "click", (e) => {
        const button = e.target.closest("[data-action]");
        if (!button) return;
        interactBoard();
        button.blur();
        if (button.dataset.action === "board-close") closeBoard();
        else if (button.dataset.action === "board-prev") pageBoard(-1);
        else if (button.dataset.action === "board-next") pageBoard(1);
        else if (button.dataset.action === "board-filter") showFilters(el.boardFilterMenu.hidden);
        else if (button.dataset.action === "board-filter-done") showFilters(false);
        else if (button.dataset.action === "board-pause" && (board?.floating || board?.carousel)) {
          board.setPaused(!board.paused);
          paintBoardPause();
          scheduleBoardSave();
        }
      });
      const controller = {
        open: openBoard, close: closeBoard, update: updateBoard,
        setHidden(on) {
          if (el.board.hidden === on) return;
          finishScreenPointer(true); finishBoardPointer();
          if (on && el.board.contains(document.activeElement)) document.activeElement.blur();
          el.board.hidden = on;
          if (!on && board) {
            // Resume this screen's rotation from now, without changing its pause setting.
            board.go(board.index);
            updateBoard();
            layoutBoard();
            placeBoard();
          }
        },
        escape() { if (!el.boardFilterMenu.hidden) showFilters(false); else closeBoard(); },
        bounds: boardBounds,
        setLayer(layer) { el.board.style.zIndex = String(layer); },
        get width() { return boardWindow.width; },
        snapshot() { return { x: boardWindow.x, y: boardWindow.y, width: boardWindow.width, screen: board.view, paused: board.paused, filters: board.filters, rollup: board.rollup, controlsHidden }; },
        dispose() {
          closeBoard();
          for (const off of boardListeners) off();
          boardListeners.length = 0;
        }
      };
      return controller;
    };
    const mainBoard = createBoardWindow(el.board);
    const openFloatingBoard = (next, saved = null) => {
      // Bound bitmap/DOM memory while still opening a fresh window on every click.
      if (floatingBoards.length === MAX_FLOATING_BOARDS) floatingBoards[0].close();
      const node = el.board.cloneNode(true);
      node.removeAttribute("open");
      const popup = createBoardWindow(node, ++boardWindowId, saved);
      el.board.parentElement.append(node);
      floatingBoards.push(popup);
      popup.open(next.createReader(saved));
      if (panelsHidden) popup.setHidden(true);
      stackBoards();
      return popup;
    };
    const restoreBoards = (next) => {
      if (boardSavingEnabled) return;
      const saved = readBoardState();
      boardSavingEnabled = true;
      boardSavingSuspended = true;
      if (saved) {
        lastBoardWidth = saved.lastWidth;
        for (const entry of saved.windows) openFloatingBoard(next, entry);
        lastBoard = floatingBoards[saved.lastUsed] || null;
      }
      boardSavingSuspended = false;
    };
    const openBoard = (next) => {
      if (!next.floating) { mainBoard.open(next); return; }
      if (panelsHidden) return;
      restoreBoards(next);
      lastBoard = openFloatingBoard(next);
      scheduleBoardSave();
    };
    const closeBoard = (preserve = false) => {
      if (preserve && !boardSavingSuspended) {
        saveBoardState();
        boardSavingSuspended = true;
      }
      mainBoard.close();
      while (floatingBoards.length) floatingBoards[floatingBoards.length - 1].close();
    };
    const updateBoard = (elapsed) => {
      mainBoard.update(elapsed);
      if (!panelsHidden) for (let i = 0; i < floatingBoards.length; i++) floatingBoards[i].update(elapsed);
    };
    // Active gameplay borrows the play area without changing the visitor's saved panel choices.
    const setPanelsHidden = (on) => {
      const arcadeGame = document.body.classList.contains("arcade-game");
      sheet.setPlaying(arcadeGame);
      on = !!on;
      sheet.setHidden(on && !arcadeGame);
      if (on === panelsHidden) return;
      panelsHidden = on;
      for (const popup of floatingBoards) popup.setHidden(on);
    };
    const openRecipe = () => showRecipe(false);
    const closeRecipe = () => {
      if (el.recipe.open) el.recipe.close();
    };
    on(el.recipe, "keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      closeRecipe();
    });
    // Every popup closes when the visitor presses outside it, in every scene: a modal dialog on its
    // backdrop (the press lands on the dialog itself, outside its box), a card or a pause box anywhere
    // else on the page. The island's dialogs are registered here; a scene adds its own.
    const outside = [];
    const dismissOutside = (node, close) => {
      if (node) outside.push({ node, close });
    };
    on(document, "pointerdown", (e) => {
      for (const entry of outside) {
        const node = entry.node;
        if (node.tagName === "DIALOG" ? !node.open : node.hidden) continue;
        const r = node.getBoundingClientRect();
        if (node.contains(e.target) && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) continue;
        entry.close();
      }
    }, true);
    dismissOutside(el.recipe, closeRecipe);
    dismissOutside(el.board, () => mainBoard.close());
    dismissOutside($("donation-popup"), () => BL.donationPopup.closeOutside());
    // The Genesis Museum (timechain-room-genesis.js): its Proof of Knowledge panel, which the room fills and shows, and
    // the whitepaper's reader, whose strip the room slides. The panel's own button hides it; the reader's closes it,
    // as a press outside it does.
    const genesis = { portal: $("genesis-portal"), body: $("genesis-portal-body"), reader: $("wp-reader"), view: $("wp-reader-view"), strip: $("wp-reader-strip"), thumb: $("wp-reader-thumb"), page: $("wp-reader-page"), about: $("wp-reader-about") };
    const showGenesisPortal = (shown) => { genesis.portal.hidden = !shown; };
    const openReader = () => { if (!genesis.reader.open) genesis.reader.showModal(); };
    const closeReader = () => { if (genesis.reader.open) genesis.reader.close(); };
    on(genesis.portal, "click", (e) => { const button = e.target.closest("[data-action='genesis-portal-close']"); if (button) { button.blur(); showGenesisPortal(false); } });
    on(genesis.reader, "click", (e) => { const button = e.target.closest("[data-action='reader-close']"); if (button) { button.blur(); closeReader(); } });
    dismissOutside(genesis.reader, closeReader);
    // The prompt is written to be pasted, so it leaves in one click.
    const copyRecipe = (button) => {
      const text = el.recipeText.textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
      else {
        const field = document.createElement("textarea");
        field.value = text;
        document.body.append(field);
        field.select();
        document.execCommand("copy");
        field.remove();
      }
      // A toast would sit behind the modal's backdrop, so the button answers.
      window.clearTimeout(copyTimer);
      button.textContent = "Copied";
      copyTimer = window.setTimeout(() => { button.textContent = "Copy prompt"; }, 1600);
    };
    const primaryPointerEvent = (e) => {
      if (e.button !== 0) return;
      // Pressing or releasing one mouse button while another stays held is a
      // pointermove, both natively and through the virtual carry cursor.
      const down = e.type === "pointerdown" || e.type === "pointermove" && (e.buttons & 1);
      if (down) {
        if (primaryPointer >= 0 || primaryKey || el.primary.hidden) return;
        e.preventDefault(); e.stopPropagation();
        primaryPointer = e.pointerId;
        // The locked carry cursor already captures its synthetic pointer target.
        if (e.isTrusted && !document.pointerLockElement) el.primary.setPointerCapture(e.pointerId);
        if (actionHandler) actionHandler("weapon-primary-down");
      } else if (e.pointerId === primaryPointer) {
        e.preventDefault(); e.stopPropagation();
        finishPrimary(false);
        el.primary.blur();
      }
    };
    on(el.primary, "pointerdown", primaryPointerEvent);
    on(el.primary, "pointerup", primaryPointerEvent);
    on(el.primary, "pointermove", primaryPointerEvent);
    on(el.primary, "pointercancel", (e) => { if (e.pointerId === primaryPointer) finishPrimary(true); });
    on(el.primary, "lostpointercapture", (e) => { if (e.pointerId === primaryPointer) finishPrimary(true); });
    on(el.primary, "keydown", (e) => {
      if (e.code !== "Space" && e.code !== "Enter") return;
      e.preventDefault(); e.stopPropagation();
      if (e.repeat || primaryKey || primaryPointer >= 0 || el.primary.hidden) return;
      primaryKey = e.code;
      if (actionHandler) actionHandler("weapon-primary-down");
    });
    on(el.primary, "keyup", (e) => {
      if (e.code !== primaryKey) return;
      e.preventDefault(); e.stopPropagation();
      finishPrimary(false);
    });
    on(el.primary, "blur", () => finishPrimary(true));
    on(window, "blur", () => finishPrimary(true));
    on(document, "visibilitychange", () => { if (document.hidden) finishPrimary(true); });
    on(el.primary, "contextmenu", (e) => e.preventDefault());
    // The AK button fires while it is held: a press pulls the trigger (or, with the AK put away, takes it out) and
    // letting go releases it, so a held press is full auto. A keyboard press is still one burst, through the click.
    const weaponPointerEvent = (e) => {
      if (e.button !== 0) return;
      // As the primary's: a press or release under another held button arrives as a pointermove.
      const down = e.type === "pointerdown" || e.type === "pointermove" && (e.buttons & 1);
      if (down) {
        if (weaponPointer >= 0 || el.weapon.hidden) return;
        e.preventDefault(); e.stopPropagation();
        weaponPointer = e.pointerId;
        if (e.isTrusted && !document.pointerLockElement) el.weapon.setPointerCapture(e.pointerId);
        if (actionHandler) actionHandler("weapon-secondary-down");
      } else if (e.pointerId === weaponPointer) {
        e.preventDefault(); e.stopPropagation();
        finishWeapon(false);
        el.weapon.blur();
      }
    };
    on(el.weapon, "pointerdown", weaponPointerEvent);
    on(el.weapon, "pointerup", weaponPointerEvent);
    on(el.weapon, "pointermove", weaponPointerEvent);
    on(el.weapon, "pointercancel", (e) => { if (e.pointerId === weaponPointer) finishWeapon(true); });
    on(el.weapon, "lostpointercapture", (e) => { if (e.pointerId === weaponPointer) finishWeapon(true); });
    on(window, "blur", () => finishWeapon(true));
    on(document, "visibilitychange", () => { if (document.hidden) finishWeapon(true); });
    on(el.weapon, "contextmenu", (e) => e.preventDefault());
    const attackPointerEvent = (e) => {
      if (e.button !== 0) return;
      if (e.type === "pointerdown") {
        if (attackPointer >= 0 || el.attack.hidden) return;
        e.preventDefault(); e.stopPropagation();
        attackPointer = e.pointerId;
        if (e.isTrusted) el.attack.setPointerCapture(e.pointerId);
        if (actionHandler) actionHandler("weapon-attack-down");
      } else if (e.pointerId === attackPointer) {
        e.preventDefault(); e.stopPropagation();
        finishAttack(false);
      }
    };
    on(el.attack, "pointerdown", attackPointerEvent);
    on(el.attack, "pointerup", attackPointerEvent);
    on(el.attack, "pointercancel", (e) => { if (e.pointerId === attackPointer) finishAttack(true); });
    on(el.attack, "lostpointercapture", (e) => { if (e.pointerId === attackPointer) finishAttack(true); });
    on(window, "blur", () => finishAttack(true));
    on(document, "visibilitychange", () => { if (document.hidden) finishAttack(true); });
    on(el.attack, "contextmenu", (e) => e.preventDefault());
    const pressMode = () => {
      if (modeSelected) { if (actionHandler) actionHandler("mode-toggle"); }
      else {
        document.body.dataset.bannerOogas = "true";
        sheet.selectTab("roster");
      }
    };
    let modePointer = -1;
    on(el.mode, "pointerdown", (e) => {
      if (e.button !== 0 || modePointer >= 0) return;
      e.preventDefault(); e.stopPropagation();
      modePointer = e.pointerId;
      if (e.isTrusted) el.mode.setPointerCapture(e.pointerId);
    });
    const finishModePress = (e, cancel = false) => {
      if (e.pointerId !== modePointer) return;
      e.preventDefault(); e.stopPropagation();
      modePointer = -1;
      if (el.mode.hasPointerCapture(e.pointerId)) el.mode.releasePointerCapture(e.pointerId);
      if (!cancel) pressMode();
      el.mode.blur();
    };
    on(el.mode, "pointerup", (e) => finishModePress(e));
    on(el.mode, "pointercancel", (e) => finishModePress(e, true));
    on(el.mode, "lostpointercapture", (e) => { if (e.pointerId === modePointer) finishModePress(e, true); });
    on(el.mode, "contextmenu", (e) => e.preventDefault());
    for (const b of el.actions.filter((button) => !button.dataset.action.startsWith("board-"))) on(b, "click", (e) => {
      // Native and virtual pointer clicks already completed their press/release.
      // A detail-zero click is an assistive or programmatic tap without a hold.
      if (b === el.primary && (e.detail !== 0 || primaryPointer >= 0 || primaryKey)) return;
      if (b === el.weapon && (e.detail !== 0 || weaponPointer >= 0)) return;
      if (b === el.mode && e.detail !== 0) return;
      b.blur();
      if (b.dataset.action === "feed") openFeed();
      else if (b.dataset.action === "recipe-close") closeRecipe();
      else if (b.dataset.action === "recipe-copy") copyRecipe(b);
      else if (b.dataset.action === "intro-go") b.closest("[data-intro]").hidden = true;
      else if (b === el.modeDestination) BL.destinationMap.open();
      else if (b === el.mode) pressMode();
      else if (b.dataset.action === "account-login") BL.net.login();
      else if (b.dataset.action === "account-logout") BL.cloudPanel?.signOutFrom ? BL.cloudPanel.signOutFrom(b, () => BL.net.logout()) : BL.net.logout();
      else if (b.dataset.action === "account-rejoin") BL.net.rejoin();
      // In a hosted chat the row is the chat's footer (`showAccount`): its microphone, its stage and its way out.
      else if (BL.chatCall?.room && b.dataset.action === "account-mute") BL.chatCall.media.mute();
      else if (BL.chatCall?.room && b.dataset.action === "account-voice") BL.chatCall.media.join();
      else if (BL.chatCall?.room && b.dataset.action === "account-voice-leave") BL.chatCall.media.leave();
      else if (b.dataset.action === "account-chat-end") BL.cloudPanel?.endChat(b);
      else if (b.dataset.action === "account-chat-leave") BL.cloudPanel?.leaveChat(b);
      else if (b.dataset.action === "account-voice" || b.dataset.action === "account-mute") BL.voice.toggle();
      else if (b.dataset.action === "account-voice-leave") BL.voice.leave();
      else actionHandler && actionHandler(b.dataset.action);
    });
    // A game's side panels fold away and come back from a tab on the screen's edge: a `data-fold`
    // button toggles the panel it names, and the stylesheet shows the tab while the panel is folded.
    for (const b of document.querySelectorAll("[data-fold]")) on(b, "click", () => {
      b.blur();
      const panel = document.getElementById(b.dataset.fold);
      panel.dataset.folded = String(panel.dataset.folded !== "true");
    });
    // Hover owns one bounded nameplate.
    const createTooltip = (element, textElement, healthElement, healthFillElement, showHealth = healthEnabled) => {
      let tipText = "", tipState = "", tipHealth = -1, tipHealthMax = -1, tipW = 0, tipH = 0, tipCave = null, tipName = false, tipLeft = NaN, tipTop = NaN;
      let tipVisibility = null, tipSpeechBottom = -Infinity, tipNoStatusDot = false, tipViewport = 0;
      const tipScreen = { x: 0, y: 0, depth: 0 };
      // A tooltip's box depends only on its text, its name/no-status-dot classes (the health bar rides
      // on the name class) and the viewport width (the name class's max-width), so a tooltip measured
      // before never needs the offset reads' forced layout again. A 0x0 read is a drag-hid tooltip
      // (body.orbit-dragging / mine-dragging): never cached, so the first real hover measures again.
      const tipSizeCache = new Map();
      const measureTooltip = () => {
        tipViewport = window.innerWidth;
        const key = `${tipName}\0${tipNoStatusDot}\0${tipViewport}\0${tipText}`, size = tipSizeCache.get(key);
        if (size) {
          tipW = size.w; tipH = size.h;
        } else {
          tipW = element.offsetWidth; tipH = element.offsetHeight;
          if (tipW || tipH) {
            if (tipSizeCache.size >= 64) tipSizeCache.clear();
            tipSizeCache.set(key, { w: tipW, h: tipH });
          }
        }
      };
      const placeTooltip = (left, top) => {
        // A scene with a menu along the foot of the view keeps the label over it (`BL.hud.tooltipFloor`, its height).
        const floor = BL.hud.tooltipFloor ? window.innerHeight - BL.hud.tooltipFloor : Infinity;
        if (top + tipH > floor) top = floor - tipH;
        left = Math.round(left); top = Math.round(top);
        if (left === tipLeft && top === tipTop) return;
        tipLeft = left; tipTop = top;
        element.style.transform = `translate(${left}px, ${top}px)`;
      };
      let tipBaseText = "";
      const shownName = () => !tipNoStatusDot && tipCave?.humanControlled ? BL.net.state.me?.display || tipBaseText : tipBaseText;
      const tooltip = {
        show: (text, x, y, cave = null, noStatusDot = false, above = false) => {
          if (cave !== tipCave) tipSpeechBottom = -Infinity;
          tipCave = cave;
          const name = !!cave;
          tipBaseText = text;
          const changedDot = tipNoStatusDot !== noStatusDot;
          tipNoStatusDot = noStatusDot;
          text = shownName();
          const changed = text !== tipText || name !== tipName || changedDot;
          element.classList.toggle("tooltip--no-status-dot", noStatusDot);
          if (name !== tipName) {
            tipName = name;
            element.classList.toggle("tooltip--name", name);
            healthElement.hidden = !showHealth || !name;
            if (!name) {
              tipState = "";
              tipHealth = tipHealthMax = -1;
              delete element.dataset.state;
              element.removeAttribute("aria-label");
            }
          }
          element.hidden = false;
          if (changed) {
            tipText = text;
            tipState = "";
            textElement.textContent = text;
            measureTooltip();
          }
          if (cave) {
            tooltip.update();
            return;
          }
          const w = tipW, h = tipH;
          const left = above ? Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2)) : Math.min(window.innerWidth - w - 8, x + 14);
          const top = above ? Math.max(8, y - h - 10) : y + 18 + h > window.innerHeight ? y - h - 10 : y + 18;
          placeTooltip(left, top);
        },
        setVisibility: (visibility) => {
          tipVisibility = visibility;
          if (!visibility) tooltip.hide();
        },
        get visibility() { return tipVisibility; },
        beginFrame: () => {
          tipSpeechBottom = -Infinity;
          tooltip.update(false);
        },
        update: (place = true) => {
          if (!tipCave) return;
          const text = shownName();
          if (text !== tipText) {
            textElement.textContent = tipText = text;
            tipState = "";
            measureTooltip();
          }
          const state = statusFor(tipCave);
          let healthChanged = false;
          if (showHealth) {
            const healthMax = tipCave.health && tipCave.health.max || BL.crew.HEALTH_MAX;
            const health = tipCave.health ? Math.max(0, Math.min(healthMax, tipCave.health.value)) : healthMax;
            healthChanged = health !== tipHealth || healthMax !== tipHealthMax;
            if (healthChanged) {
              tipHealth = health; tipHealthMax = healthMax;
              healthFillElement.style.transform = `scaleX(${health / healthMax})`;
              healthElement.setAttribute("aria-valuemax", String(healthMax));
              healthElement.setAttribute("aria-valuenow", String(Math.ceil(health)));
            }
          }
          if (state !== tipState || healthChanged) {
            tipState = state;
            element.dataset.state = state;
            element.setAttribute("aria-label", showHealth
              ? `${tipText}, ${STATE_LABELS[state]}, ${Math.ceil(tipHealth)} of ${tipHealthMax} health`
              : `${tipText}, ${STATE_LABELS[state]}`);
          }
          element.hidden = !tipVisibility || !tipVisibility.anchor(tipCave, tipScreen);
          if (element.hidden) return;
          if (tipViewport !== window.innerWidth) measureTooltip();
          if (!place) return;
          // Speech can push the name down at the top edge, where the bubble has no room to rise.
          const top = Math.max(8, tipScreen.y - 2 - tipH, tipSpeechBottom + 6);
          placeTooltip(Math.max(8, Math.min(window.innerWidth - tipW - 8, tipScreen.x - tipW / 2)), top);
        },
        // Speech sits above the name, which stays anchored to the head.
        speechSpace: (cave) => cave && cave === tipCave && !element.hidden ? tipH + 6 : 0,
        belowSpeech: (cave, bottom) => {
          if (cave && cave === tipCave && bottom > tipSpeechBottom) tipSpeechBottom = bottom;
        },
        hide: () => {
          tipCave = null;
          tipSpeechBottom = -Infinity;
          element.hidden = true;
          element.classList.remove("tooltip--name");
          healthElement.hidden = true;
          delete element.dataset.state;
          element.removeAttribute("aria-label");
          tipName = false;
          tipText = tipState = "";
          tipHealth = tipHealthMax = -1;
        }
      };
      return tooltip;
    };
    const tooltip = createTooltip(el.tooltip, el.tooltipText, el.tooltipHealth, el.tooltipHealthFill);
    const hint = (text, ms = 4200) => {
      window.clearTimeout(hintTimer);
      window.clearTimeout(hintHideTimer);
      el.hint.textContent = BL.controls.words(text);
      el.hint.hidden = false;
      el.messageStack.append(el.hint);
      el.hint.classList.add("show");
      hintTimer = window.setTimeout(() => {
        el.hint.classList.remove("show");
        hintHideTimer = window.setTimeout(() => {
          if (!el.hint.classList.contains("show")) el.hint.hidden = true;
        }, MESSAGE_FADE_MS);
      }, ms);
    };
    // Takes the hint down now: a scene whose state moved on (a race starting) does not leave garage advice up.
    const hideHint = () => {
      window.clearTimeout(hintTimer);
      window.clearTimeout(hintHideTimer);
      el.hint.classList.remove("show");
      hintHideTimer = window.setTimeout(() => {
        if (!el.hint.classList.contains("show")) el.hint.hidden = true;
      }, MESSAGE_FADE_MS);
    };
    const selectTab = (name) => sheet.selectTab(name);
    const foldPanels = () => sheet.fold();
    // Registered before actor controls: a popup or the sheet takes one Escape
    // before cursor capture or possession can change. Dialogs keep their own
    // nested Escape actions (for example a board's filter menu).
    on(window, "keydown", (e) => {
      if (e.key !== "Escape" || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      if (e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      // Chat owns IME state and first returns focus from its editor to its tab.
      if (e.target.id === "chat-input" || e.target.id === "chat-display") return;
      // A field marked `data-own-escape` (the seated HUD's typed bet) takes Escape itself, to put back what was typed.
      if (e.target.closest && e.target.closest("[data-own-escape]")) return;
      if (document.querySelector("dialog:modal") || e.target.closest && e.target.closest('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      let closed = false;
      if (!panelsHidden && floatingBoards.length) {
        floatingBoards[floatingBoards.length - 1].escape();
        closed = true;
      } else {
        for (let i = outside.length - 1; i >= 0; i--) {
          const entry = outside[i], node = entry.node;
          if (node.tagName === "DIALOG" ? !node.open : node.hidden || !node.getClientRects().length) continue;
          entry.close();
          closed = true;
          break;
        }
      }
      // A scene-owned screen (the Factory kiosk) keeps Escape while its controls
      // have focus. Focusing a panel still lets the visitor close that panel.
      if (!closed && !(escapeHeld?.() && !e.target.closest?.(".sheet"))) closed = sheet.escape();
      if (closed) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    let presetHandler = null;
    for (const b of el.presets) if (!b.closest(".hub-presets")) b.title = "Camera viewpoint · releases character control";
    for (const b of el.presets) on(b, "click", () => {
      b.blur();
      presetHandler && presetHandler(b.dataset.preset);
    });
    const onPreset = (fn) => {
      presetHandler = fn;
    };
    // End this visit; the attached sheet rows belong to the page.
    const dispose = () => {
      BL.destinationMap.disconnect(mapProvider);
      delete document.body.dataset.bannerOogas;
      sheet.dispose();
      finishPrimary(true);
      finishWeapon(true);
      finishAttack(true);
      window.clearTimeout(hintTimer);
      window.clearTimeout(hintHideTimer);
      window.clearTimeout(copyTimer);
      for (const off of listeners) off();
      listeners.length = 0;
      if (lifetime) lifetime.abort();
      if (liveRows === rosterRows) liveRows = liveOnline = null;
      if (liveDonors === bananas.refresh) liveDonors = null;
      // Page-owned roster and donation rows remain attached; the next visit reconciles their contents.
      el.hint.classList.remove("show");
      el.hint.hidden = true;
      tooltip.hide();
      modePointer = -1;
      setGorilla(null);
      setMode(null, false, "detached", false);
      setPrimary(false, false, null);
      primaryGeometry = null;
      el.primaryIcon.width = ICON_PX;
      setWeapon(false, false, 0);
      setMagazine(0, 0, 0, false);
      setJetpack(false, false, 0);
      closeRecipe();
      closeBoard(true);
      destinationNames = [];
      mainBoard.dispose();
      el.board.classList.remove("board-floating");
      el.board.removeAttribute("style");
      window.clearTimeout(destinationLabelTimer);
      el.modeDestinationName.classList.remove("show");
    };
    // Hidden until a scene's pilot shows it (pilot.js `syncModeHud`): a game with no pilot (Drop, Orbit, Mine, the hall's
    // machines and cabinets) has no carry or combat to switch between.
    setMode(null, false, "detached", false);
    return {
      // Engines keep this facade while a retained scene takes a fresh visit signal and sheet state.
      renew(signal) {
        const next = create({ roster, healthEnabled, signal, escapeHeld });
        next.tooltip.setVisibility(this.tooltip.visibility);
        next.onAction(actionHandler); next.onPreset(presetHandler);
        Object.defineProperties(this, Object.getOwnPropertyDescriptors(next));
        return this;
      },
      el, genesis, showGenesisPortal, openReader, closeReader, openFeed, openRecipe, closeRecipe, dismissOutside, openBoard, closeBoard, updateBoard, restoreBoards, setPanelsHidden, foldPanels, setRosterRow, setStats, setAct, setMode, setWeaponSkin, setDestinations, setGorilla, setGorillaSmashPower, setDetachedView, fadeDetachedName, setAreaLabel, setPrimary, setWeapon, setMagazine, setJetpack, setSubtitle, onAction, toast, toastShown, chat: chatLine, tooltip, hint, hideHint, letterSign, selectTab, onPreset, setPileValueVisible, dispose };
  };
  // Detached panels can be visible together. Each has a view of the same account and voice state.
  const ROOM_WORDS = { replaced: "open in another tab", full: "island full" };
  // What voice needs cannot change in a page's life: worked out once, so the button can name what this browser lacks
  // before the visitor is asked to join.
  let voiceSupportReason = null;
  const voiceReason = () => {
    if (voiceSupportReason === null) {
      const support = BL.voice && BL.voice.support ? BL.voice.support() : { secure: true, webrtc: true, mic: true };
      voiceSupportReason = !support.secure ? "Voice needs a secure page" : !support.webrtc ? "This browser has no WebRTC" : !support.mic ? "This browser has no microphone" : "";
    }
    return voiceSupportReason;
  };
  const accountPrefixes = [""];
  for (const slot of document.querySelectorAll("[data-account-copy]")) {
    const prefix = slot.dataset.accountCopy + "-";
    const copy = $("account").cloneNode(true);
    copy.id = prefix + copy.id;
    for (const child of copy.querySelectorAll("[id]")) child.id = prefix + child.id;
    slot.replaceWith(copy);
    accountPrefixes.push(prefix);
  }
  let accountPickers = null;
  const accountFields = new Map();
  const fieldsFor = (id) => {
    if (!accountFields.has(id)) accountFields.set(id, accountPrefixes.map((prefix) => $(prefix + id)));
    return accountFields.get(id);
  };
  const writeAccount = (id, key, value) => {
    for (const el of fieldsFor(id)) {
      if (el[key] !== value) el[key] = value;
    }
  };
  // The banner's own Sign in, which turns into Sign out, in sight without a panel open: its `data-action` is whichever of
  // the account row's two applies, so a scene's HUD presses it as it presses the row's. Found when first asked for, as
  // nothing here reads the document at load.
  let accountTopNode = null;
  const accountTop = () => accountTopNode || (accountTopNode = $("account-top"));
  let bellTopNode = null;
  const bellTop = () => bellTopNode || (bellTopNode = $("notification-bell"));
  // Add an Ooga, with its note when a sign-in was refused for want of an Ooga: a scene's HUD opens it, and the director
  // with no HUD at hand.
  const showRecipe = (refused) => {
    const recipe = $("recipe");
    $("recipe-note").hidden = !refused;
    if (!recipe.open) recipe.showModal();
  };
  const showAccount = (state) => {
    if (!accountPickers) accountPickers = accountPrefixes.map((prefix) => {
      const picker = BL.microphonePicker.create();
      $(prefix + "account-mute").after(picker.button);
      return picker;
    });
    // The name carries no count of who is online (the Online Oogas tab's title says it): only the room's own trouble.
    const { backend, me, room } = state;
    const live = !!me && room === "live", words = live ? "" : ROOM_WORDS[room] || "";
    const top = accountTop(), topTip = me ? `Signed in as ${me.display} · Sign out` : "Sign in with GitHub · needs your own Ooga";
    if (top.hidden !== !backend) top.hidden = !backend;
    if (top.title !== topTip) {
      top.title = topTip;
      top.setAttribute("aria-label", me ? "Sign out" : "Sign in with GitHub");
      top.dataset.signed = String(!!me);
      top.dataset.action = me ? "account-logout" : "account-login";
    }
    writeAccount("account", "hidden", !backend);
    writeAccount("account-name", "textContent", me ? me.display : "");
    writeAccount("account-name", "hidden", !me);
    writeAccount("account-login", "hidden", !!me);
    writeAccount("account-logout", "hidden", !me);
    writeAccount("account-room", "textContent", words);
    writeAccount("account-room", "hidden", !me || !words);
    writeAccount("account-rejoin", "hidden", !me || !ROOM_WORDS[room]);
    // In a hosted chat every tab's buttons are the chat's, as Ooga Chat's tabs have them (ooga-chat-panels.js): the
    // chat's microphone, Join voice or Leave voice on its stage, then End chat for its host or Leave chat for anyone
    // else; the name and Sign out stay under them.
    const calls = BL.chatCall, chat = me && calls && calls.room || null;
    for (const picker of accountPickers) picker.update(chat ? calls.media : BL.voice, !!me && (chat || live && !state.copy));
    writeAccount("account-chat-end", "hidden", !chat || chat.you?.rank !== "host");
    writeAccount("account-chat-leave", "hidden", !chat || chat.you?.rank === "host");
    for (const row of fieldsFor("account")) if (row.dataset.chat !== String(!!chat)) row.dataset.chat = String(!!chat);
    if (chat) {
      const v = calls.state.voice, you = chat.you || {}, speaker = v.role === "speaker", host = you.rank === "host";
      const may = speaker || v.busy || you.speak === "eligible" || !!v.elsewhere;
      writeAccount("account-mute", "hidden", !may);
      writeAccount("account-mute", "disabled", !speaker || v.busy);
      writeAccount("account-mute", "title", "");
      for (const el of fieldsFor("account-mute")) BL.nativeIcons.label(el, speaker && !v.muted ? "Mute" : "Unmute");
      const mic = speaker && !v.busy ? v.muted ? "muted" : "live" : "", pressed = String(speaker && v.muted);
      for (const button of fieldsFor("account-mute")) {
        if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
        if (button.dataset.mic !== mic) button.dataset.mic = mic;
      }
      writeAccount("account-voice", "hidden", speaker || !may);
      writeAccount("account-voice", "textContent", v.busy ? "Joining…" : "Join voice");
      writeAccount("account-voice", "disabled", v.busy);
      writeAccount("account-voice", "title", "");
      // A host stays on the stage while hosting (chat-hosts.js): Mute, never Leave voice.
      writeAccount("account-voice-leave", "hidden", !speaker || host);
      for (const row of fieldsFor("account")) if (row.dataset.live !== String(live)) row.dataset.live = String(live);
      return;
    }
    const voice = BL.voice.stats;
    const iceBlocked = voice.error === BL.voice.ICE_BLOCKED;
    const voiceFailure = iceBlocked ? voice.error : voice.returning ? voice.micError : voice.enabled ? "" : voice.error || voice.micError;
    const reason = voiceReason();
    // As Ooga Chat's footer: the microphone always first, off and reading Unmute until in voice, then Join voice or Leave
    // voice. In voice the microphone is Mute or Unmute in Ooga Chat's colours (green while live, red while muted), says
    // Reconnecting voice while a dropped voice comes back (still setting the mute it lands with), and says why a
    // returning visitor's voice failed rather than offering an unexplained Unmute.
    const inVoice = voice.enabled || voice.returning || voice.reconnecting, micOn = inVoice && !reason;
    const failed = micOn && !voice.reconnecting && voiceFailure, asMic = micOn && !voice.reconnecting && !voiceFailure;
    // On a chat's island (chat-copy.js) the island's voice waits paused: its controls step aside for the chat's.
    const copy = !!state.copy;
    writeAccount("account-mute", "hidden", !live || copy);
    writeAccount("account-mute", "disabled", !micOn);
    const muteWords = micOn && voice.reconnecting ? "Reconnecting voice" : failed ? `Voice: ${voiceFailure}` : asMic && !voice.muted ? "Mute" : "Unmute";
    for (const el of fieldsFor("account-mute")) BL.nativeIcons.label(el, muteWords);
    writeAccount("account-voice", "hidden", !live || inVoice || copy);
    writeAccount("account-voice", "textContent", reason ? reason : voice.joining ? "Joining…" : voiceFailure ? `Voice: ${voiceFailure}` : "Join voice");
    writeAccount("account-voice", "disabled", !!reason);
    // A blocked WebRTC explains itself in a tooltip, and only while it is the reason: a VPN's leak protection is what
    // usually does it, by turning off non-proxied UDP (Brave's "WebRTC IP handling policy").
    const voiceTip = iceBlocked
      ? "A VPN's leak protection can block WebRTC by setting the browser's IP handling policy to disable non-proxied UDP (Brave specific). Allow WebRTC for this site, or turn that protection off."
      : "";
    writeAccount("account-voice", "title", inVoice ? "" : voiceTip);
    writeAccount("account-mute", "title", failed ? voiceTip : "");
    writeAccount("account-voice-leave", "hidden", !live || !inVoice || copy);
    const pressed = String(asMic && voice.muted), onlineDot = String(live);
    for (const row of fieldsFor("account")) if (row.dataset.live !== onlineDot) row.dataset.live = onlineDot;
    const mic = asMic ? voice.muted ? "muted" : "live" : "";
    for (const button of fieldsFor("account-mute")) {
      if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
      if (button.dataset.mic !== mic) button.dataset.mic = mic;
    }
  };
  // The microphone's note (#181), page-level as the account line is: muted in voice, it stays until unmuted;
  // alone in voice (nobody here to hear, so the microphone is held off), it says so until someone comes; held (Ooga Chat's
  // public audience is still being cut off after leaving the outdoors, outdoor-voice.js), it says so until the room confirms;
  // unmuting, or someone coming, says "Mic on" for MIC_ON_MS, then it goes. A mute outranks alone.
  // `keyed` is whether the page reserves M for voice mute outside editable fields.
  const MIC_ON_MS = 1500, MIC_COARSE = window.matchMedia("(pointer: coarse)").matches;
  let micShown = "", micTimer = 0;
  // Under the new layout the note stands up in the rail's row (`micRow`, from `fitNext`: the free stretch between the
  // controls on the left and the rail), in the screen's middle where it fits there, else in the middle of that stretch;
  // where it fits neither, under the controls. Placed again whenever the banner is fitted or the note's words change.
  let micRow = null;
  const placeMic = () => {
    const note = $("mic-note");
    if (!micRow || note.hidden || document.body.dataset.ui !== "next") return;
    const w = note.offsetWidth, { left, right, width } = micRow, gap = 12, mid = width / 2;
    const fits = right - left - 2 * gap >= w, centred = mid - w / 2 >= left + gap && mid + w / 2 <= right - gap;
    note.dataset.row = fits ? "banner" : "below";
    note.style.setProperty("--mic-x", `${fits && !centred ? (left + right) / 2 : mid}px`);
    note.style.setProperty("--mic-top", `${fits ? (micRow.top + micRow.bottom - note.offsetHeight) / 2 : micRow.below}px`);
  };
  const showMic = (voice, keyed) => {
    // Listen-only visitors (never opted in to speak, unlike one back from an earlier session) see no microphone status at all.
    const speaker = !!voice.micWanted || !!voice.returning;
    // Alone (voice.js) says nothing: the microphone still meters, so the visitor sees it work with nobody about.
    const muted = speaker && voice.muted && (voice.publishing || voice.joining || voice.returning), alone = !muted && speaker && voice.held;
    const shown = muted ? keyed && !MIC_COARSE ? "Mic muted \u00b7 M to unmute" : "Mic muted \u00b7 Unmute in the panel" : alone ? "Leaving public voice \u00b7 mic held" : speaker && voice.publishing ? "Mic on" : "";
    if (shown === micShown) return;
    const note = $("mic-note"), was = micShown;
    micShown = shown;
    window.clearTimeout(micTimer);
    micTimer = 0;
    note.textContent = shown;
    note.dataset.muted = String(muted);
    if (muted || alone) note.hidden = false;
    else if (shown && was && !note.hidden) micTimer = window.setTimeout(() => { note.hidden = true; }, MIC_ON_MS);
    else note.hidden = true;
    placeMic();
  };
  // The roster's marks are page-level too: whichever scene's roster is up, each signed-in player's row
  // (their own Ooga, else the one they drive) shows the host dot and their voice. The director hands every
  // room and voice change here; only marks that changed are touched, and rows never move for them.
  let liveRows = null, liveOnline = null, liveSignedIn = false;
  const VOICE_WORDS = { off: "Not in voice", on: "In voice", speaking: "Speaking", muted: "Muted their microphone" };
  // A voice mark's tooltip and label, shared with the live players tab: the visitor's own mark works their microphone,
  // anyone else's mutes them for this visitor (`login` empty when there is nobody to mute).
  const voiceWords = (look, self, blocked, login) => !look ? "" : self ? look === "muted" ? "Your microphone is muted: click to unmute" : "Your microphone: click to mute"
    : `${VOICE_WORDS[look]}${blocked ? ". Muted for you: click to unmute" : login ? ". Click to mute for you" : ""}`;
  const voiceRowOf = (login, body) => {
    const character = BL.net.characterOf(login);
    return character && liveRows.get(character.handle) || body && liveRows.get(BL.net.bodyName(body)) || null;
  };
  // A contributor's stats strip (roster-panel.js) reads the newest oogatron reading (oogatron-live.js, kept on
  // `liveStats`) or the baked one, each contributor's GitHub login and, where the reading has none, first contribution from the character, and their
  // Ooga's face, drawn here once a page with this page's own renderer.
  const STAT_FACE_PX = 40;
  let liveStats = null;
  const loginOf = (contributor, character = BL.characters.get(contributor.name)) => ((character && character.github) || contributor.name).toLowerCase();
  const joinedAt = (contributor, character) => character ? character.joined * 1e3 : contributor.lastCommitAt;
  const faceOf = (contributor) => {
    const canvas = document.createElement("canvas");
    renderFaceIcon(canvas, BL.models.caveman(BL.contributors.traitsFor(contributor.name)), null, STAT_FACE_PX * 2);
    return canvas;
  };
  const paintMarks = (row) => {
    const blocked = !!row.nextLogin && BL.voice.mutedLocally(row.nextLogin);
    if (row.look !== row.nextLook || row.login !== row.nextLogin || row.blocked !== blocked || row.self !== row.nextSelf) {
      row.look = row.nextLook;
      row.login = row.nextLogin;
      row.blocked = blocked;
      row.self = row.nextSelf;
      const button = row.voice;
      button.hidden = !row.look;
      BL.nativeIcons.setVoiceLook(button, row.look);
      button.dataset.login = row.login;
      button.dataset.self = String(row.self);
      button.disabled = !row.login && !row.self;
      button.setAttribute("aria-pressed", String(blocked));
      const words = voiceWords(row.look, row.self, blocked, row.login);
      button.title = words;
      button.setAttribute("aria-label", words);
    }
    if (row.hostOn !== row.nextHost) {
      row.hostOn = row.nextHost;
      row.host.hidden = !row.hostOn;
    }
  };
  // A signed-in player is online on their own Ooga's row and on the row of the actor's Ooga.
  const markOnline = (login, body) => {
    const character = BL.net.characterOf(login), own = character && liveRows.get(character.handle), driven = body && liveRows.get(BL.net.bodyName(body));
    if (own) own.nextOnline = true;
    if (driven) driven.nextOnline = true;
  };
  const showVoices = () => {
    if (!liveRows) return;
    for (const row of liveRows.values()) {
      row.nextLook = row.nextLogin = "";
      row.nextHost = row.nextOnline = row.nextSelf = false;
      row.voiceId = 0;
    }
    const net = BL.net.state, voice = BL.voice.stats;
    const signedIn = !!net.me, accountChanged = signedIn !== liveSignedIn;
    liveSignedIn = signedIn;
    if (net.room === "live" && net.me) {
      markOnline(net.me.login, net.body);
      for (const rec of BL.net.remotes.values()) markOnline(rec.login, rec.body);
      const self = voiceRowOf(net.me.login, net.body);
      if (self) {
        if (voice.enabled || voice.returning) {
          self.nextLook = voice.muted ? "muted" : voice.speaking ? "speaking" : "on";
          self.nextSelf = true;
          self.voiceId = -1;
        }
        if (net.hostId === net.selfId) self.nextHost = true;
      }
      for (const rec of BL.net.remotes.values()) {
        const row = voiceRowOf(rec.login, rec.body);
        if (!row) continue;
        if (rec.voice) {
          row.nextLook = rec.muted ? "muted" : BL.voice.speaking(rec.id) ? "speaking" : "on";
          row.nextLogin = rec.login;
          row.voiceId = rec.id;
        }
        if (rec.id === net.hostId) row.nextHost = true;
      }
    }
    for (const row of liveRows.values()) {
      paintMarks(row);
      if (row.netOnline === row.nextOnline && !accountChanged) continue;
      row.netOnline = row.nextOnline;
      liveOnline(row);
    }
  };
  // A speaking mark fills with its voice's level on each meter read (voice.js `subscribeLevels`, which the director
  // hands this; style.css `--lv`): the visitor's own (`voiceId` -1) from their microphone, anyone else's from their voice.
  const showLevels = () => {
    if (!liveRows) return;
    for (const row of liveRows.values()) {
      if (!row.voiceId) continue;
      const v = Math.round((row.voiceId < 0 ? BL.voice.ownLevel() : BL.voice.level(row.voiceId)) * 20) / 20;
      if (row.lv !== v) { row.lv = v; row.voice.style.setProperty("--lv", String(v)); }
    }
  };
  // A game's Ooga list (`rows`, name to button, each button in its own <li>) held to one Ooga, a signed-in
  // visitor's own: its row stands alone, moved last so it keeps no divider. `null` brings every row back in order.
  const holdRow = (list, rows, name) => {
    for (const [key, b] of rows) {
      b.parentElement.hidden = !!name && key !== name;
      list.append(b.parentElement);
    }
    if (name) list.append(rows.get(name).parentElement);
  };
  // A game's exits say where they go: back to the arcade when one of its cabinets started it, else the island. A
  // header button names the place in its span (a phone shows only "Back"), and the new layout's menu reads it from
  // there; a card's button says it all.
  const leaveTo = (scene, home) => {
    const place = home === "arcade" ? "arcade" : "the island";
    for (const b of document.querySelectorAll(`[data-scene="${scene}"] [data-action="leave"]`)) {
      const span = b.querySelector("span");
      if (span) span.textContent = ` to ${place}`;
      else b.textContent = `Back to ${place}`;
    }
  };
  // A scoreboard of faces in `list` (HALLOWEEN: the ghost hunt's hunters; Block Frenzy's live tally). `set(rows, count)`
  // shows the first `count` of `rows` (`cave` the Ooga whose face shows, `name`, `points`, `lead` for the leader); null
  // hides the list. A row with `cells` (more counts) is a table's: its name is written beside the face, the cells
  // follow the points, and `you` marks the visitor's own. The caller passes rows only when something on it changed.
  // Each place's face is painted again only when the Ooga in it changes. `clear` takes the rows away with the visit.
  const faceScores = (list) => {
    const pool = [];
    const set = (rows, count = 0) => {
      if (rows === null) { list.hidden = true; return; }
      list.hidden = false;
      while (pool.length < count) {
        const li = document.createElement("li"), canvas = document.createElement("canvas"), points = document.createElement("b");
        li.className = "ghost-score";
        canvas.setAttribute("aria-hidden", "true");
        li.append(canvas, points);
        pool.push({ li, canvas, points, cave: null, name: null, cells: [] });
      }
      for (let i = 0; i < pool.length; i++) {
        const r = pool[i];
        if (i >= count) { if (r.li.parentNode) r.li.remove(); continue; }
        const row = rows[i];
        if (!r.li.parentNode) list.append(r.li);
        if (r.cave !== row.cave) {
          r.cave = row.cave;
          if (row.cave) renderFaceIcon(r.canvas, row.cave, null, 68);
          else r.canvas.getContext("2d").clearRect(0, 0, r.canvas.width, r.canvas.height);
        }
        r.points.textContent = String(row.points);
        r.li.title = row.name;
        r.li.toggleAttribute("data-lead", !!row.lead);
        if (!row.cells) continue;
        if (!r.name) { r.name = document.createElement("span"); r.li.insertBefore(r.name, r.points); }
        r.name.textContent = row.name;
        r.li.toggleAttribute("data-you", !!row.you);
        for (let k = 0; k < row.cells.length; k++) {
          if (!r.cells[k]) r.li.append(r.cells[k] = document.createElement("i"));
          r.cells[k].textContent = String(row.cells[k]);
        }
      }
    };
    const clear = () => { for (const r of pool) r.li.remove(); pool.length = 0; };
    return { set, clear };
  };
  BL.hud = { tooltipFloor: 0, toastShown, chat: chatLine, clearChat, create, renderIcon, renderFaceIcon, renderBodyIcon, faceScores, signLettering, showAccount, openRecipe: showRecipe, showMic, showVoices, showLevels, setDonationStats, donationValueText, toast, offerReload, offerUpdate, holdRow, leaveTo, STATE_LABELS, statusFor, voiceWords };
})();
