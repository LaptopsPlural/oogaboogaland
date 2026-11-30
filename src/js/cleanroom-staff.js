// The EntropyLab hall's staff: gorillas in the clean-room suit the island's lab gorillas wear, one to a bay, each
// working its bay's equipment the way that equipment is used. A member of staff follows its bay's own workflow (the
// pieces a station gives an `order`, in that order, ending at the console) with a piece of general kit between every
// two steps of it: it walks to the piece, stands where that piece is worked from, turns to it and uses it (`USES`, by
// the piece's `use`): both hands round a tank's hand wheel, an arm into an open freezer, bent over a microscope with
// its hands on the focus, a lever pulled down, a card dealt, a coin flicked and watched, a drawer drawn out, typing
// at a console. The piece answers as it would a visitor, quietly (`press(true)`: the wheel turns and the level moves,
// the door opens, the press comes down); at a bay's own machine the demonstration is the visitor's to run, so there a
// member only works it where it stands. Then it straightens up, looks the piece over a moment, and goes on. Its
// hands are empty between pieces: it carries nothing.
//
// Nobody stands in a visitor's way: an Ooga walks through them. And none gets stuck: each walks a lattice of its own
// bay's clear floor, laid once a visit (`CELL` m squares, each clear of everything for `BODY`), by the shortest way
// round what stands in the bay, its corners cut wherever the straight line is clear; its own body is counted slimmer
// than that (`SLIM`), so a turn cut a little wide never touches what the way was planned round; and a walk that is
// stopped short is planned again from where it stands before another piece is chosen. Nothing here allocates a
// frame: a walk is planned into the member's own arrays when it sets off.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const CM = BL.cleanroomModels, { BAYS } = CM.LAYOUT;
  const BODY = 0.5, SLIM = 0.38, CELL = 0.35, POINTS = 12, SPEAK_GAP = 7, NEAR = 10, LOOK = 1.4, PACE = 1.35;
  // Who works where, and what each says of its bay's tool when a visitor taps it: the bay's lesson in a sentence
  // (cleanroom-lessons.js).
  const POSTS = [
    ["seed", "Every word and the checksum are checked here. A valid phrase is not always the right one."],
    ["privkey", "A single key is not a seed. Secure entry limits the copies made while you type."],
    ["keys", "One seed gives many addresses. Keep what can spend apart from what is safe to share."],
    ["psbt", "Read a transaction before you sign it. The inspector never signs."],
    ["lightning", "Decode reads an invoice: who you would pay, how much, and until when. It never pays."],
    ["core", "This station checks a wallet file against itself. It runs no node."],
    ["bip85", "Same parent, same settings, same child. One backup covers many wallets."],
    ["vanity", "A vanity search makes no new key. It finds which passphrase gives your address."],
    ["entropy", "The lab makes nothing random for you. Bring dice, cards or coin flips."],
    ["multisig", "Two of three is the default. What this builds can watch and receive, never spend."],
    ["privacy", "One address to publish, and a fresh one on chain for every payment."],
    ["journal", "The journal lives only in the page's memory. End Session wipes it."]
  ];
  // The pose a member of staff works in: the chest's lean, the thighs' swing (the hips sink to keep the feet down),
  // each arm's raise from hanging (a quarter turn points it ahead) and its swing out, each elbow's bend (negative
  // brings the forearm up ahead), and the head's nod (down positive) and turn.
  const Z = { pitch: 0, legs: 0, ra: 0, rz: 0, la: 0, lz: 0, br: 0, bl: 0, hx: 0, hy: 0 };
  const s = Math.sin, c = Math.cos, up = (v) => Math.max(0, v);
  // How each use goes: [seconds, the pose at time t, what may be said after].
  const USES = {
    type: [5, (t) => { Z.pitch = 0.16; Z.ra = 0.5 + s(t * 10) * 0.04; Z.la = 0.5 + s(t * 10 + 1.7) * 0.04; Z.br = Z.bl = -1.3; Z.hx = 0.28; Z.hy = s(t * 0.7) * 0.1; }, "Logged."],
    wheel: [3.6, (t) => { Z.pitch = 0.45; Z.legs = -0.3; Z.ra = 0.9 + s(t * 4) * 0.22; Z.la = 0.9 - s(t * 4) * 0.22; Z.br = -0.7 + c(t * 4) * 0.22; Z.bl = -0.7 - c(t * 4) * 0.22; Z.hx = 0.4; }, "Level steady."],
    stir: [5.5, (t) => { const k = (t * 1.2) % 1; Z.pitch = 0.08; Z.ra = 1.65 + (k < 0.2 ? s(k / 0.2 * Math.PI) * 0.2 : 0); Z.br = -0.45; Z.la = 0.2; Z.hx = -0.28; Z.hy = s(t * 0.8) * 0.2; }, "Thirty-seven degrees."],
    door: [3.6, (t) => { const k = Math.min(1, t / 0.6); Z.pitch = 0.12 + 0.24 * k; Z.ra = 1.4 * k + s(t * 3) * 0.1 * k; Z.br = -0.25; Z.la = 0.35; Z.bl = -0.9; Z.hx = 0.18; Z.hy = s(t * 1.7) * 0.18; }, "All in their places."],
    lid: [3.6, (t) => { const k = s(Math.min(1, t / 2.6) * Math.PI); Z.pitch = 0.32 - k * 0.12; Z.ra = Z.la = 0.95 + k * 0.5; Z.br = Z.bl = -0.6; Z.lz = 0.12; Z.rz = -0.12; Z.hx = 0.36; }, "Topped up."],
    toss: [2.8, (t) => { const k = up(s(t * 2.4)); Z.pitch = 0.3; Z.ra = 0.6 + k * 1.0; Z.br = -0.5 - k * 0.4; Z.la = 0.3; Z.hx = 0.4; }, "Sealed."],
    peer: [4.8, (t) => { Z.pitch = 0.62; Z.legs = -0.14; Z.ra = Z.la = 0.9; Z.br = -1.3 + s(t * 3) * 0.07; Z.bl = -1.3; Z.hx = 0.55; }, "Looks clean."],
    place: [3.4, (t) => { Z.pitch = 0.25; Z.ra = 1.1 + s(t * 1.5) * 0.22; Z.br = -0.9; Z.la = 0.3; Z.hx = 0.36; }, "Tared."],
    pick: [3.4, (t) => { Z.pitch = 0.28; Z.ra = 1.2 + s(t * 3.2) * 0.18; Z.la = 1.2 - s(t * 3.2) * 0.18; Z.br = Z.bl = -0.9; Z.rz = Z.lz = s(t * 1.6) * 0.25; Z.hx = 0.35; Z.hy = s(t * 1.6) * 0.15; }, "Every one in its place."],
    push: [3.2, (t) => { Z.pitch = 0.36; Z.legs = -0.12; Z.ra = Z.la = 1.05 + s(t * 2.6) * 0.12; Z.br = Z.bl = -0.5; Z.hx = 0.15; }, "Back on its marks."],
    gauge: [3.2, (t) => { Z.pitch = 0.1; Z.ra = 1.5; Z.br = -0.4 + s(t * 2) * 0.08; Z.la = 0.25; Z.hx = -0.05; Z.hy = 0.15; }, "Plenty left."],
    spray: [3, (t) => { const back = t > 0.9 ? Math.min(1, (t - 0.9) / 0.3) : 0; Z.pitch = 0.22 - back * 0.3; Z.ra = 1.0; Z.br = -0.8; Z.la = back * 1.2; Z.bl = -1.2 * back; Z.hx = 0.3; }, "Tested."],
    // (bent to a book on a bench: the left hand holding the page, the right writing across it)
    note: [3.4, (t) => { Z.pitch = 0.4; Z.legs = -0.08; Z.la = 0.75; Z.bl = -0.55; Z.lz = -0.1; Z.ra = 0.8 + s(t * 1.3) * 0.06; Z.br = -0.6 + s(t * 9) * 0.05; Z.rz = 0.12 + s(t * 1.3) * 0.1; Z.hx = 0.5; Z.hy = s(t * 1.3) * 0.08; }, "Noted."],
    // A station's own machines.
    pull: [3.4, (t) => { const k = (c(t * 2.6) + 1) / 2; Z.pitch = 0.15 + (1 - k) * 0.2; Z.ra = 0.95 + k * 1.2; Z.br = -0.35; Z.la = 0.3; Z.hx = 0.25 - k * 0.3; }, "Stamped."],
    deal: [3.4, (t) => { Z.pitch = 0.3; Z.ra = 1.15 + up(s(t * 6)) * 0.25; Z.br = -1.0; Z.rz = -s(t * 6) * 0.2; Z.la = 1.1; Z.bl = -1.1; Z.hx = 0.4; }, "Shuffled."],
    flip: [3.2, (t) => { const k = up(s(t * 2.8)); Z.pitch = 0.12; Z.ra = 0.85 + k * 0.95; Z.br = -1.1 + k * 0.7; Z.la = 0.3; Z.hx = 0.25 - k * 0.65; }, "Heads."],
    crank: [3.8, (t) => { Z.pitch = 0.22; Z.ra = 1.2 + s(t * 5) * 0.3; Z.br = -0.8 + c(t * 5) * 0.3; Z.la = 0.9; Z.bl = -0.9; Z.hx = 0.2; }, "A fair draw."],
    dial: [3.6, (t) => { Z.pitch = 0.32; Z.ra = 1.25; Z.br = -0.9; Z.rz = s(t * 4) * 0.14; Z.la = 0.4; Z.hx = 0.32; }, "Locked away."],
    feed: [3.4, (t) => { const k = up(s(t * 2.2)); Z.pitch = 0.2 + k * 0.12; Z.ra = 1.25 + k * 0.25; Z.la = 1.0; Z.br = Z.bl = -0.75; Z.hx = 0.25; }, "Through."],
    weigh: [3.8, (t) => { const k = s(t * 1.6); Z.pitch = 0.25; Z.ra = 1.15 + up(k) * 0.25; Z.la = 1.15 + up(-k) * 0.25; Z.br = Z.bl = -0.85; Z.hx = 0.34; Z.hy = k * 0.2; }, "It balances."],
    switch: [3, (t) => { const back = t > 0.85 ? Math.min(1, (t - 0.85) / 0.2) : 0; Z.pitch = 0.1 - back * 0.3; Z.ra = 1.9 - back * 0.4; Z.br = -0.3 - back * 1.0; Z.la = back * 1.5; Z.bl = -1.3 * back; Z.hx = -0.15 - back * 0.1; }, "Whoa."],
    turn: [3.2, (t) => { Z.pitch = 0.24; Z.ra = 1.25 + s(t * 3.4) * 0.2; Z.la = 1.25 - s(t * 3.4) * 0.2; Z.br = -0.85 - c(t * 3.4) * 0.2; Z.bl = -0.85 + c(t * 3.4) * 0.2; Z.hx = 0.3; }, "Turned."],
    drawer: [3.4, (t) => { const k = up(s(t * 1.9)); Z.pitch = 0.34 - k * 0.14; Z.ra = 1.2; Z.br = -0.3 - k * 0.9; Z.la = 0.4; Z.hx = 0.34; }, "Filed."],
    wipe: [3.4, (t) => { Z.pitch = 0.1; Z.ra = 1.9; Z.br = -0.25; Z.rz = s(t * 4) * 0.5; Z.la = 0.25; Z.hx = -0.12; Z.hy = s(t * 4) * 0.12; }, "Wiped."]
  };
  // The use each kind of kit piece asks for.
  const KIND = { tank: "wheel", bioreactor: "stir", freezer: "door", incubator: "door", cabinet: "door", dewar: "lid", drum: "toss", scope: "peer", balance: "place", tubes: "pick", bottles: "pick", flask: "pick", shaker: "pick",
    cart: "push", gases: "gauge", safety: "spray" };
  const useOf = (name) => USES[name] ? name : KIND[name] || "note";
  const mix = (a, b, k) => a + (b - a) * k;

  /** A visit's staff: `list` (each `{ agent, bay, id, phase, job, done, replans, dropped }`), `update(dt, ear)`, `poke(i)`, `liveGeometry(set)`, `dispose()`. */
  const create = ({ root, stations, input, targets, lessons, fx }) => {
    const list = [];
    let quiet = 2;
    const hire = (id, line) => {
      const bay = BAYS.find((b) => b.id === id);
      if (!bay || !stations.furnished.includes(id)) return;
      // The bay's lattice: which squares are clear floor, and which of those can be walked to from before its console.
      const cols = Math.ceil(2 * bay.hw / CELL), rows = Math.ceil(2 * bay.hd / CELL), n = cols * rows, x0 = bay.x - bay.hw + CELL / 2, z0 = bay.z - bay.hd + CELL / 2;
      const G = { free: new Uint8Array(n), prev: new Int16Array(n), queue: new Int16Array(n), mark: new Uint16Array(n), stamp: 0 };
      const cx = (cell) => x0 + (cell % cols) * CELL, cz = (cell) => z0 + Math.floor(cell / cols) * CELL;
      for (let cell = 0; cell < n; cell++) G.free[cell] = stations.clear(cx(cell), cz(cell), BODY) ? 1 : 0;
      const cellAt = (x, z) => {
        const i = Math.round((x - x0) / CELL), j = Math.round((z - z0) / CELL);
        if (i >= 0 && j >= 0 && i < cols && j < rows && G.free[j * cols + i]) return j * cols + i;
        // Not on a clear square itself: the nearest clear one beside it.
        let best = -1, most = 1.4;
        for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= cols || b >= rows || !G.free[b * cols + a]) continue;
          const d = Math.hypot(x0 + a * CELL - x, z0 + b * CELL - z);
          if (d < most) { most = d; best = b * cols + a; }
        }
        return best;
      };
      // The squares that can be reached from `from`, each remembering the one it was reached by.
      const flood = (from, to) => {
        const Q = G.queue, stamp = ++G.stamp;
        let head = 0, tail = 0;
        Q[tail++] = from; G.mark[from] = stamp; G.prev[from] = -1;
        while (head < tail) {
          const cell = Q[head++];
          if (cell === to) return true;
          const i = cell % cols, j = (cell - i) / cols;
          for (let k = 0; k < 8; k++) {
            const di = k < 4 ? (k === 0) - (k === 1) : k < 6 ? 1 : -1, dj = k < 4 ? (k === 2) - (k === 3) : k % 2 ? 1 : -1, a = i + di, b = j + dj;
            if (a < 0 || b < 0 || a >= cols || b >= rows) continue;
            const o = b * cols + a;
            if (!G.free[o] || G.mark[o] === stamp) continue;
            // A corner is cut only between two clear squares.
            if (k >= 4 && !(G.free[j * cols + a] && G.free[b * cols + i])) continue;
            G.mark[o] = stamp; G.prev[o] = cell; Q[tail++] = o;
          }
        }
        return to < 0;
      };
      const main = stations.mainOf(id, bay.x, bay.z), home = main ? cellAt(main.x, main.z) : -1;
      if (home < 0) return;
      flood(home, -1);
      // What it works: every piece of its bay it can walk to, and the bay's consoles and posts. The pieces its
      // station puts in order are its workflow (`flow`), ended at the console; the rest is general kit (`rest`).
      const jobs = [], job = (spot, x, z, use, item, order) => { const cell = cellAt(x, z); if (cell >= 0 && G.mark[cell] === G.stamp && Math.hypot(cx(cell) - x, cz(cell) - z) < 0.6) jobs.push({ x, z, cell, face: spot.face, y: spot.y, use: useOf(use), item, order, line: item && item.line || null }); };
      for (const spot of stations.spots) if (spot.id === id && !spot.learn) job(spot, spot.x, spot.z, spot.use || "type", null, spot.order === undefined ? 90 : spot.order);
      for (const it of stations.items) if (it.id === id && it.stand && !it.seat) job(it, it.sx, it.sz, it.use, it, it.order === undefined ? (it.demo ? 50 : -1) : it.order);
      if (!jobs.length) return;
      const flow = jobs.filter((j) => j.order >= 0).sort((a, b) => a.order - b.order), rest = jobs.filter((j) => j.order < 0);
      const first = flow[0] || jobs[0];
      // Its own body is slimmer than the breadth its ways are planned for, so a turn cut wide touches nothing.
      const walkable = (fx0, fz0, nx, nz) => Math.abs(nx - bay.x) < bay.hw + 0.3 && Math.abs(nz - bay.z) < bay.hd + 0.3 && CM.supportAt(nx, nz, 0) === 0 && CM.clearAt(nx, nz, 0, SLIM, fx0, fz0);
      const agent = BL.agent.create({ groundAt: () => 0, walkable, form: "ape", x: first.x, z: first.z, heading: first.face, scale: 0.86 });
      if (agent.wear.fitted) agent.wear.outfit("lab");
      BL.scene.addChild(root, agent.root);
      // One owner for every mesh of its body, so a tap anywhere on it is a tap on that member of staff.
      const owner = { kind: "staff", at: list.length, tip: `EntropyLab staff · ${lessons[id].name} · tap to ask` };
      const pickable = (node) => { if (node.geometry) { input.add(node, owner); targets.push(node); } for (const child of node.children) pickable(child); };
      if (agent.body) { for (const rig of agent.body.rigs) pickable(rig); agent.body.onRig = pickable; }
      else for (const name of ["torso", "head", "armR", "armL", "legR", "legL"]) pickable(agent.parts[name]);
      // A walk's waypoints: an array for each count of them, so a route is never made anew.
      const routes = [null];
      for (let k = 1; k <= POINTS; k++) { const r = []; for (let i = 0; i < k; i++) r.push({ x: 0, z: 0 }); routes.push(r); }
      list.push({ agent, bay, id, line, G, jobs, flow, rest, routes, cx, cz, cellAt, flood, path: new Int16Array(n), job: first, last: null, aside: null, phase: "work", t: 0, dur: 2 + Math.random() * 3, pressed: true, again: 0, blend: 0, done: 0,
        stuck: 0, ax: first.x, az: first.z, said: false, at: 1, turn: 0, tries: 0, replans: 0, dropped: 0 });
    };
    for (const [id, line] of POSTS) hire(id, line);

    // Whether the straight line between two points is clear floor all the way, for the breadth ways are planned for.
    const straight = (ax, az, bx, bz) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.18));
      for (let i = 1; i < steps; i++) if (!stations.clear(ax + (bx - ax) * i / steps, az + (bz - az) * i / steps, BODY)) return false;
      return true;
    };
    // Sets g walking to its job by the shortest way over its bay's lattice, corners cut where the line is clear.
    const route = (g) => {
      const p = g.agent.root.position, from = g.cellAt(p.x, p.z), to = g.job.cell;
      if (from < 0 || !g.flood(from, to)) return false;
      // The squares from the job back to where it stands, then pulled straight from this end.
      let count = 0;
      for (let cell = to; cell !== from && cell >= 0; cell = g.G.prev[cell]) g.path[count++] = cell;
      let n = 0, hx = p.x, hz = p.z, i = count - 1;
      const pts = g.routes[POINTS];
      // (off its lattice, as after a turn cut wide: first onto the square it is nearest)
      if (Math.hypot(g.cx(from) - p.x, g.cz(from) - p.z) > 0.2 && !(count && straight(p.x, p.z, g.cx(g.path[count - 1]), g.cz(g.path[count - 1])))) { pts[n].x = hx = g.cx(from); pts[n].z = hz = g.cz(from); n++; }
      while (i >= 0 && n < POINTS - 1) {
        // The furthest square along the way that can be walked straight to from here.
        let k = 0;
        while (k < i && !straight(hx, hz, g.cx(g.path[k]), g.cz(g.path[k]))) k++;
        hx = g.cx(g.path[k]); hz = g.cz(g.path[k]);
        pts[n].x = hx; pts[n].z = hz; n++;
        i = k - 1;
      }
      // The last step is onto the spot itself.
      pts[n].x = g.job.x; pts[n].z = g.job.z; n++;
      const out = g.routes[n];
      for (let k = 0; k < n; k++) { out[k].x = pts[k].x; out[k].z = pts[k].z; }
      g.agent.walk(out, false);
      // Upright all the way: a gallop's walk is never re-rolled, and the gait is set upright over it.
      g.agent.setGait("gallop"); g.agent.setGait("upright");
      g.stuck = 0; g.ax = p.x; g.az = p.z;
      return true;
    };
    // The next piece: its bay's workflow in order, and after every two steps of it the piece of general kit nearest
    // where it stands (never the one it went to the time before).
    const nearest = (g) => {
      const p = g.agent.root.position;
      let best = null, most = Infinity;
      for (let i = 0; i < g.rest.length; i++) { const j = g.rest[i], d = Math.hypot(j.x - p.x, j.z - p.z); if (j !== g.aside && j !== g.job && d < most) { most = d; best = j; } }
      return best || g.rest[0];
    };
    const next = (g) => {
      g.last = g.job; g.tries = 0;
      for (let k = 0; k < 8; k++) {
        const general = g.rest.length && (!g.flow.length || g.turn % 3 === 2), j = general ? k ? g.rest[Math.floor(Math.random() * g.rest.length)] : nearest(g) : g.flow[g.at++ % g.flow.length];
        if (general) g.aside = j;
        g.turn++;
        if (j === g.last && g.jobs.length > 1 || j.item && j.item.busy()) continue;
        g.job = j;
        if (!route(g)) continue;
        g.phase = "walk"; g.t = 0;
        return;
      }
      g.job = g.last; g.phase = "wait"; g.t = 0; g.dur = 1 + Math.random() * 1.5;
    };
    const arrive = (g) => {
      const p = g.agent.root.position;
      g.agent.place(p.x, p.z, g.agent.heading);
      g.phase = "work"; g.t = 0; g.dur = USES[g.job.use][0] * PACE * (0.9 + Math.random() * 0.35); g.pressed = false; g.again = 0; g.said = false;
    };
    // Stopped short of its piece: the way planned again from where it stands, three times before another is chosen.
    const again = (g) => { if (g.tries++ < 3 && route(g)) { g.replans++; return; } g.dropped++; next(g); };

    const update = (dt, ear) => {
      quiet = Math.max(0, quiet - dt);
      for (let i = 0; i < list.length; i++) {
        const g = list[i], a = g.agent, p = a.root.position, use = USES[g.job.use];
        g.t += dt;
        if (g.phase === "walk") { if (a.walking && !a.beating) a.setGait("upright"); }
        else if (!a.beating) {
          // Standing: turned to its work, and up on its feet.
          const turn = Math.atan2(Math.sin(g.job.face - a.heading), Math.cos(g.job.face - a.heading));
          if (Math.abs(turn) > 0.004) a.place(p.x, p.z, a.heading + turn * (1 - Math.exp(-7 * dt)));
          a.setGait(g.phase === "wait" ? "upright" : "beat");
        }
        a.update(dt);
        if (g.phase === "walk") {
          // Stuck is time since it last got 0.25 m on.
          if ((p.x - g.ax) * (p.x - g.ax) + (p.z - g.az) * (p.z - g.az) > 0.0625) { g.ax = p.x; g.az = p.z; g.stuck = 0; } else g.stuck += dt;
          const off = Math.hypot(p.x - g.job.x, p.z - g.job.z);
          if (!a.beating && !a.walking) { if (off < 0.6) arrive(g); else again(g); }
          else if (g.stuck > 1.2) { if (off < 0.6) arrive(g); else again(g); }
        } else if (g.phase === "work") {
          // Its hands are on the piece before the piece answers; a machine it can work again it does, for as long as
          // there is time to see the working through.
          const it = g.job.item;
          if (it && g.t > 0.7 && !a.beating) {
            if (!g.pressed) { g.pressed = true; g.again = g.t + Math.max(0.8, it.secs); it.press(true); }
            else if (it.repeat && g.t > g.again && !it.busy() && g.dur - g.t > it.secs + 0.6) { g.again = g.t + Math.max(0.8, it.secs); it.press(true); }
          } else if (!it) g.pressed = true;
          if (g.t >= g.dur) { g.phase = "look"; g.t = 0; g.done++; }
        } else if (g.phase === "look") {
          if (!g.said && g.t > 0.5) {
            g.said = true;
            if (quiet <= 0 && ear && Math.random() < 0.4 && Math.hypot(p.x - ear.x, p.z - ear.z) < NEAR) { quiet = SPEAK_GAP; fx.sayAt(p.x, p.y + 2, p.z, g.job.line || use[2], 2.2); }
          }
          if (g.t >= LOOK) next(g);
        } else if (g.t >= g.dur) next(g);
        // The pose, laid over its own by how far into its work it is: the use's own, then stood up straight with a
        // nod at what it did.
        const working = (g.phase === "work" || g.phase === "look") && !a.beating;
        g.blend += ((working ? 1 : 0) - g.blend) * Math.min(1, dt * 7);
        const P = a.parts, k = g.blend;
        if (k > 0.001) {
          Z.pitch = 0.1; Z.legs = 0; Z.ra = Z.la = 0.15; Z.rz = Z.lz = Z.br = Z.bl = 0; Z.hx = 0.05; Z.hy = 0;
          if (g.phase === "look") Z.hx = 0.16 + s(g.t * 4) * 0.06; else use[1](g.t);
          const pitch = a.chest.rotation.x = mix(a.chest.rotation.x, Z.pitch, k);
          P.legR.rotation.x = mix(P.legR.rotation.x, Z.legs, k); P.legL.rotation.x = mix(P.legL.rotation.x, Z.legs, k);
          a.hips.position.y -= a.hips.position.y * (1 - Math.cos(Z.legs)) * k;
          P.armR.rotation.x = mix(P.armR.rotation.x, -pitch - Z.ra, k); P.armL.rotation.x = mix(P.armL.rotation.x, -pitch - Z.la, k);
          P.armR.rotation.z = mix(P.armR.rotation.z, Z.rz, k); P.armL.rotation.z = mix(P.armL.rotation.z, Z.lz, k);
          P.head.rotation.x = mix(P.head.rotation.x, -pitch + Z.hx, k);
        }
        P.head.rotation.y = k > 0.001 ? Z.hy * k : 0;
        a.wear.bend("R", k > 0.001 ? Z.br * k : 0); a.wear.bend("L", k > 0.001 ? Z.bl * k : 0);
      }
    };
    // A tap on a member of staff: it beats its chest and says its bay's lesson in a sentence.
    const poke = (i) => { const g = list[i]; if (!g) return; g.agent.poke(); fx.say(g.agent, g.line, 4.6); };
    const liveGeometry = (set) => { for (const g of list) g.agent.liveGeometry(set); };
    const dispose = () => { for (const g of list) g.agent.dispose(); list.length = 0; };
    return { list, update, poke, liveGeometry, dispose };
  };
  BL.cleanroomStaff = { create, POSTS, USES, BODY };
})();
