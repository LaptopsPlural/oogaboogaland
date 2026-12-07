// Ember Den's bridge to the chapel's island, laid out by `BL.pokerCrossing`. A white marble deck on the walkway's level
// leaves the bar end's terrace through its balustrade's gap, runs out over the pool, past its far edge and on over open
// space to the island's rim; the walkway's own balustrade (`pokerGlazing.balustrade`) follows it out on darker kerbs
// either side, standing on the gap's newels' line. Over the water marble piers carry it down to the pool's bed, the
// last short of the water's edge (`WATER_EDGE_Z`); from that last bent on, a shallow timber truss runs along under each
// kerb, so the deck over space reads as a built span and not a plank in the air (the island's roots cradle it). Low
// lanterns stand at the newels' inner feet, as many as the first 45 m bridge carried, spread along the longer deck:
// their flames are the only glowing faces, apart (one geometry), and light nothing, since the hall's point lights are
// all spoken for. Outdoors under the moon alone, like the walkway: moonlit, and no shadow.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene, K = BL.pokerMarble, G = BL.pokerGlazing, C = BL.pokerCrossing;
  const SPAN = C.SPAN, SEGMENTS = Math.round(C.LENGTH / SPAN);
  // The balustrade's line, on the gap's newels; the walk keeps to the deck's HALF inside the kerbs.
  const EDGE = G.BRIDGE_HALF, KERB = EDGE + 0.1;
  // The first slab tucks its bevel under the walkway's gold nosing, so its top meets the nosing's outer face flush.
  const START = -(G.TERRACE.endOut - 0.015), UNDER = G.TERRACE.under, FLAME = "#ffd27a", BRONZE = "#5a4630";
  const box = (w, h, d, color, x, y, z, emissive = 0) => M.box({ w, h, d, color, emissive, offset: { x, y, z } });
  const cache = M.scopedMap();
  const once = (key, make) => { if (cache.has(key)) return cache.get(key); const g = make(); cache.set(key, g); return g; };
  // Where the lanterns stand: LANTERN_PAIRS pairs (the 45 m bridge's count, one at each of its eight inner newels a
  // side), one pair at every LANTERN_EVERY-th newel out from the walkway's; the landing's newels stand in the parapet's gap.
  const LANTERN_PAIRS = 8, LANTERN_EVERY = Math.floor((SEGMENTS - 1) / LANTERN_PAIRS);
  const LANTERNS = Object.freeze(Array.from({ length: LANTERN_PAIRS * 2 }, (_, i) => {
    const s = i & 1 ? 1 : -1, k = ((i >> 1) + 1) * LANTERN_EVERY;
    return Object.freeze({ x: C.X + s * (EDGE - 0.16), z: C.HEAD_Z - k * SPAN });
  }));
  // The deck in two parts, split at the fog bank's front face (`BANK.z1`, a span boundary): `far` false the part out
  // of the bank, true the part inside it, which is drawn only once the view stands in the bank's fog.
  const SPLIT = C.BANK.z1, NEAR_BAYS = Math.round((C.HEAD_Z - SPLIT) / SPAN);
  // The bents' lines: every other span over the water, each wholly short of the water's edge (a bent is 0.8 m deep).
  const PIERS = Object.freeze(Array.from({ length: SEGMENTS }, (_, k) => k).filter(k => k >= 2 && !(k & 1) && C.HEAD_Z - k * SPAN - 0.4 > C.WATER_EDGE_Z)
    .map(k => C.HEAD_Z - k * SPAN));
  // The truss under the kerbs, from the last bent to the landing: its chords' outer faces, its bottom at about a metre
  // under the deck's top, and the first span it carries. TRUSS_Y is the lowest anything on the deck reaches over space.
  const TRUSS_Y = C.DECK_Y - 1, TRUSS_TOP = C.DECK_Y - 0.36, TRUSS_FROM = Math.round((C.HEAD_Z - PIERS[PIERS.length - 1]) / SPAN), TIMBER = BRONZE;
  const body = (lite, far) => once("body:" + lite + ":" + far, () => {
    const parts = [], y = C.DECK_Y, h = y - UNDER;
    for (let k = far ? NEAR_BAYS : 0; k < (far ? SEGMENTS : NEAR_BAYS); k++) {
      const z0 = k ? C.HEAD_Z - k * SPAN : START, z1 = C.HEAD_Z - (k + 1) * SPAN, d = z0 - z1, z = (z0 + z1) / 2;
      parts.push(K.slab({ w: 2 * C.HALF, h, d, seed: 83 + k, veins: 5, on: "top", offset: { x: C.X, y: y - h / 2, z } }));
      for (const s of [-1, 1]) parts.push(K.slab({ w: KERB - C.HALF, h, d, seed: 97 + k, color: K.SHADE, veins: 2, on: "top", offset: { x: C.X + s * (C.HALF + KERB) / 2, y: y - h / 2, z } }));
    }
    const from = far ? SPLIT : START, to = far ? C.LAND_Z : SPLIT, len = from - to, mid = (from + to) / 2;
    for (const s of [-1, 1]) parts.push(box(0.05, 0.1, len, K.GOLD, C.X + s * (KERB + 0.02), y - 0.05, mid));
    // The walkway's newels stand at the head already: the first bay runs without, the rest with newels at both ends
    // (the split's newel stands in both parts, in the same place).
    for (const s of [-1, 1]) {
      if (far) G.balustrade(parts, lite, true, C.X + s * EDGE, SPLIT, C.LAND_Z, SEGMENTS - NEAR_BAYS, true);
      else {
        G.balustrade(parts, lite, true, C.X + s * EDGE, C.HEAD_Z, C.HEAD_Z - SPAN, 1, false);
        G.balustrade(parts, lite, true, C.X + s * EDGE, C.HEAD_Z - SPAN, SPLIT, NEAR_BAYS - 1, true);
      }
    }
    // A bent on each of PIERS' lines (over the water, so all in the near part): two square piers under the kerbs from
    // the pool's bed to a capping beam under the deck.
    const bed = BL.pokerAquarium.BED, tall = UNDER - 0.3 - bed;
    for (const z of far ? [] : PIERS) {
      parts.push(box(2 * KERB + 0.4, 0.3, 0.8, K.SHADE, C.X, UNDER - 0.15, z));
      for (const s of [-1, 1]) parts.push(box(0.6, tall, 0.6, K.SHADE, C.X + s * (EDGE - 0.05), bed + tall / 2, z),
        box(0.7, 0.06, 0.7, K.GOLD, C.X + s * (EDGE - 0.05), UNDER - 0.33, z));
    }
    // From the last bent on, a girder a span along each kerb's outer face, the top chord beside the slab and the bottom
    // chord under it, posts at the quarters and braces between them (posts at the halves alone on the lite set), and a
    // floor beam across under the deck at each span's end.
    const gx = KERB + 0.06, chord = 0.12, post = TRUSS_TOP - TRUSS_Y - 2 * chord, postY = (TRUSS_TOP + TRUSS_Y) / 2;
    const panels = lite ? 2 : 4, panel = SPAN / panels, brace = Math.hypot(panel, post), lean = Math.atan2(post, panel);
    for (let k = Math.max(TRUSS_FROM, far ? NEAR_BAYS : 0); k < (far ? SEGMENTS : NEAR_BAYS); k++) {
      const z0 = C.HEAD_Z - k * SPAN, zm = z0 - SPAN / 2;
      parts.push(box(2 * gx + chord, UNDER - TRUSS_Y - chord, 0.2, TIMBER, C.X, (UNDER + TRUSS_Y + chord) / 2, k + 1 === SEGMENTS ? z0 - SPAN + 0.1 : z0 - SPAN));
      for (const s of [-1, 1]) {
        const x = C.X + s * gx;
        parts.push(box(chord, chord, SPAN, TIMBER, x, TRUSS_TOP - chord / 2, zm), box(chord, chord, SPAN, TIMBER, x, TRUSS_Y + chord / 2, zm));
        for (let j = 0; j < panels; j++) {
          const zp = z0 - j * panel;
          parts.push(box(0.1, post, 0.1, TIMBER, x, postY, zp));
          if (!lite) parts.push(M.moved(M.turnedX(box(0.07, 0.07, brace, TIMBER, 0, 0, 0), j & 1 ? lean : -lean), x, postY, zp - panel / 2));
        }
        if (k + 1 === SEGMENTS) parts.push(box(0.1, post, 0.1, TIMBER, x, postY, C.LAND_Z + 0.05));
      }
    }
    const stone = G.moonlit(M.merge(...parts));
    // The lanterns' cages: a bronze foot, four posts (two on the lite set) and a pointed cap. Not moonlit: the flame alone glows.
    const cages = [];
    for (const p of LANTERNS) {
      if (p.z <= SPLIT !== far) continue;
      cages.push(box(0.16, 0.03, 0.16, BRONZE, p.x, y + 0.015, p.z));
      for (const [dx, dz] of lite ? [[-1, -1], [1, 1]] : [[-1, -1], [1, -1], [1, 1], [-1, 1]]) cages.push(box(0.014, 0.2, 0.014, BRONZE, p.x + dx * 0.065, y + 0.13, p.z + dz * 0.065));
      cages.push(M.moved(M.lathe({ segments: 4, color: BRONZE, profile: [[0, 0], [0.105, 0], [0.11, 0.02], [0, 0.11]] }), p.x, y + 0.23, p.z));
    }
    const g = M.merge(stone, ...cages);
    g.castShadow = false;
    return K.staticMesh(g);
  });
  const flame = () => once("flame", () => {
    const g = M.lathe({ segments: 6, color: FLAME, emissive: 1, profile: [[0, 0], [0.028, 0.035], [0, 0.1]] });
    g.fogPierce = 1; g.castShadow = false;
    return g;
  });
  // `root` holds the deck, rails, piers and cages as two nodes and a node a flame; `far` is the group of the part inside
  // the fog bank (its stone and flames), for the scene to show only from inside the bank; `lanterns` are the flame
  // nodes, in LANTERNS' order, for a later dimming or flicker.
  // Canvas 2D sorts faces by their centres, and the pool's cells under the deck run 9 m deep: on the lite set the
  // bridge sorts LITE_BIAS nearer, so the water it stands over cannot paint across it (and the scene sorts the Ooga walking
  // it as much nearer with it, or the slab under its feet paints over its legs).
  const LITE_BIAS = 3;
  const bridge = lite => {
    const root = S.createNode(), far = S.createNode(), lanterns = [], bias = lite ? -LITE_BIAS : 0;
    for (const inside of [false, true]) {
      const stone = S.createNode({ geometry: body(lite, inside) });
      stone.glow = 1; stone.depthBias = bias; S.addChild(inside ? far : root, stone);
    }
    S.addChild(root, far);
    for (const p of LANTERNS) {
      const n = S.createNode({ geometry: flame(), position: { x: p.x, y: C.DECK_Y + 0.06, z: p.z } });
      n.glow = 1; n.depthBias = bias; S.addChild(p.z <= SPLIT ? far : root, n); lanterns.push(n);
    }
    return { root, far, lanterns };
  };

  // The fog bank over the far bridge and the island (`pokerCrossing.BANK`): from the hall only a standing mass of fog
  // past the water's edge shows, from high over the deck down past the island's hanging roots, the bridge running into
  // it and the chapel's light inside. Three parts, each one draw:
  // - sheets: soft fog pictures stood upright in layers through the bank, denser at its front, along its sides and at
  //   its front corners, feathered at their edges and tops, in FOG_RGB. One batch on one quad; they drift slowly side
  //   to side, and fade out within NEAR of the eye, so a walker inside meets the scene's own fog, not quads.
  // - beams: long additive wedges of warm light, six from the rose's height on the chapel's front and four from its
  //   doorway, fanning out toward the bridge head and fading out before the bank's front face. Each beam is two
  //   panels crossed along its axis, so it reads from any side. WebGL only.
  // - glow: a soft warm disc just inside the front face on the line from the eye to the rose window, turned to the eye.
  // Canvas 2D (`lite`) draws four flat fog shapes stacked through the front instead of the sheets, no beams, and the
  // glow as three stacked discs. Nothing here casts a shadow, is picked or lights anything.
  const FOG = "#3d4552", FOG_RGB = Object.freeze(BL.math.hexToRgb(FOG)), LIGHT = "#ffd69a";
  const B = C.BANK, BX = C.X, NEAR = Object.freeze({ from: 3, to: 12 }), FLOATS = 20;
  // A sheet: x, z, yaw (0 faces the hall, +z), width, height (a share of TALL over the deck's level, so the bank swells
  // to its middle and falls away to its sides, plus DROP under it), drift amplitude (m), period (s), phase. Every
  // bottom stands at SKIRT, a metre under the bank's bottom, so nothing on or under the island (its roots hang to about
  // 95 m under the deck) shows beneath the bank. No sheet may stand behind the chapel from any vantage the bank serves: the chapel's
  // depth would cut its outline into that sheet. The sheets across the bridge stand short of its front for that; the
  // side sheets beside it are covered by the near layers' transmittance. The first 8 are the low tier's, 16 medium, 28 high.
  const F = B.z1, E = B.x1, W = B.x0, Q = Math.PI / 4, H = Math.PI / 2, TALL = B.top + 2, SKIRT = B.bottom - 1, DROP = -1 - SKIRT;
  // The side sheets' depths, from the crossing's lines: beside the chapel's front, the forecourt, the far bridge and the bank's back.
  const FZ = C.FRONT_Z, LZ = C.LAND_Z, BZ = C.BACK_Z, RZ = B.z0;
  const SHEETS = Object.freeze([
    [BX - 17, F - 1.2, 0, 46, 0.93, 2.4, 97, 0.3], [BX + 17, F - 1.6, 0, 46, 0.9, 2.1, 113, 2.1],
    [BX, F - 6, 0, 58, 1, 1.8, 131, 4.0], [BX - 14, F - 12, 0, 46, 0.97, 2.6, 89, 1.2], [BX + 14, F - 13, 0, 46, 1, 2.2, 104, 5.1],
    [E - 2, FZ + 0.4, H, 84, 0.95, 2.8, 121, 0.7], [W + 2, FZ + 0.4, -H, 84, 0.95, 2.8, 127, 3.3], [E - 7, FZ - 1.6, H, 78, 1, 2.4, 109, 5.6],
    [BX - 32, F - 3.5, 0, 30, 0.72, 1.9, 83, 1.9], [BX + 32, F - 3.8, 0, 30, 0.75, 1.7, 92, 4.4], [BX, F - 9, 0, 34, 0.98, 2.3, 117, 0.9],
    [BX, F - 21, 0, 60, 1, 1.6, 141, 2.7], [E - 7, BZ + 7.6, H, 44, 0.82, 2.4, 99, 2.4], [W + 7, LZ + 7.4, -H, 44, 0.88, 2.4, 103, 1.5],
    [E - 6, F - 5, Q, 30, 0.78, 1.5, 88, 3.8], [W + 6, F - 5, -Q, 30, 0.78, 1.5, 94, 0.2],
    [BX - 24, F - 16, 0, 34, 0.95, 2.0, 96, 3.1], [BX + 24, F - 17, 0, 34, 0.97, 2.2, 108, 0.6], [BX, F - 27, 0, 50, 1, 1.4, 137, 4.7],
    [E - 1, LZ + 23.4, H, 30, 0.74, 1.8, 86, 2.9], [E - 1, RZ + 11.6, H, 30, 0.7, 1.8, 91, 5.3], [W + 1, LZ + 23.4, -H, 30, 0.74, 1.8, 98, 1.0],
    [W + 7, BZ + 7.6, -H, 44, 0.82, 2.4, 112, 4.1], [W + 1, RZ + 11.6, -H, 30, 0.7, 1.8, 101, 2.2],
    [E - 12, F - 10, Q, 32, 0.9, 1.6, 115, 0.4], [W + 12, F - 10, -Q, 32, 0.9, 1.6, 119, 3.6],
    [BX - 10, F - 29, 0, 44, 0.95, 1.5, 128, 1.7], [BX + 10, F - 31, 0, 44, 0.97, 1.5, 133, 5.9]
  ].map(r => Object.freeze([r[0], r[1], r[2], r[3], r[4] * TALL + DROP, r[5], r[6], r[7]])));
  const COUNTS = Object.freeze({ high: 28, medium: 16, low: 8 }), BACK = 14;
  // The four Canvas 2D shapes, front to back: z, width, height over the deck's level (each also reaches DROP under it), opacity.
  const SHAPES = Object.freeze([[F - 1, 78, 33, 0.55], [F - 6, 76, 35, 0.6], [F - 13, 74, 36, 0.7], [F - 22, 72, 37, 0.9]].map(Object.freeze));
  // The beams: from (x, y, z) to (x, y, z), and the width at the far end. Their far ends stop short of the
  // bank's front face. The rose window itself looks out of the hearth end, away from the bridge; the beams start on
  // the line of its height and middle at the chapel's front end, whose glass the light comes through.
  const ROSE_Y = 20.66, DOOR_Y = 2.6, BEAM_END = F - 2, FRONT = C.FRONT_Z + 0.6;
  const BEAMS = Object.freeze([
    ...[[-15, 6.5], [-9, 9.5], [-3, 11.5], [3, 11.5], [9, 9.5], [15, 6.5]].map(([dx, y], i) =>
      [BX + (i - 2.5) * 2.6, ROSE_Y + (i === 2 || i === 3 ? 1.5 : i === 1 || i === 4 ? 0.4 : -1.2), FRONT, BX + dx, y, BEAM_END, 6]),
    ...[[-7, 0.9], [-2.5, 1.4], [2.5, 1.4], [7, 0.9]].map(([dx, y], i) =>
      [BX + (i - 1.5) * 1.1, DOOR_Y, FRONT, BX + dx, y, BEAM_END, 3.6])
  ].map(Object.freeze));
  // The glow stands GLOW.z in, where the line from the eye to the rose window (on the hearth end, high in its gable)
  // crosses: so from every vantage it lies over where the rose would be seen, were the fog not there.
  const ROSE = Object.freeze({ x: BX, y: ROSE_Y, z: C.BACK_Z - 2.02 });
  const GLOW = Object.freeze({ z: F - 7, size: 30, opacity: 1 });
  const smooth = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  // Pictures as ImageData, made the first time the renderer asks: uploaded exactly as written, so a pixel's colour
  // stays the fog's however faint its alpha (a canvas's premultiplied black would ring the soft edges dark).
  const picture = (w, h, paint) => {
    const image = new ImageData(w, h), d = image.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) paint(d, (y * w + x) * 4, (x + 0.5) / w, 1 - (y + 0.5) / h);
    return image;
  };
  // A sheet: its upper UPPER of the height (its share over the deck's level on the tallest sheet) dense to 70%, its top
  // a heap of round billows feathering out above that, a faint moonlit lift toward the top; the DROP under it dense
  // through. Its sides feathered over their outer sixth, and soft puffs of more and less density through it all (two
  // seeded scatters, the lower one kept off the upper picture). Billows are round in the metres of a typical sheet
  // (about 5 wide to 4 high over the deck). Crests only matter over 70% of the upper picture, where `top` can fall below 1.
  const UPPER = TALL / (TALL + DROP);
  const sheetImage = () => once("fog:sheet", () => {
    const random = BL.math.mulberry32(5021), puffs = [], crests = [], low = BL.math.mulberry32(5023), deep = [];
    for (let i = 0; i < 40; i++) puffs.push([random(), random() * 0.9, 0.06 + 0.12 * random(), random() < 0.5 ? -1 : 1]);
    for (let i = 0; i < 34; i++) crests.push([0.08 + 0.84 * random(), 0.68 + 0.24 * random(), 0.05 + 0.08 * random()]);
    for (let i = 0; i < 24; i++) deep.push([low(), (1 - UPPER) * low(), 0.06 + 0.12 * low(), low() < 0.5 ? -1 : 1]);
    return picture(256, Math.round(160 / UPPER), (d, o, u, w) => {
      const v = (w - 1 + UPPER) / UPPER;
      let crest = 0, billow = 0;
      if (v > 0.7) for (const [cu, cv, r] of crests) { const du = (u - cu) / (0.8 * r), dv = (v - cv) / r; crest = Math.max(crest, Math.exp(-2 * (du * du + dv * dv))); }
      if (v > -1) for (const [pu, pv, r, sign] of puffs) { const du = (u - pu) / r, dv = (v - pv) / (r * 1.6); billow += sign * Math.exp(-du * du - dv * dv); }
      if (v < 1) for (const [pu, pw, r, sign] of deep) { const du = (u - pu) / r, dw = (w - pw) / (r * 1.6 * UPPER); billow += sign * Math.exp(-du * du - dw * dw); }
      const top = Math.min(1, 1 - smooth(v, 0.7, 0.9) + crest), side = smooth(u, 0, 0.15) * smooth(1 - u, 0, 0.15);
      const lift = (0.82 + 0.34 * Math.max(0, v)) * (0.95 + 0.08 * billow), dense = Math.min(1, Math.max(0.9, 0.98 + 0.1 * billow));
      d[o] = Math.min(255, FOG_RGB[0] * lift); d[o + 1] = Math.min(255, FOG_RGB[1] * lift); d[o + 2] = Math.min(255, FOG_RGB[2] * lift);
      d[o + 3] = Math.round(255 * 0.96 * top * side * dense);
    });
  });
  // A beam along u from its source (u 0) to its end: a wedge widening from 30% of the panel's width, soft across,
  // faint where it leaves the glass, fullest near halfway out and dying away toward its end.
  const beamImage = () => once("fog:beam", () => picture(128, 64, (d, o, u, v) => {
    const rgb = BL.math.hexToRgb(LIGHT), half = 0.15 + 0.35 * u, across = Math.abs(v - 0.5) / half;
    const a = across >= 1 ? 0 : (1 - across * across) ** 2 * smooth(u, 0.05, 0.45) * (1 - smooth(u, 0.45, 1));
    d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = Math.round(255 * 0.2 * a);
  }));
  const glowImage = () => once("fog:glow-image", () => picture(64, 64, (d, o, u, v) => {
    const rgb = BL.math.hexToRgb(LIGHT), r = Math.hypot(u - 0.5, v - 0.5) * 2;
    d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = Math.round(255 * 0.26 * Math.exp(-3 * r * r) * (1 - smooth(r, 0.75, 1)));
  }));
  const panel = (key, image, blend, bright) => once(key, () => {
    const g = BL.pokerTimelineGlass.hazePanel(1, 1);
    g.castShadow = false;
    g.imageSurface = { rect: [-0.5, -0.5, 1, 1], blend, cutout: true, soft: true, bright, fallback: image };
    return g;
  });
  const sheetGeometry = () => panel("fog:sheets", sheetImage, "alpha", 0);
  const lit = g => { g.fogPierce = 1; g.fogKeep = true; return g; };
  const beamGeometry = () => lit(panel("fog:beams", beamImage, "add", 0.35));
  const glowGeometry = () => lit(panel("fog:glow", glowImage, "add", 0.2));
  // Canvas 2D: a flat fog-coloured shape a unit wide, in metres up from the world's y 0: its top in lumps rising h over
  // the deck's level (y -1), and under that a skirt the full width down to SKIRT, in a column of faces a lump's width
  // (so the depth sort meets faces of a lump's size, not one sheet the height of the bank); and a flat warm disc.
  const shapeGeometry = h => once("fog:shape:" + h, () => {
    const g = M.geometry(), N = 16, bottom = [], foot = [], top = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = u - 0.5, lump = 0.06 * Math.sin(u * 19 + 1.3) + 0.04 * Math.sin(u * 41 + 0.4);
      const edge = Math.sin(Math.PI * u) ** 0.35;
      bottom.push(M.pushVert(g, x, SKIRT, 0));
      foot.push(M.pushVert(g, x, -1, 0));
      top.push(M.pushVert(g, x, -1 + h * edge * (0.92 + lump), 0));
    }
    for (let i = 0; i < N; i++) M.face(g, [bottom[i], bottom[i + 1], foot[i + 1], foot[i]], FOG_RGB, { emissive: 1 }), M.face(g, [foot[i], foot[i + 1], top[i + 1], top[i]], FOG_RGB, { emissive: 1 });
    g.twoSided = true; g.castShadow = false; g.fogPierce = 1;
    return g;
  });
  const discGeometry = () => once("fog:disc", () => {
    const g = M.geometry(), c = M.pushVert(g, 0, 0, 0), rim = [], rgb = BL.math.hexToRgb(LIGHT);
    for (let i = 0; i < 20; i++) rim.push(M.pushVert(g, 0.5 * Math.cos(i * Math.PI / 10), 0.5 * Math.sin(i * Math.PI / 10), 0));
    for (let i = 0; i < 20; i++) M.face(g, [c, rim[i], rim[(i + 1) % 20]], rgb, { emissive: 1 });
    g.twoSided = true; g.castShadow = false; g.fogPierce = 1; g.fogKeep = true;
    return g;
  });
  // The distance from the eye to a w by h rectangle centred at (x, y, z), its face turned by yaw; `RECT.facing` keeps
  // how squarely the eye sees its nearest point (1 straight in front, 0 edge on).
  const RECT = { facing: 0 };
  const toRect = (eye, x, y, z, yaw, w, h) => {
    const dx = eye.x - x, dy = eye.y - y, dz = eye.z - z, c = Math.cos(yaw), s = Math.sin(yaw);
    const u = dx * c - dz * s, n = dx * s + dz * c, hu = Math.abs(w) / 2, hv = h / 2;
    const ou = u > hu ? u - hu : u < -hu ? u + hu : 0, ov = dy > hv ? dy - hv : dy < -hv ? dy + hv : 0;
    const l = Math.sqrt(ou * ou + ov * ov + n * n);
    RECT.facing = l > 1e-6 ? Math.abs(n) / l : 1;
    return l;
  };
  // The distance from the eye to the segment a-b.
  const toSegment = (eye, ax, ay, az, bx, by, bz) => {
    const vx = bx - ax, vy = by - ay, vz = bz - az, wx = eye.x - ax, wy = eye.y - ay, wz = eye.z - az;
    const t = Math.min(1, Math.max(0, (wx * vx + wy * vy + wz * vz) / (vx * vx + vy * vy + vz * vz)));
    return Math.hypot(wx - vx * t, wy - vy * t, wz - vz * t);
  };
  // Writes a batch slot: the turn yaw, the scale (w, h, 1) and the centre, into the matrix a slot carries, plus its
  // glow 1 and its opacity (the renderer's per-slot `-1 - opacity`).
  const writeUpright = (d, o, x, y, z, yaw, w, h, opacity) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    d[o] = c * w; d[o + 1] = 0; d[o + 2] = -s * w; d[o + 3] = 0;
    d[o + 4] = 0; d[o + 5] = h; d[o + 6] = 0; d[o + 7] = 0;
    d[o + 8] = s; d[o + 9] = 0; d[o + 10] = c; d[o + 11] = 0;
    d[o + 12] = x; d[o + 13] = y; d[o + 14] = z; d[o + 15] = 1;
    d[o + 16] = 1; d[o + 17] = 0; d[o + 18] = -1 - opacity; d[o + 19] = 0;
  };
  // `tier` is the renderer's quality ("high", "medium" or "low"); `lite` Canvas 2D. `update(elapsed, eye, sheets,
  // beams, calm, back)` runs each frame the bank is shown: `elapsed` the scene's clock (s), `eye` the camera's position,
  // `sheets` and `beams` the strengths 0 to 1 (`pokerCrossing.veil`'s), `calm` reduced motion, which holds the drift,
  // `back` 0 to 1 the front layers (the sheets facing the hall within `BACK` of the front face, every Canvas 2D shape)
  // held at least that strong once the hall is hidden behind them, so from the island the bridge runs back into fog.
  const bank = (tier, lite) => {
    const root = S.createNode({ sightHidden: true }), count = lite ? 0 : COUNTS[tier] || COUNTS.low;
    let sheets = null, beams = null, last = 0, clock = 0;
    const shapes = [], discs = [];
    let glow = null;
    if (lite) {
      for (const [z, w, h] of SHAPES) {
        const n = S.createNode({ geometry: shapeGeometry(h), position: { x: BX, y: 0, z }, scale: { x: w, y: 1, z: 1 }, sightHidden: true });
        n.glow = 1; n.smokeOpacity = 1; S.addChild(root, n); shapes.push(n);
      }
      for (const k of [1, 0.66, 0.4]) {
        const n = S.createNode({ geometry: discGeometry(), position: { x: ROSE.x, y: ROSE.y, z: GLOW.z }, scale: { x: GLOW.size * k, y: GLOW.size * k, z: 1 }, sightHidden: true });
        n.glow = 1; n.smokeOpacity = 1; S.addChild(root, n); discs.push(n);
      }
    } else {
      sheets = S.createNode({ geometry: sheetGeometry(), instanceData: new Float32Array(count * FLOATS), instanceCount: count, instanceVersion: 0,
        fixedInstanceCapacity: true, sightHidden: true });
      beams = S.createNode({ geometry: beamGeometry(), instanceData: new Float32Array(BEAMS.length * 2 * FLOATS), instanceCount: BEAMS.length * 2,
        instanceVersion: 0, fixedInstanceCapacity: true, sightHidden: true });
      glow = S.createNode({ geometry: glowGeometry(), position: { x: ROSE.x, y: ROSE.y, z: GLOW.z }, scale: { x: GLOW.size, y: GLOW.size, z: 1 }, sightHidden: true });
      glow.glow = 1; glow.smokeOpacity = 1;
      // Sheets first: the lights add over the fog they shine through.
      S.addChild(root, sheets, glow, beams);
    }
    // Each beam's axis, crossing axes and length, fixed: only the opacity moves.
    const beamAxes = new Float32Array(BEAMS.length * 9);
    BEAMS.forEach(([ax, ay, az, bx, by, bz], i) => {
      const vx = bx - ax, vy = by - ay, vz = bz - az, l = Math.hypot(vx, vy, vz), dx = vx / l, dy = vy / l, dz = vz / l;
      // Across: level and square to the beam; up: square to both. The crossed panels lie 45 degrees either side.
      const hl = Math.hypot(dx, dz), sx = dz / hl, sz = -dx / hl;
      const ux = dy * sz, uy = dz * sx - dx * sz, uz = -dy * sx;
      beamAxes.set([dx, dy, dz, sx, 0, sz, ux, uy, uz], i * 9);
    });
    const writeBeams = (eye, strength) => {
      const d = beams.instanceData;
      for (let i = 0; i < BEAMS.length; i++) {
        const b = BEAMS[i], ax = b[0], ay = b[1], az = b[2], bx = b[3], by = b[4], bz = b[5], wide = b[6], a = i * 9, l = Math.hypot(bx - ax, by - ay, bz - az);
        const opacity = strength * smooth(toSegment(eye, ax, ay, az, bx, by, bz), 1.5, 6);
        for (let k = 0; k < 2; k++) {
          const o = (i * 2 + k) * FLOATS, sign = k ? -1 : 1, r = Math.SQRT1_2;
          // Across this panel: across and up, turned 45 degrees about the axis; its normal the other way round.
          const cx = r * (beamAxes[a + 3] + sign * beamAxes[a + 6]), cy = r * sign * beamAxes[a + 7], cz = r * (beamAxes[a + 5] + sign * beamAxes[a + 8]);
          const nx = r * (beamAxes[a + 6] - sign * beamAxes[a + 3]), ny = r * beamAxes[a + 7], nz = r * (beamAxes[a + 8] - sign * beamAxes[a + 5]);
          d[o] = beamAxes[a] * l; d[o + 1] = beamAxes[a + 1] * l; d[o + 2] = beamAxes[a + 2] * l; d[o + 3] = 0;
          d[o + 4] = cx * wide; d[o + 5] = cy * wide; d[o + 6] = cz * wide; d[o + 7] = 0;
          d[o + 8] = nx; d[o + 9] = ny; d[o + 10] = nz; d[o + 11] = 0;
          d[o + 12] = (ax + bx) / 2; d[o + 13] = (ay + by) / 2; d[o + 14] = (az + bz) / 2; d[o + 15] = 1;
          d[o + 16] = 1; d[o + 17] = 0; d[o + 18] = -1 - opacity; d[o + 19] = 0;
        }
      }
      beams.instanceVersion++;
    };
    const update = (elapsed, eye, strength, light, calm, back = 0) => {
      // The drift's own clock, held while calm; a restarted scene clock never runs it back.
      const dt = elapsed - last; last = elapsed;
      if (!calm && dt > 0) clock += Math.min(dt, 0.25);
      if (lite) {
        for (let i = 0; i < shapes.length; i++) {
          const n = shapes[i], p = SHAPES[i], z = p[0], w = p[1], h = p[2], x = BX + 1.6 * Math.sin(clock * 6.2832 / (90 + 17 * i) + i * 1.7);
          n.position.x = x;
          n.smokeOpacity = Math.max(strength, back) * p[3] * smooth(toRect(eye, x, SKIRT + (h + DROP) / 2, z, 0, w, h + DROP), NEAR.from, NEAR.to);
          n.visible = n.smokeOpacity > 0.002;
        }
      } else {
        const d = sheets.instanceData;
        for (let i = 0; i < count; i++) {
          const p = SHEETS[i], x = p[0], z = p[1], yaw = p[2], w = p[3], h = p[4], period = p[6], phase = p[7];
          const swing = p[5] * Math.sin(clock * 6.2832 / period + phase);
          const sx = x + swing * Math.cos(yaw), sz = z - swing * Math.sin(yaw), y = SKIRT + h / 2 + 0.3 * Math.sin(clock * 6.2832 / (period * 1.3) + phase * 2);
          // Seen edge on, a sheet would show as a streak: it fades as the eye comes round past its nearest edge.
          const near = smooth(toRect(eye, sx, y, sz, yaw, w, h), NEAR.from, NEAR.to);
          const opacity = (yaw === 0 && z >= F - BACK ? Math.max(strength, back) : strength) * smooth(RECT.facing, 0.08, 0.4) * near;
          // Every other sheet mirrored, so neighbours do not repeat the picture.
          writeUpright(d, i * FLOATS, sx, y, sz, yaw, i & 1 ? -w : w, h, opacity);
        }
        sheets.instanceVersion++;
        sheets.visible = Math.max(strength, back) > 0.002;
        beams.visible = light > 0.002;
        if (beams.visible) writeBeams(eye, light);
      }
      // On the rose's bearing, for an eye in front of the glow's plane; from inside the bank it stays where it was.
      const k = eye.z > GLOW.z + 1 ? (eye.z - GLOW.z) / (eye.z - ROSE.z) : -1;
      const gx = k < 0 ? -1 : eye.x + (ROSE.x - eye.x) * k, gy = k < 0 ? -1 : eye.y + (ROSE.y - eye.y) * k, turn = Math.atan2(eye.x - gx, eye.z - GLOW.z);
      if (glow) {
        glow.smokeOpacity = strength * GLOW.opacity; glow.visible = glow.smokeOpacity > 0.002;
        if (k >= 0) { glow.position.x = gx; glow.position.y = gy; glow.rotation.y = turn; }
      }
      for (let i = 0; i < discs.length; i++) {
        const n = discs[i];
        n.smokeOpacity = 0.22 * strength; n.visible = n.smokeOpacity > 0.002;
        if (k >= 0) { n.position.x = gx; n.position.y = gy; n.rotation.y = turn; }
      }
    };
    const dispose = () => {
      if (root.parent) S.removeChild(root.parent, root);
      for (const n of root.children.slice()) S.removeChild(root, n);
      shapes.length = discs.length = 0; sheets = beams = glow = null;
    };
    return { root, update, dispose };
  };
  BL.pokerCrossingModels = Object.freeze({ SPAN, EDGE, LANTERNS, PIERS, TRUSS_Y, LITE_BIAS, bridge, FOG, FOG_RGB, SHEETS, SHAPES, SKIRT, COUNTS, bank });
})();
