(() => {
  "use strict";
  const BL = window.BL, R = BL.blackjackRules;
  const create = (root, visit) => {
    const search = root.querySelector('[type="search"]'), together = root.querySelector('[type="checkbox"]');
    const host = root.querySelector("[data-bj-rows]"), empty = root.querySelector("[data-bj-empty]");
    const element = (tag, text) => { const el = document.createElement(tag); if (text) el.textContent = text; return el; };
    const rows = Array.from({ length: R.TABLES }, (_, i) => {
      const el = element("details"), title = element("summary"), label = element("b", "Blackjack " + (i+1));
      const note = element("small"), minimum = element("span");
      minimum.className = "bj-minimum";
      const map = element("ol"), dealer = element("div", "Dealer"), preview = element("p");
      map.className = "bj-seat-map"; map.setAttribute("aria-label", "Seats from left to right facing the dealer");
      dealer.className = "bj-map-dealer"; preview.className = "bj-seat-preview"; preview.setAttribute("aria-live","polite");
      const sit = element("button"), watch = element("button", "Watch table"), actions = element("div");
      actions.className = "bj-map-actions"; sit.type = watch.type = "button"; actions.append(sit,watch);
      const row = { el, note, minimum, map, dealer, preview, sit, chairs:[], state:null, mode:"", key:"", selected:-1, friend:0, filter:null };
      watch.addEventListener("click", () => visit(i, -1));
      sit.addEventListener("click", () => {
        if (row.selected >= 0 && !sit.disabled) visit(i, row.selected, { open:true, friend:row.friend, pair:together.checked });
      });
      for (let j = 0; j < R.SEATS; j++) {
        const li = element("li"), chair = element("button", String(j+1)); chair.type = "button";
        li.append(chair); map.append(li); row.chairs.push(chair);
        chair.addEventListener("click", () => { row.selected = j; row.friend = 0; paint(row); });
      }
      title.append(label,minimum,note); el.append(title,dealer,map,preview,actions); host.append(el);
      return row;
    });
    // Show the first seat map immediately when the waterfront directory opens.
    rows[0].el.open = true;
    const paint = row => {
      const query = search.value.trim().toLocaleLowerCase(), pair = together.checked;
      const filter = query + "|" + pair, fresh = filter !== row.filter;
      row.filter = filter;
      const { state, mode, chairs } = row, seats = state?.seats;
      if (!seats) {
        row.el.hidden = !!query || pair;
        row.note.textContent = mode === "loading" ? "Checking seats…" : "Seating unavailable";
        row.map.hidden = row.dealer.hidden = row.preview.hidden = row.sit.hidden = true;
        row.selected = -1; row.friend = 0; return;
      }
      const least = (state.rules || R.DEFAULTS).min + "-chip minimum";
      row.minimum.textContent = least + " · 3:2 · stands on 17 · no insurance";
      const matches = p => p && !p.bot && (!query || p.name.toLocaleLowerCase().includes(query) ||
        p.login && ("@"+p.login).toLocaleLowerCase().includes(query));
      const neighbor = j => [seats[j-1],seats[j+1]].find(matches);
      const eligible = j => !seats[j] && (!query || neighbor(j)) && R.fits(seats,j,0,pair);
      let open = 0, best = -1;
      for (let j = 0; j < seats.length; j++) {
        if (!seats[j]) open++;
        if (eligible(j) && (best < 0 || !neighbor(best) && neighbor(j))) best = j;
      }
      row.el.hidden = !!query && !seats.some(matches) || pair && best < 0;
      if (query && fresh && !row.el.hidden) row.el.open = true;
      const names = seats.filter(matches).map(p => p.name).join(", ");
      const phase = state.phase === "bets" ? "Open for bets" : state.phase === "result" ? "Between rounds" : "Hand in progress";
      row.note.textContent = [mode === "practice" ? "Practice" : "Live", open ? open + " open" : "Full", names, phase].filter(Boolean).join(" · ");
      if (fresh) row.selected = best;
      if (row.selected >= 0 && (!eligible(row.selected) || !fresh && row.friend && !R.fits(seats,row.selected,row.friend,pair))) row.selected = -1;
      const j = row.selected, friend = j >= 0 && neighbor(j);
      row.friend = friend?.person || 0;
      const beside = friend ? " beside " + friend.name + " (seat " + (seats.indexOf(friend)+1) + ")" : "";
      row.map.hidden = row.dealer.hidden = row.preview.hidden = false;
      row.preview.textContent = mode === "watch" ? "Spectating" : j >= 0 ? "Seat " + (j+1) + beside + " · " + least :
        query && best < 0 ? "No open seat beside this player." : best >= 0 ? "Choose an open seat." : "No open seats.";
      row.sit.hidden = mode === "watch"; row.sit.disabled = j < 0;
      row.sit.textContent = j < 0 ? "Choose a seat" : "Sit in seat " + (j+1);
      chairs.forEach((chair,k) => {
        const p = seats[k], matched = !!p && !!query && matches(p);
        const text = "Seat " + (k+1) + (p ? " · " + p.name + (p.bot ? " (bot)" : "") : " · Open");
        chair.disabled = mode === "watch" || !eligible(k);
        chair.dataset.state = p ? matched || p === friend ? "friend" : "taken" : k === j ? "selected" : "open";
        chair.title = text; chair.setAttribute("aria-label",text); chair.setAttribute("aria-pressed",String(k === j));
      });
    };
    const emptyState = () => { empty.hidden = rows.some(r => !r.el.hidden); };
    const all = () => { for (const r of rows) paint(r); emptyState(); };
    const update = (i,state,mode) => {
      const r = rows[i], key = JSON.stringify([mode,state?.phase,state?.rules?.min,state?.seats.map(p => p && [p.name,p.bot,p.person,p.login])]);
      if (key === r.key) return;
      if (!r.state?.seats && state?.seats) r.filter = null;
      r.state = state; r.mode = mode; paint(r); r.key = key; emptyState();
    };
    search.addEventListener("input", all); together.addEventListener("change", all);
    return { update, dispose() { search.removeEventListener("input",all); together.removeEventListener("change",all);
      host.replaceChildren(); search.value = ""; together.checked = false; } };
  };
  BL.blackjackDirectory = { create };
})();
