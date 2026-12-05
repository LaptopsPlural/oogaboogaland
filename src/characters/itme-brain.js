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
  const U = 1 / 16, P = 0.035;
  const pl = (color, x0, x1, y0, y1, z0, z1) => box({ w: (x1 - x0) * U, h: (y1 - y0) * U, d: (z1 - z0) * U, color, offset: { x: (x0 + x1) / 2 * U, y: (y0 + y1) / 2 * U, z: (z0 + z1) / 2 * U } });
  const HAIR = "#5a3d26", HAIR_LT = "#6e4b30", BAND = "#b9b9b4", BEARD_DK = "#3e2818", BEARD = "#4e3322";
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
  const BEARD_RINGS = [[-0.15, 0.006, 0.262, -0.25, 0.002], [-0.145, 0.06, 0.272, -0.21, 0.025], [-0.11, 0.15, 0.29, -0.03, 0.05], [-0.07, 0.226, 0.3, 0.07, 0.06], [-0.02, 0.234, 0.302, 0.085, 0.06], [0.04, 0.228, 0.298, 0.06, 0.08], [0.09, 0.238, 0.29, 0.05, 0.06], [0.15, 0.238, 0.28, -0.075, 0.02], [0.2, 0.237, 0.236, -0.075, 0.012], [0.285, 0.234, 0.228, -0.08, 0.01]];
  const beardShell = () => loft(BEARD_RINGS, (r, i) => [(r + i) % 2 ? BEARD : BEARD_DK]);
  const X = 3.62, ZB = -3.15, T = 0.06;
  const hairPlates = () => merge(
    pl(HAIR, -X - T, X + T, 1.3, 6.45, ZB - T, ZB),
    pl(HAIR, -X - T, X + T, 6.3, 6.3 + T, ZB - T, 4.06),
    pl(HAIR_LT, -2.6, X + T, 6.3 + T, 6.5, -2.4, 3.2),
    pl(HAIR, -X - T, X + T, 5.55, 6.36, 4.0, 4.06),
    pl(HAIR_LT, -0.6, X + T, 5.8, 6.36, 4.06, 4.09),
    ...[-1, 1].flatMap((s) => {
      const x0 = s < 0 ? -X - T : X, x1 = s < 0 ? -X : X + T, g0 = s < 0 ? -X - 2 * T : X + T, g1 = s < 0 ? -X - T : X + 2 * T;
      return [
        pl(HAIR, x0, x1, 4.2, 6.36, ZB - T, 3.6),
        pl(HAIR, x0, x1, 1.3, 4.3, ZB - T, 0.25),
        pl(HAIR, x0, x1, 3.5, 4.3, 0.15, 1.8),
        pl(BAND, g0, g1, 4.5, 5.9, -1.3, 2.7),
        pl("#9c9a95", g0, g1, 4.5, 5.9, -2.3, -1.25)
      ];
    }));
  const head = cached(() => merge(hairPlates(), beardShell()));
  const shades = cached(() => {
    const F = "#0d0d0f", L = "#18181c", Z = 0.258, lens = (x) => merge(b(0.165, 0.11, 0.02, L, x, 0.215, Z), b(0.165, 0.025, 0.024, F, x, 0.27, Z));
    return merge(lens(-0.135), lens(0.135),
      b(0.016, 0.03, 0.03, F, -0.052, 0.255, 0.285), b(0.016, 0.03, 0.03, F, 0.052, 0.255, 0.285), b(0.12, 0.014, 0.05, F, 0, 0.274, 0.28),
      ...[-1, 1].flatMap((s) => [b(0.03, 0.028, 0.022, F, s * 0.222, 0.27, Z), b(0.014, 0.02, 0.29, F, s * 0.231, 0.27, Z - 0.145)]));
  });
  const belt = (slim, u) => {
    const H = BL.heroBody, T = H.trunk(slim), geo = BL.models.geometry(), d = 0.16;
    const y0 = T.low + 0.15, y1 = y0 + 0.85;
    const oct = (y) => {
      const [hx, hz, cut, cz] = T.ring(y), X = hx + d, Z = hz + d;
      return [[X, Z - cut], [X - cut, Z], [cut - X, Z], [-X, Z - cut], [-X, cut - Z], [cut - X, -Z], [X - cut, -Z], [X, cut - Z]].map(([x, z]) => [x, y, z + cz]);
    };
    const lo = oct(y0), hi = oct(y1);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, mx = (lo[i][0] + lo[j][0]) / 2, mz = (lo[i][2] + lo[j][2]) / 2 - T.ring(y0)[3];
      H.poly(geo, [lo[i], lo[j], hi[j], hi[i]], i % 2 ? "#4f3219" : "#5a3a1e", [mx, 0, mz]);
    }
    const zf = T.face(0, (y0 + y1) / 2, 1) + d + 0.06;
    H.poly(geo, H.rect(-0.62, 0.62, y0 - 0.12, y1 + 0.12, zf), "#c9ccd2", H.FRONT);
    H.poly(geo, H.rect(-0.34, 0.34, y0 + 0.12, y1 - 0.12, zf + 0.02), "#4f3219", H.FRONT);
    H.poly(geo, H.rect(-0.06, 0.06, y0 + 0.12, y1 - 0.12, zf + 0.04), "#9a9da3", H.FRONT);
    for (let i = 0; i < geo.verts.length; i++) geo.verts[i] *= u;
    return geo;
  };
  const DRESS = {
    torso(k, v) {
      const SHIRT = k.color("#6d2330"), SHIRT_DK = k.color("#561b26"), SHIRT_LT = k.color("#7d2a38");
      v.fill(0, 8, 4, 7, 0, 5, SHIRT);
      v.fill(0, 8, 5, 6, 0, 5, (x, y, z) => (x + z) % 3 ? null : SHIRT_LT);
      v.fill(4, 4, 5, 7, 5, 5, SHIRT_DK);
      v.fill(2, 6, 7, 7, 5, 5, SHIRT_DK);
      v.set(3, 7, 5, SHIRT_LT); v.set(5, 7, 5, SHIRT_LT);
      v.fill(0, 8, 1, 3, 0, 5, SHIRT);
      v.fill(0, 8, 0, 0, 0, 5, k.color("#3d4454"));
    },
    gear(k) { arms(k, "#6d2330", 7); legs(k, "#3d4454", "#2a2520"); },
    model(k, wear) {
      const body = wear();
      body.torso = merge(body.torso, belt(k.traits.slim, k.u));
      return body;
    },
    headgear(k) { onHead(k, merge(head(), shades())); }
  };
  BL.characters.add({
    handle: "itme-brain",
    display: "Bryan",
    joined: 1787786027,
    lastCommit: 1788568101,
    look: {
      skin: "#d9a27a",
      hair: "#5a3d26",
      fur: "#3d4454",
      face: "nose",
      cleanShaven: true,
      bald: true
    },
    voice: {
      poke: "Ooga reproducible.",
      idle: [
        "Ooga rebuild cave. Same cave.",
        "Boring computer is good computer.",
        "Ooga brain run in cave, not in cloud.",
        "One bit. Hundred sats.",
        "Ooga train woodcutting to 99.",
        "Nix shell. Ooga has every tool."
      ]
    },
    dress: DRESS
  });
})();
