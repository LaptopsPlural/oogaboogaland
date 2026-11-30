// The EntropyLab clean room's equipment kit: the lab machines its stations are furnished from, each built about its
// own middle on the floor, facing +z, in metres. A station gathers them in a `bag` (flat-shaded parts, turned ones,
// lit ones, glass, and the floor each piece keeps walkers off) through a `piece` that stands whatever is built with
// it at a place and a turn in the station's bay; `close` merges a bag into the few meshes the scene draws. A piece
// also paints the floor under it (`paint`): an operator's mat before a console (`mat`), and white corners round
// where something on wheels is kept (`park`), as a tidy plant marks its floor.
//
// The pieces are a modern bioprocess suite's, drawn in stainless, white panel and glass, with EntropyLab's orange for
// what is in the vessels (the liquid in its beaker): tanks on legs, single-use bioreactors, a glove-box isolator, a
// biosafety cabinet, benches, freezers, dewars, incubators, a liquid handler, a conveyor with an inspection tunnel,
// centrifuges, an autoclave, pass-through hatches, a vial store, carts, drums, stack lights, a safety station (an
// eyewash and an extinguisher), service drops and pipe.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { models } = BL, { box, bevelBox, merge, moved, turnedY, turnedX, lathe, turn, shaded, beam, along, noShadow, torus } = models;
  const CM = BL.cleanroomModels, INK = CM.INK;
  const TONE = { steel: INK.steel, dark: INK.steelDk, light: INK.steelLt, white: "#eef1f3", shade: "#dfe4e8", graphite: INK.graphite, rubber: "#1c2026", mat: "#333b44", mark: INK.fascia, media: "#ff9d1c", mediaDk: "#e07f00", glass: INK.glass,
    screen: "#0b1016", blue: "#2f6fd6", wfi: "#2fa46a", steam: "#f5c518", cip: "#3b9eff", gas: "#8a5cf0" };

  /** A station's gathering of parts, in a bay turned `turn` about (x, z): what is built through its pieces lands there. */
  const bag = (x = 0, z = 0, turnBy = 0) => ({ x, z, turn: turnBy, flat: [], round: [], glow: [], glass: [], liquid: [], blocks: [], floor: CM.flat(), items: [], subs: [], id: -1 });
  /** A part of a bag that moves as one (a cart with its load, a shaker's tray): meshes of its own, while the floor it paints, what it keeps walkers off and what of it can be worked go to the bag. */
  const sub = (B) => { const S = { x: B.x, z: B.z, turn: B.turn, flat: [], round: [], glow: [], glass: [], liquid: [], blocks: B.blocks, floor: B.floor, items: B.items, subs: B.subs, id: B.subs.length }; B.subs.push(S); return S; };
  // A point of the bay's own frame in the hall's.
  const world = (B, lx, lz, out) => { const c = Math.cos(B.turn), s = Math.sin(B.turn); out.x = B.x + lx * c + lz * s; out.z = B.z - lx * s + lz * c; return out; };
  const AT = { x: 0, z: 0 };
  /** A place in a bag: everything built through it stands at (x, z) of the bay, turned `turnBy`, `y` up. */
  const piece = (B, x = 0, z = 0, turnBy = 0, y = 0) => {
    const at = world(B, x, z, { x: 0, z: 0 }), a = B.turn + turnBy, T = (g) => moved(turnedY(g, a), at.x, y, at.z);
    const P = {
      B, x, z, turn: turnBy, y,
      box: (w, h, d, color, ox = 0, oy = 0, oz = 0, e = 0) => { (e ? B.glow : B.flat).push(T(box({ w, h, d, color, emissive: e, offset: { x: ox, y: oy + h / 2, z: oz } }))); return P; },
      bev: (w, h, d, color, ox = 0, oy = 0, oz = 0, bevel = 0.04) => { B.flat.push(T(bevelBox({ w, h, d, color, bevel, offset: { x: ox, y: oy + h / 2, z: oz } }))); return P; },
      cyl: (r, h, color, ox = 0, oy = 0, oz = 0, n = 14, e = 0) => { (e ? B.glow : B.round).push(T(moved(turn([[0, 0], [r, 0], [r, h], [0, h]], n, color, e), ox, oy, oz))); return P; },
      lathe: (profile, color, ox = 0, oy = 0, oz = 0, n = 16, e = 0) => { (e ? B.glow : B.round).push(T(moved(turn(profile, n, color, e), ox, oy, oz))); return P; },
      // A round bar from one point to another.
      rod: (ax, ay, az, bx, by, bz, r, color, n = 8, e = 0) => {
        const len = Math.hypot(bx - ax, by - ay, bz - az);
        (e ? B.glow : B.round).push(T(along(turn([[0, 0], [r, 0], [r, len], [0, len]], n, color, e), ax, ay, az, bx - ax, by - ay, bz - az)));
        return P;
      },
      beam: (ax, ay, az, bx, by, bz, w, color, e = 0) => { (e ? B.glow : B.flat).push(T(beam(ax, ay, az, bx, by, bz, w, color, e))); return P; },
      glass: (w, h, d, ox = 0, oy = 0, oz = 0) => { B.glass.push(T(box({ w, h, d, color: TONE.glass, offset: { x: ox, y: oy + h / 2, z: oz } }))); return P; },
      glassCyl: (r, h, ox = 0, oy = 0, oz = 0, n = 16) => { B.glass.push(T(moved(lathe({ profile: [[r, 0], [r, h]], segments: n, color: TONE.glass }), ox, oy, oz))); return P; },
      // What is in a vessel: lit a little, so it reads through the glass.
      liquid: (profile, ox = 0, oy = 0, oz = 0, color = TONE.media, n = 16) => { B.liquid.push(T(moved(turn(profile, n, color, 0.55), ox, oy, oz))); return P; },
      geo: (kind, g) => { B[kind].push(T(g)); return P; },
      // The floor this piece keeps walkers off: a box `hw` by `hd` about (ox, oz), up to `top`.
      block: (hw, hd, top = 3, ox = 0, oz = 0) => {
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (const [cx, cz] of [[ox - hw, oz - hd], [ox + hw, oz - hd], [ox + hw, oz + hd], [ox - hw, oz + hd]]) {
          const c = Math.cos(turnBy), s = Math.sin(turnBy);
          world(B, x + cx * c + cz * s, z - cx * s + cz * c, AT);
          x0 = Math.min(x0, AT.x); x1 = Math.max(x1, AT.x); z0 = Math.min(z0, AT.z); z1 = Math.max(z1, AT.z);
        }
        B.blocks.push([x0, x1, z0, z1, -1, top]);
        return P;
      },
      // Paint on the floor under this piece: a box `hw` by `hd` about (ox, oz) of its own frame, `y` up (2 mm over
      // the floor's own markings, and each coat 2 mm over the one under it).
      paint: (hw, hd, ox, oz, color, y = 0.008) => {
        const p = [], c = Math.cos(turnBy), s = Math.sin(turnBy);
        for (const [sx, sz] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) { const lx = ox + sx * hw, lz = oz + sz * hd; world(B, x + lx * c + lz * s, z - lx * s + lz * c, AT); p.push(AT.x, y, AT.z); }
        CM.quad(B.floor, p, color);
        return P;
      },
      // Something of this piece a visitor or a member of staff can work (`ITEMS`): its kind, what `spec` says of it,
      // each point of this piece's own frame ([x, y, z]) given where it stands in the hall, and the part of the bag
      // it was built in (`sub`, -1 for the bag itself).
      item: (kind, spec) => {
        const it = { kind, sub: B.id }, where = (v) => P.point(v[0], v[1], v[2], {});
        for (const k in spec) {
          const v = spec[k];
          // (`parts` are a machine's own moving parts, each with the point it hangs on)
          it[k] = k === "parts" ? v.map((part) => ({ ...part, at: where(part.at) })) : Array.isArray(v) && v.length === 3 && typeof v[0] === "number" && k !== "dirs" ? where(v) : v;
        }
        B.items.push(it);
        return P;
      },
      // Where a point of this piece stands in the hall, for a node the scene moves.
      point: (ox, oy, oz, out) => { const c = Math.cos(turnBy), s = Math.sin(turnBy); world(B, x + ox * c + oz * s, z - ox * s + oz * c, out); out.y = y + oy; out.turn = a; return out; }
    };
    return P;
  };
  const meshes = (B) => {
    const body = B.round.length ? shaded(B.round, B.flat) : B.flat.length ? merge(...B.flat) : null;
    const glow = B.glow.length ? noShadow(merge(...B.glow)) : null, liquid = B.liquid.length ? noShadow(merge(...B.liquid)) : null;
    let glass = null;
    if (B.glass.length) { glass = noShadow(merge(...B.glass)); glass.glass = 0.1; }
    return { body, glow, glass, liquid };
  };
  /** A bag's meshes: `body` (everything opaque, the turned parts smooth), `glow`, `glass`, `liquid` and the paint on its `floor`, null where empty; the same four for each of its moving parts (`subs`); and what of it can be worked (`items`). */
  const close = (B) => ({ ...meshes(B), blocks: B.blocks, floor: B.floor.faces.length ? noShadow(B.floor) : null, items: B.items, subs: B.subs.map(meshes) });

  // ---- the pieces ---------------------------------------------------------------------------------------------
  // Where something on wheels is kept: a white corner at each corner of its place on the floor, `hw` by `hd`.
  const park = (P, hw, hd, ox = 0, oz = 0, leg = 0.24, wide = 0.05) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      P.paint(leg / 2, wide / 2, ox + sx * (hw - leg / 2), oz + sz * (hd - wide / 2), TONE.mark);
      P.paint(wide / 2, (leg - wide) / 2, ox + sx * (hw - wide / 2), oz + sz * (hd - wide - (leg - wide) / 2), TONE.mark);
    }
    return P;
  };
  // An operator's mat: dark ribbed rubber on the floor where whoever works a console stands.
  const mat = (P, ox = 0, oz = 0, hw = 0.45, hd = 0.26) => {
    P.paint(hw, hd, ox, oz, TONE.mat, 0.01);
    for (let i = -2; i <= 2; i++) P.paint(hw - 0.05, 0.012, ox, oz + i * 0.09, TONE.rubber, 0.012);
    return P;
  };
  const ring = (P, r, y, color, ox = 0, oz = 0, t = 0.035, hgt = 0.07) => P.lathe([[r, 0], [r + t, 0], [r + t, hgt], [r, hgt]], color, ox, y, oz, 16);
  const casters = (P, hw, hd, ox = 0, oz = 0) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.cyl(0.05, 0.08, TONE.rubber, ox + sx * hw, 0, oz + sz * hd, 8); };
  // A stack light on a post: red, amber and green, the one that is lit named by `on` (0 red, 1 amber, 2 green).
  const beacon = (P, ox, oy, oz, on = 2) => {
    P.cyl(0.02, 0.3, TONE.dark, ox, oy, oz, 6);
    [INK.red, INK.amber, INK.green].forEach((color, i) => P.cyl(0.045, 0.07, color, ox, oy + 0.3 + (2 - i) * 0.075, oz, 8, i === on ? 1 : 0.12));
    return P.cyl(0.05, 0.02, TONE.dark, ox, oy + 0.525, oz, 8);
  };
  // A stainless tank on legs, `r` round and `h` up its shell: dished ends, jacket bands, a manway and a motor on top,
  // a sight glass with its level down the front, and a valve under it.
  const tank = (P, { r = 0.9, h = 2.2, legs = 0.7, level = 0.6, motor = true, ox = 0, oz = 0 } = {}) => {
    const y0 = legs, d = r * 0.34, top = y0 + h + d;
    P.lathe([[0, y0 - d], [r * 0.55, y0 - d * 0.78], [r * 0.9, y0 - d * 0.32], [r, y0], [r, y0 + h], [r * 0.9, y0 + h + d * 0.32], [r * 0.55, y0 + h + d * 0.78], [0, top]], TONE.light, ox, 0, oz, 18);
    for (const k of [0.16, 0.5, 0.84]) ring(P, r, y0 + h * k, TONE.steel, ox, oz, 0.03, 0.08);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, lx = ox + Math.sin(a) * r * 0.8, lz = oz + Math.cos(a) * r * 0.8;
      P.cyl(0.055, y0 - d * 0.2, TONE.steel, lx, 0, lz, 8).cyl(0.1, 0.03, TONE.dark, lx, 0, lz, 8);
    }
    P.cyl(0.07, y0 - d - 0.12, TONE.steel, ox, 0.12, oz, 8).box(0.2, 0.14, 0.16, TONE.dark, ox, 0.2, oz).cyl(0.06, 0.12, INK.blue, ox + 0.14, 0.21, oz, 8);
    if (motor) P.cyl(0.13, 0.12, TONE.steel, ox, top - 0.02, oz, 10).cyl(0.17, 0.36, TONE.dark, ox, top + 0.1, oz, 12).cyl(0.19, 0.05, TONE.steel, ox, top + 0.46, oz, 12);
    P.cyl(0.24, 0.1, TONE.steel, ox + r * 0.52, top - d * 0.62, oz, 12).cyl(0.2, 0.03, TONE.dark, ox + r * 0.52, top - d * 0.62 + 0.1, oz, 12);
    P.cyl(0.05, 0.22, TONE.steel, ox - r * 0.5, top - d * 0.7, oz + r * 0.2, 8).cyl(0.05, 0.22, TONE.steel, ox - r * 0.2, top - d * 0.5, oz - r * 0.5, 8);
    // The sight glass and its level.
    P.box(0.11, h * 0.62, 0.04, TONE.dark, ox, y0 + h * 0.19, oz + r + 0.01);
    return P.box(0.26, 0.13, 0.012, INK.paper, ox + r * 0.5, y0 + h * 0.6, oz + r * 0.86 + 0.01);
  };
  // A single-use bioreactor: a clear bag of culture in a steel holder on casters, its drive on top and its control
  // tower beside it. `level` is how full the bag is.
  const bioreactor = (P, { r = 0.5, h = 1.15, level = 0.62, ox = 0, oz = 0, tower = true } = {}) => {
    const y0 = 0.42;
    P.bev(r * 2 + 0.26, 0.26, r * 2 + 0.26, TONE.light, ox, 0.1, oz, 0.05);
    casters(P, r + 0.04, r + 0.04, ox, oz);
    if (tower) park(P, r + 0.5, r + 0.22, ox + 0.28, oz); else park(P, r + 0.22, r + 0.22, ox, oz);
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; P.cyl(0.03, h + 0.12, TONE.steel, ox + Math.sin(a) * (r + 0.05), y0 - 0.06, oz + Math.cos(a) * (r + 0.05), 6); }
    ring(P, r + 0.02, y0 - 0.04, TONE.steel, ox, oz, 0.05, 0.05); ring(P, r + 0.02, y0 + h, TONE.steel, ox, oz, 0.05, 0.05);
    P.glassCyl(r, h, ox, y0, oz).liquid([[0, 0], [r - 0.03, 0], [r - 0.03, h * level], [0, h * level]], ox, y0, oz);
    P.cyl(r + 0.03, 0.05, TONE.steel, ox, y0 + h + 0.05, oz, 16).cyl(0.11, 0.26, TONE.dark, ox, y0 + h + 0.1, oz, 10).cyl(0.025, h * 0.8, TONE.steel, ox, y0 + h * 0.25, oz, 6);
    for (const [dx, dz] of [[0.26, 0.16], [-0.24, 0.2], [0.1, -0.3]]) P.cyl(0.022, 0.2, INK.paper, ox + dx, y0 + h + 0.1, oz + dz, 6);
    if (!tower) return P;
    const tx = ox + r + 0.5;
    P.bev(0.42, 1.45, 0.4, TONE.white, tx, 0.08, oz, 0.04).box(0.3, 0.22, 0.012, TONE.screen, tx, 1.12, oz + 0.2).box(0.24, 0.16, 0.012, INK.teal, tx, 1.15, oz + 0.207, 0.7);
    for (let i = 0; i < 3; i++) P.cyl(0.045, 0.04, TONE.dark, tx - 0.1 + i * 0.1, 0.86, oz + 0.2, 8);
    casters(P, 0.16, 0.15, tx, oz);
    return beacon(P, tx, 1.53, oz, 2);
  };
  // A bench: a white top on a steel frame with cupboards under it, and a shelf over its back with a light under that.
  const bench = (P, { w = 2.4, d = 0.8, ox = 0, oz = 0, shelf = true, sink = false } = {}) => {
    P.bev(w, 0.05, d, TONE.white, ox, 0.88, oz, 0.012).box(w - 0.1, 0.7, d - 0.14, TONE.shade, ox, 0.14, oz - 0.03).box(w - 0.06, 0.06, d - 0.08, TONE.steel, ox, 0.08, oz);
    const doors = Math.max(2, Math.round(w / 0.6));
    for (let i = 0; i < doors; i++) { const x = ox - w / 2 + (i + 0.5) * w / doors; P.box(w / doors - 0.03, 0.62, 0.012, TONE.white, x, 0.18, oz + d / 2 - 0.1).box(0.02, 0.14, 0.02, TONE.dark, x + w / doors * 0.32, 0.56, oz + d / 2 - 0.085); }
    for (const sx of [-1, 1]) P.box(0.05, 0.1, 0.05, TONE.dark, ox + sx * (w / 2 - 0.08), 0, oz + d / 2 - 0.1).box(0.05, 0.1, 0.05, TONE.dark, ox + sx * (w / 2 - 0.08), 0, oz - d / 2 + 0.1);
    if (shelf) {
      for (const sx of [-1, 1]) P.box(0.04, 0.72, 0.04, TONE.steel, ox + sx * (w / 2 - 0.04), 0.93, oz - d / 2 + 0.06);
      P.bev(w, 0.035, 0.28, TONE.white, ox, 1.62, oz - d / 2 + 0.16, 0.01).box(w - 0.3, 0.02, 0.05, INK.light, ox, 1.6, oz - d / 2 + 0.2, 1);
    }
    if (sink) P.box(0.5, 0.02, 0.4, TONE.steel, ox + w / 2 - 0.45, 0.925, oz).rod(ox + w / 2 - 0.45, 0.93, oz - 0.16, ox + w / 2 - 0.45, 1.2, oz - 0.16, 0.018, TONE.steel, 6).rod(ox + w / 2 - 0.45, 1.2, oz - 0.16, ox + w / 2 - 0.45, 1.17, oz, 0.018, TONE.steel, 6);
    return P;
  };
  // What stands on a bench: bottles with coloured caps, a rack of tubes, a flask of culture, a pipette stand, a balance.
  const bottles = (P, ox, oz, n = 4, y = 0.93) => { for (let i = 0; i < n; i++) { const x = ox + i * 0.15, tall = 0.16 + (i % 3) * 0.05; P.glassCyl(0.055, tall, x, y, oz, 8).liquid([[0, 0], [0.045, 0], [0.045, tall * (0.45 + (i % 2) * 0.3)], [0, tall * (0.45 + (i % 2) * 0.3)]], x, y, oz, TONE.media, 8).cyl(0.035, 0.035, [INK.blue, INK.orange, INK.green, INK.red][i % 4], x, y + tall, oz, 8); } return P; };
  const tubes = (P, ox, oz, y = 0.93, n = 8) => { P.box(0.05 * n + 0.04, 0.05, 0.14, TONE.steel, ox, y, oz); for (let i = 0; i < n; i++) for (const dz of [-0.035, 0.035]) P.cyl(0.014, 0.1, i % 3 ? INK.paper : TONE.media, ox - 0.05 * (n - 1) / 2 + i * 0.05, y + 0.03, oz + dz, 6, i % 3 ? 0 : 0.5); return P; };
  const flask = (P, ox, oz, y = 0.93, s = 1) => P.geo("glass", moved(lathe({ profile: [[0.11 * s, 0], [0.12 * s, 0.02 * s], [0.035 * s, 0.2 * s], [0.035 * s, 0.28 * s]], segments: 10, color: TONE.glass }), ox, y, oz)).liquid([[0, 0], [0.1 * s, 0.005 * s], [0.07 * s, 0.09 * s], [0, 0.09 * s]], ox, y + 0.004, oz, TONE.media, 10);
  const balance = (P, ox, oz, y = 0.93) => P.bev(0.26, 0.07, 0.32, TONE.white, ox, y, oz, 0.015).cyl(0.09, 0.012, TONE.steel, ox, y + 0.075, oz - 0.03, 12).box(0.16, 0.04, 0.01, INK.teal, ox, y + 0.02, oz + 0.161, 0.7).glass(0.24, 0.2, 0.2, ox, y + 0.07, oz - 0.03);
  const scope = (P, ox, oz, y = 0.93) => P.bev(0.2, 0.04, 0.3, TONE.graphite, ox, y, oz, 0.01).box(0.06, 0.34, 0.08, TONE.white, ox, y + 0.04, oz - 0.1).rod(ox, y + 0.34, oz - 0.08, ox, y + 0.44, oz + 0.07, 0.03, TONE.dark, 8).cyl(0.035, 0.12, TONE.dark, ox, y + 0.16, oz + 0.02, 8).box(0.14, 0.01, 0.14, TONE.steel, ox, y + 0.14, oz + 0.02).box(0.03, 0.01, 0.03, INK.light, ox, y + 0.045, oz + 0.02, 1);
  // Where an isolator `w` wide has its glove ports, across it: one about every 0.62 m, evenly spread.
  const gloves = (w = 2.6, ox = 0) => { const n = Math.max(2, Math.round(w / 0.62)), out = []; for (let i = 0; i < n; i++) out.push(ox - w / 2 + (i + 0.5) * w / n); return out; };
  // A glove-box isolator: a steel base, a glazed chamber with a sloped front and its glove ports (`gloves`: four at
  // this width), a transfer hatch at one end and a filter housing over it.
  const isolator = (P, { w = 2.6, ox = 0, oz = 0 } = {}) => {
    const d = 0.9, y0 = 0.92, h = 0.95;
    P.bev(w + 0.1, 0.84, d, TONE.light, ox, 0.08, oz, 0.04).box(w + 0.16, 0.06, d + 0.06, TONE.steel, ox, y0 - 0.04, oz);
    for (const sx of [-1, 1]) P.box(0.07, 0.08, 0.07, TONE.dark, ox + sx * (w / 2 - 0.1), 0, oz + d / 2 - 0.12).box(0.07, 0.08, 0.07, TONE.dark, ox + sx * (w / 2 - 0.1), 0, oz - d / 2 + 0.12);
    // The chamber: back and ends in steel, the front and the top glazed.
    P.box(w, h, 0.04, TONE.light, ox, y0, oz - d / 2 + 0.02).box(0.04, h, d, TONE.light, ox - w / 2 + 0.02, y0, oz).box(0.04, h, d, TONE.light, ox + w / 2 - 0.02, y0, oz);
    P.geo("glass", moved(turnedX(box({ w: w - 0.08, h: h + 0.06, d: 0.02, color: TONE.glass }), -0.2), ox, y0 + h / 2, oz + d / 2 - 0.1));
    P.box(w + 0.1, 0.26, d + 0.04, TONE.white, ox, y0 + h, oz).box(w - 0.5, 0.02, d - 0.3, INK.light, ox, y0 + h - 0.02, oz, 1).box(0.5, 0.2, 0.012, TONE.dark, ox, y0 + h + 0.03, oz + d / 2 + 0.02);
    for (let i = 0; i < 6; i++) P.box(0.06, 0.012, 0.012, TONE.steel, ox - 0.2 + i * 0.08, y0 + h + 0.06 + (i % 2) * 0.07, oz + d / 2 + 0.03);
    for (const x of gloves(w, ox)) {
      const py = y0 + 0.4, pz = oz + d / 2 - 0.045;
      P.geo("round", moved(turnedX(torus(0.13, 0.025, TONE.steel, 0, 14, 6), Math.PI / 2 - 0.2), x, py, pz));
      P.geo("round", moved(turnedX(turn([[0.11, 0], [0.07, 0.24], [0.05, 0.3], [0, 0.31]], 10, TONE.rubber), -Math.PI / 2 - 0.2), x, py, pz - 0.02));
    }
    // The transfer hatch and the pressure gauge.
    P.cyl(0.24, 0.3, TONE.light, ox + w / 2 + 0.15, y0 + 0.16, oz, 14).geo("round", moved(models.turnedZ(turn([[0, 0], [0.22, 0], [0.22, 0.04], [0, 0.04]], 14, TONE.steel), -Math.PI / 2), ox + w / 2 + 0.3, y0 + 0.4, oz));
    P.cyl(0.06, 0.02, INK.paper, ox - w / 2 + 0.3, y0 + h + 0.1, oz + d / 2 + 0.02, 10);
    return beacon(P, ox + w / 2 - 0.1, y0 + h + 0.26, oz - 0.2, 2);
  };
  // A biosafety cabinet: a white hood on a stand, its glass sash half down over a steel work surface.
  const cabinet = (P, { w = 1.5, ox = 0, oz = 0 } = {}) => {
    const d = 0.8;
    for (const sx of [-1, 1]) P.box(0.06, 0.86, d - 0.1, TONE.steel, ox + sx * (w / 2 - 0.05), 0, oz);
    P.box(w - 0.1, 0.04, 0.05, TONE.steel, ox, 0.22, oz + d / 2 - 0.1).bev(w, 0.07, d, TONE.steel, ox, 0.86, oz, 0.01);
    P.box(w, 1.3, 0.05, TONE.white, ox, 0.93, oz - d / 2 + 0.025).box(0.07, 1.3, d, TONE.white, ox - w / 2 + 0.035, 0.93, oz).box(0.07, 1.3, d, TONE.white, ox + w / 2 - 0.035, 0.93, oz);
    P.bev(w, 0.42, d + 0.04, TONE.white, ox, 1.8, oz, 0.03).box(w - 0.4, 0.14, 0.012, TONE.dark, ox, 1.92, oz + d / 2 + 0.022).box(0.2, 0.06, 0.012, INK.teal, ox - 0.2, 1.96, oz + d / 2 + 0.03, 0.8).box(0.06, 0.06, 0.012, INK.green, ox + 0.3, 1.96, oz + d / 2 + 0.03, 1);
    P.glass(w - 0.14, 0.52, 0.02, ox, 1.28, oz + d / 2 - 0.03).box(w - 0.15, 0.03, 0.035, TONE.steel, ox, 1.26, oz + d / 2 - 0.03).box(w - 0.2, 0.02, 0.04, "#7fd0ff", ox, 1.76, oz - d / 2 + 0.1, 0.9);
    return P;
  };
  // An upright freezer: a white door with a long handle and a small lit panel over it.
  const freezer = (P, { ox = 0, oz = 0, h = 1.95, tone = TONE.white } = {}) => {
    P.bev(0.9, h, 0.86, tone, ox, 0.08, oz, 0.04).box(0.8, h - 0.5, 0.006, "#101820", ox, 0.25, oz + 0.433);
    // Behind its door (the stations hang it, and open it): shelves of sample boxes, lit cold.
    for (let k = 0; k < 4; k++) {
      const y = 0.32 + k * (h - 0.62) / 4;
      P.box(0.78, 0.02, 0.01, TONE.steel, ox, y, oz + 0.441);
      for (let i = 0; i < 4; i++) P.box(0.16, 0.13 + ((i + k) % 3) * 0.03, 0.008, [INK.blue, INK.paper, "#7fd0ff", INK.orange][(i + k * 3) % 4], ox - 0.285 + i * 0.19, y + 0.022, oz + 0.444, (i + k) % 4 ? 0 : 0.5);
    }
    P.box(0.34, 0.14, 0.012, TONE.screen, ox - 0.18, h - 0.14, oz + 0.436).box(0.2, 0.07, 0.012, "#7fd0ff", ox - 0.2, h - 0.105, oz + 0.443, 0.9).box(0.04, 0.04, 0.012, INK.green, ox + 0.02, h - 0.09, oz + 0.443, 1);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(0.08, 0.08, 0.08, TONE.dark, ox + sx * 0.36, 0, oz + sz * 0.34);
    return P.box(0.7, 0.1, 0.02, TONE.dark, ox, 0.1, oz + 0.44);
  };
  // A liquid nitrogen dewar on a ring of casters, its neck capped, a gauge on its shoulder.
  const dewar = (P, { r = 0.34, h = 0.95, ox = 0, oz = 0 } = {}) => {
    P.lathe([[0, 0.12], [r * 0.8, 0.12], [r, 0.2], [r, 0.12 + h * 0.8], [r * 0.7, 0.12 + h * 0.96], [r * 0.34, 0.12 + h], [r * 0.34, 0.2 + h], [0, 0.2 + h]], TONE.light, ox, 0, oz, 16);
    ring(P, r, 0.5, TONE.steel, ox, oz, 0.02, 0.05);
    P.cyl(0.045, 0.02, INK.paper, ox + r * 0.62, 0.12 + h * 0.9, oz + r * 0.3, 8);
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; P.cyl(0.04, 0.1, TONE.rubber, ox + Math.sin(a) * r * 0.86, 0, oz + Math.cos(a) * r * 0.86, 6); }
    return ring(P, r * 0.88, 0.1, TONE.dark, ox, oz, 0.04, 0.03);
  };
  // Two incubators stacked: glass doors over lit shelves of flasks.
  const incubator = (P, { ox = 0, oz = 0, stack = 2 } = {}) => {
    P.box(0.86, 0.12, 0.8, TONE.dark, ox, 0, oz);
    for (let k = 0; k < stack; k++) {
      const y = 0.12 + k * 0.92;
      P.bev(0.86, 0.9, 0.8, TONE.white, ox, y, oz, 0.03).box(0.66, 0.6, 0.02, "#2a1a08", ox - 0.06, y + 0.12, oz + 0.392);
      for (let s = 0; s < 3; s++) { P.box(0.62, 0.012, 0.02, TONE.steel, ox - 0.06, y + 0.2 + s * 0.18, oz + 0.397); for (let f = 0; f < 4; f++) P.box(0.09, 0.09, 0.012, TONE.media, ox - 0.29 + f * 0.155, y + 0.215 + s * 0.18, oz + 0.399, 0.7); }
      P.box(0.1, 0.5, 0.012, TONE.screen, ox + 0.36, y + 0.2, oz + 0.402).box(0.06, 0.1, 0.012, INK.orange, ox + 0.36, y + 0.54, oz + 0.408, 0.9);
    }
    return P;
  };
  // A floor centrifuge: a round-shouldered body, its lid, a lit panel. Its rotor is the scene's to spin.
  const centrifuge = (P, { ox = 0, oz = 0 } = {}) => P.bev(0.78, 0.86, 0.82, TONE.white, ox, 0.06, oz, 0.07).cyl(0.31, 0.06, TONE.shade, ox, 0.92, oz - 0.04, 16).cyl(0.26, 0.03, TONE.dark, ox, 0.98, oz - 0.04, 16)
    .box(0.5, 0.16, 0.012, TONE.screen, ox, 0.62, oz + 0.412).box(0.28, 0.08, 0.012, INK.teal, ox - 0.08, 0.66, oz + 0.418, 0.8).box(0.72, 0.06, 0.74, TONE.dark, ox, 0, oz);
  // A liquid handler: a deck of plates and tip boxes under a glazed hood. The scene moves its head along the rail.
  const handler = (P, { w = 2.2, ox = 0, oz = 0 } = {}) => {
    const d = 0.95, y0 = 0.9;
    P.bev(w, 0.82, d, TONE.light, ox, 0.08, oz, 0.04).box(w + 0.012, 0.064, d + 0.012, TONE.graphite, ox, y0 - 0.06, oz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(0.07, 0.08, 0.07, TONE.dark, ox + sx * (w / 2 - 0.1), 0, oz + sz * (d / 2 - 0.1)).box(0.05, 0.95, 0.05, TONE.white, ox + sx * (w / 2 - 0.025), y0, oz + sz * (d / 2 - 0.025));
    P.bev(w, 0.16, d, TONE.white, ox, y0 + 0.95, oz, 0.03).box(w - 0.2, 0.02, d - 0.2, INK.light, ox, y0 + 0.93, oz, 0.9).glass(w - 0.1, 0.93, 0.02, ox, y0 + 0.01, oz + d / 2 - 0.02).glass(0.02, 0.93, d - 0.1, ox - w / 2 + 0.02, y0 + 0.01, oz).glass(0.02, 0.93, d - 0.1, ox + w / 2 - 0.02, y0 + 0.01, oz);
    P.box(w - 0.14, 0.05, 0.06, TONE.steel, ox, y0 + 0.74, oz - d / 2 + 0.12);
    const cols = Math.max(3, Math.round((w - 0.3) / 0.36));
    for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) {
      const x = ox - (cols - 1) * 0.18 + i * 0.36, z = oz - 0.16 + j * 0.34, tips = (i + j) % 3 === 0;
      P.box(0.3, tips ? 0.11 : 0.045, 0.2, tips ? INK.blue : INK.paper, x, y0, z);
      if (!tips) for (let a = 0; a < 6; a++) for (let b = 0; b < 4; b++) P.box(0.03, 0.006, 0.03, (a + b + i) % 4 ? TONE.media : TONE.mediaDk, x - 0.11 + a * 0.044, y0 + 0.045, z - 0.066 + b * 0.044, 0.6);
    }
    return P.box(0.4, 0.24, 0.012, TONE.screen, ox + w / 2 - 0.3, y0 + 0.5, oz + d / 2 + 0.002);
  };
  // A conveyor on legs with side rails, `len` long, and an inspection tunnel across its middle: a hood with a window
  // and a camera's light inside.
  const conveyor = (P, { len = 5, ox = 0, oz = 0, tunnel = true } = {}) => {
    const y = 0.92;
    P.box(len, 0.06, 0.34, TONE.rubber, ox, y - 0.06, oz).box(len + 0.1, 0.1, 0.04, TONE.steel, ox, y - 0.08, oz - 0.2).box(len + 0.1, 0.1, 0.04, TONE.steel, ox, y - 0.08, oz + 0.2);
    for (const sx of [-1, 1]) P.geo("round", moved(turnedX(turn([[0, 0], [0.06, 0], [0.06, 0.35], [0, 0.35]], 10, TONE.dark), Math.PI / 2), ox + sx * len / 2, y - 0.03, oz - 0.175));
    const legs = Math.max(2, Math.round(len / 1.4));
    for (let i = 0; i <= legs; i++) { const x = ox - len / 2 + 0.15 + i * (len - 0.3) / legs; for (const sz of [-1, 1]) P.box(0.05, y - 0.1, 0.05, TONE.steel, x, 0, oz + sz * 0.18); P.box(0.05, 0.04, 0.4, TONE.steel, x, 0.3, oz); }
    P.box(len, 0.02, 0.02, TONE.steel, ox, y + 0.06, oz - 0.17).box(len, 0.02, 0.02, TONE.steel, ox, y + 0.06, oz + 0.17);
    if (!tunnel) return P;
    P.bev(1.2, 0.7, 0.62, TONE.white, ox, y + 0.16, oz, 0.04).box(1.24, 0.16, 0.5, TONE.screen, ox, y, oz).glass(0.6, 0.3, 0.02, ox, y + 0.32, oz + 0.315).box(0.5, 0.02, 0.3, INK.light, ox, y + 0.2, oz, 1);
    P.box(0.16, 0.18, 0.16, TONE.dark, ox, y + 0.86, oz).cyl(0.05, 0.1, TONE.graphite, ox, y + 0.78, oz, 8);
    return beacon(P, ox + 0.46, y + 0.86, oz - 0.2, 2);
  };
  // An autoclave: a stainless housing with a round door on a hand wheel, gauges over it and a vent pipe to the roof.
  const autoclave = (P, { ox = 0, oz = 0, vent = 6 } = {}) => {
    P.bev(1.9, 2.1, 1.5, TONE.light, ox, 0.08, oz, 0.05).box(1.8, 0.08, 1.4, TONE.dark, ox, 0, oz);
    const door = (r, hgt, color, zz) => P.geo("round", moved(turnedX(turn([[0, 0], [r, 0], [r, hgt], [r * 0.8, hgt + 0.03], [0, hgt + 0.03]], 20, color), Math.PI / 2), ox - 0.25, 1.15, zz));
    door(0.62, 0.05, TONE.steel, oz + 0.75); door(0.52, 0.07, TONE.light, oz + 0.8);
    P.geo("round", moved(turnedX(torus(0.2, 0.025, TONE.dark, 0, 14, 6), Math.PI / 2), ox - 0.25, 1.15, oz + 0.93));
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; P.rod(ox - 0.25, 1.15, oz + 0.93, ox - 0.25 + Math.sin(a) * 0.2, 1.15 + Math.cos(a) * 0.2, oz + 0.93, 0.018, TONE.dark, 6); }
    P.box(0.5, 0.46, 0.012, TONE.screen, ox + 0.62, 1.3, oz + 0.752).box(0.36, 0.16, 0.012, INK.orange, ox + 0.62, 1.54, oz + 0.76, 0.85);
    for (let i = 0; i < 2; i++) P.geo("round", moved(turnedX(turn([[0, 0], [0.08, 0], [0.08, 0.02], [0, 0.02]], 12, INK.paper), Math.PI / 2), ox + 0.5 + i * 0.24, 1.2, oz + 0.76));
    P.cyl(0.07, vent - 2.18, TONE.steel, ox + 0.6, 2.18, oz - 0.4, 10);
    return beacon(P, ox - 0.7, 2.18, oz + 0.5, 1);
  };
  // A pass-through hatch in a short length of frosted partition: a steel box with a glass door and two interlock lamps.
  const hatch = (P, { ox = 0, oz = 0, w = 2.4 } = {}) => {
    P.box(w, 2.5, 0.1, TONE.white, ox, 0, oz).box(w + 0.01, 0.1, 0.16, TONE.steel, ox, 0, oz).box(w + 0.01, 0.06, 0.14, TONE.steel, ox, 2.5, oz);
    P.bev(0.86, 0.86, 0.5, TONE.light, ox, 0.95, oz, 0.03).box(0.7, 0.7, 0.02, TONE.screen, ox, 1.03, oz + 0.243).glass(0.72, 0.72, 0.02, ox, 1.02, oz + 0.27).box(0.04, 0.3, 0.05, TONE.dark, ox + 0.3, 1.22, oz + 0.3);
    P.box(0.07, 0.07, 0.02, INK.green, ox - 0.2, 1.9, oz + 0.06, 1).box(0.07, 0.07, 0.02, INK.red, ox + 0.2, 1.9, oz + 0.06, 0.25);
    for (const sx of [-1, 1]) P.geo("glass", moved(box({ w: (w - 1) / 2 - 0.02, h: 1.3, d: 0.03, color: INK.frost }), ox + sx * (0.5 + (w - 1) / 4 - 0.01), 1.55, oz + 0.06));
    return P;
  };
  // A cart on casters with two shelves, and a round drum with a coloured lid.
  const cart = (P, { ox = 0, oz = 0 } = {}) => {
    for (const y of [0.2, 0.84]) P.bev(0.9, 0.035, 0.55, TONE.steel, ox, y, oz, 0.01);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.cyl(0.018, 0.95, TONE.steel, ox + sx * 0.42, 0.08, oz + sz * 0.25, 6);
    casters(P, 0.42, 0.25, ox, oz); park(P, 0.56, 0.38, ox, oz);
    return P.rod(ox + 0.45, 1.03, oz - 0.25, ox + 0.45, 1.03, oz + 0.25, 0.018, TONE.steel, 6);
  };
  const drum = (P, ox, oz, color = INK.blue, r = 0.24, h = 0.72) => { P.cyl(r, h, TONE.white, ox, 0, oz, 12).cyl(r - 0.03, 0.012, TONE.rubber, ox, h - 0.004, oz, 12); return ring(P, r, h * 0.45, TONE.shade, ox, oz, 0.012, 0.03); };
  const stool = (P, ox, oz) => { P.cyl(0.17, 0.05, TONE.graphite, ox, 0.6, oz, 12).cyl(0.025, 0.5, TONE.steel, ox, 0.1, oz, 6); for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; P.rod(ox, 0.12, oz, ox + Math.sin(a) * 0.24, 0.05, oz + Math.cos(a) * 0.24, 0.015, TONE.steel, 5); } return P; };
  // A rack of gas cylinders chained to a frame: `n` of them, shoulders coloured by what they hold.
  const gases = (P, { ox = 0, oz = 0, n = 3 } = {}) => {
    P.box(n * 0.3 + 0.1, 0.05, 0.36, TONE.dark, ox, 0, oz).box(n * 0.3 + 0.1, 1.2, 0.04, TONE.steel, ox, 0.05, oz - 0.17);
    for (let i = 0; i < n; i++) { const x = ox - (n - 1) * 0.15 + i * 0.3; P.lathe([[0, 0], [0.12, 0], [0.12, 1.2], [0.08, 1.34], [0.035, 1.38], [0.035, 1.46], [0, 1.46]], [TONE.wfi, TONE.steam, TONE.gas, TONE.cip][i % 4], x, 0.05, oz, 10).cyl(0.045, 0.06, TONE.dark, x, 1.5, oz, 8); }
    return P.box(n * 0.3 + 0.1, 0.03, 0.02, TONE.dark, ox, 0.95, oz + 0.13);
  };
  // A safety station, as every bay of a working lab keeps one within reach: an eyewash bowl on a green standpipe with
  // its push paddle, its sign on a mast over it (a white cross on green), and a fire extinguisher on a bracket.
  const safety = (P, { ox = 0, oz = 0 } = {}) => {
    P.bev(0.36, 0.05, 0.36, TONE.dark, ox, 0, oz, 0.012).cyl(0.04, 0.98, INK.green, ox, 0.05, oz, 8);
    P.lathe([[0, 0], [0.13, 0.03], [0.2, 0.1], [0.2, 0.125], [0.17, 0.125], [0.12, 0.06], [0, 0.045]], TONE.steam, ox, 1.03, oz, 14);
    for (const sx of [-1, 1]) P.cyl(0.02, 0.07, TONE.steel, ox + sx * 0.07, 1.075, oz, 6).cyl(0.026, 0.014, INK.green, ox + sx * 0.07, 1.145, oz, 6);
    P.box(0.03, 0.03, 0.2, TONE.steel, ox + 0.1, 0.99, oz + 0.14).bev(0.16, 0.11, 0.02, INK.green, ox + 0.1, 0.95, oz + 0.25, 0.008);
    // The mast and its sign, facing whoever comes to it.
    P.cyl(0.02, 1.2, TONE.steel, ox, 1.03, oz - 0.22, 6).box(0.04, 0.04, 0.22, TONE.steel, ox, 1.0, oz - 0.11);
    P.bev(0.36, 0.36, 0.02, INK.green, ox, 2.0, oz - 0.2, 0.01).box(0.22, 0.06, 0.012, INK.paper, ox, 2.15, oz - 0.186).box(0.06, 0.08, 0.012, INK.paper, ox, 2.07, oz - 0.186).box(0.06, 0.08, 0.012, INK.paper, ox, 2.21, oz - 0.186);
    // The extinguisher on its bracket.
    P.box(0.05, 0.5, 0.03, TONE.steel, ox - 0.19, 0.22, oz - 0.1).cyl(0.075, 0.4, INK.red, ox - 0.19, 0.24, oz, 10).lathe([[0.075, 0], [0.04, 0.05], [0.03, 0.09], [0, 0.09]], INK.red, ox - 0.19, 0.64, oz, 10);
    return P.cyl(0.03, 0.05, TONE.dark, ox - 0.19, 0.73, oz, 8).box(0.1, 0.02, 0.03, TONE.dark, ox - 0.15, 0.76, oz);
  };
  // A service drop: a square carrier hung from the roof to head height, its outlets coloured by service.
  const drop = (P, { ox = 0, oz = 0, from = 11, to = 2.6 } = {}) => {
    // A slim stainless pendant from the roof with its outlets on a small head, well over head height: nothing of it
    // stands in anyone's way or across what is on the floor.
    P.cyl(0.045, from - to - 0.34, TONE.steel, ox, to + 0.34, oz, 8).box(0.2, 0.34, 0.2, TONE.light, ox, to, oz).box(0.28, 0.03, 0.28, TONE.steel, ox, from - 0.3, oz);
    [TONE.wfi, TONE.steam, TONE.cip, TONE.gas].forEach((color, i) => P.cyl(0.026, 0.024, color, ox - 0.05 + (i % 2) * 0.1, to + 0.07 + (i >> 1) * 0.14, oz + 0.104, 8));
    return P.box(0.12, 0.016, 0.016, INK.green, ox, to + 0.3, oz + 0.104, 1);
  };
  // A run of pipe between points on one level or straight up and down, banded in its service's colour, a flange at each joint.
  const pipe = (P, points, r = 0.05, band = TONE.wfi) => {
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, ay, az] = points[i], [bx, by, bz] = points[i + 1], len = Math.hypot(bx - ax, by - ay, bz - az);
      P.rod(ax, ay, az, bx, by, bz, r, TONE.light, 8);
      if (len > 0.7) { const k = 0.5, mx = ax + (bx - ax) * k, my = ay + (by - ay) * k, mz = az + (bz - az) * k, d = 0.09 / len; P.rod(mx - (bx - ax) * d, my - (by - ay) * d, mz - (bz - az) * d, mx + (bx - ax) * d, my + (by - ay) * d, mz + (bz - az) * d, r + 0.006, band, 8); }
      P.geo("round", moved(turn([[0, -r * 1.25], [r * 1.25, -r * 0.6], [r * 1.25, r * 0.6], [0, r * 1.25]], 8, TONE.steel), bx, by, bz));
    }
    return P;
  };
  // A console: a post with a sloped housing for a screen. The screen's picture is the scene's.
  const console_ = (P, { ox = 0, oz = 0 } = {}) => P.bev(0.5, 0.06, 0.5, TONE.dark, ox, 0, oz, 0.02).box(0.14, 1.0, 0.12, TONE.steel, ox, 0.06, oz - 0.04)
    .geo("flat", moved(turnedX(bevelBox({ w: 0.98, h: 0.66, d: 0.09, color: TONE.graphite, bevel: 0.02 }), -0.42), ox, 1.28, oz)).box(0.5, 0.02, 0.02, INK.orange, ox, 0.96, oz + 0.02, 0.9);
  // The vial store: a glazed tower of ring racks, each a row of capped vials, a picker's column up its middle.
  const store = (P, { ox = 0, oz = 0, r = 1.25, h = 2.9, rings = 8, per = 32 } = {}) => {
    P.cyl(r + 0.12, 0.3, TONE.light, ox, 0, oz, 20).cyl(r + 0.14, 0.2, TONE.white, ox, 0.3 + h, oz, 20).cyl(r * 0.7, 0.03, INK.light, ox, 0.28 + h, oz, 16, 0.9).glassCyl(r + 0.05, h, ox, 0.3, oz, 20);
    P.cyl(0.09, h, TONE.steel, ox, 0.3, oz, 8);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; P.cyl(0.03, h, TONE.steel, ox + Math.sin(a) * (r + 0.06), 0.3, oz + Math.cos(a) * (r + 0.06), 6); }
    for (let k = 0; k < rings; k++) {
      const y = 0.52 + k * (h - 0.4) / rings;
      ring(P, r - 0.14, y, TONE.steel, ox, oz, 0.12, 0.02);
      for (let i = 0; i < per; i++) { const a = i / per * Math.PI * 2, x = ox + Math.sin(a) * (r - 0.08), z = oz + Math.cos(a) * (r - 0.08); P.box(0.045, 0.14, 0.045, INK.paper, x, y + 0.02, z).box(0.05, 0.035, 0.05, (i * 7 + k * 3) % 11 ? INK.blue : INK.orange, x, y + 0.16, z, (i * 7 + k * 3) % 11 ? 0 : 0.7); }
    }
    return P;
  };

  // What of each piece can be worked, by the same arguments the piece was built with: `at`, the point of it whoever
  // works it faces (they stand clear of it out along the piece's front, or the first of `dirs` round from that with room), and the points its
  // own working parts hang on, which cleanroom-stations.js makes: a tank's valve wheel and the level in its sight
  // glass, a bioreactor's drive, a lamp, a row of lights (`chase`), a lid, a seat. A piece its bay runs as its
  // demonstration says so (`demo`, which a piece's own `demo` option sets either way), and working it runs that.
  const ANY = [0, Math.PI / 2, -Math.PI / 2, Math.PI];
  const ITEMS = {
    tank: ({ r = 0.9, h = 2.2, legs = 0.7, level = 0.6, ox = 0, oz = 0 } = {}) => ({ at: [ox, legs + 0.07, oz + r + 0.1], wheel: [ox, legs + 0.07, oz + r + 0.1], level: [ox, legs + h * 0.21, oz + r + 0.036], span: h * 0.58, fill: level }),
    bioreactor: ({ r = 0.5, h = 1.15, ox = 0, oz = 0 } = {}) => ({ at: [ox, 1.05, oz], dirs: [0, Math.PI, -Math.PI / 2], spinner: [ox, 0.42 + h + 0.36, oz], vent: [ox, 0.42 + h + 0.48, oz] }),
    bottles: (ox, oz, n = 4, y = 0.93) => ({ at: [ox + (n - 1) * 0.075, y + 0.1, oz + 0.06], chase: [ox, y, oz + 0.085], step: 0.15, count: n, flat: true }),
    tubes: (ox, oz, y = 0.93, n = 8) => ({ at: [ox, y + 0.06, oz + 0.07], chase: [ox - 0.05 * (n - 1) / 2, y + 0.025, oz + 0.0765], step: 0.05, count: n }),
    flask: (ox, oz, y = 0.93, s = 1) => ({ at: [ox, y + 0.1, oz + 0.12 * s], chase: [ox, y, oz + 0.12 * s + 0.018], step: 0, count: 1, flat: true }),
    balance: (ox, oz, y = 0.93) => ({ at: [ox, y + 0.1, oz + 0.16], led: [ox + 0.105, y + 0.04, oz + 0.1665], weight: [ox, y + 0.087, oz - 0.03] }),
    scope: (ox, oz, y = 0.93) => ({ at: [ox, y + 0.2, oz + 0.15], led: [ox + 0.06, y + 0.02, oz + 0.1565] }),
    isolator: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox, 1.3, oz + 0.4], demo: true }),
    cabinet: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox, 1.3, oz + 0.4], lamp: [ox + 0.3, 1.99, oz + 0.448], air: [ox, 1.7, oz + 0.05] }),
    freezer: ({ ox = 0, oz = 0, h = 1.95, tone = TONE.white } = {}) => ({ at: [ox, 1.2, oz + 0.45], lamp: [ox + 0.02, h - 0.07, oz + 0.458], fog: [ox, 0.3, oz + 0.62], door: [ox - 0.42, 0.22, oz + 0.47], tall: h - 0.44, skin: tone }),
    dewar: ({ r = 0.34, h = 0.95, ox = 0, oz = 0 } = {}) => ({ at: [ox, 0.2 + h, oz], dirs: ANY, lid: [ox, 0.2 + h, oz], size: r * 0.4, fog: [ox, 0.3 + h, oz] }),
    incubator: ({ ox = 0, oz = 0, stack = 2 } = {}) => ({ at: [ox, 1.2, oz + 0.42], lamp: [ox + 0.36, 0.12 + (stack - 1) * 0.92 + 0.72, oz + 0.42], panes: stack, pane: [ox - 0.41, 0.22, oz + 0.42] }),
    centrifuge: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox, 0.95, oz + 0.42], demo: true }),
    handler: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox, 1.3, oz + 0.48], demo: true }),
    conveyor: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox, 1.0, oz], dirs: [0, Math.PI], demo: true }),
    autoclave: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox - 0.25, 1.15, oz + 0.95], demo: true }),
    hatch: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox, 1.3, oz + 0.3], demo: true }),
    cart: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox, 0.95, oz], dirs: [Math.PI / 2, -Math.PI / 2, 0, Math.PI], slide: 0.3 }),
    drum: (ox, oz, color = INK.blue, r = 0.24, h = 0.72) => ({ at: [ox, h, oz], dirs: ANY, lid: [ox, h, oz], size: r + 0.015, color }),
    stool: (ox, oz) => ({ at: [ox, 0.65, oz], seat: [ox, 0.65, oz] }),
    safety: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox, 1.15, oz], dirs: ANY, spray: [ox, 1.17, oz] }),
    gases: ({ ox = 0, oz = 0 } = {}) => ({ at: [ox, 1.0, oz + 0.14], lamp: [ox, 1.0, oz + 0.146] }),
    store: ({ ox = 0, oz = 0, r = 1.25 } = {}) => ({ at: [ox, 1.3, oz + r + 0.14], demo: true })
  };
  const KIT = { ring, casters, beacon, tank, bioreactor, bench, bottles, tubes, flask, balance, scope, isolator, cabinet, freezer, dewar, incubator, centrifuge, handler, conveyor, autoclave, hatch, cart, drum, stool, gases, safety, drop, pipe, console: console_, store };
  // Every piece that can be worked says so as it is built; `bare` builds one without, for a piece that is part of
  // something else (a flask on a shaker's tray, a liquid handler's reservoir).
  const K = { park, mat, bare: KIT };
  for (const name in KIT) K[name] = !ITEMS[name] ? KIT[name] : (P, ...rest) => {
    const out = KIT[name](P, ...rest), spec = ITEMS[name](...rest), o = rest[0];
    // (a station may say a piece is its demonstration's, where it comes in its workflow, how its staff use it, and
    // what it reads to a visitor who works it there: what the piece stands for in that station)
    if (o && typeof o === "object") { if (o.demo !== undefined) spec.demo = !!o.demo; if (o.order !== undefined) spec.order = o.order; if (o.use) spec.use = o.use; if (o.read) spec.read = o.read; }
    P.item(name, spec);
    return out;
  };
  BL.cleanroomKit = { TONE, bag, sub, piece, close, world, K, gloves };
})();
