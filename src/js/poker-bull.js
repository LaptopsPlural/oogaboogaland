// The Ember Den's cast-metal Charging Bull, after Arturo Di Modica's Wall Street sculpture.
// Model space faces +x. The weight is on the planted foreleg, with the opposite hoof drawn back.
(() => {
  "use strict";
  const BL = window.BL,
    M = BL.models,
    rgb = BL.math.hexToRgb;
  const ORANGE = rgb("#f7931a"),
    COPPER = rgb("#d16a17"),
    POLISH = rgb("#ffa849"),
    CREASE = rgb("#74340f");

  // Hoof centres, shared by the leg casting and its cloven toes. The near foreleg
  // braces the chest while the opposite hind hoof stands forward under the belly.
  const foreX = side => side > 0 ? .88 : .27;
  const hindX = side => side > 0 ? -1.54 : -1.15;

  // Sculpt the barrel, brisket, bent legs and muscles as a single skin. Each ellipsoid touches only its
  // own grid bounds. The zero crossing of an edge is shared by its four neighbouring surface cells.
  const casting = lite => {
    const step = lite ? 0.088 : 0.052,
      ox = -2.4,
      oy = -0.15,
      oz = -1.4;
    const nx = Math.ceil(4.9 / step),
      ny = Math.ceil(3.4 / step),
      nz = Math.ceil(2.8 / step),
      plane = nx * ny;
    const field = new Float32Array(plane * nz).fill(1);
    // rx follows the long axis in the xy plane, tilted by 'a' about z.
    const clay = (cx, cy, cz, rx, ry, rz, a = 0, blend = 0.115, hollow = false) => {
      const c = Math.cos(a),
        s = Math.sin(a),
        scale = Math.min(rx, ry, rz);
      const pad = 1 + (blend + step * 2) / scale;
      const ex = Math.hypot(c * rx, s * ry) * pad,
        ey = Math.hypot(s * rx, c * ry) * pad,
        ez = rz * pad;
      const bounds = (mid, ext, origin, size) => [
        Math.max(0, Math.floor((mid - ext - origin) / step)),
        Math.min(size - 1, Math.ceil((mid + ext - origin) / step))
      ];
      const [xl, xh] = bounds(cx, ex, ox, nx),
        [yl, yh] = bounds(cy, ey, oy, ny),
        [zl, zh] = bounds(cz, ez, oz, nz);
      for (let z = zl; z <= zh; z++)
        for (let y = yl; y <= yh; y++) {
          const dz = (oz + z * step - cz) / rz,
            dy = oy + y * step - cy;
          for (let x = xl; x <= xh; x++) {
            const dx = ox + x * step - cx,
              u = (dx * c + dy * s) / rx,
              v = (dy * c - dx * s) / ry;
            const d = (Math.sqrt(u * u + v * v + dz * dz) - 1) * scale,
              i = x + y * nx + z * plane;
            const prev = hollow ? -field[i] : field[i],
              h = Math.max(blend - Math.abs(d - prev), 0);
            const joined = Math.min(prev, d) - (h * h) / (4 * blend);
            field[i] = hollow ? -joined : joined;
          }
        }
    };
    const limb = (x0, y0, x1, y1, z, width, depth, blend) => {
      const dx = x1 - x0, dy = y1 - y0;
      clay((x0 + x1) / 2, (y0 + y1) / 2, z, Math.hypot(dx, dy) / 2 + width * 0.55, width, depth, Math.atan2(dy, dx), blend);
    };
    clay(-0.25, 1.5, -0.04, 1.32, 0.61, 0.5, -0.04);
    clay(-1.04, 1.53, -0.13, 0.74, 0.71, 0.56, 0.14);
    clay(0.49, 1.62, 0.065, 0.78, 0.91, 0.65, -0.2);
    clay(0.99, 1.45, 0.09, 0.74, 0.57, 0.48, -0.71);
    clay(1.45, 1.13, 0.13, 0.5, 0.45, 0.41, -0.71);
    clay(1.71, 0.91, 0.14, 0.47, 0.265, 0.3, -0.66);
    clay(1.93, 0.76, 0.145, 0.26, 0.2, 0.315, -0.32, 0.065);
    clay(1.77, 0.69, 0.14, 0.3, 0.14, 0.25, -0.38, 0.06);
    clay(0.92, 1.04, 0.07, 0.49, 0.18, 0.16, -0.8);
    // The scrotal neck gathers into two offset lobes beneath the rump.
    clay(-1.36, 1.04, -0.1, 0.27, 0.38, 0.22, -0.24, 0.08);
    for (const side of [-1, 1]) {
      clay(-1.44 + side * 0.025, 0.70 + side * 0.034, -0.10 + side * 0.14, 0.285, 0.365, 0.19, -0.22, 0.034);
      clay(0.82, 1.68, 0.07 + side * 0.46, 0.52, 0.15, 0.18, -0.63, 0.055);
      clay(-0.79, 1.62, -0.09 + side * 0.45, 0.49, 0.19, 0.14, 1.05, 0.065);
      clay(1.44, 1.01, 0.14 + side * 0.31, 0.28, 0.16, 0.14, -0.64, 0.06);
      clay(1.95, 0.76, 0.145 + side * 0.19, 0.223, 0.17, 0.161, -0.34, 0.04);
      const foot = foreX(side), foreZ = side*.50, knee = side > 0 ? .78 : .39;
      // Scapula buried in the barrel; a broad triceps runs into a narrower, braced forearm.
      clay(.46,1.66,.06+side*.40,.77,.36,.33,-.94);
      limb(.56,1.58,.37,1.08,foreZ,.30,.245,.11);
      limb(.40,1.12,knee,.62,foreZ,.21,.185,.085);
      clay(knee+.025,.62,foreZ,.173,.16,.165,1.22,.057);
      limb(knee,.59,foot-.075,.235,foreZ,.126,.132,.05);
      clay(foot-.075,.226,foreZ,.145,.137,.146,-.85,.043);
      limb(foot-.075,.22,foot,.115,foreZ,.112,.129,.045);

      // The broad haunch folds forward at the stifle and back to the point of the hock.
      // Keep the cannon narrower below it so the joint reads in silhouette.
      const hind = hindX(side), rearZ = -.10+side*.46;
      const stifle = side > 0 ? -.91 : -.73, hock = hind-.10;
      clay(-1.08,1.53,-.1+side*.37,.72,.44,.355,1.28);
      limb(-1.19,1.57,stifle,1.02,rearZ,.31,.252,.10);
      limb(stifle,1.03,hock,.55,rearZ,.212,.18,.075);
      clay(hock-.032,.565,rearZ,.182,.13,.144,-1.20,.046);
      limb(hock,.51,hind-.055,.216,rearZ,.119,.125,.05);
      clay(hind-.058,.209,rearZ,.137,.127,.14,-.86,.044);
      limb(hind-.055,.205,hind,.105,rearZ,.109,.122,.045);
      clay(1.51, 1.17, 0.13 + side * 0.3, 0.245, 0.116, 0.135, -0.44, 0.055);
      clay(2.12, 0.82, 0.145 + side * 0.17, 0.11, 0.069, 0.073, -0.43, 0.024, true);
    }
    const g = M.geometry(),
      // A quad reads back at most one z plane and one row from its current surface cell.
      cells = new Int32Array(plane + nx + 1),
      strides = [1, nx, plane];
    const corners = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
    for (let z = 0; z < nz - 1; z++)
      for (let y = 0; y < ny - 1; y++)
        for (let x = 0; x < nx - 1; x++) {
          const i = x + y * nx + z * plane,
            inside = field[i] < 0;
          let corner = 1;
          while (corner < 8 && (field[i + corners[corner]] < 0) === inside) corner++;
          if (corner === 8) continue;
          let px = 0,
            py = 0,
            pz = 0,
            hits = 0;
          for (let k = 0; k < 8; k++)
            for (let a = 0; a < 3; a++) {
              if (k & (1 << a)) continue;
              const d = field[i + corners[k]],
                next = field[i + corners[k] + strides[a]];
              if (d < 0 === next < 0) continue;
              const t = d / (d - next);
              px += (k & 1) + (a === 0 ? t : 0);
              py += ((k >> 1) & 1) + (a === 1 ? t : 0);
              pz += (k >> 2) + (a === 2 ? t : 0);
              hits++;
            }
          cells[i % cells.length] = M.pushVert(g, ox + (x + px / hits) * step, oy + (y + py / hits) * step, oz + (z + pz / hits) * step);
          for (let a = 0; a < 3; a++) {
            if (field[i + strides[a]] < 0 === inside) continue;
            const u = strides[(a + 1) % 3],
              v = strides[(a + 2) % 3];
            const quad = [cells[i % cells.length], cells[(i - u) % cells.length], cells[(i - u - v) % cells.length], cells[(i - v) % cells.length]];
            M.face(g, inside ? quad : quad.reverse(), ORANGE);
          }
        }
    return g;
  };

  // A taper swept along a cubic centreline gives the horns their continuous change in curvature,
  // and the lashed tail, ears and brow folds a silhouette even across the room.
  const detail = (g, knots, color, axis, steps, sides) => {
    const rings = [];
    const point = (i, t) => {
      const a = knots[Math.max(0, i - 1)],
        b = knots[i],
        c = knots[i + 1],
        d = knots[Math.min(knots.length - 1, i + 2)];
      return b.map((v, j) => v + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * v + 4 * c[j] - d[j] + t * (3 * v - 3 * c[j] + d[j] - a[j]))));
    };
    for (let k = 0; k <= (knots.length - 1) * steps; k++) {
      const i = Math.min(knots.length - 2, Math.floor(k / steps)),
        t = k / steps - i;
      const p = point(i, t),
        prev = point(i, t - 0.002),
        next = point(i, t + 0.002);
      const tangent = next.slice(0, 3).map((v, j) => v - prev[j]),
        len = Math.hypot(...tangent);
      const [tx, ty, tz] = tangent.map(v => v / len);
      let ax = axis[0],
        ay = axis[1],
        az = axis[2],
        dot = ax * tx + ay * ty + az * tz;
      ax -= dot * tx;
      ay -= dot * ty;
      az -= dot * tz;
      const mag = Math.hypot(ax, ay, az);
      ax /= mag;
      ay /= mag;
      az /= mag;
      const bx = ty * az - tz * ay,
        by = tz * ax - tx * az,
        bz = tx * ay - ty * ax,
        row = [];
      for (let j = 0; j < sides; j++) {
        const angle = (j * 2 * Math.PI) / sides,
          a = Math.cos(angle) * Math.max(0.001, p[3]),
          b = Math.sin(angle) * Math.max(0.001, p[4]);
        row.push(M.pushVert(g, p[0] + a * ax + b * bx, p[1] + a * ay + b * by, p[2] + a * az + b * bz));
      }
      const last = rings[rings.length - 1];
      if (last)
        for (let j = 0; j < sides; j++) {
          const n = (j + 1) % sides;
          M.face(g, [last[j], last[n], row[n], row[j]], color);
        }
      rings.push(row);
    }
    M.face(g, rings[0].slice().reverse(), color);
    M.face(g, rings[rings.length - 1], color);
  };

  const build = lite => {
    const g = casting(lite),
      steps = lite ? 2 : 4,
      sides = lite ? 8 : 14;
    const along = (knots, color, axis) => detail(g, knots, color, axis, steps, sides);
    for (const side of [-1, 1]) {
      // Curl outward from the poll, up and forward, with the polished tips above the forehead.
      const paired = (rows, color, axis) => along(rows.map(([x, y, z, a, b]) => [x, y, 0.14 + side * z, a, b]), color, axis);
      paired(
        [
          [1.38, 1.44, 0.2, 0.19, 0.18],
          [1.42, 1.45, 0.43, 0.16, 0.15],
          [1.47, 1.49, 0.65, 0.119, 0.117],
          [1.55, 1.63, 0.87, 0.081, 0.083],
          [1.67, 1.83, 0.96, 0.039, 0.04],
          [1.79, 1.99, 0.94, 0.002, 0.002]
        ],
        POLISH,
        [1, 0, 0]
      );
      paired(
        [[1.24, 1.36, 0.27, 0.07, 0.07], [1.18, 1.33, 0.46, 0.16, 0.066], [1.1, 1.32, 0.62, 0.13, 0.054], [1.02, 1.36, 0.7, 0.008, 0.008]],
        COPPER,
        [1, 0, 0]
      );
      paired(
        [[1.48, 1.25, 0.331, 0.018, 0.019], [1.56, 1.23, 0.356, 0.065, 0.035], [1.64, 1.18, 0.351, 0.03, 0.027], [1.69, 1.15, 0.322, 0.005, 0.008]],
        CREASE,
        [0, 1, 0]
      );
      paired(
        [[1.45, 1.26, 0.331, 0.009, 0.01], [1.53, 1.285, 0.362, 0.035, 0.034], [1.64, 1.227, 0.358, 0.03, 0.027], [1.7, 1.174, 0.322, 0.005, 0.008]],
        COPPER,
        [0, 1, 0]
      );
      paired([[1.76,0.745,0.256,0.006,0.005],[1.90,0.672,0.302,0.014,0.012],[2.038,0.647,0.269,0.014,0.011],[2.14,0.668,0.185,0.003,0.005]],CREASE,[0,1,0]);
      // Each claw has a short heel, a sloping toe wall and a level bearing surface.
      // The two toes meet at the coronet but separate toward the front of the hoof.
      for (const [x,z] of [[foreX(side),side*.50],[hindX(side),-.10+side*.46]]) {
        for (const toe of [-1,1]) {
          const ring = (y,heel,tip,width,splay) => {
            const outline = [[heel,.02],[heel+.023,width*.79],[.07,width],
              [tip-.033,width*.91],[tip,width*.42],[tip-.017,.012],[.025,0]];
            const row = outline.map(([dx,dz]) => M.pushVert(g,x+dx,y,z+toe*(dz+splay*Math.max(0,dx))));
            return toe > 0 ? row : row.reverse();
          };
          const sole = ring(0,-.135,.235,.153,.14);
          const wall = ring(.045,-.139,.238,.155,.14);
          const crown = ring(.154,-.106,.128,.128,.07);
          for (const [lo,hi,tone] of [[sole,wall,CREASE],[wall,crown,COPPER]]) {
            for (let j=0;j<lo.length;j++) {
              const k=(j+1)%lo.length;
              M.face(g,[lo[j],lo[k],hi[k],hi[j]],tone);
            }
          }
          M.face(g,sole.slice().reverse(),CREASE);
          M.face(g,crown,COPPER);
        }
      }
    }
    along(
      [
        [-1.48, 1.9, -0.15, 0.13, 0.12],
        [-1.72, 2.01, -0.19, 0.091, 0.086],
        [-1.9, 2.26, -0.17, 0.073, 0.07],
        [-1.97, 2.57, -0.07, 0.061, 0.058],
        [-1.86, 2.8, 0.06, 0.055, 0.05],
        [-1.64, 2.86, 0.13, 0.06, 0.053],
        [-1.49, 2.72, 0.17, 0.096, 0.072],
        [-1.46, 2.55, 0.17, 0.076, 0.054],
        [-1.38, 2.44, 0.15, 0.005, 0.006]
      ],
      ORANGE,
      [0, 0, 1]
    );
    g.smooth = true;
    g.tintedMetal = 0.8;
    return g;
  };
  BL.pokerBull = { build };
})();
