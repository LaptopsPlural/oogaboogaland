// The den's room itself, in the manner of a modernista entry hall: walls of square glazed tiles floor to cornice
// (a teal ground with round flowers, marigold in the dado and cream above), a coral stepped cornice, diagonal coral
// pilasters over the rock's rounded corners, a coral coffered ceiling of scalloped shells between ribbed beams, a
// floor of pale octagons and teal dots in a terracotta border, the doorway's stepped arch with corbels and a pair of
// studded wooden doors folded back in the corridor, the window's pale stone sill, stepped head and wrought-iron
// grille, and a six-sided iron lantern on a chain. All original, drawn in code.
//
// Same frame as `headquarters-den.js` (read after its `fit`). The tiles are four flat panels, one a wall direction,
// each built in its own plane (local x along the wall, y up, facing local +z) and drawn from one canvas laid tile by
// tile from a 36-pixel glazed tile: the panel's other faces in that direction (the poster pilaster's front and
// sides, the cornice's tier fronts, the window grille) share the plane's canvas, so a direction is one draw. The
// scene gives the room no lamp, so its light is painted on the canvases: dim along the floor, into the corners and
// under the cornice, warm round the lantern, daylight in from the window, and a soft shadow behind and under what
// the den's `lights()` lists. `build()` returns `walls` (four `{ geometry, rotation }`, turned into place by a
// node's yaw), `ceiling` and `floor` (one each, pitched to face down and up), `trim` (every coral, stone, wood and
// iron part, merged, no collision) and `lantern` (its own node). `build.steps(slice)` is the same a canvas at a time.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { box, lathe, torus, merge, shaded, cached, noShadow, turnedX, turnedY, moved } = BL.models;
  const { hexToRgb, mulberry32 } = BL.math;
  // Pixels a metre on the walls (36 a quarter-metre tile), the ceiling and the floor. The walls' trims are sized in
  // `U`, a 96th of a metre.
  const PX = 144, U = PX / 96, CEIL_PX = 100, FLOOR_PX = 100;
  const HEIGHT = 4.25, TILE = 0.25;
  // The zones by height: marigold dado to the sill, a coral border, cream flowers to the cornice's fringe, then the
  // cornice's three rounded tiers and the fascia over them to the ceiling.
  const ZONE = { dado: 1.0, border: 1.0625, fringe: 3.42, cornice: 3.5, fascia: 3.85 };
  const TIERS = [[3.5, 3.6, 0.05], [3.6, 3.7, 0.1], [3.7, 3.85, 0.16]];
  const TEAL = "#167a6b", TEAL_DARK = "#0d5249", GROUT = "#e9e2c9";
  const CORAL = "#c94a32", CORAL_LIGHT = "#e2694b", CORAL_DARK = "#9a3424", CORAL_SHADOW = "#6e2519";
  const STONE = "#e6dcc6", STONE_SHADE = "#cbbfa4", IRON = "#17181b", WOOD = "#a0582a", WOOD_DARK = "#6e3a1a", BOSS = "#c08a3e";
  // A tile's two flower inks: petals, petal edges, the heart and its seeds.
  const CREAM = { petal: "#f3e2a0", edge: "#c9a64e", heart: "#e0902a", seed: "#7a3b12" };
  const MARIGOLD = { petal: "#f28a1e", edge: "#b8520e", heart: "#ffd24a", seed: "#8a3a10" };

  const canvasOf = (w, h) => {
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    return canvas;
  };
  // One tile, glazed: a round flower of eight rounded petals in a thin ring, dark teal diamonds where four tiles meet,
  // grout along its top and left edge so the tiles grid up when repeated. Every pixel is the mean of nine points of
  // the pattern, so the curves are round, under the glaze's own light: paler toward the top left, a sheen across the
  // middle, a lit and a shaded edge.
  const tile = (ink) => {
    const n = PX / 4, canvas = canvasOf(n, n), ctx = canvas.getContext("2d"), image = ctx.createImageData(n, n), k = 24 / n;
    const C = { teal: hexToRgb(TEAL), dark: hexToRgb(TEAL_DARK), grout: hexToRgb(GROUT), petal: hexToRgb(ink.petal), edge: hexToRgb(ink.edge), heart: hexToRgb(ink.heart), seed: hexToRgb(ink.seed) };
    // The pattern at a point, in 24ths of the tile, and how lit it is there.
    const at = (x, y, out) => {
      const dx = x - 12, dy = y - 12, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      const lobe = Math.abs(Math.cos(4 * a)), petals = 8.6 * (0.74 + 0.26 * lobe);
      const corner = Math.min(x + y, 24 - x + y, x + 24 - y, 48 - x - y);
      let c = C.teal, light = 1.07 - 0.14 * (x + y) / 48 + 0.1 * Math.exp(-(((x + y - 15) / 4) ** 2));
      if (x < 1 || y < 1 || corner < 3.5) { c = C.grout; light = 1; }
      else if (corner < 6.5) c = C.dark;
      else if (d > 10 && d < 10.9) c = C.dark;
      else if (d < petals) {
        if (d < 2.4) c = Math.abs(dx) < 1 && Math.abs(dy) < 1 ? C.seed : C.heart;
        else if (d < 3.4) c = (Math.round(a * 4 / Math.PI) & 1) ? C.seed : C.heart;
        else if (d > petals - 1.3 || lobe < 0.16) c = C.edge;
        else { c = C.petal; light *= 1.06 - 0.2 * (d / petals) ** 2; }
      }
      if (c !== C.grout) light *= x < 2 || y < 2 ? 1.14 : x > 23 || y > 23 ? 0.78 : 1;
      out[0] += c[0] * light; out[1] += c[1] * light; out[2] += c[2] * light;
    };
    const sum = [0, 0, 0];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      sum[0] = sum[1] = sum[2] = 0;
      for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) at((x + (sx + 0.5) / 3) * k, (y + (sy + 0.5) / 3) * k, sum);
      const i = (y * n + x) * 4;
      image.data[i] = Math.min(255, sum[0] / 9); image.data[i + 1] = Math.min(255, sum[1] / 9); image.data[i + 2] = Math.min(255, sum[2] / 9); image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  };
  const tiles = cached(() => ({ cream: tile(CREAM), marigold: tile(MARIGOLD) }));
  // A soft-edged shape: `draw` fills it off the canvas and only its blurred shadow lands, in `color`.
  const soft = (ctx, blur, color, draw) => {
    ctx.save();
    ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.shadowOffsetX = 8000;
    ctx.translate(-8000, 0);
    draw();
    ctx.restore();
  };
  const fall = (ctx, x0, y0, x1, y1, from, to) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, from); g.addColorStop(1, to);
    return g;
  };
  const DIM = "rgba(8,12,18,", WARM = "rgba(255,196,120,";
  const LAMP = BL.headquartersDen.LAMP;

  // A wall's canvas, `width` metres along it: every tile laid by height, each a shade its own way as fired tiles
  // are, then the border, fringe and cornice, then `extra(paint)` for what is the wall's own (the arch's and the
  // tunnel's trim, the grille). `paint.rect` takes metres along the wall from its middle and up from the floor. The
  // room's light is painted on last, over whatever is there: dim along the floor, under the cornice and into the
  // corners at `span` each side, warm round the lantern's height, then `lit(paint)` for what stands at this wall.
  let laid = 0;
  const wallCanvas = (width, span, extra, lit) => {
    const w = Math.round(width * PX), h = Math.round(HEIGHT * PX), canvas = canvasOf(w, h), ctx = canvas.getContext("2d");
    const row = (y) => Math.round((HEIGHT - y) * PX), col = (x) => Math.round((x + width / 2) * PX);
    const band = (y0, y1, fill) => { ctx.fillStyle = fill; ctx.fillRect(0, row(y1), w, row(y0) - row(y1)); };
    const { cream, marigold } = tiles(), n = PX / 4, rand = mulberry32(4801 + laid++);
    for (let ty = 0; ty * n < h; ty++) for (let tx = 0; tx * n < w; tx++) {
      ctx.drawImage(HEIGHT - ty * TILE < ZONE.dado + 0.01 ? marigold : cream, tx * n, ty * n);
      const v = rand();
      ctx.fillStyle = v < 0.5 ? `rgba(0,0,0,${(0.5 - v) * 0.16})` : `rgba(255,255,255,${(v - 0.5) * 0.1})`;
      ctx.fillRect(tx * n + U, ty * n + U, n - U, n - U);
    }
    // The border over the dado: coral with cream studs every half tile.
    band(ZONE.dado, ZONE.border, CORAL);
    ctx.fillStyle = GROUT;
    for (let x = 6 * U; x < w; x += 12 * U) ctx.fillRect(x - U, row(ZONE.border) + 2 * U, 2 * U, 2 * U);
    // The fringe under the cornice: coral scallops hanging off its lowest tier.
    ctx.fillStyle = CORAL;
    for (let x = 0; x < w; x += 12 * U) { ctx.beginPath(); ctx.arc(x + 6 * U, row(ZONE.cornice), 6 * U, 0, Math.PI); ctx.fill(); }
    // Each tier's front: a row of rounded tile ends, light on top, a dark joint between them.
    TIERS.forEach(([y0, y1], k) => {
      band(y0, y1, k === 1 ? CORAL_LIGHT : CORAL);
      const top = row(y1), bottom = row(y0), step = (k === 1 ? 12 : 16) * U, shift = k === 1 ? 6 * U : 0;
      for (let x = shift; x < w; x += step) {
        ctx.fillStyle = CORAL_SHADOW; ctx.fillRect(x, top, U, bottom - top);
        ctx.fillStyle = k === 1 ? "#f08a6a" : CORAL_LIGHT; ctx.fillRect(x + 2 * U, top + U, step - 4 * U, 2 * U);
        ctx.fillStyle = CORAL_DARK; ctx.fillRect(x + U, bottom - 2 * U, step - 2 * U, 2 * U);
      }
    });
    // The fascia over the cornice: dark coral, a row of small teal diamonds.
    band(ZONE.fascia, HEIGHT, CORAL_DARK);
    ctx.fillStyle = TEAL;
    const mid = (row(ZONE.fascia) + row(HEIGHT)) / 2;
    for (let x = 12 * U; x < w; x += 24 * U) { ctx.beginPath(); ctx.moveTo(x, mid - 4 * U); ctx.lineTo(x + 4 * U, mid); ctx.lineTo(x, mid + 4 * U); ctx.lineTo(x - 4 * U, mid); ctx.fill(); }
    const paint = {
      ctx, col, row,
      rect: (x0, y0, x1, y1, fill) => { ctx.fillStyle = fill; ctx.fillRect(col(x0), row(y1), col(x1) - col(x0), row(y0) - row(y1)); },
      clear: (x0, y0, x1, y1) => ctx.clearRect(col(x0), row(y1), col(x1) - col(x0), row(y0) - row(y1))
    };
    if (extra) extra(paint);
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = fall(ctx, 0, row(0), 0, row(0.6), DIM + "0.44)", DIM + "0)"); ctx.fillRect(0, row(0.6), w, row(0) - row(0.6));
    ctx.fillStyle = fall(ctx, 0, row(ZONE.cornice), 0, row(ZONE.cornice - 0.45), DIM + "0.36)", DIM + "0)"); ctx.fillRect(0, row(ZONE.cornice), w, row(ZONE.cornice - 0.45) - row(ZONE.cornice));
    for (const s of [-1, 1]) { ctx.fillStyle = fall(ctx, col(s * span), 0, col(s * (span - 0.4)), 0, DIM + "0.34)", DIM + "0)"); ctx.fillRect(Math.min(col(s * span), col(s * (span - 0.4))), 0, 0.4 * PX, h); }
    const glow = ctx.createRadialGradient(w / 2, row(3.3), 0, w / 2, row(3.3), 2.4 * PX);
    glow.addColorStop(0, WARM + "0.22)"); glow.addColorStop(1, WARM + "0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    if (lit) lit(paint);
    ctx.globalCompositeOperation = "source-over";
    return canvas;
  };
  // A trim's coral frame painted round an opening, `wide` metres, with a light inner edge.
  const frameRound = (paint, x0, y0, x1, y1, wide, openBottom) => {
    paint.rect(x0 - wide, y1, x1 + wide, y1 + wide, CORAL);
    paint.rect(x0 - wide, openBottom ? y0 : y0 - wide, x0, y1 + wide, CORAL);
    paint.rect(x1, openBottom ? y0 : y0 - wide, x1 + wide, y1 + wide, CORAL);
    if (!openBottom) paint.rect(x0 - wide, y0 - wide, x1 + wide, y0, CORAL);
    paint.rect(x0 - 0.015, y0, x0, y1 + 0.015, CORAL_LIGHT); paint.rect(x1, y0, x1 + 0.015, y1 + 0.015, CORAL_LIGHT);
    paint.rect(x0 - 0.015, y1, x1 + 0.015, y1 + 0.015, CORAL_LIGHT);
  };

  // A panel in its plane: quads facing local +z, `d` metres out from the wall's plane at `-p`.
  const plane = (p, width, span, extra, lit) => {
    const geo = { verts: [], faces: [], lines: [], castShadow: false };
    const quad = (x0, y0, x1, y1, d = 0) => {
      if (x1 <= x0 || y1 <= y0) return;
      const i = geo.verts.length / 3, z = -p + d;
      geo.verts.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z);
      geo.faces.push({ i: [i, i + 1, i + 2, i + 3], color: [255, 255, 255], emissive: LAMP });
    };
    return { geo, quad, finish: () => {
      geo.imageSurface = { canvas: wallCanvas(width, span, extra, lit), version: 1, rect: [-width / 2, 0, width, HEIGHT], background: null, tessellated: false, smooth: true };
      return geo;
    } };
  };

  const pause = function* (slice) { if (slice) yield* BL.buildTasks.pause(slice); };
  const build = BL.models.cachedSteps(function* (slice = null) {
    // Every build lays the same tiles, a rebuild after the island was released included.
    laid = 0;
    const D = BL.headquartersDen, { FIT, SWAP, HOLE, SURROUND } = D, dw = FIT.dw, half = FIT.corridor / 2 - 0.05;
    // Where the panels stand, measured off the carved rock: the side walls' nearest faces, the back and the door's.
    const SIDE = 2.375 + dw, BACK = 2.4, FRONT = 2.395;
    // The rock rounds every corner off; a pilaster's face runs across it on this line, |x| - dw + |z| = CHAMFER.
    const CHAMFER = 4.2, sideSpan = CHAMFER - 2.375 + 0.075, endSpan = dw + CHAMFER - BACK + 0.075;
    const WINDOW = { x: 1.72, sill: 0.97, head: 3.05, grille: 1.7 };
    // The doorway's stepped arch: half-width and the opening's top in steps from the shoulder to the apex.
    const ARCH = [[half, 2.85], [1.0, 3.0], [0.75, 3.15], [0.5, 3.3], [0.25, 3.42]];
    const surroundSide = -SWAP, front = 2.045 + dw, lights = D.lights();

    // The tunnel's mouth through the pilaster, in its wall's own along-the-wall metres.
    const mouth = surroundSide > 0 ? [HOLE.z0, HOLE.z1] : [-HOLE.z1, -HOLE.z0];
    const mouthTrim = (paint) => {
      frameRound(paint, mouth[0], HOLE.y0, mouth[1], HOLE.y1, 0.06, false);
      // The stepped corners at the top of the mouth.
      for (const [x0, x1, y0] of [[mouth[0], mouth[0] + 0.15, HOLE.y1 - 0.15], [mouth[0], mouth[0] + 0.08, HOLE.y1 - 0.27], [mouth[1] - 0.15, mouth[1], HOLE.y1 - 0.15], [mouth[1] - 0.08, mouth[1], HOLE.y1 - 0.27]])
        paint.rect(x0, y0, x1, HOLE.y1, CORAL);
    };
    // One side wall: the tiles between the pilasters, the cornice's tier fronts, and on the poster's side the
    // pilaster's tiled front with the mouth cut out and its stepped corners.
    const sideWall = (sign) => {
      const hasMouth = sign === surroundSide, p = plane(SIDE, 5, sideSpan, hasMouth ? mouthTrim : null, (paint) => {
        // What stands at this wall: a soft shadow behind each thing, down and to one side, and the screens' green.
        const { ctx, col, row } = paint, along = (z0, z1) => sign > 0 ? [z0, z1] : [-z1, -z0];
        for (const [side, z0, y0, z1, y1] of lights.shade) if (side === sign) {
          const [x0, x1] = along(z0, z1);
          soft(ctx, 0.1 * PX, DIM + "0.6)", () => ctx.fillRect(col(x0) + 0.03 * PX, row(y1) + 0.04 * PX, col(x1) - col(x0), row(y0) - row(y1)));
        }
        for (const [side, z, y, reach, tone] of lights.glow) if (side === sign) {
          const x = col(along(z, z)[0]), g = ctx.createRadialGradient(x, row(y), 0, x, row(y), reach * PX);
          g.addColorStop(0, `rgba(${tone},0.3)`); g.addColorStop(1, `rgba(${tone},0)`);
          ctx.fillStyle = g; ctx.fillRect(x - reach * PX, row(y) - reach * PX, 2 * reach * PX, 2 * reach * PX);
        }
      });
      p.quad(-sideSpan, 0, sideSpan, HEIGHT);
      for (const [y0, y1, d] of TIERS) p.quad(-2.0, y0, 2.0, y1, d);
      if (hasMouth) {
        const [m0, m1] = mouth, s0 = surroundSide > 0 ? SURROUND.z0 : -SURROUND.z1, s1 = surroundSide > 0 ? SURROUND.z1 : -SURROUND.z0, d = SIDE - front;
        p.quad(s0, 0, s1, HOLE.y0, d); p.quad(s0, HOLE.y1, s1, SURROUND.y1, d);
        p.quad(s0, HOLE.y0, m0, HOLE.y1, d); p.quad(m1, HOLE.y0, s1, HOLE.y1, d);
        for (const [x0, x1, y0] of [[m0, m0 + 0.15, HOLE.y1 - 0.15], [m0, m0 + 0.08, HOLE.y1 - 0.27], [m1 - 0.15, m1, HOLE.y1 - 0.15], [m1 - 0.08, m1, HOLE.y1 - 0.27]])
          p.quad(x0, y0, x1, HOLE.y1, d + 0.001);
      }
      return p;
    };
    // The back wall: tiles under the sill and over the head, the cornice, the window's grille in its recess.
    const backWall = () => {
      const width = 2 * (dw + 2.5), p = plane(BACK, width, endSpan, (paint) => {
        paint.clear(-WINDOW.x, WINDOW.sill, WINDOW.x, WINDOW.head);
        frameRound(paint, -WINDOW.x, WINDOW.sill, WINDOW.x, WINDOW.head, 0.07, true);
        paint.clear(-WINDOW.x, WINDOW.sill, WINDOW.x, WINDOW.head);
        grille(paint, -WINDOW.x, WINDOW.sill, WINDOW.x, WINDOW.grille);
      });
      p.quad(-endSpan, 0, endSpan, WINDOW.sill);
      p.quad(-endSpan, WINDOW.sill, -WINDOW.x, WINDOW.head); p.quad(WINDOW.x, WINDOW.sill, endSpan, WINDOW.head);
      p.quad(-endSpan, WINDOW.head, endSpan, HEIGHT);
      for (const [y0, y1, d] of TIERS) p.quad(-dw - 2.0, y0, dw + 2.0, y1, d);
      p.quad(-WINDOW.x, WINDOW.sill, WINDOW.x, WINDOW.grille, BACK - 2.62);
      // The poster pilaster's door-side face looks this way too.
      const x0 = surroundSide > 0 ? -(SIDE) : front, x1 = surroundSide > 0 ? -front : SIDE;
      p.quad(x0, 0, x1, SURROUND.y1, BACK - SURROUND.z0);
      return p;
    };
    // The door's wall: tiles either side of the doorway and over its stepped arch, coral trim round the opening.
    const frontWall = () => {
      const width = 2 * (dw + 2.5), p = plane(FRONT, width, endSpan, (paint) => {
        for (let k = 0; k < ARCH.length; k++) {
          const [x, y] = ARCH[k], inner = k + 1 < ARCH.length ? ARCH[k + 1][0] : 0;
          paint.rect(-x, y, -inner, y + 0.07, CORAL); paint.rect(inner, y, x, y + 0.07, CORAL);
          paint.rect(-x - 0.07, y - (k ? ARCH[k][1] - ARCH[k - 1][1] : y), -x, y + 0.07, CORAL);
          paint.rect(x, y - (k ? ARCH[k][1] - ARCH[k - 1][1] : y), x + 0.07, y + 0.07, CORAL);
        }
      });
      p.quad(-endSpan, 0, -half, HEIGHT); p.quad(half, 0, endSpan, HEIGHT);
      for (let k = 0; k < ARCH.length; k++) {
        const [x, y] = ARCH[k], inner = k + 1 < ARCH.length ? ARCH[k + 1][0] : 0;
        p.quad(-x, y, -inner, HEIGHT); p.quad(inner, y, x, HEIGHT);
      }
      for (const [y0, y1, d] of TIERS) p.quad(-dw - 2.0, y0, dw + 2.0, y1, d);
      // The poster pilaster's bed-side face.
      const x0 = surroundSide > 0 ? front : -SIDE, x1 = surroundSide > 0 ? SIDE : -front;
      p.quad(x0, 0, x1, SURROUND.y1, FRONT + SURROUND.z1);
      return p;
    };
    // A wrought-iron balconette: rails, uprights, and a pair of curls in every bay, drawn on the window's clear canvas.
    const grille = (paint, x0, y0, x1, y1) => {
      const { ctx, col, row } = paint;
      ctx.fillStyle = IRON;
      paint.rect(x0, y1 - 0.035, x1, y1, IRON); paint.rect(x0, y0, x1, y0 + 0.035, IRON);
      const bays = 10, step = (x1 - x0) / bays;
      for (let k = 0; k <= bays; k++) paint.rect(x0 + k * step - 0.012, y0, x0 + k * step + 0.012, y1, IRON);
      ctx.strokeStyle = IRON; ctx.lineWidth = 2.5 * U; ctx.lineCap = "round";
      const curl = (cx, cy, r, turn) => {
        ctx.beginPath();
        for (let t = 0; t <= 1.0001; t += 0.04) {
          const a = turn * (t * Math.PI * 2.6) - Math.PI / 2, rr = r * (1 - t * 0.78);
          const x = col(cx) + Math.cos(a) * rr * PX, y = row(cy) - Math.sin(a) * rr * PX;
          if (t === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      for (let k = 0; k < bays; k++) {
        const cx = x0 + (k + 0.5) * step, top = y1 - 0.035, low = y0 + 0.035, r = Math.min(step * 0.42, (top - low) / 4);
        curl(cx, top - r, r, k & 1 ? 1 : -1);
        curl(cx, low + r, r, k & 1 ? -1 : 1);
        paint.rect(cx - 0.01, (top + low) / 2 - 0.05, cx + 0.01, (top + low) / 2 + 0.05, IRON);
      }
    };

    tiles();
    yield* pause(slice);
    const left = sideWall(1).finish();
    yield* pause(slice);
    const right = sideWall(-1).finish();
    yield* pause(slice);
    const back = backWall().finish();
    yield* pause(slice);
    const door = frontWall().finish();
    yield* pause(slice);
    // A plane's local +z faces into the room once the node yaws it: the bed's wall turns -90 degrees, the right +90,
    // the window's 180.
    const walls = [
      { geometry: left, rotation: { x: 0, y: -Math.PI / 2, z: 0 } },
      { geometry: right, rotation: { x: 0, y: Math.PI / 2, z: 0 } },
      { geometry: back, rotation: { x: 0, y: Math.PI, z: 0 } },
      { geometry: door, rotation: { x: 0, y: 0, z: 0 } }
    ];

    // The coffered ceiling: six bays across each way, a scalloped shell in each, drawn on one canvas. Each shell is
    // twelve rounded ribs round a cream boss, lit from its middle and shaded to its rim; the panel behind darkens
    // toward the beams, and the lantern warms the bays round it.
    const cx = 2.4 + dw, cz = 2.4;
    const ceilingGeometry = yield* (function* () {
      const w = Math.round(2 * cx * CEIL_PX), h = Math.round(2 * cz * CEIL_PX), canvas = canvasOf(w, h), ctx = canvas.getContext("2d");
      const image = ctx.createImageData(w, h), ink = (hex) => hexToRgb(hex);
      const C = { dark: ink(CORAL_DARK), base: ink(CORAL), light: ink(CORAL_LIGHT), shadow: ink(CORAL_SHADOW), boss: ink("#f0d9a8"), gold: ink("#e8b04a") };
      const bw = w / 6, bh = h / 6, R = Math.min(bw, bh) * 0.42;
      // Every pixel is worked out on its own: eight rows at a time between pauses.
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (x === 0 && y && !(y & 7)) yield* pause(slice);
        const bx = (x % bw) - bw / 2 + 0.5, by = (y % bh) - bh / 2 + 0.5;
        const d = Math.hypot(bx, by), a = Math.atan2(by, bx), edge = R * (0.86 + 0.14 * Math.abs(Math.cos(6 * a)));
        let c = C.dark, light = 0.72 + 0.28 * Math.min(1, (Math.min(bw / 2 - Math.abs(bx), bh / 2 - Math.abs(by))) / (bw * 0.16));
        if (d < R * 0.09) { c = C.boss; light = 1.08 - 0.4 * (d / (R * 0.09)) ** 2; }
        else if (d < R * 0.14) { c = C.gold; light = 0.95; }
        else if (d < edge - 1.5) { c = d % (R * 0.2) < 1.2 ? C.base : C.light; light = (0.7 + 0.42 * Math.abs(Math.sin(6 * a))) * (1.12 - 0.34 * d / R); }
        else if (d < edge + 1) { c = C.shadow; light = 1; }
        else if (d < edge + 5) light *= 0.72 + 0.28 * (d - edge - 1) / 4;
        const warm = 0.34 * Math.exp(-(((x - w / 2) ** 2 + (y - h / 2) ** 2) / (1.25 * CEIL_PX) ** 2));
        const at = (y * w + x) * 4;
        image.data[at] = Math.min(255, c[0] * light + 255 * warm); image.data[at + 1] = Math.min(255, c[1] * light + 190 * warm); image.data[at + 2] = Math.min(255, c[2] * light + 110 * warm); image.data[at + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
      const geo = { verts: [-cx, -cz, -(HEIGHT - 0.005), cx, -cz, -(HEIGHT - 0.005), cx, cz, -(HEIGHT - 0.005), -cx, cz, -(HEIGHT - 0.005)],
        faces: [{ i: [0, 1, 2, 3], color: [255, 255, 255], emissive: 0.5 }], lines: [], castShadow: false };
      geo.imageSurface = { canvas, version: 1, rect: [-cx, -cz, 2 * cx, 2 * cz], background: null, tessellated: false, smooth: true };
      return geo;
    })();
    // Pitched a quarter turn about x, the plane faces down: its local y runs to the window (+z), local z down.
    const ceiling = { geometry: ceilingGeometry, rotation: { x: Math.PI / 2, y: 0, z: 0 } };
    yield* pause(slice);

    // The floor, a finger over the rock: pale octagons with a teal dot where four meet, inside a terracotta border,
    // on one canvas pitched to face up (its local y runs to the door). The room's light is painted on it: dim along
    // the walls, a warm pool under the lantern, daylight in from the window, and a soft shadow under the furniture.
    const floorGeometry = yield* (function* () {
      const w = Math.round(2 * cx * FLOOR_PX), h = Math.round(2 * cz * FLOOR_PX), canvas = canvasOf(w, h), ctx = canvas.getContext("2d");
      const T = 0.3 * FLOOR_PX, rand = mulberry32(6113), col = (x) => (x + cx) * FLOOR_PX, row = (z) => (cz + z) * FLOOR_PX;
      for (let ty = 0; ty * T < h; ty++) for (let tx = 0; tx * T < w; tx++) {
        const rim = tx === 0 || ty === 0 || (tx + 1) * T >= w - 1 || (ty + 1) * T >= h - 1, v = rand();
        ctx.fillStyle = rim ? "#a9502f" : "#dcc296";
        ctx.fillRect(tx * T, ty * T, T, T);
        ctx.fillStyle = v < 0.5 ? `rgba(0,0,0,${(0.5 - v) * 0.2})` : `rgba(255,255,255,${(v - 0.5) * 0.14})`;
        ctx.fillRect(tx * T, ty * T, T, T);
        ctx.fillStyle = "rgba(60,40,24,0.55)";
        ctx.fillRect(tx * T, ty * T, T, 1); ctx.fillRect(tx * T, ty * T, 1, T);
      }
      for (let ty = 2; ty * T < h - T; ty++) for (let tx = 2; tx * T < w - T; tx++) {
        const x = tx * T, y = ty * T, r = T * 0.2;
        ctx.fillStyle = "#3c2818"; ctx.beginPath(); ctx.moveTo(x, y - r - 1); ctx.lineTo(x + r + 1, y); ctx.lineTo(x, y + r + 1); ctx.lineTo(x - r - 1, y); ctx.fill();
        ctx.fillStyle = (tx + ty) & 1 ? TEAL : "#1f8f7d"; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.fill();
      }
      yield* pause(slice);
      ctx.fillStyle = "#f0dcae"; ctx.fillRect(T - 2, T - 2, w - 2 * T + 4, 2); ctx.fillRect(T - 2, h - T, w - 2 * T + 4, 2); ctx.fillRect(T - 2, T - 2, 2, h - 2 * T + 4); ctx.fillRect(w - T, T - 2, 2, h - 2 * T + 4);
      const reach = 0.55 * FLOOR_PX;
      ctx.fillStyle = fall(ctx, 0, 0, 0, reach, DIM + "0.46)", DIM + "0)"); ctx.fillRect(0, 0, w, reach);
      ctx.fillStyle = fall(ctx, 0, h, 0, h - reach, DIM + "0.46)", DIM + "0)"); ctx.fillRect(0, h - reach, w, reach);
      ctx.fillStyle = fall(ctx, 0, 0, reach, 0, DIM + "0.46)", DIM + "0)"); ctx.fillRect(0, 0, reach, h);
      ctx.fillStyle = fall(ctx, w, 0, w - reach, 0, DIM + "0.46)", DIM + "0)"); ctx.fillRect(w - reach, 0, reach, h);
      // Each soft shadow is a blur, a step of its own.
      for (const [x0, z0, x1, z1] of lights.floor) {
        soft(ctx, 0.14 * FLOOR_PX, DIM + "0.62)", () => ctx.fillRect(col(x0), row(z0), col(x1) - col(x0), row(z1) - row(z0)));
        yield* pause(slice);
      }
      yield* pause(slice);
      // Daylight through the window, widening as it comes in and fading before the room's middle.
      soft(ctx, 0.2 * FLOOR_PX, "rgba(214,236,255,0.34)", () => { ctx.beginPath(); ctx.moveTo(col(-WINDOW.x + 0.2), h); ctx.lineTo(col(WINDOW.x - 0.2), h); ctx.lineTo(col(WINDOW.x + 0.1), row(0.5)); ctx.lineTo(col(-WINDOW.x - 0.1), row(0.5)); ctx.fill(); });
      const pool = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, 2.1 * FLOOR_PX);
      pool.addColorStop(0, WARM + "0.26)"); pool.addColorStop(1, WARM + "0)");
      ctx.fillStyle = pool; ctx.fillRect(0, 0, w, h);
      const geo = { verts: [-cx, -cz, 0.008, cx, -cz, 0.008, cx, cz, 0.008, -cx, cz, 0.008], faces: [{ i: [0, 1, 2, 3], color: [255, 255, 255], emissive: LAMP }], lines: [], castShadow: false };
      geo.imageSurface = { canvas, version: 1, rect: [-cx, -cz, 2 * cx, 2 * cz], background: null, tessellated: false, smooth: true };
      return geo;
    })();
    // Pitched a quarter turn the other way, the plane faces up: its local y runs to the door (-z), local z up.
    const floor = { geometry: floorGeometry, rotation: { x: -Math.PI / 2, y: 0, z: 0 } };
    yield* pause(slice);

    // Everything else in the room's frame. `room` is a box from two corners.
    const parts = [];
    const room = (x0, y0, z0, x1, y1, z1, color, emissive = 0) => parts.push(box({ w: x1 - x0, h: y1 - y0, d: z1 - z0, color, emissive, offset: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 } }));
    // The cornice's tiers: coral bodies just behind the tiled fronts, so their undersides show, wall by wall.
    for (const [y0, y1, d] of TIERS) {
      room(SIDE - d + 0.003, y0, -2.0, SIDE, y1, 2.0, CORAL_DARK);
      room(-SIDE, y0, -2.0, -SIDE + d - 0.003, y1, 2.0, CORAL_DARK);
      room(-dw - 2.0, y0, BACK - d + 0.003, dw + 2.0, y1, BACK, CORAL_DARK);
      room(-dw - 2.0, y0, -FRONT, dw + 2.0, y1, -FRONT + d - 0.003, CORAL_DARK);
    }
    // The corner pilasters: a coral shaft across each rounded corner, rounded bands up it, a stepped corbel under the
    // cornice. `diagonal` builds a part `out` metres proud of the shaft's face, centred on the corner's line.
    const diagonal = (sx, sz, y0, y1, length, proud, depth, color) => {
      const g = box({ w: length, h: y1 - y0, d: depth, color, offset: { x: 0, y: (y0 + y1) / 2, z: 0 } });
      turnedY(g, Math.atan2(sx, sz));
      const along = (CHAMFER / 2) * Math.SQRT2 - proud + depth / 2, ux = sx / Math.SQRT2, uz = sz / Math.SQRT2;
      // The corner line's middle, |x| - dw = |z| = CHAMFER / 2, then out along the diagonal.
      moved(g, sx * dw + ux * along, 0, uz * along);
      parts.push(g);
    };
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      diagonal(sx, sz, 0, HEIGHT, 0.95, 0, 0.6, CORAL);
      for (const y of [0.0, ZONE.dado - 0.02, 2.2]) diagonal(sx, sz, y, y + 0.07, 0.95, 0.025, 0.6, CORAL_LIGHT);
      [[3.2, 3.3, 0.04], [3.3, 3.4, 0.08], [3.4, 3.5, 0.12]].forEach(([y0, y1, p], k) => diagonal(sx, sz, y0, y1, 0.95, p, 0.6, k === 1 ? CORAL_LIGHT : CORAL_DARK));
    }
    // The doorway: coral jambs over the carved reveal, coral backs to the arch's tiled steps, and stepped corbels
    // carrying it at the shoulders.
    for (const s of [-1, 1]) {
      room(s > 0 ? half - 0.05 : -half - 0.2, 0, -FRONT - 0.36, s > 0 ? half + 0.2 : -half + 0.05, ARCH[0][1], -FRONT + 0.01, CORAL);
      room(s > 0 ? half - 0.06 : -half - 0.2, ARCH[0][1] - 0.06, -FRONT - 0.36, s > 0 ? half + 0.2 : -half + 0.06, ARCH[0][1], -FRONT + 0.015, CORAL_LIGHT);
      [[2.55, 2.65, 0.06], [2.65, 2.75, 0.12], [2.75, 2.85, 0.18]].forEach(([y0, y1, p], k) => {
        const x0 = s > 0 ? half - 0.02 : -half - 0.28, x1 = s > 0 ? half + 0.28 : -half + 0.02;
        room(x0, y0, -FRONT, x1, y1, -FRONT + p, k === 1 ? CORAL_LIGHT : CORAL);
      });
    }
    for (let k = 0; k < ARCH.length; k++) {
      const [x, y] = ARCH[k], inner = k + 1 < ARCH.length ? ARCH[k + 1][0] : 0;
      room(-x, y, -FRONT - 0.07, -inner, HEIGHT, -FRONT - 0.004, CORAL);
      room(inner, y, -FRONT - 0.07, x, HEIGHT, -FRONT - 0.004, CORAL);
    }
    // The doors, folded back flat to the corridor's walls just past the jambs: warm planks, a square grid of
    // battens and a round boss where they cross.
    for (const s of [-1, 1]) {
      const face = s * (half - 0.03), back = face + s * 0.06, z0 = -FRONT - 1.35, z1 = -FRONT - 0.4, top = ARCH[0][1] - 0.02;
      room(Math.min(face, back), 0.02, z0, Math.max(face, back), top, z1, WOOD);
      const proud = (depth) => [Math.min(face, face - s * depth), Math.max(face, face - s * depth)];
      const [bx0, bx1] = proud(0.018), cols = [z0 + 0.06, (z0 + z1) / 2, z1 - 0.06], rows = 7;
      for (const z of cols) room(bx0, 0.02, z - 0.025, bx1, top, z + 0.025, WOOD_DARK);
      for (let r = 0; r < rows; r++) {
        const y = 0.12 + r * (top - 0.24) / (rows - 1);
        room(bx0, y - 0.025, z0, bx1, y + 0.025, z1, WOOD_DARK);
        const [sx0, sx1] = proud(0.04);
        for (const z of cols) {
          room(sx0, y - 0.03, z - 0.02, sx1, y + 0.03, z + 0.02, BOSS);
          room(sx0, y - 0.02, z - 0.03, sx1, y + 0.02, z + 0.03, BOSS);
        }
      }
    }
    // The window: coral jambs over the carved reveal, a coral lintel stepping down at its corners, and a pale stone
    // sill with a lip.
    for (const s of [-1, 1]) {
      room(s > 0 ? WINDOW.x : -WINDOW.x - 0.22, WINDOW.sill - 0.1, BACK - 0.02, s > 0 ? WINDOW.x + 0.22 : -WINDOW.x, WINDOW.head + 0.1, BACK + 0.45, CORAL);
      room(s > 0 ? WINDOW.x - 0.32 : -WINDOW.x, WINDOW.head - 0.16, BACK - 0.01, s > 0 ? WINDOW.x : -WINDOW.x + 0.32, WINDOW.head, BACK + 0.4, CORAL);
      room(s > 0 ? WINDOW.x - 0.16 : -WINDOW.x, WINDOW.head - 0.32, BACK - 0.01, s > 0 ? WINDOW.x : -WINDOW.x + 0.16, WINDOW.head - 0.16, BACK + 0.4, CORAL_LIGHT);
    }
    room(-WINDOW.x - 0.2, WINDOW.head, BACK - 0.02, WINDOW.x + 0.2, WINDOW.head + 0.12, BACK + 0.45, CORAL_DARK);
    room(-WINDOW.x - 0.16, WINDOW.sill - 0.1, BACK - 0.14, WINDOW.x + 0.16, WINDOW.sill, BACK + 0.4, STONE);
    room(-WINDOW.x - 0.18, WINDOW.sill - 0.13, BACK - 0.17, WINDOW.x + 0.18, WINDOW.sill - 0.08, BACK - 0.12, STONE_SHADE);
    // The poster pilaster's coral cap.
    const capX0 = surroundSide > 0 ? front : -SIDE, capX1 = surroundSide > 0 ? SIDE : -front;
    room(capX0, SURROUND.y1, SURROUND.z0 - 0.02, capX1, SURROUND.y1 + 0.06, SURROUND.z1 + 0.02, CORAL);
    // The ceiling's ribbed beams over the bay lines: a deep middle, a stepped rib each side.
    for (let k = 1; k < 6; k++) {
      const x = -cx + k * (2 * cx / 6), z = -cz + k * (2 * cz / 6);
      room(x - 0.06, HEIGHT - 0.24, -cz, x + 0.06, HEIGHT, cz, CORAL);
      room(x - 0.1, HEIGHT - 0.12, -cz, x + 0.1, HEIGHT, cz, CORAL_DARK);
      room(-cx, HEIGHT - 0.24, z - 0.06, cx, HEIGHT, z + 0.06, CORAL);
      room(-cx, HEIGHT - 0.12, z - 0.1, cx, HEIGHT, z + 0.1, CORAL_DARK);
    }
    const trim = BL.headquartersDen.lamplit(noShadow(merge(...parts)));
    yield* pause(slice);

    // The lantern, under the middle beams' crossing: a chain of links from a ceiling rose, a six-sided iron roof and
    // base, a bar down each corner, amber panes lit from a pale flame, and a turned drop under it.
    const L = { y: 3.22, h: 0.42, r: 0.17 }, top = L.y + L.h, round = [], flat = [];
    const turn = (profile, segments, color, emissive = 0) => lathe({ profile, segments, color, emissive });
    for (let y = HEIGHT - 0.25, k = 0; y > top + 0.17; y -= 0.03, k++) round.push(moved(turnedY(turnedX(torus(0.017, 0.0045, IRON, 0, 8, 3), Math.PI / 2), k & 1 ? Math.PI / 2 : 0), 0, y, 0));
    round.push(moved(turn([[0, -0.04], [0.02, -0.035], [0.05, -0.02], [0.06, 0]], 10, IRON), 0, HEIGHT - 0.2, 0),
      moved(turn([[0.012, 0], [0.02, 0.02], [0.012, 0.045], [0, 0.05]], 8, IRON), 0, top + 0.135, 0),
      moved(turn([[0, -0.06], [0.01, -0.052], [0.02, -0.03], [0.008, -0.012], [0.016, 0]], 8, IRON), 0, L.y - 0.012, 0),
      moved(turn([[0, -0.08], [0.034, -0.055], [0.042, 0], [0.026, 0.07], [0, 0.1]], 8, "#fff2c0", 1), 0, L.y + 0.17, 0));
    flat.push(moved(turn([[0.235, 0], [0.22, 0.018], [0.07, 0.11], [0.03, 0.135], [0, 0.135]], 6, IRON), 0, top, 0), moved(turn([[0, 0], [0.235, 0]], 6, IRON), 0, top, 0),
      moved(turn([[L.r - 0.004, -0.012], [L.r + 0.03, -0.012], [L.r + 0.03, 0.012], [L.r - 0.004, 0.012], [L.r - 0.004, -0.012]], 6, IRON), 0, L.y, 0),
      moved(turn([[0, 0], [L.r, 0]], 6, "#ffd27a", 1), 0, L.y - 0.004, 0),
      moved(turn([[L.r - 0.012, 0], [L.r - 0.012, L.h * 0.3], [L.r - 0.012, L.h * 0.7], [L.r - 0.012, L.h]], 6, (t) => t > 0.33 && t < 0.67 ? "#ffd98a" : "#f7a83e", 1), 0, L.y, 0));
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; flat.push(box({ w: 0.016, h: L.h, d: 0.016, color: IRON, offset: { x: Math.cos(a) * L.r, y: L.y + L.h / 2, z: Math.sin(a) * L.r } })); }
    const lantern = noShadow(shaded(round, flat));
    return { walls, ceiling, floor, trim, lantern };
  });
  BL.headquartersDenShell = { build, ZONE, TIERS };
})();
