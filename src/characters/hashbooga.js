(() => {
  "use strict";
  const BL = window.BL;
  const { makeVox, geometry, pushVert, face, box, merge, bevelBox, lathe, noShadow } = BL.models;
  const { createNode, addChild } = BL.scene;
  const { hexToRgb } = BL.math;
  const twins = new Map();
  let slots = null;
  const colors = (k) => {
    if (slots) return slots;
    const pair = (from, to) => {
      const slot = k.color(from);
      twins.set(slot, to);
      return slot;
    };
    return slots = {
      tee: pair("#111111", "#f4f1ea"),
      teeDk: pair("#0a0a0a", "#e4e0d8"),
      collar: pair("#262626", "#d0ccc4"),
      denim: pair("#2b4a86", "#e8772e"),
      denimDk: pair("#213a6b", "#c45f1e"),
      belt: k.color("#1a1a1a"),
      buckle: k.color("#b8b8b8"),
      buckleDk: k.color("#8e8e8e"),
      white: k.color("#eeeeee"),
      sole: k.color("#cfcfcf"),
      heel: k.color("#4a4d52")
    };
  };
  const letter = (side) => {
    const g = geometry(), ink = [140, 144, 150], rows = 9, tall = 1.0, cell = tall / rows, wide = 0.85, stem = 0.23, lean = 0.4;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1), y = (0.5 - t) * tall, shift = (0.5 - t) * lean;
      const mid = -wide / 2 + stem * 0.5 + (wide - stem) * t;
      const y0 = y - cell * 0.51, y1 = y + cell * 0.51;
      for (const [from, to] of [[-wide / 2, -wide / 2 + stem], [wide / 2 - stem, wide / 2], [mid - 0.17, mid + 0.17]]) {
        const z0 = -side * (from + shift), z1 = -side * (to + shift);
        const a = pushVert(g, 0, y0, z0), b = pushVert(g, 0, y0, z1), c = pushVert(g, 0, y1, z1), d = pushVert(g, 0, y1, z0);
        face(g, [a, b, c, d], ink);
        face(g, [a, d, c, b], ink);
      }
    }
    g.castShadow = false;
    g.depthOffset = true;
    return g;
  };
  const GAP = [-0.53, -1.9, -0.85], HOLD = 1.4, TILT = [0.38, 0.3];
  const norm = (v) => { const n = Math.hypot(v[0], v[1], v[2]); return [v[0] / n, v[1] / n, v[2] / n]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const AXIS = norm([-Math.sin(TILT[0]), -Math.sin(TILT[1]), -Math.cos(TILT[0]) * Math.cos(TILT[1])]);
  const SIDE = norm([1 - AXIS[0] * AXIS[0], -AXIS[0] * AXIS[1], -AXIS[0] * AXIS[2]]);
  const DEPTH = cross(SIDE, AXIS);
  const seat = (geo, u, shift = 0) => {
    const v = geo.verts, o = [GAP[0] - HOLD * AXIS[0], GAP[1] - HOLD * AXIS[1], GAP[2] - HOLD * AXIS[2]];
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i] / u, y = v[i + 1] / u + shift, z = v[i + 2] / u;
      const hx = o[0] + x * SIDE[0] + y * AXIS[0] + z * DEPTH[0], hy = o[1] + x * SIDE[1] + y * AXIS[1] + z * DEPTH[1], hz = o[2] + x * SIDE[2] + y * AXIS[2] + z * DEPTH[2];
      v[i] = hz * u;
      v[i + 1] = -hx * u;
      v[i + 2] = -hy * u;
    }
    return geo;
  };
  const tipAt = (u) => {
    const g = { verts: [0, 6.7 * u, 0], faces: [], lines: [] };
    seat(g, u);
    return g.verts;
  };
  const jointGeometry = (u) => seat(merge(
    lathe({ profile: [[0.05 * u, -0.05 * u], [0.2 * u, 0.0], [0.26 * u, 0.3 * u], [0.26 * u, 1.55 * u]], segments: 8, color: "#6b4224" }),
    box({ w: 0.62 * u, h: 0.1 * u, d: 0.62 * u, color: "#4a2c16", offset: { y: 0.1 * u } }),
    lathe({ profile: [[0.26 * u, 1.5 * u], [0.3 * u, 1.65 * u], [0.62 * u, 5.55 * u]], segments: 8, color: "#f1ead8" }),
    lathe({ profile: [[0.3 * u, 1.65 * u], [0.62 * u, 5.55 * u]], segments: 8, color: "#e4dbc5" }),
    lathe({ profile: [[0.6 * u, 5.45 * u], [0.68 * u, 5.7 * u], [0.68 * u, 6.0 * u], [0.55 * u, 6.2 * u]], segments: 8, color: "#555555" }),
    lathe({ profile: [[0.55 * u, 6.1 * u], [0.52 * u, 6.4 * u], [0.3 * u, 6.6 * u], [0, 6.75 * u]], segments: 8, color: "#ff5a1f", emissive: 0.85 }),
    box({ w: 0.36 * u, h: 0.16 * u, d: 0.36 * u, color: "#ff8a3d", emissive: 1, offset: { y: 6.5 * u } })
  ), u);
  const SKIN = "#dcae96";
  const openHand = (stock, u) => {
    const { loft, scaled } = BL.heroBody, g = geometry(), v = stock.verts;
    let top = -Infinity;
    for (let i = 1; i < v.length; i += 3) if (v[i] > top) top = v[i];
    const hs = top / (1.88 * u);
    let hx = 0, hz = -Infinity, edge = -Infinity;
    for (let i = 1; i < v.length; i += 3) if (v[i] > top - 1e-6) { hx = Math.max(hx, Math.abs(v[i - 1]) / (hs * u)); hz = Math.max(hz, v[i + 1] / (hs * u)); }
    for (let i = 1; i < v.length; i += 3) if (v[i] > top - 1e-6 && Math.abs(v[i - 1]) / (hs * u) > hx - 1e-6) edge = Math.max(edge, v[i + 1] / (hs * u));
    const b = hz - edge, upper = 1.18, low = 0.01, eased = upper - (1.6 - hx) / 0.58 > low + 0.2, full = eased ? upper - (1.6 - hx) / 0.58 : low;
    loft(g, [[1.88, hx, hz, b], [upper, hx, hz, b], ...(eased ? [[full, 1.6, 1.2, 0.45, 0, -0.1]] : []), [low, 1.6, 1.2, 0.45, 0, -0.1], [-0.4, 1.6, 0.85, 0.4, 0, -0.45], [-0.85, 1.6, 0.46, 0.2, 0, -0.84]], SKIN);
    const finger = (cx, reach) => loft(g, [[-0.7, 0.41, 0.46, 0.17, cx, -0.84], [-2.1, 0.4, 0.44, 0.17, cx, -0.8], [-3.1 - reach, 0.37, 0.4, 0.16, cx, -0.68], [-3.3 - reach, 0.28, 0.3, 0.12, cx, -0.64]], SKIN);
    finger(-1.19, 0);
    finger(0.13, 0.2);
    loft(g, [[-0.05, 0.52, 1.2, 0.35, 1.075, -0.1], [-1.0, 0.52, 1.2, 0.35, 1.075, -0.1], [-1.45, 0.5, 0.8, 0.35, 1.075, -0.1], [-1.58, 0.42, 0.45, 0.2, 1.075, -0.1]], SKIN);
    loft(g, [[0.9, 0.4, 0.4, 0.16, -1.3, 0.85], [-0.3, 0.38, 0.38, 0.16, -1.2, 0.8], [-1.1, 0.32, 0.34, 0.14, -1.0, 0.75], [-1.5, 0.24, 0.26, 0.1, -0.85, 0.7]], SKIN);
    return scaled(g, hs * u);
  };
  const puff = (u, color) => lathe({ profile: [[0, 0], [0.22 * u, 0.1 * u], [0.2 * u, 0.32 * u], [0.1 * u, 0.48 * u], [0, 0.55 * u]], segments: 6, color });
  const smokeGeometry = (u) => noShadow(merge(
    BL.models.moved(puff(u, "#c2c2c2"), 0.06 * u, 0, 0.05 * u),
    BL.models.moved(puff(0.82 * u, "#cccccc"), 0.22 * u, 0.48 * u, -0.1 * u),
    BL.models.moved(puff(0.62 * u, "#d8d8d8"), -0.08 * u, 0.95 * u, 0.16 * u)
  ));
  const frogPet = (k) => {
    const H = BL.heroBody, u = k.u, h = k.h;
    const G = "#4fd45c", D = "#2d9a3c", B = "#eaf6cc", L = "#a4453a", W = "#f7f5ec", I = "#1a1816", C = "#3aa746";
    const g = geometry();
    H.loft(g, [[0.2, 1.15, 1.05, 0.45, 0, 0.1], [1.2, 1.65, 1.45, 0.6, 0, 0.18], [2.4, 1.7, 1.5, 0.62, 0, 0.15], [3.3, 1.2, 1.15, 0.45, 0, 0.05]], G);
    H.loft(g, [[0.45, 0.9, 0.22, 0.12, 0, 0.95], [1.35, 1.2, 0.26, 0.14, 0, 1.28], [2.25, 1.15, 0.24, 0.14, 0, 1.2], [3.0, 0.7, 0.16, 0.1, 0, 0.85]], B);
    H.loft(g, [[2.85, 1.7, 1.55, 0.6, 0, 0.3], [4.15, 3.05, 2.7, 1.15, 0, 0.55], [5.7, 3.15, 2.8, 1.2, 0, 0.5], [7.0, 2.45, 2.25, 0.95, 0, 0.28], [7.85, 1.1, 1.05, 0.4, 0, 0.06]], G);
    for (const s of [-1, 1]) {
      const cx = s * 1.15, cy = 6.55, cz = 2.15;
      H.loft(g, [[cy - 1.15, 1.15, 1.15, 0.5, cx, cz], [cy - 0.2, 1.35, 1.35, 0.58, cx, cz], [cy + 0.7, 1.2, 1.2, 0.52, cx, cz], [cy + 1.2, 0.4, 0.4, 0.16, cx, cz]], W);
      H.loft(g, [[cy + 0.05, 1.22, 1.22, 0.28, cx, cz + 0.12], [cy + 0.55, 1.28, 1.28, 0.3, cx, cz + 0.18], [cy + 1.15, 0.95, 0.95, 0.22, cx, cz + 0.08], [cy + 1.32, 0.28, 0.28, 0.1, cx, cz]], C);
      const px = cx - 0.42, py = cy - 0.12, pz = cz + 1.05;
      H.loft(g, [[py - 0.38, 0.38, 0.38, 0.16, px, pz], [py, 0.44, 0.44, 0.18, px, pz], [py + 0.38, 0.38, 0.38, 0.16, px, pz]], I);
    }
    const lipP = hexToRgb(L);
    const headAt = (y) => {
      const R = [[2.85, 1.7, 1.55, 0.3], [4.15, 3.05, 2.7, 0.55], [5.7, 3.15, 2.8, 0.5], [7, 2.45, 2.25, 0.28]];
      let i = 1;
      while (i < R.length - 1 && y > R[i][0]) i++;
      const a = R[i - 1], b = R[i], t = (y - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
    };
    const put = (x, y, out) => {
      const [hx, hz, cz] = headAt(y), w = Math.min(1, Math.abs(x) / hx), front = cz + hz, z = front - hz * 0.18 * w * w;
      let nx = 0.32 * (x / hx), nz = 1, nl = Math.hypot(nx, nz);
      nx /= nl;
      nz /= nl;
      return pushVert(g, x + nx * out, y, z + nz * out);
    };
    {
      const half = 2.42, sC = 4.82, sK = 4.52, M = 14, zb = 0.2, rings = [];
      for (let i = 0; i <= M; i++) {
        const s = i / M, x = -half + 2 * half * s, w = x / half, t = Math.pow(Math.sin(s * Math.PI), 0.6);
        const y = sC + (sK - sC) * w * w, pu = 0.7 * t, pl = 0.64 * t, zf = zb + 1.06 * t, zs = zf - 0.035 * t, zm = zb + 0.58 * t;
        rings.push([
          put(x, y + pu * 0.32, zb),
          put(x, y + pu * 0.92, zm * 0.7 + zb * 0.3),
          put(x, y + pu, zm),
          put(x, y + pu * 0.62, zf),
          put(x, y + pu * 0.1, zf),
          put(x, y, zs),
          put(x, y - pl * 0.1, zf),
          put(x, y - pl * 0.62, zf),
          put(x, y - pl, zm),
          put(x, y - pl * 0.92, zm * 0.7 + zb * 0.3),
          put(x, y - pl * 0.32, zb)
        ]);
      }
      for (let i = 0; i < rings.length - 1; i++) {
        const a = rings[i], b = rings[i + 1], n = a.length;
        for (let j = 0; j < n; j++) face(g, [a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]], lipP);
      }
      face(g, rings[0], lipP);
      face(g, rings[rings.length - 1].slice().reverse(), lipP);
    }
    const node = createNode({ position: { x: 0.62 * h, y: -k.legH, z: -0.18 * h }, geometry: H.scaled(g, u) });
    const fore = H.scaled(H.loft(geometry(), [[0, 0.4, 0.44, 0.16], [-1.35, 0.36, 0.4, 0.14], [-1.85, 0.3, 0.34, 0.12], [-2.2, 0.4, 0.46, 0.14, 0, 0.16]], [D, G, G]), u);
    const hind = H.scaled(H.loft(geometry(), [[0, 0.62, 0.74, 0.24, 0, 0.14], [-1.1, 0.8, 0.9, 0.28, 0, 0.32], [-2.0, 0.52, 0.58, 0.2, 0, 0.14], [-2.5, 0.62, 0.8, 0.22, 0, 0.42]], [D, G, G]), u);
    node.legs = [[-0.95, 1.1], [0.95, 1.1], [-1.25, -1.2], [1.25, -1.2]].map(([x, z], i) => {
      const n = createNode({ position: { x: x * u, y: (i < 2 ? 2.2 : 2.5) * u, z: z * u }, geometry: i < 2 ? fore : hind });
      addChild(node, n);
      return n;
    });
    return node;
  };
  const pocketGeo = (cloth, seam, slit, u) => {
    const S = 1.5, B = (w, h, d, color, x, y, z) => box({ w: w * u, h: h * u, d: d * u, color, offset: { x: x * u, y: y * u, z: z * u } });
    return merge(
      B(2.05 * S, 1.85 * S, 0.12, cloth, 0, -0.08 * S, 0.28),
      B(0.12, 1.85 * S, 0.32, cloth, -0.965 * S, -0.08 * S, 0.16),
      B(0.12, 1.85 * S, 0.32, cloth, 0.965 * S, -0.08 * S, 0.16),
      B(2.05 * S, 0.12, 0.32, cloth, 0, -0.965 * S, 0.16),
      B(2.12 * S, 0.1, 0.05, seam, 0, 0.82 * S, 0.35),
      B(2.12 * S, 0.08, 0.05, seam, 0, -0.98 * S, 0.35),
      B(0.08, 1.92 * S, 0.05, seam, -1.02 * S, -0.08 * S, 0.35),
      B(0.08, 1.92 * S, 0.05, seam, 1.02 * S, -0.08 * S, 0.35),
      B(1.72 * S, 0.18, 0.08, slit, 0, 0.78 * S, 0.22)
    );
  };
  const mouseGeo = (u) => {
    const S = 1.5, B = (w, h, d, color, x, y, z) => box({ w: w * u, h: h * u, d: d * u, color, offset: { x: x * u, y: y * u, z: z * u } });
    const fur = "#9a9a9e", furDk = "#7c7c82", pink = "#f2a5b5", blush = "#e88a9a", ink = "#1a1a1a";
    const parts = [
      bevelBox({ w: 0.95 * S * u, h: 0.85 * S * u, d: 0.85 * u, color: fur, bevel: 0.16 * S * u, offset: { y: 1.05 * S * u, z: 0.2 * u } }),
      B(0.32 * S, 0.38 * S, 0.14, furDk, -0.32 * S, 1.52 * S, 0.16),
      B(0.32 * S, 0.38 * S, 0.14, furDk, 0.32 * S, 1.52 * S, 0.16),
      B(0.2 * S, 0.24 * S, 0.08, pink, -0.32 * S, 1.5 * S, 0.26),
      B(0.2 * S, 0.24 * S, 0.08, pink, 0.32 * S, 1.5 * S, 0.26),
      B(0.14 * S, 0.14 * S, 0.08, ink, -0.2 * S, 1.08 * S, 0.6),
      B(0.14 * S, 0.14 * S, 0.08, ink, 0.2 * S, 1.08 * S, 0.6),
      B(0.16 * S, 0.12 * S, 0.1, blush, 0, 0.92 * S, 0.64),
      B(0.3 * S, 0.14 * S, 0.24, fur, -0.48 * S, 0.88 * S, 0.5),
      B(0.3 * S, 0.14 * S, 0.24, fur, 0.48 * S, 0.88 * S, 0.5)
    ];
    for (const s of [-1, 1]) {
      parts.push(B(0.48 * S, 0.05, 0.05, furDk, s * 0.46 * S, 0.96 * S, 0.66));
      parts.push(B(0.44 * S, 0.05, 0.05, furDk, s * 0.44 * S, 0.88 * S, 0.66));
    }
    return merge(...parts);
  };
  const at = (knots, t) => {
    const x = t < 0 ? 0 : t > 1 ? 1 : t;
    let i = 1;
    while (i < knots.length - 1 && x > knots[i][0]) i++;
    const a = knots[i - 1], b = knots[i];
    return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
  };
  const ease = (t) => { const x = t < 0 ? 0 : t > 1 ? 1 : t; return 0.5 - 0.5 * Math.cos(Math.PI * x); };
  const wave = (y, y0, y1, a, b) => a + (b - a) * ease((y - y0) / (y1 - y0));
  const SHOULDER = 7, CROWN = 9.5;
  const dome = (y, w, neck) => y <= SHOULDER ? w : Math.max(neck, w * Math.sqrt(Math.max(0, 1 - ((y - SHOULDER) / (CROWN - SHOULDER)) ** 2)));
  const eggW = (y) => dome(y, y >= 1.55 ? wave(y, 1.55, SHOULDER, 6.55, 6.45) : wave(y, -0.4, 1.55, 6.2, 6.55), 2.44);
  const eggF = (y) => dome(y, y >= 1.55 ? wave(y, 1.55, SHOULDER, 5.55, 4.1) : wave(y, -0.4, 1.55, 4.05, 5.55), 2.2);
  const ringsOf = (verts, u) => {
    const pts = [];
    for (let i = 0; i < verts.length; i += 3) pts.push([verts[i + 1] / u, Math.abs(verts[i]), verts[i + 2]]);
    const ys = Array.from(new Set(pts.map((p) => Math.round(p[0] * 10) / 10))).sort((a, b) => a - b);
    return ys.map((y) => {
      const r = { y, w: 0, f: -1e9, k: 1e9, m: 1 };
      for (const p of pts) if (Math.abs(p[0] - y) <= 0.45) {
        r.w = Math.max(r.w, p[1]);
        r.f = Math.max(r.f, p[2]);
        r.k = Math.min(r.k, p[2]);
      }
      return r;
    });
  };
  const atRing = (rings, y) => {
    if (y <= rings[0].y) return rings[0];
    if (y >= rings[rings.length - 1].y) return rings[rings.length - 1];
    let i = 1;
    while (i < rings.length - 1 && y > rings[i].y) i++;
    const a = rings[i - 1], b = rings[i], t = (y - a.y) / (b.y - a.y);
    return { w: a.w + (b.w - a.w) * t, f: a.f + (b.f - a.f) * t, k: a.k + (b.k - a.k) * t, m: a.m + (b.m - a.m) * t };
  };
  const dropBelt = (geo, k, tee) => {
    const u = k.u, czOf = (y) => BL.heroBody.trunk(!!k.traits.slim).ring(y)[3] * u;
    const drop = new Set(["26,26,26", "184,184,184", "142,142,142", "138,138,138", "221,221,221"]);
    const n = geo.verts.length / 3, belt = new Uint8Array(n), keep = new Uint8Array(n);
    for (const f of geo.faces) {
      const c = f.color, hit = drop.has(c[0] + "," + c[1] + "," + c[2]);
      if (hit) f.color = tee.slice();
      for (const i of f.i) (hit ? belt : keep)[i] = 1;
    }
    const shirt = [];
    const v = geo.verts;
    for (let i = 0; i < v.length; i += 3) if (!belt[i / 3] || keep[i / 3]) shirt.push(v[i], v[i + 1], v[i + 2]);
    if (!shirt.length) return;
    const rings = ringsOf(shirt, u);
    for (let i = 0; i < v.length; i += 3) if (belt[i / 3] && !keep[i / 3]) {
      const y = v[i + 1] / u, r = atRing(rings, y), cz = czOf(y);
      const dx = v[i], dz = v[i + 2] - cz, rad = Math.hypot(dx, dz);
      if (rad < 1e-9) continue;
      const a = r.w, b = dz >= 0 ? Math.max(r.f - cz, 1e-6) : Math.max(cz - r.k, 1e-6);
      const c = dx / rad, si = dz / rad, out = 1 / Math.sqrt((c * c) / (a * a + 1e-12) + (si * si) / (b * b + 1e-12));
      v[i] = c * out;
      v[i + 2] = cz + si * out;
    }
  };
  const form = (body, k) => {
    const u = k.u, S = BL.heroBody.trunk(!!k.traits.slim), low = S.low, verts = body.torso.verts;
    const backOf = (y) => { const r = S.ring(y); return r[1] * wave(y, low, S.top, 1.02, 0.94); };
    const P = Array.from({ length: 8 }, () => [0, 0]), Q = Array.from({ length: 8 }, () => [0, 0]);
    const egg = (x, y, z) => {
      const r = S.ring(y), hx = r[0], hz = r[1], bx = Math.min(r[2], hx * 0.9), bz = Math.min(r[2], hz * 0.9), cz = r[3];
      const pts = [[hx - bx, hz], [hx, hz - bz], [hx, bz - hz], [hx - bx, -hz], [bx - hx, -hz], [-hx, bz - hz], [-hx, hz - bz], [bx - hx, hz]];
      const W = eggW(y), F = eggF(y), K = backOf(y);
      for (let j = 0; j < 8; j++) {
        const px = pts[j][0], pz = pts[j][1], d = Math.hypot(px, pz), c = Math.abs(px) / d, s = Math.abs(pz) / d, b = pz >= 0 ? F : K;
        const e = 1 / Math.pow(Math.pow(c / W, 2.4) + Math.pow(s / b, 2.4), 1 / 2.4);
        P[j][0] = px; P[j][1] = pz; Q[j][0] = px / d * e; Q[j][1] = pz / d * e;
      }
      const dx = x / u, dz = z / u - cz;
      if (Math.hypot(dx, dz) < 1e-9) return [x, z, 0];
      for (let j = 0; j < 8; j++) {
        const A = P[j], B = P[(j + 1) % 8], det = A[0] * B[1] - A[1] * B[0];
        const wa = (dx * B[1] - dz * B[0]) / det, wb = (A[0] * dz - A[1] * dx) / det;
        if (wa < -1e-6 || wb < -1e-6) continue;
        const C = Q[j], D = Q[(j + 1) % 8];
        return [(wa * C[0] + wb * D[0]) * u, (cz + wa * C[1] + wb * D[1]) * u, wa + wb];
      }
      return [x, z, 1];
    };
    for (let i = 0; i < verts.length; i += 3) {
      const y = verts[i + 1] / u, [x, z, q] = egg(verts[i], y, verts[i + 2]);
      verts[i] = x;
      verts[i + 2] = z;
      if (y <= low + 0.05) verts[i + 1] = (low - 0.4 * (1 - Math.min(1, q) ** 2)) * u;
    }
    body.armX = 6.3 * u;
    const sleeve = body.arm, top = -0.34 * u, join = -1.5 * u;
    const widen = (geo, out) => {
      const v = geo.verts;
      let half = 1e-6;
      for (let i = 0; i < v.length; i += 3) if (v[i + 1] > join) half = Math.max(half, Math.abs(v[i]));
      for (let i = 0; i < v.length; i += 3) if (v[i + 1] > join) {
        const t = (v[i + 1] - join) / (top - join), e = t * t * (3 - 2 * t), a = (out * v[i] / half + 1) / 2;
        v[i] *= 1 + 0.1 * e;
        v[i + 1] -= 1.2 * e * a * u;
      }
    };
    if (!body.armL || body.armL === sleeve) body.armL = Object.assign(merge(sleeve), { characterPart: true, smooth: sleeve.smooth });
    widen(sleeve, -1);
    widen(body.armL, 1);
    const q = S.lift([2.15, 6.15, S.face(2.15, 6.15, 1)], [0, 0, 1], 0.12), [px, pz] = egg(q[0] * u, q[1], q[2] * u), yq = q[1];
    for (const n of k.parts.torso.children) if (n.surface) {
      n.position.x = px;
      n.position.y = yq * u;
      n.position.z = pz;
    }
    return body;
  };
  BL.characters.add({
    handle: "hashbooga",
    display: "Hash Brown",
    joined: 1796523166,
    lastCommit: 1796538477,
    look: {
      build: "normal",
      height: 0.8,
      skin: "#dcae96",
      hair: "#dcae96",
      fur: "#b98470",
      eyeColor: "#1c1512",
      face: "none",
      bald: true,
      hairless: true,
      cleanShaven: true,
      noBrow: true,
      noFlaps: true,
      portrait: { min: [-1, -2, -1], max: [7, 7, 8] }
    },
    voice: {
      poke: "HAY COOL IT!",
      idle: [
        "Ooga is fine. Ooga is just resting his eyes.",
        "Nice day. Probably. Ooga has not checked.",
        "Shorts are comfy. That is the whole plan.",
        "One tear. Very small tear. Ooga is okay.",
        "Number go up, number go down. Ooga naps.",
        "Walk later. Sit now.",
        "Ooga is not sad. Ooga is just built like this.",
        "Round is a good shape. Ooga checked.",
        "Maybe snack. Maybe not. Ooga will see.",
        "Everything is okay. Mostly. Sort of.",
        "Hello room",
        "You said…!",
        "Good Evening",
        "COOL IT!"
      ]
    },
    dress: {
      torso(k, v) {
        const C = colors(k);
        v.fill(0, 8, 0, 2, 0, 5, k.jit(C.denim, C.denimDk, 0.12));
        v.fill(0, 8, 4, 7, 0, 5, k.jit(C.tee, C.teeDk, 0.1));
        v.fill(2, 6, 7, 7, 5, 5, C.collar);
        v.fill(0, 8, 3, 3, 0, 5, C.belt);
        v.fill(3, 5, 3, 3, 5, 5, C.buckle);
        v.set(3, 3, 5, C.buckleDk);
        v.set(5, 3, 5, C.buckleDk);
      },
      gear(k) {
        const C = colors(k), skin = k.skinJ;
        const arm = makeVox();
        arm.fill(-1, 3, 8, 10, -1, 3, k.jit(C.tee, C.teeDk, 0.1));
        arm.fill(-1, 3, 8, 8, -1, 3, C.teeDk);
        arm.fill(0, 2, 2, 7, 0, 2, skin);
        arm.fill(-1, 3, 0, 1, -1, 3, skin);
        const geo = k.vg(arm, { x: -1.5 * k.u, y: -11 * k.u, z: -1.5 * k.u });
        k.parts.armR.geometry = k.parts.armL.geometry = geo;
        const leg = makeVox();
        leg.fill(0, 3, 3, 3, 0, 3, skin);
        leg.fill(0, 3, 4, 4, 0, 3, k.jit(C.denim, C.denimDk, 0.12));
        leg.fill(0, 3, 2, 2, 0, 3, C.white);
        leg.fill(0, 3, 1, 1, 0, 5, C.white);
        leg.fill(0, 3, 0, 0, 0, 5, C.sole);
        leg.fill(0, 3, 1, 1, 0, 0, C.heel);
        const out = k.vg(leg, { x: -2 * k.u, y: -5 * k.u, z: -2.5 * k.u });
        k.parts.legR.geometry = k.parts.legL.geometry = out;
        for (const side of [-1, 1]) {
          addChild(k.parts[side < 0 ? "legR" : "legL"], createNode({
            position: { x: side * 1.7 * k.u, y: -5.75 * k.u, z: 0.3 * k.u },
            scale: { x: k.u, y: k.u, z: k.u },
            geometry: letter(side)
          }));
        }
      },
      skull(k, v) {
        const skin = k.skinJ;
        v.fill(0, 6, 0, 5, 0, 5, skin);
        v.fill(1, 5, 0, 1, 6, 6, skin);
        v.fill(-1, -1, 0, 2, 2, 5, skin);
        v.fill(7, 7, 0, 2, 2, 5, skin);
        v.fill(-1, -1, 0, 2, 6, 6, skin);
        v.fill(7, 7, 0, 2, 6, 6, skin);
        for (const x of [-1, 7]) v.fill(x, x, 3, 4, 2, 3, k.P.skinDk);
        for (const x of [0, 1, 2, 3, 4, 5, 6]) {
          v.del(x, 5, 0);
          v.del(x, 5, 1);
        }
        v.del(0, 4, 0);
        v.del(6, 4, 0);
        for (const cx of [1, 5]) v.fill(cx - 1, cx + 1, 6, 6, 3, 4, skin);
        return true;
      },
      eyes(k, v) {
        const lid = k.color("#c99a8a"), lidDk = k.color("#a77c6e"), bag = k.color("#b98470");
        const white = k.color("#e9dfd4"), dark = k.color("#1c1512");
        for (const cx of [1, 5]) {
          v.fill(cx - 1, cx + 1, 4, 5, 5, 5, lid);
          v.fill(cx - 1, cx + 1, 4, 4, 5, 5, lidDk);
          v.set(cx - 1, 3, 5, white);
          v.set(cx + 1, 3, 5, white);
          v.set(cx, 3, 5, dark);
          v.fill(cx - 1, cx + 1, 2, 2, 5, 5, bag);
          k.eyeCells.push([cx, 3]);
        }
        return true;
      },
      mark(k, v) {
        const lip = k.color("#b07a68"), lipDk = k.color("#8d5d4e"), tear = k.color("#99d6e8"), tearHi = k.color("#c9ecf5");
        v.fill(1, 5, 1, 1, 6, 6, lip);
        v.fill(1, 5, 0, 0, 6, 6, lipDk);
        v.set(0, 1, 5, lip);
        v.set(6, 1, 5, lip);
        v.fill(0, 0, 0, 2, 6, 6, tear);
        v.set(0, 2, 6, tearHi);
      },
      club(k) {
        return { default: jointGeometry(k.u), rest: { x: 0.5, z: 0 } };
      },
      extras(k) {
        const u = k.u;
        const pocket = createNode({ geometry: Object.assign(pocketGeo("#2a2a2a", "#3d3d3d", "#141414", u), { tinted: pocketGeo("#e8772e", "#c45f1e", "#a84e18", u) }) });
        pocket.surface = true;
        addChild(k.parts.torso, pocket);
        const mouse = createNode({ geometry: mouseGeo(u) });
        mouse.surface = true;
        addChild(k.parts.torso, mouse);
        addChild(k.parts.club, createNode({ position: { x: tipAt(u)[0], y: tipAt(u)[1] + 0.2 * u, z: tipAt(u)[2] }, geometry: smokeGeometry(u) }));
        k.parts.dog = frogPet(k);
        addChild(k.root, k.parts.dog);
      },
      model(k, wear) {
        const body = wear();
        form(body, k);
        if (body.torso.faces.some((f) => f.color[0] === 244 && f.color[1] === 241 && f.color[2] === 234)) dropBelt(body.torso, k, [244, 241, 234]);
        body.handR = openHand(body.handR, k.u);
        return body;
      },
      tint: (k, palette) => {
        colors(k);
        return palette.map((rgb, i) => twins.has(i) ? hexToRgb(twins.get(i)) : rgb);
      }
    }
  });
})();
