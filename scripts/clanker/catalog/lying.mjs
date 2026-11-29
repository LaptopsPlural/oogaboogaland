// node scripts/clanker/catalog/lying.mjs measure [names] : each lying pose record (lying-poses.mjs), on both sides, measured
//   the way the clanker collab measured its tuned pose (claude/layfloat, headrest, elbowanim, weldgap): each part's lowest
//   over the ground, which rest on it, how deep any part goes into another, the head's rest, the elbows' and knees' fold
//   from standing into the pose, the torso's weld, and the footprint against the bed and the old rig's pose.
// node scripts/clanker/catalog/lying.mjs search <name> <json> : a grid over a record's fields, e.g.
//   '{"top.leg.0":[-60,-40,-20],"top.leg.1":[30,60,90]}', each scored on the pass bars, the best ten printed.
// node scripts/clanker/catalog/lying.mjs sheet <names> [label] : each record drawn alone on the ground (every other prop
//   hidden), four views, its measures under it, to untracked/clanker-outfits/lying/<label>-<name>.png.
// Blocks are the rig's cells, 0.053 m, as the collab's numbers are. The game draws the rig at K (0.9564) of its size.
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { launch, dispose } from "../../../test/browser.mjs";
import { POSES } from "./lying-poses.mjs";
const ROOT = new URL("../../../", import.meta.url).pathname, OUT = ROOT + "untracked/clanker-outfits/lying/";
const [, , cmd = "measure", ...args] = process.argv;

// The page's side: everything below runs inside the studio page.
const LIB = () => {
  const M = BL.clankerModel, S = BL.scene, C = 0.053, K = BL.clankerBody.K, Rt = BL.scenes.studio.root;
  const GROUPS = ["head", "torso", "armR", "foreR", "armL", "foreL", "legR", "shinR", "legL", "shinL"];
  // parts that join at a joint (their meeting is the joint, not a fault)
  const JOINED = new Set(["head|torso", "torso|armR", "torso|armL", "armR|foreR", "armL|foreL", "torso|legR", "torso|legL", "legR|shinR", "legL|shinL"]);
  const r = M.rig(M.sets.B, "ape"); S.addChild(Rt, r.root); r.root.position.x = 30;
  const owner = new Map(); for (const g of GROUPS) if (g !== "torso" && r[g]) owner.set(r[g], g);
  // each group's world triangles and vertices, walking its node's subtree but not into another group's node
  const gather = () => { S.updateWorld(r.root); const G = {}; for (const g of GROUPS) G[g] = { tris: [], pts: [], meshes: [] };
    (function walk(n, g) { if (n.visible === false) return; const own = owner.get(n); if (own) g = own;
      const geo = n.geometry; if (geo && geo.verts && geo.faces && geo.faces.length) { const V = geo.verts, W = n.world, P = [], T = [];
        for (let i = 0; i < V.length; i += 3) P.push(W[0]*V[i]+W[4]*V[i+1]+W[8]*V[i+2]+W[12], W[1]*V[i]+W[5]*V[i+1]+W[9]*V[i+2]+W[13], W[2]*V[i]+W[6]*V[i+1]+W[10]*V[i+2]+W[14]);
        for (const f of geo.faces) { if (f.dash) continue; const I = f.i; for (let k = 1; k + 1 < I.length; k++) T.push(I[0], I[k], I[k + 1]); }
        // closed: every edge (by its points' places) used an even number of times
        const key = (i) => Math.round(P[i*3] * 4000) + "," + Math.round(P[i*3+1] * 4000) + "," + Math.round(P[i*3+2] * 4000), E = new Map();
        for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = key(T[t + e]), b = key(T[t + (e + 1) % 3]); if (a === b) continue; const u = a < b ? a + "|" + b : b + "|" + a; E.set(u, (E.get(u) || 0) + 1); }
        let open = 0; for (const v of E.values()) if (v % 2) open++;
        const at = G[g].pts.length / 3; for (const v of P) G[g].pts.push(v); for (const t of T) G[g].tris.push(at + t);
        G[g].meshes.push({ pts: P, tris: T, open, node: n }); }
      for (const c of n.children || []) walk(c, g); })(r.root, "torso");
    return G; };
  // Inside test: a ray along +x from the point, crossings of the group's triangles counted (binned by y z cell).
  const binOf = (grp) => { if (grp.bins) return grp.bins; const P = grp.pts, T = grp.tris, B = new Map(), cell = C;
    for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const y0 = Math.floor(Math.min(P[a+1], P[b+1], P[c+1]) / cell), y1 = Math.floor(Math.max(P[a+1], P[b+1], P[c+1]) / cell), z0 = Math.floor(Math.min(P[a+2], P[b+2], P[c+2]) / cell), z1 = Math.floor(Math.max(P[a+2], P[b+2], P[c+2]) / cell);
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = y * 100003 + z; let l = B.get(k); if (!l) B.set(k, l = []); l.push(t); } }
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let m = 0; m < 3; m++) { lo[m] = Math.min(lo[m], P[i + m]); hi[m] = Math.max(hi[m], P[i + m]); }
    const V = new Map(); for (let i = 0; i < P.length; i += 3) { const k = Math.floor(P[i] / cell) + "," + Math.floor(P[i+1] / cell) + "," + Math.floor(P[i+2] / cell); let l = V.get(k); if (!l) V.set(k, l = []); l.push(i); }
    return grp.bins = { B, lo, hi, V }; };
  const inside = (grp, x, y, z) => { const { B, lo, hi } = binOf(grp); if (x < lo[0] || y < lo[1] || z < lo[2] || x > hi[0] || y > hi[1] || z > hi[2]) return false;
    const l = B.get(Math.floor(y / C) * 100003 + Math.floor(z / C)); if (!l) return false; const P = grp.pts, T = grp.tris; let n = 0;
    for (const t of l) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const ay = P[a+1] - y, az = P[a+2] - z, by = P[b+1] - y, bz = P[b+2] - z, cy = P[c+1] - y, cz = P[c+2] - z;
      const d0 = ay * bz - az * by, d1 = by * cz - bz * cy, d2 = cy * az - cz * ay;
      if (!((d0 > 0 && d1 > 0 && d2 > 0) || (d0 < 0 && d1 < 0 && d2 < 0))) continue; const s = d0 + d1 + d2;
      const hx = (P[a] * d1 + P[b] * d2 + P[c] * d0) / s; if (hx > x) n++; }
    return (n & 1) === 1; };
  // distance (blocks) from a point to the group's nearest triangle, its triangles binned in 3D by their boxes
  const tbins = (grp) => { if (grp.tb) return grp.tb; const P = grp.pts, T = grp.tris, B = new Map();
    for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, lo = [0, 1, 2].map((m) => Math.floor(Math.min(P[a+m], P[b+m], P[c+m]) / C)), hi = [0, 1, 2].map((m) => Math.floor(Math.max(P[a+m], P[b+m], P[c+m]) / C));
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) { const key = i + "," + j + "," + k; let l = B.get(key); if (!l) B.set(key, l = []); l.push(t); } }
    return grp.tb = B; };
  const triDist = (P, a, b, c, p) => { const ab = [P[b]-P[a], P[b+1]-P[a+1], P[b+2]-P[a+2]], ac = [P[c]-P[a], P[c+1]-P[a+1], P[c+2]-P[a+2]], ap = [p[0]-P[a], p[1]-P[a+1], p[2]-P[a+2]], dot = (u, v) => u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
    const d1 = dot(ab, ap), d2 = dot(ac, ap); let q;
    if (d1 <= 0 && d2 <= 0) q = [P[a], P[a+1], P[a+2]]; else { const bp = [p[0]-P[b], p[1]-P[b+1], p[2]-P[b+2]], d3 = dot(ab, bp), d4 = dot(ac, bp);
      if (d3 >= 0 && d4 <= d3) q = [P[b], P[b+1], P[b+2]]; else { const cp = [p[0]-P[c], p[1]-P[c+1], p[2]-P[c+2]], d5 = dot(ab, cp), d6 = dot(ac, cp), vc = d1*d4 - d3*d2, vb = d5*d2 - d1*d6, va = d3*d6 - d5*d4;
        if (d6 >= 0 && d5 <= d6) q = [P[c], P[c+1], P[c+2]];
        else if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); q = [P[a]+ab[0]*v, P[a+1]+ab[1]*v, P[a+2]+ab[2]*v]; }
        else if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); q = [P[a]+ac[0]*w, P[a+1]+ac[1]*w, P[a+2]+ac[2]*w]; }
        else if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); q = [P[b]+(P[c]-P[b])*w, P[b+1]+(P[c+1]-P[b+1])*w, P[b+2]+(P[c+2]-P[b+2])*w]; }
        else { const den = 1 / (va + vb + vc), v = vb * den, w = vc * den; q = [P[a]+ab[0]*v+ac[0]*w, P[a+1]+ab[1]*v+ac[1]*w, P[a+2]+ab[2]*v+ac[2]*w]; } } }
    return Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]); };
  const nearest = (grp, x, y, z) => { const B = tbins(grp), P = grp.pts, T = grp.tris, cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C), p = [x, y, z]; let d = 1e9;
    for (let R = 0; R < 14; R++) { for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== R) continue; const l = B.get((cx+i) + "," + (cy+j) + "," + (cz+k)); if (l) for (const t of l) d = Math.min(d, triDist(P, T[t]*3, T[t+1]*3, T[t+2]*3, p)); }
      if (d <= R * C) break; }
    return d / C; };
  // the deepest any point of a goes into b where b shows (blocks): a point also inside a part joined to b is inside b's
  // hidden end (a thigh's top inside the hips) and is left out, as are points within `clear` blocks of `from` (the crotch)
  let STRIDE = 6;
  const into = (a, b, from, clear, hide = []) => { const P = a.pts; let deep = 0, n = 0;
    for (let i = 0; i < P.length; i += STRIDE) { const x = P[i], y = P[i+1], z = P[i+2]; if (from && Math.hypot(x - from[0], y - from[1], z - from[2]) < clear * C) continue;
      if (hide.some((h) => h.meshes.some((mh) => inside(mh, x, y, z)))) continue;
      let d = 0; for (const mb of b.meshes) if (inside(mb, x, y, z)) d = Math.max(d, nearest(mb, x, y, z));
      if (d > deep) deep = d; if (d > 0.5) n++; }
    return [deep, n]; };
  const at = (n) => [n.world[12], n.world[13], n.world[14]];
  // named points: handR/L (the fist's far end), elbowR/L, kneeR/L, footR/L, head (its middle), chest; UNDER and TOP name a side
  const FIST = {}; for (const sd of ["R", "L"]) { const V = r["fore" + sd].geometry.verts; let best = null, bd = -1; for (let i = 0; i < V.length; i += 3) { const d = Math.hypot(V[i], V[i + 1], V[i + 2]); if (d > bd) { bd = d; best = [V[i], V[i + 1], V[i + 2]]; } } FIST[sd] = best.map((v) => v * 0.85); }
  const HEADMID = (() => { const V = r.head.geometry.verts, c = [0, 0, 0]; for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) c[k] += V[i + k]; return c.map((v) => v / (V.length / 3)); })();
  const point = (name, top, G) => { const id = name.replace("UNDER", top === "R" ? "L" : "R").replace("TOP", top), sd = id.slice(-1);
    if (id.startsWith("hand")) { const F = r["fore" + sd].world, w = FIST[sd]; return [F[0]*w[0]+F[4]*w[1]+F[8]*w[2]+F[12], F[1]*w[0]+F[5]*w[1]+F[9]*w[2]+F[13], F[2]*w[0]+F[6]*w[1]+F[10]*w[2]+F[14]]; }
    if (id.startsWith("elbow")) return at(r["fore" + sd]); if (id.startsWith("knee")) return at(r["shin" + sd]); if (id.startsWith("foot")) return at(r["shin" + sd + "Foot"]);
    if (id === "head") { const W = r.head.world, w = HEADMID; return [W[0]*w[0]+W[4]*w[1]+W[8]*w[2]+W[12], W[1]*w[0]+W[5]*w[1]+W[9]*w[2]+W[13], W[2]*w[0]+W[6]*w[1]+W[10]*w[2]+W[14]]; }
    if (id === "belly") return at(r.abdomen);
    return at(r[id]); };
  // a record's goals: { near: [a, b], max } (blocks apart at most), { low: a, max } (its height over the ground at most),
  // { high: a, min } (at least); each the blocks it misses by
  // { at: a, ref: b, off: [ahead, toward the head, out to a's side], max }: a within max blocks of that place, the lying
  // body's own axes taken from its chest (its front, its length, its side)
  const frame = () => { const W = r.chest.world, nl = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }; return { L: nl([W[0], W[1], W[2]]), U: nl([W[4], W[5], W[6]]), F: nl([W[8], W[9], W[10]]) }; };
  const goalsOf = (rec, top, G) => (rec.goals || []).map((g) => { if (g.at) { const fr = frame(), id = g.at.replace("UNDER", top === "R" ? "L" : "R").replace("TOP", top), sg = id.endsWith("R") ? -1 : 1, p = point(g.at, top, G), q = point(g.ref, top, G).map((v, i) => v + (fr.F[i] * g.off[0] + fr.U[i] * g.off[1] + fr.L[i] * sg * g.off[2]) * C);
      const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / C; return [g.at + "@" + g.ref, +Math.max(0, d - g.max).toFixed(2), +d.toFixed(1)]; }
    if (g.near) { const d = Math.hypot(...point(g.near[0], top, G).map((v, i) => v - point(g.near[1], top, G)[i])) / C; return [g.near.join("~"), +Math.max(0, d - g.max).toFixed(2), +d.toFixed(1)]; }
    if (g.low) { const h = point(g.low, top, G)[1] / C; return [g.low + " low", +Math.max(0, h - g.max).toFixed(2), +h.toFixed(1)]; }
    const h = point(g.high, top, G)[1] / C; return [g.high + " high", +Math.max(0, g.min - h).toFixed(2), +h.toFixed(1)]; });
  const posed = (rec, top, lay = 1, t = 1) => { M.layPoses[9] = rec; M.pose(r, t, null, { lay, layPose: 9, layTop: top }); S.updateWorld(r.root); };
  // the elbows' and knees' fold through lying down from standing: signed against each joint's hinge (positive folds the
  // right way), and how square the fold is to the hinge (1 square)
  // a joint's angle in its hinge's plane (degrees, signed about the upper part's side axis; 0 straight), and how square
  // the fold is to the hinge (1 square); each part's bone runs down its own -y
  const bendOf = (up, low) => { S.updateWorld(r.root); const A = r[up].world, F = r[low].world;
    const n = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, U = n([-A[4], -A[5], -A[6]]), Fv = n([-F[4], -F[5], -F[6]]), hx = n([A[0], A[1], A[2]]);
    const c = [U[1]*Fv[2]-U[2]*Fv[1], U[2]*Fv[0]-U[0]*Fv[2], U[0]*Fv[1]-U[1]*Fv[0]], cl = Math.hypot(...c), ang = Math.atan2(c[0]*hx[0]+c[1]*hx[1]+c[2]*hx[2], U[0]*Fv[0]+U[1]*Fv[1]+U[2]*Fv[2]) * 180 / Math.PI;
    return [ang, cl > 0.17 ? Math.abs(c[0]*hx[0]+c[1]*hx[1]+c[2]*hx[2]) / cl : 1]; };
  // each joint's angle standing (its rest), and which way it folds (an elbow sitting, a knee in the air)
  M.pose(r, 1, null, {}); const REST = { foreR: bendOf("armR", "foreR")[0], foreL: bendOf("armL", "foreL")[0], shinR: bendOf("legR", "shinR")[0], shinL: bendOf("legL", "shinL")[0] };
  M.pose(r, 1, null, { sit: 1 }); const FLEX = { foreR: Math.sign(bendOf("armR", "foreR")[0] - REST.foreR) || 1, foreL: Math.sign(bendOf("armL", "foreL")[0] - REST.foreL) || 1 };
  M.pose(r, 1, null, { air: 1 }); FLEX.shinR = Math.sign(bendOf("legR", "shinR")[0] - REST.shinR) || 1; FLEX.shinL = Math.sign(bendOf("legL", "shinL")[0] - REST.shinL) || 1;
  // the old rig's footprint lying, in its root's frame, and its hips (between its legs)
  const oldPrint = {}; for (const lounge of ["left", "right", "back"]) { const a = BL.agent.create({ managed: true, groundAt: () => 0 }); for (let i = 0; i < 60; i++) a.poseManaged(0.05, 0, 0, 0, 0, 0, false, false, lounge, { walkPhase: NaN });
    const d = a.parts, droot = (function up(n) { while (n.parent) n = n.parent; return n; })(d.legR); S.updateWorld(droot);
    let lo = [1e9, 1e9], hi = [-1e9, -1e9]; const take = (n) => { if (n.geometry && n.geometry.verts && n.visible !== false) { const V = n.geometry.verts, W = n.world; for (let i = 0; i < V.length; i += 3) { const x = W[0]*V[i]+W[4]*V[i+1]+W[8]*V[i+2]+W[12], z = W[2]*V[i]+W[6]*V[i+1]+W[10]*V[i+2]+W[14]; lo[0] = Math.min(lo[0], x); hi[0] = Math.max(hi[0], x); lo[1] = Math.min(lo[1], z); hi[1] = Math.max(hi[1], z); } } for (const c of n.children || []) take(c); };
    take(droot);
    oldPrint[lounge] = { lo, hi, hips: [(d.legR.world[12] + d.legL.world[12]) / 2, (d.legR.world[14] + d.legL.world[14]) / 2] }; a.dispose(); }
  // Reaching: one limb's four angles [swing, elbow or knee, roll, yaw] found so its end (a fist, or a foot) comes to a
  // place in the lying body's frame (`at`: { ref, off }) with its middle joint toward another (`pole`), as an animator
  // places a limb; the joint kept in its natural range (an elbow 0 to -150, a knee 0 to 150), the others of the record held.
  const placeOf = (spec, top) => { const fr = frame(), sg = spec.side === "R" ? -1 : 1, q = point(spec.ref, top); return q.map((v, i) => v + (fr.F[i] * spec.off[0] + fr.U[i] * spec.off[1] + fr.L[i] * sg * spec.off[2]) * C); };
  const reach = (rec, top, limb, at, pole) => { const [sideKey, kind] = limb.split("."), sd = sideKey === "top" ? top : top === "R" ? "L" : "R", arr = rec[sideKey][kind];
    const end = (kind === "arm" ? "hand" : "foot") + sd, mid = (kind === "arm" ? "elbow" : "knee") + sd, lo = kind === "arm" ? -150 : 0, hi = kind === "arm" ? 0 : 150;
    const cost = () => { posed(rec, top); const e = point(end, top), m = point(mid, top), T = placeOf({ ...at, side: sd }, top), P = placeOf({ ...pole, side: sd }, top);
      const toT = Math.hypot(e[0] - T[0], e[1] - T[1], e[2] - T[2]) / C, toP = Math.hypot(m[0] - P[0], m[1] - P[1], m[2] - P[2]) / C;
      return toT + 0.15 * toP + Math.max(0, arr[1] - hi, lo - arr[1]) + Math.max(0, Math.abs(arr[2]) - 90) + Math.max(0, Math.abs(arr[3]) - 100); };
    let best = cost();
    for (const step of [30, 15, 8, 4, 2, 1]) for (let round = 0; round < 6; round++) { let moved = false;
      for (let j = 0; j < 4; j++) for (const dv of [-step, step]) { const was = arr[j]; arr[j] = was + dv; const c = cost(); if (c < best - 1e-4) { best = c; moved = true; } else arr[j] = was; }
      if (!moved) break; }
    posed(rec, top); const e = point(end, top), T = placeOf({ ...at, side: sd }, top);
    return { arr: arr.map((v) => +v.toFixed(1)), miss: +(Math.hypot(e[0] - T[0], e[1] - T[1], e[2] - T[2]) / C).toFixed(2) }; };
  // a record's reaches in order (each limb placed with those before it held); "both" places the top side's and gives the
  // under side the same angles (mirrored by the rig)
  const reachAll = (rec, top) => { const out = [];
    for (const rc of rec.reaches || []) { const both = rc.limb.startsWith("both."), limb = both ? rc.limb.replace("both.", "top.") : rc.limb, res = reach(rec, top, limb, rc.at, rc.pole);
      if (both) rec.under[limb.split(".")[1]] = rec.top[limb.split(".")[1]].slice(); out.push([rc.limb, res.miss]); }
    return { rec, out }; };
  const quick = (rec, top) => { posed(rec, top); const G = gather(), m = { top, low: {} };
    for (const g of GROUPS) { let lo = 1e9; const P = G[g].pts; for (let i = 1; i < P.length; i += 3) lo = Math.min(lo, P[i]); m.low[g] = lo / C; }
    let s = 0; for (const g of rec.rests || []) { const [n, tol = 0.5] = g.split(":"), id = n.replace("UNDER", top === "R" ? "L" : "R").replace("TOP", top); s += Math.max(0, m.low[id] - +tol) * 3; }
    for (const g of GROUPS) if (m.low[g] < -1 && !(rec.sink && /^(arm|fore)/.test(g) && g.endsWith(top === "R" ? "L" : "R"))) s += (-1 - m.low[g]) * 5;
    for (const g of goalsOf(rec, top, G)) s += g[1] * 2;
    return s; };
  const measure = (rec, top, fast) => { STRIDE = fast ? 15 : 6;
    posed(rec, top); const G = gather(), m = { name: rec.name, top };
    // lows over the ground (the rig rests its lowest support on y 0)
    m.low = {}; let ground = 1e9; for (const g of GROUPS) { let lo = 1e9; const P = G[g].pts; for (let i = 1; i < P.length; i += 3) lo = Math.min(lo, P[i]); m.low[g] = +(lo / C).toFixed(2); }
    ground = 0;
    m.ground = +(ground / C).toFixed(2); m.resting = GROUPS.filter((g) => m.low[g] - m.ground < 0.5);
    let high = -1e9; for (const g of GROUPS) { const P = G[g].pts; for (let i = 1; i < P.length; i += 3) high = Math.max(high, P[i]); } m.high = +((high - ground) / C).toFixed(1);
    // parts into parts
    const hipMid = at(r.legR).map((v, i) => (v + at(r.legL)[i]) / 2); m.into = [];
    for (let i = 0; i < GROUPS.length; i++) for (let j = 0; j < GROUPS.length; j++) { if (i === j) continue; const a = GROUPS[i], b = GROUPS[j]; if (JOINED.has(a + "|" + b) || JOINED.has(b + "|" + a)) continue;
      const crotch = /^(leg|shin)/.test(a) && /^(leg|shin)/.test(b); const hide = GROUPS.filter((g) => g !== a && g !== b && (JOINED.has(b + "|" + g) || JOINED.has(g + "|" + b))).map((g) => G[g]); const [deep, n] = into(G[a], G[b], crotch ? hipMid : null, 9, hide); if (deep > 0.25) m.into.push([a, b, +deep.toFixed(2), n]); }
    m.worst = m.into.reduce((w, e) => Math.max(w, e[2]), 0);
    // the head: its lowest over the ground, and the most of anything under it (its rest)
    m.headLow = +((m.low.head - m.ground)).toFixed(2);
    // the footprint in the game's frame and size: the body's hips set on the old rig's
    const lounge = rec.lounge === "back" ? "back" : top === "L" ? "left" : "right", old = oldPrint[lounge]; let lo = [1e9, 1e9], hi = [-1e9, -1e9];
    for (const g of GROUPS) { const P = G[g].pts; for (let i = 0; i < P.length; i += 3) { lo[0] = Math.min(lo[0], P[i]); hi[0] = Math.max(hi[0], P[i]); lo[1] = Math.min(lo[1], P[i+2]); hi[1] = Math.max(hi[1], P[i+2]); } }
    const toGame = (v, k) => (v - hipMid[k === 0 ? 0 : 2]) * K + old.hips[k];
    m.print = { x: [toGame(lo[0], 0), toGame(hi[0], 0)].map((v) => +v.toFixed(2)), z: [toGame(lo[1], 1), toGame(hi[1], 1)].map((v) => +v.toFixed(2)), oldX: [old.lo[0], old.hi[0]].map((v) => +v.toFixed(2)), oldZ: [old.lo[1], old.hi[1]].map((v) => +v.toFixed(2)) };
    m.print.size = [+(m.print.x[1] - m.print.x[0]).toFixed(2), +(m.print.z[1] - m.print.z[0]).toFixed(2)];
    m.print.past = +Math.max(0, old.lo[0] - m.print.x[0], m.print.x[1] - old.hi[0], old.lo[1] - m.print.z[0], m.print.z[1] - old.hi[1]).toFixed(2);
    // the folds from standing into the pose
    m.goals = goalsOf(rec, top, G);
    // the arms, natural: each hand rests on the ground or on the body (the forearm's hand end within a block of either), and
    // no upper arm swung behind the back past 60 degrees (measured in the chest's frame)
    m.arms = {}; const Cw = r.chest.world, cu = [Cw[4], Cw[5], Cw[6]], cf = [Cw[8], Cw[9], Cw[10]], nl = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
    for (const sd of ["R", "L"]) { const P = G["fore" + sd].pts, others = GROUPS.filter((g) => g !== "fore" + sd && g !== "arm" + sd).map((g) => G[g]), fist = point("hand" + sd, top, G); let rest = 1e9;
      // (the hand's end: the forearm's points within 4 blocks of the fist, so an elbow on the body is no support for a raised hand)
      for (let i = 0; i < P.length && rest > 0.05; i += 3 * 3) { if (Math.hypot(P[i] - fist[0], P[i+1] - fist[1], P[i+2] - fist[2]) > 4 * C) continue; rest = Math.min(rest, P[i + 1] / C); for (const o of others) for (const mb of o.meshes) { if (inside(mb, P[i], P[i+1], P[i+2])) { rest = 0; break; } rest = Math.min(rest, nearest(mb, P[i], P[i+1], P[i+2])); } }
      const A = r["arm" + sd].world, d = nl([-A[4], -A[5], -A[6]]), up = nl(cu), fw = nl(cf), fy = d[0]*up[0]+d[1]*up[1]+d[2]*up[2], fz = d[0]*fw[0]+d[1]*fw[1]+d[2]*fw[2];
      const back = fz < 0 && fy < 0.5 ? Math.atan2(-fz, -fy) * 180 / Math.PI : 0;
      m.arms[sd] = [+rest.toFixed(2), +back.toFixed(0)]; }
    // each joint: [its bend lying (degrees, positive the way it folds), the most it ever bends the wrong way lying down
    // from standing, how square the lying bend is to its hinge]
    m.fold = {}; for (const [up, low] of [["armR", "foreR"], ["armL", "foreL"], ["legR", "shinR"], ["legL", "shinL"]]) { let worst = 1e9, fin = 0, sq = 1;
      for (let i = 0; i <= 10; i += fast ? 5 : 1) { posed(rec, top, i / 10); const [ang, s] = bendOf(up, low), dl = ang * FLEX[low]; worst = Math.min(worst, dl); if (i === 10) { fin = dl; sq = Math.abs(dl) > 10 ? s : 1; } }
      m.fold[low] = [+fin.toFixed(0), +Math.min(0, worst).toFixed(0), +sq.toFixed(2)]; }
    posed(rec, top);
    // the torso's weld: holes and flipped edges in the sleeve against the shell
    m.faults = faults(m, rec); m.score = score(m, rec) + m.goals.reduce((t, g) => t + g[1] * 2, 0); return m; };
  // The pass bars, set by the tuned pose A (whose resting fist sinks 3.6 blocks into the hip and head 2 into its arm):
  // no part more than DEEP blocks into another where it shows; the parts the record names in `rests` within 0.5 blocks
  // of the ground; no part but the sinking arm under it; no joint folding past straight the wrong way (5 degrees) and the
  // pose's bent joints square to their hinges; the footprint no more than 0.2 m past the old rig's.
  const DEEP = 4.1;
  const faults = (m, rec) => { const f = [];
    for (const e of m.into) if (e[2] > DEEP) f.push(e[0] + ">" + e[1] + " " + e[2]);
    for (const g of rec.rests || []) { const [n, tol = 0.5] = g.split(":"), id = n.replace("UNDER", m.top === "R" ? "L" : "R").replace("TOP", m.top); if (m.low[id] > +tol) f.push(id + " up " + m.low[id]); }
    for (const g of GROUPS) if (m.low[g] < -1 && !(rec.sink && /^(arm|fore)/.test(g) && g.endsWith(m.top === "R" ? "L" : "R"))) f.push(g + " under " + m.low[g]);
    for (const [k, [, w, q]] of Object.entries(m.fold)) { if (w < -5) f.push(k + " folds back " + w); if (q < 0.85) f.push(k + " off hinge " + q); }
    if (m.print.past > 0.2) f.push("footprint past old " + m.print.past);
    for (const [sd, [rest, back]] of Object.entries(m.arms)) { if (rest > 2) f.push("hand" + sd + " floats " + rest); if (back > 60) f.push("arm" + sd + " behind the back " + back); }
    for (const k of ["foreR", "foreL"]) if (m.fold[k][0] > 150) f.push(k + " folds past 150 (" + m.fold[k][0] + ")");
    return f; };
  const score = (m, rec) => { let s = 0; for (const e of m.into) s += Math.max(0, e[2] - DEEP) * 10;
    for (const g of rec.rests || []) { const [n, tol = 0.5] = g.split(":"), id = n.replace("UNDER", m.top === "R" ? "L" : "R").replace("TOP", m.top); s += Math.max(0, m.low[id] - +tol) * 3; }
    for (const [, [, w, q]] of Object.entries(m.fold)) s += Math.max(0, -5 - w) + Math.max(0, 0.85 - q) * 40;
    for (const g of GROUPS) if (m.low[g] < -1 && !(rec.sink && /^(arm|fore)/.test(g) && g.endsWith(m.top === "R" ? "L" : "R"))) s += (-1 - m.low[g]) * 5;
    for (const [, [rest, back]] of Object.entries(m.arms)) s += Math.max(0, rest - 2) * 4 + Math.max(0, back - 60) * 0.5;
    for (const k of ["foreR", "foreL"]) s += Math.max(0, m.fold[k][0] - 150) * 0.5;
    return s + Math.max(0, m.print.past - 0.2) * 40; };
  const set = (rec, path, v) => { const k = path.split("."); let o = rec; for (let i = 0; i < k.length - 1; i++) o = o[k[i]]; o[k[k.length - 1]] = v; };
  const clone = (rec) => JSON.parse(JSON.stringify(rec));
  // the view: only this rig and the ground; the camera on a ring round the body's middle
  const stage = () => { __ooga.pilot.setExternalControl(true); for (const c of __ooga.crew.cavemen || []) if (c.root) c.root.visible = false;
    const cv = document.getElementById("scene"); document.querySelectorAll("body *").forEach((e) => { if (e !== cv && !e.contains(cv) && e.tagName !== "CANVAS" && e.id !== "lying-label") e.style.visibility = "hidden"; });
    let big = null, bigR = 0; for (const c of Rt.children) { if (c === r.root) continue; if (c.geometry) { const bb = S.boundsOf(c.geometry), rr = Math.max(bb.max[0] - bb.min[0], bb.max[2] - bb.min[2]); if (rr > bigR) { bigR = rr; big = c; } } c.visible = false; } if (big) big.visible = true;
    r.root.position.x = 0; r.root.position.z = 0; };
  const view = (yaw, pitch, dist) => { const G = gather(); let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const g of GROUPS) { const P = G[g].pts; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } }
    const c = __ooga.camera, mx = (lo[0] + hi[0]) / 2, my = (lo[1] + hi[1]) / 2, mz = (lo[2] + hi[2]) / 2;
    c.position.x = mx + Math.sin(yaw) * Math.cos(pitch) * dist; c.position.y = my + Math.sin(pitch) * dist; c.position.z = mz + Math.cos(yaw) * Math.cos(pitch) * dist; c.target.x = mx; c.target.y = my; c.target.z = mz; };
  const label = (text) => { let d = document.getElementById("lying-label"); if (!d) { d = document.createElement("div"); d.id = "lying-label"; document.body.appendChild(d); }
    Object.assign(d.style, { position: "fixed", left: "8px", top: "6px", zIndex: 99, font: "bold 15px monospace", color: "#fff", textShadow: "0 0 3px #000, 0 0 3px #000", whiteSpace: "pre", pointerEvents: "none", visibility: "visible" }); d.textContent = text; };
  const openMeshes = () => { posed(clone(M.layPoses[0]), "R"); const G = gather(), o = []; for (const g of GROUPS) for (const m of G[g].meshes) if (m.open) o.push(g + ":" + m.open + ":" + m.tris.length / 3); return o; };
  // where a goes deepest into b, in the rig's own frame
  const deepest = (rec, top, a, b) => { posed(rec, top); const G = gather(), P = G[a].pts; let best = null, bd = 0;
    for (let i = 0; i < P.length; i += 3) { let d = 0; for (const mb of G[b].meshes) if (inside(mb, P[i], P[i+1], P[i+2])) d = Math.max(d, nearest(mb, P[i], P[i+1], P[i+2])); if (d > bd) { bd = d; best = [P[i], P[i+1], P[i+2]]; } }
    return { depth: bd, at: best && best.map((v) => +(v / C).toFixed(1)), hipR: at(r.legR).map((v) => +(v / C).toFixed(1)), knee: at(r.shinR).map((v) => +(v / C).toFixed(1)), wrist: at(r.foreR).map((v) => +(v / C).toFixed(1)) }; };
  const timing = () => { const o = {}; let t = performance.now(); posed(clone(M.layPoses[0]), "R"); const G = gather(); o.gather = performance.now() - t;
    o.meshes = Object.fromEntries(GROUPS.map((g) => [g, G[g].meshes.length + "m/" + G[g].pts.length / 3 + "p/" + G[g].meshes.filter((m) => m.open).length + "open"]));
    t = performance.now(); into(G.head, G.armL, null, 0); o.headArm = performance.now() - t; t = performance.now(); into(G.foreR, G.legR, null, 0); o.foreLeg = performance.now() - t; return o; };
  window.__LY = { frame, reachAll, quick, gather, point, openMeshes, timing, deepest, r, measure, score, set, clone, posed, stage, view, label, GROUPS };
};

const b = await launch({ w: 760, h: 520 });
try {
  await b.open(`file://${ROOT}src/index.html?debug=1&nosim=1&scene=studio&character=w-s-bitcoin&pos=0&welcome=0&hour=15&day=80&compactGeometry=0`);
  for (let i = 0; i < 200; i++) { if (await b.evaluate("!!(window.__ooga && __ooga.scene && __ooga.studio && BL.clankerModel)").catch(() => false)) break; await b.sleep(150); }
  await b.sleep(800);
  await b.evaluate(`(${LIB.toString()})()`);
  const pick = (list) => (list && list !== "all" ? list.split(",") : Object.keys(POSES)).map((n) => { if (!POSES[n]) throw new Error("no pose " + n); return { ...POSES[n], name: n }; });
  const line = (m) => `${m.name} ${m.top} ${m.pass ? "PASS" : "FAIL " + m.faults.join("; ")} | score ${m.score.toFixed(1)} | resting ${m.resting.join(" ")} | head ${m.headLow} up, top ${m.high} | into ${m.into.map((e) => e[0] + ">" + e[1] + " " + e[2]).join(", ") || "none"} | folds ${Object.entries(m.fold).map(([k, [a, w, q]]) => k + " " + a + (w ? " back" + w : "") + (q < 1 ? " sq" + q : "")).join(" ")} | arms rest ${m.arms.R[0]}/${m.arms.L[0]} back ${m.arms.R[1]}/${m.arms.L[1]} | print ${m.print.size.join("x")} m, past old ${m.print.past}${m.goals.length ? " | goals " + m.goals.map((g) => g[0] + " " + g[2] + (g[1] ? " miss " + g[1] : "")).join(", ") : ""}`;
  const measureOne = async (rec, top, fast) => { const m = await b.evaluate(`(() => { const m = __LY.measure(${JSON.stringify(rec)}, "${top}", ${!!fast}); m.pass = !m.faults.length; return m; })()`); return m; };
  if (cmd === "probe") {
    // one limb's end (hand or knee) against the chest, in the lying body's own axes as seen: ahead (toward the face's side),
    // up from the ground, along (toward the head), for each value of one field (others as the record has them)
    const [name, field, values, end] = args, rec = pick(name)[0];
    for (const v of JSON.parse(values)) { const rr = JSON.parse(JSON.stringify(rec)); const p = field.replace(/^both\./, "under.").split("."); let a = rr; for (let i = 0; i < p.length - 1; i++) a = a[p[i]]; a[p[p.length - 1]] = v;
      if (field.startsWith("both.")) { const q = field.replace("both.", "top.").split("."); let b2 = rr; for (let i = 0; i < q.length - 1; i++) b2 = b2[q[i]]; b2[q[q.length - 1]] = v; }
      console.log(field, v, await b.evaluate(`(() => { __LY.posed(${JSON.stringify(rr)}, "R"); const G = __LY.gather(), e = __LY.point("${end}", "R", G), c = __LY.point("chest", "R", G), h = __LY.point("head", "R", G), C = 0.053;
        return "end " + e.map((x) => (x / C).toFixed(1)).join(",") + " | chest " + c.map((x) => (x / C).toFixed(1)).join(",") + " | head " + h.map((x) => (x / C).toFixed(1)).join(","); })()`)); } }
  else if (cmd === "close") { mkdirSync(OUT, { recursive: true }); await b.evaluate("__LY.stage()"); const [name, part, yaw = "0.8", pitch = "0.5", dist = "0.9"] = args;
    await b.evaluate(`(() => { __LY.posed(${JSON.stringify(pick(name)[0])}, "R"); const n = __LY.r["${part}"]; BL.scene.updateWorld(__LY.r.root); const W = n.world, c = __ooga.camera, x = W[12], y = W[13], z = W[14];
      c.position.x = x + Math.sin(${yaw}) * Math.cos(${pitch}) * ${dist}; c.position.y = y + Math.sin(${pitch}) * ${dist}; c.position.z = z + Math.cos(${yaw}) * Math.cos(${pitch}) * ${dist}; c.target.x = x; c.target.y = y; c.target.z = z; __LY.label("${name} close at ${part}"); })()`);
    await b.sleep(300); await b.screenshot(OUT + `close-${name}-${part}-${yaw}.png`); console.log("ok"); }
  else if (cmd === "deepest") console.log(JSON.stringify(await b.evaluate(`__LY.deepest(${JSON.stringify(pick(args[0])[0])}, "R", "${args[1]}", "${args[2]}")`)));
  else if (cmd === "timing") console.log(JSON.stringify(await b.evaluate("__LY.timing()"), null, 1));
  else if (cmd === "measure") {
    for (const rec of pick(args[0])) for (const top of rec.lounge === "back" ? ["R"] : ["R", "L"]) console.log(line(await measureOne(rec, top)));
  } else if (cmd === "search") {
    const [name, json] = args, base = pick(name)[0], grid = JSON.parse(json), keys = Object.keys(grid), rows = [];
    const combos = keys.reduce((acc, k) => acc.flatMap((c) => grid[k].map((v) => ({ ...c, [k]: v }))), [{}]);
    for (const c of combos) { const rec = JSON.parse(JSON.stringify(base)); for (const k of keys) { const p = k.split("."); let o = rec; for (let i = 0; i < p.length - 1; i++) o = o[p[i]]; o[p[p.length - 1]] = c[k]; }
      const m = await measureOne(rec, "R"); rows.push({ c, m }); }
    rows.sort((x, y) => x.m.score - y.m.score);
    for (const { c, m } of rows.slice(0, 10)) console.log(JSON.stringify(c), "|", line(m));
  } else if (cmd === "tune") {
    // one field at a time, each over its values with the others held, kept where the score is least; three rounds
    // (the grid from the command line, else the record's own `tune`; a key "both.arm.1" sets the under and top sides alike)
    const [name, json] = args, rec = pick(name)[0], grid = json ? JSON.parse(json) : rec.tune, keys = Object.keys(grid);
    const get = (o, k) => k.replace(/^both\./, "under.").split(".").reduce((a, p) => a[p], o);
    const put = (o, k, v) => { for (const kk of k.startsWith("both.") ? [k.replace("both.", "under."), k.replace("both.", "top.")] : [k]) { const p = kk.split("."); let a = o; for (let i = 0; i < p.length - 1; i++) a = a[p[i]]; a[p[p.length - 1]] = v; } };
    let best = await measureOne(rec, "R");
    for (let round = 0; round < 3; round++) { let moved = false;
      for (const k of keys) { const was = get(rec, k); let keep = was;
        for (const v of grid[k]) { if (v === was) continue; put(rec, k, v); const m = await measureOne(rec, "R"); if (m.score < best.score - 1e-6) { best = m; keep = v; moved = true; } }
        put(rec, k, keep); }
      console.log("round", round, Object.fromEntries(keys.map((k) => [k, get(rec, k)])), "score", best.score.toFixed(2)); if (!moved) break; }
    console.log(line(best)); console.log(JSON.stringify(Object.fromEntries(keys.map((k) => [k, get(rec, k)]))));
  } else if (cmd === "fit") {
    // random samples over the record's tune ranges scored quickly (rests, goals), then the best few refined one field at a
    // time with the full measure, the step halving from 10 degrees to 2.5
    const [name, n = "300"] = args, rec = pick(name)[0], grid = rec.tune, keys = Object.keys(grid), lo = keys.map((k) => Math.min(...grid[k])), hi = keys.map((k) => Math.max(...grid[k]));
    const get = (o, k) => k.replace(/^both\./, "under.").split(".").reduce((a, p) => a[p], o);
    const put = (o, k, v) => { for (const kk of k.startsWith("both.") ? [k.replace("both.", "under."), k.replace("both.", "top.")] : [k]) { const p = kk.split("."); let a = o; for (let i = 0; i < p.length - 1; i++) a = a[p[i]]; a[p[p.length - 1]] = v; } };
    let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const tries = [{ v: keys.map((k) => get(rec, k)) }];
    for (let i = 0; i < +n; i++) tries.push({ v: keys.map((k, j) => Math.round((lo[j] + rnd() * (hi[j] - lo[j])) / 5) * 5) });
    for (const t of tries) { const rr = JSON.parse(JSON.stringify(rec)); keys.forEach((k, j) => put(rr, k, t.v[j])); t.q = await b.evaluate(`__LY.quick(${JSON.stringify(rr)}, "R")`); }
    tries.sort((a, b2) => a.q - b2.q); console.log("quick best", tries.slice(0, 5).map((t) => t.q.toFixed(2) + " " + JSON.stringify(t.v)).join(" | "));
    let best = null;
    for (const t of tries.slice(0, 2)) { const rr = JSON.parse(JSON.stringify(rec)); keys.forEach((k, j) => put(rr, k, t.v[j])); let cur = await measureOne(rr, "R", true);
      for (const step of [10, 5, 2.5]) for (let round = 0; round < 2; round++) { let moved = false;
        for (let j = 0; j < keys.length; j++) for (const dv of [-step, step]) { const was = get(rr, keys[j]), v = Math.max(lo[j], Math.min(hi[j], was + dv)); if (v === was) continue; put(rr, keys[j], v);
          const m = await measureOne(rr, "R", true); if (m.score < cur.score - 1e-6) { cur = m; moved = true; } else put(rr, keys[j], was); }
        if (!moved) break; }
      if (!best || cur.score < best.m.score) best = { rr, m: cur, v: Object.fromEntries(keys.map((k) => [k, get(rr, k)])) };
      console.log("refined", cur.score.toFixed(2), JSON.stringify(Object.fromEntries(keys.map((k) => [k, get(rr, k)])))); }
    console.log(line(await measureOne(best.rr, "R"))); console.log("BEST " + JSON.stringify(best.v));
  } else if (cmd === "landmarks") {
    // each landmark of a record's pose in its lying frame relative to the chest: [ahead, toward the head, out to the right],
    // with the ground's height and each landmark's height over it, in blocks
    for (const rec of pick(args[0])) console.log(rec.name, await b.evaluate(`(() => { __LY.posed(${JSON.stringify(rec)}, "R"); const fr = __LY.frame(), c = __LY.point("chest", "R"), C = 0.053;
      const o = {}; for (const n of ["head", "chest", "belly", "hips", "armR", "armL", "elbowR", "elbowL", "handR", "handL", "legR", "legL", "kneeR", "kneeL", "footR", "footL"]) { const p = __LY.point(n, "R"), d = p.map((v, i) => v - c[i]);
        o[n] = [d[0]*fr.F[0]+d[1]*fr.F[1]+d[2]*fr.F[2], d[0]*fr.U[0]+d[1]*fr.U[1]+d[2]*fr.U[2], -(d[0]*fr.L[0]+d[1]*fr.L[1]+d[2]*fr.L[2]), p[1]].map((v) => +(v / C).toFixed(1)); }
      return JSON.stringify(o); })()`));
  } else if (cmd === "place") {
    // each named record's reaches solved, the result measured and its angles printed for lying-poses.mjs
    for (const rec of pick(args[0])) { const res = await b.evaluate(`__LY.reachAll(${JSON.stringify(rec)}, "R")`);
      const m = await measureOne(res.rec, "R"); console.log(line(m)); console.log("  reaches " + res.out.map((o) => o[0] + " miss " + o[1]).join(", "));
      console.log("  angles " + JSON.stringify({ under: res.rec.under, top: res.rec.top })); }
  } else if (cmd === "solve") {
    // the reaches placed first (lying.mjs place), then every placed limb's angles and the record's `free` fields refined
    // together with the full measure, each reach's place now a goal (within 2 blocks): so a limb finds where it was asked
    // to go without passing through the body, floating, or folding unnaturally
    const rec = pick(args[0])[0]; const placed = await b.evaluate(`__LY.reachAll(${JSON.stringify(rec)}, "R")`), rr = placed.rec;
    rr.goals = (rr.goals || []).concat((rr.reaches || []).map((rc) => ({ at: (rc.limb.split(".")[1] === "arm" ? "hand" : "foot") + (rc.limb.startsWith("under") ? "UNDER" : rc.limb.startsWith("both") ? "R" : "TOP"), ref: rc.at.ref, off: rc.at.off, max: 2 })));
    const keys = []; for (const rc of rr.reaches || []) { const k = rc.limb.replace("both.", "both."); for (let j = 0; j < 4; j++) keys.push(k + "." + j); } keys.push(...(rr.free || []));
    const get = (o, k) => k.replace(/^both\./, "top.").split(".").reduce((a, p) => a[p], o);
    const put = (o, k, v) => { for (const kk of k.startsWith("both.") ? [k.replace("both.", "under."), k.replace("both.", "top.")] : [k]) { const p = kk.split("."); let a = o; for (let i = 0; i < p.length - 1; i++) a = a[p[i]]; a[p[p.length - 1]] = v; } };
    let cur = await measureOne(rr, "R", true); console.log("placed", res => 0, placed.out.map((o) => o[0] + " miss " + o[1]).join(", "), "score", cur.score.toFixed(2));
    for (const step of [8, 4, 2]) for (let round = 0; round < 3; round++) { let moved = false;
      for (const k of keys) for (const dv of [-step, step]) { const was = get(rr, k); put(rr, k, +(was + dv).toFixed(1)); const m = await measureOne(rr, "R", true); if (m.score < cur.score - 1e-6) { cur = m; moved = true; } else put(rr, k, was); }
      console.log("step", step, "round", round, "score", cur.score.toFixed(2)); if (!moved) break; }
    console.log(line(await measureOne(rr, "R"))); console.log("ANGLES " + JSON.stringify({ body: rr.body, under: rr.under, top: rr.top, spine: rr.spine, nod: rr.nod, toe: rr.toe }));
  } else if (cmd === "sheet") {
    mkdirSync(OUT, { recursive: true }); const tag = args[1] || "cand";
    await b.evaluate("__LY.stage()");
    for (const rec of pick(args[0])) for (const top of rec.lounge === "back" ? ["R"] : (process.env.SIDES || "RL").split("")) {
      const m = await measureOne(rec, top); const shots = [];
      for (const [vn, yaw, pitch, dist] of [["side", Math.PI / 2 * (top === "L" ? -1 : 1), 0.25, 2.6], ["top", 0.001, 1.45, 2.8], ["feet", 0, 0.18, 2.3], ["low", 2.4 * (top === "L" ? -1 : 1), 0.35, 2.4]]) {
        await b.evaluate(`(() => { __LY.posed(${JSON.stringify(rec)}, "${top}"); __LY.view(${yaw}, ${pitch}, ${dist}); __LY.label(${JSON.stringify(rec.name + " · " + (rec.title || "") + (rec.lounge === "back" ? "" : top === "R" ? " · left side down" : " · right side down") + " · " + vn)}); })()`);
        await b.sleep(250); const f = `${OUT}${tag}-${rec.name}${top}-${vn}.png`; await b.screenshot(f); shots.push(f); }
      execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...shots.flatMap((f) => ["-i", f]), "-filter_complex", "[0][1]hstack[a];[2][3]hstack[b];[a][b]vstack,scale=1200:-2", `${OUT}${tag}-${rec.name}${top}.png`]);
      console.log(line(m));
    }
  }
} finally { await b.close(true); await dispose(); }
