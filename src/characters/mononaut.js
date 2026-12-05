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
  const TEAL = "#a8e0e0", TEAL_DK = "#2f7c80";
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
  const MSHAPE = [[-0.07, 0.25, 0.29, 0.2, 0.07], [0.03, 0.305, 0.375, 0.245, 0.09], [0.4, 0.305, 0.375, 0.245, 0.09], [0.48, 0.26, 0.32, 0.2, 0.09], [0.55, 0.17, 0.22, 0.12, 0.06]];
  const windowRim = () => {
    const [, hw, hf, , c] = MSHAPE[1], P = [[-hw, hf - c], [-hw + c, hf], [hw - c, hf], [hw, hf - c]];
    const seg = [0, 1, 2].map((k) => Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1])), L = seg[0] + seg[1] + seg[2];
    const along = (s) => {
      let k = 0;
      while (k < 2 && s > seg[k]) { s -= seg[k]; k++; }
      const t = Math.max(0, Math.min(1, s / seg[k])), dx = P[k + 1][0] - P[k][0], dz = P[k + 1][1] - P[k][1], n = Math.hypot(dx, dz);
      return [P[k][0] + dx * t + dz / n * 0.012, P[k][1] + dz * t - dx / n * 0.012];
    };
    const cs = L / 2, a = L / 2, cy = 0.215, bh = 0.185;
    return tube({ rings: 120, segments: 6, radius: () => 0.03, colorFn: () => TEAL_DK,
      path: (t) => {
        const th = t * Math.PI * 2, cx = Math.cos(th), sy = Math.sin(th);
        const s = cs + a * Math.sign(cx) * Math.pow(Math.abs(cx), 0.12), y = cy + bh * Math.sign(sy) * Math.pow(Math.abs(sy), 0.12);
        const [x, z] = along(s);
        return { x, y, z };
      } });
  };
  const helmet = cached(() => {
    const open = (r, i) => r === 1 && (i === 6 || i === 7 || i === 0);
    const outer = (r, i) => open(r, i) ? null : r === 0 ? [TEAL_DK] : r >= 3 ? [i % 2 ? "#bfeaea" : TEAL] : [i % 2 ? TEAL : "#97d3d3"];
    const inner = MSHAPE.map(([y, hw, hf, hb, c]) => [y, hw - 0.02, hf - 0.02, hb - 0.02, c]);
    const vent = (s) => moved(turnedZ(lathe({ profile: [[0, 0], [0.075, 0], [0.075, 0.025], [0.055, 0.04], [0, 0.04]], segments: 8, color: TEAL_DK }), -s * Math.PI / 2), s * 0.305, 0.24, -0.05);
    return merge(
      loft(MSHAPE, outer),
      loft(inner, (r, i) => open(r, i) || r === MSHAPE.length - 1 && i ? null : ["#123536"], true),
      windowRim(),
      vent(-1), vent(1),
      b(0.06, 0.04, 0.06, TEAL_DK, 0, 0.57, 0.04), b(0.03, 0.02, 0.03, "#9be04a", 0, 0.6, 0.04, 0.8),
      collar(TEAL_DK, "#e8eef0"),
      b(0.22, 0.12, 0.05, "#c99a6c", 0, 0.1, 0.29),
      b(0.11, 0.045, 0.02, "#d9556a", 0, 0.08, 0.32));
  });
  const TAIL = [[0.02, -0.04], [0, -0.16], [-0.08, -0.27], [-0.14, -0.39], [-0.12, -0.5], [-0.03, -0.58], [0.09, -0.6], [0.19, -0.55], [0.22, -0.46], [0.17, -0.4], [0.11, -0.43]];
  const tails = new Map();
  const tail = (k) => {
    const key = k.h + ":" + k.legH;
    if (!tails.has(key)) {
      const h = k.h, n = TAIL.length - 1;
      const path = (t) => {
        const f = Math.min(n - 1e-6, t * n), i = Math.floor(f), s = f - i;
        const p0 = TAIL[Math.max(0, i - 1)], p1 = TAIL[i], p2 = TAIL[i + 1], p3 = TAIL[Math.min(n, i + 2)];
        const cr = (a, b, c, d) => 0.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (3 * b - a - 3 * c + d) * s * s * s);
        return { x: 0, y: cr(p0[0], p1[0], p2[0], p3[0]) * h, z: cr(p0[1], p1[1], p2[1], p3[1]) * h };
      };
      const geo = BL.models.geometry(), RINGS = 64, SIDES = 8, rings = [], R = BL.math.hexToRgb;
      for (let r = 0; r <= RINGS; r++) {
        const t = r / RINGS, p = path(t), q = path(Math.min(1, t + 0.01)), o = path(Math.max(0, t - 0.01));
        let ty = q.y - o.y, tz = q.z - o.z;
        const tl = Math.hypot(ty, tz) || 1; ty /= tl; tz /= tl;
        const rad = (t < 0.08 ? 0.05 : 0.042 - 0.02 * t) * h, ring = [];
        for (let k = 0; k < SIDES; k++) {
          const a = k / SIDES * Math.PI * 2, cx = Math.cos(a), sn = Math.sin(a);
          ring.push(BL.models.pushVert(geo, cx * rad, p.y + sn * rad * -tz, p.z + sn * rad * ty));
        }
        rings.push({ ring, p, t });
      }
      const pos = (k) => [geo.verts[k * 3], geo.verts[k * 3 + 1], geo.verts[k * 3 + 2]];
      for (let r = 0; r < RINGS; r++) for (let k = 0; k < SIDES; k++) {
        const A = rings[r].ring, B = rings[r + 1].ring, n = (k + 1) % SIDES, ids = [A[k], A[n], B[n], B[k]];
        const P0 = pos(ids[0]), P1 = pos(ids[1]), P2 = pos(ids[2]), c = rings[r].p;
        const u = [P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]], w = [P2[0] - P0[0], P2[1] - P0[1], P2[2] - P0[2]];
        const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], out = [P0[0], P0[1] - c.y, P0[2] - c.z];
        const col = R(rings[r].t > 0.95 ? "#3e2614" : "#5b3a1f");
        BL.models.face(geo, nn[0] * out[0] + nn[1] * out[1] + nn[2] * out[2] > 0 ? ids : ids.slice().reverse(), col);
      }
      const tip = rings[RINGS].ring.slice(), end = rings[RINGS].p, q2 = path(0.99);
      const tipOut = [0, end.y - q2.y, end.z - q2.z], T0 = pos(tip[0]), T1 = pos(tip[1]), T2 = pos(tip[2]);
      const cu = [T1[0] - T0[0], T1[1] - T0[1], T1[2] - T0[2]], cw = [T2[0] - T0[0], T2[1] - T0[1], T2[2] - T0[2]];
      const cn = [cu[1] * cw[2] - cu[2] * cw[1], cu[2] * cw[0] - cu[0] * cw[2], cu[0] * cw[1] - cu[1] * cw[0]];
      BL.models.face(geo, cn[1] * tipOut[1] + cn[2] * tipOut[2] > 0 ? tip : tip.reverse(), R("#3e2614"));
      tails.set(key, geo);
    }
    return tails.get(key);
  };
  const FEE = ["#5b2aa6", "#4a3cc0", "#2f66d0", "#1f93b8", "#1fae8c", "#4cc85a", "#a6dd3c"];
  const feed = byH((u) => {
    const S = 4.6 * u, CY = 10.4 * u, n = 5, t = S / n, parts = [];
    const ink = (row, col, f) => FEE[Math.min(6, Math.max(0, row + ((col * 7 + f * 3 + row * 5) % 3) - 1))];
    for (let f = 0; f < 4; f++) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const tile = b(t * 0.84, t * 0.84, 0.25 * u, ink(r, c, f), (c - 2) * t, CY - S / 2 + (r + 0.5) * t, S / 2 + 0.06 * u, 0.55);
      parts.push(turnedY(tile, f * Math.PI / 2));
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) parts.push(b(t * 0.84, 0.25 * u, t * 0.84, ink(5, c + r, 4), (c - 2) * t, CY + S / 2 + 0.06 * u, (r - 2) * t, 0.55));
    const drop = (x, y, z, col, sz) => moved(turnedY(turnedX(b(sz * u, sz * u, sz * u, col, 0, 0, 0, 0.8), 0.5), 0.7), x * u, y * u, z * u);
    return merge(
      b(0.75 * u, 9 * u, 0.75 * u, "#1d2e3a", 0, 3.4 * u, 0),
      b(1 * u, 2.6 * u, 1 * u, TEAL_DK, 0, 0.3 * u, 0),
      b(1.2 * u, 0.6 * u, 1.2 * u, "#9be04a", 0, -1.1 * u, 0, 0.6),
      b(2.2 * u, 0.6 * u, 2.2 * u, TEAL_DK, 0, 7.8 * u, 0),
      b(S, S, S, "#14182a", 0, CY, 0),
      ...parts,
      drop(-0.8, 14.2, 0.4, FEE[6], 0.9), drop(1, 15.4, -0.5, FEE[4], 0.75), drop(-0.2, 16.6, 0.2, FEE[2], 0.6));
  });
  const DRESS = {
    torso(k, v) {
      v.fill(0, 8, 3, 7, 0, 5, k.color("#e8eef0"));
      v.fill(3, 5, 5, 6, 5, 5, k.color(TEAL_DK));
      v.fill(0, 8, 0, 2, 0, 5, k.color("#e8eef0"));
    },
    gear(k) { arms(k, "#e8eef0", 2, "#5b3a1f"); legs(k, "#e8eef0", TEAL_DK); },
    club: (k) => ({ default: feed(k.h), rest: { x: 0.3, z: 0 }, carry: { x: 0.95, z: 0 } }),
    headgear(k) { onHead(k, helmet()); },
    extras(k) { addChild(k.root, createNode({ geometry: tail(k) })); }
  };
  BL.characters.add({
    handle: "mononaut",
    display: "mononaut",
    joined: 1796256000,
    lastCommit: 1796256000,
    look: {
      skin: "#8a5a32",
      hair: "#5b3a1f",
      fur: "#e8eef0",
      face: "nose",
      cleanShaven: true,
      bald: true,
      height: 0.8
    },
    voice: {
      poke: "Ooga see your transaction.",
      idle: [
        "Half the mempool is Binance rocks.",
        "Put on goggles. Too many runes.",
        "Ooga pack the block. Square in square.",
        "Next block soon. Ooga feel it.",
        "The voyage of mononaut go on.",
        "One sat fee. Ooga patient."
      ]
    },
    dress: DRESS
  });
})();
