// Ember Den: the roots of the chapel's floating island (`BL.pokerCrossing.ISLE`), as a list. `ROOTS` is the only
// source of them: a new root is a new entry, and no model code changes. Each entry, in the room's frame (metres):
//   { id, from: [x, y, z], path: [[x, y, z], ...], radius, nodules: [{ at, r }], parent?, cradle? }
// The root runs from `from` (where it leaves the rock) through every point of `path` in order, on one smooth curve
// (`at`). `radius` is its thickness at `from`; it tapers to TIP of that at its end. A nodule swells at `at`, a fraction
// 0..1 along the curve, `r` metres round. A branch names its `parent` (listed before it) and starts on its curve; a
// `cradle` root grips the far deck from below. Today's entries come from one fixed seed: about sixty hanging roots
// leave the lower half of the island's underside (a taper DEPTH deep, `inset`) and droop to between 40 and 95 m under
// its top, a few of them forking, and six cradle roots leave its north underside and run out under the deck over
// space, just under its truss (`pokerCrossingModels.TRUSS_Y`), toward the fog's front (`FOG_Z`).
// `build(lite)` merges the roots into geometries (the hanging set's bark and nodules, and the cradle set's, which go
// under the far deck so they never pop in under a walker at the fog's SWAP), cached per `lite`, built once and never
// touched again. Lite keeps the cradle roots, every third seeded root with no parent and their branches, and every
// entry past the seeded set (`HAND`, with the parents it names), on fewer rings and sides.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, C = BL.pokerCrossing, I = C.ISLE;
  const rgbOfHex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const TRUSS_Y = BL.pokerCrossingModels.TRUSS_Y, GIRDER = BL.pokerCrossingModels.EDGE + 0.16;
  const DEPTH = 35, TIP = 0.3;
  // How far the underside's outline lies inside the rim at height y (0 at the top, nearly to a point at -DEPTH): a root
  // leaves the rock on this taper.
  const inset = y => 0.9 * Math.min(I.a, I.b) * Math.min(1, Math.max(0, -y / DEPTH));
  // The rim's distance from the island's middle along bearing th (from +z toward +x), `shrink` metres in.
  const reach = (th, shrink) => {
    const s = Math.abs(Math.sin(th)) / (I.a - shrink), c = Math.abs(Math.cos(th)) / (I.b - shrink);
    return 1 / Math.pow(Math.pow(s, I.n) + Math.pow(c, I.n), 1 / I.n);
  };

  // The curve a root draws: Catmull-Rom through `from` and its path, timed by chord length so t runs evenly along it.
  const curve = root => {
    const pts = [root.from, ...root.path], len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    const total = len[len.length - 1], last = pts.length - 1;
    const point = t => {
      const s = Math.min(1, Math.max(0, t)) * total;
      let i = 0;
      while (i < last - 1 && len[i + 1] < s) i++;
      const u = len[i + 1] > len[i] ? (s - len[i]) / (len[i + 1] - len[i]) : 0, u2 = u * u, u3 = u2 * u;
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(last, i + 2)], out = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        out[k] = 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u3);
      }
      return out;
    };
    return { point, length: total };
  };
  // The point a fraction t along a root, on the curve the builder draws.
  const at = (root, t) => curve(root).point(t);
  // The root's thickness a fraction t along it: tapering to TIP, gnarled by two slow swells keyed to its id.
  const phase = id => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return (h % 6283) / 1000; };
  const thickness = (root, t) => {
    const p = phase(root.id);
    return root.radius * (1 - (1 - TIP) * t) * (1 + 0.1 * Math.sin(t * 23 + p) + 0.06 * Math.sin(t * 61 + 2 * p));
  };

  // Roots added by hand, in the same shape, after the seeded set: lite keeps every one of them.
  const HAND = [];
  let SEEDED = 0;
  // Today's roots, from one seed, then HAND.
  const ROOTS = (() => {
    const rand = BL.math.mulberry32(0x7007), between = (lo, hi) => lo + (hi - lo) * rand(), list = [];
    const round = v => Math.round(v * 1000) / 1000, pt = (x, y, z) => [round(x), round(y), round(z)];
    const nodulesOf = (radius, count, lo) => Array.from({ length: count }, () => {
      const a = between(lo, 0.95);
      return { at: round(a), r: round(radius * (1 - (1 - TIP) * a) * between(1.25, 1.7) + 0.05) };
    }).sort((p, q) => p.at - q.at);
    // Hanging roots, spread round the underside: each leaves the taper's surface at its depth and droops, splaying
    // outward and wandering sideways as it falls.
    const HANG = 46;
    for (let i = 0; i < HANG; i++) {
      const th = (i + between(0, 0.7)) / HANG * 2 * Math.PI, y0 = -between(12, 35), out = reach(th, inset(y0)) * between(0.82, 0.96);
      const sx = Math.sin(th), sz = Math.cos(th), x0 = I.cx + sx * out, z0 = I.cz + sz * out;
      const end = Math.min(y0 - 15, -between(40, 95)), splay = between(4, 16), wander = between(1, 4), turns = between(0.6, 1.6), w0 = between(0, 6.28);
      const steps = 5 + Math.floor(rand() * 3), path = [];
      for (let j = 1; j <= steps; j++) {
        const f = j / steps, side = Math.sin(f * turns * Math.PI + w0) * wander * f, o = splay * Math.pow(f, 0.7);
        path.push(pt(x0 + sx * o + sz * side + between(-0.8, 0.8), y0 + (end - y0) * Math.pow(f, 0.85), z0 + sz * o - sx * side + between(-0.8, 0.8)));
      }
      const radius = round(between(0.35, 0.55) + (y0 - end) / 120);
      list.push({ id: "hang-" + i, from: pt(x0, y0, z0), path, radius, nodules: nodulesOf(radius, 2 + Math.floor(rand() * 4), 0.15) });
    }
    // Forks: a branch leaves a hanging root part way down and droops off on its own line.
    for (let b = 0; b < 16; b++) {
      const parent = list[Math.floor(rand() * HANG)], a = between(0.3, 0.7), from = at(parent, a);
      const th = between(0, 2 * Math.PI), sx = Math.sin(th), sz = Math.cos(th), drop = between(10, 28), spread = between(3, 8), path = [];
      for (let j = 1; j <= 4; j++) {
        const f = j / 4;
        path.push(pt(from[0] + sx * spread * Math.pow(f, 0.6), from[1] - drop * Math.pow(f, 1.1), from[2] + sz * spread * Math.pow(f, 0.6)));
      }
      const radius = round(thickness(parent, a) * 0.6);
      list.push({ id: "branch-" + b, parent: parent.id, from: pt(...from), path, radius, nodules: nodulesOf(radius, 1 + Math.floor(rand() * 2), 0.3) });
    }
    // Cradle roots: out of the north underside on its taper, north and up under the landing, then along under the
    // deck just beneath its truss (two under each girder, two braiding from side to side), held off the girders by
    // their own thickness, toward the fog's front.
    for (let c = 0; c < 6; c++) {
      const s = c & 1 ? 1 : -1, braid = c >= 4, depth = between(4, 8), radius = round(between(0.22, 0.32));
      const x0 = C.X + s * between(0.6, 2.4), z0 = C.LAND_Z - inset(-depth) - 0.3, under = braid ? 0 : s * (GIRDER + (c < 2 ? -0.12 : 0.12));
      const far = C.FOG_Z - 1 - between(0, c < 2 ? 2 : 22), level = TRUSS_Y - 1.17 * radius, ux = C.X + (braid ? 0 : under);
      // The climb eases in under the girder from below, so the curve never overshoots up into the truss.
      const path = [pt(x0 * 0.5 + ux * 0.5, -depth + 1.2, C.LAND_Z + 2), pt(ux, level - 0.6, C.LAND_Z + 5), pt(ux, level - 0.12, C.LAND_Z + 8)];
      const along = Math.max(3, Math.round((far - C.LAND_Z - 11) / 6));
      for (let j = 0; j <= along; j++) {
        const f = j / along, z = C.LAND_Z + 11 + (far - C.LAND_Z - 11) * f;
        const x = braid ? C.X + s * GIRDER * Math.sin(f * along * 0.5 * Math.PI) : C.X + under + between(-0.12, 0.12);
        path.push(pt(x, TRUSS_Y - 1.17 * radius * (1 - (1 - TIP) * (0.1 + 0.9 * f)) - 0.02, z));
      }
      list.push({ id: "cradle-" + c, cradle: true, from: pt(x0, -depth, z0), path, radius, nodules: nodulesOf(radius, 1 + Math.floor(rand() * 2), 0.3) });
    }
    SEEDED = list.length;
    list.push(...HAND);
    return Object.freeze(list.map(r => Object.freeze({ ...r, from: Object.freeze(r.from), path: Object.freeze(r.path.map(Object.freeze)),
      nodules: Object.freeze(r.nodules.map(Object.freeze)) })));
  })();

  // The bark glows faintly in its own colour (WOOD_GLOW), and warms toward EMBER within NEAR of a nodule (up to
  // WOOD_GLOW + NODULE_GLOW), so the network reads against the night on the moon's far side; the nodules (GLOW, at 0.6)
  // stay the brightest points.
  const BARK = ["#6b4a33", "#5e4130", "#7a5538", "#654630", "#82603f", "#584030"], GLOW = "#ffb35c";
  const WOOD_GLOW = 0.28, NODULE_GLOW = 0.24, NEAR = 0.07, EMBER = rgbOfHex("#c8743c");
  const hex = (rgb, k) => "#" + rgb.map(v => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, "0")).join("");
  // One root's tube. M.tube frames each ring off (ty, -tx), which collapses on a run along z; a root that runs more
  // along z than it falls (the cradle roots) is drawn turned a quarter about x and turned back. The turn is chosen once a
  // root, so one path that both falls and runs along z (an L) can still twist its ring where it bends.
  const tubeOf = (root, lite) => {
    const { point, length } = curve(root), id = phase(root.id), bark = rgbOfHex(BARK[Math.floor(id * 1000) % BARK.length]);
    let flat = Infinity, run = Infinity;
    for (let k = 0; k <= 32; k++) {
      const a = point(Math.max(0, k / 32 - 0.01)), b = point(Math.min(1, k / 32 + 0.01)), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const l = Math.hypot(dx, dy, dz) || 1;
      flat = Math.min(flat, Math.hypot(dx, dy) / l); run = Math.min(run, Math.hypot(dx, dz) / l);
    }
    const turned = run > flat;
    const rings = Math.max(lite ? 3 : 6, Math.min(lite ? 16 : 64, Math.round(length / (lite ? 4 : 1.25))));
    // How warm the bark is a fraction t along the root: 1 at a nodule, 0 past NEAR of every one.
    const warm = t => { let w = 0; for (const n of root.nodules) w = Math.max(w, 1 - Math.abs(t - n.at) / NEAR); return w; };
    const segments = lite ? 5 : 10;
    const geo = M.tube({
      path: t => { const p = point(t); return turned ? { x: p[0], y: -p[2], z: p[1] } : { x: p[0], y: p[1], z: p[2] }; },
      radius: t => thickness(root, t), rings, segments,
      colorFn: t => {
        const k = (1 - 0.18 * t) * (0.9 + 0.2 * (0.5 + 0.5 * Math.sin(t * 37 + id * 3))), w = 0.6 * warm(t);
        return hex(bark.map((v, i) => v * (1 - w) + EMBER[i] * w), k);
      }
    });
    for (let f = 0; f < geo.faces.length; f++) geo.faces[f].emissive = WOOD_GLOW + NODULE_GLOW * warm(Math.floor(f / segments) / rings);
    if (turned) { const v = geo.verts; for (let i = 0; i < v.length; i += 3) { const y = v[i + 1]; v[i + 1] = v[i + 2]; v[i + 2] = -y; } }
    return geo;
  };
  const noduleOf = (root, n, lite) => {
    const p = at(root, n.at), r = n.r, k = Math.SQRT1_2;
    const profile = lite ? [[0, -r], [r, 0], [0, r]] : [[0, -r], [r * k, -r * k], [r, 0], [r * k, r * k], [0, r]];
    return M.moved(M.lathe({ profile, segments: lite ? 5 : 8, color: GLOW, emissive: 0.6 }), p[0], p[1], p[2]);
  };
  // What `lite` keeps of a list: every cradle root, every third seeded root with no parent, the branches of those kept,
  // and every entry past the seeded set with the parents it names, so a root added by hand shows on Canvas 2D too.
  const keep = (list, lite) => {
    if (!lite) return list;
    const kept = new Set(), forced = new Set(), byId = new Map(list.map(root => [root.id, root]));
    for (let i = SEEDED; i < list.length; i++) for (let root = list[i]; root && !forced.has(root.id); root = byId.get(root.parent)) forced.add(root.id);
    let trunk = 0;
    return list.filter((root, i) => {
      const seededTrunk = i < SEEDED && !root.cradle && !root.parent, third = seededTrunk && trunk++ % 3 === 0;
      const ok = forced.has(root.id) || root.cradle || (root.parent ? kept.has(root.parent) : third);
      if (ok) kept.add(root.id);
      return ok;
    });
  };
  // A set of roots as two geometries, the bark and its nodules.
  const pair = (chosen, lite) => {
    const roots = M.merge(...chosen.map(root => tubeOf(root, lite)));
    const nodules = M.merge(...chosen.flatMap(root => root.nodules.map(n => noduleOf(root, n, lite))));
    roots.smooth = true; roots.castShadow = false;
    nodules.smooth = true; nodules.castShadow = false; nodules.fogPierce = 1;
    return [roots, nodules];
  };
  const make = (lite, list) => {
    const chosen = keep(list, lite), [roots, nodules] = pair(chosen.filter(root => !root.cradle), lite);
    const [cradle, cradleNodules] = pair(chosen.filter(root => root.cradle), lite);
    return Object.freeze({ roots, nodules, cradle, cradleNodules });
  };
  const cache = M.scopedMap();
  // `{ roots, nodules, cradle, cradleNodules }`: the hanging roots' bark and nodules, which hang under the island, and the
  // cradle roots', which the scene hangs under the far deck so they show with it; `list` defaults to ROOTS (cached per
  // `lite`), any other is built fresh.
  const build = (lite, list = ROOTS) => {
    if (list !== ROOTS) return make(lite, list);
    const key = lite ? "lite" : "full";
    if (!cache.has(key)) cache.set(key, make(lite, list));
    return cache.get(key);
  };
  BL.pokerRoots = Object.freeze({ ROOTS, DEPTH, TIP, inset, reach, at, build });
})();
