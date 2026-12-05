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
  const ORANGE = "#ff5a14", ORANGE_DK = "#d8460a", BLK = "#141416";
  const loft = (rings, paint, inner) => {
    const geo = BL.models.geometry(), pts = [], at = [];
    const ring = ([y, hw, hf, hb, c]) => [[hw - c, hf], [hw, hf - c], [hw, -hb + c], [hw - c, -hb], [-hw + c, -hb], [-hw, -hb + c], [-hw, hf - c], [-hw + c, hf]]
      .map(([x, z]) => { pts.push([x, y, z]); return BL.models.pushVert(geo, x, y, z); });
    const quad = (ids, out, c) => {
      const P = ids.map((i) => pts[i]), u = P[1].map((v, k) => v - P[0][k]), w = P[2].map((v, k) => v - P[0][k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const keep = (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 0) !== !!inner;
      BL.models.face(geo, keep ? ids : ids.slice().reverse(), BL.math.hexToRgb(c[0]), c[1] || 0);
    };
    const R = rings.map(ring);
    for (let r = 0; r < R.length - 1; r++) for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, c = paint(r, i);
      if (!c) continue;
      const m = [R[r][i], R[r][j], R[r + 1][j], R[r + 1][i]].map((k) => pts[k]);
      const mid = ((rings[r][2] - rings[r][3]) + (rings[r + 1][2] - rings[r + 1][3])) / 4;
      const cx = m.reduce((s, p) => s + p[0], 0) / 4, cz = m.reduce((s, p) => s + p[2], 0) / 4 - mid;
      quad([R[r][i], R[r][j], R[r + 1][j], R[r + 1][i]], [cx, 0, cz], c);
    }
    const top = R[R.length - 1], cap = paint(R.length - 1, 0);
    if (cap) quad(top, [0, 1, 0], cap);
    return geo;
  };
  const GLYPHS = { B: ["110", "101", "110", "101", "110"], I: ["111", "010", "010", "010", "111"], G: ["01110", "10000", "10111", "10001", "01110"], T: ["111", "010", "010", "010", "010"], C: ["011", "100", "100", "100", "011"], O: ["111", "101", "101", "101", "111"], N: ["10001", "11001", "10101", "10011", "10001"] };
  const CROWN = [[0.355, 0.255, 0.305, 0.2, 0.07], [0.47, 0.255, 0.305, 0.2, 0.07], [0.545, 0.2, 0.25, 0.15, 0.07], [0.575, 0.12, 0.17, 0.08, 0.05]];
  const snapback = (top, side, under, button, text, ink) => {
    const parts = [loft(CROWN, (r, i) => [r === 0 ? side : i % 2 ? top : side]), loft(CROWN.map(([y, hw, hf, hb, c]) => [y, hw - 0.012, hf - 0.012, hb - 0.012, c]), () => [side], true)];
    const brim = (() => {
      const g = BL.models.geometry(), R = BL.math.hexToRgb, W = 0.23, H = 0.028, z0 = 0, z1 = 0.22, wf = 0.2;
      const p = [[-W, -H / 2, z0], [W, -H / 2, z0], [wf, -H / 2, z1], [-wf, -H / 2, z1], [-W, H / 2, z0], [W, H / 2, z0], [wf, H / 2, z1], [-wf, H / 2, z1]].map(([x, y, z]) => BL.models.pushVert(g, x, y, z));
      BL.models.face(g, [p[4], p[7], p[6], p[5]], R(top));
      BL.models.face(g, [p[0], p[1], p[2], p[3]], R(under));
      BL.models.face(g, [p[3], p[2], p[6], p[7]], R(side));
      BL.models.face(g, [p[0], p[3], p[7], p[4]], R(side));
      BL.models.face(g, [p[2], p[1], p[5], p[6]], R(side));
      BL.models.face(g, [p[1], p[0], p[4], p[5]], R(side));
      return g;
    })();
    parts.push(moved(turnedX(brim, 0.16), 0, 0.37, 0.27));
    parts.push(b(0.05, 0.025, 0.05, button, 0, 0.59, 0.045));
    parts.push(b(0.2, 0.04, 0.02, "#2a2a2a", 0, 0.4, -0.207), b(0.05, 0.03, 0.025, "#bfbfbf", 0.07, 0.4, -0.212));
    if (text) {
      const px = 0.0088, widthOf = (ch) => (GLYPHS[ch] ? GLYPHS[ch][0].length : 3) + 1;
      let x0 = -([...text].reduce((w, ch) => w + widthOf(ch), 0) - 1) * px / 2;
      for (const ch of text) {
        const g = GLYPHS[ch];
        if (g) g.forEach((row, r) => [...row].forEach((on, cc) => { if (on === "1") parts.push(b(px, px, 0.008, ink, x0 + (cc + 0.5) * px, 0.44 - r * px, 0.307)); }));
        x0 += widthOf(ch) * px;
      }
    }
    return moved(merge(...parts), 0, 0, -0.045);
  };
  const MASK = [[-0.09, 0.19, 0.22, 0.14, 0.05], [-0.02, 0.235, 0.27, 0.185, 0.07], [0.08, 0.245, 0.285, 0.2, 0.08], [0.33, 0.245, 0.285, 0.2, 0.08], [0.37, 0.235, 0.245, 0.19, 0.07], [0.44, 0.215, 0.225, 0.175, 0.07]];
  const heads = new Map();
  const maskHead = (h, closed) => {
    const key = h + (closed ? ":closed" : "");
    if (!heads.has(key)) {
      const paint = (r, i) => [r === 0 ? ORANGE_DK : r === 2 && i % 2 ? "#f26a1a" : ORANGE];
      heads.set(key, merge(
        loft(MASK.map(([y, hw, hf, hb, c]) => [y * h, hw * h, hf * h, hb * h, c * h]), paint),
        box({ w: 0.08 * h, h: 0.11 * h, d: 0.04 * h, color: ORANGE, offset: { x: 0, y: 0.2 * h, z: 0.3 * h } })));
    }
    return heads.get(key);
  };
  const gear = cached(() => merge(
    b(0.21, 0.1, 0.03, "#0b0b0d", -0.12, 0.25, 0.3), b(0.21, 0.1, 0.03, "#0b0b0d", 0.12, 0.25, 0.3),
    b(0.46, 0.025, 0.035, "#2a2a2e", 0, 0.297, 0.3), ...[-1, 1].flatMap((s) => [b(0.035, 0.04, 0.035, "#2a2a2e", s * 0.24, 0.28, 0.3), b(0.018, 0.026, 0.3, "#2a2a2e", s * 0.255, 0.285, 0.15)])));
  const cap = cached(() => merge(
    snapback(BLK, "#1c1c1f", "#0e0e10", BLK, "", ""),
    b(0.12, 0.035, 0.008, "#e8e8e8", 0, 0.43, 0.263)));
  const NUT = [
    "..aabbbbbb.....",
    ".cddeeeeeeb....",
    "cddeeeeeeeb....",
    "cddeeeeeeeb....",
    "cddeeeeeeb.....",
    "cddeeeeeeb.....",
    "cddeeeeeeb.....",
    "cddeeeebb......",
    "cddeeeeeeb.....",
    "cdddeeeeeb.....",
    "cdddeeeeeebbb..",
    "cdddddeeeeejjb.",
    ".cdddddeeeeeeeb",
    ".cdddddddeeeeeb",
    "..cdddddddddddb",
    "...cddddddddda.",
    "....ccaaaaaaa.."
  ];
  const SHADES = [
    "kkkkkkkkkkkkkkkkkkkkkkkkkk",
    "kkwkwkkkkkkk..kkwkwkkkkkkk",
    ".kkwkwkkkkkk..kkkwkwkkkkk.",
    "..kkwkwkkkk....kkkwkwkkk..",
    "...kkkkkkk......kkkkkkk..."
  ];
  const TILT = 0, TURN = Math.PI;
  const INK = { a: "#ba9663", b: "#e3d3b5", c: "#b08c5b", d: "#c6a980", e: "#dcc099", j: "#f7f8f3", k: "#000000", w: "#ffffff" };
  const cashew = byH((u) => {
    const p = 0.42 * u, low = 15 * u, top = low + NUT.length * p, parts = [b(0.8 * u, low + 3 * u, 0.8 * u, "#6b4a2b", 0, (low - 3 * u) / 2, 0), b(1 * u, 0.5 * u, 1 * u, "#3a2a1c", 0, -2.9 * u, 0), b(1.3 * u, 0.6 * u, 1.3 * u, "#3a2a1c", 0, low - 0.6 * u, 0)];
    const runs = (rows, size, x0, y0, z, d) => rows.forEach((row, r) => {
      let x = 0;
      while (x < row.length) {
        const ch = row[x];
        if (ch === ".") { x++; continue; }
        let e = x;
        while (e + 1 < row.length && row[e + 1] === ch) e++;
        parts.push(b((e - x + 1) * size, size, d, INK[ch], x0 + ((x + e) / 2) * size, y0 - r * size, z));
        x = e + 1;
      }
    });
    const stick = parts.splice(0, 3);
    runs(NUT, p, -7 * p, top - p / 2, 0, 2.4 * p);
    runs(SHADES, p * 0.4073, -7.5 * p + 0.014 * p + p * 0.2036, top - 4.94 * p - p * 0.2055, 1.35 * p, 0.5 * p);
    runs(SHADES.map((row) => [...row].reverse().join("")), p * 0.4073, -7.5 * p + 0.014 * p + p * 0.2036, top - 4.94 * p - p * 0.2055, -1.35 * p, 0.5 * p);
    const mid = low;
    return merge(...stick, moved(turnedY(turnedX(moved(merge(...parts), 0, -mid, 0), TILT), TURN), 0, mid, 0));
  });
  const DRESS = {
    torso(k, v) { v.fill(0, 8, 0, 7, 0, 5, k.color(BLK)); v.fill(0, 8, 3, 3, 0, 5, k.color("#202024")); },
    gear(k) { arms(k, BLK, 2); legs(k, "#18181b", "#0e0e10"); },
    club: (k) => ({ default: cashew(k.h), rest: { x: 0, y: Math.PI / 2, z: 0.24 }, carry: { x: 0, y: Math.PI / 2, z: 0.95 } }),
    model(k, wear) {
      const g = maskHead(k.h);
      return { ...wear(), headOpen: g, headClosed: maskHead(k.h, true), portrait: g };
    },
    hatNodes(k) { onHead(k, cap()); },
    headgear(k) { onHead(k, gear()); }
  };
  BL.characters.add({
    handle: "callebtc",
    display: "Calle",
    joined: 1796256000,
    lastCommit: 1796256000,
    look: {
      skin: "#e2ad84",
      hair: "#2a2a2a",
      fur: "#141416",
      face: "nose",
      cleanShaven: true,
      bald: true,
      stoneAxe: true
    },
    voice: {
      poke: "Cashews. Best of the nuts.",
      idle: [
        "Ooga mint nuts. Nuts are ecash.",
        "Trust Ooga, bro. Ooga from KPMG.",
        "No internet? Ooga mesh.",
        "Read the NUTs, Ooga.",
        "Mint sign blind. Mint see nothing.",
        "Small nut. Big privacy."
      ]
    },
    dress: DRESS
  });
})();
