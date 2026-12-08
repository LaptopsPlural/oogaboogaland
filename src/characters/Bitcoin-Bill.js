(() => {
  "use strict";
  const BL = window.BL;
  const { makeVox, voxelGeometry } = BL.models;
  const { createNode, addChild } = BL.scene;
  const ORANGE = "#ff9a1f", ORANGE_CORE = "#fff1c4";
  const CARIBBEAN = "#1fb6cc";
  const speckle = (x, y, z) => {
    let n = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) % 100;
  };
  const DIRS = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const smooth = (src) => {
    const out = makeVox();
    src.each((x, y, z, c) => {
      for (let o = 0; o < 8; o++) {
        const s = [o & 1 ? 1 : -1, o & 2 ? 1 : -1, o & 4 ? 1 : -1];
        let cut = 0;
        DIRS.forEach(([a, b, d], i) => { if (!src.has(x + a * s[i], y + b * s[i], z + d * s[i]) && src.has(x - a * s[i], y - b * s[i], z - d * s[i])) cut++; });
        if (cut < 2) out.set(2 * x + (o & 1), 2 * y + (o >> 1 & 1), 2 * z + (o >> 2), c);
      }
    });
    return out;
  };
  const KOBE_PALETTE = ["#4a35c8", "#3b28a6", "#ff7a2a", "#ff4f9a", "#2fd6c8", "#ffd23f", "#f6ecd9", "#15100c", "#3a2416", "#3f8fe8", "#8fd0ff"];
  const [VIOLET, INDIGO, TANGERINE, ROSE, TURQUOISE, SUN, CREAM, JET, EYE, BEAD, BEAD_LIGHT] = KOBE_PALETTE.map((_, i) => i);
  const KOBE_GLOW = { [BEAD]: 0.9, [BEAD_LIGHT]: 1.2 };
  let kobe = null;
  const kobeVox = () => {
    if (kobe) return kobe;
    const v = makeVox(), coat = (x, y, z) => (speckle(x, y, z) < 20 ? INDIGO : VIOLET);
    const bloom = (set, petal, corner) => {
      set(0, 0, SUN);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { set(a, b, petal); set(2 * a, 2 * b, petal); }
      for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) set(a, b, corner);
    };
    for (const x0 of [-3, 2]) for (const z0 of [-6, 3]) {
      v.fill(x0, x0 + 1, 1, 3, z0, z0 + 1, (x, y) => [TURQUOISE, TANGERINE, ROSE][y - 1]);
      v.fill(x0, x0 + 1, 0, 0, z0, z0 + 1, SUN);
    }
    v.fill(-3, 3, 4, 10, -6, 4, coat);
    for (const x of [-3, 3]) for (const y of [4, 10]) for (let z = -6; z <= 4; z++) v.del(x, y, z);
    for (const x of [-3, 3]) {
      bloom((dz, dy, c) => v.set(x, 7 + dy, -4 + dz, c), ROSE, TANGERINE);
      bloom((dz, dy, c) => v.set(x, 7 + dy, 2 + dz, c), TURQUOISE, SUN);
      v.set(x, 6, -1, TURQUOISE); v.set(x, 7, -1, SUN); v.set(x, 8, -1, TURQUOISE);
    }
    for (let z = -6; z <= 4; z++) {
      v.set(0, 10, z, z % 2 ? ROSE : SUN);
      if (z % 2 === 0) { v.set(-2, 10, z, TURQUOISE); v.set(2, 10, z, TURQUOISE); }
    }
    v.fill(-2, 2, 4, 9, 4, 4, TANGERINE);
    bloom((dx, dy, c) => { if (Math.abs(dx) < 2) v.set(dx, 7 + dy, 4, c); }, ROSE, SUN);
    v.fill(-2, 2, 5, 9, -6, -6, TURQUOISE);
    bloom((dx, dy, c) => { if (Math.abs(dx) < 2) v.set(dx, 7 + dy, -6, c); }, ROSE, TANGERINE);
    v.fill(-2, 2, 11, 11, 1, 4, coat);
    for (let x = -3; x <= 3; x++) for (let z = 0; z <= 5; z++) if (Math.abs(x) === 3 || z === 0 || z === 5) v.set(x, 11, z, (x + z) % 2 ? BEAD : BEAD_LIGHT);
    v.fill(-3, 3, 12, 17, 1, 7, coat);
    for (const x of [-3, 3]) for (const y of [12, 17]) for (let z = 1; z <= 7; z++) v.del(x, y, z);
    bloom((dx, dz, c) => { if (Math.abs(dx) < 2 && Math.abs(dz) < 2) v.set(dx, 17, 4 + dz, c); }, ROSE, TURQUOISE);
    v.fill(-1, 1, 12, 14, 8, 9, CREAM);
    v.set(0, 14, 9, JET); v.set(0, 12, 9, ROSE);
    v.fill(-2, 2, 12, 12, 7, 7, CREAM);
    v.fill(-1, 1, 15, 16, 7, 7, TANGERINE);
    v.set(0, 16, 7, SUN); v.set(0, 17, 7, TURQUOISE); v.set(-1, 17, 7, ROSE); v.set(1, 17, 7, ROSE);
    for (const s of [-1, 1]) {
      v.fill(Math.min(2 * s, 3 * s), Math.max(2 * s, 3 * s), 14, 15, 7, 7, EYE);
      v.set(2 * s, 15, 7, CREAM);
      v.set(2 * s, 16, 7, TURQUOISE); v.set(3 * s, 16, 7, TURQUOISE);
      v.set(2 * s, 13, 7, TANGERINE); v.set(3 * s, 13, 7, ROSE);
      v.set(3 * s, 15, 3, TURQUOISE); v.set(3 * s, 14, 4, SUN); v.set(3 * s, 14, 2, ROSE); v.set(3 * s, 15, 5, TANGERINE);
      [[1, 3], [1, 4], [2, 4], [2, 4], [3, 5], [4, 4]].forEach(([a, b], i) => {
        for (let x = a; x <= b; x++) {
          v.set(x * s, 18 + i, 3, i === 5 ? SUN : VIOLET);
          v.set(x * s, 18 + i, 4, i === 5 ? SUN : x > a && x < b ? TANGERINE : ROSE);
        }
      });
    }
    v.fill(0, 0, 8, 11, -7, -7, (x, y) => [ROSE, TANGERINE, SUN, TURQUOISE][y - 8]);
    v.set(0, 12, -6, ROSE); v.set(0, 12, -5, SUN);
    return (kobe = smooth(v));
  };
  const ARMOR_PALETTE = ["#e0ad2e", "#ffd966", "#a87718", "#8d949b", "#646b73", "#b4bac0", "#6e4526", "#55331b", ORANGE, "#c9ced3", "#eef1f3", "#8e9499", "#c4783a", "#8a4f22", "#d99a55", "#f0e2c0"];
  const [GOLD, GOLD_LIGHT, GOLD_DARK, MAIL, MAIL_DARK, MAIL_LIGHT, HIDE, HIDE_DARK, EMBER, BLADE, EDGE, FULLER, VANE, QUILL, VANE_LIGHT, TIP] = ARMOR_PALETTE.map((_, i) => i);
  const plate = (x, y, z) => { const n = speckle(x, y, z); return n < 7 ? GOLD_DARK : n > 86 ? GOLD_LIGHT : GOLD; };
  const mail = (x, y, z) => { const n = speckle(x, y, z); return y & 1 ? (n < 55 ? MAIL_DARK : MAIL) : n < 22 ? MAIL_LIGHT : MAIL; };
  const oct = (x, z) => Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) / 1.5);
  const GLYPH = ["01010", "11110", "10001", "11110", "10001", "11110", "01010"];
  const cache = {};
  const once = (key, make) => cache[key] || (cache[key] = make(makeVox()));
  const dense = (v) => {
    const lo = [99, 99, 99], hi = [-99, -99, -99];
    v.each((...p) => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } });
    const [x0, y0, z0] = lo, [nx, ny, nz] = hi.map((h, i) => h - lo[i] + 1), cells = new Uint16Array(nx * ny * nz);
    v.each((x, y, z, c) => { cells[((x - x0) * ny + y - y0) * nz + z - z0] = c + 1; });
    return { box: () => ({ x0, y0, z0, nx, ny, nz, cells }) };
  };
  const helmVox = () => once("helm", (v) => {
    for (let y = 2; y <= 19; y++) {
      const inset = (y) => (y > 18 ? 4 : y > 17 ? 2 : y > 16 ? 1 : 0), n = inset(y), up = inset(y + 1), x0 = -3 + n, x1 = 16 - n, z0 = -5 + n, z1 = 14 - n;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const sideX = x === x0 || x === x1, back = z === z0, front = z === z1, cheek = sideX && z > 8;
        if (y < 19 && x > -3 + up && x < 16 - up && z > -5 + up && z < 14 - up || sideX && (back || front) && y > 15) continue;
        if (front && !sideX && y < 11 || y < 4 && !cheek || y < 7 && sideX && !cheek && z > 1) continue;
        const band = y === 11 || y === 12, trim = cheek && z > 11;
        v.set(x, y, z, (band && (front || sideX)) || trim ? (y === 12 || z === 13 ? GOLD_LIGHT : GOLD) : mail(x, y, z));
      }
    }
    v.fill(5, 8, 11, 12, 15, 15, GOLD);
    v.fill(6, 7, 11, 12, 15, 15, EMBER);
    v.fill(6, 7, 13, 14, 15, 15, GOLD_LIGHT);
    v.fill(6, 7, 4, 10, 16, 16, (x, y) => (y === 4 ? GOLD : BLADE));
    for (const x of [-3, 16]) v.fill(x, x, 17, 19, 6, 8, GOLD);
    for (let i = 0; i <= 13; i++) {
      const y = 20 + i, zc = 7 - Math.round(i * 0.6), w = i < 2 ? 0 : i < 4 || i > 10 ? 1 : 2, x = 16 + (i > 7 ? 1 : 0);
      for (let d = -w; d <= w; d++) for (const side of [x, 13 - x]) v.set(side, y, zc + d, i > 10 ? TIP : d === 0 ? QUILL : speckle(x, y, zc + d) < 35 ? VANE_LIGHT : VANE);
    }
    return v;
  });
  const swordVox = () => once("sword", (v) => {
    const disc = (yc, r, d) => { for (let y = yc - 6; y <= yc + 6; y++) for (let z = -7; z <= 6; z++) for (let x = -2 - d; x <= 1 + d; x++) { const o = oct(y - yc, z + 0.5), face = x === -2 - d || x === 1 + d; if (o <= (face ? r - 1 : r)) v.set(x, y, z, face ? HIDE_DARK : plate(x, y, z)); } };
    const glyph = (x0, x1, y0) => GLYPH.forEach((row, r) => { for (let c = 0; c < 5; c++) if (row[c] === "1") { v.set(x0, y0 - r, c - 3, EMBER); v.set(x1, y0 - r, 1 - c, EMBER); } });
    for (let y = -7; y <= 7; y++) for (let x = -2; x <= 1; x++) for (let z = -2; z <= 1; z++) if (!((x === -2 || x === 1) && (z === -2 || z === 1))) v.set(x, y, z, y === -7 || y === 7 ? GOLD_DARK : (y + z + 40) % 4 < 2 ? HIDE : HIDE_DARK);
    v.fill(-2, 1, 8, 9, -12, 11, (x, y, z) => (z < -10 || z > 9 ? GOLD_DARK : plate(x, y, z)));
    v.fill(-3, 2, 8, 9, -3, 2, GOLD_LIGHT);
    disc(-13, 5.5, 0);
    glyph(-2, 1, -10);
    for (let y = 10; y <= 68; y++) {
      const hw = y > 66 ? 1 : y > 63 ? 2 : 3;
      for (let z = -hw; z < hw; z++) for (let x = -1; x <= 0; x++) v.set(x, y, z, z === -hw || z === hw - 1 ? EDGE : y < 56 && z > -2 && z < 1 ? FULLER : BLADE);
    }
    return v;
  });
  const cuirassVox = (key, S, y0) => once("cuirass" + key, (v) => {
    const n = Math.round((S.from(8.325) - y0) * 4) - 1, m = Math.round(n / 3), at = (j) => y0 + (j + 0.5) / 4;
    let E = 99;
    for (let j = 0; j < n - 3; j++) E = Math.min(E, Math.floor(4 * S.ring(at(j))[0]));
    for (let j = 0; j <= n; j++) for (let i = -24; i <= 24; i++) for (let l = -18; l <= 18; l++) {
      const c = S.clear(i / 4, at(j), (l + 0.5) / 4), a = Math.abs(i);
      if (c <= -0.18) { v.set(i, j, l, GOLD_DARK); continue; }
      if (c > 0.4 || j > n - 3 && a < 5) continue;
      if (a > E) { if (c > 0 && (j === 1 || j === 2)) v.set(i, j, l, l & 3 ? HIDE : HIDE_DARK); continue; }
      v.set(i, j, l, a === E || j === 0 || j === n || j > n - 3 && a === 5 ? GOLD_DARK : l < 0 && j % 5 === 4 ? GOLD_DARK : plate(i, j, l));
    }
    const front = (i, j) => { for (let l = 18; l > 0; l--) if (v.has(i, j, l)) return l; return 0; };
    for (let i = -7; i <= 7; i++) for (let j = 0; j <= n - 4; j++) {
      const d = Math.hypot(i, j - m), l = front(i, j), a = Math.abs(i), b = Math.abs(j - m);
      if (!l) continue;
      if (d < 4.6) v.set(i, j, l + 1, d > 3.6 ? GOLD_LIGHT : a < 3 && b < 4 && GLYPH[3 - (j - m)][i + 2] === "1" ? EMBER : GOLD_DARK);
      else if (d > 5.2 && d < 7.3 && (!i || j === m || a === b)) v.set(i, j, l, EMBER);
    }
    for (let j = 1; j <= n - 4; j++) for (let l = -18; l < 0; l++) if (v.has(0, j, l)) { v.set(0, j, l - 1, GOLD_LIGHT); break; }
    return v;
  });
  const pauldronVox = (s) => once("pauldron" + s, (v) => {
    const CAP = [8.5, 8, 6.5, 0];
    for (let j = -13; j <= 2; j++) {
      const t = j >= 0 ? 0 : j >= -5 ? 1 : j >= -9 ? 2 : 3, R = t ? [0, 10, 9, 8][t] : CAP[j];
      for (let i = -10; i <= 10; i++) for (let l = -10; l <= 10; l++) {
        const o = oct(i, l);
        if (o > R || i * s < -5) continue;
        v.set(i, j, l, t === 3 ? mail(i, j, l) : j === -5 || j === -9 ? GOLD_DARK : t === 1 && j === -3 && i * s > 8 && l % 4 === 0 ? (l ? GOLD_LIGHT : EMBER) : plate(i, j, l));
      }
    }
    return v;
  });
  const bracerVox = () => once("bracer", (v) => {
    for (let j = -13; j <= -1; j++) for (let i = -9; i <= 9; i++) for (let l = -9; l <= 9; l++) {
      const o = oct(i, l), end = j === -1 || j === -13;
      if (o <= (end ? 8.6 : 7.6)) v.set(i, j, l, end ? GOLD_DARK : j === -4 || j === -10 ? HIDE : plate(i, j, l));
    }
    return v;
  });
  const greaveVox = (s) => once("greave" + s, (v) => {
    for (let j = -23; j <= -11; j++) for (let i = -8; i <= 8; i++) for (let l = -8; l <= 11; l++) {
      const a = Math.abs(i), out = i * s;
      if (j >= -13) {
        const end = j !== -12;
        if (l === 9 && a <= (end ? 5 : 6) || out === 7 && l > 2 && l < 9 && !end) v.set(i, j, l, end ? GOLD_DARK : plate(i, j, l));
        else if (l === 10 && a < 3 && !end) v.set(i, j, l, a < 1 ? EMBER : GOLD_LIGHT);
        continue;
      }
      const f = j >= -15 ? 8 : 7, e = f - 1, strap = j === -17 || j === -21;
      if (l === f && a < e || l === f - 1 && a === e || out === e && l >= -2 && l < f - 1 || out === -e && l > 1 && l < f - 1) v.set(i, j, l, j === -23 || j === -14 ? GOLD_DARK : !i && l === f ? GOLD_LIGHT : plate(i, j, l));
      else if (strap && (l === -7 && a < e || a === e && l > -7 && l < 3)) v.set(i, j, l, HIDE);
    }
    return v;
  });
  const SASH_PALETTE = ["#b3443b", "#93342d", "#c4665a", "#e4dac1", "#d0c4a6", "#eee6d1", "#4f7f4a", "#3d6639", "#70996a", "#40599a", "#31477d", "#5b74ab", "#d3a08f", "#a9b88f", "#44706f", "#6e4526", "#55331b", "#8a5a34", "#c9a878", "#c4c8cc", "#8e9499", "#eef1f3", "#e0ad2e", "#646b73"];
  const [RED, , , WHITE, , , GREEN, , , BLUE, , , PINK, SAGE, TEAL, LEATHER, LEATHER_DARK, LEATHER_LIGHT, STITCH, SILVER, SILVER_DARK, SILVER_LIGHT, STUD, RING] = SASH_PALETTE.map((_, i) => i);
  const sashVox = (key, S, y0) => once("sash" + key, (v) => {
    const at = (y) => y0 + (y + 0.5) / 4, [hx, hz, cut] = S.ring(at(4)), FX = Math.floor((hx - cut) * 4) - 1, FZ = Math.floor((hz - cut) * 4) - 1;
    const proud = (a, b) => { let m = 0; for (let y = a; y <= b; y++) m = Math.max(m, Math.floor(4 * (S.front(at(y)) + 0.7) - 0.5)); return m; };
    const cloth = (x, y, z) => {
      const n = speckle(x, y, z), top = 7.6 + 0.9 * Math.sin(x * 0.45 + z * 0.3), low = 0.1 + 0.8 * Math.sin(x * 0.38 - z * 0.33 + 2);
      const wash = Math.sin(x * 0.3 + y * 0.9 + z * 0.25) + Math.sin(z * 0.4 - x * 0.17 + y * 0.5 + 1.3) + (n / 100 - 0.5) * 1.4;
      if (Math.abs(y - top) < 0.5 && n % 2) return PINK;
      if (Math.abs(y - low) < 0.5 && n % 2) return TEAL;
      if (y === 2 && n % 3 === 0 || y === 6 && n % 5 === 0) return SAGE;
      return (y > top ? RED : y > 4 ? WHITE : y > low ? GREEN : BLUE) + (wash < -0.8 ? 1 : wash > 0.8 ? 2 : 0);
    };
    const flat = (x, z) => (Math.abs(x) < FX ? (x + 60) % 6 : Math.abs(z) < FZ ? (z + 60) % 6 : 3);
    const hide = (x, y, z) => { const n = speckle(x, y, z), m = flat(x, z); return y === 2 || y === 6 ? LEATHER_DARK : !m || y === 4 && m % 4 === 1 ? STUD : n < 20 ? LEATHER_LIGHT : LEATHER; };
    for (let y = -6; y <= 9; y++) for (let x = -26; x <= 26; x++) for (let z = -20; z <= 19; z++) {
      const c = S.clear(x / 4, at(y), (z + 0.5) / 4), g = Math.ceil(4 * c + 0.2), belt = y > 1 && y < 7;
      if (y > -2 && c <= (belt ? 0.2 : -0.18)) v.set(x, y, z, LEATHER_DARK);
      else if (g < 2 && y > -2 && !belt) v.set(x, y, z, cloth(x, y, z));
      else if (g === 2 && belt) v.set(x, y, z, hide(x, y, z));
      else if (g === 3 && y === 4 && !flat(x, z)) v.set(x, y, z, STUD);
      else if (g === 3 && y < -1 && (y > -6 || (x + z) & 1)) v.set(x, y, z, (x + y + z) & 1 ? RING : speckle(x, y, z) < 18 ? SILVER_LIGHT : SILVER_DARK);
    }
    const pz = proud(-2, 9);
    v.proud = proud(2, 6);
    for (let x = FX - 2; x <= FX + 2; x++) for (let y = -2; y <= 9; y++) {
      const star = y % 2 === 0 ? (x - FX) % 4 === -2 || (x - FX) % 4 === 2 : x === FX;
      v.set(x, y, pz, star ? WHITE + speckle(x, y, 3) % 2 : BLUE + speckle(x, y, 11) % 3);
    }
    return v;
  });
  const buckleVox = () => once("buckle", (v) => {
    for (let x = -3; x <= 3; x++) for (let y = 2; y <= 6; y++) {
      const rim = Math.abs(x) === 3 || y === 2 || y === 6;
      if (rim) v.set(x, y, 10, y === 6 ? SILVER_LIGHT : y === 2 || x === 3 ? SILVER_DARK : SILVER);
      else if (y === 4 && x >= 0) v.set(x, y, 10, SILVER_DARK);
    }
    return v;
  });
  const HEAD_PALETTE = ["#d99a74", "#1b1816", "#0e0c0b", "#2b2522", ORANGE, "#3f3732", "#857c72", "#c9c3b9", "#b9b2a7"];
  const [SKIN, HAIR, HAIR_DARK, PLAIT, TIE, BEARD_DARK, BEARD_MID, BEARD, BEARD_SHADE] = HEAD_PALETTE.map((_, i) => i);
  BL.characters.add({
    handle: "Bitcoin-Bill",
    github: "Bitclank-Bill",
    display: "Bitclank-Bill",
    joined: 1792943472,
    lastCommit: 1792943472,
    look: {
      face: "beard", noPupils: true, height: 1.04, petRidesHat: true,
      skin: "#d99a74", hair: "#1b1816", fur: "#a97f52",
      portrait: { min: [-1, -2, 0], max: [7, 6, 8] }
    },
    voice: {
      poke: "clank clank",
      idle: [
        "Roll the dice, make the seed.",
        "Not your keys, not your coconuts.",
        "Read the white paper. Then read it again.",
        "Laser eyes on. Stack sats.",
        "Hold on tight, little dog.",
        "Proof of work, not proof of talk."
      ]
    },
    dress: {
      torso(k, v) {
        const skin = k.skinJ, cord = k.color("#2a2018"), coin = k.color("#f7931a");
        v.fill(1, 7, 3, 7, 1, 4, k.color(CARIBBEAN));
        v.fill(1, 1, 7, 7, 1, 4, skin);
        v.fill(7, 7, 7, 7, 1, 4, skin);
        v.fill(3, 5, 6, 7, 4, 4, skin);
        v.set(4, 5, 4, skin);
        v.set(3, 6, 4, cord); v.set(5, 6, 4, cord); v.set(4, 5, 4, cord);
        v.set(4, 4, 4, coin);
      },
      club(k) {
        return {
          default: Object.assign(voxelGeometry(swordVox(), { unit: k.u / 4, palette: ARMOR_PALETTE, emissive: { [EMBER]: 0.5 } }), { slingTurn: Math.PI / 2, slingHiltUp: true }),
          rest: { x: 0.95, z: 0 }, carry: { x: 0.95, z: 0 }
        };
      },
      model(k, wear) {
        const H = BL.heroBody, u = k.u, F = H.FRONT, v = makeVox(), z = 3.001;
        const lock = (x, y, z, a, b) => v.set(x, y, z, speckle(x, y, z) < 16 ? b : a);
        v.fill(0, 6, 0, 5, 0, 5, SKIN);
        v.fill(1, 5, 0, 1, 6, 6, SKIN);
        for (let x = -1; x <= 7; x++) for (let z = -1; z <= 6; z++) for (let y = 6; y <= 8; y++) if (y < 8 || x > -1 && x < 7 && z > -1 && z < 6) lock(x, y, z, HAIR, HAIR_DARK);
        for (let x = -1; x <= 7; x++) for (let z = -2; z <= -1; z++) for (let y = -2; y <= 5; y++) if (z > -2 || x > -1 && x < 7) lock(x, y, z, HAIR, HAIR_DARK);
        for (const x of [-1, 7]) for (let y = -4; y <= 5; y++) { if (y > -2) for (let z = 0; z <= 4; z++) lock(x, y, z, HAIR, HAIR_DARK); v.set(x, y, 5, y < -3 ? TIE : y & 1 ? PLAIT : HAIR_DARK); }
        for (let x = 0; x <= 6; x++) for (let y = 0; y <= 1; y++) for (let z = 5; z <= 7; z++) if (y || z < 7 || x % 6) lock(x, y, z, y ? BEARD_DARK : x % 6 ? BEARD : BEARD_MID, y ? BEARD_DARK : BEARD_SHADE);
        for (let x = 1; x <= 5; x++) for (let y = -2; y <= -1; y++) for (let z = 5; z <= 7; z++) if (y > -2 || z < 7 && x > 1 && x < 5) lock(x, y, z, BEARD, BEARD_SHADE);
        const blocks = voxelGeometry(v, { unit: u, palette: HEAD_PALETTE, origin: { x: -3.5 * u, y: 0, z: -3 * u } });
        const face = (shut) => {
          const g = BL.models.geometry();
          for (const side of [-1, 1]) {
            const X = (a, b) => [Math.min(a * side, b * side), Math.max(a * side, b * side)];
            const [bx0, bx1] = X(0, 3.55), [ex0, ex1] = X(1.5, 3.5), [cx0, cx1] = X(1.62, 2.5);
            H.slab(g, H.rect(bx0, bx1, 4, 5.05, z, 0.18, 0.07 * side), F, 1, 0.9, HEAD_PALETTE[HAIR], HEAD_PALETTE[HAIR_DARK]);
            if (shut) {
              H.slab(g, H.rect(ex0, ex1, 2, 4, z), F, 0.1, 1, "#c38a68");
              H.slab(g, H.rect(ex0, ex1, 2.55, 2.75, z + 0.1), F, 0.03, 1, "#62453a");
            } else {
              H.slab(g, H.rect(ex0, ex1, 2, 4, z, 0.12), F, 0.06, 1, ORANGE, ORANGE, 1);
              H.slab(g, H.rect(cx0, cx1, 3, 3.88, z + 0.06, 0.1), F, 0.03, 1, ORANGE_CORE, ORANGE_CORE, 1.4);
            }
            H.slab(g, H.rect(2 * side - 0.36, 2 * side + 0.36, 0.12, 0.88, 5.001, 0.1), F, 0.14, 0.8, "#f2efe4", "#d6d0c0");
          }
          H.noseBlock(g, H.rect(-1.5, 1.5, 2, 4, z, 0.4), F, 1.9, "#f0ab80", "#cc9170");
          return g;
        };
        const head = (shut) => BL.models.merge(blocks, H.scaled(face(shut), u));
        const body = wear(), { arm, armL, forearm, forearmL, leg, legL } = body, S = H.trunk(false), key = (k.traits.slim ? "s" : "r") + (k.traits.bodyShape || "");
        const q = u / 4, on = (g, vox, y = 0, z = -q / 2, palette) => BL.models.merge(g, voxelGeometry(palette ? dense(vox) : vox, { unit: q, palette: palette || ARMOR_PALETTE, origin: { x: -q / 2, y, z }, rects: !!palette }));
        const chest = S.from(3.825), waist = S.from(1.825) - 1.125, cuff = -0.14 * body.elbow.length;
        const sash = sashVox(key, S, waist), buckle = createNode({ position: { x: 0, y: 0, z: 3 * u }, geometry: on(BL.models.geometry(), buckleVox(), 0.7 * u, (sash.proud - 22) * q, SASH_PALETTE) });
        buckle.surface = true;
        addChild(k.parts.torso, buckle);
        body.torso = on(on(body.torso, cuirassVox(key, S, chest), chest * u, 0, ARMOR_PALETTE), sash, waist * u, 0, SASH_PALETTE);
        body.arm = on(arm, pauldronVox(-1));
        body.armL = on(armL, pauldronVox(1));
        body.forearm = on(forearm, bracerVox(), cuff);
        body.forearmL = forearmL === forearm ? body.forearm : on(forearmL, bracerVox(), cuff);
        body.leg = on(leg, greaveVox(-1), -0.1 * u);
        body.legL = on(legL, greaveVox(1), -0.1 * u);
        return { ...body, headOpen: head(false), headClosed: head(true) };
      },
      hatNodes(k) {
        addChild(k.parts.head, createNode({ geometry: voxelGeometry(helmVox(), { unit: k.u / 2, palette: ARMOR_PALETTE, origin: { x: -3.5 * k.u, y: 0, z: -3 * k.u } }) }));
      },
      refine(k, part, v) {
        if (part !== "torso") return;
        const blue = k.color(CARIBBEAN), deep = k.color("#1a9fc0"), green = k.color("#6fd3ae"), yellow = k.color("#d6e89a"), cells = [];
        v.each((x, y, z, c) => { if (c === blue) cells.push(x, y, z); });
        for (let i = 0; i < cells.length; i += 3) {
          const x = cells[i], y = cells[i + 1], z = cells[i + 2];
          const fade = Math.sin(x * 0.21 + y * 0.12) + Math.sin(y * 0.26 - x * 0.07 + z * 0.1 + 1.3) + (speckle(x, y, z) / 100 - 0.5) * 0.7;
          if (fade > 1.35) v.set(x, y, z, yellow);
          else if (fade > 0.75) v.set(x, y, z, green);
          else if (fade < -1.2) v.set(x, y, z, deep);
        }
      },
      extras(k) {
        const s = 0.7, h = k.h, unit = k.u / 2;
        k.parts.dog = createNode({
          position: { x: 0.55 * h, y: -k.legH, z: -0.25 * h }, scale: { x: s, y: s, z: s },
          geometry: voxelGeometry(kobeVox(), { unit: unit / 2, palette: KOBE_PALETTE, origin: { x: -0.5 * unit, y: 0, z: -0.5 * unit }, emissive: KOBE_GLOW })
        });
        addChild(k.root, k.parts.dog);
      }
    }
  });
})();
