(() => {
  "use strict";
  const BL = window.BL;
  const { box, lathe, tube, torus, merge, moved, turnedX, turnedY, turnedZ, cached } = BL.models;
  const { createNode, addChild } = BL.scene;
  const b = (w, h, d, color, x, y, z, emissive) => box({ w, h, d, color, emissive, offset: { x, y, z } });
  const onHead = (k, geo) => addChild(k.parts.head, createNode({ scale: { x: k.h, y: k.h, z: k.h }, geometry: geo }));
  const byH = (make) => {
    const memo = new Map();
    return (h) => {
      if (!memo.has(h)) memo.set(h, make(h / 16));
      return memo.get(h);
    };
  };
  const arms = (k, sleeve, from, hand) => {
    const v = BL.models.makeVox(), s = k.color(sleeve), f = hand ? k.color(hand) : k.skinJ;
    v.fill(-1, 3, 0, 1, -1, 3, f);
    v.fill(0, 2, 2, 7, 0, 2, from <= 7 ? s : k.skinJ);
    if (from > 2 && from <= 7) v.fill(0, 2, 2, from - 1, 0, 2, k.skinJ);
    v.fill(-1, 3, 8, 10, -1, 3, s);
    k.parts.armR.geometry = k.parts.armL.geometry = k.vg(v, { x: -1.5 * k.u, y: -11 * k.u, z: -1.5 * k.u });
  };
  const legs = (k, cloth, boot) => {
    const v = BL.models.makeVox();
    v.fill(0, 3, 2, 4, 0, 3, k.color(cloth));
    v.fill(0, 3, 0, 1, 0, 5, k.color(boot));
    k.parts.legR.geometry = k.parts.legL.geometry = k.vg(v, { x: -2 * k.u, y: -5 * k.u, z: -2.5 * k.u });
  };
  const BLACK = "#1c1c1f", HOOD = "#232327";
  const gear = cached(() => merge(
    b(0.17, 0.085, 0.03, "#0b0b0d", -0.1, 0.305, 0.292), b(0.17, 0.085, 0.03, "#0b0b0d", 0.1, 0.305, 0.292),
    b(0.05, 0.03, 0.012, "#5a5a66", -0.14, 0.325, 0.309, 0.2), b(0.05, 0.03, 0.012, "#5a5a66", 0.06, 0.325, 0.309, 0.2),
    b(0.4, 0.03, 0.035, "#0b0b0d", 0, 0.345, 0.29), b(0.05, 0.025, 0.03, "#0b0b0d", 0, 0.32, 0.29),
    b(0.02, 0.03, 0.26, "#0b0b0d", -0.19, 0.335, 0.16), b(0.02, 0.03, 0.26, "#0b0b0d", 0.19, 0.335, 0.16),
    b(0.4, 0.16, 0.36, "#1a1a1e", 0, -0.05, 0.07)));
  const sandwiches = new Map();
  const sandwich = (h, closed) => {
    const key = h + (closed ? ":closed" : "");
    if (!sandwiches.has(key)) {
      const W = 0.44, D = 0.4, Z = 0.065, F = Z + D / 2, at = (w, hh, d, color, x, y, z) => box({ w: w * h, h: hh * h, d: d * h, color, offset: { x: x * h, y: y * h, z: z * h } });
      const slice = (y0, y1, dome) => [
        at(W, y1 - y0, D, "#b5793a", 0, (y0 + y1) / 2, Z),
        at(W - 0.05, y1 - y0 - 0.045, 0.01, "#efd9a8", 0, (y0 + y1) / 2 + (dome ? -0.005 : 0), F + 0.004),
        at(W - 0.05, y1 - y0 - 0.045, 0.01, "#efd9a8", 0, (y0 + y1) / 2, Z - D / 2 - 0.004),
        ...(dome ? [at(W - 0.07, 0.03, D - 0.05, "#a86c30", 0, y1 + 0.015, Z), at(W - 0.16, 0.02, D - 0.12, "#9c632b", 0, y1 + 0.04, Z)] : [])
      ];
      const frill = [];
      for (let n = 0; n < 9; n++) frill.push(at(0.05, 0.03, 0.03, n % 2 ? "#4f9a32" : "#6cbf45", -0.22 + n * 0.055, 0.112 - (n % 2) * 0.012, F + 0.015));
      sandwiches.set(key, merge(
        ...slice(0.035, 0.1, false),
        at(W + 0.04, 0.035, D + 0.04, "#5aa83a", 0, 0.118, Z), ...frill,
        at(W - 0.02, 0.03, D - 0.02, "#d33a2c", 0, 0.15, Z),
        at(0.1, 0.022, 0.012, "#f07a6a", -0.12, 0.15, F + 0.005), at(0.1, 0.022, 0.012, "#f07a6a", 0.1, 0.15, F + 0.005),
        at(W - 0.01, 0.028, D - 0.01, "#e28c8c", 0, 0.178, Z),
        at(W + 0.02, 0.018, D + 0.02, "#f2c230", 0, 0.2, Z),
        at(0.07, 0.05, 0.018, "#f2c230", 0.21, 0.18, F + 0.01),
        ...slice(0.209, 0.42, true)));
    }
    return sandwiches.get(key);
  };
  const hood = (k) => {
    const mesh = BL.models.geometry(), u = k.u * 1.03, R = BL.math.hexToRgb;
    const outline = (w, low, high, bw, rise) => [
      [-w * bw, low], [w * bw, low], [w, low + rise], [w, high - 2.2], [w * 0.67, high - 0.45], [0, high],
      [-w * 0.67, high - 0.45], [-w, high - 2.2], [-w, low + rise]
    ];
    const at = (x, y, z, lip) => [x * u, y * u, (z + (lip ? Math.max(0, y - 5) * 0.18 : 0) + (z > 0 && y < 0 ? y * 0.42 : 0)) * u];
    const section = (w, low, high, z, lip, bw = 0.68, rise = 1.5) => outline(w, low, high, bw, rise).map(([x, y]) => at(x, y, z, lip));
    const verts = (pts) => pts.map((p) => BL.models.pushVert(mesh, p[0], p[1], p[2]));
    const S = [[2.9, -3.0, 7.9, -4.75], [4.25, -3.3, 9.7, -4.2], [4.7, -3.4, 10.1, -2.9], [4.7, -2.7, 9.85, 2.8, false, 0.45, 1.8], [4.5, -1.8, 9.4, 5.25, true, 0.08, 1.9], [3.55, -1.6, 7.7, 5.5, true, 0.07, 1.8]];
    const SI = [[2.7, -2.8, 7.6, -4.5], [4.0, -3.0, 9.4, -4.0], [4.45, -3.1, 9.8, -2.75], [4.45, -2.45, 9.55, 2.7, false, 0.45, 1.8], [4.25, -1.6, 9.1, 5.05, true, 0.08, 1.9]];
    const outer = S.map(([w, lo, hi, z, lip, bw, rise]) => section(w, lo, hi, z, lip, bw, rise));
    const rings = outer.map(verts), inside = SI.map(([w, lo, hi, z, lip, bw, rise]) => verts(section(w, lo, hi, z, lip, bw, rise))).concat([rings[5]]);
    const cloth = ["#17171b", "#1c1c20", "#222227", "#28282e", "#2f2f36"], lining = R("#0b0b0d");
    BL.models.face(mesh, rings[0].slice().reverse(), R(cloth[0]));
    BL.models.face(mesh, inside[0], lining);
    for (let r = 0; r < rings.length - 1; r++) for (let n = 0; n < rings[r].length; n++) {
      const m2 = (n + 1) % rings[r].length;
      if (r === 3 && n === 0) continue;
      BL.models.face(mesh, [rings[r][n], rings[r][m2], rings[r + 1][m2], rings[r + 1][n]], R(cloth[r]));
      BL.models.face(mesh, [inside[r + 1][n], inside[r + 1][m2], inside[r][m2], inside[r][n]], lining);
    }
    const along = (pts, radius, color) => {
      const len = [0];
      for (let n = 1; n < pts.length; n++) len.push(len[n - 1] + Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1], pts[n][2] - pts[n - 1][2]));
      const total = len[len.length - 1];
      return tube({ rings: pts.length * 4, segments: 6, radius: () => radius, colorFn: () => color, path: (t) => {
        const d = t * total;
        let n = 1;
        while (n < pts.length - 1 && len[n] < d) n++;
        const f = (d - len[n - 1]) / ((len[n] - len[n - 1]) || 1), p = pts[n - 1], q = pts[n];
        return { x: p[0] + (q[0] - p[0]) * f, y: p[1] + (q[1] - p[1]) * f, z: p[2] + (q[2] - p[2]) * f };
      } });
    };
    const front = outer[5], hem = [front[1], front[2], front[3], front[4], front[5], front[6], front[7], front[8], front[0]];
    const seam = outer.map((ring) => [0, ring[5][1] + 0.05 * u, ring[5][2]]);
    const eyelet = (x) => box({ w: 0.55 * u, h: 0.55 * u, d: 0.3 * u, color: "#9a9aa0", offset: { x: x * 0.55 * u, y: -1.6 * u, z: 4.85 * u } });
    const cord = (x) => merge(box({ w: 0.25 * u, h: 3.6 * u, d: 0.25 * u, color: "#d8d8d8", offset: { x: x * 0.6 * u, y: -3.5 * u, z: 4.5 * u } }), box({ w: 0.5 * u, h: 0.6 * u, d: 0.5 * u, color: "#9a9aa0", offset: { x: x * 0.6 * u, y: -5.5 * u, z: 4.45 * u } }));
    return merge(mesh, along(hem, 0.42 * u, "#34343c"), along(seam, 0.12 * u, "#121215"), eyelet(-1.6), eyelet(1.6), cord(-1.6), cord(1.6));
  };
  const { hexToRgb } = BL.math;
  const CAT = ["#8e8a82", "#76716a", "#45423c", "#e6e0d2", "#8fd14a", "#121212", "#e58aa0", "#f4f1ea", "#b3ada2"].map(hexToRgb);
  const T = { fur: 0, mid: 1, stripe: 2, cream: 3, eye: 4, black: 5, pink: 6, white: 7, light: 8 }, CU = 0.025;
  const mix = (x, y, z) => ((x * 73 + y * 37 + z * 19 + 999) % 7 === 0 ? T.mid : T.fur);
  const corner = (x, y, z, x0, x1, y0, y1, z0, z1) => (x === x0 || x === x1) + (y === y0 || y === y1) + (z === z0 || z === z1) >= 2;
  const catBody = () => {
    const v = BL.models.makeVox();
    v.fill(-4, 3, 8, 14, -9, 7, (x, y, z) => {
      if (corner(x, y, z, -4, 3, 8, 14, -9, 7)) return null;
      if (y === 8 || (z >= 5 && y <= 11 && x >= -2 && x <= 1)) return T.cream;
      if (y === 14 && (x === -1 || x === 0)) return T.stripe;
      if ((x <= -3 || x >= 2 || y >= 13) && (z + 30) % 3 === 0) return T.stripe;
      return mix(x, y, z);
    });
    for (const x of [-5, 4]) v.fill(x, x, 9, 12, -8, -4, (xx, y, z) => (z + 30) % 3 === 0 ? T.stripe : mix(xx, y, z));
    v.fill(-4, 3, 12, 19, 6, 13, (x, y, z) => {
      if (corner(x, y, z, -4, 3, 12, 19, 6, 13)) return null;
      if (y === 19 && (x + 30) % 2 === 0) return T.stripe;
      return mix(x, y, z);
    });
    for (const x of [-5, 4]) v.fill(x, x, 13, 15, 8, 11, T.light);
    v.fill(-3, 2, 12, 12, 8, 12, T.cream);
    v.fill(-2, 1, 13, 15, 13, 14, (x, y, z) => z === 14 && y === 13 ? null : T.cream);
    v.fill(-1, 0, 15, 15, 14, 14, T.pink);
    v.fill(-1, 0, 14, 14, 14, 14, T.light);
    for (const [ix, px] of [[-3, -2], [2, 1]]) {
      v.fill(Math.min(ix, px), Math.max(ix, px), 16, 17, 13, 13, T.eye);
      v.fill(px, px, 16, 17, 13, 13, T.black);
      v.set(ix, 17, 13, T.white);
    }
    for (const [x, y] of [[-2, 19], [-1, 18], [0, 18], [1, 19], [-2, 18], [1, 18]]) v.set(x, y, 13, T.stripe);
    for (const s of [-1, 1]) {
      const o = s < 0 ? -4 : 3, d = s < 0 ? 1 : -1;
      v.fill(Math.min(o, o + 2 * d), Math.max(o, o + 2 * d), 20, 20, 8, 10, T.fur);
      v.fill(Math.min(o, o + d), Math.max(o, o + d), 21, 21, 8, 10, T.fur);
      v.fill(o, o, 22, 22, 8, 9, T.stripe);
      v.set(o + d, 20, 10, T.pink);
      v.set(o + d, 21, 10, T.pink);
    }
    return v;
  };
  const catLeg = () => {
    const v = BL.models.makeVox();
    v.fill(-1, 0, -8, -1, -1, 0, (x, y) => y <= -7 ? T.white : (y + 30) % 3 === 0 ? T.stripe : T.fur);
    v.fill(-1, 0, -8, -8, 1, 1, T.white);
    return v;
  };
  const catTail = () => {
    const v = BL.models.makeVox();
    const path = [[0, 0], [1, -1], [2, -1], [3, -2], [4, -2], [5, -2], [6, -2], [7, -2], [8, -1], [9, -1], [10, 0], [11, 1], [11, 2]];
    path.forEach(([y, z], i) => {
      const c = i >= path.length - 2 ? T.stripe : i % 3 === 2 ? T.stripe : T.fur;
      v.set(0, y, z, c);
      if (i < 5) { v.set(-1, y, z, c); v.set(0, y, z - 1, c); v.set(-1, y, z - 1, c); }
    });
    return v;
  };
  const whiskers = (U) => merge(...[-1, 1].flatMap((s) => [0, 1].map((r) => b(4 * U, 0.15 * U, 0.15 * U, "#f4f1ea", s * 3.6 * U - 0.5 * U, (13.6 + r * 0.8) * U, 14.6 * U))));
  const cat = (k) => {
    const g = (vox, origin) => BL.models.voxelGeometry(vox, { unit: CU, palette: CAT, origin });
    const node = createNode({ position: { x: 0.75 * k.h, y: -k.legH, z: -0.15 * k.h }, geometry: merge(g(catBody()), whiskers(CU)) });
    const leg = g(catLeg(), { x: 0, y: 0, z: 0 });
    node.legs = [[-3, 4], [2, 4], [-3, -7], [2, -7]].map(([x, z]) => {
      const n = createNode({ position: { x: x * CU, y: 8 * CU, z: z * CU }, geometry: leg });
      addChild(node, n);
      return n;
    });
    node.tail = createNode({ position: { x: 0, y: 12.5 * CU, z: -9.5 * CU }, geometry: g(catTail(), { x: -CU / 2, y: -CU / 2, z: -CU / 2 }) });
    addChild(node, node.tail);
    node.packAt = { y: 15 * CU, z: -2 * CU, scale: 0.45 };
    return node;
  };
  const toothpick = byH((h) => {
    const u = 1.35 * h;
    const WOOD = "#e9cf9c", s = (w, h, d, color, x, y, z, emissive) => b(w * u, h * u, d * u, color, x * u, y * u, z * u, emissive);
    const parts = [
      lathe({ profile: [[0, -2.1 * u], [0.3 * u, -2.1 * u], [0.32 * u, 12.5 * u], [0.2 * u, 14.2 * u], [0, 15.8 * u]], segments: 8, color: WOOD }),
      lathe({ profile: [[0, -2.45 * u], [0.3 * u, -2.45 * u], [0.4 * u, -2.25 * u], [0.42 * u, 1.6 * u], [0.36 * u, 2.05 * u], [0.32 * u, 2.15 * u]], segments: 9, color: "#ef6f0a" })
    ];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const FLAKES = ["#ff8a14", "#f26a00", "#ffa53a", "#e05a00", "#ff7a00"];
    for (let i = 0; i < 72; i++) {
      const t = rnd(), y = (2.05 - t * 4.4) * u, shine = i % 4 === 0;
      const w = (0.45 + rnd() * 0.6) * u, h = (0.35 + rnd() * 0.55) * u, r = (0.28 + rnd() * 0.22 + t * 0.15) * u;
      let flake = box({ w: shine ? w * 0.7 : w, h: shine ? h * 0.7 : h, d: 0.04 * u, color: shine ? "#ffd59a" : FLAKES[i % 5], emissive: shine ? 0.35 : 0.08 });
      flake = turnedZ(turnedX(flake, (rnd() - 0.5) * 1.8), (rnd() - 0.5) * 1.6);
      parts.push(turnedY(moved(flake, 0, y, r), rnd() * Math.PI * 2));
    }
    for (let i = 0; i < 9; i++) {
      const flake = turnedX(box({ w: (0.4 + rnd() * 0.4) * u, h: (0.5 + rnd() * 0.5) * u, d: 0.04 * u, color: FLAKES[(i + 2) % 5], emissive: 0.08 }), 0.4 + rnd() * 0.6);
      parts.push(turnedY(moved(flake, 0, (-2.5 - rnd() * 0.2) * u, (0.1 + rnd() * 0.2) * u), (i / 9) * Math.PI * 2));
    }
    const cheese = turnedY(merge(
      s(1.5, 1.3, 1.5, "#f5c542", 0, 6.4, 0),
      s(0.35, 0.35, 0.05, "#c99a1e", 0.35, 6.7, 0.76), s(0.25, 0.25, 0.05, "#c99a1e", -0.4, 6.1, 0.76),
      s(0.05, 0.3, 0.3, "#c99a1e", 0.76, 6.5, -0.3), s(0.05, 0.35, 0.35, "#c99a1e", -0.76, 6.8, 0.25)), 0.6);
    const olive = lathe({ profile: [[0, 9.58 * u], [0.36 * u, 9.58 * u], [0.36 * u, 9.4 * u], [0.5 * u, 9.4 * u], [0.85 * u, 9.72 * u], [1.0 * u, 10.5 * u], [0.85 * u, 11.28 * u], [0.5 * u, 11.6 * u], [0.36 * u, 11.6 * u], [0.36 * u, 11.42 * u], [0, 11.42 * u]], segments: 12, color: "#6f8f2a" });
    const pimento = merge(
      lathe({ profile: [[0, 11.42 * u], [0.35 * u, 11.42 * u], [0.35 * u, 11.48 * u], [0.2 * u, 11.53 * u], [0, 11.51 * u]], segments: 10, color: "#d23b2a" }),
      lathe({ profile: [[0, 9.49 * u], [0.2 * u, 9.47 * u], [0.35 * u, 9.52 * u], [0.35 * u, 9.58 * u], [0, 9.58 * u]], segments: 10, color: "#d23b2a" }),
      s(0.25, 0.5, 0.12, "#a5c25a", 0.55, 10.8, 0.75));
    const sideways = moved(turnedX(moved(merge(olive, pimento), 0, -10.5 * u, 0), Math.PI / 2), 0, 10.5 * u, 0);
    return merge(...parts, cheese, sideways);
  });
  const DRESS = {
    torso(k, v) {
      v.fill(0, 8, 3, 7, 0, 5, k.color(HOOD));
      v.fill(2, 6, 4, 5, 5, 5, k.color("#2e2e33"));
      v.fill(0, 8, 0, 2, 0, 5, k.color("#2b2d33"));
    },
    gear(k) { arms(k, HOOD, 2); legs(k, "#2b2d33", "#141416"); },
    club: (k) => ({ default: toothpick(k.h), rest: { x: 0.3, z: 0 }, carry: { x: 0.95, z: 0 } }),
    model(k, wear) {
      const g = sandwich(k.h);
      return { ...wear(), headOpen: g, headClosed: sandwich(k.h, true), portrait: g };
    },
    hatNodes(k) { addChild(k.parts.head, createNode({ geometry: hood(k) })); },
    headgear(k) { onHead(k, gear()); },
    extras(k) {
      k.parts.dog = cat(k);
      addChild(k.root, k.parts.dog);
    }
  };
  BL.characters.add({
    handle: "reardencode",
    display: "Rearden",
    joined: 1796256000,
    lastCommit: 1796256000,
    look: {
      skin: "#e8bc98",
      hair: "#2a1f18",
      fur: "#2b2d33",
      face: "nose",
      cleanShaven: true,
      bald: true
    },
    voice: {
      poke: "No opcode left behind!",
      idle: [
        "Slow is smooth. Smooth is fast.",
        "Quantum? Ooga not scared.",
        "Ooga study Bitcoin.",
        "Two cats. Zero salesmen.",
        "LNHANCE. Ooga ask nicely.",
        "Restore the great script, Ooga."
      ]
    },
    dress: DRESS
  });
})();
