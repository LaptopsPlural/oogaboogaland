(() => {
  "use strict";
  const BL = window.BL;
  const { box, merge, moved, cached } = BL.models;
  const { createNode, addChild } = BL.scene;
  const b = (w, h, d, color, x, y, z, emissive) => box({ w, h, d, color, emissive, offset: { x, y, z } });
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
      const cx = m.reduce((s, p) => s + p[0], 0) / 4, cz = m.reduce((s, p) => s + p[2], 0) / 4;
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
    parts.push(moved(brim, 0, 0.37, 0.27));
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
  const U = 1 / 16, P = 0.035;
  const pl = (color, x0, x1, y0, y1, z0, z1) => box({ w: (x1 - x0) * U, h: (y1 - y0) * U, d: (z1 - z0) * U, color, offset: { x: (x0 + x1) / 2 * U, y: (y0 + y1) / 2 * U, z: (z0 + z1) / 2 * U } });
  const hair = cached(() => {
    const H = "#2a1f18";
    return merge(
      pl(H, -3.5, 3.5, 1.2, 6.2, -3 - P, -3),
      pl(H, -3.5 - P, 3.5 + P, 6, 6 + P, -3 - P, 3.6),
      ...[-1, 1].flatMap((s) => {
        const x0 = s < 0 ? -3.5 - P : 3.5, x1 = s < 0 ? -3.5 : 3.5 + P;
        return [pl(H, x0, x1, 4, 6.1, -3, 3.4), pl(H, x0, x1, 1.5, 4, -3, 0.2), pl(H, x0, x1, 2.4, 4, 1.6, 2.6)];
      }));
  });
  const cap = cached(() => merge(
    snapback("#f2f2ee", "#e4e4de", "#1f2d4a", "#1f2d4a", "", ""),
    b(0.2, 0.1, 0.012, "#1f2d4a", 0, 0.42, 0.264),
    b(0.14, 0.05, 0.014, "#69be28", 0, 0.42, 0.27)));
  const cards = new Map();
  const idCard = (h) => {
    if (!cards.has(h)) {
      const u = h / 16, s = (w, hh, d, c, x, y, z) => box({ w: w * u, h: hh * u, d: d * u, color: c, offset: { x: x * u, y: y * u, z: z * u } });
      cards.set(h, merge(
        s(0.8, 3, 0.8, "#6b4a2b", 0, 0.5, 0),
        s(5.5, 4, 0.9, "#9a948a", 0, 4.5, 0),
        s(5.9, 4.4, 0.6, "#6f6a62", 0, 4.5, 0),
        s(1.6, 1.8, 0.2, "#c9a27a", -1.6, 4.8, 0.5),
        s(2.2, 0.35, 0.2, "#3a3a3a", 1.1, 5.6, 0.5),
        s(2.2, 0.35, 0.2, "#3a3a3a", 1.1, 4.9, 0.5),
        s(1.4, 0.35, 0.2, "#3a3a3a", 0.7, 4.2, 0.5),
        s(4.4, 0.35, 0.2, "#f7931a", 0, 3.2, 0.5)
      ));
    }
    return cards.get(h);
  };
  const sleeves = (k, color) => {
    const v = BL.models.makeVox(), c = k.color(color);
    v.fill(-1, 3, 0, 1, -1, 3, k.skinJ);
    v.fill(0, 2, 2, 7, 0, 2, k.skinJ);
    v.fill(-1, 3, 8, 10, -1, 3, c);
    const arm = k.vg(v, { x: -1.5 * k.u, y: -11 * k.u, z: -1.5 * k.u });
    k.parts.armR.geometry = k.parts.armL.geometry = arm;
  };
  BL.characters.add({
    handle: "csuwildcat",
    display: "Daniel Buchner",
    joined: 1788116288,
    lastCommit: 1788120245,
    look: { skin: "#e3b08c", hair: "#2a1f18", fur: "#3c3f44", face: "smirk", bald: true },
    voice: {
      poke: "Who is Ooga? Wouldn't you like to know.",
      idle: [
        "Web one. Web two. Web five!",
        "Ooga own Ooga identity.",
        "Ooga anchor name on Bitcoin rock.",
        "Show Ooga your credential.",
        "Web three? Web four? Ooga skip.",
        "Sidetree batch many names. One pebble."
      ]
    },
    dress: {
      torso(k, v) {
        const tee = k.color("#5b5f66");
        v.fill(0, 8, 4, 7, 0, 5, tee);
      },
      gear(k) {
        sleeves(k, "#5b5f66");
        const v = BL.models.makeVox();
        v.fill(0, 3, 2, 4, 0, 3, k.color("#3e5a86"));
        v.fill(0, 3, 0, 1, 0, 5, k.color("#e8e8e4"));
        k.parts.legR.geometry = k.parts.legL.geometry = k.vg(v, { x: -2 * k.u, y: -5 * k.u, z: -2.5 * k.u });
      },
      club: (k) => ({ default: idCard(k.h), rest: { x: 0.3, z: 0 }, carry: { x: 0.95, z: 0 } }),
      hatNodes(k) {
        addChild(k.parts.head, createNode({ scale: { x: k.h, y: k.h, z: k.h }, geometry: cap() }));
      },
      headgear(k) {
        addChild(k.parts.head, createNode({ scale: { x: k.h, y: k.h, z: k.h }, geometry: hair() }));
      }
    }
  });
})();
