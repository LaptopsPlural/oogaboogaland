(() => {
  "use strict";

  const BL = window.BL;
  const { geometry, pushVert, face } = BL.models;
  const { hexToRgb } = BL.math;

  const rnd = (x, y, z) => {
    let n = Math.imul(x + 11, 73856093) ^ Math.imul(y + 7, 19349663) ^ Math.imul(z + 5, 83492791);
    n = Math.imul(n ^ (n >>> 15), 2246822519);
    n ^= n >>> 13;
    return ((n >>> 0) % 1000) / 1000;
  };

  const greyTips = (v, grey, x0, x1, y0, y1, z0, z1, chance) => {
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++)
          if (rnd(x, y, z) < chance) v.set(x, y, z, grey);
  };

  const boulderGeometry = (h) => {
    const geo = geometry();
    const u = h / 16;
    const rings = [
      { y: 1, r: 1.7 },
      { y: 2, r: 2.5 },
      { y: 4, r: 3.1 },
      { y: 6, r: 2.8 },
      { y: 7, r: 1.9 }
    ];
    const segments = 8;
    const colors = ["#777777", "#686868", "#929292", "#555555"];
    const vertices = [];

    for (let r = 0; r < rings.length; r++) {
      const ring = [];
      for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const wobble = 1 + 0.08 * Math.sin(i * 4 + r * 2);
        ring.push(pushVert(
          geo,
          Math.cos(angle) * rings[r].r * wobble * u,
          rings[r].y * u,
          Math.sin(angle) * rings[r].r * wobble * u
        ));
      }
      vertices.push(ring);
    }

    const bottom = pushVert(geo, 0, 0.5 * u, 0);
    const top = pushVert(geo, 0, 7.5 * u, 0);

    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      face(geo, [bottom, vertices[0][i], vertices[0][next]], hexToRgb(colors[i % 4]));
      for (let r = 0; r < rings.length - 1; r++) {
        face(geo, [
          vertices[r][i],
          vertices[r + 1][i],
          vertices[r + 1][next],
          vertices[r][next]
        ], hexToRgb(colors[(i + r) % 4]));
      }
      face(
        geo,
        [vertices[rings.length - 1][i], top, vertices[rings.length - 1][next]],
        hexToRgb(colors[(i + 2) % 4])
      );
    }
    return geo;
  };

  BL.characters.add({
    handle: "Global-DSB",
    joined: 1761945600,
    lastCommit: 1796540000,

    look: {
      bald: true,
      hairless: true,
      cleanShaven: true,
      noBrow: true,
      noPupils: true,
      face: "none",
      height: 1.10,
      skin: "#ed3025",
      hair: "#ed3025",
      fur: "#ed3025",
      eyeColor: "#ffffff",
      eyeGlow: 0
    },

    voice: {
      poke: "GLOBAL LOVES CAVEMAN LAND!",
      idle: [
        "Global loves rocks!",
        "Global is happy!",
        "Where is Global's boulder?",
        "Global likes red!",
        "Global smash big rock!",
        "Global wants cookies!",
        "Caveman Global is here!"
      ]
    },

    dress: {
      skull(k, v) {
        const red = k.color("#ed3025");
        const dark = k.color("#b91d18");
        const orange = k.color("#ff8c00");
        const grey = k.color("#b5b5b5");
        const redJ = k.jit(red, dark, 0.1);

        v.fill(-1, 7, 0, 7, -1, 5, redJ);

        greyTips(v, grey, 0, 6, 7, 7, -1, 5, 0.35);
        greyTips(v, grey, 0, 6, 0, 7, -1, -1, 0.22);
        greyTips(v, grey, -1, -1, 2, 7, 0, 5, 0.2);
        greyTips(v, grey, 7, 7, 2, 7, 0, 5, 0.2);

        v.set(3, 3, 6, orange);
        v.set(2, 3, 6, orange);
        v.set(4, 3, 6, orange);
        v.set(3, 2, 6, orange);
        v.set(3, 4, 6, orange);
        v.set(3, 3, 7, orange);
        v.set(2, 3, 7, orange);
        v.set(4, 3, 7, orange);
        v.set(3, 2, 7, orange);
        v.set(3, 4, 7, orange);

        return true;
      },

      eyes(k, v) {
        const white = k.color("#ffffff");
        const black = k.color("#080808");
        const tooth = k.color("#f0e6bd");
        const brokenTooth = k.color("#b8aa78");

        for (const x0 of [1, 4]) {
          for (let dx = 0; dx < 2; dx++) {
            for (let y = 4; y <= 6; y++) {
              v.set(x0 + dx, y, 5, white);
              k.eyeCells.push([x0 + dx, y]);
            }
          }
        }

        v.set(1, 5, 6, black);
        v.set(5, 5, 6, black);

        v.set(0, 7, 6, black);
        v.set(1, 7, 6, black);
        v.set(2, 6, 6, black);
        v.set(6, 7, 6, black);
        v.set(5, 7, 6, black);
        v.set(4, 6, 6, black);

        v.fill(1, 5, 0, 1, 6, 6, black);
        v.set(0, 0, 6, black);
        v.set(6, 0, 6, black);
        v.set(0, 1, 6, black);
        v.set(6, 1, 6, black);

        v.set(1, 1, 6, tooth);
        v.set(1, 0, 6, tooth);
        v.set(3, 1, 6, tooth);
        v.set(3, 0, 6, tooth);
        v.set(5, 1, 6, brokenTooth);

        return true;
      },

      torso(k, v) {
        const red = k.color("#ed3025");
        const dark = k.color("#b91d18");
        const grey = k.color("#b5b5b5");
        const tan = k.color("#d9a441");
        const spot = k.color("#4a2a0c");
        const redJ = k.jit(red, dark, 0.1);

        v.fill(0, 7, 0, 7, 0, 5, redJ);
        greyTips(v, grey, 0, 6, 5, 6, 0, 4, 0.25);

        const LOIN_TOP = 2;
        v.fill(0, 7, 0, LOIN_TOP, 0, 5, tan);

        for (let x = 0; x <= 7; x++)
          for (let y = 0; y <= LOIN_TOP; y++)
            for (let z = 0; z <= 5; z++)
              if (rnd(x + 40, y, z) < 0.34) v.set(x, y, z, spot);

        return true;
      },

      club(k) {
        return {
          default: boulderGeometry(k.h),
          rest: { x: 0, y: Math.PI / 2, z: 0.24 },
          carry: { x: 0, y: Math.PI / 2, z: 0.95 }
        };
      }
    }
  });
})();
