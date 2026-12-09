// The straight edge faces the dealer. Chairs, betting circles, cards and approach tests share the same arc.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene, R = BL.blackjackRules;
  // Nearly a half-circle, so the end seats have about the room for their cards the middle ones do; any deeper and the end
  // chairs back into the lounge sofas between the tables.
  const A = 3.05, B = 2.75, BACK = -.70, DEALER = -1.38, FELT_Y = .79;
  // The table's edge at `t`, and its normal there, out from the felt.
  const edge = t => [A * Math.sin(t), BACK + B * Math.cos(t)];
  const normal = t => { const x = Math.sin(t) / A, z = Math.cos(t) / B, l = Math.hypot(x, z); return [x / l, z / l]; };
  // The seats an equal way apart along the edge, each square to it: everything at a seat is placed by `at(u, v)`, u along the
  // edge to the player's right and v in from it, so every seat sits as far from its edge and keeps its things as the next.
  const ends = 1.4, steps = 600, run = [0];
  for (let k = 1; k <= steps; k++) { const p = edge(-ends + 2 * ends * (k - 1) / steps), q = edge(-ends + 2 * ends * k / steps); run.push(run[k - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const along = f => { const want = f * run[steps]; let k = 1; while (k < steps && run[k] < want) k++; return -ends + 2 * ends * (k - 1 + (want - run[k - 1]) / (run[k] - run[k - 1])) / steps; };
  const seats = Array.from({ length: R.SEATS }, (_, i) => {
    const t = along(i / (R.SEATS - 1)), [ex, ez] = edge(t), [nx, nz] = normal(t);
    const at = (u, v) => [ex + nz * u - nx * v, ez - nx * u - nz * v];
    const [x, z] = at(0, -.53), [betX, betZ] = at(0, .41), [cardX, cardZ] = at(0, .94);
    // The side bets' rings either side of the bet toward the dealer, Perfect Pairs on the left.
    const sides = [at(-.25, .64), at(.25, .64)];
    return { x, z, yaw: Math.atan2(-nx, -nz), nx, nz, betX, betZ, cardX, cardZ, at,
      sideX: sides.map(p => p[0]), sideZ: sides.map(p => p[1]) };
  });
  const layout = () => Array.from({ length: R.TABLES }, (_, i) => ({
    x: BL.pokerGlazing.WEST_X + 9.6, z: ((R.TABLES - 1) / 2 - i) * 9
  }));
  const blocks = tables => tables.flatMap(t => [
    { x: t.x, z: t.z + BACK + B * .225, hx: A, hz: B * .225 },
    { x: t.x, z: t.z + BACK + B * .625, hx: A * .9, hz: B * .175 },
    { x: t.x, z: t.z + BACK + B * .9, hx: A * .6, hz: B * .1 },
    { x: t.x, z: t.z + DEALER, hx: .5, hz: .43 },
    ...seats.map(p => ({ x: t.x + p.x, z: t.z + p.z, hx: .38, hz: .36 }))
  ]);
  // Two brass waves identify the waterfront on the entrance board and above every blackjack felt.
  const wave = (x, y, z, scale) => {
    const lines = [];
    for (const level of [-.14, .14]) {
      for (let i = 0; i < 4; i++) {
        const a = x + (i - 2) * .32 * scale, b = a + .32 * scale;
        lines.push(M.beam(a, y + (level + Math.sin(i * Math.PI / 2) * .12) * scale, z,
          b, y + (level + Math.sin((i + 1) * Math.PI / 2) * .12) * scale, z, .06 * scale, "#f4d591", .48));
      }
    }
    return M.merge(...lines);
  };
  const wayfinder = lite => {
    // Hung from the rib crossing the entrance aisle. Both arrows point west in room space.
    const x = 7.35, y = 4.3, z = 18, parts = [];
    for (const dx of [-2.55, 2.55]) parts.push(M.beam(dx, .86, 0, dx, BL.pokerVault.surfaceAt(x + dx, lite) - y, 0, .035, "#aa864c"));
    parts.push(M.box({ w: 6.3, h: 1.72, d: .15, color: "#bc975a" }));
    for (const side of [1, -1]) {
      const arrow = -side, ax = arrow * 2.4;
      const face = [M.box({ w: 6.18, h: 1.60, d: .035, color: "#143c38", offset: { x: 0, y: 0, z: .084 } }),
        wave(-arrow * 2.48, 0, .13, .63),
        M.beam(ax - .35, 0, .14, ax + .35, 0, .14, .085, "#f4d591", .52)];
      for (const dy of [-.24, .24]) face.push(M.beam(ax + arrow * .35, 0, .14, ax, dy, .14, .085, "#f4d591", .52));
      for (const [word, cell, top] of [["WATERFRONT", .077, .55], ["BLACKJACK", .115, .02]]) {
        const letters = BL.poolModels.carve(word, { cell, joined: true, color: "#fff1c9", emissive: .65 });
        face.push(M.moved(letters.geometry, -letters.width / 2 + cell, top, .01));
      }
      parts.push(M.turnedY(M.merge(...face), side === 1 ? 0 : Math.PI));
    }
    return S.createNode({ geometry: M.merge(...parts), position: { x, y, z } });
  };
  // The dealer's float: a recess cut into the felt, a rounded row a colour, the chips lying in it on their edges, each row as
  // long as the bank holds of it: 5s at the right, up to 1,000s. `x`, `z` its middle.
  const FLOAT = { x: -1.16, z: -.43, deep: .42, rows: [12, 8, 10, 5, 3] };
  const floatPitch = () => 2 * BL.pokerModels.CHIP_R + .03, floatWide = () => FLOAT.rows.length * floatPitch();
  const floatX = d => floatWide() / 2 - (d + .5) * floatPitch();
  // What is left of the convex `poly` (of [x, z]) where `axis` times `sign` is at least `at` times it.
  const keepSide = (poly, axis, sign, at) => poly.flatMap((p, i) => {
    const q = poly[(i + 1) % poly.length], a = (p[axis] - at) * sign, b = (q[axis] - at) * sign, out = a >= 0 ? [p] : [];
    if (a * b < 0) { const c = p.map((v, k) => v + (q[k] - v) * a / (a - b)); c[axis] = at; out.push(c); }
    return out;
  });
  const floatTray = lite => {
    const R = BL.pokerModels.CHIP_R + .005, wide = floatWide(), half = FLOAT.deep / 2, n = lite ? 6 : 12, shape = M.geometry(), parts = [shape];
    const DARK = BL.math.hexToRgb("#22282c"), RIM = "#c9986b", box = (w, d, x, z) => parts.push(M.box({ w, h: .012, d, color: RIM, offset: { x, y: .001, z } }));
    for (let d = 0; d < FLOAT.rows.length; d++) {
      const x = floatX(d), ends = [-half, half].map(z => Array.from({ length: n + 1 }, (_, i) => M.pushVert(shape, x + R * Math.cos(Math.PI * (1 + i / n)), R * Math.sin(Math.PI * (1 + i / n)), z)));
      for (let i = 0; i < n; i++) M.face(shape, [ends[0][i], ends[1][i], ends[1][i+1], ends[0][i+1]], DARK);
      for (let i = 1; i < n; i++) { M.face(shape, [ends[0][0], ends[0][i], ends[0][i+1]], DARK); M.face(shape, [ends[1][0], ends[1][i+1], ends[1][i]], DARK); }
      if (d) box(floatPitch() - 2 * R + .002, FLOAT.deep, x + floatPitch() / 2, 0);
    }
    for (const k of [-1, 1]) { box(.03, FLOAT.deep + .04, k * (wide / 2 + .004), 0); box(wide, .02, 0, k * (half + .01)); }
    return M.merge(...parts);
  };
  const top = lite => {
    const parts = [], shape = M.geometry(), segments = lite ? 18 : 36;
    const wood = BL.math.hexToRgb("#583b30"), green = BL.math.hexToRgb("#215b52"), leather = BL.math.hexToRgb("#402429");
    const bands = [[0, .53], [0, .75], [0, .85], [.085, .89], [.16, FELT_Y]];
    const rows = [], felt = [];
    for (let i = 0; i <= segments; i++) {
      const a = Math.PI * (i / segments - .5);
      felt.push([(A - .16) * Math.sin(a), BACK + (B - .16) * Math.cos(a)]);
      rows.push(bands.map(([inset, y]) => M.pushVert(shape, (A - inset) * Math.sin(a), y, BACK + (B - inset) * Math.cos(a))));
    }
    for (let i = 1; i <= segments; i++) {
      const l = rows[i-1], r = rows[i];
      for (let j = 0; j < bands.length - 1; j++) M.face(shape, [l[j], r[j], r[j+1], l[j+1]], j < 2 ? wood : leather);
    }
    // The felt in four pieces round the float's recess.
    const x0 = FLOAT.x - floatWide() / 2, x1 = FLOAT.x + floatWide() / 2, z0 = FLOAT.z - FLOAT.deep / 2, z1 = FLOAT.z + FLOAT.deep / 2;
    const middle = keepSide(keepSide(felt, 0, 1, x0), 0, -1, x1);
    for (const poly of [keepSide(felt, 0, -1, x0), keepSide(felt, 0, 1, x1), keepSide(middle, 1, 1, z1), keepSide(middle, 1, -1, z0)]) {
      const v = poly.map(([x, z]) => M.pushVert(shape, x, FELT_Y, z));
      for (let i = 2; i < v.length; i++) M.face(shape, [v[0], v[i-1], v[i]], green);
    }
    parts.push(shape, M.box({ w: 2*A, h: .26, d: .09, color: "#684738", offset: { x: 0, y: .66, z: BACK } }));
    for (const p of seats) {
      parts.push(M.moved(M.ring({ r: .18, thickness: .009, y: .795, color: "#dcc98a", segments: lite ? 12 : 24 }), p.betX, 0, p.betZ));
      for (let k = 0; k < 2; k++) parts.push(M.moved(M.ring({ r: .1, thickness: .007, y: .795, color: k ? "#9fd0c4" : "#e3a6a0", segments: lite ? 10 : 18 }), p.sideX[k], 0, p.sideZ[k]));
    }
    const line = BL.poolModels.carve("BLACKJACK PAYS 3 TO 2", { joined: true, cell: .012, color: "#f7e8ad", emissive: .3 });
    const flat = line.geometry.verts;
    for (let k = 2; k < flat.length; k += 3) flat[k] = (flat[k] - .16) * .025;
    parts.push(M.moved(M.turnedX(M.moved(line.geometry, -line.width / 2, 0, 0), -Math.PI / 2), 0, .796, .55));
    const letters = BL.poolModels.carve("BLACKJACK", { joined: true, cell: .035, color: "#f7e8ad", emissive: .36 });
    const vertices = letters.geometry.verts;
    for (let k = 2; k < vertices.length; k += 3) vertices[k] = (vertices[k] - .16) * .025;
    parts.push(M.moved(M.turnedX(M.moved(letters.geometry, -letters.width / 2, 0, 0), -Math.PI / 2), 0, .796, .2));
    return M.merge(...parts);
  };
  const build = (places, kit, lite) => {
    const PM = BL.pokerModels, felt = top(lite), chips = BL.pokerChips;
    const chipsByDetail = chips.geometry();
    const tray = floatTray(lite);
    const racks = new Map();
    const rackMesh = colours => {
      if (racks.has(colours)) return racks.get(colours);
      const parts = [];
      FLOAT.rows.forEach((n, d) => {
        const row = M.turnedX(M.merge(...Array.from({ length: n }, (_, k) => M.moved(M.merge(colours[d + 1]), 0, k * chips.STEP, 0))), Math.PI / 2);
        parts.push(M.moved(row, floatX(d), 0, -FLOAT.deep / 2));
      });
      const geometry = M.merge(...parts); geometry.castShadow = false;
      const mesh = BL.pokerMarble.staticMesh(geometry);
      racks.set(colours, mesh); return mesh;
    };
    // A seat's own chips, in the colours a poker stack holds: columns of one colour, each a mesh shared by every table.
    const columns = new Map();
    const column = (colours, d, n) => {
      const key = (colours === chipsByDetail.lite ? 0 : 1) + ":" + d + ":" + n;
      if (!columns.has(key)) {
        const geometry = M.merge(...Array.from({ length: n }, (_, k) => M.moved(M.merge(colours[d]), 0, k * chips.STEP, 0)));
        geometry.castShadow = false; columns.set(key, BL.pokerMarble.staticMesh(geometry));
      }
      return columns.get(key);
    };
    const cable = M.merge(M.beam(0, 3.8, 0, 0, BL.pokerVault.FOOT, 0, .035, "#b49252"),
      M.box({ w: 1.34, h: .55, d: .11, color: "#16423e", offset: { x: 0, y: 4.17, z: 0 } }),
      wave(0, 4.17, .077, .88), wave(0, 4.17, -.077, .88));
    const node = (root, geometry, x=0, y=0, z=0) => {
      const n = S.createNode({ geometry, position: { x, y, z } }); S.addChild(root, n); return n;
    };
    const seatRing = M.ring({ r: .42, thickness: .045, y: .06, color: "#f6d389", segments: 24 });
    return places.map((p, i) => {
      const root = S.createNode({ position: { x: p.x, y: 0, z: p.z } });
      const body = node(root, felt), chairs = [], wagers = [], actors = [], stacks = seats.map(() => []), held = new Int32Array(R.SEATS).fill(-1);
      const composition = new Uint16Array(chips.DENOMS.length);
      const marker = node(root, seatRing); marker.visible = false;
      const markChair = j => {
        marker.visible = j >= 0;
        if (marker.visible) { marker.position.x = seats[j].x; marker.position.z = seats[j].z; }
      };
      const numerals = BL.poolModels.carve(String(i + 1), { joined: true, cell: .09, color: "#ffe1a1", emissive: .55 });
      const digit = M.moved(numerals.geometry, -numerals.width / 2 + .09, 4.76, 0);
      node(root, M.merge(M.box({ w: .66, h: .62, d: .12, color: "#16423e", offset: { x: 0, y: 4.57, z: 0 } }), digit, M.turnedY(M.merge(digit), Math.PI)));
      node(root, kit.base);
      // The float behind the betting arc uses the same denominations as the wagers on the felt.
      let colours = lite ? chipsByDetail.lite : chipsByDetail.full;
      const rack = node(root, rackMesh(colours), FLOAT.x, FELT_Y - .004, FLOAT.z);
      node(root, tray, FLOAT.x, FELT_Y, FLOAT.z);
      const chipDetail = distant => {
        const next = lite || distant ? chipsByDetail.lite : chipsByDetail.full;
        if (next === colours) return;
        colours = next; rack.geometry = rackMesh(next);
        for (const pile of stacks) for (const n of pile) n.geometry = column(next, n.denom, n.chips);
        for (const pile of wagers) for (const chip of pile) chip.geometry = next[chip.denom];
      };
      const shade = node(root, kit.shade);
      node(root, cable);
      for (const s of seats) {
        const chair = node(root, kit.chair, s.x, 0, s.z); chair.rotation.y = s.yaw; chairs.push(chair);
        wagers.push([]);
      }
      const agent = BL.agent.create({ groundAt: () => 0, x: 0, z: DEALER, managed: true, scale: PM.DEALER_SCALE });
      agent.poseManaged(1, 0, 0, DEALER, 0, 0, false, true);
      if (agent.wear.fitted) agent.wear.outfit("poker");
      else {
        node(agent.parts.torso, kit.jacket);
        for (const arm of [agent.parts.armR, agent.parts.armL]) { node(arm, kit.sleeve); node(arm, kit.cuff); }
      }
      BL.pokerHoliday.santa(agent);
      S.addChild(root, agent.root);
      const dealer = BL.blackjackDealer.create(root, agent, DEALER, seats);
      let lastResult = -1, occupied = [];
      const figures = (mine, remoteMask) => {
        for (let j = 0; j < occupied.length; j++) {
          const p = occupied[j], visible = p && j !== mine && !(remoteMask & (1 << j));
          let cave = actors[j];
          if (visible && (!cave || cave.blackjackName !== p.name)) {
            if (cave) S.removeChild(root, cave.root);
            const traits = BL.contributors.traitsFor(p.name), a = seats[j];
            cave = actors[j] = M.caveman(traits); cave.blackjackName = p.name;
            for (const key of ["club","gun","snack","jetpack","jetFlame"]) if (cave.parts[key]) cave.parts[key].visible = false;
            cave.root.position.x = a.x; cave.root.position.z = a.z; cave.root.position.y = PM.sitY(traits.height);
            cave.root.rotation.y = a.yaw; PM.sitPose(cave); S.addChild(root, cave.root);
          }
          if (cave) {
            cave.root.visible = !!visible;
            if (visible || cave.blackjackSign) dealer.poseSignal(cave, visible ? j : -1);
          }
        }
      };
      // Two columns abreast in the gap to the next chair, at the player's right hand, the high colours toward the dealer. The
      // last chair has no gap there: its chips stand past its cards.
      // A seat's own chips at the edge by the player's left hand, as at a poker table, the fewest chips that make them, in one to three stacks with the
      // high colours below. The first seat's left hand is at the table's end, so it keeps them at its right.
      // Where each of up to three stacks stands, in stack widths along the edge and in from it: two side by side, the third behind them.
      const SPOTS = [[0, 0], [1, 0], [.5, .87]];
      const stackAt = (j, amount) => {
        if (held[j] === amount) return;
        held[j] = amount;
        const pile = stacks[j], side = j === 0 ? 1 : -1, pitch = 2 * PM.CHIP_R + .012;
        composition.fill(0);
        for (let d = chips.DENOMS.length - 2, left = amount; d >= 0; d--) { composition[d] = Math.floor(left / chips.DENOMS[d]); left -= composition[d] * chips.DENOMS[d]; }
        let total = 0; for (let d = 0; d < composition.length; d++) total += composition[d];
        const count = Math.min(3, Math.max(1, Math.ceil(total / 12))), each = Math.ceil(total / count);
        let used = 0, stack = 0, level = 0;
        for (let d = composition.length - 1; d >= 0; d--) for (let left = composition[d]; left > 0;) {
          const n = Math.min(left, each - level), [x, z] = seats[j].at(side * (.6 + SPOTS[stack][0] * pitch), .27 + SPOTS[stack][1] * pitch), c = pile[used] || (pile[used] = node(root, null));
          c.denom = d; c.chips = n; c.geometry = column(colours, d, n); c.visible = true;
          c.position.x = x; c.position.y = .798 + level * chips.STEP; c.position.z = z;
          used++; left -= n; level += n;
          if (level >= each) { stack++; level = 0; }
        }
        for (let k = used; k < pile.length; k++) pile[k].visible = false;
      };
      const sync = (s, snap) => {
        const settled = s.phase === "result", paying = settled && !snap && lastResult !== s.round;
        if (snap || s.phase === "bets") dealer.resetChips();
        dealer.sync(s, snap);
        s.seats.forEach((p, j) => {
          const a = seats[j], pile = wagers[j];
          // Each spot's chips: the bet, the two side bets, what was staked there and, settled, what it paid.
          const extras = p?.extras || [], extra = kind => extras.find(x => x.kind === kind);
          const spots = !p ? [] : [[p.wager || p.hands.reduce((sum,h) => sum + h.bet, 0), p.hands.reduce((sum,h) => sum + h.paid, 0), a.betX, a.betZ],
            ...R.SIDES.map((kind, k) => [p.sides?.[k] || extra(kind)?.bet || 0, extra(kind)?.paid || 0, a.sideX[k], a.sideZ[k]])];
          const paid = settled ? spots.reduce((sum, spot) => sum + spot[1], 0) : 0;
          // What was paid is still on the betting spots: it joins the stack as betting opens.
          stackAt(j, p ? p.stack - paid : 0);
          // Keep the returned wager in place. Only the lost chips or the house's profit payment travel.
          if (!settled || paying || snap) {
            let count = 0;
            const pileAt = (amount, x, z, toX, toZ, collect, base) => {
              chips.greedy(amount, composition);
              let level = base;
              for (let d = composition.length - 1; d >= 0; d--) for (let k = 0; k < composition[d]; k++) {
                const chip = pile[count] || (pile[count] = node(root, null));
                chip.denom = d; chip.geometry = colours[d]; chip.visible = true; chip.position.y = .798 + level++ * chips.STEP;
                chip.position.x = x; chip.position.z = z; count++;
                if (x !== toX || z !== toZ) dealer.slideChips(chip, x, z, toX, toZ, collect, j);
              }
            };
            const rackX = FLOAT.x, rackZ = FLOAT.z;
            for (const [stake, won, x, z] of spots) {
              if (!stake) continue;
              const back = settled ? won : 0, at = count;
              pileAt(paying ? Math.min(stake, back) : settled ? back : stake, x, z, x, z, false, 0);
              if (paying && back < stake) pileAt(stake-back, x, z, rackX, rackZ, true, count - at);
              if (paying && back > stake) pileAt(back-stake, rackX, rackZ, x+.2, z, false, 0);
            }
            for (let k = count; k < pile.length; k++) pile[k].visible = false;
          }
        });
        occupied = s.seats;
        lastResult = settled ? s.round : -1;
      };
      return { root, body, chairs, shade, agent, dealer, markChair, figures, chipDetail, sync };
    });
  };
  BL.blackjackFloor = { FELT_Y, seats, layout, blocks, build, wayfinder };
})();
