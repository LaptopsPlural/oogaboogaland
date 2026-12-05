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
  const plate = (color, x0, x1, y0, y1, z0, z1) => box({ w: (x1 - x0) * U, h: (y1 - y0) * U, d: (z1 - z0) * U, color, offset: { x: (x0 + x1) / 2 * U, y: (y0 + y1) / 2 * U, z: (z0 + z1) / 2 * U } });
  const BEARD = () => {
    const dark = "#3b2f28", mid = "#4d3e34";
    return [
      plate(dark, -2.5, 2.5, -0.6, 2.75, 4, 4 + 1.5 * P),
      plate(dark, -2.5, 2.5, -0.6 - P, -0.6, 2.2, 4 + P),
      plate(dark, -2.5 - P, -2.5, -0.6, 2.6, 2.5, 4), plate(dark, 2.5, 2.5 + P, -0.6, 2.6, 2.5, 4),
      plate(mid, -3.5, -2.5, -0.3, 3.2, 3, 3 + P), plate(mid, 2.5, 3.5, -0.3, 3.2, 3, 3 + P),
      plate(mid, -3.5 - P, -3.5, -0.3, 3, -0.5, 3), plate(mid, 3.5, 3.5 + P, -0.3, 3, -0.5, 3),
      plate(mid, -3.5, 3.5, -0.3 - P, -0.3, -0.5, 3)
    ];
  };
  const glasses = cached(() => {
    const F = "#26282d", Z = 0.272, rim = (x) => merge(b(0.165, 0.028, 0.022, F, x, 0.27, Z), b(0.165, 0.012, 0.018, F, x, 0.145, Z),
      b(0.014, 0.13, 0.018, F, x - 0.076, 0.205, Z), b(0.014, 0.13, 0.018, F, x + 0.076, 0.205, Z));
    return merge(rim(-0.135), rim(0.135),
      b(0.016, 0.03, 0.03, F, -0.052, 0.255, 0.3), b(0.016, 0.03, 0.03, F, 0.052, 0.255, 0.3), b(0.12, 0.014, 0.05, F, 0, 0.274, 0.295),
      ...[-1, 1].flatMap((s) => [b(0.03, 0.028, 0.022, F, s * 0.222, 0.27, Z), b(0.014, 0.02, 0.29, F, s * 0.231, 0.27, Z - 0.145)]),
      ...BEARD());
  });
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
  const cap = cached(() => snapback("#d8262c", "#c22127", "#2f6b3a", "#b41d22", "BIG BITCOIN", "#f4f2ec"));
  const blade = (pts, t, color) => {
    const geo = BL.models.geometry(), rgb = BL.math.hexToRgb(color);
    const f = pts.map(([x, y]) => BL.models.pushVert(geo, x, y, t / 2)), k = pts.map(([x, y]) => BL.models.pushVert(geo, x, y, -t / 2));
    BL.models.face(geo, f, rgb);
    BL.models.face(geo, k.slice().reverse(), rgb);
    for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; BL.models.face(geo, [k[i], k[j], f[j], f[i]], rgb); }
    return geo;
  };
  const anchor = byH((u) => {
    const IRON = "#3d4147", DARK = "#2b2e33", RUST = "#7a4a2c", R = 3.6 * u, CY = 9.4 * u;
    const arc = (s) => tube({ rings: 14, segments: 8,
      path: (t) => { const a = Math.PI / 2 - t * 1.75; return { x: s * Math.cos(a) * R, y: CY + Math.sin(a) * R, z: 0 }; },
      radius: (t) => (0.62 - 0.22 * t) * u, colorFn: (t) => (t > 0.55 && t < 0.62 ? RUST : IRON) });
    const tipA = Math.PI / 2 - 1.75, tx = Math.cos(tipA) * R, ty = CY + Math.sin(tipA) * R;
    const fluke = (s) => moved(turnedZ(blade([[0, 2.2 * u], [1.25 * u, -0.2 * u], [0.45 * u, -0.9 * u], [0, -0.4 * u], [-0.45 * u, -0.9 * u], [-1.25 * u, -0.2 * u]], 0.45 * u, DARK), s * (Math.PI - (tipA - Math.PI / 2)) * -1 + (s > 0 ? 0 : 0)), s * tx, ty, 0);
    return merge(
      moved(turnedX(torus(1.35 * u, 0.32 * u, IRON, 0, 16, 8), Math.PI / 2), 0, -1.6 * u, 0),
      lathe({ profile: [[0, -0.3 * u], [0.5 * u, -0.3 * u], [0.55 * u, 0.4 * u], [0, 0.4 * u]], segments: 8, color: DARK }),
      lathe({ profile: [[0.52 * u, 0.4 * u], [0.6 * u, 8 * u], [0.78 * u, 12.4 * u], [0, 13.3 * u]], segments: 8, color: IRON }),
      lathe({ profile: [[0.62 * u, 4.2 * u], [0.66 * u, 4.6 * u], [0.62 * u, 5 * u]], segments: 8, color: RUST }),
      moved(turnedX(lathe({ profile: [[0.3 * u, -1.15 * u], [0.4 * u, 0], [0.3 * u, 1.15 * u]], segments: 8, color: DARK }), Math.PI / 2), 0, 1.5 * u, 0),
      b(0.5 * u, 0.5 * u, 0.5 * u, DARK, 0, 1.5 * u, 1.2 * u), b(0.5 * u, 0.5 * u, 0.5 * u, DARK, 0, 1.5 * u, -1.2 * u),
      arc(1), arc(-1),
      blade([[-0.8 * u, 12.5 * u], [0.8 * u, 12.5 * u], [0.5 * u, 13.4 * u], [-0.5 * u, 13.4 * u]], 1.3 * u, DARK),
      fluke(1), fluke(-1));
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
      v.fill(0, 8, 1, 7, 0, 5, k.color("#22325a"));
      v.fill(3, 5, 5, 7, 5, 5, k.color("#f4f4f0"));
      v.set(4, 7, 5, k.color("#f4f4f0"));
      v.fill(0, 8, 0, 0, 0, 5, k.color("#3b4150"));
    },
    gear(k) { arms(k, "#22325a", 2); legs(k, "#3b4150", "#2a1d14"); },
    club: (k) => ({ default: anchor(k.h), rest: { x: 0.3, z: 0 }, carry: { x: 0.95, z: 0 } }),
    model(k, wear) {
      const body = wear();
      body.torso = merge(body.torso, belt(k.traits.slim, k.u));
      return body;
    },
    hatNodes(k) { onHead(k, cap()); },
    headgear(k) { onHead(k, glasses()); }
  };
  BL.characters.add({
    handle: "rob1ham",
    display: "Rob Hamilton",
    joined: 1788566554,
    lastCommit: 1788583777,
    look: {
      skin: "#efc3a0",
      hair: "#2a2420",
      fur: "#3b4150",
      face: "smirk",
      bald: true
    },
    voice: {
      poke: "Ooga find bug!",
      idle: [
        "Ooga find bug. Ooga fix bug.",
        "Many keys. One vault.",
        "Miniscript: small rocks, big safety.",
        "Drop anchor. Keys stay safe.",
        "Red team never sleep.",
        "First commit in Core. Ooga proud."
      ]
    },
    dress: DRESS
  });
})();
