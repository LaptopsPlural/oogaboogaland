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
  const plate = (hw, hh, c, y, z, d, color, glow) => {
    const geo = BL.models.geometry(), o = [[hw - c, hh], [hw, hh - c], [hw, -hh + c], [hw - c, -hh], [-hw + c, -hh], [-hw, -hh + c], [-hw, hh - c], [-hw + c, hh]];
    const back = o.map(([x, yy]) => BL.models.pushVert(geo, x, y + yy, z)), front = o.map(([x, yy]) => BL.models.pushVert(geo, x, y + yy, z + d));
    const rgb = BL.math.hexToRgb(color);
    for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; BL.models.face(geo, [back[j], back[i], front[i], front[j]], rgb, glow || 0); }
    BL.models.face(geo, front.slice().reverse(), rgb, glow || 0);
    BL.models.face(geo, back, rgb, glow || 0);
    return geo;
  };
  const SHAPE = [[-0.07, 0.25, 0.29, 0.2, 0.07], [0, 0.3, 0.37, 0.24, 0.09], [0.07, 0.305, 0.375, 0.245, 0.09], [0.36, 0.305, 0.375, 0.245, 0.09], [0.48, 0.26, 0.32, 0.2, 0.09], [0.55, 0.17, 0.22, 0.12, 0.06]];
  const collar = (color, trim) => merge(
    turnedY(lathe({ profile: [[0.25, -0.1], [0.3, -0.09], [0.31, -0.04], [0.27, -0.02], [0.24, -0.03]], segments: 8, color }), Math.PI / 8),
    turnedY(lathe({ profile: [[0.305, -0.075], [0.315, -0.07], [0.315, -0.055], [0.305, -0.05]], segments: 8, color: trim }), Math.PI / 8));
  const helmet = cached(() => {
    const WHITE = "#f3f2ec", SHADE = "#dedcd3", GREY = "#a9a8a2";
    const shellPaint = (r, i) => r === 0 ? [GREY] : [i % 2 ? WHITE : SHADE];
    const box2 = (s, light) => merge(
      plate(0.05, 0.075, 0.02, 0.25, 0, 0.1, SHADE),
      b(0.03, 0.03, 0.03, light, 0, 0.32, 0.03, 0.9)
    );
    const side = (s, light) => moved(turnedY(box2(s, light), s * Math.PI / 2), s * 0.305, 0, 0.06);
    return merge(
      loft(SHAPE, shellPaint),
      plate(0.24, 0.155, 0.06, 0.22, 0.372, 0.02, GREY),
      plate(0.215, 0.13, 0.05, 0.22, 0.385, 0.025, "#d9a52a", 0.35),
      moved(turnedZ(b(0.05, 0.2, 0.01, "#ffe39a", 0, 0, 0, 0.6), 0.6), -0.09, 0.25, 0.412),
      moved(turnedZ(b(0.02, 0.14, 0.01, "#ffe39a", 0, 0, 0, 0.6), 0.6), -0.035, 0.24, 0.412),
      moved(turnedX(b(0.5, 0.03, 0.09, WHITE, 0, 0, 0), -0.35), 0, 0.395, 0.38),
      side(-1, "#ff3b30"), side(1, "#3bd16f"),
      b(0.08, 0.04, 0.06, GREY, 0, 0.57, 0.08), b(0.05, 0.025, 0.01, "#fff6c8", 0, 0.57, 0.112, 0.9),
      moved(turnedZ(b(0.014, 0.2, 0.014, GREY, 0, 0.1, 0), 0.25), -0.26, 0.45, -0.05),
      b(0.03, 0.03, 0.03, "#ff3b30", -0.285, 0.645, -0.05, 0.9),
      collar(GREY, "#f7931a"));
  });
  const flag = byH((u) => {
    const B = "#ffffff", O = "#f7931a", z = 0.25 * u, at = (x, y) => [x * u, y * u];
    const glyph = [[-0.4, 0, 0.5, 2.6], [0.1, 1.15, 0.9, 0.4], [0.1, -1.15, 0.9, 0.4], [0.1, 0, 0.8, 0.4], [0.6, 0.6, 0.4, 0.8], [0.65, -0.6, 0.4, 0.8], [-0.2, 1.5, 0.2, 0.5], [0.2, 1.5, 0.2, 0.5], [-0.2, -1.5, 0.2, 0.5], [0.2, -1.5, 0.2, 0.5]]
      .flatMap(([x, y, w, h]) => [b(w * u, h * u, 0.2 * u, B, (-3.4 - x) * u, (15.6 + y) * u, z), b(w * u, h * u, 0.2 * u, B, (-3.0 + x) * u, (15.6 + y) * u, -z)]);
    const flagGeo = merge(
      b(0.6 * u, 21 * u, 0.6 * u, "#c9c9c9", 0, 8 * u, 0),
      turnedY(merge(
        b(6.2 * u, 0.4 * u, 0.4 * u, "#c9c9c9", -3.1 * u, 18.3 * u, 0),
        b(6 * u, 4.6 * u, 0.2 * u, O, -3.2 * u, 15.8 * u, 0),
        ...glyph), -Math.PI / 2));
    flagGeo.combatTurn = Math.PI / 2;
    return flagGeo;
  });
  const pack = (slim, u) => {
    const T = BL.heroBody.trunk(slim), y = T.belt + (T.top - T.belt) * 0.5, back = Math.min(T.back(y + 1.6), T.back(y), T.back(y - 1.6));
    const W = 3.8, H = 4.2, D = 1.5, z = back - D / 2 + 0.05;
    const at = (w, h, d, color, x, yy, zz, glow) => box({ w: w * u, h: h * u, d: d * u, color, emissive: glow || 0, offset: { x: x * u, y: yy * u, z: zz * u } });
    return merge(
      at(W, H, D, "#e1e1dc", 0, y, z),
      at(W + 0.2, 0.35, D + 0.2, "#b9b9b4", 0, y + H / 2 - 0.2, z),
      at(W * 0.8, 0.5, 0.1, "#d4202a", 0, y + 0.9, z - D / 2 - 0.05),
      at(1.1, 0.7, 0.12, "#3bd16f", -0.9, y - 0.6, z - D / 2 - 0.06, 0.5),
      at(1.1, 0.7, 0.12, "#f7931a", 0.9, y - 0.6, z - D / 2 - 0.06, 0.5),
      at(W * 0.7, 0.3, 0.12, "#8c8c88", 0, y - H / 2 + 0.4, z - D / 2 - 0.06));
  };
  const DRESS = {
    torso(k, v) {
      v.fill(0, 8, 0, 7, 0, 5, k.color("#f1f1ee"));
      v.fill(0, 8, 3, 3, 0, 5, k.color("#b9b9b4"));
      v.fill(1, 2, 6, 6, 5, 5, k.color("#f7931a"));
      v.fill(5, 7, 5, 6, 5, 5, k.color("#b9b9b4"));
    },
    gear(k) { arms(k, "#f1f1ee", 2, "#e1e1dc"); legs(k, "#f1f1ee", "#b9b9b4"); },
    club: (k) => ({ default: flag(k.h), rest: { x: 0, y: Math.PI / 2, z: 0.24 }, carry: { x: 0, y: Math.PI / 2, z: 0.95 } }),
    model(k, wear) {
      const body = wear();
      body.torso = merge(body.torso, pack(k.traits.slim, k.u));
      return body;
    },
    headgear(k) { onHead(k, helmet()); }
  };
  BL.characters.add({
    handle: "moonsettler",
    display: "moonsettler",
    joined: 1796256000,
    lastCommit: 1796256000,
    look: {
      skin: "#e1b38f",
      hair: "#2a2a2a",
      fur: "#f1f1ee",
      face: "nose",
      cleanShaven: true,
      bald: true,
      stoneAxe: true,
      height: 1.1
    },
    voice: {
      poke: "Ooga settle moon.",
      idle: [
        "Pair commit. Two rocks, one knot.",
        "CTV and CSFS. Simple stick.",
        "LNHANCE when, Ooga?",
        "Moon is nice. Fees are low.",
        "One small step for Ooga.",
        "Ooga plant flag. Ooga stay."
      ]
    },
    dress: DRESS
  });
})();
