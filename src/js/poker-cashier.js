// The Ember Den's cashier: a clanker in the dealers' suit behind the cage's counter, its hands by the teller's gap, who
// turns to whoever comes near and pushes a stack of chips across when the scene tops a visitor up (scene-poker.js; the
// chips themselves are the server's to give, or this browser's). One a room, built with it (poker-models.js `build`).
(() => {
  "use strict";
  const BL = window.BL, M = BL.models;
  // The counter's top, and from the clerk's own frame (+z out to the room, the root's origin its feet) where the stack
  // starts and ends. PAY: s the push takes, HOLD it then lies there.
  const TOP = 0.97, NEAR = 0.42, FAR = 1.0, PAY = 1.1, HOLD = 1.6, WATCH = 7;
  // Where a visitor stands to be served is `reach` of the window, outside the counter.
  const REACH = 1.5;
  // What is pushed across is the tables' own chips, worth exactly what is given: a column of each colour, the colours a
  // seat's stack of that many stands in (poker-chips.js `spread`), MOST chips at the very most.
  const MOST = M.cached(() => {
    const C = BL.pokerChips, out = new Int32Array(C.DENOMS.length);
    let most = 0;
    for (let v = 1; v <= BL.pokerRules.BUY_IN; v++) { let n = 0; C.spread(v, out); for (let d = 0; d < out.length; d++) n += out[d]; most = Math.max(most, n); }
    return most;
  });
  // What fills the booth behind the clerk and the grille, in the clerk's own frame (x to a visitor's right, its back wall
  // at z BACK): shelves of the tables' own colours of chips, deposit boxes under the hall's camera screens, the vault's
  // door, and a worktop either side with a note counter, banded notes, chip trays and a banker's lamp. `lite` is Canvas 2D's.
  const BACK = -0.7, STEEL = "#8f979e", DARK = "#3c4248", BRASS = "#c9973f", WALNUT = "#4a2e1d", GLOW = "#ffe2a8";
  const furnish = lite => {
    const parts = [], rgb = BL.math.hexToRgb, at = (w, h, d, color, x, y, z, emissive = 0) => parts.push(M.box({ w, h, d, color, emissive, offset: { x, y, z } }));
    const round = (r, d, color, x, y, z, segments, emissive = 0) => parts.push(M.moved(M.turnedX(M.lathe({ segments, profile: [[r, 0], [r, d], [0, d]], color, emissive }), Math.PI / 2), x, y, z));
    // A column of `n` chips `r` round, each turned a little on the last so its edge spots stagger; lying along z with `down`.
    const CHIP = 0.024, column = (r, n, d, x, y, z, down) => {
      const profile = [[r, 0]], sides = lite ? 6 : 12;
      for (let k = 1; k <= (lite ? 1 : n); k++) { const top = lite ? n * CHIP : k * CHIP; profile.push([r, top - 0.003], [r * 0.95, top]); if (k < n && !lite) profile.push([r, top + 0.001]); }
      profile.push([0, n * CHIP]);
      const geo = M.lathe({ segments: sides, profile, color: BL.pokerChips.COLORS[d], emissive: 0.1 }), pale = rgb(d === 7 ? "#e6b53c" : d ? "#f1eadc" : "#3a5ea8");
      if (!lite) for (const f of geo.faces) {
        let cx = 0, cy = 0, cz = 0, low = 1, high = 0;
        for (const i of f.i) { const v = geo.verts[i * 3 + 1]; cx += geo.verts[i * 3]; cy += v / f.i.length; cz += geo.verts[i * 3 + 2]; low = Math.min(low, v); high = Math.max(high, v); }
        const at = Math.floor((Math.atan2(cz, cx) / Math.PI + 1) * 6), k = Math.floor(cy / CHIP);
        if (high - low > 0.01 && (at + k * 7 % 5) % 4 === 0) f.color = pale;
      }
      parts.push(M.moved(down ? M.turnedX(geo, Math.PI / 2) : geo, x, y, z));
    };
    // The chip shelves, on the left.
    at(1.4, 2.48, 0.05, "#6b4a2e", -1.6, 1.25, BACK + 0.028, 0.1);
    for (const x of [-2.31, -0.89]) at(0.05, 2.5, 0.24, WALNUT, x, 1.25, BACK + 0.12);
    for (let row = 0; row < 4; row++) {
      const y = 0.98 + row * 0.385;
      at(1.37, 0.03, 0.22, WALNUT, -1.6, y, BACK + 0.16); at(1.37, 0.034, 0.015, BRASS, -1.6, y, BACK + 0.278);
      if (row < 3 || !lite) at(1.3, 0.012, 0.03, GLOW, -1.6, y + 0.35, BACK + 0.07, 0.9);
      for (let k = 0; k < 10; k += lite ? 2 : 1) column(0.06, 8 + (k * 3 + row * 5) % 4, (3 - row) * 2 + (k > 4 ? 1 : 0), -2.185 + k * 0.13, y + 0.015, BACK + 0.2);
    }
    // Deposit boxes behind the clerk, each with its lock, and the cameras' screens over them.
    at(1.66, 2.1, 0.05, DARK, 0, 1.05, BACK + 0.025);
    for (let c = 0; c < 6; c++) for (let r = 0; r < 5; r++) {
      const x = -0.685 + c * 0.274, y = 1.02 + r * 0.22;
      at(0.256, 0.2, 0.03, STEEL, x, y, BACK + 0.065);
      if (!lite) { at(0.03, 0.045, 0.012, BRASS, x - 0.07, y, BACK + 0.086); at(0.07, 0.018, 0.012, "#e8e3d4", x + 0.05, y + 0.05, BACK + 0.086); }
    }
    for (let k = -1; k <= 1; k++) {
      const x = k * 0.54;
      at(0.5, 0.34, 0.07, "#15181b", x, 2.36, BACK + 0.06); at(0.45, 0.285, 0.01, "#12313a", x, 2.36, BACK + 0.1, 0.55);
      // A camera's picture: a table from over it, with whoever sits there.
      if (!lite) {
        at(0.26, 0.11, 0.006, "#2f8a5a", x, 2.34, BACK + 0.108, 0.6);
        for (let s = 0; s < 4; s++) at(0.035, 0.035, 0.006, s === k + 1 ? "#f0c060" : "#a8c8cf", x - 0.12 + s * 0.08, 2.34 + (s % 2 ? 0.085 : -0.085), BACK + 0.108, 0.6);
        at(0.02, 0.02, 0.006, "#ff5340", x + 0.195, 2.47, BACK + 0.108, 0.9);
      }
    }
    // The vault's door, on the right: a steel frame, the round door with its bolts, and a brass wheel over a dial.
    const V = 1.6, H = 1.72, n = lite ? 10 : 32;
    at(1.46, 2.5, 0.06, DARK, V, 1.25, BACK + 0.03);
    round(0.69, 0.06, "#5c646b", V, H, BACK + 0.06, n); round(0.62, 0.06, STEEL, V, H, BACK + 0.12, n); round(0.47, 0.03, "#a9b1b7", V, H, BACK + 0.18, n);
    for (let k = 0; k < (lite ? 6 : 12); k++) { const a = k / (lite ? 6 : 12) * Math.PI * 2; round(0.032, 0.025, BRASS, V + Math.cos(a) * 0.545, H + Math.sin(a) * 0.545, BACK + 0.18, 8); }
    for (const y of [H - 0.36, H + 0.36]) at(0.16, 0.2, 0.12, "#5c646b", V + 0.64, y, BACK + 0.14);
    for (let k = 0; k < 3; k++) parts.push(M.moved(M.turnedZ(M.box({ w: 0.56, h: 0.035, d: 0.035, color: BRASS, emissive: 0.1 }), k * Math.PI / 3), V, H, BACK + 0.27));
    round(0.09, 0.1, BRASS, V, H, BACK + 0.21, lite ? 8 : 20, 0.1);
    if (!lite) {
      const rim = M.turnedX(M.ring({ r: 0.25, thickness: 0.02, segments: 28, color: BRASS, emissive: 0.1 }), Math.PI / 2);
      parts.push(M.moved(rim, V, H, BACK + 0.27));
    }
    // A worktop either side of the clerk, under the counter's edge.
    for (const s of [-1, 1]) { at(1.5, 0.04, 0.42, WALNUT, s * 1.63, 0.87, 0.36); at(1.5, 0.85, 0.04, "#33211a", s * 1.63, 0.425, 0.17); }
    // Left: trays of chips on edge, and a banker's lamp.
    for (let k = 0; k < 2; k++) {
      const x = -1.02 - k * 0.5;
      at(0.44, 0.03, 0.34, "#22282c", x, 0.905, 0.37);
      for (let c = 0; c < 4; c++) column(0.048, 12, k * 4 + c, x - 0.156 + c * 0.104, 0.965, 0.22, true);
    }
    parts.push(M.moved(M.lathe({ segments: lite ? 6 : 16, profile: [[0.085, 0], [0.085, 0.02], [0.016, 0.035], [0.016, 0.3], [0, 0.3]], color: BRASS }), -2.08, 0.89, 0.36));
    at(0.34, 0.075, 0.13, "#1f7a4d", -2.08, 1.225, 0.36, 0.35); at(0.3, 0.012, 0.1, GLOW, -2.08, 1.181, 0.36, 1);
    // Right: the note counter with notes in its hopper, and banded notes stacked beside it.
    at(0.36, 0.2, 0.26, "#d5d2c8", 1.08, 0.99, 0.36); at(0.36, 0.14, 0.1, "#3a4046", 1.08, 1.16, 0.28);
    parts.push(M.moved(M.turnedX(M.box({ w: 0.24, h: 0.05, d: 0.15, color: "#7fae86" }), -0.5), 1.08, 1.13, 0.4));
    at(0.16, 0.06, 0.012, "#16090a", 1.08, 1.02, 0.494); if (!lite) for (let k = 0; k < 3; k++) at(0.022, 0.036, 0.006, "#ff5a3c", 1.04 + k * 0.04, 1.02, 0.503, 1);
    for (let k = 0; k < 3; k++) for (let y = 0; y < 4 - k; y++) {
      const x = 1.48 + k * 0.28, up = 0.92 + y * 0.062;
      at(0.23, 0.055, 0.12, y % 2 ? "#86b58c" : "#78a880", x, up, 0.42); at(0.05, 0.058, 0.124, "#f2e6c8", x, up, 0.42);
    }
    // The window: brass posts and a low tray for what is passed across, a bell beside it, and the light over it all.
    for (const s of [-1, 1]) at(0.05, 1.65, 0.05, BRASS, s * 0.5, 1.775, 0.9);
    at(0.62, 0.012, 0.36, "#8d6a2c", 0, 0.957, 0.88);
    parts.push(M.moved(M.lathe({ segments: lite ? 6 : 16, profile: [[0.07, 0], [0.07, 0.015], [0.06, 0.02], [0.052, 0.045], [0.03, 0.065], [0.01, 0.07], [0.01, 0.085], [0, 0.085]], color: "#e6b53c" }), 0.78, 0.95, 1.04));
    for (const s of [-1, 1]) at(2.2, 0.025, 0.1, GLOW, s * 1.2, 2.585, 0.35, 1);
    const geo = M.merge(...parts);
    geo.castShadow = false;
    return BL.pokerMarble.staticMesh(geo);
  };
  const INSIDE = { full: M.cached(() => furnish(false)), lite: M.cached(() => furnish(true)) };
  const create = ({ cage, dress, scale, lite }) => {
    const S = BL.scene, root = S.createNode(), hand = new Float64Array(6);
    // Behind the counter, facing the room along -x.
    root.position.x = cage.x + 0.2; root.position.z = cage.z; root.rotation.y = -Math.PI / 2;
    const agent = BL.agent.create({ groundAt: () => 0, x: 0, z: 0, managed: true, scale });
    agent.poseManaged(1, 0, 0, 0, 0, 0, false, true);
    if (agent.wear.fitted) agent.wear.outfit("poker");
    else { S.addChild(agent.parts.torso, S.createNode({ geometry: dress.jacket })); for (const arm of [agent.parts.armR, agent.parts.armL]) S.addChild(arm, S.createNode({ geometry: dress.sleeve }), S.createNode({ geometry: dress.cuff })); }
    BL.pokerHoliday.santa(agent);
    const booth = S.createNode({ geometry: INSIDE[lite ? "lite" : "full"]() });
    S.addChild(root, agent.root, booth);
    const C = BL.pokerChips, geos = C.geometry()[lite ? "lite" : "full"], count = new Int32Array(C.DENOMS.length), gap = 2.15 * BL.pokerModels.CHIP_R;
    const chips = S.createNode(), pool = Array.from({ length: MOST() }, () => S.createNode({ geometry: geos[0] }));
    chips.visible = false; chips.position.y = TOP;
    S.addChild(chips, ...pool); S.addChild(root, chips);
    const teller = { x: cage.x - cage.hx, z: cage.z }, head = agent.parts.head, pitch = agent.chest.rotation.x;
    let t = 0, paying = -1, look = 0;
    return { root, agent, booth,
      mouth: { x: root.position.x, y: 2.35, z: root.position.z },
      /** Whether someone at x, z stands at the window. */
      near: (x, z) => x < teller.x && Math.hypot(x - teller.x, z - teller.z) <= REACH,
      /** `amount` (up to a buy-in) in chips pushed across the counter. */
      pay(amount) {
        paying = 0;
        C.spread(amount, count);
        let columns = 0, n = 0, col = 0;
        for (let d = 0; d < count.length; d++) if (count[d]) columns++;
        for (let d = 0; d < count.length; d++) {
          if (!count[d]) continue;
          for (let k = 0; k < count[d]; k++, n++) {
            const c = pool[n];
            c.geometry = geos[d]; c.visible = true; c.rotation.y = (k * 2.4 + d) % 0.5 - 0.25;
            c.position.x = (col - (columns - 1) / 2) * gap; c.position.y = k * C.STEP;
          }
          col++;
        }
        for (; n < pool.length; n++) pool[n].visible = false;
      },
      /** What the chips on the counter come to. */
      get worth() { let v = 0; for (const c of pool) if (c.visible) v += C.DENOMS[geos.indexOf(c.geometry)]; return v; },
      get paying() { return paying >= 0; },
      /** Each frame: `x`, `z` whoever it watches, or NaN. Still while they are far. */
      update(dt, x, z) {
        const dx = root.position.x - x, dz = z - root.position.z, seen = Math.hypot(dx, dz) < WATCH;
        if (!seen && paying < 0 && Math.abs(look) < 1e-3) return;
        t += dt;
        look = BL.math.damp(look, seen ? Math.max(-0.9, Math.min(0.9, Math.atan2(dz, Math.max(0.2, dx)))) : 0, 5, dt);
        head.rotation.y = look;
        agent.chest.rotation.x = pitch + 0.012 * Math.sin(t * 1.4);
        if (paying >= 0 && (paying += dt) > PAY + HOLD) paying = -1;
        const k = paying < 0 ? 0 : Math.min(1, paying / PAY), push = k * k * (3 - 2 * k), back = paying > PAY ? Math.max(0, 1 - (paying - PAY) * 2) : push;
        chips.visible = paying >= 0;
        chips.position.z = NEAR + (FAR - NEAR) * push;
        hand[0] = 0.34; hand[1] = TOP + 0.06; hand[2] = 0.5;
        hand[3] = -0.34 + 0.3 * back; hand[4] = TOP + 0.06; hand[5] = 0.5 + (FAR - NEAR - 0.12) * back;
        BL.pokerGames.aim(agent, "armL", hand, 0); BL.pokerGames.aim(agent, "armR", hand, 3);
      },
      liveGeometry(set) { agent.liveGeometry(set); for (const g of geos) set.add(g); },
      dispose() { agent.dispose(); } };
  };
  BL.pokerCashier = { create };
})();
