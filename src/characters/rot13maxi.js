(() => {
  "use strict";
  const BL = window.BL;
  const { box, lathe, tube, torus, merge, moved, turnedX, turnedY, turnedZ, cached } = BL.models;
  const { createNode, addChild } = BL.scene;
  const b = (w, h, d, color, x, y, z, emissive) => box({ w, h, d, color, emissive, offset: { x, y, z } });
  const onHead = (k, geo) => addChild(k.parts.head, createNode({ scale: { x: k.h, y: k.h, z: k.h }, geometry: geo }));
  const byH = (make) => {
    const memo = new Map();
    return (h) => {
      if (!memo.has(h)) memo.set(h, make(h / 16));
      return memo.get(h);
    };
  };
  const arms = (k, sleeve, from, hand) => {
    const v = BL.models.makeVox(), s = k.color(sleeve), f = hand ? k.color(hand) : k.skinJ;
    v.fill(-1, 3, 0, 1, -1, 3, f);
    v.fill(0, 2, 2, 7, 0, 2, from <= 7 ? s : k.skinJ);
    if (from > 2 && from <= 7) v.fill(0, 2, 2, from - 1, 0, 2, k.skinJ);
    v.fill(-1, 3, 8, 10, -1, 3, s);
    k.parts.armR.geometry = k.parts.armL.geometry = k.vg(v, { x: -1.5 * k.u, y: -11 * k.u, z: -1.5 * k.u });
  };
  const legs = (k, cloth, boot) => {
    const v = BL.models.makeVox();
    v.fill(0, 3, 2, 4, 0, 3, k.color(cloth));
    v.fill(0, 3, 0, 1, 0, 5, k.color(boot));
    k.parts.legR.geometry = k.parts.legL.geometry = k.vg(v, { x: -2 * k.u, y: -5 * k.u, z: -2.5 * k.u });
  };
  const hat = cached(() => merge(
    lathe({ profile: [[0.52, 0.44], [0.5, 0.48], [0.3, 0.5], [0.27, 0.7], [0.19, 0.95], [0.1, 1.15], [0.03, 1.3], [0, 1.32]], segments: 8, color: "#4b2c8a" }),
    lathe({ profile: [[0.305, 0.5], [0.31, 0.57], [0.285, 0.58], [0.28, 0.51]], segments: 8, color: "#f2c230" }),
    b(0.07, 0.07, 0.02, "#f2c230", 0.08, 0.78, 0.2, 0.5), b(0.05, 0.05, 0.02, "#f2c230", -0.1, 0.65, 0.25, 0.5),
    b(0.05, 0.05, 0.02, "#f2c230", 0.03, 1.0, 0.11, 0.5), b(0.06, 0.06, 0.02, "#f2c230", -0.17, 0.9, -0.05, 0.5)));
  const GOLD = "#f2c230", GOLD_DK = "#b88a1a", WOOD = "#3b2416", CATK = "#1b1b21", CATM = "#2d2d36", PURP = "#3a2470";
  const disc = (r, y0, y1, color, emissive) => lathe({ profile: [[0, y0], [r, y0], [r, y1], [0, y1]], segments: 12, color, emissive });
  const staff = byH((u) => {
    const s = (w, h, d, color, x, y, z, emissive) => b(w * u, h * u, d * u, color, x * u, y * u, z * u, emissive);
    const ring = (R, r, color, y, emissive) => moved(torus(R * u, r * u, color, emissive || 0, 12, 6), 0, y * u, 0);
    const shaft = [
      disc(0.42 * u, -3 * u, 15 * u, WOOD),
      lathe({ profile: [[0, -3.9 * u], [0.22 * u, -3.7 * u], [0.5 * u, -3.1 * u], [0.5 * u, -2.7 * u], [0, -2.7 * u]], segments: 8, color: GOLD }),
      disc(0.52 * u, -1 * u, 2.5 * u, PURP),
      ring(0.53, 0.07, "#22134a", -0.3), ring(0.53, 0.07, "#22134a", 0.6), ring(0.53, 0.07, "#22134a", 1.5),
      ring(0.52, 0.14, GOLD, -1.1), ring(0.52, 0.14, GOLD, 2.6), ring(0.46, 0.1, GOLD, 6.5), ring(0.46, 0.1, GOLD, 9.5)
    ];
    for (let i = 0; i < 26; i++) {
      const y = 2.9 + i * 0.44, a = i * 0.75;
      shaft.push(turnedY(s(0.2, 0.34, 0.24, i % 2 ? GOLD : GOLD_DK, 0.42, y, 0), a));
    }
    shaft.push(disc(1.25 * u, 11.7 * u, 11.95 * u, GOLD), disc(0.95 * u, 11.95 * u, 12.15 * u, PURP), ring(0.95, 0.06, GOLD, 12.15));
    for (let i = 0; i < 13; i++) shaft.push(turnedY(s(0.12, 0.1, 0.28, "#22134a", 1.08, 11.97, 0), (i / 13) * Math.PI * 2));
    for (let i = 0; i < 4; i++) shaft.push(turnedY(s(0.26, 0.26, 0.26, "#8ff05a", 1.2, 11.83, 0, 0.9), (i / 4) * Math.PI * 2 + 0.4));
    shaft.push(lathe({ profile: [[0.42 * u, 14.4 * u], [0.6 * u, 14.8 * u], [1.15 * u, 15.4 * u], [1.25 * u, 15.75 * u], [0, 15.75 * u]], segments: 10, color: GOLD }));
    shaft.push(ring(1.05, 0.1, "#7a3cff", 15.35, 0.6));
    for (let i = 0; i < 6; i++) shaft.push(turnedY(s(0.2, 0.2, 0.2, "#8ff05a", 1.22, 15.6, 0, 0.9), (i / 6) * Math.PI * 2));
    const tail = [];
    for (let i = 0; i < 12; i++) {
      const t = i / 11, a = Math.PI + t * Math.PI * 2.2, r = 0.75 + 0.15 * Math.sin(t * Math.PI);
      tail.push(turnedY(s(0.42 - 0.12 * t, 0.5, 0.42 - 0.12 * t, i > 9 ? "#3a3a46" : CATK, r, 15.9 - t * 3.6, 0), a));
    }
    const head = [
      s(1.9, 1.3, 1.6, CATK, 0, 16.4, -0.1),
      s(1.5, 0.5, 1.3, CATK, 0, 15.95, -0.1),
      s(2.4, 2, 2, CATK, 0, 18.1, 0),
      s(2.8, 0.9, 1.5, CATK, 0, 17.55, 0.1),
      s(1.1, 0.65, 0.45, CATM, 0, 17.6, 1.1),
      s(0.4, 0.28, 0.2, "#e58aa0", 0, 17.98, 1.12),
      s(0.12, 0.3, 0.1, "#111", 0, 17.4, 1.36),
      s(0.6, 0.48, 0.16, "#8ff05a", -0.58, 18.45, 1.02, 0.9), s(0.6, 0.48, 0.16, "#8ff05a", 0.58, 18.45, 1.02, 0.9),
      s(0.13, 0.42, 0.06, "#0b0b0d", -0.58, 18.45, 1.11), s(0.13, 0.42, 0.06, "#0b0b0d", 0.58, 18.45, 1.11),
      s(0.7, 0.14, 0.12, CATM, -0.58, 18.82, 1.0), s(0.7, 0.14, 0.12, CATM, 0.58, 18.82, 1.0),
      s(0.85, 0.6, 0.6, CATK, -0.72, 19.35, -0.1), s(0.85, 0.6, 0.6, CATK, 0.72, 19.35, -0.1),
      s(0.5, 0.55, 0.42, CATK, -0.78, 19.9, -0.1), s(0.5, 0.55, 0.42, CATK, 0.78, 19.9, -0.1),
      s(0.22, 0.3, 0.3, CATK, -0.82, 20.3, -0.1), s(0.22, 0.3, 0.3, CATK, 0.82, 20.3, -0.1),
      s(0.42, 0.65, 0.08, "#e58aa0", -0.72, 19.55, 0.22), s(0.42, 0.65, 0.08, "#e58aa0", 0.72, 19.55, 0.22),
      ring(1.08, 0.14, GOLD, 16.95),
      s(0.85, 0.85, 0.1, GOLD, 0, 16.35, 0.75), s(0.62, 0.62, 0.14, "#f7931a", 0, 16.35, 0.8, 0.3),
      s(0.2, 0.3, 0.06, "#fff3d6", 0, 16.35, 0.88)
    ];
    for (const side of [-1, 1]) for (const [y, tilt] of [[17.85, 0.12], [17.62, -0.08]]) {
      head.push(moved(turnedZ(s(1.1, 0.06, 0.06, "#f4f1ea", 0, 0, 0), side * tilt), side * 1.55 * u, y * u, 1.0 * u));
    }
    for (let i = 0; i < 11; i++) {
      const t = i / 10, a = 0.55 + t * 2.5, w = 0.25 + 0.3 * Math.sin(t * Math.PI);
      head.push(moved(turnedZ(s(0.55, w, 0.3, GOLD, 0, 0, 0, 0.35), a), Math.cos(a) * 2.05 * u, (18.1 + Math.sin(a) * 2.05) * u, -0.95 * u));
    }
    for (const [x, y, k] of [[1.75, 20.3, 0.42], [-2.35, 16.7, 0.32], [2.25, 16.9, 0.26]]) {
      head.push(moved(turnedZ(s(k, k, 0.15, "#fff3a0", 0, 0, 0, 1), Math.PI / 4), x * u, y * u, -0.95 * u));
    }
    const top = moved(turnedY(moved(merge(...head, ...tail), 0, -15 * u, 0), -Math.PI / 2), 0, 15 * u, 0);
    return merge(...shaft, top);
  });
  const robes = new Map();
  const robe = (k) => {
    const key = k.h + ":" + k.legH;
    if (!robes.has(key)) {
      const h = k.h, foot = -k.legH + 0.03 * h;
      const hem = foot + 0.05 * h;
      robes.set(key, merge(
        lathe({ profile: [[0.31 * h, foot], [0.3 * h, hem], [0.27 * h, -0.15 * h], [0.25 * h, 0.04 * h], [0.24 * h, 0.1 * h]], segments: 8, color: "#3a2470" }),
        lathe({ profile: [[0.315 * h, foot - 0.005 * h], [0.317 * h, hem], [0.302 * h, hem + 0.002 * h], [0.3 * h, foot]], segments: 8, color: "#f2c230" }),
        b(0.05 * h, 0.05 * h, 0.01 * h, "#f2c230", 0.1 * h, -0.3 * h, 0.27 * h, 0.5),
        b(0.05 * h, 0.05 * h, 0.01 * h, "#f2c230", -0.04 * h, -0.18 * h, 0.258 * h, 0.5),
        b(0.04 * h, 0.04 * h, 0.01 * h, "#f2c230", 0.12 * h, -0.3 * h, -0.27 * h, 0.5)));
    }
    return robes.get(key);
  };
  const PU = 0.0075, PAL = ["#f6f4ee", "#141414"], LEAN = 0.21, LIFT = 0.55;
  const BUDDY = { body: [74, 22, ["......................kkkkkk", "....................kkkkkkkkkk", "..................kkkklwwwwlkkkk", "................kkkklwwwwwwwwlkkk", "..............kkkkwwwwwwwwwwwwllkk", ".........kkkkkkkwwwwwwwwwwwwwwwllkk", "........kkkkkkllwwwwwwwwwwwwwwwwlkk", ".......kkllllllllwwwwwwwwwwwwwwwlkk", ".......kkllllllllwwwwwwwwwwwwwwwwlkk", "......kkllllllwllwwwwwwwwwwwwwwwwlkk", "......kklllllwwwlwlwwwwllllllwwwwlkk", ".......kklllwwwlllllwwlllllllllwwlkk", ".......kkllllllllllwwlllllllllllwlkk", ".......kkllllllllwwwwllllllllwllwlkk", "......kkwwwwlllwwlwwwllllllllwllwkk", "......kkwwwllllllllwllllllllwwllwkk", ".....kklwwwwwlllllwwlllllllwwwlllkk", ".....kkllllllwwwwwwwwlllllwwwllwlkk", "....kkllllllllllllwwwwllllllllwwlkk", "....kkwwwwllllllllllllwwwwllwwwwlkk", "...kklwwwwwwwwwwlllllllllwwwwwwllkk", "...kkwwwwwwwwwwwwwwwwllllllwwwwlkk", "..kklwwwwwwwwwwwwwwwwwwwwwwwwwwlkk", "..kkwwwwwwwwwwwwwwwwwwwwwwwwwwwlkk", ".kklwwwwwwwwwwwwwwwwwwwwwwwwwwlkk", ".kklwwwwwwwwwwwwwwwwwwwwwwwwwwlkk", "kklwwwwwwwwwwwwwwwwwwwwwwwwwwwlkk", "kklwwwwwwwwwwwwwwwwwwwwwwwwwwlkk", "kkwwwwwwwwwwwwwwwwwwllwwwwwwwlkk", "kkwwwwwwwwwwwwwwwwwwllwwlwwwwkk", "kkwwwwwwwwwwwwwwwwwlllwlllwwlkk", "kkwwwwwwwwwwwwwwwwwllwwlllwwlkk....................kkkk", "kkwwwwwwwwwwwwwwwwwllwwllwwwkk....................kkwwkkk", "kkwwwwwwwwwwwwwwwwwllwlllwwlkk...................kklwwwkk", "kkwwwwwwwwwwwwwwwwwllwlllwwkk...................kklwwwwkk", "kkwwwwwwwwwwwwwwwwllwwllwwwkk..................kklwwwwwkk", "kkwwwwwwwwwwwwwwwwllwlllwwlkk.................kklwwwwwkk", "kkwwwwwwwwwwwwwwwwllwllwwwlkk................kklwwwwwwkk", "kkwwwwwwwwwwwwwwwwlwlllwwwlkk...kkkkk.......kklwwwwwwkk", "kkwwwwwwwwwwwwwwwllwllwwwwllkkkkkkkkkkkk...kklwwwwwwkk", "kkwwwwwwwwwwwwwwwllwllwwwwlllkkklwwllkkkk..kkwwwwwwlkk", "kkwwwwwwwwwwwwwwwlllllwwwwlllwwwllwwwwllkkkkwwwwwwlkk", "kkwwwwwwwwwwwwwwwlwllwwwwwllwwwwlllwwwwwlkkwwwwwwlkk", "kkwwwwwwwwwwwwwwllwllwwwwwwwwwwwwllllwwwllwwwwwwllkk", "kkwwwwwwwwwwwwwwllwllwwwwwwwwwlllllllllllwwwwwwllkk", "kkwwwwwwwwwwwwlllwwwllwwwwwwwwllllllllllllwwwwwlkk", "kklwwwwwwwwwwllwwwwwwllwwwwwwwwwwwwwwwlllllwwwwllkk", ".kkwwwwwwwwwwlllwwllwllwwwwwwwwwwwwwwwwwllllwwwwwlkkk", ".kkwwwwwwwwwwllllwllllwwwwwwwwwwwwwwwwwwwllllwwwwwwwkk", ".kklwwwwwwwwwwwllllwllwwwwwwwwwwwllwwwwwwwlllwwwwwwwkk", ".kklwwwwwwwwwwwwllwwwwwwwwwwwwwwwllwwwwwwwllllwwllkkk", "..kklwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwlllwwwkk", "...kklwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwlllwwwwkk", "...kklwwwwwwwwwwwwwwwwwwwwwwwwllwwwwwwwwwwwlllwwwwwk", "....kkllwwwwwwwwwwwwwwwwwwwwwwllwwwwwwwwwwwlllwwwwwkk", ".....kkllwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwlkkkwwwkk", "......kklllwwwwwwwwwwwwwwwwwwwllwwwwwwwwwwwkkkkkkkkk", "......kkllllwwwwwwwwwwwwwwwwwwllwwwwwwwwwwkk....kk", "..........kkkklwwwwwwwwwwwwwwwwwwwwwwwwwwkkk", "..........kkkkkkllwwwwwwwwwwwwwwlwwwwwwlkk", "..............kkkkkkllwwwwwwwwwwllwwwwlkk", "................kkkkkll....kwwwwwwwwkkkk", "....................kkl....kkkkkkkkkkkk", "............................kkkkkkkk"]],
    a: [1, 10, [".k", "kkk.....kkwww", "kwkk...kklwwk", "kkwkk..kkwwkk", "kkwwkkkkwwkk", ".kwwwkkwwkk", ".kwwwwwwkk", ".kkwwwwkk", "..kwwwlkk", "..kklkkk", "...kkkk", "....k"]],
    b: [0, 9, ["........lwwl", "........lwwk", "......kkwwkk", "kkkkkkklwwkk", "kkkkkklwwwk", "kkllllwwwkk", "kklwwwwwwkk", ".kkwwwwwkk", ".kklwwwwkk", "..kkwwwkk", "..kklwwkk", "...kklkk", "....kkk", ".....k"]] };
  const shape = (key, t, lift) => cached(() => {
    const [r0, c0, rows] = BUDDY[key], v = BL.models.makeVox();
    rows.forEach((row, i) => {
      for (let j = 0; j < row.length; j++) {
        const ch = row[j];
        if (ch === ".") continue;
        for (let x = -t; x <= t; x++) v.set(x, r0 - i, c0 - j, ch === "k" || (ch === "l" && (x === t || x === -t)) ? 1 : 0);
      }
    });
    const geo = moved(turnedX(BL.models.voxelGeometry(v, { unit: PU, palette: PAL, origin: { x: -PU / 2, y: 0, z: -PU / 2 } }), LEAN), 0, lift * PU, 0);
    geo.voxel = null;
    return geo;
  });
  const buddyParts = { body: shape("body", 2, LIFT), a: shape("a", 1, 0), b: shape("b", 1, 0) };
  const buddy = (k) => {
    const node = createNode({ position: { x: 0.75 * k.h, y: -k.legH, z: -0.15 * k.h }, geometry: buddyParts.body() });
    const c = Math.cos(LEAN), s = Math.sin(LEAN);
    const at = (x, y, z, geometry) => {
      const n = createNode({ position: { x: x * PU, y: (y * c - z * s + LIFT) * PU, z: (y * s + z * c) * PU }, geometry });
      addChild(node, n);
      return n;
    };
    node.legs = [at(1, 16, 15, buddyParts.a()), at(-1, 13, -2, buddyParts.b()), at(0, 13, -2), at(0, 16, 15)];
    node.packAt = { y: 48 * PU, z: -11 * PU, scale: 0.4 };
    return node;
  };
  const DRESS = {
    torso(k, v) {
      v.fill(0, 8, 3, 7, 0, 5, k.color("#3a2470"));
      v.fill(3, 5, 5, 6, 5, 5, k.color("#f2c230"));
      v.set(4, 6, 5, k.color("#8a6a14"));
      v.fill(0, 8, 0, 2, 0, 5, k.color("#3a2470"));
    },
    gear(k) { arms(k, "#3a2470", 2); legs(k, "#3a2470", "#2a1a10"); },
    extras(k) {
      addChild(k.root, createNode({ geometry: robe(k) }));
      k.parts.dog = buddy(k);
      addChild(k.root, k.parts.dog);
    },
    club: (k) => ({ default: staff(k.h), rest: { x: 0, y: Math.PI / 2, z: 0.24 }, carry: { x: 0, y: Math.PI / 2, z: 0.95 } }),
    hatNodes(k) { onHead(k, hat()); }
  };
  BL.characters.add({
    handle: "rot13maxi",
    display: "Rijndael",
    joined: 1796256000,
    lastCommit: 1796256000,
    look: {
      skin: "#e3b48c",
      hair: "#e6e6e6",
      fur: "#3a2470",
      face: "beard",
      stoneAxe: true,
      height: 1.0
    },
    voice: {
      poke: "Bbtn obbtn!",
      idle: [
        "Rot thirteen twice. Very secure.",
        "Cat say yes to covenant.",
        "Ooga want OP_CAT. Ooga want cat.",
        "Ooga make tiny wizard on rock.",
        "Ooga encrypt name. Nobody guess.",
        "Bitcoin is for wizards, Ooga."
      ]
    },
    dress: DRESS
  });
})();
