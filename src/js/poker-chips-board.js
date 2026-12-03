// The chip leaderboard the banner's chips button opens in the Ember Den: the ten highest totals once the free chips
// each player was given are taken off (the Worker's /api/poker-chips), each beside their Ooga's face, with the visitor's
// own chips under them. Read as it opens and every REFRESH_MS while it stays open.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const WAIT_MS = 300, REFRESH_MS = 10000, FACE_PX = 96;
  const say = (n) => n.toLocaleString("en-US").replace("-", "−");
  // An Ooga's face is drawn once, on its own canvas, and kept while they are on the board.
  const faces = new Map();
  const nameOf = (login) => BL.net.characterOf(login)?.handle || login;
  const create = (hud) => {
    const dialog = document.querySelector('[data-poker="chips-board"]');
    const list = dialog.querySelector("ol"), status = dialog.querySelector('[role="status"]');
    const total = dialog.querySelector("output"), note = dialog.querySelector("small");
    let request = null, frame = 0, timer = 0, shown = "", own = null;
    const cell = (tag, text, kind = "") => { const n = document.createElement(tag); n.textContent = text; n.className = kind; return n; };
    // One face a frame, so the list is up at once.
    const paint = (missing) => {
      const next = missing.pop();
      if (!next) { frame = 0; return; }
      BL.hud.renderFaceIcon(next.canvas, BL.models.caveman(BL.contributors.traitsFor(next.name)), null, FACE_PX);
      faces.set(next.name, next.canvas);
      frame = requestAnimationFrame(() => paint(missing));
    };
    const show = (leaders) => {
      cancelAnimationFrame(frame);
      const me = BL.net.state.me?.login.toLowerCase(), missing = [];
      list.replaceChildren(...leaders.map((p, i) => {
        const row = document.createElement("li"), name = nameOf(p.login), n = p.balance;
        if (p.login.toLowerCase() === me) row.className = "yours";
        let face = faces.get(name);
        if (!face) { face = document.createElement("canvas"); face.setAttribute("aria-hidden", "true"); missing.unshift({ canvas: face, name }); }
        row.append(cell("span", String(i + 1)), face, cell("b", p.name), cell("strong", (n > 0 ? "+" : "") + say(n), n > 0 ? "up" : n < 0 ? "down" : ""));
        return row;
      }));
      for (const name of faces.keys()) if (!leaders.some((p) => nameOf(p.login) === name)) faces.delete(name);
      status.textContent = leaders.length ? "" : "Nobody has played yet.";
      paint(missing);
    };
    const fail = (words) => { list.replaceChildren(); shown = ""; status.textContent = words; };
    const showOwn = () => { const [chips, words] = own(); total.textContent = say(chips); note.textContent = words; };
    // A hidden page asks for nothing until it shows again.
    const again = (mine) => { timer = setTimeout(() => { showOwn(); if (document.hidden) again(mine); else read(mine); }, REFRESH_MS); };
    const read = async (mine) => {
      if (!BL.net.state.backend) return fail("The leaderboard isn't available here.");
      try {
        const r = await fetch("/api/poker-chips", { signal: mine.signal });
        if (!r.ok) throw new Error(String(r.status));
        const { leaders } = await r.json();
        if (request !== mine) return;
        const key = JSON.stringify(leaders);
        if (key !== shown) { show(leaders); shown = key; }
      } catch { if (request === mine && !shown) fail("The leaderboard can't be reached. Try again in a moment."); }
      // (the last list stands through a refresh that fails)
      if (request === mine) again(mine);
    };
    const stop = () => { if (request) request.abort(); request = null; clearTimeout(timer); cancelAnimationFrame(frame); frame = 0; };
    const close = () => dialog.close();
    const closed = () => { stop(); document.activeElement?.blur(); };
    const pressed = (e) => { if (e.target.closest("button")) close(); };
    dialog.addEventListener("close", closed); dialog.addEventListener("click", pressed);
    hud.dismissOutside(dialog, close);
    return {
      // `chips` answers the visitor's own chips and a line about them, "" for none. It opens with its list in it, unless that is slow.
      async open(chips) {
        if (dialog.open) return;
        stop();
        const mine = request = new AbortController();
        own = chips; showOwn(); shown = "";
        if (!list.children.length) status.textContent = "Counting chips…";
        await Promise.race([read(mine), new Promise((done) => setTimeout(done, WAIT_MS))]);
        if (request === mine && !dialog.open) { dialog.showModal(); dialog.focus(); }
      },
      dispose() { if (dialog.open) close(); stop(); list.replaceChildren(); dialog.removeEventListener("close", closed); dialog.removeEventListener("click", pressed); }
    };
  };
  BL.pokerChipsBoard = { create };
})();
