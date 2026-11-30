// The clean-room suit an Ooga wears on the EntropyLab clean room's floor, as the island's gorillas wear theirs in the
// lab: a white coverall with a zipper and a badge, boot covers, blue gloves and the gorillas' own visor, a clear shield
// curving round the face between two white frames. Nothing else is worn with it: while a part of the body is suited
// its own clothes are out of sight, and so is everything hung on it (a hat, a belt, a bag, a shield).
//
// The coverall is hero-body.js's own build for the Ooga's build, shape and size, drawn bare and dressed here, so it
// has that body's exact joints and sits on the rig as the Ooga's own body does. A body the rig did not take from that
// build (a custom rig) wears its own meshes painted in the suit's colours instead. The head is left as it is, so
// everyone can still be told apart, and the visor is cut to its measure.
//
// `wear(cave, level)` says how far on an Ooga's suit is, 0 to 1: the legs first, then the trunk, the arms, the gloves
// and last the visor (`ORDER`, `VISOR`), so the gowning arch can put it on a piece at a time. Frame order is
// npc-ghosts.js's: the scene calls `restore` before anything simulates, so every system reads the real models and
// finds every piece as it left it, and `paint` once the frame's poses are final. A suit is made once per build and
// kept for the visit; nothing here allocates a frame.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { createNode, addChild, removeChild, boundsOf } = BL.scene;

  // The suit's colours: the coat, the trousers, the band on each sleeve, the cuffs, the gloves, the boot covers and
  // their soles, the zipper's teeth, slider and pull, and the badge; the visor's glass and frames (the gorillas').
  const HEX = { coat: "#f3f1e6", trousers: "#e8e6d8", band: "#ff9900", cuff: "#c5ccd0", glove: "#3f8fd6", boot: "#b0c6d6", sole: "#485058",
    teeth: "#8e959a", slider: "#7c8388", pull: "#b7bdc0", card: "#fbfbf6", ink: "#1b2129", lamp: "#26b54c" };
  const rgbOf = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const TONE = { glass: [213, 236, 232], frame: [246, 245, 238] };
  for (const key in HEX) TONE[key] = rgbOf(HEX[key]);
  // Each part of the rig that wears the suit, the build's mesh that stands for it, the region it is painted as where
  // the body wears its own, and how far through suiting up it goes on; and the visor's share.
  const ORDER = [["legR", "leg", "leg", 0.14], ["legL", "legL", "leg", 0.14], ["torso", "torso", "torso", 0.38], ["armR", "arm", "arm", 0.58], ["armL", "armL", "arm", 0.58],
    ["forearmR", "forearm", "fore", 0.58], ["forearmL", "forearmL", "fore", 0.58], ["fingersR", "handR", "hand", 0.76], ["fingersL", "handL", "hand", 0.76]];
  const VISOR = 0.92, TRUNK = 2, HEAD = ORDER.length, ROOT = ORDER.length + 1;
  // How much of a part's own height each band takes: from its foot, a leg's sole and boot cover and a forearm's cuff;
  // from its top, where an arm's band lies.
  const SOLE = 0.05, BOOT = 0.2, CUFF = 0.2, BAND = [0.22, 0.44];
  // A face's colour by where its middle lies on its part: `t` up the part (0 its foot, 1 its top), `x` and `z` in its
  // own frame as shares of its half-width and half-depth.
  const RULES = {
    leg: (t) => t < SOLE ? TONE.sole : t < BOOT ? TONE.boot : TONE.trousers,
    torso: (t, x, z) => z > 0.45 && Math.abs(x) < 0.3 && t > 0.2 ? TONE.cuff : t < 0.2 ? TONE.trousers : TONE.coat,
    arm: (t) => t < 1 - BAND[0] && t > 1 - BAND[1] ? TONE.band : TONE.coat,
    fore: (t) => t < CUFF ? TONE.cuff : TONE.coat,
    hand: () => TONE.glove
  };
  // The heights up each part (shares of its own height) where its colour changes. A part's faces are cut along them
  // before they are coloured, so a band's edge runs level all round the part: a sleeve's facets round the shoulder
  // lie at different heights front, side and back, and coloured whole they stepped the band up at the front.
  const CUTS = { leg: [SOLE, BOOT], torso: [0.2], arm: [1 - BAND[1], 1 - BAND[0]], fore: [CUFF], hand: [] };
  // An Ooga's upper arms rest swung this far forward of straight down (crew.js `resetPose`), so a sleeve's band is
  // cut level for an arm at rest, not square to the sleeve: on a standing Ooga its front, sides and back are at one
  // height. A part's height is taken along this lean about the part's own middle (`rise`, its rise per metre forward).
  const LEAN = { arm: Math.tan(0.2) };
  const EPS = 1e-6;
  // Cuts every face of `g` that crosses the height `y` in two along it, in place (a point's height is its own plus
  // `rise` for every metre it stands forward of `cz`). The point where an edge crosses is worked out from its lower
  // end, so two faces that share an edge are cut at the very same point; `normals`, where the mesh has its own, gets
  // one for each new point.
  const slice = (g, y, normals, rise = 0, cz = 0) => {
    const v = g.verts, made = new Map(), out = [], high = (i) => v[i * 3 + 1] + rise * (v[i * 3 + 2] - cz);
    const cross = (a, b) => {
      if (high(a) > high(b)) { const t = a; a = b; b = t; }
      const key = a * 4194304 + b;
      let i = made.get(key);
      if (i !== undefined) return i;
      const k = (y - high(a)) / (high(b) - high(a));
      i = v.length / 3;
      v.push(v[a * 3] + (v[b * 3] - v[a * 3]) * k, v[a * 3 + 1] + (v[b * 3 + 1] - v[a * 3 + 1]) * k, v[a * 3 + 2] + (v[b * 3 + 2] - v[a * 3 + 2]) * k);
      if (normals) {
        // (between two of its own; where either end has none, zeros, the new point has none)
        const set = Math.hypot(normals[a * 3], normals[a * 3 + 1], normals[a * 3 + 2]) > 1e-9 && Math.hypot(normals[b * 3], normals[b * 3 + 1], normals[b * 3 + 2]) > 1e-9;
        const nx = normals[a * 3] + (normals[b * 3] - normals[a * 3]) * k, ny = normals[a * 3 + 1] + (normals[b * 3 + 1] - normals[a * 3 + 1]) * k, nz = normals[a * 3 + 2] + (normals[b * 3 + 2] - normals[a * 3 + 2]) * k, l = Math.hypot(nx, ny, nz);
        if (set && l > 1e-9) normals.push(nx / l, ny / l, nz / l); else normals.push(0, 0, 0);
      }
      made.set(key, i);
      return i;
    };
    for (const face of g.faces) {
      const idx = face.i;
      let under = false, over = false;
      for (const i of idx) { const d = high(i) - y; if (d < -EPS) under = true; else if (d > EPS) over = true; }
      if (!under || !over) { out.push(face); continue; }
      const below = [], above = [];
      for (let k = 0; k < idx.length; k++) {
        const a = idx[k], b = idx[(k + 1) % idx.length], da = high(a) - y, db = high(b) - y;
        if (da <= EPS) below.push(a);
        if (da >= -EPS) above.push(a);
        if (da < -EPS && db > EPS || da > EPS && db < -EPS) { const m = cross(a, b); below.push(m); above.push(m); }
      }
      if (below.length >= 3) out.push({ ...face, i: below });
      if (above.length >= 3) out.push({ ...face, i: above });
    }
    g.faces = out;
  };
  // A mesh's faces coloured by a region's rule, in place: cut along the region's lines first (`normals`, the mesh's
  // own where it has them, as `slice` takes them).
  const tint = (g, region, normals = null) => {
    const b = boundsOf(g), rule = RULES[region];
    const y0 = b.min[1], h = Math.max(1e-6, b.max[1] - b.min[1]), cx = (b.min[0] + b.max[0]) / 2, hw = Math.max(1e-6, (b.max[0] - b.min[0]) / 2), cz = (b.min[2] + b.max[2]) / 2, hd = Math.max(1e-6, (b.max[2] - b.min[2]) / 2);
    const rise = Array.isArray(g.verts) ? LEAN[region] || 0 : 0;
    if (Array.isArray(g.verts)) for (const t of CUTS[region]) slice(g, y0 + h * t, normals, rise, cz);
    const v = g.verts;
    for (const face of g.faces) {
      let x = 0, y = 0, z = 0;
      for (const i of face.i) { x += v[i * 3]; y += v[i * 3 + 1]; z += v[i * 3 + 2]; }
      const n = face.i.length;
      // (a face's height is taken as its cuts were, along the part's lean)
      face.color = rule((y / n + rise * (z / n - cz) - y0) / h, (x / n - cx) / hw, (z / n - cz) / hd);
      face.emissive = 0;
    }
    return g;
  };
  // A body's own mesh painted as the suit: a copy, so the body keeps its own.
  const twinOf = (source, region) => {
    // (its own normals, where it has them, grow with the points its bands' edges are cut at)
    const normals = source.normals ? Array.from(source.normals) : null, g = tint(BL.models.merge(source), region, normals);
    g.lines.length = 0;
    g.smooth = source.smooth;
    if (normals) g.normals = normals;
    g.characterPart = true;
    return g;
  };

  // The coverall for a build (`slim`, its `shape`) at `u` metres a unit: the build's own trunk, arms, forearms, hands
  // and legs with nothing on them but the suit. Down the trunk's front runs the zipper, as the gorillas' suit has it
  // (teeth to either side of the middle by turns, a slider near the top and its pull), and on the chest sits a badge.
  // It also says what the rig must have taken from the same build for it to fit (`armX`, `armScale`, `elbow`).
  const coverall = (slim, shape, u) => {
    const HB = BL.heroBody, B = HB.buildOf(slim, shape), T = HB.trunk(slim, shape), F = HB.FRONT;
    const spans = Array.from({ length: B.torso.length - 1 }, (_, i) => B.torso[i + 1][0] <= B.belt[1] + 0.01 ? HEX.trousers : HEX.coat);
    const emblem = (g) => {
      const foot = T.low + 0.5, top = T.top - 0.55, at = (y) => T.front(y) - 0.02;
      for (let y = foot, k = 0; y < top - 0.2; y += 0.3, k++) {
        const x = k % 2 ? 0.1 : -0.1;
        HB.slab(g, HB.rect(x - 0.17, x + 0.17, y, y + 0.17, Math.max(at(y), at(y + 0.17))), F, 0.1, 0.9, HEX.teeth);
      }
      HB.slab(g, HB.rect(-0.36, 0.36, top - 0.75, top, Math.max(at(top - 0.75), at(top))), F, 0.2, 0.85, HEX.slider);
      HB.slab(g, HB.rect(-0.19, 0.19, top - 1.7, top - 0.7, Math.max(at(top - 1.7), at(top - 0.7)) + 0.1), F, 0.07, 0.9, HEX.pull);
      // The badge, on the wearer's left: a white card under EntropyLab's orange, a line of ink and a green lamp.
      const wide = T.ring(top - 2)[0], bx = wide * 0.3, bw = wide * 0.42, bh = bw * 1.15, by = top - 0.9 - bh, bz = Math.max(at(by), at(by + bh));
      HB.slab(g, HB.rect(bx, bx + bw, by, by + bh, bz), F, 0.07, 0.94, HEX.card);
      HB.slab(g, HB.rect(bx, bx + bw, by + bh * 0.68, by + bh, bz + 0.07), F, 0.025, 0.94, HEX.band);
      HB.slab(g, HB.rect(bx + bw * 0.14, bx + bw * 0.86, by + bh * 0.4, by + bh * 0.52, bz + 0.07), F, 0.02, 1, HEX.ink);
      HB.slab(g, HB.rect(bx + bw * 0.14, bx + bw * 0.34, by + bh * 0.12, by + bh * 0.28, bz + 0.07), F, 0.02, 1, HEX.lamp, HEX.lamp, 0.8);
    };
    const model = HB.build({ u, traits: { slim, bodyShape: shape } }, { slim, skin: HEX.coat, torso: spans, legs: HEX.trousers, boot: { color: HEX.boot, sole: HEX.sole }, hands: [HEX.glove, HEX.glove], emblem });
    const done = new Set();
    for (const [key, region] of [["arm", "arm"], ["armL", "arm"], ["forearm", "fore"], ["forearmL", "fore"]]) if (model[key] && !done.has(model[key])) { done.add(model[key]); tint(model[key], region); }
    for (const [, key] of ORDER) if (model[key]) model[key].characterPart = true;
    return model;
  };
  // Does a body's rig stand as this coverall's build does? Its arms where the build has them, as long, and jointed
  // at the same elbow.
  const near = (a, b) => Math.abs(a - b) < 0.004;
  const fits = (cave, made) => {
    const { armR, forearmR, fingersR } = cave.parts;
    return !!(cave.modelled && armR && forearmR && fingersR && near(Math.abs(armR.position.x), made.armX) && near(armR.scale.x, made.armScale)
      && near(forearmR.position.y, made.elbow.y) && near(forearmR.position.z, made.elbow.z) && near(fingersR.position.y, -made.elbow.length));
  };

  // The visor, as the gorillas' clean-room hood has it (clanker-dress.js `visor`): a clear shield curving round the
  // face, in the game's glass, framed in white along its top and bottom. Here it is cut round an Ooga's block of a
  // head, in the head's own frame: a rounded box `a` to the side and `f` forward of `zc`, `WRAP` radians to each side
  // of straight ahead, from `y0` up to `y1`. The glass is two-sided.
  const WRAP = 1.3, SEGS = 18, ROWS = 6, SQUARE = 4, FRAME = 0.03, PROUD = 0.012, LIP = 0.018;
  const reachOf = (t, a, f) => 1 / Math.pow(Math.pow(Math.abs(Math.sin(t)) / a, SQUARE) + Math.pow(Math.abs(Math.cos(t)) / f, SQUARE), 1 / SQUARE);
  const push = (g, x, y, z) => { g.verts.push(x, y, z); return g.verts.length / 3 - 1; };
  const visorOf = (a, f, zc, y0, y1) => {
    const glass = { verts: [], faces: [], lines: [] }, frame = { verts: [], faces: [], lines: [] };
    const turn = (k) => -WRAP + 2 * WRAP * k / SEGS, at = (t, grow = 0) => { const r = reachOf(t, a + grow, f + grow); return [Math.sin(t) * r, zc + Math.cos(t) * r]; };
    const grid = [];
    for (let j = 0; j <= ROWS; j++) { grid.push([]); for (let k = 0; k <= SEGS; k++) { const [x, z] = at(turn(k)); grid[j].push(push(glass, x, y0 + (y1 - y0) * j / ROWS, z)); } }
    for (let j = 0; j < ROWS; j++) for (let k = 0; k < SEGS; k++) {
      const q = [grid[j][k], grid[j][k + 1], grid[j + 1][k + 1], grid[j + 1][k]];
      glass.faces.push({ i: q, color: TONE.glass }, { i: q.slice().reverse(), color: TONE.glass });
    }
    glass.glassOpacity = 0.18; glass.castShadow = false; glass.smooth = true; glass.characterPart = true;
    // Each frame is a band standing a little proud of the glass, closed above, below, behind and at its two ends.
    const quad = (...p) => frame.faces.push({ i: p.map(([x, y, z]) => push(frame, x, y, z)), color: TONE.frame });
    for (const [ya, yb] of [[y1 - 0.004, y1 + FRAME], [y0 - FRAME, y0 + 0.004]]) {
      for (let k = 0; k < SEGS; k++) {
        const [x0, z0] = at(turn(k), PROUD), [x1, z1] = at(turn(k + 1), PROUD), [u0, w0] = at(turn(k), -LIP), [u1, w1] = at(turn(k + 1), -LIP);
        quad([x0, ya, z0], [x1, ya, z1], [x1, yb, z1], [x0, yb, z0]);
        quad([u0, yb, w0], [x0, yb, z0], [x1, yb, z1], [u1, yb, w1]);
        quad([u1, ya, w1], [x1, ya, z1], [x0, ya, z0], [u0, ya, w0]);
        quad([u1, ya, w1], [u0, ya, w0], [u0, yb, w0], [u1, yb, w1]);
      }
      const [xa, za] = at(-WRAP, PROUD), [ua, wa] = at(-WRAP, -LIP), [xb, zb] = at(WRAP, PROUD), [ub, wb] = at(WRAP, -LIP);
      quad([ua, ya, wa], [xa, ya, za], [xa, yb, za], [ua, yb, wa]);
      quad([xb, ya, zb], [ub, ya, wb], [ub, yb, wb], [xb, yb, zb]);
    }
    frame.castShadow = false; frame.characterPart = true;
    return { glass, frame };
  };
  // The bounds [x0, x1, y0, y1, z0, z1] of a mesh as it was built.
  const BOX = new Float64Array(6), TOP = new Float64Array(6);
  const measure = (B, geometry) => {
    B[0] = B[2] = B[4] = Infinity; B[1] = B[3] = B[5] = -Infinity;
    const v = geometry && geometry.verts;
    if (v) for (let i = 0; i < v.length; i += 3) {
      const x = v[i], y = v[i + 1], z = v[i + 2];
      if (x < B[0]) B[0] = x; if (x > B[1]) B[1] = x; if (y < B[2]) B[2] = y; if (y > B[3]) B[3] = y; if (z < B[4]) B[4] = z; if (z > B[5]) B[5] = z;
    }
    return B[1] > B[0];
  };
  // How much bigger than the rounded box `a` by `f` about `zc` the visor has to be to clear every point of a head that
  // lies in front of its middle between `y0` and `y1`: its corners and its nose.
  const clears = (geometry, a, f, zc, y0, y1) => {
    const v = geometry.verts;
    let most = 1;
    for (let i = 0; i < v.length; i += 3) {
      const y = v[i + 1], z = v[i + 2] - zc;
      if (y < y0 || y > y1 || z < 0) continue;
      const k = Math.pow(Math.pow(Math.abs(v[i]) / a, SQUARE) + Math.pow(z / f, SQUARE), 1 / SQUARE);
      if (k > most) most = k;
    }
    return most;
  };

  const create = ({ renderer }) => {
    const worn = new Map(), twins = new Map(), coveralls = new Map(), visors = new Map(), suited = new Set(), painted = [], was = [], stripped = [];
    let disposed = false;
    const twin = (source, region) => {
      let byRegion = twins.get(source);
      if (!byRegion) twins.set(source, byRegion = {});
      let g = byRegion[region];
      if (!g) { g = byRegion[region] = twinOf(source, region); suited.add(g); }
      return g;
    };
    // A coverall for an Ooga's build, shared by every Ooga of that build and height.
    const coverallFor = (cave) => {
      const t = cave.traits, key = `${t.slim ? "slim" : "regular"}/${t.bodyShape || ""}/${Math.round(t.height * 1e4)}`;
      let made = coveralls.get(key);
      if (!made) { coveralls.set(key, made = coverall(!!t.slim, t.bodyShape, t.height / 16)); for (const [, name] of ORDER) if (made[name]) suited.add(made[name]); }
      return made;
    };
    // A visor to an Ooga's measure, shared by every Ooga of that measure (to a centimetre): from just under the chin
    // (the shoulder line) to over the brow, clear of the face's corners and its nose.
    const CHIN = 0.045, BROW = 0.8, TALL = 0.5, CLEAR = 0.02, SAG = 1.03;
    const cm = (n) => Math.round(n * 100) / 100;
    const visorFor = (cave) => {
      const { head, torso } = cave.parts, h = cave.traits.height, own = cave.headOpen || head.geometry;
      if (!measure(BOX, own)) { BOX[0] = -0.28 * h; BOX[1] = 0.28 * h; BOX[2] = 0; BOX[3] = 0.56 * h; BOX[4] = -0.3 * h; BOX[5] = 0.3 * h; }
      const yS = measure(TOP, torso.geometry) ? torso.position.y + TOP[3] - head.position.y : 0;
      const y0 = cm(yS - CHIN * h), y1 = cm(yS + Math.min(TALL * h, (BOX[3] - yS) * BROW)), zc = cm((BOX[4] + BOX[5]) / 2), hx = Math.max(-BOX[0], BOX[1]), hz = BOX[5] - zc;
      const k = (own && own.verts ? clears(own, hx, hz, zc, y0, y1) : 1) * SAG, a = cm(hx * k + CLEAR), f = cm(hz * k + CLEAR), key = `${a}/${f}/${zc}/${y0}/${y1}`;
      let made = visors.get(key);
      if (!made) visors.set(key, made = visorOf(a, f, zc, y0, y1));
      return made;
    };
    // What an Ooga's parts wear, part by part (`ORDER`'s order): the coverall's mesh where its rig stands as the
    // coverall's build does, else its own mesh painted. Fitted when the suit first goes on, and again if the body
    // under it changes (a wardrobe).
    const fit = (cave, suit) => {
      const parts = cave.parts, made = BL.heroBody ? coverallFor(cave) : null, whole = !!made && fits(cave, made);
      suit.seen = parts.torso.geometry;
      suit.body.clear();
      for (let i = 0; i < ORDER.length; i++) {
        const [key, name, region] = ORDER[i], node = parts[key], own = node && node.geometry;
        suit.nodes[i] = node || null;
        suit.meshes[i] = !own || !own.verts.length ? null : whole && made[name] ? made[name] : twin(own, region);
        if (node) suit.body.add(node);
      }
      suit.nodes[HEAD] = parts.head; suit.nodes[ROOT] = cave.root;
      suit.body.add(parts.head);
    };
    /** How far on `cave`'s suit is, 0 (off) to 1 (all of it). */
    const wear = (cave, level) => {
      if (disposed || !cave || !cave.parts) return;
      let suit = worn.get(cave);
      if (!suit) {
        if (!(level > 0)) return;
        // The visor rides the head, so it turns with it and the first person's own head takes it out of the view.
        const made = visorFor(cave), glass = createNode({ geometry: made.glass, visible: false, sightHidden: true }), frame = createNode({ geometry: made.frame, visible: false, sightHidden: true });
        worn.set(cave, suit = { level: 0, glass, frame, seen: null, nodes: [], meshes: [], body: new Set() });
        fit(cave, suit);
        addChild(cave.parts.head, glass, frame);
      }
      suit.level = level;
      if (!(level > 0)) take(cave, suit);
    };
    const take = (cave, suit) => {
      removeChild(cave.parts.head, suit.glass); removeChild(cave.parts.head, suit.frame);
      worn.delete(cave);
    };
    const levelOf = (cave) => { const suit = worn.get(cave); return suit ? suit.level : 0; };
    const restore = () => {
      for (let i = 0; i < painted.length; i++) painted[i].geometry = was[i];
      for (let i = 0; i < stripped.length; i++) stripped[i].visible = true;
      painted.length = was.length = stripped.length = 0;
    };
    // Everything hung on a suited part of the body goes out of sight for the frame: whatever is not the body's own
    // and not the suit's.
    const strip = (suit, node) => {
      const children = node.children;
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (!child.visible || suit.body.has(child) || child === suit.glass || child === suit.frame) continue;
        child.visible = false;
        stripped.push(child);
      }
    };
    const paint = () => {
      if (disposed) return;
      for (const [cave, suit] of worn) {
        // A body its scene has taken out of the graph (another player who left, or came back as another body) is let
        // go of here, so nothing of it is fitted, painted or kept again.
        if (!cave.root.parent) { take(cave, suit); continue; }
        if (cave.parts.torso.geometry !== suit.seen) fit(cave, suit);
        const level = suit.level;
        for (let i = 0; i < ORDER.length; i++) {
          const node = suit.nodes[i];
          if (!node || level < ORDER[i][3]) continue;
          const mesh = suit.meshes[i];
          if (mesh && node.geometry && !suited.has(node.geometry)) { painted.push(node); was.push(node.geometry); node.geometry = mesh; }
          strip(suit, node);
        }
        if (level >= ORDER[TRUNK][3]) strip(suit, suit.nodes[ROOT]);
        const masked = level >= VISOR;
        if (masked) strip(suit, suit.nodes[HEAD]);
        suit.glass.visible = suit.frame.visible = masked;
      }
    };
    const forget = (cave) => wear(cave, 0);
    const liveGeometry = (out) => {
      for (const g of suited) out.add(g);
      for (const made of visors.values()) out.add(made.glass).add(made.frame);
    };
    const dispose = () => {
      if (disposed) return;
      restore();
      for (const [cave, suit] of [...worn]) take(cave, suit);
      for (const g of suited) renderer.releaseGeometry(g);
      for (const made of visors.values()) { renderer.releaseGeometry(made.glass); renderer.releaseGeometry(made.frame); }
      twins.clear(); coveralls.clear(); visors.clear(); suited.clear();
      disposed = true;
    };
    return { wear, levelOf, forget, restore, paint, liveGeometry, dispose,
      stats: () => ({ worn: worn.size, twins: twins.size, coveralls: coveralls.size, visors: visors.size, painted: painted.length, stripped: stripped.length }) };
  };
  BL.cleanroomSuit = { create, ORDER, VISOR, TONE };
})();
