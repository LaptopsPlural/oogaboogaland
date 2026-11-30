// The EntropyLab clean room's geometry: the big lab behind the sliding doors at the back of the island's EntropyLab
// cave (`lab-doors.js`), built as a modern biopharma clean room is. The doors open onto a lobby on a viewing deck that
// runs round the whole hall behind a glass curtain wall, looking down on the lab floor; a stair goes down from the
// lobby's middle, inside its own glass, into the gowning airlock, the only way onto the floor: an ante-room with its
// lockers, a step-over bench, the gowning arch where an Ooga suits up (`cleanroom-suit.js`), and an air shower between
// two interlocked doors. The floor is laid out in bays, one for each of EntropyLab's tools (`BAYS`, in the order of the
// app's own tabs round the hall).
//
// `LAYOUT` is the one table of where everything stands, read by the scene too. The hall's frame: +z runs back out
// through the doors to the island, x to the right looking in from them, y 0 the lab floor. `supportAt`, `clearAt` and
// `walkable` are the floor an Ooga walks, layered as the hangar's is; they allocate nothing.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { models, math } = BL;
  const { cached, box, merge, noShadow, moved, turnedY, lathe, turn, shaded } = models;
  const { mulberry32 } = math;
  const D = BL.labDoors.DOOR, picture = BL.labDoors.picture;

  // The clean room's colours: white panels on a pale seam, a light epoxy floor, stainless steel, graphite for what is
  // meant to recede, and EntropyLab's own accents (its orange, the green it marks safe and public things with, the red
  // of private ones, the blue of its values).
  const INK = {
    panel: ["#eef1f3", "#e6eaed", "#f2f4f5"], seam: "#b4bec6", skirt: "#b8c2ca", floor: ["#a9b5be", "#a2afb8", "#b0bbc3"], floorSeam: "#8c99a3",
    ceiling: ["#f2f5f6", "#eaeef0"], filter: "#b9c4cc", steel: "#b9c2ca", steelDk: "#7f8a94", steelLt: "#dde3e8", graphite: "#262c33", slate: "#3a424b",
    deck: ["#9fabb5", "#98a5af"], fascia: "#f4f6f7", glass: "#e6f4f6", frost: "#eaf7f8",
    orange: "#ff9900", amber: "#d8892b", green: "#26b54c", red: "#ff4438", blue: "#3b9eff", teal: "#58f0c0", yellow: "#f5c518", ink: "#0f151c", paper: "#eef6f8",
    light: "#f6fbff", mat: "#3f7fd6", rock: ["#3b3f45", "#34383e", "#42464c"], rockFloor: "#e9ecef"
  };
  const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif', SERIF = '"Iowan Old Style", Palatino, Georgia, serif';

  // The hall, the deck round it at `deck.y` (its side and back runs `w` wide, the lobby from `lobby` to the front wall),
  // the doors in the front wall, and the stair down from the lobby's middle.
  const HALL = { x0: -23, x1: 23, z0: -36, z1: 22, h: 11, wall: 0.3 };
  const DECK = { y: 4.2, w: 3.4, lobby: 14.8, slab: 0.32, glass: 0.07 };
  const STAIR = { half: 1.5, z0: 7, z1: DECK.lobby, wall: 0.12 };
  // The gowning airlock under the stair's foot, along z from the stair down the hall: the ante-room, the step-over
  // bench (`bench`, its middle and half its depth, its height), the gowning room with its arch (`arch`, where an Ooga
  // stands to suit up, and how far round it counts), and the air shower between its two doors (`shower`).
  const LOCK = {
    half: 4.2, z0: -6.4, z1: STAIR.z0, h: 3.2, wall: 0.12,
    bench: { z: 1.5, half: 0.26, h: 0.45 },
    arch: { z: -0.9, half: 1.35, r: 1.15, h: 2.9 },
    shower: { half: 1.15, z0: -6.2, z1: -3, wall: 0.16, h: 2.7, door: 0.95 }
  };
  // The copy of the island's lab room past the doors, to the measure the island hands over (`room`, else its own
  // default): where its floor stands, and how far beyond the doors' plane its back wall, its mouth and the island's
  // picture lie.
  const ROOM = { w: 6.25, h: 4, from: 0.75, to: 6.75 };
  const DOOR_Z = HALL.z1 + 0.15;
  const copyOf = (room) => {
    const r = room || ROOM, mouth = DOOR_Z + r.to - D.inset;
    return { w: r.w, h: r.h, back: DOOR_Z - D.inset, mouth, wide: mouth - r.from, view: mouth + 0.5, mouthW: 5, mouthH: 3 };
  };
  // The floor's bays, one for each of EntropyLab's tools in the order of the app's tabs: [id, number, name, the app's
  // own name for it, centre x, centre z, half width, half depth, and `deep`, how far back from its front edge its
  // station's own frame has its origin]. The first stands in the hall's middle, before whoever comes out of the air
  // shower; the rest run in order round the hall, so the numbers along an aisle never double back: 02 to 06 down the
  // right wing from the front wall, 07 across the far end, 08 to 12 back up the left. Every bay stands inside the
  // deck's columns: a wing's from its main aisle back to `WING.back`, short of the side columns, and the last ones
  // down the hall no farther than `WING.far`, short of the far deck's. The two middle bays reach the yellow lines
  // of the aisles they stand between (`AISLE`: an aisle's width, its lines' and how far before the air shower's door
  // the first cross aisle runs), so a middle bay's front edge is the line its visitors cross, as a wing's is: the
  // first from the cross aisle before the air shower back to the one between the two (about `mid`), the last from
  // that one to the lot's far end.
  const WING = { front: 6, back: HALL.x1 - DECK.w - 0.3, near: DECK.lobby - 0.4, far: HALL.z0 + DECK.w + 0.2, gap: 1.4, deep: 7.6 };
  const AISLE = { w: 1.2, line: 0.1, deep: 1.6 };
  const BAYS = (() => {
    const W = WING, hw = (W.back - W.front) / 2, x = (W.back + W.front) / 2, hd = (W.near - W.far - 4 * W.gap) / 10, at = (i) => W.near - hd - i * (2 * hd + W.gap);
    const wing = (side, i) => [side * x, at(i), hw, hd, W.deep];
    const mid = -22.7, front = LOCK.z0 - AISLE.deep - AISLE.w - AISLE.line, back = mid + AISLE.w / 2 + AISLE.line, far = mid - AISLE.w / 2 - AISLE.line;
    return [
      ["entropy", "01", "BRING YOUR OWN ENTROPY", "Dice rolls · Cards · Number bases", 0, (front + back) / 2, 5, (front - back) / 2, front + 15],
      ["seed", "02", "SEED PHRASE", "Seed phrase · Passphrase · Fingerprint", ...wing(1, 0)],
      ["privkey", "03", "PRIVATE KEY", "Private key · Secure entry · Scan QR", ...wing(1, 1)],
      ["keys", "04", "KEY STATION", "Create. Derive. Verify.", ...wing(1, 2)],
      ["multisig", "05", "MS STATION", "Build a watch-only multisig", ...wing(1, 3)],
      ["psbt", "06", "PSBT STATIONS", "Inspector · Editor · Nonce Inspector", ...wing(1, 4)],
      ["lightning", "07", "LIGHTNING", "Decode an invoice · Derive a node key", 0, (far + W.far) / 2, 5, (far - W.far) / 2, 5.4],
      ["core", "08", "BITCOIN CORE", "Check a Bitcoin Core wallet", ...wing(-1, 4)],
      ["bip85", "09", "BIP-85 STATION", "Child seeds from a parent key", ...wing(-1, 3)],
      ["privacy", "10", "PRIVACY STATIONS", "Silent Payments · BIP-47 payment codes", ...wing(-1, 2)],
      ["vanity", "11", "VANITY", "Grind a vanity address", ...wing(-1, 1)],
      ["journal", "12", "ENTROPY JOURNAL", "Notes · Keys · Session · End Session", ...wing(-1, 0)]
    ].map(([id, number, name, app, bx, bz, bhw, bhd, deep]) => ({ id, number, name, app, x: bx, z: bz, hw: bhw, hd: bhd, deep }));
  })();
  const LAYOUT = { HALL, DECK, STAIR, LOCK, ROOM, DOOR_Z, BAYS, WING, copyOf,
    // The columns under the deck's inner edge, [x, z].
    columns: (() => {
      const out = [], x = HALL.x1 - DECK.w + 0.3;
      for (let z = HALL.z0 + DECK.w - 0.3; z <= DECK.lobby - 0.2; z += 6) out.push([-x, z], [x, z]);
      for (let cx = -x + 6.4; cx < x - 1; cx += 6.4) out.push([cx, HALL.z0 + DECK.w - 0.3]);
      for (const cx of [-18, -12, -6, 6, 12, 18]) out.push([cx, DECK.lobby + 0.3]);
      return out;
    })()
  };
  // The way round the viewing deck, for whoever keeps to it (a pet whose Ooga is down on the lab floor): along
  // the three walkways and across the lobby, a little back from the glass, corner to corner. `ringNear(x, z, stay,
  // slack)` is how far round it (metres from its first corner) its nearest point to (x, z) lies, keeping to the side
  // `stay` (0 to 3, -1 for none) unless another side is nearer by more than `slack`; `ringSide(s)` says which side
  // that is, `ringAt(s, out)` writes the point that far round, and `RING.length` is the whole way round.
  const RING = (() => {
    const x = HALL.x1 - DECK.w + 0.9, z0 = HALL.z0 + DECK.w - 0.9, z1 = DECK.lobby + 2.2;
    const pts = [[-x, z1], [x, z1], [x, z0], [-x, z0]], starts = [0], lens = [];
    for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]); lens.push(len); starts.push(starts[i] + len); }
    return { pts, starts, lens, length: starts[4] };
  })();
  const ringWrap = (s) => ((s % RING.length) + RING.length) % RING.length;
  const ringSide = (s) => { s = ringWrap(s); for (let i = 3; i > 0; i--) if (s >= RING.starts[i]) return i; return 0; };
  const ringAt = (s, out) => {
    s = ringWrap(s);
    const i = ringSide(s), a = RING.pts[i], b = RING.pts[(i + 1) % 4], t = (s - RING.starts[i]) / RING.lens[i];
    out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t;
    return out;
  };
  const ringNear = (x, z, stay = -1, slack = 0) => {
    let best = 0, bestD = Infinity, kept = 0, keptD = Infinity;
    for (let i = 0; i < 4; i++) {
      const a = RING.pts[i], b = RING.pts[(i + 1) % 4], dx = b[0] - a[0], dz = b[1] - a[1], len = RING.lens[i];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (len * len))), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t), s = RING.starts[i] + t * len;
      if (d < bestD) { bestD = d; best = s; }
      if (i === stay) { keptD = d; kept = s; }
    }
    return keptD <= bestD + slack ? kept : best;
  };

  // ---- flat faces -----------------------------------------------------------------------------------------------
  // A single face each, where a box would bury five: `up` and `down` lie level, `faceX` and `faceZ` stand, turned the
  // way `dir` says (1 toward +x or +z).
  const flat = () => ({ verts: [], faces: [], lines: [] });
  const rgb = (h) => [1, 3, 5].map((n) => parseInt(h.slice(n, n + 2), 16));
  const quad = (g, p, color, emissive = 0) => {
    const i = g.verts.length / 3;
    g.verts.push(...p);
    g.faces.push({ i: [i, i + 1, i + 2, i + 3], color: typeof color === "string" ? rgb(color) : color, emissive });
  };
  const up = (g, x0, x1, z0, z1, y, color, e) => quad(g, [x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0], color, e);
  const down = (g, x0, x1, z0, z1, y, color, e) => quad(g, [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1], color, e);
  const faceZ = (g, z, x0, x1, y0, y1, dir, color, e) => quad(g, dir > 0 ? [x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z] : [x1, y0, z, x0, y0, z, x0, y1, z, x1, y1, z], color, e);
  const faceX = (g, x, z0, z1, y0, y1, dir, color, e) => quad(g, dir > 0 ? [x, y0, z1, x, y0, z0, x, y1, z0, x, y1, z1] : [x, y0, z0, x, y0, z1, x, y1, z1, x, y1, z0], color, e);
  // A box from corner to corner, whichever way round the corners are given (a box of negative width is inside out).
  const slab = (x0, x1, y0, y1, z0, z1, color, emissive = 0) => box({ w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), d: Math.abs(z1 - z0), color, emissive, offset: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 } });
  const pick = (rand, list) => list[Math.floor(rand() * list.length)];

  // ---- the shell ------------------------------------------------------------------------------------------------
  // A wall's run of sandwich panels with their faces on the plane `at` across `axis`, the hall toward `dir`: columns
  // `PANEL.w` wide from `u0` to `u1` and rows `PANEL.h` high from `y0` to `y1`, flush, a hair's seam between them, over
  // a coved skirting where the run starts at the floor.
  const PANEL = { w: 1.2, h: 3, gap: 0.03, skirt: 0.14 };
  const panels = (g, rand, axis, at, dir, u0, u1, y0, y1) => {
    const face = axis === "x" ? (a, b, c, d, color) => faceX(g, at, a, b, c, d, dir, color) : (a, b, c, d, color) => faceZ(g, at, a, b, c, d, dir, color);
    face(u0, u1, y0, y1, INK.seam);
    for (let u = u0; u < u1 - 0.01; u += PANEL.w) {
      const b = Math.min(u + PANEL.w, u1);
      for (let y = y0; y < y1 - 0.01;) {
        const top = Math.min(y1, y === y0 && y0 === 0 ? PANEL.skirt : y + PANEL.h - (y === PANEL.skirt ? PANEL.skirt : 0));
        (axis === "x" ? faceX : faceZ)(g, at + dir * 0.015, u + PANEL.gap / 2, b - PANEL.gap / 2, y + (y > y0 ? PANEL.gap / 2 : 0), top - PANEL.gap / 2, dir, y === 0 && y0 === 0 ? INK.skirt : pick(rand, INK.panel));
        y = top;
      }
    }
  };
  // The lab floor: light epoxy in broad tiles, a shade apart, on a seam; the deck's floor likewise, in its own tones.
  const tiles = (g, rand, x0, x1, z0, z1, y, tones, size, seam) => {
    up(g, x0, x1, z0, z1, y - 0.004, seam);
    for (let x = x0; x < x1 - 0.01; x += size) for (let z = z0; z < z1 - 0.01; z += size) up(g, x + 0.012, Math.min(x + size, x1) - 0.012, z + 0.012, Math.min(z + size, z1) - 0.012, y, pick(rand, tones));
  };
  const shell = cached(() => {
    const rand = mulberry32(11), H = HALL, floor = flat(), walls = flat(), roof = flat(), glow = flat(), trim = [];
    const x0 = H.x0 + H.wall, x1 = H.x1 - H.wall, z0 = H.z0 + H.wall, z1 = H.z1;
    tiles(floor, rand, x0, x1, z0, DECK.lobby, 0, INK.floor, 2.4, INK.floorSeam);
    // The walls: the two sides and the back from the floor to the roof, the front from the lobby's deck up with the
    // doors' opening left out, and under the lobby the plant room's wall.
    panels(walls, rand, "x", x0, 1, z0, z1, 0, H.h);
    panels(walls, rand, "x", x1, -1, z0, z1, 0, H.h);
    panels(walls, rand, "z", z0, 1, x0, x1, 0, H.h);
    const dw = ROOM.w / 2 + 0.05, dh = DECK.y + ROOM.h + 0.05, sw = STAIR.half + 0.2;
    panels(walls, rand, "z", z1, -1, x0, -dw, DECK.y, H.h); panels(walls, rand, "z", z1, -1, dw, x1, DECK.y, H.h); panels(walls, rand, "z", z1, -1, -dw, dw, dh, H.h);
    panels(walls, rand, "z", DECK.lobby, -1, x0, -sw, 0, DECK.y - DECK.slab); panels(walls, rand, "z", DECK.lobby, -1, sw, x1, 0, DECK.y - DECK.slab);
    // The roof: a grid of panels with filter faces set in it on every other bay, and flush light panels between them.
    const step = 2.4;
    for (let x = x0, i = 0; x < x1 - 0.01; x += step, i++) for (let z = z0, k = 0; z < z1 - 0.01; z += step, k++) {
      const a = Math.min(x + step, x1), b = Math.min(z + step, z1);
      down(roof, x + 0.02, a - 0.02, z + 0.02, b - 0.02, H.h, pick(rand, INK.ceiling), 0.45);
      if ((i + k) % 2 === 0) down(roof, x + 0.45, a - 0.45, z + 0.3, b - 0.3, H.h - 0.012, INK.filter);
      else if (i % 2 === 0) down(glow, x + 0.75, a - 0.75, z + 0.25, b - 0.25, H.h - 0.014, INK.light, 1);
    }
    down(roof, x0, x1, z0, z1, H.h + 0.02, INK.seam);
    // Low in the side walls, the return grilles: stainless louvres every few panels.
    for (const side of [-1, 1]) for (let z = z0 + 4.2; z < DECK.lobby - 2; z += 7.2) {
      const x = side < 0 ? x0 : x1;
      trim.push(slab(x - (side < 0 ? 0 : 0.05), x + (side < 0 ? 0.05 : 0), 0.28, 1.08, z - 0.75, z + 0.75, INK.steelDk));
      for (let i = 0; i < 6; i++) trim.push(slab(x - (side < 0 ? -0.01 : 0.07), x + (side < 0 ? 0.07 : -0.01), 0.36 + i * 0.12, 0.42 + i * 0.12, z - 0.68, z + 0.68, INK.steel));
    }
    return { floor: noShadow(floor), walls: noShadow(walls), roof: noShadow(roof), glow: noShadow(glow), trim: merge(...trim) };
  });

  // ---- the deck -------------------------------------------------------------------------------------------------
  // The viewing deck: its slab round the hall with a white fascia and a line of light along its inner edge, a tiled
  // floor, stainless columns under that edge, and on it the curtain wall: posts from the deck to the roof with two
  // transoms and a handrail, and the glass between them (`glass`, its own mesh). The lobby's stretch is open where the
  // stair goes down.
  const POST = 2.3;
  const deck = cached(() => {
    const rand = mulberry32(23), H = HALL, K = DECK, parts = [], glass = [], glow = [], floor = flat();
    const x0 = H.x0 + H.wall, x1 = H.x1 - H.wall, z0 = H.z0 + H.wall, z1 = H.z1, ix = H.x1 - K.w, iz = H.z0 + K.w, y = K.y;
    // The four runs' slabs, tops and soffits.
    const runs = [[x0, -ix, z0, K.lobby], [ix, x1, z0, K.lobby], [-ix, ix, z0, iz], [x0, x1, K.lobby, z1]];
    for (const [a, b, c, d] of runs) {
      parts.push(slab(a, b, y - K.slab, y - 0.02, c, d, INK.fascia));
      tiles(floor, rand, a, b, c, d, y, INK.deck, 1.2, INK.floorSeam);
    }
    // The inner edge: [x0, z0, x1, z1] of each stretch the curtain wall stands on, the lobby's in two either side of
    // the stair.
    const edges = [[-ix, iz, -ix, K.lobby], [ix, iz, ix, K.lobby], [-ix, iz, ix, iz], [-ix, K.lobby, -STAIR.half - 0.15, K.lobby], [STAIR.half + 0.15, K.lobby, ix, K.lobby]];
    for (const [ax, az, bx, bz] of edges) {
      const len = Math.hypot(bx - ax, bz - az), along = Math.abs(bx - ax) > Math.abs(bz - az), n = Math.max(1, Math.round(len / POST));
      const cx = (ax + bx) / 2, cz = (az + bz) / 2, w = along ? len : 0.07, d = along ? 0.07 : len;
      // The fascia's line of light, the sill, the transoms and the handrail.
      glow.push(box({ w: along ? len - 0.02 : 0.03, h: 0.05, d: along ? 0.03 : len - 0.02, color: INK.teal, emissive: 1, offset: { x: cx + (along ? 0 : Math.sign(-cx) * 0.01), y: y - K.slab / 2, z: cz + (along ? (cz > 0 ? -0.01 : 0.01) : 0) } }));
      for (const h of [0.06, 3.1, 5.2]) parts.push(box({ w: w + (along ? 0 : 0.03), h: 0.09, d: d + (along ? 0.03 : 0), color: INK.steel, offset: { x: cx, y: y + h, z: cz } }));
      parts.push(box({ w: along ? len : 0.06, h: 0.06, d: along ? 0.06 : len, color: INK.steelLt, offset: { x: cx + (along ? 0 : Math.sign(cx) * 0.14), y: y + 1.07, z: cz + (along ? (cz > 0 ? 0.14 : -0.14) : 0) } }));
      for (let i = 0; i <= n; i++) {
        const t = i / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        parts.push(box({ w: along ? 0.08 : 0.13, h: H.h - y, d: along ? 0.13 : 0.08, color: INK.steel, offset: { x: px, y: (y + H.h) / 2, z: pz } }));
        // A handrail bracket off each post.
        parts.push(box({ w: along ? 0.04 : 0.14, h: 0.04, d: along ? 0.14 : 0.04, color: INK.steelDk, offset: { x: px + (along ? 0 : Math.sign(cx) * 0.07), y: y + 1.05, z: pz + (along ? (cz > 0 ? 0.07 : -0.07) : 0) } }));
      }
      glass.push(box({ w: along ? len - 0.02 : 0.02, h: H.h - y - 0.1, d: along ? 0.02 : len - 0.02, color: INK.glass, offset: { x: cx, y: (y + H.h) / 2, z: cz } }));
    }
    for (const [x, z] of LAYOUT.columns) {
      parts.push(box({ w: 0.36, h: y - K.slab - 0.22, d: 0.36, color: INK.steel, offset: { x, y: 0.12 + (y - K.slab - 0.22) / 2, z } }));
      parts.push(box({ w: 0.52, h: 0.12, d: 0.52, color: INK.steelDk, offset: { x, y: 0.06, z } }), box({ w: 0.5, h: 0.1, d: 0.5, color: INK.steelDk, offset: { x, y: y - K.slab - 0.05, z } }));
    }
    // Under the deck, a strip of light along its soffit.
    for (const [a, b, c, d] of runs.slice(0, 3)) {
      const long = b - a > d - c;
      glow.push(slab(long ? a + 1 : (a + b) / 2 - 0.1, long ? b - 1 : (a + b) / 2 + 0.1, y - K.slab - 0.03, y - K.slab, long ? (c + d) / 2 - 0.1 : c + 1, long ? (c + d) / 2 + 0.1 : d - 1, INK.light, 1));
    }
    const panes = noShadow(merge(...glass));
    panes.glass = K.glass;
    return { flat: merge(...parts), floor: noShadow(floor), glass: panes, glow: noShadow(merge(...glow)) };
  });

  // ---- the stair ------------------------------------------------------------------------------------------------
  // The flight down from the lobby into the airlock: treads on two white stringers with a yellow nosing each, a steel
  // handrail up each side, and glass from the treads to the roof either side of it, so nobody leaves it but at its ends.
  const stair = cached(() => {
    const S = STAIR, n = models.stairTreads(DECK.y), run = (S.z1 - S.z0) / n, parts = [], glass = [], glow = [];
    for (let i = 0; i < n; i++) {
      const top = DECK.y * (i + 1) / (n + 1), z = S.z0 + (i + 0.5) * run;
      parts.push(slab(-S.half, S.half, top - 0.07, top, z - run / 2, z + run / 2 - 0.02, i % 2 ? INK.deck[0] : INK.deck[1]));
      parts.push(slab(-S.half - 0.003, S.half + 0.003, top - 0.012, top + 0.004, z - run / 2 - 0.004, z - run / 2 + 0.06, INK.yellow));
      parts.push(slab(-S.half + 0.05, S.half - 0.05, top - DECK.y / (n + 1), top - 0.07, z - run / 2 - 0.02, z - run / 2 + 0.02, INK.steelDk));
    }
    for (const s of [-1, 1]) {
      const x = s * (S.half + 0.05);
      parts.push(models.beam(x, 0.05, S.z0, x, DECK.y - 0.2, S.z1, 0.26, INK.fascia));
      parts.push(models.beam(s * (S.half - 0.08), 1.02, S.z0, s * (S.half - 0.08), DECK.y + 1.02, S.z1, 0.06, INK.steelLt));
      for (let i = 0; i <= 4; i++) {
        const t = i / 4, z = S.z0 + (S.z1 - S.z0) * t, yy = DECK.y * t;
        parts.push(box({ w: 0.05, h: 1.02, d: 0.05, color: INK.steel, offset: { x: s * (S.half - 0.08), y: yy + 0.51, z } }));
      }
      // The glass either side, from the stringer to the roof, on posts at its ends.
      glass.push(slab(x + s * 0.09, x + s * 0.11, 0, HALL.h - 0.1, S.z0, S.z1, INK.glass));
      for (const z of [S.z0, (S.z0 + S.z1) / 2, S.z1]) parts.push(box({ w: 0.1, h: HALL.h, d: 0.1, color: INK.steel, offset: { x: x + s * 0.1, y: HALL.h / 2, z } }));
      glow.push(models.beam(x - s * 0.02, 0.2, S.z0, x - s * 0.02, DECK.y - 0.05, S.z1, 0.03, INK.teal, 1));
    }
    const panes = noShadow(merge(...glass));
    panes.glass = DECK.glass;
    return { flat: merge(...parts), glass: panes, glow: noShadow(merge(...glow)) };
  });

  // ---- the airlock ----------------------------------------------------------------------------------------------
  // A locker bank along a wall, facing `face` (1 toward +x): doors with a vent and a lit handle each.
  const lockers = (parts, glow, x, z0, z1, face, tint) => {
    const n = Math.round((z1 - z0) / 0.6), w = (z1 - z0) / n;
    parts.push(slab(x - 0.3, x + 0.3, 0, 2.1, z0, z1, INK.steelLt), slab(x - 0.32, x + 0.32, 2.1, 2.16, z0 - 0.02, z1 + 0.02, INK.steelDk));
    // From the carcass's face `a` to `b` out of it, whichever wall the bank stands against.
    const fx = x + face * 0.3, proud = (a, b, ...rest) => face > 0 ? slab(fx + a, fx + b, ...rest) : slab(fx - b, fx - a, ...rest);
    for (let i = 0; i < n; i++) {
      const z = z0 + (i + 0.5) * w;
      for (const [y0, y1] of [[0.1, 1.04], [1.08, 2.04]]) {
        parts.push(proud(0, 0.012, y0, y1, z - w / 2 + 0.03, z + w / 2 - 0.03, INK.panel[i % 3]));
        for (let k = 0; k < 3; k++) parts.push(proud(0.002, 0.02, y1 - 0.12 - k * 0.05, y1 - 0.1 - k * 0.05, z - 0.14, z + 0.14, INK.steelDk));
        glow.push(proud(0.002, 0.024, (y0 + y1) / 2 - 0.05, (y0 + y1) / 2 + 0.05, z + w / 2 - 0.1, z + w / 2 - 0.07, tint, 1));
      }
    }
  };
  // A sticky mat on the floor.
  const mat = (g, x, z, w, d) => { up(g, x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0.006, INK.graphite); up(g, x - w / 2 + 0.05, x + w / 2 - 0.05, z - d / 2 + 0.05, z + d / 2 - 0.05, 0.008, INK.mat); };
  const airlock = cached(() => {
    const L = LOCK, S = L.shower, B = L.bench, A = L.arch, parts = [], glass = [], glow = [], marks = flat(), top = L.h;
    // The glass walls: both sides from the stair's foot to the shower's end, and the stair's end wall either side of
    // its foot, on a steel sill with a rail along the top and a frosted band at eye level.
    const wall = (x0, x1, z0, z1) => {
      const along = x1 - x0 > z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      glass.push(slab(x0, x1, 0.12, top - 0.1, z0, z1, INK.glass));
      parts.push(slab(x0 - 0.02, x1 + 0.02, 0, 0.12, z0 - 0.02, z1 + 0.02, INK.steel), slab(x0 - 0.03, x1 + 0.03, top - 0.1, top, z0 - 0.03, z1 + 0.03, INK.steel));
      for (const y of [1.15, 1.45]) glow.push(box({ w: along ? x1 - x0 - 0.02 : 0.03, h: 0.04, d: along ? 0.03 : z1 - z0 - 0.02, color: INK.teal, emissive: 0.8, offset: { x: cx, y, z: cz } }));
      const len = along ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / 2.2));
      for (let i = 0; i <= n; i++) parts.push(box({ w: 0.09, h: top, d: 0.09, color: INK.steel, offset: { x: along ? x0 + len * i / n : cx, y: top / 2, z: along ? cz : z0 + len * i / n } }));
    };
    for (const s of [-1, 1]) {
      wall(s * L.half - L.wall / 2, s * L.half + L.wall / 2, S.z1, L.z1);
      wall(Math.min(s * (STAIR.half + 0.2), s * L.half), Math.max(s * (STAIR.half + 0.2), s * L.half), L.z1 - L.wall / 2, L.z1 + L.wall / 2);
    }
    // The ante-room: lockers down both walls with red-lit handles (what comes off the island stays here), a mat at the
    // stair's foot and another before the bench.
    for (const s of [-1, 1]) lockers(parts, glow, s * (L.half - 0.42), B.z + 1.0, L.z1 - 0.5, -s, INK.red);
    mat(marks, 0, L.z1 - 1.1, 2.4, 1.2); mat(marks, 0, B.z + 1.2, 2.4, 1);
    // The step-over bench across the room: stainless, on two plinths, a red line before it and a green one past it.
    parts.push(slab(-L.half + 0.2, L.half - 0.2, B.h - 0.06, B.h, B.z - B.half, B.z + B.half, INK.steelLt));
    for (const x of [-3.2, -1.1, 1.1, 3.2]) parts.push(slab(x - 0.2, x + 0.2, 0, B.h - 0.06, B.z - B.half + 0.06, B.z + B.half - 0.06, INK.steel));
    up(marks, -L.half + 0.2, L.half - 0.2, B.z + B.half + 0.1, B.z + B.half + 0.22, 0.007, INK.red);
    up(marks, -L.half + 0.2, L.half - 0.2, B.z - B.half - 0.22, B.z - B.half - 0.1, 0.007, INK.green);
    // The gowning room: garment cabinets down both walls with green-lit handles, a mirror on the right, and the arch.
    for (const s of [-1, 1]) lockers(parts, glow, s * (L.half - 0.42), S.z1 + 0.3, B.z - 0.9, -s, INK.green);
    parts.push(slab(-A.half - 0.16, -A.half + 0.16, 0, A.h, A.z - 0.2, A.z + 0.2, INK.fascia), slab(A.half - 0.16, A.half + 0.16, 0, A.h, A.z - 0.2, A.z + 0.2, INK.fascia));
    parts.push(slab(-A.half - 0.16, A.half + 0.16, A.h, A.h + 0.34, A.z - 0.24, A.z + 0.24, INK.fascia), slab(-A.half - 0.2, A.half + 0.2, A.h + 0.34, A.h + 0.4, A.z - 0.28, A.z + 0.28, INK.steelDk));
    // The pad under the arch: a steel ring let into the floor.
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2, b = (i + 1) / 24 * Math.PI * 2;
      quad(marks, [Math.cos(a) * A.r, 0.01, A.z + Math.sin(a) * A.r, Math.cos(a) * (A.r - 0.12), 0.01, A.z + Math.sin(a) * (A.r - 0.12),
        Math.cos(b) * (A.r - 0.12), 0.01, A.z + Math.sin(b) * (A.r - 0.12), Math.cos(b) * A.r, 0.01, A.z + Math.sin(b) * A.r], i % 2 ? INK.steel : INK.steelDk);
    }
    // The air shower: a glass box between two rows of stainless nozzle columns under a plenum, so whoever is inside can
    // be watched from the gowning room, the lab floor and the deck. Either side of it a low fan cabinet (a louvre at
    // each end, a grille on top, a duct up the wall and across into the plenum) fills the airlock's width, with glass
    // over it in the plane of each door, so the shower stays the only way through.
    const CAB = 0.95, mid = (S.z0 + S.z1) / 2, span = (a, b) => [Math.min(a, b), Math.max(a, b)];
    for (const s of [-1, 1]) {
      const [w0, w1] = span(s * S.half, s * (S.half + S.wall)), [x0, x1] = span(s * (S.half + S.wall), s * (L.half - L.wall / 2)), cx = (x0 + x1) / 2;
      parts.push(slab(w0, w1, 0, 0.35, S.z0, S.z1, INK.steelLt), slab(w0, w1, S.h - 0.3, S.h, S.z0, S.z1, INK.steelLt));
      glass.push(slab(w0 + 0.05, w1 - 0.05, 0.34, S.h - 0.29, S.z0 + 0.1, S.z1 - 0.1, INK.glass));
      for (let i = 0; i < 4; i++) {
        const z = S.z0 + 0.5 + i * (S.z1 - S.z0 - 1) / 3;
        parts.push(slab(w0, w1, 0.35, S.h - 0.3, z - 0.07, z + 0.07, INK.steel));
        for (let k = 0; k < 4; k++) {
          const y = 0.62 + k * 0.5;
          parts.push(box({ w: 0.06, h: 0.13, d: 0.13, color: INK.steelDk, offset: { x: s * (S.half - 0.03), y, z } }));
          glow.push(box({ w: 0.02, h: 0.05, d: 0.05, color: INK.teal, emissive: 1, offset: { x: s * (S.half - 0.065), y, z } }));
        }
      }
      parts.push(slab(x0, x1, 0, CAB, S.z0 + 0.06, S.z1 - 0.06, INK.panel[1]), slab(x0 - 0.02, x1 + 0.02, CAB, CAB + 0.04, S.z0 + 0.04, S.z1 - 0.04, INK.steel));
      parts.push(slab(cx - 0.95, cx + 0.95, CAB + 0.04, CAB + 0.06, mid - 0.95, mid + 0.65, INK.steelDk));
      for (let i = 0; i < 6; i++) parts.push(slab(cx - 0.88, cx + 0.88, CAB + 0.06, CAB + 0.09, mid - 0.86 + i * 0.26, mid - 0.74 + i * 0.26, INK.steel));
      for (const [face, out] of [[S.z0 + 0.06, -1], [S.z1 - 0.06, 1]]) {
        const [f0, f1] = span(face + out * 0.001, face + out * 0.03), [l0, l1] = span(face + out * 0.03, face + out * 0.06);
        parts.push(slab(cx - 0.9, cx + 0.9, 0.16, CAB - 0.14, f0, f1, INK.steelDk));
        for (let i = 0; i < 5; i++) parts.push(slab(cx - 0.82, cx + 0.82, 0.22 + i * 0.12, 0.28 + i * 0.12, l0, l1, INK.steel));
        glow.push(slab(cx + 1.05, cx + 1.17, CAB - 0.2, CAB - 0.12, f0, f1, INK.green, 1));
        // Over the cabinet, glass up to the airlock's top rail.
        const z = face - out * 0.06;
        glass.push(slab(x0, x1, CAB + 0.04, top - 0.1, z - 0.03, z + 0.03, INK.glass));
        parts.push(slab(x0, x1, top - 0.1, top, z - 0.05, z + 0.05, INK.steel));
      }
      // Its duct, flanged twice on the way up.
      const dx = s * (L.half - 0.5), [d0, d1] = span(s * (S.half + S.wall), dx);
      parts.push(slab(dx - 0.24, dx + 0.24, CAB + 0.04, top - 0.04, mid + 0.9, mid + 1.38, INK.steelLt), slab(d0, d1, S.h + 0.06, top - 0.04, mid + 0.9, mid + 1.38, INK.steelLt));
      for (const y of [1.55, 2.25]) parts.push(slab(dx - 0.27, dx + 0.27, y, y + 0.05, mid + 0.87, mid + 1.41, INK.steel));
      wall(s * L.half - L.wall / 2, s * L.half + L.wall / 2, S.z0, S.z1);
    }
    parts.push(slab(-S.half - S.wall, S.half + S.wall, S.h, top, S.z0, S.z1, INK.panel[0]));
    glow.push(slab(-S.half + 0.25, S.half - 0.25, S.h - 0.03, S.h, S.z0 + 0.4, S.z1 - 0.4, INK.light, 1));
    // Each door's frame, and the mats either side of the shower.
    for (const z of [S.z0, S.z1]) {
      for (const s of [-1, 1]) parts.push(slab(s * S.door - (s < 0 ? 0.2 : 0), s * S.door + (s > 0 ? 0.2 : 0), 0, S.h + 0.01, z - 0.1, z + 0.1, INK.steel));
      parts.push(slab(-S.half - S.wall - 0.005, S.half + S.wall + 0.005, 2.3, S.h + 0.02, z - 0.12, z + 0.12, INK.steel));
    }
    mat(marks, 0, S.z1 + 0.75, 1.9, 1); mat(marks, 0, S.z0 - 0.8, 1.9, 1.1);
    const panes = noShadow(merge(...glass));
    panes.glass = DECK.glass;
    return { flat: merge(...parts), glass: panes, glow: noShadow(merge(...glow)), marks: noShadow(marks) };
  });
  // The air shower's doors: one glass leaf each on a steel frame, sliding aside into the fan unit beside it; the lamp
  // over each, in its three states (locked, cycling, open); and the arch's ring of light, which turns as an Ooga suits up.
  const lockDoor = cached(() => {
    const S = LOCK.shower, w = S.door * 2, parts = [
      slab(-w / 2, w / 2, 0.02, 0.1, -0.03, 0.03, INK.steel), slab(-w / 2, w / 2, 2.2, 2.3, -0.03, 0.03, INK.steel),
      slab(-w / 2, -w / 2 + 0.08, 0.02, 2.3, -0.03, 0.03, INK.steel), slab(w / 2 - 0.08, w / 2, 0.02, 2.3, -0.03, 0.03, INK.steel),
      slab(-0.3, 0.3, 1.02, 1.08, -0.05, 0.05, INK.graphite)
    ];
    const pane = noShadow(slab(-w / 2 + 0.08, w / 2 - 0.08, 0.1, 2.2, -0.012, 0.012, INK.glass));
    pane.glass = 0.3;
    return { frame: noShadow(merge(...parts)), pane };
  });
  const lockLamp = models.variants((state) => noShadow(slab(-0.32, 0.32, 0, 0.09, -0.03, 0.03, [INK.red, INK.amber, INK.green][state], 1)));
  const archRing = cached(() => {
    const A = LOCK.arch, parts = [];
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      parts.push(moved(turnedY(box({ w: 0.34, h: 0.05, d: 0.07, color: i % 3 ? INK.teal : INK.orange, emissive: 1 }), -a), Math.cos(a) * (A.half - 0.22), 0, Math.sin(a) * (A.half - 0.22)));
    }
    return noShadow(merge(...parts));
  });

  // ---- the copy of the island's room, and the lobby ---------------------------------------------------------------
  // The island lab's room as the doors' far side shows it: its rock walls and roof, its white floor, and its mouth's
  // passage out to where the island's picture hangs. Its furniture is the island's own (`hubModels.entropyLab`).
  const copyRoom = (room) => {
    const C = copyOf(room), rand = mulberry32(31), rock = flat(), floor = flat(), y = DECK.y, hw = C.w / 2, mw = C.mouthW / 2;
    tiles(floor, rand, -hw, hw, Math.max(C.back, HALL.z1), C.wide, y, [INK.rockFloor, "#e2e6ea"], 1, "#cfd5da");
    tiles(floor, rand, -mw, mw, C.wide, C.view, y, [INK.rockFloor, "#e2e6ea"], 1, "#cfd5da");
    const rough = (paint) => { for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) paint(i / 6, (i + 1) / 6, k / 4, (k + 1) / 4, pick(rand, INK.rock)); };
    for (const s of [-1, 1]) {
      rough((a, b, c, d, color) => faceX(rock, s * hw, C.back + (C.wide - C.back) * a, C.back + (C.wide - C.back) * b, y + C.h * c, y + C.h * d, -s, color));
      rough((a, b, c, d, color) => faceX(rock, s * mw, C.wide + (C.view - C.wide) * a, C.wide + (C.view - C.wide) * b, y + C.mouthH * c, y + C.mouthH * d, -s, color));
      // The room's front wall either side of its mouth, and over it.
      faceZ(rock, C.wide, Math.min(s * mw, s * hw), Math.max(s * mw, s * hw), y, y + C.h, -1, INK.rock[1]);
    }
    faceZ(rock, C.wide, -mw, mw, y + C.mouthH, y + C.h, -1, INK.rock[0]);
    rough((a, b, c, d, color) => down(rock, -hw + C.w * a, -hw + C.w * b, C.back + (C.wide - C.back) * c, C.back + (C.wide - C.back) * d, y + C.h, color));
    down(rock, -mw, mw, C.wide, C.view, y + C.mouthH, INK.rock[2]);
    return { rock: noShadow(rock), floor: noShadow(floor), ...C };
  };
  // What the island looks like through the room's mouth on a page that never stood there: sky over the meadow.
  const meadow = cached(() => picture(5, 3, 64, (g, W, H) => {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#8fc6ee"); sky.addColorStop(0.62, "#d9eef8"); sky.addColorStop(0.63, "#7fb65a"); sky.addColorStop(1, "#4f8c3c");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = "#c8a56a"; g.beginPath(); g.moveTo(W * 0.42, H); g.lineTo(W * 0.58, H); g.lineTo(W * 0.52, H * 0.63); g.lineTo(W * 0.48, H * 0.63); g.closePath(); g.fill();
  }, 1));
  // The lobby: over the doors on this side a plate back to the island, the hall's name and its rule on the wall either
  // side of them, and at the overlook a lectern either side of the stair.
  const SIGN = (title, small, tint = INK.teal) => (g, W, H) => {
    g.fillStyle = INK.ink; g.fillRect(0, 0, W, H);
    g.textAlign = "center"; g.textBaseline = "middle";
    let px = H * 0.46;
    g.font = `bold ${px}px ${FONT}`;
    const wide = g.measureText(title).width, room = W * 0.9;
    if (wide > room) { px *= room / wide; g.font = `bold ${px}px ${FONT}`; }
    g.fillStyle = INK.paper; g.fillText(title, W / 2, H * (small ? 0.4 : 0.52));
    if (!small) return;
    g.fillStyle = tint; g.fillRect(W * 0.08, H * 0.7, W * 0.84, Math.max(1, H * 0.018));
    g.font = `600 ${H * 0.15}px ${FONT}`;
    const long = g.measureText(small).width;
    if (long > room) g.font = `600 ${H * 0.15 * room / long}px ${FONT}`;
    g.fillText(small, W / 2, H * 0.86);
  };
  const lobby = cached(() => {
    const y = DECK.y, parts = [], glow = [], z = HALL.z1, hw = ROOM.w / 2 + 0.05;
    // A steel reveal round the doors' opening.
    parts.push(slab(-hw - 0.12, -hw, y, y + ROOM.h + 0.17, z - 0.06, z + 0.02, INK.steel), slab(hw, hw + 0.12, y, y + ROOM.h + 0.17, z - 0.06, z + 0.02, INK.steel), slab(-hw - 0.12, hw + 0.12, y + ROOM.h + 0.05, y + ROOM.h + 0.17, z - 0.06, z + 0.02, INK.steel));
    // The lecterns at the overlook: a steel post and a sloped top each.
    const lecterns = [[-4.6, DECK.lobby + 0.75], [4.6, DECK.lobby + 0.75]];
    for (const [x, lz] of lecterns) {
      parts.push(box({ w: 0.14, h: 0.95, d: 0.14, color: INK.steel, offset: { x, y: y + 0.475, z: lz } }), box({ w: 0.5, h: 0.05, d: 0.4, color: INK.steelDk, offset: { x, y: y + 0.025, z: lz } }));
      parts.push(moved(models.turnedX(box({ w: 1.5, h: 0.06, d: 0.9, color: INK.graphite }), 0.5), x, y + 1.02, lz));
    }
    // Planters along the front wall, EntropyLab's sprout in each: a white trough, dark soil and green shoots.
    for (const x of [-19, -14.5, -10, 10, 14.5, 19]) {
      parts.push(slab(x - 0.9, x + 0.9, y, y + 0.55, z - 0.75, z - 0.2, INK.fascia), slab(x - 0.84, x + 0.84, y + 0.5, y + 0.56, z - 0.69, z - 0.26, "#3a2f28"));
      for (let i = 0; i < 5; i++) {
        const px = x - 0.66 + i * 0.33, h = 0.5 + ((i * 7) % 5) * 0.12;
        parts.push(box({ w: 0.04, h, d: 0.04, color: "#2f8f4e", offset: { x: px, y: y + 0.56 + h / 2, z: z - 0.47 } }));
        parts.push(moved(models.turnedZ(box({ w: 0.26, h: 0.03, d: 0.14, color: "#39a85c" }), 0.5), px + 0.11, y + 0.5 + h, z - 0.47), moved(models.turnedZ(box({ w: 0.26, h: 0.03, d: 0.14, color: "#2f9a52" }), -0.5), px - 0.11, y + 0.36 + h, z - 0.47));
      }
    }
    // Benches to sit and watch from, backs to the front wall between the planters.
    for (const x of [-7, 7]) {
      parts.push(slab(x - 1.3, x + 1.3, y + 0.4, y + 0.48, z - 1.05, z - 0.45, INK.steelLt), slab(x - 1.3, x + 1.3, y + 0.48, y + 0.95, z - 0.5, z - 0.42, INK.steelLt));
      for (const s of [-1, 1]) parts.push(slab(x + s * 1.1 - 0.05, x + s * 1.1 + 0.05, y, y + 0.4, z - 1.0, z - 0.5, INK.steel));
    }
    glow.push(slab(-hw, hw, y + ROOM.h + 0.2, y + ROOM.h + 0.24, z - 0.05, z - 0.02, INK.teal, 1));
    return {
      flat: merge(...parts), glow: noShadow(merge(...glow)), lecterns,
      // The plates: back to the island over the doors, and the hall's name and rule either side of them.
      exit: picture(3.4, 0.5, 200, SIGN("ISLAND · ENTROPYLAB CAVE", "")),
      name: picture(6.4, 1.5, 150, SIGN("ENTROPYLAB", "A FULLY OFFLINE, AIR-GAPPED BITCOIN KEY AND WALLET CALCULATOR", INK.orange)),
      rule: picture(6.4, 1.5, 150, SIGN("RUN OFFLINE", "BRING YOUR OWN ENTROPY · NOTHING LEAVES THIS PAGE", INK.green))
    };
  });

  // ---- the floor's markings -----------------------------------------------------------------------------------------
  // The lab floor is marked the way a working plant's is (the 5S colours, and OSHA's guidance for aisles). An aisle is
  // the clear floor between two yellow edge lines, each `line` wide and `aisle` apart (four feet, the least a walkway
  // is given), and nothing stands in one. A main aisle runs down each side of the hall's middle, between the middle
  // bays and the wings, from the plant room's wall to the far deck's columns; cross aisles run out between the wings'
  // bays as far as the side decks' columns, and across the middle before the air shower's door and between the two
  // middle bays. Lines turn square corners and stop at an aisle's mouth. Before the air shower's door, the only way
  // out, the floor round its mat is hatched red and white (keep clear), `keep` either side and `deep` out from the
  // wall. Each bay's number is stencilled in the aisle before it. `AISLES` are the clear floors ([x0, x1, z0, z1],
  // the keep-clear box last), which cleanroom-stations.js holds its equipment out of as it builds.
  const MARK = { line: AISLE.line, aisle: AISLE.w, in: 5.15, out: WING.back, near: WING.near, far: WING.far, keep: 1.4, deep: AISLE.deep, y: 0.006, digit: 0.8 };
  const PLAN = (() => {
    const M = MARK, wing = BAYS.filter((b) => b.x > 0).sort((a, b) => b.z - a.z), first = BAYS.find((b) => b.x === 0), last = BAYS.filter((b) => b.x === 0).pop();
    // Where the wings' cross aisles run (the middle of each gap between two bays), and the middle's two: [z0, z1].
    const cross = wing.slice(1).map((b, i) => (wing[i].z - wing[i].hd + b.z + b.hd) / 2);
    const door = [LOCK.z0 - M.deep - M.aisle, LOCK.z0 - M.deep], mid = (first.z - first.hd + last.z + last.hd) / 2, between = [mid - M.aisle / 2, mid + M.aisle / 2];
    const aisles = [], outer = M.in + M.aisle;
    for (const s of [-1, 1]) {
      aisles.push([Math.min(s * M.in, s * outer), Math.max(s * M.in, s * outer), M.far, M.near]);
      for (const zc of cross) aisles.push([Math.min(s * outer, s * M.out), Math.max(s * outer, s * M.out), zc - M.aisle / 2, zc + M.aisle / 2]);
    }
    aisles.push([-M.in, M.in, door[0], door[1]], [-M.in, M.in, between[0], between[1]], [-M.keep, M.keep, door[1], LOCK.z0]);
    // A middle bay's own edges are the lines of the aisles it stands between.
    const off = (a, b) => Math.abs(a - b) > 1e-6;
    if (off(first.z + first.hd, door[0] - M.line) || off(first.z - first.hd, between[1] + M.line) || off(last.z + last.hd, between[0] - M.line)) throw new Error("cleanroom-models: a middle bay does not meet its aisle's line");
    return { cross, door, between, aisles, outer, first, last };
  })();
  const AISLES = PLAN.aisles;
  // A face of any number of corners, level, from its corners [x, z] in `up`'s order.
  const poly = (g, pts, y, color) => { const i = g.verts.length / 3; for (const [x, z] of pts) g.verts.push(x, y, z); g.faces.push({ i: pts.map((_, k) => i + k), color: typeof color === "string" ? rgb(color) : color, emissive: 0 }); };
  // What of a polygon lies where nx * x + nz * z is at least c.
  const clipped = (pts, nx, nz, c) => {
    const out = [];
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length], da = nx * a[0] + nz * a[1] - c, db = nx * b[0] + nz * b[1] - c;
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  };
  // A box of floor in stripes at 45 degrees, `wide` across and two colours by turns, in step with every other box's.
  const hatch = (g, x0, x1, z0, z1, y, a, b, wide = 0.14) => {
    const step = wide * Math.SQRT2;
    for (let k = Math.floor((x0 + z0) / step); k * step < x1 + z1; k++) {
      const p = clipped(clipped([[x0, z0], [x0, z1], [x1, z1], [x1, z0]], 1, 1, k * step), -1, -1, -(k + 1) * step);
      if (p.length > 2) poly(g, p, y, k & 1 ? a : b);
    }
  };
  // A number stencilled on the floor, `h` tall about (cx, cz), read along (ux, uz) with its tops toward (uz, -ux):
  // seven bars a digit, the level ones whole and the upright ones a bridge short of them, as a stencil cuts them.
  const BARS = { 0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
  const stencil = (g, text, cx, cz, ux, uz, h, y, color) => {
    const w = h * 0.56, t = h * 0.17, gap = h * 0.045, space = h * 0.24, total = text.length * w + (text.length - 1) * space, top = h / 2;
    const bar = (s0, s1, t0, t1) => {
      const ax = cx + ux * s0 + uz * t0, az = cz + uz * s0 - ux * t0, bx = cx + ux * s1 + uz * t1, bz = cz + uz * s1 - ux * t1;
      up(g, Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), y, color);
    };
    [...text].forEach((ch, i) => {
      const s = -total / 2 + i * (w + space), on = BARS[ch], has = (k) => on.includes(k);
      if (has("a")) bar(s, s + w, top - t, top);
      if (has("g")) bar(s, s + w, -t / 2, t / 2);
      if (has("d")) bar(s, s + w, -top, -top + t);
      const hi = [has("g") ? t / 2 + gap : 0, has("a") ? top - t - gap : top], lo = [has("d") ? -top + t + gap : -top, has("g") ? -t / 2 - gap : 0];
      if (has("f")) bar(s, s + t, hi[0], hi[1]);
      if (has("b")) bar(s + w - t, s + w, hi[0], hi[1]);
      if (has("e")) bar(s, s + t, lo[0], lo[1]);
      if (has("c")) bar(s + w - t, s + w, lo[0], lo[1]);
    });
  };
  const floorMarks = cached(() => {
    const g = flat(), M = MARK, P = PLAN, o = P.outer;
    const line = (x0, x1, z0, z1) => up(g, Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), M.y, INK.yellow);
    for (const s of [-1, 1]) {
      // A main aisle's inner line, between the middle's cross aisles; its outer line, between the wing's; and each of
      // the wing's cross aisles, whose two lines take the corners.
      for (const [z0, z1] of [[P.door[1] + M.line, M.near], [P.between[1] + M.line, P.door[0] - M.line], [M.far, P.between[0] - M.line]]) line(s * (M.in - M.line), s * M.in, z0, z1);
      const ends = [M.near, ...P.cross.flatMap((zc) => [zc + M.aisle / 2 + M.line, zc - M.aisle / 2 - M.line]), M.far];
      for (let i = 0; i < ends.length; i += 2) line(s * o, s * (o + M.line), ends[i + 1], ends[i]);
      for (const zc of P.cross) for (const e of [1, -1]) line(s * o, s * M.out, zc + e * M.aisle / 2, zc + e * (M.aisle / 2 + M.line));
      // Round the back of the wing's bays, in front of the deck's columns, and across the front and the far end of
      // the lot: every bay stands in a closed outline, and every aisle ends at a line.
      line(s * M.out, s * (M.out + M.line), M.far - M.line, M.near + M.line);
      line(s * (M.in - M.line), s * (M.out + M.line), M.near, M.near + M.line);
    }
    line(-M.out - M.line, M.out + M.line, M.far - M.line, M.far);
    // The middle's cross aisles: the one before the air shower's door, its near line parted by the keep-clear box, and
    // the one between the two middle bays.
    for (const s of [-1, 1]) line(s * M.keep, s * M.in, P.door[1], P.door[1] + M.line);
    line(-M.in, M.in, P.door[0] - M.line, P.door[0]);
    line(-M.in, M.in, P.between[1], P.between[1] + M.line); line(-M.in, M.in, P.between[0] - M.line, P.between[0]);
    // Keep clear before the way out: red and white round the door's mat (airlock's `mat`), which lies in its middle.
    const S = LOCK.shower, mat = [-0.95, 0.95, S.z0 - 1.35, S.z0 - 0.25], wall = LOCK.z0 - 0.05;
    for (const [x0, x1, z0, z1] of [[-M.keep, mat[0], P.door[1], wall], [mat[1], M.keep, P.door[1], wall], [mat[0], mat[1], P.door[1], mat[2]]]) hatch(g, x0, x1, z0, z1, M.y, INK.red, INK.fascia);
    // Each bay's number in the aisle before it: a wing's in its main aisle, read facing the bay; a middle bay's in the
    // cross aisle before it, read walking down the hall.
    for (const b of BAYS) {
      if (b.x) stencil(g, b.number, Math.sign(b.x) * (M.in + M.aisle / 2), b.z, 0, Math.sign(b.x), M.digit, M.y, INK.graphite);
      else { const at = b === P.first ? P.door : P.between; stencil(g, b.number, 0, (at[0] + at[1]) / 2, 1, 0, M.digit, M.y, INK.graphite); }
    }
    return noShadow(g);
  });
  // A bay's totem: a slim white pylon with a lit cap, its face a plate with the bay's number, name and the app's own
  // words for the tool, facing `turn`.
  const TOTEM = { w: 1.5, h: 2.5, d: 0.22 };
  const totem = cached(() => {
    const T = TOTEM;
    return { flat: merge(slab(-T.w / 2, T.w / 2, 0, T.h, -T.d / 2, T.d / 2, INK.fascia), slab(-T.w / 2 - 0.05, T.w / 2 + 0.05, 0, 0.1, -T.d / 2 - 0.05, T.d / 2 + 0.05, INK.steelDk)),
      glow: noShadow(slab(-T.w / 2, T.w / 2, T.h, T.h + 0.06, -T.d / 2, T.d / 2, INK.orange, 1)),
      // (its light once every piece of its bay has been worked)
      done: noShadow(slab(-T.w / 2, T.w / 2, T.h, T.h + 0.06, -T.d / 2, T.d / 2, INK.green, 1)) };
  });
  const totemFace = models.variants((i) => {
    const b = BAYS[i];
    return picture(TOTEM.w - 0.16, TOTEM.h - 0.5, 180, (g, W, H) => {
      g.fillStyle = INK.ink; g.fillRect(0, 0, W, H);
      g.textAlign = "left"; g.textBaseline = "alphabetic";
      g.fillStyle = INK.orange; g.font = `bold ${H * 0.2}px ${FONT}`; g.fillText(b.number, W * 0.08, H * 0.22);
      g.fillStyle = INK.orange; g.fillRect(W * 0.08, H * 0.27, W * 0.84, Math.max(2, H * 0.008));
      // The name in at most three lines, a word or two each.
      g.fillStyle = INK.paper; g.font = `bold ${H * 0.085}px ${FONT}`;
      const words = b.name.split(" "), rows = [];
      for (const word of words) {
        const row = rows.length ? `${rows[rows.length - 1]} ${word}` : word;
        if (rows.length && g.measureText(row).width <= W * 0.84) rows[rows.length - 1] = row; else rows.push(word);
      }
      rows.forEach((row, k) => g.fillText(row, W * 0.08, H * (0.4 + k * 0.1)));
      g.fillStyle = "#a3a3a3"; g.font = `600 ${H * 0.04}px ${FONT}`;
      const small = b.app.split(" · "), from = Math.min(0.8, 0.95 - (small.length - 1) * 0.056);
      small.forEach((row, k) => g.fillText(row, W * 0.08, H * (from + k * 0.056)));
    }, 0.95);
  });

  // ---- the floor an Ooga walks ------------------------------------------------------------------------------------
  // Every surface with its height as rects [x0, x1, z0, z1, y]; what stands in the way as boxes [x0, x1, z0, z1, from,
  // to] between two heights of the feet; and the gates, boxes that stand in the way only while shut (the air shower's
  // doors). `supportAt` is the highest surface within a step of the feet.
  const STEP = 0.6, TALL = HALL.h + 4;
  // The gates: [x0, x1, z0, z1, from, to] each, and whether it is shut: the air shower's two doors, and the doors back
  // to the island.
  const GATES = { showerIn: 0, showerOut: 1, entrance: 2 };
  const gateBoxes = (() => { const S = LOCK.shower; return [[-S.door, S.door, S.z1 - 0.2, S.z1 + 0.2, -1, S.h], [-S.door, S.door, S.z0 - 0.2, S.z0 + 0.2, -1, S.h],
    [-D.half, D.half, DOOR_Z - 0.2, DOOR_Z + 0.2, DECK.y - 1, DECK.y + ROOM.h]]; })();
  const gateShut = [true, true, true];
  const setGate = (gate, shut) => { gateShut[gate] = shut; };
  let floorRoom = null, FLOOR = null;
  const buildFloor = (room) => {
    const H = HALL, K = DECK, L = LOCK, S = L.shower, B = L.bench, C = copyOf(room), rects = [], boxes = [];
    const rect = (x0, x1, z0, z1, y) => rects.push(x0, x1, z0, z1, y);
    const block = (x0, x1, z0, z1, from = -1, to = TALL) => boxes.push(Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), from, to);
    const x0 = H.x0 + H.wall, x1 = H.x1 - H.wall, z0 = H.z0 + H.wall, ix = H.x1 - K.w, iz = H.z0 + K.w;
    // The deck's four runs and the copy of the island's room, with its mouth's passage.
    rect(x0, -ix, z0, K.lobby, K.y); rect(ix, x1, z0, K.lobby, K.y); rect(-ix, ix, z0, iz, K.y); rect(x0, x1, K.lobby, H.z1 + 0.5, K.y);
    rect(-C.w / 2, C.w / 2, H.z1, C.wide, K.y); rect(-C.mouthW / 2, C.mouthW / 2, C.wide, C.view - 0.4, K.y);
    // The stair's treads, a rect each at its top, and the bench's top.
    const n = models.stairTreads(K.y), run = (STAIR.z1 - STAIR.z0) / n;
    for (let i = 0; i < n; i++) rect(-STAIR.half, STAIR.half, STAIR.z0 + i * run, STAIR.z0 + (i + 1) * run, K.y * (i + 1) / (n + 1));
    rect(-L.half + 0.2, L.half - 0.2, B.z - B.half, B.z + B.half, B.h);
    // The curtain wall along the deck's inner edge, the lobby's either side of the stair.
    const g = 0.12;
    block(-ix - g, -ix + g, iz, K.lobby, K.y - 1); block(ix - g, ix + g, iz, K.lobby, K.y - 1); block(-ix, ix, iz - g, iz + g, K.y - 1);
    block(-ix, -STAIR.half - 0.05, K.lobby - g, K.lobby + g, K.y - 1); block(STAIR.half + 0.05, ix, K.lobby - g, K.lobby + g, K.y - 1);
    // The plant room's wall under the lobby, the stair's glass, and the airlock's walls and what stands in it.
    block(x0, -STAIR.half, K.lobby - 0.1, K.lobby + 0.4, -1, K.y - 0.6); block(STAIR.half, x1, K.lobby - 0.1, K.lobby + 0.4, -1, K.y - 0.6);
    for (const s of [-1, 1]) {
      block(s * (STAIR.half + 0.02), s * (STAIR.half + 0.3), STAIR.z0, STAIR.z1);
      block(s * (L.half - 0.1), s * (L.half + 0.2), L.z0, L.z1);
      block(s * (STAIR.half + 0.02), s * (L.half + 0.2), L.z1 - 0.15, L.z1 + 0.15);
      block(s * (L.half - 0.75), s * L.half, B.z + 0.95, L.z1 - 0.45, -1, 2.2); block(s * (L.half - 0.75), s * L.half, S.z1 + 0.25, B.z - 0.85, -1, 2.2);
      block(s * (L.arch.half - 0.2), s * (L.arch.half + 0.2), L.arch.z - 0.24, L.arch.z + 0.24, -1, 3.4);
      block(s * S.half, s * (L.half + 0.2), S.z0, S.z1);
      block(s * S.door, s * (S.half + 0.05), S.z0 - 0.12, S.z0 + 0.12); block(s * S.door, s * (S.half + 0.05), S.z1 - 0.12, S.z1 + 0.12);
    }
    // The doors' portal either side of its doorway, and the room's furniture along its walls (as the island keeps it).
    for (const s of [-1, 1]) {
      block(s * D.half, s * (C.w / 2 + 0.3), DOOR_Z - 0.18, DOOR_Z + 0.18, K.y - 1);
      block(s * (C.w / 2 - 0.95), s * (C.w / 2 + 0.2), C.mouth - 3.5, C.mouth - 0.85, K.y - 1, K.y + 1.3);
      block(s * (C.w / 2 - 0.6), s * (C.w / 2 + 0.2), C.back + 0.5, C.mouth - 4, K.y - 1, K.y + 1.3);
    }
    // The columns under the deck, the lobby's lecterns, planters and benches, and each bay's totem.
    for (const [x, z] of LAYOUT.columns) block(x - 0.24, x + 0.24, z - 0.24, z + 0.24, -1, K.y - 0.4);
    for (const [x, z] of lobby().lecterns) block(x - 0.8, x + 0.8, z - 0.5, z + 0.5, K.y - 1, K.y + 1.4);
    for (const x of [-19, -14.5, -10, 10, 14.5, 19]) block(x - 0.95, x + 0.95, H.z1 - 0.8, H.z1, K.y - 1, K.y + 1.6);
    for (const x of [-7, 7]) block(x - 1.35, x + 1.35, H.z1 - 1.1, H.z1, K.y - 1, K.y + 1.1);
    for (const b of BAYS) {
      const t = totemAt(b), wide = t.turn ? 0.25 : 0.8, deep = t.turn ? 0.8 : 0.25;
      // A totem stands inside its bay's lines, never in an aisle.
      for (const k of AISLES) if (t.x - wide < k[1] && t.x + wide > k[0] && t.z - deep < k[3] && t.z + deep > k[2]) throw new Error(`cleanroom-models: bay ${b.number}'s totem stands in an aisle`);
      block(t.x - wide, t.x + wide, t.z - deep, t.z + deep, -1, 2.8);
    }
    for (const b of FURNITURE) boxes.push(b[0], b[1], b[2], b[3], b[4], b[5]);
    return { rects: new Float32Array(rects), boxes: new Float32Array(boxes), C };
  };
  // What the view cannot see through, [x0, x1, y0, y1, z0, z1] each: the deck's slabs, the plant room under the lobby,
  // the plenum over the air shower, and the banks of lockers and garment cabinets.
  // `sight(ax, ay, az, bx, by, bz)` is how far along the line from a to b the first of them is met, 0 to 1 (1 when the
  // line is clear), leaving out any that a itself stands in; the scene keeps its eye in front of that.
  const BLINDS = (() => {
    const H = HALL, K = DECK, L = LOCK, S = L.shower, B = L.bench, out = [], ix = H.x1 - K.w, iz = H.z0 + K.w, under = K.y - K.slab;
    const blind = (x0, x1, y0, y1, z0, z1) => out.push(Math.min(x0, x1), Math.max(x0, x1), y0, y1, Math.min(z0, z1), Math.max(z0, z1));
    blind(H.x0, -ix, under, K.y, H.z0, K.lobby); blind(ix, H.x1, under, K.y, H.z0, K.lobby); blind(-ix, ix, under, K.y, H.z0, iz);
    blind(H.x0, -STAIR.half, under, K.y, K.lobby, H.z1); blind(STAIR.half, H.x1, under, K.y, K.lobby, H.z1);
    blind(H.x0, -STAIR.half, 0, under, K.lobby, H.z1); blind(STAIR.half, H.x1, 0, under, K.lobby, H.z1); blind(-STAIR.half, STAIR.half, 0, K.y, STAIR.z1 + 0.6, H.z1);
    blind(-S.half - S.wall, S.half + S.wall, S.h, L.h, S.z0, S.z1);
    for (const s of [-1, 1]) { blind(s * (L.half - 0.75), s * L.half, 0, 2.2, B.z + 0.95, L.z1 - 0.45); blind(s * (L.half - 0.75), s * L.half, 0, 2.2, S.z1 + 0.25, B.z - 0.85); }
    // The front wall round the doors to the island, so a view on one side of it sees the other only through them.
    for (const [x0, x1, y0] of [[H.x0, -D.half, K.y - 1], [D.half, H.x1, K.y - 1], [-D.half, D.half, K.y + D.top]]) blind(x0, x1, y0, H.h, H.z1 - 0.1, DOOR_Z + 0.3);
    return new Float32Array(out);
  })();
  const sight = (ax, ay, az, bx, by, bz) => {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    let best = 1;
    for (let i = 0; i < BLINDS.length; i += 6) {
      const x0 = BLINDS[i], x1 = BLINDS[i + 1], y0 = BLINDS[i + 2], y1 = BLINDS[i + 3], z0 = BLINDS[i + 4], z1 = BLINDS[i + 5];
      if (ax > x0 && ax < x1 && ay > y0 && ay < y1 && az > z0 && az < z1) continue;
      // The line's stretch inside the box, an axis at a time.
      let from = 0, to = best;
      if (Math.abs(dx) < 1e-9) { if (ax <= x0 || ax >= x1) continue; } else { const a = (x0 - ax) / dx, b = (x1 - ax) / dx; from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b)); }
      if (Math.abs(dy) < 1e-9) { if (ay <= y0 || ay >= y1) continue; } else { const a = (y0 - ay) / dy, b = (y1 - ay) / dy; from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b)); }
      if (Math.abs(dz) < 1e-9) { if (az <= z0 || az >= z1) continue; } else { const a = (z0 - az) / dz, b = (z1 - az) / dz; from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b)); }
      if (from < to && from < best) best = from;
    }
    return best;
  };
  // Where a bay's totem stands and the way it faces: at the edge nearest the walkway its visitors come by.
  const totemAt = (b) => b.x === 0 ? { x: b.x - b.hw + 1.1, z: b.z + b.hd - 0.4, turn: 0 } : { x: b.x - Math.sign(b.x) * (b.hw - 0.85), z: b.z + b.hd - 1.1, turn: -Math.sign(b.x) * Math.PI / 2 };
  // What else stands in walkers' way: the stations' equipment (cleanroom-stations.js), [x0, x1, z0, z1, from, to] each.
  let FURNITURE = [];
  const furnish = (boxes) => { FURNITURE = boxes; FLOOR = null; };
  const floorOf = (room = null) => {
    const key = room ? `${room.w}/${room.h}/${room.from}/${room.to}` : "";
    if (!FLOOR || floorRoom !== key) { FLOOR = buildFloor(room); floorRoom = key; }
    return FLOOR;
  };
  const supportAt = (x, z, feet) => {
    const R = (FLOOR || floorOf()).rects, reach = feet + STEP;
    let best = 0;
    for (let i = 0; i < R.length; i += 5) {
      const y = R[i + 4];
      if (y > best && y <= reach && x >= R[i] && x <= R[i + 1] && z >= R[i + 2] && z <= R[i + 3]) best = y;
    }
    return best;
  };
  // Inside the hall's walls on either level, in the copy of the island's room and its mouth's passage, never past
  // where the island's picture hangs.
  const inside = (x, z, feet) => {
    const H = HALL, C = (FLOOR || floorOf()).C;
    if (z > H.z1 - 0.3) return feet > DECK.y - 1 && (z < C.wide ? Math.abs(x) < C.w / 2 - 0.3 : Math.abs(x) < C.mouthW / 2 - 0.3 && z < C.view - 0.7) && (z > H.z1 + 0.4 || Math.abs(x) < D.half - 0.05);
    return x > H.x0 + H.wall + 0.3 && x < H.x1 - H.wall - 0.3 && z > H.z0 + H.wall + 0.3;
  };
  const depthIn = (B, i, x, z, radius) => radius - Math.hypot(Math.max(B[i] - x, 0, x - B[i + 1]), Math.max(B[i + 2] - z, 0, z - B[i + 3]));
  // Whether a body `radius` round with its feet at `feet` may stand at (x, z), come from (fromX, fromZ): clear of what
  // stands in the way, or no deeper into a box it already overlaps, so whoever ends up in one walks out.
  const clearAt = (x, z, feet, radius, fromX = x, fromZ = z) => {
    if (!inside(x, z, feet)) return false;
    const B = FLOOR.boxes;
    for (let i = 0; i < B.length; i += 6) {
      if (feet < B[i + 4] || feet >= B[i + 5]) continue;
      const now = depthIn(B, i, x, z, radius);
      if (now <= 0) continue;
      const was = depthIn(B, i, fromX, fromZ, radius);
      if (was <= 0 || now > was + 1e-9) return false;
    }
    for (let k = 0; k < gateBoxes.length; k++) {
      const G = gateBoxes[k];
      if (!gateShut[k] || feet < G[4] || feet >= G[5]) continue;
      const now = radius - Math.hypot(Math.max(G[0] - x, 0, x - G[1]), Math.max(G[2] - z, 0, z - G[3]));
      if (now <= 0) continue;
      const was = radius - Math.hypot(Math.max(G[0] - fromX, 0, fromX - G[1]), Math.max(G[2] - fromZ, 0, fromZ - G[3]));
      if (was <= 0 || now > was + 1e-9) return false;
    }
    return true;
  };
  // Whether a walker of `radius` whose feet are at `feet` can step from (ax, az) to (bx, bz): clear all the way, never
  // dropping more than a step.
  const walkable = (ax, az, bx, bz, feet, radius = 0.35) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
    for (let i = 1; i <= steps; i++) {
      const x = ax + (bx - ax) * i / steps, z = az + (bz - az) * i / steps, floor = supportAt(x, z, feet);
      if (floor < feet - STEP || !clearAt(x, z, Math.max(feet, floor), radius, ax + (bx - ax) * (i - 1) / steps, az + (bz - az) * (i - 1) / steps)) return false;
    }
    return true;
  };
  // The clean side of the airlock: the lab floor and the gowning room past the bench, where everyone wears the suit.
  // What is not is the ante-room between the bench and the stair's foot, and the stair itself between its own walls:
  // the floor either side of the stair, outside those walls, is the lab's.
  const cleanSide = (x, z, feet) => feet < DECK.y - 1 && !(z > LOCK.bench.z && Math.abs(x) < (z > LOCK.z1 ? STAIR.half + 0.02 : LOCK.half + 0.3));

  BL.cleanroomModels = { LAYOUT, INK, FONT, SERIF, STEP, GATES, setGate, furnish, floorOf, supportAt, clearAt, walkable, cleanSide, RING, ringNear, ringSide, ringAt, BLINDS, sight, totemAt, TOTEM,
    shell, deck, stair, airlock, lockDoor, lockLamp, archRing, copyRoom, meadow, lobby, floorMarks, MARK, AISLES, hatch, totem, totemFace, slab, flat, up, down, faceX, faceZ, quad };
})();
