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
  const create = ({ cage, dress, scale, lite }) => {
    const S = BL.scene, root = S.createNode(), hand = new Float64Array(6);
    // Behind the counter, facing the room along -x.
    root.position.x = cage.x + 0.2; root.position.z = cage.z; root.rotation.y = -Math.PI / 2;
    const agent = BL.agent.create({ groundAt: () => 0, x: 0, z: 0, managed: true, scale });
    agent.poseManaged(1, 0, 0, 0, 0, 0, false, true);
    if (agent.wear.fitted) agent.wear.outfit("poker");
    else { S.addChild(agent.parts.torso, S.createNode({ geometry: dress.jacket })); for (const arm of [agent.parts.armR, agent.parts.armL]) S.addChild(arm, S.createNode({ geometry: dress.sleeve }), S.createNode({ geometry: dress.cuff })); }
    S.addChild(root, agent.root);
    const C = BL.pokerChips, geos = C.geometry()[lite ? "lite" : "full"], count = new Int32Array(C.DENOMS.length), gap = 2.15 * BL.pokerModels.CHIP_R;
    const chips = S.createNode(), pool = Array.from({ length: MOST() }, () => S.createNode({ geometry: geos[0] }));
    chips.visible = false; chips.position.y = TOP;
    S.addChild(chips, ...pool); S.addChild(root, chips);
    const teller = { x: cage.x - cage.hx, z: cage.z }, head = agent.parts.head, pitch = agent.chest.rotation.x;
    let t = 0, paying = -1, look = 0;
    return { root, agent,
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
