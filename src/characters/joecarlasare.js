(() => {
  "use strict";
  const BL = window.BL;
  const { makeVox, box, merge, voxelGeometry, cached, geometry, pushVert, face, lathe, tube, moved, turnedX } = BL.models;
  const { hexToRgb } = BL.math;
  const HAT = ["#c8202a", "#b01b25", "#16161a", "#24171a", "#6e1219", "#5e0f15", "#1d1c1f", "#302d31", "#d8ac4a"].map(hexToRgb);
  const RED = 0, RED_DK = 1, BLACK = 2, BLACK_LT = 3, MAROON = 4, MAROON_DK = 5, FLEECE = 6, FLEECE_LT = 7;
  const plaid = (s, t) => {
    const a = Math.floor((s + 30) / 3) % 2, b = Math.floor((t + 30) / 3) % 2, twill = (s + t) & 1;
    return a && b ? (twill ? BLACK : BLACK_LT) : a || b ? (twill ? MAROON : MAROON_DK) : (twill ? RED : RED_DK);
  };
  const hatVoxels = cached(() => {
    const v = makeVox();
    for (let y = 9; y <= 18; y++) for (let x = -8; x <= 7; x++) for (let z = -8; z <= 7; z++) {
      const ex = Math.min(x + 8, 7 - x), ez = Math.min(z + 8, 7 - z), inset = y >= 18 ? 2 : y >= 16 ? 1 : 0;
      if (ex < inset || ez < inset || ex + ez < inset + 2) continue;
      const side = ex <= ez;
      v.set(x, y, z, y === 9 && z > -7 ? BLACK : y >= 17 && inset ? plaid(x, z) : plaid(side ? z : x, y));
    }
    for (let x = -1; x <= 0; x++) for (let z = -1; z <= 0; z++) v.set(x, 19, z, BLACK);
    for (let x = -7; x <= 6; x++) for (let y = 3; y <= 8; y++) v.set(x, y, -8, y === 3 ? FLEECE_LT : plaid(x, y));
    for (const x of [-8, 7]) for (let y = 3; y <= 8; y++) v.set(x, y, -7, y === 3 ? FLEECE_LT : plaid(-7, y));
    return v;
  });
  const brim = (u) => {
    const g = geometry(), N = 16, M = 5, W = 3.6, L = 3.7, at = (i, j, drop) => {
      const a = (i / N - 0.5) * Math.PI, side = Math.sin(a), d = j / M * Math.cos(a);
      return pushVert(g, W * side * u, (5 - (0.35 + 0.65 * side * side) * d - drop) * u, (3.6 + L * d) * u);
    };
    const top = [], bottom = [];
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { top.push(at(i, j, 0)); bottom.push(at(i, j, 0.22)); }
    const id = (i, j) => j * (N + 1) + i;
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
      face(g, [top[a], top[d], top[c], top[b]], HAT[plaid(i, j * 2)]);
      face(g, [bottom[a], bottom[b], bottom[c], bottom[d]], HAT[BLACK]);
    }
    for (let i = 0; i < N; i++) face(g, [top[id(i, M)], bottom[id(i, M)], bottom[id(i + 1, M)], top[id(i + 1, M)]], HAT[BLACK]);
    return g;
  };
  const scales = (u) => {
    const gold = "#d4a63a", goldDk = "#9b7424", grip = "#3b2516";
    const staff = lathe({ profile: [[0, -3.2], [0.42, -3.2], [0.42, -2.9], [0.32, -2.8], [0.32, 12.2], [0.5, 12.4], [0.5, 12.9], [0, 12.9]].map(([r, y]) => [r * u, y * u]), segments: 8, color: gold });
    const wrap = lathe({ profile: [[0.36, -2.6], [0.36, 2]].map(([r, y]) => [r * u, y * u]), segments: 8, color: grip });
    const finial = lathe({ profile: [[0, 12.9], [0.55, 13.3], [0.6, 13.7], [0.3, 14.2], [0, 14.4]].map(([r, y]) => [r * u, y * u]), segments: 8, color: gold });
    const arm = [box({ w: 0.38 * u, h: 0.38 * u, d: 9.4 * u, color: gold })];
    for (const side of [-1, 1]) arm.push(moved(lathe({ profile: [[0, -0.25], [0.4, 0], [0, 0.25]].map(([r, y]) => [r * u, y * u]), segments: 6, color: goldDk }), 0, 0, side * 4.4 * u));
    const parts = [staff, wrap, finial, moved(turnedX(merge(...arm), TILT), 0, BEAM_Y * u, 0)];
    const geo = merge(...parts);
    geo.stoneAxe = true;
    geo.slingTurn = Math.PI / 2;
    geo.combatTurn = Math.PI / 2;
    geo.weaponLength = 17.6 * u;
    return geo;
  };
  const repaint = (geo, u, pick) => {
    const V = geo.verts, kept = [], at = new Float64Array(12), P = [0, 0, 0], Q = [0, 0, 0], CELL = 0.15, ROW = 0.06;
    const point = (s, t, out) => {
      for (let c = 0; c < 3; c++) out[c] = (1 - s) * (1 - t) * at[c] + s * (1 - t) * at[3 + c] + s * t * at[6 + c] + (1 - s) * t * at[9 + c];
      return out;
    };
    for (const f of geo.faces) {
      if (f.i.length !== 4) { kept.push(f); continue; }
      let lo = Infinity, hi = -Infinity, nx = 0, nz = 0;
      for (let n = 0; n < 4; n++) {
        const j = f.i[n] * 3, m = f.i[(n + 1) % 4] * 3;
        for (let c = 0; c < 3; c++) at[n * 3 + c] = V[j + c] / u;
        lo = Math.min(lo, V[j + 1] / u); hi = Math.max(hi, V[j + 1] / u);
        nx += (V[j + 1] - V[m + 1]) * (V[j + 2] + V[m + 2]); nz += (V[j] - V[m]) * (V[j + 1] + V[m + 1]);
      }
      const front = nz > Math.abs(nx) * 0.8;
      if (pick(0, lo, front, f.color) === undefined && pick(0, hi, front, f.color) === undefined && pick(0, (lo + hi) / 2, front, f.color) === undefined) { kept.push(f); continue; }
      const along = Math.hypot(at[3] - at[0], at[4] - at[1], at[5] - at[2]), up = Math.hypot(at[9] - at[0], at[10] - at[1], at[11] - at[2]);
      const ns = Math.max(1, Math.ceil(along / CELL)), nt = Math.max(1, Math.ceil(up / ROW)), cols = [];
      const colAt = (ss, tt) => { point(ss, tt, P); return pick(P[0], P[1], front, f.color) || f.color; };
      const edge = (s0, s1, tt, left) => {
        if (colAt(s0, tt) !== left || colAt(s1, tt) === left) return -1;
        for (let n = 0; n < 14; n++) { const m = (s0 + s1) / 2; if (colAt(m, tt) === left) s0 = m; else s1 = m; }
        return (s0 + s1) / 2;
      };
      let changed = false;
      const start = kept.length;
      for (let t = 0; t < nt; t++) {
        const t0 = t / nt, t1 = (t + 1) / nt, tm = (t0 + t1) / 2;
        cols.length = 0;
        for (let c = 0; c < ns; c++) cols.push(colAt((c + 0.5) / ns, tm));
        let from = 0, b0 = 0, b1 = 0;
        for (let c = 1; c <= ns; c++) {
          if (c < ns && cols[c] === cols[from]) continue;
          let e0 = 1, e1 = 1;
          if (c < ns) {
            const lo = Math.max(0, (c - 2.5) / ns), hi = Math.min(1, (c + 1.5) / ns), mid = edge((c - 0.5) / ns, (c + 0.5) / ns, tm, cols[from]);
            const at0 = edge(lo, hi, t0, cols[from]), at1 = edge(lo, hi, t1, cols[from]), m = mid < 0 ? c / ns : mid;
            e0 = at0 < 0 ? m : at0; e1 = at1 < 0 ? m : at1;
          }
          if (cols[from] !== f.color) changed = true;
          const idx = [];
          for (const [ss, tt] of [[b0, t0], [e0, t0], [e1, t1], [b1, t1]]) { point(ss, tt, Q); idx.push(pushVert(geo, Q[0] * u, Q[1] * u, Q[2] * u)); }
          kept.push({ i: idx, color: cols[from], emissive: f.emissive });
          from = c; b0 = e0; b1 = e1;
        }
      }
      if (!changed) { kept.length = start; kept.push(f); }
    }
    geo.faces = kept;
  };
  const PAN_Y = -4.35;
  const dish = (u) => lathe({ profile: [[0, -0.35], [1.4, -0.15], [1.7, 0.35], [1.55, 0.35], [1.25, 0], [0, -0.05]].map(([r, y]) => [r * u, y * u]), segments: 10, color: "#d4a63a" });
  const PAN_AT = [4.4, 12.4], PAN_HANG = 4.3, BEAM_Y = 12.6, TILT = 0.14;
  const pan = (u) => merge(...[[-1.3, 0], [0.65, 1.1], [0.65, -1.1]].map(([dx, dz]) => tube({
    path: (t) => ({ x: dx * u * t, y: -4.05 * u * t, z: dz * u * t }), radius: () => 0.07 * u, rings: 1, segments: 6, colorFn: () => "#7a5a1c"
  })));
  const flapVoxels = (side) => {
    const v = makeVox(), out = side > 0 ? 0 : -1, inner = side > 0 ? -1 : 0;
    for (let y = -10; y <= 0; y++) for (let z = -6; z <= 3; z++) {
      v.set(out, y, z, y === -10 || z === 3 ? FLEECE_LT : plaid(z, y));
      v.set(inner, y, z, (y + z) % 3 ? FLEECE : FLEECE_LT);
    }
    for (let z = -6; z <= 3; z++) for (const x of [-1, 0]) v.set(x, -11, z, FLEECE);
    return v;
  };
  const FLAPS = [cached(() => flapVoxels(-1)), cached(() => flapVoxels(1))];
  const PAINT = 0.03;
  const plate = (u, color, x0, x1, y0, y1, z0, z1) => box({
    w: (x1 - x0) * u, h: (y1 - y0) * u, d: (z1 - z0) * u, color,
    offset: { x: (x0 + x1) / 2 * u, y: (y0 + y1) / 2 * u, z: (z0 + z1) / 2 * u }
  });
  const shadowBeard = (u) => {
    const dark = "#5c4d45", light = "#7a6558", P = PAINT;
    return merge(
      plate(u, dark, -2.5, 2.5, 0, 2, 4, 4 + P),
      plate(u, dark, -2.5 - P, -2.5, 0, 2, 3, 4),
      plate(u, dark, 2.5, 2.5 + P, 0, 2, 3, 4),
      plate(u, dark, -2.5, 2.5, -P, 0, 3, 4),
      plate(u, dark, -2.5, 2.5, 2, 2 + P, 3, 4),
      plate(u, light, -3.5, 3.5, -P, 0, -0.5, 3),
      plate(u, light, -3.5, -2.5, 0, 2, 3, 3 + P),
      plate(u, light, 2.5, 3.5, 0, 2, 3, 3 + P),
      plate(u, light, -3.5 - P, -3.5, 0, 2.2, -0.5, 3),
      plate(u, light, 3.5, 3.5 + P, 0, 2.2, -0.5, 3)
    );
  };
  const shortHair = (u, color) => {
    const P = PAINT;
    return merge(
      plate(u, color, -3.5, 3.5, 1, 6, -3 - P, -3),
      plate(u, color, -3.5 - P, 3.5 + P, 6, 6 + P, -3 - P, 3 + P),
      plate(u, color, -3.5, 3.5, 5.4, 6, 3, 3 + P),
      ...[-1, 1].flatMap((side) => {
        const x0 = side < 0 ? -3.5 - P : 3.5, x1 = side < 0 ? -3.5 : 3.5 + P;
        return [
          plate(u, color, x0, x1, 4, 6, -3, 2),
          plate(u, color, x0, x1, 1.5, 4, -3, -1),
          plate(u, color, x0, x1, 2.2, 4, 1, 2)
        ];
      })
    );
  };
  const { createNode, addChild } = BL.scene;
  BL.characters.add({
    handle: "joecarlasare",
    github: "jcarlasare2186",
    display: "Joe Carlasare",
    joined: 1796141611,
    lastCommit: 1796141611,
    look: {
      face: "nose", bald: true, noFlaps: true, stoneAxe: true, height: 1.06,
      skin: "#d6a283", hair: "#2c2724"
    },
    voice: {
      poke: "Objection! Counsel is poking the witness.",
      idle: [
        "Fiat is hearsay.",
        "The chain is the evidence.",
        "Let the record show: number go up.",
        "Sustained. Stack more sats.",
        "Your Honor, I rest my case on proof of work.",
        "Read the whitepaper before you sign anything.",
        "No further questions. Just more blocks.",
        "Not your keys, not your coins. That is settled law."
      ]
    },
    dress: {
      club: (k) => ({ default: scales(k.u), rest: { x: 0.24, z: 0 }, carry: { x: 0.95, z: 0 } }),
      torso(k, v) {
        const suit = k.color("#2b303b"), suitDk = k.color("#22262f");
        const trouser = k.color("#262a33");
        v.fill(0, 8, 0, 0, 0, 5, trouser);
        v.fill(0, 8, 1, 7, 0, 5, k.jit(suit, suitDk, 0.12));
        k.loin = [suit, suitDk];
      },
      model(k, wear) {
        const body = wear(), S = BL.heroBody.trunk(false), u = k.u, geo = body.torso;
        const SHIRT = hexToRgb("#efe9d6"), LAPEL = hexToRgb("#1b1e25"), TIE = hexToRgb("#4d6f9f"), KNOT_C = hexToRgb("#2f4870"), SUIT = hexToRgb("#2b303b"), BUTTON = hexToRgb("#141518");
        const BOTTOM = 4.6, NECK = S.top + 0.3, KNOT = [S.top - 0.7, S.top + 0.15];
        const open = (y) => 0.12 + (y - BOTTOM) / (S.top - BOTTOM) * 1.95;
        const tieHalf = (y) => Math.min(open(y), 0.5 - (y - BOTTOM) / (KNOT[0] - BOTTOM) * 0.1);
        const pick = (x, y, front) => {
          const a = Math.abs(x);
          if (front && y >= BOTTOM - 0.45 && y < BOTTOM - 0.15 && a < 0.2) return BUTTON;
          if (y >= NECK || y < BOTTOM) return null;
          if (y >= S.top - 0.4) {
            if (!front) return y >= S.top ? SUIT : null;
            if (y >= KNOT[0] && a < 0.4 + (y - KNOT[0]) * 0.3) return KNOT_C;
            if (a < open(y)) return SHIRT;
            if (a < open(y) + 0.5) return LAPEL;
            return y >= S.top ? SUIT : null;
          }
          if (!front) return null;
          if (y < KNOT[0] && a < tieHalf(y)) return TIE;
          if (y >= KNOT[0] && a < 0.4 + (y - KNOT[0]) * 0.3) return KNOT_C;
          if (a < open(y)) return SHIRT;
          if (a < open(y) + 0.5) return LAPEL;
          return null;
        };
        repaint(geo, u, (x, y, front) => (y > BOTTOM - 0.45 && y < NECK) ? pick(x, y, front) : undefined);
        for (const key of ["forearm", "forearmL"]) {
          const fa = body[key];
          if (!fa) continue;
          let end = Infinity;
          for (const f of fa.faces) if (f.color[0] + f.color[1] + f.color[2] < 300) for (const i of f.i) end = Math.min(end, fa.verts[i * 3 + 1] / u);
          if (end < Infinity) repaint(fa, u, (x, y, front, color) => y < end + 0.45 && color[0] + color[1] + color[2] < 300 ? SHIRT : y < end + 0.6 ? null : undefined);
        }
        return body;
      },
      gear(k) {
        const suit = k.color("#2b303b"), suitDk = k.color("#22262f"), shirt = k.color("#f2f1ec");
        const trouser = k.color("#262a33"), trouserDk = k.color("#1e2129"), shoe = k.color("#141518");
        const sleeve = makeVox();
        sleeve.fill(0, 2, 3, 7, 0, 2, (x, y) => y === 7 ? suitDk : suit);
        sleeve.fill(-1, 3, 8, 12, -1, 3, suit);
        sleeve.fill(0, 2, 2, 2, 0, 2, shirt);
        sleeve.fill(-1, 3, 0, 1, -1, 3, k.skinJ);
        const sleeveGeo = k.vg(sleeve, { x: -1.5 * k.u, y: -11 * k.u, z: -1.5 * k.u });
        k.parts.armR.geometry = k.parts.armL.geometry = sleeveGeo;
        const leg = (side) => {
          const v = makeVox();
          v.fill(0, 3, 2, 4, 0, 3, (x, y) => y === 2 ? trouserDk : trouser);
          v.fill(0, 3, 0, 1, 0, 5, shoe);
          v.set(side < 0 ? 3 : 0, 0, 6, shoe);
          v.set(side < 0 ? 1 : 2, 0, 6, shoe);
          return v;
        };
        k.parts.legR.geometry = k.vg(leg(-1), { x: -2 * k.u, y: -5 * k.u, z: -2.5 * k.u });
        k.parts.legL.geometry = k.vg(leg(1), { x: -2 * k.u, y: -5 * k.u, z: -2.5 * k.u });
      },
      extras(k) {
        const u = k.u, geo = pan(u), plate = dish(u);
        k.parts.hangers = [-1, 1].map((side) => {
          const node = createNode({ position: { x: 0, y: (PAN_AT[1] - side * PAN_AT[0] * Math.sin(TILT)) * u, z: side * PAN_AT[0] * Math.cos(TILT) * u }, geometry: geo });
          node.hang = PAN_HANG * u;
          node.flat = true;
          node.flatDrop = 0.56 * u;
          addChild(node, createNode({ position: { x: 0, y: PAN_Y * u, z: 0 }, geometry: plate }));
          addChild(k.parts.club, node);
          return node;
        });
      },
      hatNodes(k) {
        const u = k.u, hu = u / 2, P = PAINT;
        addChild(k.parts.head, createNode({ geometry: voxelGeometry(hatVoxels(), { unit: hu, palette: HAT, origin: { x: 0, y: 0, z: 0 } }) }));
        addChild(k.parts.head, createNode({ geometry: merge(
          brim(u),
          plate(u, "#d8ac4a", -0.8, 0.8, 6.6, 7.5, 4, 4 + 3 * P),
          plate(u, "#8a6a26", -0.55, -0.35, 6.75, 7.25, 4 + 3 * P, 4 + 4 * P),
          plate(u, "#8a6a26", -0.1, 0.1, 6.75, 7.25, 4 + 3 * P, 4 + 4 * P),
          plate(u, "#8a6a26", 0.35, 0.55, 6.75, 7.25, 4 + 3 * P, 4 + 4 * P)
        ) }));
        for (const side of [-1, 1]) addChild(k.parts.head, createNode({
          position: { x: side * 4.25 * u, y: 5 * u, z: 0 }, rotation: { x: 0, y: 0, z: side * 0.32 },
          geometry: voxelGeometry(FLAPS[side > 0 ? 1 : 0](), { unit: hu, palette: HAT, origin: { x: 0, y: 0, z: 0 } })
        }));
      },
      headgear(k) {
        addChild(k.parts.head, createNode({ geometry: merge(shadowBeard(k.u), shortHair(k.u, "#2c2724")) }));
      }
    }
  });
})();
