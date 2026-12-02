// One bounded vector deck for the HUD and both 3D renderers. The HUD can use
// system-font ranks; no downloads or per-frame painting. Every back is identical.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, NS = "http://www.w3.org/2000/svg";
  const PAPER = "#fffdf6", RED = "#b72e3c", INK = "#202c36", GOLD = "#c6993e", BLUE = "#294e68";
  // The Bananas tab's pixel banana (native-icons.js, loaded before this), its parts as [colour, path of unit rects].
  const BANANA = BL.nativeIcons.ICONS.bananas[3], BANANA_CELL = 2.1, BANANA_AT = [-3.7, 4.0];
  const designs = new Array(53), meshes = new Array(53);
  const GLYPHS = {
    "2": [[[0, 2], [1, 0], [6, 0], [8, 2], [8, 4], [0, 12], [8, 12]]],
    "3": [[[0, 0], [7, 0], [8, 2], [8, 4], [6, 6], [3, 6]], [[6, 6], [8, 8], [8, 10], [6, 12], [0, 12]]],
    "4": [[[6, 12], [6, 0], [0, 8], [8, 8]]],
    "5": [[[8, 0], [0, 0], [0, 6], [6, 6], [8, 8], [8, 10], [6, 12], [0, 12]]],
    "6": [[[8, 0], [3, 0], [0, 3], [0, 10], [2, 12], [6, 12], [8, 10], [8, 7], [6, 5], [0, 5]]],
    "7": [[[0, 0], [8, 0], [2, 12]]],
    "8": [[[2, 0], [6, 0], [8, 2], [8, 4], [6, 6], [2, 6], [0, 4], [0, 2], [2, 0]], [[2, 6], [0, 8], [0, 10], [2, 12], [6, 12], [8, 10], [8, 8], [6, 6]]],
    "9": [[[8, 7], [2, 7], [0, 5], [0, 2], [2, 0], [6, 0], [8, 2], [8, 9], [5, 12], [0, 12]]],
    "1": [[[1, 3], [4, 0], [4, 12]], [[1, 12], [7, 12]]],
    "0": [[[2, 0], [6, 0], [8, 2], [8, 10], [6, 12], [2, 12], [0, 10], [0, 2], [2, 0]]],
    J: [[[1, 0], [8, 0]], [[6, 0], [6, 9], [4, 12], [1, 12], [0, 9]]],
    Q: [[[2, 0], [6, 0], [8, 2], [8, 9], [6, 11], [2, 11], [0, 9], [0, 2], [2, 0]], [[4, 8], [9, 13]]],
    K: [[[0, 0], [0, 12]], [[8, 0], [0, 7], [8, 12]]],
    A: [[[0, 12], [4, 0], [8, 12]], [[2, 7], [6, 7]]]
  };
  const design = c => {
    const key = c === null ? 52 : c;
    if (designs[key]) return designs[key];
    const shapes = [];
    const poly = (points, color) => shapes.push({ points, color });
    const rect = (x, y, w, h, color) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], color);
    // A band t wide just inside a rectangle's edge, as four strips that never overlap one another, so a border and the
    // panel inside it lie side by side rather than one painted over the other (each overlap costs the mesh a layer).
    const frame = (x, y, w, h, t, color) => { rect(x, y, w, t, color); rect(x, y + h - t, w, t, color); rect(x, y + t, t, h - 2 * t, color); rect(x + w - t, y + t, t, h - 2 * t, color); };
    const oval = (x, y, rx, ry, color) => poly(Array.from({ length: 20 }, (_, i) => { const a = i * Math.PI / 10; return [x + Math.cos(a) * rx, y + Math.sin(a) * ry]; }), color);
    const line = (points, width, color) => {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const x = (b[1] - a[1]) / d * width / 2, y = (a[0] - b[0]) / d * width / 2;
        poly([[a[0] + x, a[1] + y], [b[0] + x, b[1] + y], [b[0] - x, b[1] - y], [a[0] - x, a[1] - y]], color);
      }
    };
    const rotateFrom = start => { for (let i = start; i < shapes.length; i++) shapes[i].points = shapes[i].points.map(p => [100 - p[0], 140 - p[1]]); };
    const suit = (type, x, y, r, color, flip = false) => {
      const start = shapes.length;
      const heart = (sy) => {
        oval(x - r * 0.27, y - sy * r * 0.18, r * 0.3, r * 0.31, color);
        oval(x + r * 0.27, y - sy * r * 0.18, r * 0.3, r * 0.31, color);
        poly([[x - r * 0.55, y - sy * r * 0.07], [x + r * 0.55, y - sy * r * 0.07], [x, y + sy * r * 0.68]], color);
      };
      const stem = () => {
        rect(x - r * 0.09, y + r * 0.1, r * 0.18, r * 0.45, color);
        poly([[x, y + r * 0.32], [x + r * 0.29, y + r * 0.62], [x - r * 0.29, y + r * 0.62]], color);
      };
      if (type === 1) poly([[x, y - r * 0.66], [x + r * 0.49, y], [x, y + r * 0.66], [x - r * 0.49, y]], color);
      else if (type === 2) heart(1);
      else if (type === 3) { heart(-1); stem(); }
      else { oval(x, y - r * 0.3, r * 0.29, r * 0.29, color); oval(x - r * 0.29, y + r * 0.09, r * 0.3, r * 0.3, color); oval(x + r * 0.29, y + r * 0.09, r * 0.3, r * 0.3, color); stem(); }
      if (flip) for (let i = start; i < shapes.length; i++) shapes[i].points = shapes[i].points.map(p => [2 * x - p[0], 2 * y - p[1]]);
    };
    if (c === null) {
      frame(5, 5, 90, 130, 3, BLUE); frame(8, 8, 84, 124, 2, "#e9d9ac"); rect(10, 10, 80, 120, BLUE);
      // Two-way woven diamonds, with a banana medallion at the centre: two of the Bananas tab's own pixel bananas
      // (native-icons.js `bananas`, cells BANANA_CELL units across) in a ring, their curves facing, the second the first
      // turned about the card's middle, so the back reads the same either way up; BANANA_AT (the first's offset) keeps
      // a clear gap between them and both inside the medallion.
      for (let row = 0; row < 10; row++) for (let col = 0; col < 6; col++) {
        const x = 16 + col * 13.5, y = 15 + row * 12;
        line([[x, y - 4], [x + 4, y], [x, y + 4], [x - 4, y], [x, y - 4]], 0.65, "#729aa3");
      }
      oval(50, 70, 22, 27, GOLD); oval(50, 70, 20.5, 25.5, "#f4e8bf"); oval(50, 70, 18.5, 23.5, BLUE);
      for (let half = 0; half < 2; half++) {
        const first = shapes.length;
        for (const [color, d] of BANANA) for (const m of d.matchAll(/M(-?[\d.]+) (-?[\d.]+)h(-?[\d.]+)v(-?[\d.]+)/g))
          rect(50 + BANANA_AT[0] + (Number(m[1]) - 4.5) * BANANA_CELL, 70 + BANANA_AT[1] + (Number(m[2]) - 5) * BANANA_CELL, Number(m[3]) * BANANA_CELL, Number(m[4]) * BANANA_CELL, color);
        if (half) rotateFrom(first);
      }
    } else {
      const value = c % 13 + 2, type = Math.floor(c / 13), color = type === 1 || type === 2 ? RED : INK;
      const rank = value < 10 ? String(value) : value === 10 ? "10" : "JQKA"[value - 11];
      for (let half = 0; half < 2; half++) {
        const first = shapes.length, scale = rank === "10" ? 0.82 : 1.25;
        for (let j = 0; j < rank.length; j++) for (const stroke of GLYPHS[rank[j]]) line(stroke.map(p => [7 + (p[0] + j * 10) * scale, 9 + p[1] * 1.25]), 1.45, color);
        for (let i = first; i < shapes.length; i++) shapes[i].rank = true;
        suit(type, 12.5, 33, 7.5, color);
        if (half) rotateFrom(first);
      }
      if (value > 10 && value < 14) {
        frame(25, 28, 50, 84, 1, GOLD); rect(26, 29, 48, 82, "#f6edd7");
        for (let half = 0; half < 2; half++) {
          const first = shapes.length;
          // Original double-ended court artwork: a jacket, sash, crown/cap and
          // portrait. Printed shapes are shared verbatim by the mesh and SVG.
          poly([[28, 69], [29, 60], [41, 54], [59, 54], [71, 60], [72, 69]], BLUE);
          poly([[31, 69], [34, 59], [40, 57], [57, 69]], RED);
          line([[37, 57], [60, 69]], 3, GOLD);
          rect(46, 49, 8, 10, "#e5b38a");
          oval(50, 43, 12, 15, INK); oval(50, 44, 8.5, 12, "#f3cf9e");
          line([[46, 45], [48, 45]], 1.1, INK); line([[53, 45], [55, 45]], 1.1, INK);
          line([[50, 45], [49, 49], [51, 49]], 0.8, "#ba805c");
          line([[47, 52], [52, 52]], 0.9, RED);
          if (value === 13) {
            poly([[43, 50], [50, 54], [50, 61], [46, 58]], "#5b3a2c");
            poly([[50, 54], [57, 50], [55, 57], [50, 61]], "#5b3a2c");
          }
          if (value === 11) { poly([[39, 36], [39, 30], [55, 29], [62, 34], [60, 37]], RED); line([[41, 36], [60, 36]], 2, GOLD); }
          else {
            // Separate triangles keep every printed face convex for both renderers.
            rect(40, 33, 20, 4, GOLD);
            for (let i = 0; i < 3; i++) { const x = 40 + i * 7; poly([[x, 34], [x + 3, i === 1 ? 25 : 28], [x + 6, 34]], GOLD); }
            oval(50, 34.5, 1.5, 1.3, RED);
          }
          line([[66, 42], [66, 65]], 1.7, GOLD);
          suit(type, 66, 42, 5, color);
          for (let x = 32; x < 72; x += 6) suit(type, x, 65, 2.5, "#f3d786");
          if (half) rotateFrom(first);
        }
        line([[27, 70], [73, 70]], 1, GOLD);
      } else if (value === 14) suit(type, 50, 70, 32, color);
      else {
        const pips = [];
        if (value <= 3) { pips.push([50, 43], [50, 97]); if (value === 3) pips.push([50, 70]); }
        else {
          const rows = value < 6 ? [43, 97] : value < 9 ? [39, 70, 101] : [34, 58, 82, 106];
          for (const x of [34, 66]) for (const y of rows) pips.push([x, y]);
          if (value === 5 || value === 9) pips.push([50, 70]);
          if (value === 7) pips.push([50, 54]);
          if (value === 8) pips.push([50, 54], [50, 86]);
          if (value === 10) pips.push([50, 46], [50, 94]);
        }
        for (const p of pips) suit(type, p[0], p[1], 13, color, p[1] > 70);
      }
    }
    return designs[key] = shapes;
  };
  // The print stands on the paper in layers. A 24-bit depth buffer tells two surfaces at distance d apart only when they
  // are more than d² / (2^24 near) apart: at the poker camera's 0.2 m near plane 3 µm at the table view's 3.2 m, 0.75 mm
  // across the hall's 50 m and 1.5 mm from its far corner, 70 m off. A shape takes the lowest layer over every shape of
  // another colour it overlaps (overlaps of one colour show nothing either way), so the deepest design needs only
  // LEVELS layers, STEP apart (0.585 mm at the cards' CARD_K: two depth steps at 28 m, seen down the frame's edge,
  // where a step is a fifth longer); past that the room raises
  // each card's height with the distance (`pokerModels.cardRise`), so the layers never come closer than two steps. The
  // paper is 2 HALF thick, and a card lying on another stands STACK over it, its paper clear of the lower card's print.
  // Every face carries its `layer` (the paper 0, the print 1 to LEVELS), which Canvas 2D sorts by instead of the
  // faces' own centres, since there a small shape on a big one would otherwise fall behind it at some angles.
  const HALF = 0.004, STEP = 0.0013, LEVELS = 7, STACK = 2 * HALF + (LEVELS + 1) * STEP;
  const overlaps = (a, b) => {
    for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], nx = q[1] - p[1], ny = p[0] - q[0], l = Math.hypot(nx, ny);
      if (l < 1e-9) continue;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const v of a) { const d = (v[0] * nx + v[1] * ny) / l; if (d < a0) a0 = d; if (d > a1) a1 = d; }
      for (const v of b) { const d = (v[0] * nx + v[1] * ny) / l; if (d < b0) b0 = d; if (d > b1) b1 = d; }
      // Shapes that only touch along an edge or at a corner share no area.
      if (Math.min(a1, b1) - Math.max(a0, b0) < 1e-6) return false;
    }
    return true;
  };
  const levels = (c, shapes) => {
    const level = new Array(shapes.length);
    for (let i = 0; i < shapes.length; i++) {
      let l = 1;
      for (let j = 0; j < i; j++) if (level[j] + 1 > l && overlaps(shapes[i].points, shapes[j].points)) l = Math.max(l, level[j] + (shapes[j].color === shapes[i].color ? 0 : 1));
      if (l > LEVELS) throw new Error("poker card " + c + " needs print layer " + l + ", over LEVELS");
      level[i] = l;
    }
    return level;
  };
  const geometry = c => {
    const key = c === null ? 52 : c;
    if (meshes[key]) return meshes[key];
    const print = M.geometry(), shapes = design(c), level = levels(c, shapes);
    for (let s = 0; s < shapes.length; s++) {
      const shape = shapes[s], y = HALF + level[s] * STEP;
      const indices = shape.points.map(p => M.pushVert(print, (p[0] - 50) * 0.006, y, (p[1] - 70) * 0.006));
      let area = 0;
      for (let i = 0; i < shape.points.length; i++) { const a = shape.points[i], b = shape.points[(i + 1) % shape.points.length]; area += a[0] * b[1] - a[1] * b[0]; }
      if (area > 0) indices.reverse();
      M.face(print, indices, BL.math.hexToRgb(shape.color)); print.faces[print.faces.length - 1].layer = level[s];
    }
    const paper = M.geometry(), top = [], bottom = [], rgb = BL.math.hexToRgb(PAPER);
    for (let corner = 0; corner < 4; corner++) {
      const x = corner === 0 || corner === 3 ? 0.266 : -0.266, z = corner < 2 ? 0.386 : -0.386;
      for (let step = 0; step <= 4; step++) {
        const a = corner * Math.PI / 2 + step * Math.PI / 8;
        const px = x + Math.cos(a) * 0.034, pz = z + Math.sin(a) * 0.034;
        bottom.push(M.pushVert(paper, px, -HALF, pz)); top.push(M.pushVert(paper, px, HALF, pz));
      }
    }
    M.face(paper, top.slice().reverse(), rgb); M.face(paper, bottom, rgb);
    for (let i = 0; i < top.length; i++) { const j = (i + 1) % top.length; M.face(paper, [bottom[i], top[i], top[j], bottom[j]], rgb); }
    for (const f of paper.faces) f.layer = 0;
    return meshes[key] = M.merge(paper, print);
  };
  // A hole card bent for a peek, face down: the far half lies flat on the felt and the near half (toward -z, its
  // player's side) curls up from a line BEND_AT ahead of the card's middle over BEND_ARC of its length, so a slight
  // bend is a long gentle roll and a full one a tighter curl, by BEND_MAX at step BENDS
  // (step 1 to BENDS; a flat card is `geometry`). The back is printed on top all along, the inside of the curl; under
  // the curled half, which faces the player, `c`'s face is printed the right way up for them, or with `c` null
  // nothing is, so anyone else's bent card shows paper there. The curl is BEND_SEGS flat strips, every printed shape cut
  // at their edges, so each face stays flat. One mesh a card a step, made when first drawn and kept (53 by BENDS).
  // `tight` is the visitor's own peek as they see it in first person: the earlier curl, round a fixed TIGHT_R by
  // TIGHT_MAX in TIGHT_SEGS strips, the near half folding up close to its line rather than rolling over a long arc.
  const BENDS = 10, BEND_AT = 0.02, BEND_ARC = 0.3, BEND_MAX = 2.4, BEND_SEGS = 16, bends = new Array(53 * (BENDS + 1));
  const TIGHT_R = 0.13, TIGHT_MAX = 1.75, TIGHT_SEGS = 8, tightBends = new Array(53 * (BENDS + 1));
  const bendAngle = (step, tight = false) => (tight ? TIGHT_MAX : BEND_MAX) * step / BENDS;
  // The paper's outline, as `geometry` draws it.
  const OUTLINE = [];
  for (let corner = 0; corner < 4; corner++) {
    const x = corner === 0 || corner === 3 ? 0.266 : -0.266, z = corner < 2 ? 0.386 : -0.386;
    for (let step = 0; step <= 4; step++) { const a = corner * Math.PI / 2 + step * Math.PI / 8; OUTLINE.push([x + Math.cos(a) * 0.034, z + Math.sin(a) * 0.034]); }
  }
  const cut = (points, z, keepAbove) => {
    const out = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length], ia = keepAbove ? a[1] >= z : a[1] <= z, ib = keepAbove ? b[1] >= z : b[1] <= z;
      if (ia) out.push(a);
      if (ia !== ib) { const t = (z - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, z]); }
    }
    return out;
  };
  const bent = (c, step, tight = false) => {
    const key = (c === null ? 52 : c) * (BENDS + 1) + step, cache = tight ? tightBends : bends;
    if (cache[key]) return cache[key];
    const geo = M.geometry(), angle = bendAngle(step, tight), arc = tight ? TIGHT_R * angle : BEND_ARC, BEND_R = arc / angle, segs = tight ? TIGHT_SEGS : BEND_SEGS;
    // The strips' edges as distances along the card from the bend's line toward its near edge, and the angle each
    // strip stands at: the flat half, the curl's strips, then the straight run to the near edge.
    const edge = [-1], lean = [0];
    for (let i = 0; i <= segs; i++) { edge.push(arc * i / segs); lean.push(angle * (i + 0.5) / segs); }
    lean[lean.length - 1] = angle; edge.push(1);
    // A point `s` along the card from the bend's line and `d` off its paper's middle toward the back: on the curl itself
    // at the strips' edges, and straight between them.
    const on = (s, d, out) => {
      if (s <= 0) { out[1] = d; out[2] = BEND_AT - s; return; }
      const a = s < arc ? s / BEND_R : angle, past = s < arc ? 0 : s - arc;
      out[1] = BEND_R - (BEND_R - d) * Math.cos(a) + past * Math.sin(a); out[2] = BEND_AT - (BEND_R - d) * Math.sin(a) - past * Math.cos(a);
    };
    const A = [0, 0, 0], B = [0, 0, 0];
    const place = (x, z, d, strip) => {
      const s = BEND_AT - z;
      if (strip === 0 || strip === edge.length - 2) on(s, d, A);
      else { const s0 = edge[strip], s1 = edge[strip + 1], t = (s - s0) / (s1 - s0); on(s0, d, A); on(s1, d, B); A[1] += (B[1] - A[1]) * t; A[2] += (B[2] - A[2]) * t; }
      return M.pushVert(geo, x, A[1], A[2]);
    };
    // A face whose outside is (nx, ny, nz), wound to face it.
    const faceOut = (indices, rgb, layer, nx, ny, nz) => {
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < indices.length; i++) {
        const p = indices[i] * 3, q = indices[(i + 1) % indices.length] * 3, v = geo.verts;
        x += (v[p + 1] - v[q + 1]) * (v[p + 2] + v[q + 2]); y += (v[p + 2] - v[q + 2]) * (v[p] + v[q]); z += (v[p] - v[q]) * (v[p + 1] + v[q + 1]);
      }
      if (x * nx + y * ny + z * nz < 0) indices.reverse();
      M.face(geo, indices, rgb); geo.faces[geo.faces.length - 1].layer = layer;
    };
    // A flat shape of the card, `d` off the paper's middle, cut into the strips from `first` on; `side` 1 faces the
    // back's way and -1 the face's.
    const lay = (points, d, side, rgb, layer, first) => {
      for (let strip = first; strip < edge.length - 1; strip++) {
        let piece = strip ? cut(points, BEND_AT - edge[strip], false) : points;
        if (strip < edge.length - 2) piece = cut(piece, BEND_AT - edge[strip + 1], true);
        if (piece.length < 3) continue;
        let area = 0;
        for (let i = 0; i < piece.length; i++) { const a = piece[i], b = piece[(i + 1) % piece.length]; area += a[0] * b[1] - a[1] * b[0]; }
        if (Math.abs(area) < 1e-9) continue;
        faceOut(piece.map(p => place(p[0], p[1], d, strip)), rgb, layer, 0, side * Math.cos(lean[strip]), side * Math.sin(lean[strip]));
      }
    };
    const print = (shapes, level, side, mirror, first) => {
      for (let s = 0; s < shapes.length; s++) {
        const shape = shapes[s];
        lay(shape.points.map(p => [mirror * (p[0] - 50) * 0.006, (p[1] - 70) * 0.006]), side * (HALF + level[s] * STEP), side, BL.math.hexToRgb(shape.color), level[s], first);
      }
    };
    const paper = BL.math.hexToRgb(PAPER);
    lay(OUTLINE, HALF, 1, paper, 0, 0); lay(OUTLINE, -HALF, -1, paper, 0, 0);
    // The paper's edge, each side of the outline cut where it crosses a strip's edge.
    for (let i = 0; i < OUTLINE.length; i++) {
      const a = OUTLINE[i], b = OUTLINE[(i + 1) % OUTLINE.length], nx = b[1] - a[1], nz = a[0] - b[0];
      for (let strip = 0; strip < edge.length - 1; strip++) {
        const hi = strip ? BEND_AT - edge[strip] : Infinity, lo = strip < edge.length - 2 ? BEND_AT - edge[strip + 1] : -Infinity;
        let t0 = 0, t1 = 1;
        if (a[1] === b[1]) { if (a[1] > hi || a[1] < lo) continue; }
        else {
          const u = (hi - a[1]) / (b[1] - a[1]), w = (lo - a[1]) / (b[1] - a[1]);
          t0 = Math.max(0, Math.min(u, w)); t1 = Math.min(1, Math.max(u, w));
          if (t1 - t0 < 1e-7) continue;
        }
        const ax = a[0] + (b[0] - a[0]) * t0, az = a[1] + (b[1] - a[1]) * t0, bx = a[0] + (b[0] - a[0]) * t1, bz = a[1] + (b[1] - a[1]) * t1;
        faceOut([place(ax, az, -HALF, strip), place(ax, az, HALF, strip), place(bx, bz, HALF, strip), place(bx, bz, -HALF, strip)], paper, 0,
          nx, -nz * Math.sin(lean[strip]), nz * Math.cos(lean[strip]));
      }
    }
    const back = design(null);
    print(back, levels(null, back), 1, 1, 0);
    if (c !== null) { const face = design(c); print(face, levels(c, face), -1, -1, 1); }
    return cache[key] = geo;
  };
  const svg = (c, fontRanks = false) => {
    const root = document.createElementNS(NS, "svg");
    root.setAttribute("viewBox", "0 0 100 140"); root.setAttribute("aria-hidden", "true"); root.setAttribute("focusable", "false");
    const paper = document.createElementNS(NS, "rect");
    for (const [k, v] of Object.entries({ x: 0.6, y: 0.6, width: 98.8, height: 138.8, rx: 7, fill: PAPER, stroke: "#d8cdb9", "stroke-width": 1.2 })) paper.setAttribute(k, String(v));
    root.appendChild(paper);
    for (const shape of design(c)) {
      if (fontRanks && shape.rank) continue;
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", "M" + shape.points.map(p => p.map(v => v.toFixed(2)).join(",")).join("L") + "Z");
      path.setAttribute("fill", shape.color); root.appendChild(path);
    }
    if (fontRanks && c !== null) for (let half = 0; half < 2; half++) {
      const text = document.createElementNS(NS, "text"), value = c % 13 + 2;
      for (const [k, v] of Object.entries({ x: 6, y: 24, fill: c >= 13 && c < 39 ? RED : INK, "font-family": "system-ui, sans-serif", "font-size": value === 10 ? 15 : 19, "font-weight": 700 })) text.setAttribute(k, String(v));
      if (half) text.setAttribute("transform", "translate(100 140) rotate(180)");
      text.textContent = value <= 10 ? String(value) : "JQKA"[value - 11]; root.appendChild(text);
    }
    return root;
  };
  const label = c => c === null ? "Face-down card" : ["Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Jack", "Queen", "King", "Ace"][c % 13] + " of " + ["clubs", "diamonds", "hearts", "spades"][Math.floor(c / 13)];
  BL.pokerCards = { geometry, bent, bendAngle, BENDS, svg, label, STEP, LEVELS, STACK };
})();
