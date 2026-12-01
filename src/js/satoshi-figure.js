// The shape of Satoshi's Temple statue (a replica of Valentina Picozzi's statue in Lugano, made with her permission),
// as a signed-distance figure: the Temple (timechain-room-temple.js) cuts its steel plates from it, and Cold Storage
// (poker-ice.js) bakes its ice copy from it. Shared by both deferred groups, so it loads with the page.
(() => {
  "use strict";
  const BL = window.BL;
  // A hooded figure sitting on the floor at a laptop, at life size in metres, facing -z with its seat on y 0: the trunk
  // slouched in one C-curve from seat to neck, shoulders 0.58 m up and 0.47 m across with the trapezius sloping up to a
  // neck 0.12 m thick, upper arms hanging 0.32 m straight down to elbows at the height of the knee tops, forearms
  // reaching forward to hands on the keys, thighs rising 15 degrees to knees that carry the laptop, shins crossing back
  // under them. The head is bowed 46 degrees over the screen, its face smooth inside a hood that drapes over the nape.
  // It is one smooth surface: every part a signed distance (negative inside), limbs tapering from joint to joint, each
  // part blending into its neighbours over a few centimetres, as a body in a hoodie does.
  const bound = (fn, cx, cy, cz, R) => Object.assign(fn, { cx, cy, cz, R });
  const ell = (cx, cy, cz, rx, ry, rz, p = 0, yw = 0) => {
    const yc = Math.cos(-yw), ys = Math.sin(-yw), pc = Math.cos(p), ps = Math.sin(p);
    return bound((x, y, z) => {
      let dx = x - cx, dy = y - cy, dz = z - cz;
      if (yw) { const nx = dx * yc + dz * ys; dz = -dx * ys + dz * yc; dx = nx; }
      if (p) { const ny = dy * pc - dz * ps; dz = dy * ps + dz * pc; dy = ny; }
      const ax = dx / rx, ay = dy / ry, az = dz / rz, bx = ax / rx, by = ay / ry, bz = az / rz;
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az), k1 = Math.sqrt(bx * bx + by * by + bz * bz);
      return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
    }, cx, cy, cz, Math.max(rx, ry, rz));
  };
  // A limb: a cone with rounded ends, radius `ra` at a and `rb` at b.
  const limb = (ax, ay, az, ra, bx, by, bz, rb) => {
    const bax = bx - ax, bay = by - ay, baz = bz - az, l2 = bax * bax + bay * bay + baz * baz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
    return bound((x, y, z) => {
      const pax = x - ax, pay = y - ay, paz = z - az, yy = pax * bax + pay * bay + paz * baz, zz = yy - l2;
      const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy, x2 = qx * qx + qy * qy + qz * qz;
      const y2 = yy * yy * l2, z2 = zz * zz * l2, k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
      if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - ra;
    }, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, Math.sqrt(l2) / 2 + Math.max(ra, rb));
  };
  const PARTS = [
    // The trunk, slouched as a man sits on the floor at a laptop: the pelvis tipped back and the spine one C-curve, its
    // lower back rounded and nearly upright, curving forward over the shoulder blades into the neck.
    ell(0, 0.11, 0.005, 0.18, 0.11, 0.13), ell(0, 0.22, 0, 0.165, 0.15, 0.13, 0.1), ell(0, 0.37, -0.025, 0.17, 0.14, 0.13, 0.2),
    ell(0, 0.47, -0.05, 0.175, 0.12, 0.13, 0.35), ell(0, 0.55, -0.065, 0.17, 0.08, 0.1, 0.6),
    // The shoulders: the deltoids and the trapezius sloping up to the neck.
    ell(0.185, 0.55, -0.14, 0.06, 0.065, 0.065), ell(-0.185, 0.55, -0.14, 0.06, 0.065, 0.065),
    limb(0.03, 0.64, -0.1, 0.05, 0.17, 0.585, -0.14, 0.045), limb(-0.03, 0.64, -0.1, 0.05, -0.17, 0.585, -0.14, 0.045),
    // The neck, head and hood, the hood's back draped over the nape and its collar round the neck.
    limb(0, 0.6, -0.11, 0.06, 0, 0.725, -0.211, 0.052),
    ell(0, 0.752, -0.268, 0.077, 0.1, 0.1, 0.8), ell(0, 0.682, -0.246, 0.056, 0.062, 0.064, 0.8),
    ell(0, 0.784, -0.251, 0.1, 0.125, 0.125, 0.8), limb(0, 0.74, -0.16, 0.055, 0, 0.6, -0.06, 0.06), ell(0, 0.65, -0.14, 0.11, 0.06, 0.09, 0.5),
    // The arms in their sleeves, and the hands flat on the keys.
    limb(0.19, 0.555, -0.14, 0.056, 0.21, 0.27, -0.15, 0.046), limb(-0.19, 0.555, -0.14, 0.056, -0.21, 0.27, -0.15, 0.046),
    limb(0.21, 0.27, -0.15, 0.046, 0.1, 0.29, -0.36, 0.036), limb(-0.21, 0.27, -0.15, 0.046, -0.1, 0.29, -0.36, 0.036),
    ell(0.08, 0.292, -0.41, 0.04, 0.016, 0.07, 0, -0.3), ell(-0.08, 0.292, -0.41, 0.04, 0.016, 0.07, 0, 0.3),
    // The legs: thighs tapering from hip to knee, shins from knee to ankle, crossing; the feet.
    limb(0.09, 0.1, 0, 0.085, 0.27, 0.21, -0.38, 0.06), limb(-0.09, 0.1, 0, 0.085, -0.27, 0.21, -0.38, 0.06),
    limb(0.27, 0.205, -0.38, 0.056, -0.13, 0.06, -0.3, 0.036), limb(-0.27, 0.205, -0.38, 0.056, 0.13, 0.06, -0.44, 0.036),
    ell(-0.22, 0.045, -0.36, 0.045, 0.04, 0.12, 0, 0.8), ell(0.21, 0.045, -0.5, 0.045, 0.04, 0.12, 0, -0.8)
  ];
  const BLEND = 0.045, smin = (a, b) => { const h = Math.max(BLEND - Math.abs(a - b), 0) / BLEND; return Math.min(a, b) - h * h * BLEND * 0.25; };
  // The laptop: its base on the knees and its screen tipped back, each a box (middle, half sizes, tilt about x).
  const LAPTOP = [[0, 0.272, -0.39, 0.22, 0.011, 0.15, 0], [0, 0.44, -0.572, 0.22, 0.16, 0.012, -0.2]].map((b) => [...b, Math.cos(-b[6]), Math.sin(-b[6])]);
  // Whether a point is in the body, given the parts that can reach it (`near`).
  const inside = (x, y, z, parts = PARTS) => {
    for (const [cx, cy, cz, hx, hy, hz, , c, s] of LAPTOP) { const dy = y - cy, dz = z - cz; if (Math.abs(x - cx) < hx && Math.abs(dy * c - dz * s) < hy && Math.abs(dy * s + dz * c) < hz) return true; }
    // Starting a little outside changes no answer, and lets every part farther than that be skipped.
    let d = 0.2;
    for (const f of parts) {
      const ex = x - f.cx, ey = y - f.cy, ez = z - f.cz;
      if (Math.sqrt(ex * ex + ey * ey + ez * ez) - f.R > d + BLEND) continue;
      d = smin(d, f(x, y, z));
      if (d < -BLEND) return true;
    }
    return d < 0;
  };
  // The parts that can reach the line along z through (x, y): any other is farther than `inside` ever looks, so
  // leaving it out changes no answer.
  const near = (x, y) => PARTS.filter((f) => Math.sqrt((x - f.cx) * (x - f.cx) + (y - f.cy) * (y - f.cy)) - f.R <= 0.2 + BLEND);
  BL.satoshiFigure = Object.freeze({ PARTS, LAPTOP, BLEND, inside, near });
})();
