// December decorations for the Ember Den's public gaming floor, dressed as a grand casino dresses its lobby: a fir of
// drooping boughs in a gilded planter, thick with warm micro-lights, crimson velvet cascades, pearl garlands and glass
// ornaments; evergreen garlands wound with velvet over the approach and along the walls; a gold hanukkiah on the bar;
// and, while the display stands, a light snowfall outside the glass (`snow`).
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene, G = BL.pokerGlazing, V = BL.pokerVault, rgb = BL.math.hexToRgb;
  const gold = "#e3bf6e", antique = "#b98d3c", crimson = "#b3132c", ruby = "#7e0c1f", ivory = "#f3e8cf", light = "#fff0c4";
  const tau = Math.PI * 2, pack = BL.pokerMarble.staticMesh;
  const lathe = (profile, color, segments, emissive = 0) => M.lathe({ profile, color, segments, emissive });
  // A seeded stream, so every page lays the same tree.
  const seeded = seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const GREENS = ["#0f3625", "#164530", "#1d553a", "#256446", "#2f7451", "#3a7f5a"].map(rgb);

  // The tree and its skirt share one footprint in the arrival corner, clear of the cashier.
  const december = Object.freeze([Object.freeze({
    x: G.SIDE_X - 6.25, z: G.END_Z - 3.1, hx: 2.2, hz: 2.2
  })]);
  const empty = Object.freeze([]);
  const treesFor = (date = new Date()) => date.getUTCMonth() === 11 ? december : empty;

  // One face whose front looks along (ox, oy, oz): the renderer culls back faces.
  const facing = (g, idx, ink, ox, oy, oz, emissive = 0) => {
    const v = g.verts, a = idx[0] * 3, b = idx[1] * 3, c = idx[2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const n = (uy * wz - uz * wy) * ox + (uz * wx - ux * wz) * oy + (ux * wy - uy * wx) * oz;
    M.face(g, n < 0 ? idx.slice().reverse() : idx, ink, { emissive });
  };
  // A small emissive octahedron: a micro-light or a flake.
  const spark = (g, x, y, z, r, ink, emissive = 1) => {
    const p = [[r, 0, 0], [-r, 0, 0], [0, r * 1.2, 0], [0, -r * 1.2, 0], [0, 0, r], [0, 0, -r]].map(([a, b, c]) => M.pushVert(g, x + a, y + b, z + c));
    for (const [a, b] of [[0, 4], [4, 1], [1, 5], [5, 0]]) for (const c of [2, 3]) {
      const v = g.verts;
      facing(g, [p[a], p[b], p[c]], ink, v[p[a] * 3] + v[p[b] * 3] + v[p[c] * 3] - 3 * x,
        v[p[a] * 3 + 1] + v[p[b] * 3 + 1] + v[p[c] * 3 + 1] - 3 * y, v[p[a] * 3 + 2] + v[p[b] * 3 + 2] + v[p[c] * 3 + 2] - 3 * z, emissive);
    }
  };
  // A needle tuft: a thin three-sided spike from b out to a, darker at its root.
  const spike = (g, bx, by, bz, ax, ay, az, w, root, tip) => {
    const dx = ax - bx, dy = ay - by, dz = az - bz, l = Math.hypot(dx, dy, dz) || 1;
    let ux = dy, uy = -dx, uz = 0;
    if (Math.abs(dz) / l > .9 || Math.hypot(ux, uy) < 1e-6) { ux = 0; uy = dz; uz = -dy; }
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const vx = (dy * uz - dz * uy) / l, vy = (dz * ux - dx * uz) / l, vz = (dx * uy - dy * ux) / l;
    const base = [0, 1, 2].map(k => {
      const c = Math.cos(k * tau / 3) * w, s = Math.sin(k * tau / 3) * w;
      return M.pushVert(g, bx + ux * c + vx * s, by + uy * c + vy * s, bz + uz * c + vz * s);
    });
    const apex = M.pushVert(g, ax, ay, az);
    for (let k = 0; k < 3; k++) {
      const c = Math.cos((k + .5) * tau / 3), s = Math.sin((k + .5) * tau / 3);
      facing(g, [base[k], base[(k + 1) % 3], apex], k ? tip : root, ux * c + vx * s, uy * c + vy * s, uz * c + vz * s);
    }
  };

  // A faceted star with rays between its points, standing proud of both faces.
  const star = r => {
    const g = M.geometry(), front = M.pushVert(g, 0, 0, .31 * r), back = M.pushVert(g, 0, 0, -.31 * r);
    const ring = Array.from({ length: 10 }, (_, i) => {
      const a = Math.PI / 2 + i * tau / 10, size = i % 2 ? .42 * r : r;
      return M.pushVert(g, size * Math.cos(a), size * Math.sin(a), 0);
    });
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], ink = rgb(i % 2 ? gold : "#fff1c2");
      M.face(g, [front, a, b], ink, { emissive: .7 }); M.face(g, [back, b, a], ink, { emissive: .7 });
    }
    // Rays between the points: long ones between each pair, fine gold ones between those.
    const rays = [];
    for (let i = 0; i < 10; i++) {
      const ang = Math.PI / 2 + (i + .5) * tau / 10, long = i % 2 ? .7 : .86;
      rays.push(M.beam(.32 * r * Math.cos(ang), .32 * r * Math.sin(ang), 0, long * r * Math.cos(ang), long * r * Math.sin(ang), 0, (i % 2 ? .018 : .03) * r, i % 2 ? gold : "#fff4d0", .85));
    }
    return M.merge(g, ...rays, M.turnedX(lathe([[0, -.18 * r], [.16 * r, -.1 * r], [.18 * r, 0], [.16 * r, .1 * r], [0, .18 * r]], "#fff7da", 8, 1), Math.PI / 2));
  };

  // A folded band, gold along its hems. Each cross section has a front and a back so the fabric keeps its colour from
  // either side. Each row is a centre point followed by the vector from that point to the hem.
  const VELVET = [gold, "#d42740", crimson, ruby, "#a8182f", gold];
  const CHAMPAGNE = [antique, "#f1d79b", gold, "#c99e4f", "#e7c77f", antique];
  const ribbon = (rows, palette = VELVET, glow = .18) => {
    const g = M.geometry(), colors = palette.map(rgb);
    const rings = rows.map(([x, y, z, wx, wy, wz], i) => {
      const before = rows[Math.max(0, i - 1)], after = rows[Math.min(rows.length - 1, i + 1)];
      const dx = after[0] - before[0], dy = after[1] - before[1], dz = after[2] - before[2];
      const nx = dy * wz - dz * wy, ny = dz * wx - dx * wz, nz = dx * wy - dy * wx;
      const fold = .25 * Math.hypot(wx, wy, wz) / (Math.hypot(nx, ny, nz) || 1);
      return [[1, 0], [.80, .30], [0, 1], [-1, 0], [0, -1], [.80, -.30]].map(([w, n]) =>
        M.pushVert(g, x + w * wx + n * fold * nx, y + w * wy + n * fold * ny, z + w * wz + n * fold * nz));
    });
    for (let i = 1; i < rings.length; i++) for (let j = 0; j < 6; j++) {
      const k = (j + 1) % 6;
      M.face(g, [rings[i - 1][j], rings[i - 1][k], rings[i][k], rings[i][j]], colors[j], { emissive: glow });
    }
    return g;
  };

  // A full velvet bow: two loops, a knot and two long notched tails that fall with a turn.
  const bow = (size, lite, tails = 1) => {
    const p = [], steps = lite ? 8 : 14;
    for (const side of [-1, 1]) {
      const loop = [];
      for (let i = 0; i <= steps; i++) {
        const a = tau * i / steps, spread = (1 - Math.cos(a)) / 2;
        loop.push([side * size * spread * 1.05, size * (.24 * Math.sin(a) + .30 * spread), size * .30 * Math.sin(a), 0, size * (.10 + .17 * spread), 0]);
      }
      p.push(ribbon(loop));
      const tail = [], n = lite ? 4 : 8;
      for (let i = 0; i <= n; i++) {
        const t = i / n, drop = size * (.15 + 1.05 * tails * t);
        tail.push([side * size * (.08 + .32 * t + .06 * Math.sin(t * 5)), -drop, size * (.1 + .08 * Math.sin(t * 4)), size * (.11 + .04 * t), 0, side * size * .04 * Math.cos(t * 4)]);
      }
      p.push(ribbon(tail));
    }
    p.push(M.bevelBox({ w: .32 * size, h: .30 * size, d: .30 * size, bevel: .08 * size, color: crimson, emissive: .2 }));
    return M.merge(...p);
  };

  // Round parts gather here and shade smooth; flat parts fold in unsmoothed.
  const ball = (r, color, lite, glow = .12) => M.merge(
    lathe(Array.from({ length: lite ? 5 : 8 }, (_, k) => { const t = Math.PI * k / (lite ? 4 : 7); return [Math.sin(t) * r, -Math.cos(t) * r]; }), color, lite ? 7 : 12, glow),
    lathe([[.22 * r, .9 * r], [.24 * r, 1.1 * r], [.12 * r, 1.16 * r], [0, 1.16 * r]], gold, 6, .3));
  // A glass finial: a slender drop with a brass cap and a pointed foot.
  const finial = (r, color, lite) => M.merge(
    lathe([[0, -2.3 * r], [.12 * r, -1.75 * r], [.34 * r, -1.2 * r], [.72 * r, -.55 * r], [r, -.05 * r], [.92 * r, .38 * r], [.55 * r, .78 * r], [.2 * r, .92 * r]], color, lite ? 7 : 12, .14),
    lathe([[.22 * r, .9 * r], [.24 * r, 1.1 * r], [0, 1.14 * r]], gold, 6, .3));
  // A cut crystal drop, catching the hall's light.
  const crystal = (r, lite) => lathe([[0, -1.9 * r], [.62 * r, -.5 * r], [r, 0], [.6 * r, .55 * r], [0, .9 * r]], "#e6f2ff", lite ? 6 : 8, .45);

  // An evergreen garland along path(t) => [x, y, z], built into `flat` (core, boughs, lights). Tufts never point along
  // `back` (into a wall or the vault). Returns the path's frames for what winds round it.
  const garland = (flat, path, opt) => {
    const { rings, thick = .1, reach = .3, tufts = 7, lights = 0, back = null, seed = 7, lite = false } = opt, rand = seeded(seed);
    const frames = [];
    for (let i = 0; i <= rings; i++) {
      const t = i / rings, p = path(t), a = path(Math.min(1, t + .01)), b = path(Math.max(0, t - .01));
      let tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const rx = Math.abs(tz) < .9 ? 0 : 1, rz = Math.abs(tz) < .9 ? 1 : 0;
      let nx = ty * rz, ny = tz * rx - tx * rz, nz = -ty * rx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      frames.push({ p, t: [tx, ty, tz], n: [nx, ny, nz], b: [bx, by, bz] });
    }
    const core = M.geometry();
    for (let i = 0; i < frames.length; i++) {
      const { p, n, b } = frames[i];
      for (let k = 0; k < 6; k++) {
        const c = Math.cos(k * tau / 6) * thick, s = Math.sin(k * tau / 6) * thick;
        M.pushVert(core, p[0] + n[0] * c + b[0] * s, p[1] + n[1] * c + b[1] * s, p[2] + n[2] * c + b[2] * s);
      }
      if (i) for (let k = 0; k < 6; k++) {
        const o = i * 6, q = (k + 1) % 6, c = Math.cos((k + .5) * tau / 6), s = Math.sin((k + .5) * tau / 6);
        facing(core, [o - 6 + k, o - 6 + q, o + q, o + k], GREENS[0], n[0] * c + b[0] * s, n[1] * c + b[1] * s, n[2] * c + b[2] * s);
      }
    }
    flat.push(core);
    const boughs = M.geometry();
    for (let i = 0; i < frames.length; i++) {
      const { p, t, n, b } = frames[i];
      for (let k = 0; k < tufts; k++) {
        const a = (k + rand() * .8) * tau / tufts + i * .9, c = Math.cos(a), s = Math.sin(a);
        let dx = n[0] * c + b[0] * s, dy = n[1] * c + b[1] * s, dz = n[2] * c + b[2] * s;
        if (back && dx * back[0] + dy * back[1] + dz * back[2] > .45) continue;
        const along = (rand() - .5) * .8, len = reach * (.65 + .55 * rand());
        dx = dx + t[0] * along; dy = dy + t[1] * along - .25; dz = dz + t[2] * along;
        const dl = Math.hypot(dx, dy, dz) || 1;
        spike(boughs, p[0], p[1], p[2], p[0] + dx / dl * len, p[1] + dy / dl * len, p[2] + dz / dl * len,
          lite ? .07 : .05, GREENS[1 + (i + k) % 2], GREENS[3 + (k + i) % 3]);
      }
    }
    flat.push(boughs);
    if (lights) {
      const lit = M.geometry();
      for (let i = 0; i < lights; i++) {
        const f = frames[Math.floor(rand() * frames.length)], a = rand() * tau, c = Math.cos(a), s = Math.sin(a), r = reach * (.55 + .35 * rand());
        let dx = f.n[0] * c + f.b[0] * s, dy = f.n[1] * c + f.b[1] * s, dz = f.n[2] * c + f.b[2] * s;
        if (back && dx * back[0] + dy * back[1] + dz * back[2] > .3) { dx = -dx; dy = -dy; dz = -dz; }
        spark(lit, f.p[0] + dx * r, f.p[1] + dy * r, f.p[2] + dz * r, .028, rgb(i % 7 === 3 ? "#ffd27a" : light));
      }
      flat.push(lit);
    }
    return frames;
  };
  // A velvet ribbon wound round a garland's frames, `turns` times, `away` from its line.
  const wind = (frames, turns, away, width, palette = VELVET, from = 0) => ribbon(frames.map((f, i) => {
    const a = from + tau * turns * i / (frames.length - 1), c = Math.cos(a), s = Math.sin(a);
    return [f.p[0] + (f.n[0] * c + f.b[0] * s) * away, f.p[1] + (f.n[1] * c + f.b[1] * s) * away, f.p[2] + (f.n[2] * c + f.b[2] * s) * away,
      f.t[0] * width, f.t[1] * width, f.t[2] * width];
  }), palette, .2);
  // A cluster of three glass ornaments and a crystal on gold threads from (x, y, z), hanging down.
  const cluster = (round, flat, x, y, z, scale, lite, palette = [crimson, gold, ivory]) => {
    const drops = [[0, .55, .27, 0], [-.18, .25, .2, 1], [.19, .38, .22, 2]];
    for (const [dx, drop, r, k] of drops) {
      const s = scale, cx = x + dx * s, cy = y - drop * s - r * s * 1.1;
      flat.push(M.beam(x, y, z, cx, cy + r * s * 1.1, z, .012, gold, .35));
      round.push(M.moved(k === 0 ? finial(r * s * .8, palette[k], lite) : ball(r * s, palette[k], lite), cx, cy, z + (k - 1) * .04));
    }
    if (!lite) round.push(M.moved(crystal(.07 * scale, lite), x, y - .95 * scale, z), M.beam(x, y, z, x, y - .8 * scale, z, .008, gold, .3));
  };

  // One of the canopy's pendants from (x, y, z), a single ornament on its thread, hanging down no more than 1.6 * scale:
  // a great glass ball, a long finial, a star or a cut crystal. `kind` indexes PENDANTS.
  const thread = (flat, x, y, z, to) => flat.push(M.beam(x, y, z, x, to, z, .012, gold, .35));
  const PENDANTS = [
    (round, flat, x, y, z, s, lite, color) => {
      const r = .3 * s, cy = y - .55 * s - r;
      thread(flat, x, y, z, cy + r * 1.1); round.push(M.moved(ball(r, color, lite, .16), x, cy, z));
    },
    (round, flat, x, y, z, s, lite, color) => {
      const r = .26 * s, cy = y - .45 * s - r * 1.1;
      thread(flat, x, y, z, cy + r * 1.1); round.push(M.moved(finial(r, color, lite), x, cy, z));
    },
    (round, flat, x, y, z, s) => {
      const r = .34 * s, cy = y - .6 * s - r;
      thread(flat, x, y, z, cy + r); flat.push(M.moved(star(r), x, cy, z));
    },
    (round, flat, x, y, z, s, lite) => {
      const r = .2 * s, cy = y - .5 * s - r * .9;
      thread(flat, x, y, z, cy + r * .9); round.push(M.moved(crystal(r, lite), x, cy, z));
    }
  ];

  const fir = (height, footprint, lite) => {
    const rand = seeded(1225), radius = footprint * .93, topper = .55, crown = height - 2 * topper, bottom = .78;
    const flat = [], round = [];
    // The gilded planter and a velvet skirt with gold fringe, folded on the floor.
    round.push(lathe([[0, .02], [1.02, .02], [1.1, .07], [1.02, .14], [.96, .2], [.92, .52], [1.04, .6], [1.1, .7], [1.06, .76], [0, .76]], gold, lite ? 16 : 32, .22),
      lathe([[.95, .3], [.97, .32], [.97, .44], [.95, .46]], crimson, lite ? 16 : 32, .15));
    const skirt = M.geometry(), folds = lite ? 24 : 48;
    const inner = [], outer = [], hem = [];
    for (let k = 0; k < folds; k++) {
      const a = k * tau / folds, c = Math.cos(a), s = Math.sin(a), lift = .03 + .045 * (k % 2);
      inner.push(M.pushVert(skirt, 1.08 * c, .1, 1.08 * s));
      outer.push(M.pushVert(skirt, footprint * .9 * c, lift, footprint * .9 * s));
      hem.push(M.pushVert(skirt, footprint * .95 * c, .012, footprint * .95 * s));
    }
    for (let k = 0; k < folds; k++) {
      const q = (k + 1) % folds;
      facing(skirt, [inner[k], outer[k], outer[q], inner[q]], rgb(k % 2 ? crimson : ruby), 0, 1, 0, .08);
      facing(skirt, [outer[k], hem[k], hem[q], outer[q]], rgb(gold), 0, 1, 0, .3);
    }
    flat.push(skirt);
    // A dark core keeps the gaps between boughs deep green rather than open.
    flat.push(lathe([[0, bottom - .1], [radius * .5, bottom], [radius * .08, crown + .2], [0, crown + .35]], "#0b2a1c", lite ? 10 : 18));
    // Tiers of drooping boughs: each a ridged blade from the trunk out to a lower tip, lighter toward it, two whorls a
    // tier offset half a bough, with needle tufts along the outer half.
    const radiusAt = f => radius * (1 - f) ** .82, branches = [];
    const tiers = lite ? 11 : 19, boughs = M.geometry();
    for (let k = 0; k < tiers; k++) {
      for (let whorl = 0; whorl < (lite ? 1 : 2); whorl++) {
        const f = (k + whorl * .5) / tiers, y = bottom + f * (crown - bottom), R = radiusAt(f) * (whorl ? .9 : 1);
        if (R < .12) continue;
        const n = Math.max(6, Math.round((lite ? 14 : 24) * Math.sqrt(R / radius) + 2)), phase = k * 1.3 + whorl * Math.PI / n;
        for (let j = 0; j < n; j++) {
          const a = phase + j * tau / n + (rand() - .5) * .25, c = Math.cos(a), s = Math.sin(a);
          const L = R * (.92 + .18 * rand()), droop = .1 + .16 * L, w = tau * R / n * (.62 + .2 * rand());
          const rise = (crown - bottom) / tiers * 1.05, px = -s, pz = c;
          const root = M.pushVert(boughs, c * .1, y + rise, s * .1);
          const tip = M.pushVert(boughs, c * L, y - droop, s * L);
          const mx = c * L * .58, my = y + rise * .25 - droop * .35, mz = s * L * .58;
          const left = M.pushVert(boughs, mx + px * w / 2, my - .05, mz + pz * w / 2);
          const right = M.pushVert(boughs, mx - px * w / 2, my - .05, mz - pz * w / 2);
          const ridge = M.pushVert(boughs, mx, my + .07, mz);
          const deep = GREENS[(k + j) % 2], mid = GREENS[2 + (j % 2)], bright = GREENS[3 + ((j + k) % 3)];
          facing(boughs, [root, ridge, left], deep, -px * .3 + c * .1, 1, -pz * .3 + s * .1);
          facing(boughs, [root, right, ridge], deep, px * .3 + c * .1, 1, pz * .3 + s * .1);
          facing(boughs, [ridge, tip, left], bright, c * .4 - px * .3, 1, s * .4 - pz * .3);
          facing(boughs, [ridge, right, tip], mid, c * .4 + px * .3, 1, s * .4 + pz * .3);
          facing(boughs, [root, left, tip], GREENS[0], 0, -1, 0);
          facing(boughs, [root, tip, right], GREENS[0], 0, -1, 0);
          branches.push({ c, s, L, y, droop, rise, f, mx, my, mz });
          if (!lite) for (const side of [-1, 1]) {
            const t = .62 + .25 * rand(), bx = c * L * t, by = y + rise * .25 * (1 - t) - droop * t, bz = s * L * t;
            spike(boughs, bx, by, bz, bx + (c * .5 + px * side) * w * .7, by - .04 + .06 * rand(), bz + (s * .5 + pz * side) * w * .7, .03,
              GREENS[2], GREENS[4 + (j % 2)]);
          }
        }
      }
    }
    flat.push(boughs);
    // Warm micro-lights tucked along the boughs' upper faces, thousands on the real thing, hundreds here.
    const lit = M.geometry(), count = lite ? 260 : 900;
    for (let i = 0; i < count; i++) {
      const b = branches[Math.floor(rand() * branches.length)], t = .45 + .55 * rand();
      const x = b.c * b.L * t, y = b.y + b.rise * .25 * (1 - t) - b.droop * t + .06, z = b.s * b.L * t;
      spark(lit, x, y, z, .03 * (1 - .4 * b.f), rgb(i % 9 === 4 ? "#ffcf72" : light));
    }
    flat.push(lit);
    // The drooping tips hang below their tier, so what drapes the tree lies a little inside the tier's reach.
    const around = (f, a, pad = 0) => { const r = radiusAt(f) * .84 + pad; return [r * Math.cos(a), bottom + f * (crown - bottom), r * Math.sin(a)]; };
    // Five crimson velvet cascades fall from under the star, tucked in and out of the boughs as they go.
    for (let k = 0; k < 5; k++) {
      const rows = [], n = lite ? 34 : 70, a0 = .4 + k * tau / 5;
      for (let i = 0; i <= n; i++) {
        const f = .9 - .84 * i / n, a = a0 + .32 * Math.sin(f * 7 + k), tuck = .04 * Math.sin(f * 26 + k);
        const at = around(f, a, .02 + tuck), w = .1 + .07 * (1 - f);
        rows.push([...at, -Math.sin(a) * w, 0, Math.cos(a) * w]);
      }
      flat.push(ribbon(rows));
    }
    // A thin champagne mesh ribbon spirals the other way between the cascades.
    {
      const rows = [], n = lite ? 60 : 120;
      for (let i = 0; i <= n; i++) {
        const f = .04 + .82 * i / n, a = -tau * 3.2 * f + 1.1;
        rows.push([...around(f, a, .03 + .03 * Math.sin(f * 30)), 0, .065, 0]);
      }
      flat.push(ribbon(rows, CHAMPAGNE, .3));
    }
    // Ropes of pearls draped in scallops at four heights.
    if (!lite) for (const f of [.18, .37, .55, .72]) {
      const n = Math.max(5, Math.round(10 * (1 - f) + 2)), off = f * 4;
      for (let k = 0; k < n; k++) {
        const a0 = off + k * tau / n, a1 = off + (k + 1) * tau / n, beads = 11;
        for (let i = 0; i <= beads; i++) {
          const t = i / beads, a = a0 + (a1 - a0) * t, sag = .26 * (1 - f * .5) * 4 * t * (1 - t);
          const at = around(f - sag / (crown - bottom), a, .05);
          round.push(M.moved(lathe([[0, -.032], [.028, -.016], [.032, 0], [.028, .016], [0, .032]], ivory, 6, .22), at[0], at[1], at[2]));
        }
      }
    }
    // Glass ornaments hang from the bough tips: balls, finials and a few statement pieces, largest low down.
    const palette = [crimson, gold, ruby, ivory, "#d7a64c", crimson, "#efe0b8"];
    const hangers = lite ? 70 : 190;
    for (let i = 0; i < hangers; i++) {
      const b = branches[(i * 37 + 11) % branches.length];
      if (b.f > .9) continue;
      const big = i % 23 === 0, r = (big ? .27 : .1 + .09 * rand()) * (1 - .45 * b.f), color = palette[i % palette.length];
      const x = b.c * (b.L * .92), y = b.y - b.droop * .92 - .04, z = b.s * (b.L * .92);
      flat.push(M.beam(x, y + .04, z, x, y - r * .9, z, .008, gold, .3));
      round.push(M.moved(i % 4 === 1 ? finial(r * .8, color, lite) : ball(r, color, lite, big ? .2 : .12), x, y - r * 2.1, z));
    }
    // Gilded picks: sprays of gold wire ending in glittering beads, poking out between the boughs.
    if (!lite) for (let i = 0; i < 46; i++) {
      const b = branches[(i * 53 + 5) % branches.length], x = b.c * b.L * .8, y = b.y - b.droop * .7, z = b.s * b.L * .8;
      for (let k = 0; k < 3; k++) {
        const a = Math.atan2(b.s, b.c) + (k - 1) * .4, ex = x + Math.cos(a) * .28, ey = y + .12 + .08 * k, ez = z + Math.sin(a) * .28;
        flat.push(M.beam(x, y, z, ex, ey, ez, .012, gold, .45));
        spark(lit, ex, ey, ez, .03, rgb("#ffe29a"), .9);
      }
    }
    // Velvet bows down the cascades' heads and through the middle.
    for (let i = 0; i < (lite ? 6 : 12); i++) {
      const f = .14 + .72 * ((i * .618) % 1), a = .4 + (i % 5) * tau / 5 + .32 * Math.sin(f * 7 + (i % 5)), at = around(f, a, .12);
      flat.push(M.moved(M.turnedY(bow(.3 - .12 * f, lite, .7), Math.PI / 2 - a), ...at));
    }
    // The topper: a great bow under a starburst whose highest point is the tree's height; the star faces the door.
    flat.push(M.moved(M.turnedY(bow(.42, lite, 1.4), 1.25), 0, crown - .05, 0));
    flat.push(M.moved(M.turnedY(star(topper), 1.25), 0, height - topper, 0));
    // Wrapped gifts round the planter on the skirt: metallic papers, ribbon both ways, a bow on each.
    const gifts = [[-.55, .78, .5, .34, crimson, gold], [.0, 1.45, .42, .5, gold, crimson], [.7, .95, .36, .3, ivory, gold],
      [1.48, .25, .48, .4, "#1c4a33", gold], [1.2, -.95, .4, .34, crimson, ivory], [.3, -1.55, .5, .38, gold, ruby],
      [-.85, -1.25, .38, .52, ivory, crimson], [-1.55, -.2, .46, .36, ruby, gold], [-1.35, .75, .32, .26, gold, crimson],
      [-1.5, .4, .3, .28, crimson, gold, .34], [.32, -1.55, .3, .24, ivory, gold, .38]];
    for (const [gx, gz, w, h, paper, band, stack = 0] of gifts) {
      if (lite && stack) continue;
      const a = Math.atan2(gz, gx), y = stack + h / 2;
      const box = M.merge(M.bevelBox({ w, h, d: w * .9, bevel: .015, color: paper, emissive: .1 }),
        M.box({ w: w * .14, h: h + .012, d: w * .9 + .012, color: band, emissive: .28 }),
        M.box({ w: w + .012, h: h + .012, d: w * .14, color: band, emissive: .28 }),
        M.moved(bow(w * .4, true, .35), 0, h / 2 + .04, 0));
      flat.push(M.moved(M.turnedY(box, a + .4), gx, y, gz));
    }
    return pack(M.shaded(round, flat));
  };

  // The ceiling's span over the approach: from each tie at the vault an evergreen garland, wound with velvet and thick
  // with lights, swags to the middle; ornament clusters hang from it, bows tie it at its ends, and a starburst hangs
  // under the great bow in the middle; two spans a side. Each rib's canopy (`seed`) hangs its own pendants, one
  // ornament each: how many on each span, where, how far down, how large, which shape and which colour, so the rows
  // down the hall never repeat. Pendants stay high over the public aisle.
  const PENDANT_COLORS = [crimson, gold, ivory, ruby];
  const canopy = (lite, seed) => {
    const rand = seeded(seed);
    const flat = [], round = [], halfSpan = 8.6, height = 8.15, sag = 1.45, SECTIONS = 2;
    for (let k = -SECTIONS; k <= SECTIONS; k++) {
      const x = k * halfSpan, roof = V.surfaceAt(x, lite) - .34;
      flat.push(M.beam(x, height, 0, x, roof, 0, .05, gold, .34),
        M.moved(lathe([[.07, -.13], [.21, -.04], [.23, 0]], gold, 8, .32), x, roof, 0));
    }
    const hem = t => height - 4 * sag * t * (1 - t);
    for (const side of [-1, 1]) for (let k = 0; k < SECTIONS; k++) {
      const x0 = side * k * halfSpan, along = t => x0 + side * halfSpan * t;
      const frames = garland(flat, t => [along(t), hem(t), 0],
        { rings: lite ? 26 : 64, thick: .11, reach: .34, tufts: lite ? 5 : 8, lights: lite ? 50 : 150, back: [0, 1, 0], seed: 31 + side + 4 * k, lite });
      flat.push(wind(frames, lite ? 5 : 9, .16, .1));
      // A velvet drape below the garland, its hem fringed in gold.
      const rows = [], steps = lite ? 12 : 24;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        rows.push([along(t), hem(t) - .28 - .2 * Math.sin(t * Math.PI), .02, 0, .2 + .08 * Math.sin(t * Math.PI), 0]);
      }
      flat.push(ribbon(rows, VELVET, .16));
      const count = 3 + Math.floor(rand() * 3);
      let kind = -1;
      for (let i = 0; i < count; i++) {
        // A different pendant from the one before it.
        kind = kind < 0 ? Math.floor(rand() * PENDANTS.length) : (kind + 1 + Math.floor(rand() * (PENDANTS.length - 1))) % PENDANTS.length;
        // A pendant hangs no lower than 4.8 m: longer threads and larger glass where the garland rides high, less at its dip.
        const t = (i + .3 + .4 * rand()) / count * .8 + .12, x = along(t), y = hem(t) - .5;
        const scale = Math.min(.7 + .45 * rand(), (y - .1 - 4.8) / 1.6), drop = .1 + Math.max(0, Math.min(.6, y - 1.6 * scale - 4.8)) * rand();
        flat.push(M.beam(x, y + .2, 0, x, y - drop, 0, .015, gold, .35));
        PENDANTS[kind](round, flat, x, y - drop, 0, scale, lite, PENDANT_COLORS[Math.floor(rand() * PENDANT_COLORS.length)]);
      }
      flat.push(M.moved(bow(.7, lite, .9), side * (k + 1) * halfSpan, height - .05, .2));
    }
    flat.push(M.moved(bow(1.0, lite, 1.1), 0, height - .05, .2),
      M.beam(0, height - .4, 0, 0, height - 1.55, 0, .03, gold, .44),
      M.moved(star(.5), 0, height - 2.05, 0));
    round.push(M.moved(crystal(.11, lite), 0, height - 2.75, 0));
    return pack(M.shaded(round, flat));
  };

  // A wall swag: the same garland, a shallower catenary, a velvet ribbon wound through it, clusters at its low point
  // and quarters, and bows with long tails at the ties. Local +z faces the room.
  const swag = lite => {
    const flat = [], round = [], span = 8.4, sag = .8;
    const frames = garland(flat, t => [(t - .5) * span, -sag * 4 * t * (1 - t), .12],
      { rings: lite ? 22 : 54, thick: .1, reach: .3, tufts: lite ? 5 : 8, lights: lite ? 36 : 110, back: [0, 0, -1], seed: 53, lite });
    flat.push(wind(frames, lite ? 4 : 7, .14, .09));
    cluster(round, flat, 0, -sag - .12, .26, .9, lite);
    for (const t of [.25, .75]) {
      const x = (t - .5) * span, y = -sag * 4 * t * (1 - t) - .12;
      round.push(M.moved(ball(.12, gold, lite, .16), x - .12, y - .14, .3), M.moved(ball(.1, crimson, lite), x + .1, y - .12, .32));
    }
    for (const x of [-span / 2, span / 2]) flat.push(M.moved(bow(.5, lite, 1), x, .04, .3));
    return pack(M.shaded(round, flat));
  };

  // A full wreath: a ring of boughs with lights, a cluster of ornaments and gilded picks low to one side, a velvet bow
  // with long tails at its foot.
  const wreath = lite => {
    const flat = [], round = [], R = .62;
    garland(flat, t => [R * Math.cos(t * tau + Math.PI / 2), R * Math.sin(t * tau + Math.PI / 2), .1],
      { rings: lite ? 20 : 44, thick: .14, reach: .28, tufts: lite ? 6 : 10, lights: lite ? 30 : 80, back: [0, 0, -1], seed: 71, lite });
    for (let i = 0; i < 7; i++) {
      const a = -2.2 + i * .28, x = R * Math.cos(a), y = R * Math.sin(a);
      round.push(M.moved(ball(.06 + .03 * (i % 3), [crimson, gold, ivory][i % 3], lite, .16), x, y, .3 + .02 * (i % 2)));
    }
    for (let i = 0; i < 5; i++) {
      const a = .4 + i * .3, x = R * Math.cos(a), y = R * Math.sin(a);
      flat.push(M.beam(x, y, .2, x * 1.35, y * 1.35, .3, .012, gold, .45));
    }
    flat.push(M.moved(bow(.44, lite, 1.1), 0, -R - .05, .32));
    return pack(M.shaded(round, flat));
  };

  // How many of the eight lights burn on the hanukkiah at `date` (the shamash always does), on the player's own calendar
  // and clock: the first at nightfall (NIGHTFALL, 17:00) on 24 Kislev, the eve of Hanukkah's first day, one more at each
  // nightfall after, all eight through the eighth day, none from its nightfall. `kislev` is the days since 24 Kislev,
  // or -1 away from Kislev and early Tevet, whose day is counted on from Kislev's last.
  const NIGHTFALL = 17, hebrew = new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric", month: "long" });
  const kislev = date => {
    let day = 0, month = "";
    for (const part of hebrew.formatToParts(date)) if (part.type === "day") day = +part.value; else if (part.type === "month") month = part.value;
    if (month === "Kislev") return day - 24;
    if (month !== "Tevet" || day > 3) return -1;
    return kislev(new Date(date.getFullYear(), date.getMonth(), date.getDate() - day, 12)) + day;
  };
  const candlesLit = (date = new Date()) => {
    const n = kislev(date) + (date.getHours() >= NIGHTFALL ? 1 : 0);
    return n >= 1 && n <= 8 ? n : 0;
  };

  // A nine-light hanukkiah in polished gold, a showpiece for the bar: a stepped foot set with sapphires inside a bead
  // ring, a knopped stem with a Star of David medallion front and back, four pairs of nested beaded arms ending in
  // knops, flared tulip cups with drip pans, cream and pale blue candles, each with its wick; the shamash raised in the
  // middle. The shamash and the night's `lit` candles burn with two-tone flames whose tips stand at the cups' height +
  // 0.42: the candles at the right of a guest at the bar (+x, seen from the stools), as candles are set from the right.
  const MENORAH_LIFT = .06;
  const menorah = (lite, lit) => {
    const brass = "#e0b862", deep = "#b8893a", round = [], flat = [];
    const knop = (x, y, z, r, color = brass, glow = .18) => round.push(M.moved(lathe([[0, -r], [.75 * r, -.6 * r], [r, 0], [.75 * r, .6 * r], [0, r]], color, lite ? 6 : 10, glow), x, y, z));
    round.push(lathe([[0, 0], [.34, 0], [.35, .025], [.33, .04], [.31, .05], [.31, .07], [.27, .085], [.24, .1], [.22, .13], [.15, .155],
      [.09, .18], [.06, .22], [.05, .26], [.095, .29], [.1, .3], [.095, .31], [.05, .34], [.045, .5], [.085, .53], [.09, .54],
      [.085, .55], [.045, .58], [.04, .85], [0, .85]], brass, lite ? 14 : 28, .16));
    // A ring of gold beads round the foot's edge, sapphires and crystals set into its top step.
    if (!lite) for (let k = 0; k < 28; k++) { const a = k * tau / 28; knop(.335 * Math.cos(a), .045, .335 * Math.sin(a), .014, deep, .2); }
    for (let k = 0; k < (lite ? 4 : 8); k++) {
      const a = (k + .5) * tau / (lite ? 4 : 8);
      knop(.275 * Math.cos(a), .085, .275 * Math.sin(a), .024, k % 2 ? "#dff0ff" : "#2c5bd6", k % 2 ? .5 : .35);
    }
    // The medallion on the stem: a gold disc, blue enamel and a raised Star of David, front and back.
    for (const side of [-1, 1]) {
      const z = side * .045, star = M.geometry(), ink = rgb("#f4d27c");
      round.push(M.moved(M.turnedX(lathe([[0, -.012], [.085, -.012], [.09, 0], [.085, .012], [0, .012]], brass, lite ? 12 : 20, .22), Math.PI / 2), 0, .7, side * .04),
        M.moved(M.turnedX(lathe([[0, 0], [.068, 0], [.068, .004], [0, .004]], "#1f3f9a", lite ? 12 : 20, .3), side * Math.PI / 2), 0, .7, side * .052));
      for (const turn of [Math.PI / 2, -Math.PI / 2]) {
        const tri = [0, 1, 2].map(k => { const a = turn + k * tau / 3; return [.055 * Math.cos(a), .7 + .055 * Math.sin(a)]; });
        const front = tri.map(([x, y]) => M.pushVert(star, x, y, z + side * .022)), back = tri.map(([x, y]) => M.pushVert(star, x, y, z + side * .014));
        const inner = tri.map(([x, y]) => [x * .72, .7 + (y - .7) * .72]).map(([x, y]) => M.pushVert(star, x, y, z + side * .024));
        for (let k = 0; k < 3; k++) {
          const q = (k + 1) % 3;
          facing(star, [front[k], front[q], inner[q], inner[k]], ink, 0, 0, side, .45);
          facing(star, [front[k], back[k], back[q], front[q]], ink, (tri[k][0] + tri[q][0]), (tri[k][1] + tri[q][1] - 1.4), 0, .3);
        }
      }
      flat.push(star);
    }
    const c = .66;
    for (let d = 1; d <= 4; d++) {
      const R = d * .2, Rv = .12 + .1 * d, seg = lite ? 10 : 22, at = t => ({ x: R * Math.cos(Math.PI * t), y: c - Rv * Math.sin(Math.PI * t), z: 0 });
      round.push(M.tube({ path: at, radius: () => .022, rings: seg, segments: lite ? 6 : 8, colorFn: () => brass, emissive: .16 }));
      // Beads along the arm's face, catching the light as a goldsmith's beading does.
      if (!lite) for (let k = 1; k < 4 + 2 * d; k++) {
        const p = at(k / (4 + 2 * d));
        for (const side of [-1, 1]) knop(p.x, p.y, side * .021, .011, deep, .25);
      }
      knop(0, c - Rv, 0, .034);
      for (const side of [-1, 1]) knop(side * R, c, 0, .036);
    }
    for (let i = -4; i <= 4; i++) {
      const d = Math.abs(i), x = i * .20, cupY = d ? .72 : .89;
      if (d) round.push(M.beam(x, c, 0, x, cupY, 0, .036, brass, .16));
      knop(x, cupY - .012, 0, .028);
      round.push(M.moved(lathe([[.02, 0], [.045, .012], [.072, .035], [.092, .062], [.104, .08], [.098, .088], [.06, .082]], brass, lite ? 8 : 16, .2), x, cupY, 0));
      if (!lite) for (let k = 0; k < 6; k++) { const a = k * tau / 6; knop(x + .1 * Math.cos(a), cupY + .08, .1 * Math.sin(a), .009, deep, .3); }
      round.push(M.moved(lathe([[0, 0], [.044, 0], [.046, .2], [.04, .218], [.02, .222], [0, .222]], i % 2 ? "#e9f2ff" : "#fff7e6", lite ? 8 : 12, .5), x, cupY + .08, 0));
      // The wick, then on a burning candle the flame: a white body under an amber tip that closes at cupY + 0.42.
      flat.push(M.beam(x, cupY + .298, 0, x, cupY + .318, 0, .006, "#3a2a1c"));
      if (d && (i < 0 ? i + 4 : i + 3) < 8 - lit) continue;
      flat.push(M.moved(lathe([[0, .0], [.024, .016], [.03, .034], [.025, .055], [.014, .072], [0, .08]], "#fffbe6", 7, 1), x, cupY + .3, 0),
        M.moved(lathe([[0, .05], [.02, .062], [.019, .08], [.011, .1], [0, .12]], "#ffb340", 7, 1), x, cupY + .3, 0));
    }
    return pack(M.shaded(round, flat));
  };
  // Its plinth on the bar: black marble with a gold edge on a crimson velvet runner with gold ends. The geometry's
  // base is MENORAH_BASE over its node.
  const MENORAH_BASE = .12;
  const menorahPlinth = lite => {
    const b = MENORAH_BASE, h = MENORAH_LIFT - .006;
    return pack(M.shaded([
      lathe([[0, b + .006], [.44, b + .006], [.45, b + .016], [.43, b + .022], [.43, b + h - .01], [.44, b + h - .006], [.44, b + h], [0, b + h]], "#15161a", lite ? 16 : 32, .05),
      lathe([[.432, b + .016], [.452, b + .016], [.452, b + .024], [.432, b + .024]], gold, lite ? 16 : 32, .3),
      lathe([[.434, b + h - .012], [.448, b + h - .012], [.448, b + h - .004], [.434, b + h - .004]], gold, lite ? 16 : 32, .3)
    ], [
      M.box({ w: 1.62, h: .006, d: .3, color: crimson, emissive: .08, offset: { x: 0, y: b + .003, z: 0 } }),
      ...[-1, 1].map(s => M.box({ w: .07, h: .008, d: .3, color: gold, emissive: .3, offset: { x: s * .78, y: b + .004, z: 0 } }))
    ]));
  };

  const build = (trees, lite, date = new Date()) => {
    const root = S.createNode();
    if (!trees.length) return root;
    const put = (geometry, x, y, z, yaw = 0) => {
      const n = S.createNode({ geometry, position: { x, y, z } }); n.rotation.y = yaw; S.addChild(root, n);
    };
    const tree = trees[0], height = V.surfaceAt(tree.x, lite) - .45;
    put(fir(height, tree.hx, lite), tree.x, 0, tree.z);
    for (const z of V.RIBS) if (Math.abs(z) <= 18) put(canopy(lite, 4100 + z), 0, 0, z);
    const greens = swag(lite), ring = wreath(lite), pitch = G.COLUMN_Z[1] - G.COLUMN_Z[0];
    // A swag in every bay between two columns along both long walls; the east wall's two beside the terrace door stay bare.
    for (const side of [-1, 1]) {
      const wall = side < 0 ? G.WEST_X : G.SIDE_X, yaw = -side * Math.PI / 2;
      for (let bay = -4; bay < 4; bay++) {
        const z = (bay + .5) * pitch;
        if (side > 0 && Math.abs(z) < G.OPEN + pitch / 2) continue;
        put(greens, wall - side * .25, 5.6, z, yaw);
        if (bay === -2 || bay === 2) put(ring, wall - side * .28, 4.27, z, yaw);
      }
    }
    // A great wreath centred on the glass over the terrace door, between the door's sign and the cornice.
    // Its boughs reach about 0.9 over its middle and its bow's tails about 1.3 under it, at its own size.
    const GREAT = 1.9, great = S.createNode({ geometry: ring, position: { x: G.SIDE_X - .45, y: G.HEAD - .1 - .9 * GREAT, z: 0 } });
    great.rotation.y = -Math.PI / 2; great.scale.x = great.scale.y = great.scale.z = GREAT; S.addChild(root, great);
    // A single nine-light hanukkiah, between the trays on the green marble bar, lit for the night the room is built in.
    put(menorahPlinth(lite), 9.15, 1.02 - MENORAH_BASE, -33.52);
    put(menorah(lite, candlesLit(date)), 9.15, 1.02 + MENORAH_LIFT, -33.52);
    return root;
  };

  // A Santa hat for the gorillas, in the frame `clanker-dress.js` seats a hat in (its rim at y 0, the face toward +z,
  // about a gorilla's head across): a thick white fur band, a red cap rising out of it and flopping over to one side
  // and back, and a white pompom at its tip. `santa(agent, date)` puts it on a gorilla while the display stands.
  const SANTA_RED = "#c8162e", FUR = "#f5f0e8";
  const santaHat = M.cached(() => {
    const cap = M.geometry(), sides = 12, ring = [];
    // The cap's spine (x, y, z, radius): straight up from the band, then over to +x and back, hanging down at the tip.
    const spine = [[0, .1, 0, .37], [0, .26, -.02, .33], [.02, .42, -.05, .26], [.07, .55, -.09, .19], [.16, .62, -.13, .13],
      [.26, .6, -.16, .09], [.34, .52, -.18, .065], [.39, .42, -.19, .045]];
    for (let i = 0; i < spine.length; i++) {
      const [x, y, z, r] = spine[i], a = spine[Math.max(0, i - 1)], b = spine[Math.min(spine.length - 1, i + 1)];
      // The ring stands square to the spine: its plane holds z's axis and the spine's normal in x-y.
      const tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1, nx = ty / tl, ny = -tx / tl;
      ring.push(Array.from({ length: sides }, (_, k) => {
        const t = k * tau / sides, c = Math.cos(t), sn = Math.sin(t);
        return M.pushVert(cap, x + nx * r * c, y + ny * r * c, z + r * sn);
      }));
    }
    for (let i = 0; i + 1 < ring.length; i++) for (let k = 0; k < sides; k++) {
      const q = (k + 1) % sides;
      M.face(cap, [ring[i][k], ring[i + 1][k], ring[i + 1][q], ring[i][q]], rgb(i % 2 ? SANTA_RED : "#b8122a"), { emissive: .08 });
    }
    const [tx, ty, tz] = spine[spine.length - 1];
    return M.shaded([
      cap,
      lathe([[.34, -.03], [.43, -.02], [.47, .06], [.45, .14], [.36, .17], [.3, .16]], FUR, 14, .1),
      M.moved(lathe(Array.from({ length: 7 }, (_, k) => { const t = Math.PI * k / 6; return [Math.sin(t) * .1, -Math.cos(t) * .1]; }), FUR, 10, .1), tx + .02, ty - .1, tz)
    ], []);
  });
  const santa = (agent, date) => { if (treesFor(date).length) agent.wear.hat(santaHat()); };

  // Light snow outside the glass. Each flake keeps its own spot in a shell round the pavilion (most of them close to the
  // glass, where they are seen from inside, a fifth over the vault, falling onto it), drifts a little as it falls and
  // starts again at the top; nothing falls inside. One instanced batch written in place each frame, at most as many
  // flakes as the tier carries. The fall comes and goes: every half minute to a minute and a half it eases toward a new
  // strength (`strength`), and the flakes fall faster and swing wider as it thickens. A flake's index is its turn to
  // join, so a thickening fall fades flakes in from the front of the batch and a thinning one fades them out from the
  // back; each visit starts at a strength of its own.
  const FLAKES = { high: 2200, medium: 1400, low: 700, canvas2d: 160 }, TOP = 24, FALL = .8, REACH = 14, DRIFT = .35;
  // A near lull a fifth of the time, a heavy spell one time in six, otherwise a steady fall.
  const strength = () => {
    const r = Math.random();
    return r < .2 ? .03 + .09 * Math.random() : r < .83 ? .35 + .35 * Math.random() : .8 + .2 * Math.random();
  };
  const flake = M.cached(() => {
    const g = M.geometry();
    spark(g, 0, 0, 0, .045, rgb("#f4f8ff"), .75);
    g.castShadow = false;
    return g;
  });
  const snow = renderer => {
    const canvas = renderer.kind === "canvas2d", N = canvas ? FLAKES.canvas2d : FLAKES[renderer.quality] || FLAKES.medium, rand = seeded(1207);
    const west = G.WEST_X, east = G.SIDE_X, end = G.END_Z, gap = DRIFT + .25;
    const data = new Float32Array(N * 20), fx = new Float32Array(N), fz = new Float32Array(N), floor = new Float32Array(N);
    const fy = new Float32Array(N), ph = new Float32Array(N), sp = new Float32Array(N), size = new Float32Array(N);
    const fade = Math.max(4, N * .04);
    // The four sides by length, then a distance out from the glass weighted toward it.
    const sides = [end - west + 2 * REACH, end - west + 2 * REACH, 2 * end, 2 * end], total = sides[0] * 2 + sides[2] * 2;
    for (let i = 0; i < N; i++) {
      if (rand() < .2) {
        fx[i] = west + .5 + rand() * (east - west - 1); fz[i] = (rand() * 2 - 1) * (end - .5);
        floor[i] = V.surfaceAt(fx[i] < -V.WALL_X ? V.WALL_X : fx[i], canvas) + .15;
      } else {
        const d = gap + REACH * rand() ** 2;
        let at = rand() * total, k = 0;
        while (at > sides[k]) at -= sides[k++];
        if (k === 0) { fx[i] = west - REACH + at; fz[i] = end + d; }
        else if (k === 1) { fx[i] = west - REACH + at; fz[i] = -end - d; }
        else if (k === 2) { fx[i] = east + d; fz[i] = -end + at; }
        else { fx[i] = west - d; fz[i] = -end + at; }
        floor[i] = .05;
      }
      fy[i] = rand(); ph[i] = rand() * tau; sp[i] = .7 + .6 * rand();
      const o = i * 20;
      size[i] = .7 + .5 * rand();
      data[o + 15] = 1; data[o + 16] = 1;
    }
    const node = S.createNode({ geometry: flake(), instanceData: data, instanceCount: N, drawInstanceCount: 0, instanceVersion: 0, fixedInstanceCapacity: true, sightHidden: true });
    // The strength eases from `from` to `to` over `span` seconds; `fallen` is the distance a flake of speed 1 has fallen.
    let from = strength(), to = strength(), since = 0, span = 30 + 60 * Math.random(), last = -1, fallen = 0;
    const update = time => {
      const dt = last < 0 ? 0 : Math.min(Math.max(time - last, 0), .25);
      last = time; since += dt;
      if (since >= span) { since -= span; from = to; to = strength(); span = 30 + 60 * Math.random(); }
      const u = since / span, level = from + (to - from) * u * u * (3 - 2 * u), shown = level * N;
      const count = Math.min(N, Math.ceil(shown)), drift = DRIFT * (.6 + .8 * level);
      fallen += dt * FALL * (.7 + .6 * level);
      for (let i = 0; i < count; i++) {
        const o = i * 20, tall = TOP - floor[i], s = size[i] * Math.min(1, (shown - i) / fade);
        data[o] = data[o + 5] = data[o + 10] = s;
        data[o + 12] = fx[i] + Math.sin(time * .6 + ph[i]) * drift;
        data[o + 13] = TOP - ((fy[i] * tall + fallen * sp[i]) % tall);
        data[o + 14] = fz[i] + Math.cos(time * .45 + ph[i] * 1.7) * drift;
      }
      node.drawInstanceCount = count;
      node.instanceVersion++;
    };
    return { node, update, count: N };
  };

  BL.pokerHoliday = Object.freeze({ treesFor, candlesLit, build, snow, santa, santaHat });
})();
