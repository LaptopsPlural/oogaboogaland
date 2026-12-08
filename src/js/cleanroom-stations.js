// The EntropyLab clean room's stations: each bay of the lab floor furnished for one of the app's tools from the kit
// (cleanroom-kit.js) and with machines of that tool's own, a console to work it by and screens that show what it is
// doing. A station stands for its tool the way a lab would: the entropy bay is a glove box you roll dice in beside a
// card shuffler, a coin flipper and a cage of numbered balls; the seed phrase's is a store of 2,048 vials, with a
// press that stamps the words into steel; the Key Station's is a seed train that grows one culture into a line of
// filled vials; and the MS Station's is three co-signers' key posts on one valve. A console takes its station through
// the tool's own steps, a press at a time or as one timed run, and each step works the machines of the bay that
// stand for it, with a sentence of what it means; every other piece in the bay answers a press its own way, and the
// bay has its say in that (a deck must be shuffled before it is dealt, and each card counts its own bits); the
// bay's totem opens its lesson (cleanroom-lessons.js). Nothing here makes, shows or keeps a key: the demonstrations
// count, light lamps, move machines and draw pictures, and say so, and what a machine says is the app's own words
// and numbers.
//
// A bay is laid out in its own frame, +z toward the aisle its visitors come by and x across it (`frameOf`): the wing
// bays 8.2 m across and 13.3 m deep, the middle ones 10 m across. Its console stands `CONSOLE_IN` inside the yellow
// line at its front (`edge`), the same in every bay, with an operator's mat before it; its big screen hangs from the
// roof over the equipment where one would stand before it (`display`); and whatever is on wheels has its place marked. `build()` makes every bay's meshes
// once a page, and throws if a bay stands anything outside its own outline or in one of the floor's marked aisles;
// `create({ hud, steam, puff, sound, sit, onWhole })` is a visit's stations: `nodes` for the scene's root (`floors`
// the ones that are paint on the floor), `blocks` for its floor, `spots` to stand at and press, `items` (every other
// piece that can be worked, by a visitor or the staff), `picks` to tap, `near`, `tally`, `update(dt)` and `reset()`.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { models, math } = BL, { cached, box, merge, moved, turnedX, noShadow } = models, { createNode, addChild } = BL.scene;
  const CM = BL.cleanroomModels, { LAYOUT, INK, MARK } = CM, { BAYS, DECK, WING } = LAYOUT, { K, TONE, bag, sub, piece, close, gloves } = BL.cleanroomKit;
  const MONO = 'ui-monospace, "Cascadia Code", Menlo, Consolas, monospace', SANS = '"Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif', SERIF = '"Iowan Old Style", Palatino, Georgia, serif';
  const UI = { bg: "#06090d", panel: "#111820", fg: "#eeeeee", muted: "#9aa4ad", faint: "#4a545e", orange: "#ff9900", accent: "#d8892b", green: "#26b54c", red: "#ff4438", blue: "#3b9eff" };
  // A bay's frame: its origin `deep` back from its front edge (so what a station places from its front keeps its place
  // wherever the bay's back stands), which way its front faces (the middle bays toward the airlock, the wings toward
  // the middle of the hall), its half-width, and how far it goes back from the origin (`hd`) and forward (`front`).
  // `edge` is where the yellow line its visitors cross lies, forward of the origin (the line's own edge on the bay's
  // side): a middle bay's is its front itself; a wing's is the main aisle's outer line, which runs `WING_LINE` inside
  // the wing's own front. What stands at a bay's front (its console, its safety station) is placed from that line,
  // so it stands the same way in every bay.
  const WING_LINE = MARK.in + MARK.aisle + MARK.line - WING.front;
  const frameOf = (b) => b.x === 0
    ? { x: 0, z: b.z + b.hd - b.deep, turn: 0, hw: b.hw, hd: 2 * b.hd - b.deep, front: b.deep, edge: b.deep }
    : { x: b.x - Math.sign(b.x) * (b.hw - b.deep), z: b.z, turn: b.x > 0 ? -Math.PI / 2 : Math.PI / 2, hw: b.hd, hd: 2 * b.hw - b.deep, front: b.deep, edge: b.deep - WING_LINE };

  // A screen: a canvas on a quad `w` by `h`, which a station paints when what it shows changes.
  const screen = (w, h, px) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * px); canvas.height = Math.round(h * px);
    const geo = { verts: [-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], faces: [{ i: [0, 1, 2, 3], color: [255, 255, 255], emissive: 0.8 }], lines: [], castShadow: false };
    geo.imageSurface = { canvas, version: 0, rect: [-w / 2, -h / 2, w, h], background: [6, 9, 13] };
    return { geo, canvas, g: canvas.getContext("2d"), W: canvas.width, H: canvas.height };
  };
  const head = (s, kicker, title) => {
    const { g, W, H } = s;
    g.fillStyle = UI.bg; g.fillRect(0, 0, W, H);
    g.fillStyle = UI.orange; g.fillRect(0, 0, W, Math.max(3, H * 0.014));
    g.textBaseline = "alphabetic"; g.textAlign = "left";
    g.fillStyle = UI.accent; fit(g, kicker, H * 0.058, SANS, W * (s.badge ? 0.7 : 0.9), "700"); g.fillText(kicker, W * 0.05, H * 0.115);
    // (a console's count of its bay's pieces worked so far, green once they all have been)
    if (s.badge) { g.textAlign = "right"; g.fillStyle = s.whole ? UI.green : UI.muted; g.font = `600 ${H * 0.05}px ${MONO}`; g.fillText(s.badge, W * 0.95, H * 0.115); g.textAlign = "left"; }
    g.fillStyle = UI.fg; fit(g, title, H * 0.105, SERIF, W * 0.9, ""); g.fillText(title, W * 0.05, H * 0.24);
  };
  // Words set at `px`, or as much smaller as it takes for them to fit `room`: nothing on a screen is cut off.
  const fit = (g, text, px, font, room, weight = "600") => {
    g.font = `${weight} ${px}px ${font}`;
    const wide = g.measureText(text).width;
    if (wide > room) g.font = `${weight} ${px * room / wide}px ${font}`;
  };
  // Words broken into rows no wider than `room`, at the font set.
  const rowsOf = (g, text, room) => {
    const out = [];
    let row = "";
    for (const word of text.split(" ")) { const next = row ? `${row} ${word}` : word; if (row && g.measureText(next).width > room) { out.push(row); row = word; } else row = next; }
    if (row) out.push(row);
    return out;
  };
  const line = (s, text, y, size = 0.07, color = UI.fg, font = MONO, align = "left") => { const { g, W, H } = s; g.textAlign = align; g.fillStyle = color; fit(g, text, H * size, font, W * 0.9); g.fillText(text, align === "left" ? W * 0.05 : align === "right" ? W * 0.95 : W / 2, H * y); };
  const bar = (s, y, share, color = UI.orange, hgt = 0.05) => { const { g, W, H } = s; g.fillStyle = UI.faint; g.fillRect(W * 0.05, H * y, W * 0.9, H * hgt); g.fillStyle = color; g.fillRect(W * 0.05, H * y, W * 0.9 * Math.max(0, Math.min(1, share)), H * hgt); };

  // The console every station has, and the things most bays keep about them.
  // Where a console's screen hangs: on the face of its housing, which leans back 0.42 rad, 3 mm proud of it.
  const SCREEN_AT = [0, 1.28 + 0.048 * Math.sin(0.42), 0.048 * Math.cos(0.42)];
  // (every bay's console stands this far inside the yellow line at its front, in the middle of its width, its mat
  // ending just short of the line)
  const CONSOLE_IN = 0.95;
  const consoleAt = (B, x, z) => { const P = piece(B, x, z, 0); K.console(P); K.mat(P, 0, 0.66); P.block(0.3, 0.28, 1.5); return P; };
  const dress = (B, F, seed) => {
    const rand = math.mulberry32(seed);
    // The service drops hang from the roof to 2.5 m up, over the back corners: nothing of them stands on the floor.
    for (const sx of [-1, 1]) K.drop(piece(B, sx * (F.hw - 0.5), -F.hd + 0.6, 0));
    const P = piece(B, (rand() < 0.5 ? -1 : 1) * (F.hw - 0.9), F.edge - 1.75, 0);
    K.drum(P, 0, 0, INK.yellow); K.drum(P, 0.56, 0.1, INK.blue); K.park(P, 0.66, 0.42, 0.28, 0.05); P.block(0.6, 0.35, 1, 0.28, 0);
    // The bay's safety station in its front corner, across from its totem, turned to face the bay.
    const side = B.turn < 0 ? -1 : 1, S = piece(B, side * (F.hw - 0.55), F.edge - 0.5, -side * Math.PI / 2);
    K.safety(S); S.block(0.3, 0.3, 2.3);
  };

  // ---- the stations' own machines: their moving parts, each made once ---------------------------------------------
  const { bevelBox, turnedY, turnedZ, turn: lathed, torus } = models;
  const disc = (r, h, color, n = 12, e = 0) => lathed([[0, 0], [r, 0], [r, h], [0, h]], n, color, e);
  const PART = {
    card: cached(() => merge(box({ w: 0.11, h: 0.004, d: 0.16, color: "#f4f4ee" }), turnedY(box({ w: 0.04, h: 0.008, d: 0.04, color: "#e0463c" }), Math.PI / 4))),
    roller: cached(() => moved(turnedZ(disc(0.028, 0.3, TONE.rubber, 8), Math.PI / 2), 0.15, 0, 0)),
    // (about its own middle, so turned over it lies where it lay: heads is the face with the boss, tails the plain one)
    coin: cached(() => moved(merge(disc(0.07, 0.012, "#e8c15a", 14), moved(disc(0.045, 0.002, "#b98f2c", 10), 0, 0.012, 0)), 0, -0.006, 0)),
    cage: cached(() => merge(torus(0.2, 0.012, TONE.steel, 0, 16, 5), turnedX(torus(0.2, 0.012, TONE.steel, 0, 16, 5), Math.PI / 2), turnedZ(torus(0.2, 0.012, TONE.steel, 0, 16, 5), Math.PI / 2),
      ...[[0.08, -0.1, 0.04, INK.orange], [-0.07, -0.12, -0.05, INK.blue], [0.02, -0.14, -0.08, INK.green], [-0.03, -0.13, 0.08, INK.red], [0.1, -0.08, -0.06, INK.paper]].map(([x, y, z, color]) => moved(lathed([[0, -0.035], [0.03, -0.018], [0.035, 0], [0.03, 0.018], [0, 0.035]], 8, color), x, y, z)))),
    ball: cached(() => lathed([[0, -0.035], [0.03, -0.018], [0.035, 0], [0.03, 0.018], [0, 0.035]], 8, INK.orange, 0.5)),
    // (a press's ram: its block, the striker under it, and a spindle `len` up through the press's head)
    ram: models.variants((len) => merge(bevelBox({ w: 0.44, h: 0.2, d: 0.34, color: TONE.graphite, bevel: 0.02 }), moved(disc(0.06, +len, TONE.steel, 10), 0, 0.1, 0), box({ w: 0.3, h: 0.02, d: 0.2, color: TONE.steel, offset: { x: 0, y: -0.11, z: 0 } }))),
    steel: cached(() => merge(bevelBox({ w: 0.34, h: 0.016, d: 0.22, color: "#c5ccd3", bevel: 0.004 }), ...[0, 1, 2, 3, 4, 5].map((i) => box({ w: 0.2, h: 0.003, d: 0.012, color: "#59636d", offset: { x: -0.03, y: 0.0095, z: -0.075 + i * 0.03 } })))),
    safeDoor: cached(() => merge(bevelBox({ w: 0.8, h: 0.9, d: 0.06, color: TONE.graphite, bevel: 0.02, offset: { x: 0.4, y: 0.45, z: 0 } }), moved(turnedX(disc(0.11, 0.03, TONE.steel, 12), Math.PI / 2), 0.4, 0.5, 0.03),
      box({ w: 0.2, h: 0.03, d: 0.03, color: TONE.steel, offset: { x: 0.4, y: 0.5, z: 0.075 } }), box({ w: 0.7, h: 0.05, d: 0.012, color: INK.orange, emissive: 0.5, offset: { x: 0.4, y: 0.8, z: 0.036 } }))),
    hood: cached(() => merge(bevelBox({ w: 0.62, h: 0.34, d: 0.5, color: TONE.graphite, bevel: 0.03 }), box({ w: 0.5, h: 0.02, d: 0.012, color: INK.orange, emissive: 0.8, offset: { x: 0, y: -0.1, z: 0.256 } }))),
    paper: cached(() => box({ w: 0.21, h: 0.3, d: 0.004, color: INK.paper })),
    strips: cached(() => merge(...[-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12].map((x, i) => box({ w: 0.014, h: 0.1 + (i % 3) * 0.02, d: 0.003, color: INK.paper, offset: { x, y: 0, z: (i % 2) * 0.003 } })))),
    label: cached(() => merge(box({ w: 0.12, h: 0.003, d: 0.2, color: INK.paper }), box({ w: 0.09, h: 0.007, d: 0.03, color: TONE.dark, offset: { x: 0, y: 0, z: -0.05 } }), box({ w: 0.09, h: 0.007, d: 0.014, color: INK.orange, offset: { x: 0, y: 0, z: 0.04 } }))),
    boxLid: cached(() => merge(bevelBox({ w: 0.46, h: 0.045, d: 0.4, color: TONE.graphite, bevel: 0.01, offset: { x: 0, y: 0.0225, z: 0.2 } }), box({ w: 0.12, h: 0.03, d: 0.03, color: TONE.steel, offset: { x: 0, y: 0.02, z: 0.41 } }))),
    needle: cached(() => merge(box({ w: 0.024, h: 0.25, d: 0.01, color: INK.red, emissive: 0.5, offset: { x: 0, y: 0.105, z: 0 } }), turnedX(disc(0.04, 0.014, TONE.dark, 8), Math.PI / 2))),
    beam: cached(() => merge(box({ w: 0.94, h: 0.035, d: 0.035, color: TONE.steel }), turnedX(disc(0.05, 0.05, TONE.dark, 8), Math.PI / 2))),
    pan: models.variants((key) => merge(disc(0.17, 0.014, TONE.steel, 12), ...[0, 1, 2].map((i) => models.beam(Math.sin(i * 2.1) * 0.15, 0.014, Math.cos(i * 2.1) * 0.15, 0, 0.36, 0, 0.008, TONE.dark)),
      ...(key === "in" ? [[-0.05, 0.07, "#e8c15a"], [0.06, 0.05, "#e8c15a"]] : [[-0.05, 0.06, "#e8c15a"], [0.05, 0.04, "#e8c15a"]]).map(([x, size, color]) => box({ w: size, h: size, d: size, color, offset: { x, y: 0.014 + size / 2, z: 0 } })))),
    arc: models.variants((key) => { const pts = key === "a" ? [0, 0.07, -0.05, 0.08, -0.03, 0.05, 0] : [0, -0.08, 0.05, -0.03, 0.08, -0.06, 0], parts = [];
      for (let i = 0; i + 1 < pts.length; i++) parts.push(models.beam(-0.3 + i * 0.1, pts[i], pts[i] * 0.6, -0.3 + (i + 1) * 0.1, pts[i + 1], pts[i + 1] * 0.6, 0.022, "#bfe6ff", 1));
      return noShadow(merge(...parts)); }),
    cartridge: cached(() => merge(bevelBox({ w: 0.14, h: 0.22, d: 0.16, color: TONE.graphite, bevel: 0.012 }), box({ w: 0.145, h: 0.04, d: 0.165, color: INK.orange, emissive: 0.5, offset: { x: 0, y: 0.06, z: 0 } }))),
    keyGlow: cached(() => noShadow(turnedX(disc(0.19, 0.008, INK.orange, 20, 1), Math.PI / 2))),
    // (about its own middle, so it turns over where it hangs)
    hourglass: cached(() => moved(merge(disc(0.12, 0.02, TONE.dark, 10), moved(disc(0.12, 0.02, TONE.dark, 10), 0, 0.42, 0), ...[0, 1, 2].map((i) => moved(disc(0.008, 0.4, TONE.steel, 5), Math.sin(i * 2.1) * 0.1, 0.02, Math.cos(i * 2.1) * 0.1)),
      moved(lathed([[0, 0], [0.085, 0], [0.012, 0.19], [0, 0.19]], 10, "#e8c15a", 0.4), 0, 0.02, 0), moved(lathed([[0, 0], [0.012, 0], [0.085, 0.19], [0, 0.19]], 10, "#f2ead0"), 0, 0.23, 0)), 0, -0.22, 0)),
    platter: cached(() => merge(disc(0.13, 0.008, "#c9d3da", 16), moved(disc(0.035, 0.012, TONE.dark, 8), 0, 0.002, 0), box({ w: 0.2, h: 0.006, d: 0.012, color: INK.orange, emissive: 0.5, offset: { x: 0, y: 0.011, z: 0 } }))),
    drawer: cached(() => merge(bevelBox({ w: 0.8, h: 0.34, d: 0.5, color: TONE.shade, bevel: 0.015, offset: { x: 0, y: 0.17, z: -0.25 } }), box({ w: 0.26, h: 0.03, d: 0.03, color: TONE.dark, offset: { x: 0, y: 0.2, z: 0.015 } }),
      ...[-0.25, -0.05, 0.15].map((x, i) => box({ w: 0.16, h: 0.03, d: 0.4, color: [INK.paper, "#c9a26b", INK.paper][i], offset: { x, y: 0.345, z: -0.25 } })))),
    plug: cached(() => merge(models.beam(0, 0, 0, 0, -0.5, 0, 0.022, TONE.rubber), box({ w: 0.05, h: 0.08, d: 0.04, color: INK.blue, offset: { x: 0, y: -0.54, z: 0 } }))),
    capsule: cached(() => merge(disc(0.07, 0.24, INK.orange, 10, 0.4), moved(disc(0.078, 0.03, TONE.dark, 10), 0, -0.01, 0), moved(disc(0.078, 0.03, TONE.dark, 10), 0, 0.22, 0))),
    // (an index knob: it turns on its face, its pointer to the mark of the index it is set to)
    dial: cached(() => merge(turnedX(disc(0.07, 0.03, TONE.dark, 12), Math.PI / 2), box({ w: 0.028, h: 0.13, d: 0.01, color: INK.orange, emissive: 0.7, offset: { x: 0, y: 0.065, z: 0.035 } }))),
    fan: cached(() => merge(...[0, 1, 2, 3].map((i) => turnedZ(box({ w: 0.11, h: 0.34, d: 0.012, color: TONE.steel, offset: { x: 0, y: 0.19, z: 0 } }), i * Math.PI / 2)), turnedX(disc(0.06, 0.03, TONE.dark, 8), Math.PI / 2))),
    // (one wheel of a counter: it turns on its axle, a dark mark and an orange one on its rim)
    digit: cached(() => merge(moved(turnedZ(disc(0.04, 0.056, INK.paper, 10), Math.PI / 2), 0.028, 0, 0), box({ w: 0.05, h: 0.006, d: 0.022, color: TONE.dark, offset: { x: 0, y: 0.04, z: 0 } }), box({ w: 0.05, h: 0.006, d: 0.022, color: INK.orange, offset: { x: 0, y: -0.04, z: 0 } }),
      box({ w: 0.05, h: 0.022, d: 0.006, color: TONE.dark, offset: { x: 0, y: 0, z: 0.04 } }), box({ w: 0.05, h: 0.022, d: 0.006, color: TONE.dark, offset: { x: 0, y: 0, z: -0.04 } }))),
    wiper: cached(() => merge(box({ w: 0.08, h: 1.06, d: 0.05, color: TONE.dark }), box({ w: 0.03, h: 1.0, d: 0.02, color: TONE.blue, offset: { x: 0, y: 0, z: -0.03 } }))),
    // (a pencil leaning on its point, which is its origin; a scanner's light bar; a sheet of paper lying flat; a
    // safe's handle; the word store's shuttle, hung under its beam with a vial in its gripper; and a key on its
    // stem, plain or lit)
    pencil: cached(() => turnedZ(moved(merge(disc(0.007, 0.15, "#e8c15a", 6), moved(disc(0.0075, 0.014, "#e0463c", 6), 0, 0.15, 0), lathed([[0, -0.016], [0.007, 0]], 6, "#3a2c1c")), 0, 0.016, 0), -0.95)),
    scan: cached(() => noShadow(merge(box({ w: 0.28, h: 0.008, d: 0.03, color: "#ff5a4a", emissive: 1 }), box({ w: 0.28, h: 0.002, d: 0.09, color: "#ff8a7a", emissive: 0.7, offset: { x: 0, y: -0.006, z: 0 } })))),
    // (a watch-only export as it is handed out: a sheet with its green band and its QR)
    xpub: cached(() => merge(box({ w: 0.24, h: 0.34, d: 0.004, color: INK.paper }), box({ w: 0.2, h: 0.04, d: 0.01, color: INK.green, emissive: 0.7, offset: { x: 0, y: 0.125, z: 0 } }), box({ w: 0.13, h: 0.13, d: 0.01, color: TONE.dark, offset: { x: 0, y: 0, z: 0 } }),
      ...[0, 1, 2].map((i) => box({ w: 0.18, h: 0.012, d: 0.01, color: "#59636d", offset: { x: 0, y: -0.095 - i * 0.025, z: 0 } })))),
    sheet: cached(() => merge(box({ w: 0.21, h: 0.004, d: 0.3, color: INK.paper }), box({ w: 0.17, h: 0.003, d: 0.035, color: INK.orange, offset: { x: 0, y: 0.0035, z: 0.11 } }), ...[0, 1, 2, 3, 4].map((i) => box({ w: 0.17, h: 0.003, d: 0.01, color: "#59636d", offset: { x: 0, y: 0.0035, z: 0.06 - i * 0.035 } })))),
    bar: cached(() => merge(box({ w: 0.5, h: 0.05, d: 0.05, color: TONE.steel }), turnedX(disc(0.055, 0.03, TONE.dark, 8), Math.PI / 2))),
    shuttle: cached(() => merge(box({ w: 0.34, h: 0.2, d: 0.4, color: TONE.white, offset: { x: 0, y: 0.1, z: 0 } }), box({ w: 0.06, h: 0.3, d: 0.06, color: TONE.dark, offset: { x: 0, y: -0.13, z: 0 } }),
      box({ w: 0.2, h: 0.02, d: 0.02, color: INK.green, emissive: 1, offset: { x: 0, y: 0.05, z: 0.21 } }), box({ w: 0.07, h: 0.16, d: 0.07, color: "#dfe7ec", offset: { x: 0, y: -0.34, z: 0 } }), box({ w: 0.08, h: 0.04, d: 0.08, color: INK.blue, emissive: 0.8, offset: { x: 0, y: -0.24, z: 0 } }))),
    wif: models.variants((key) => { const e = key === "on" ? 0.75 : 0, gold = key === "on" ? "#ffd97a" : "#e8c15a"; return merge(moved(turnedX(torus(0.07, 0.018, gold, e, 14, 6), Math.PI / 2), 0, 0.22, 0), box({ w: 0.03, h: 0.16, d: 0.02, color: gold, emissive: e, offset: { x: 0, y: 0.08, z: 0 } }),
      box({ w: 0.06, h: 0.03, d: 0.02, color: gold, emissive: e, offset: { x: 0.04, y: 0.035, z: 0 } }), box({ w: 0.05, h: 0.03, d: 0.02, color: gold, emissive: e, offset: { x: 0.035, y: 0.085, z: 0 } })); }),
    scribble: cached(() => noShadow(merge(...[[-0.7, 0.3, 0.9], [-0.7, 0.18, 1.2], [-0.7, 0.06, 0.7], [-0.7, -0.06, 1.3], [-0.7, -0.18, 1.0], [-0.7, -0.3, 0.5]].map(([x, y, w], i) => box({ w, h: 0.022, d: 0.002, color: i === 3 ? INK.orange : "#27313b", offset: { x: x + w / 2, y, z: 0 } })))))
  };
  // The last piece a bag's kit made: where it comes in its station's workflow, and how its staff use it
  // (and what it reads to a visitor who works it in this station)
  const marked = (B, order, use, read) => { const it = B.items[B.items.length - 1]; it.order = order; if (use) it.use = use; if (read) it.read = read; };
  // A machine's cabinet on a dark plinth, `w` by `d`, its top `h` up.
  const stand = (P, w, h, d, ox = 0, oz = 0, color = TONE.white) => P.box(w + 0.06, 0.06, d + 0.06, TONE.dark, ox, 0, oz).bev(w, h - 0.06, d, color, ox, 0.06, oz, 0.03);

  // ---- 01 Bring your own entropy: dice in a glove box, cards, coins and numbered balls, and the count of it all ----
  // The island lab's own die (models.js), a hand wide; `models.dieRotationFor` is the turn that brings a face up.
  // At this size its pips stand under a millimetre off their faces, so they are set 2.2 mm proud here, as everything
  // laid on a face in this hall is: the depth test never flickers between a pip and the face under it.
  const DIE = cached(() => {
    const size = 0.16, at = size * 0.506, proud = size / 2 + 0.0022, g = models.die({ size }), v = g.verts;
    for (let i = 0; i < v.length; i++) if (Math.abs(Math.abs(v[i]) - at) < 1e-6) v[i] = Math.sign(v[i]) * proud;
    return g;
  });
  const entropy = (B, F, A) => {
    const WIDE = 3, iso = piece(B, 0, 0.6, 0);
    K.isolator(iso, { w: WIDE, order: 1, use: "pick" });
    // Nothing is in the glove box but its dice, on a dark liner: one behind each glove port, far enough past the
    // glove's reach to be seen over it from the aisle, so every glove has a die of its own and a roll is a die a
    // hand. (The cards are the card table's.)
    iso.block(1.62, 0.52, 2.4).box(WIDE - 0.3, 0.025, 0.56, TONE.graphite, 0, 0.92, -0.1);
    A.dice = gloves(WIDE).map((x) => iso.point(x, 1.03, -0.2, {}));
    if (A.dice.length !== 5) throw new Error(`cleanroom-stations: the entropy bay rolls five dice, one a glove port, and its box has ${A.dice.length}`);
    A.die = A.dice[2];
    // The count, hung from the roof over the glove box so nothing stands before it.
    A.wall = display(B, 0, -1.2, 3.5, 0, 2.75, true);
    const left = piece(B, -F.hw + 0.75, -0.9, Math.PI / 2), right = piece(B, F.hw - 0.75, -0.9, -Math.PI / 2);
    // The card table: an orbital shaker of flasks (shuffling, the lab's way) and a shuffler that deals a card a press.
    K.bench(left, { w: 3, shelf: false }); left.block(1.5, 0.42, 1.9);
    left.bev(0.9, 0.16, 0.56, TONE.white, -0.7, 0.93, 0, 0.03);
    const tray = piece(sub(B), -F.hw + 0.75, -0.9, Math.PI / 2);
    tray.box(0.84, 0.03, 0.5, TONE.steel, -0.7, 1.09, 0);
    for (let i = 0; i < 6; i++) K.bare.flask(tray, -1.0 + (i % 3) * 0.3, -0.12 + (i > 2 ? 0.24 : 0), 1.12, 0.8);
    tray.item("shaker", { at: [-0.7, 1.12, 0.28], led: [-0.36, 1.01, 0.2865], order: 1.5 });
    left.bev(0.52, 0.16, 0.36, TONE.graphite, 0.75, 0.93, 0, 0.03).box(0.13, 0.05, 0.18, "#f4f4ee", 0.6, 1.09, 0).box(0.13, 0.02, 0.18, "#f4f4ee", 0.9, 1.09, 0).box(0.36, 0.02, 0.012, INK.orange, 0.75, 0.97, 0.181, 0.8);
    left.item("gear", { at: [0.75, 1.1, 0.2], order: 2, use: "deal", say: ["DEAL", "deal a card", "Card shuffler"], cue: "tick", mode: "step", count: 52, secs: 1.1,
      read: (n) => `Card ${n} of 52 dealt.`,
      parts: [{ g: PART.card(), at: [0.75, 1.118, 0.02], slide: [0, 0.3], lift: 0.02, show: true }, { g: PART.roller(), at: [0.6, 1.16, 0], spin: ["x", 30] }] });
    // Coins and numbers: a coin flipped and caught, a cage of numbered balls, and the log every roll is written in.
    K.bench(right, { w: 3, shelf: false }); right.block(1.5, 0.42, 1.9);
    right.bev(0.34, 0.05, 0.34, TONE.graphite, -0.85, 0.93, 0, 0.02).box(0.3, 0.012, 0.3, "#27313b", -0.85, 0.98, 0);
    right.item("gear", { at: [-0.85, 1.0, 0.18], order: 3, use: "flip", say: ["FLIP", "flip the coin", "Coin flipper"], cue: "key", secs: 1.3, ramp: 0.62,
      read: "Flipped.",
      parts: [{ g: PART.coin(), at: [-0.85, 1.003, 0], lift: 0.55, flip: ["x", 5] }] });
    right.box(0.05, 0.32, 0.05, TONE.steel, 0.1, 0.97, 0).box(0.05, 0.32, 0.05, TONE.steel, 0.6, 0.97, 0).bev(0.62, 0.04, 0.3, TONE.graphite, 0.35, 0.93, 0, 0.01).bev(0.2, 0.05, 0.14, TONE.white, 0.35, 0.97, 0.2, 0.01);
    right.item("gear", { at: [0.35, 1.2, 0.2], order: 4, use: "crank", say: ["DRAW", "draw a numbered ball", "Number cage"], cue: "roll", mode: "step", count: 64, secs: 2.2,
      read: "Drawn.",
      parts: [{ g: PART.cage(), at: [0.35, 1.28, 0], spin: ["x", 9] }, { g: PART.ball(), at: [0.35, 1.06, 0.2], lift: -0.005, show: true, late: 0.45 }] });
    right.box(0.24, 0.012, 0.32, "#c9a26b", 1.15, 0.93, 0).box(0.21, 0.004, 0.27, INK.paper, 1.15, 0.942, -0.01).box(0.08, 0.02, 0.03, TONE.steel, 1.15, 0.946, -0.15);
    for (let i = 0; i < 5; i++) right.box(0.15, 0.002, 0.008, TONE.dark, 1.15, 0.946, -0.08 + i * 0.04);
    right.item("gear", { at: [1.15, 0.95, 0.18], order: 5, use: "note", say: ["WRITE", "write the last roll down", "Roll log"], cue: "tick", secs: 1.3, read: "Written down.",
      parts: [{ g: PART.pencil(), at: [1.09, 0.9465, 0.09], slide: [0.1, 0.02], wobble: [0.012, 0.01, 7] }] });
    // (the dice cart on the side away from the bay's drums, with open floor to either hand of it)
    const cart = piece(sub(B), -2.9, 3.0, 0.5); K.cart(cart, { read: "Spare dice. A real die, rolled by a real hand: the app has no generate button." }); cart.block(0.5, 0.4, 1.1);
    for (let i = 0; i < 6; i++) cart.box(0.12, 0.12, 0.12, i % 2 ? "#f4f4ee" : INK.orange, -0.28 + (i % 3) * 0.2, 0.88, -0.1 + (i > 2 ? 0.2 : 0));
    K.stool(piece(B, -1.1, 1.85), 0, 0); K.stool(piece(B, 1.2, 1.9), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 11);
  };

  // ---- 02 Seed phrase: the word list in a store, a phrase's vials in a carousel, its checksum, and its backup in steel ----
  const WORD_BANK = cached(() => {
    // All 2,048 vials of the list as one picture behind the store's glass: 64 across, 32 down, a few lit.
    const w = 7, h = 2.2;
    return BL.labDoors.picture(w, h, 150, (g, W, H) => {
      g.fillStyle = "#0a1017"; g.fillRect(0, 0, W, H);
      const cw = W / 64, ch = H / 32;
      for (let j = 0; j < 32; j++) for (let i = 0; i < 64; i++) {
        const n = j * 64 + i, lit = (n * 2654435761 >>> 0) % 89 === 0;
        g.fillStyle = "#1a2530"; g.fillRect(i * cw + cw * 0.14, j * ch + ch * 0.1, cw * 0.72, ch * 0.8);
        g.fillStyle = lit ? "#ff9900" : "#c9d6df"; g.fillRect(i * cw + cw * 0.3, j * ch + ch * 0.3, cw * 0.4, ch * 0.56);
        g.fillStyle = lit ? "#ffd27a" : "#3b9eff"; g.fillRect(i * cw + cw * 0.26, j * ch + ch * 0.16, cw * 0.48, ch * 0.18);
      }
    }, 0.85);
  });
  const seed = (B, F, A) => {
    // The store along the back: a long glazed cabinet with its plate over it.
    const back = piece(B, 0, -F.hd + 0.55, 0);
    back.bev(7.4, 0.5, 0.8, TONE.light, 0, 0, 0, 0.04).box(7.4, 2.3, 0.1, TONE.graphite, 0, 0.5, -0.3).box(7.4, 0.36, 0.8, TONE.white, 0, 2.8, 0).glass(7.2, 2.26, 0.03, 0, 0.52, 0.34).block(3.7, 0.42, 3.4);
    for (let i = 0; i <= 4; i++) back.box(0.06, 2.3, 0.08, TONE.steel, -3.6 + i * 1.8, 0.5, 0.34);
    A.bank = back.point(0, 1.65, -0.22, {});
    A.plate = back.point(0, 2.98, 0.405, {});
    back.item("note", { at: [-2.4, 1.4, 0.36], lamp: [3.2, 2.98, 0.416], order: 1, use: "gauge", say: ["COUNT", "look over the word bank", "BIP39 word bank", "tick", "2,048 words, 11 bits each. Twenty-four make a phrase, and the last one carries the checksum."] });
    // The carousel a phrase is picked into, off to one side so the store shows past it: twenty-four vials.
    const tower = piece(B, -0.3, -2.6, 0);
    K.store(tower, { r: 0.95, h: 2.3, rings: 0, order: 2, use: "gauge" });
    tower.block(1.1, 1.1, 3.2);
    A.carousel = tower.point(0, 0, 0, {});
    // A shuttle on a beam from the store to the carousel.
    // (it rests over the store, and runs out to the carousel with each word picked)
    const beam = piece(B, -0.3, -3.875, 0);
    beam.box(0.1, 0.1, 2.75, TONE.steel, 0, 3.05, 0).box(0.06, 0.25, 0.06, TONE.steel, 0, 2.8, 1.2);
    A.shuttle = [beam.point(0, 2.86, -1.0, {}), beam.point(0, 2.86, 0.72, {})];
    // The fingerprint's screen, hung from the roof and turned toward whoever stands at the console.
    A.print = display(B, -2.5, 0.6, 2.2, 0.45, 2.3, true);
    // The readers along the side: two sequencers that read a phrase back, the phrase's own tubes, and its checksum.
    const right = piece(B, F.hw - 0.75, -0.6, -Math.PI / 2);
    K.bench(right, { w: 3.6 }); right.block(1.8, 0.42, 1.9);
    for (const x of [-1.2, -0.25]) {
      right.bev(0.8, 0.5, 0.56, TONE.white, x, 0.93, 0, 0.04).box(0.4, 0.2, 0.012, TONE.screen, x - 0.1, 1.12, 0.282).box(0.3, 0.12, 0.012, INK.teal, x - 0.1, 1.16, 0.29, 0.8).box(0.1, 0.04, 0.012, INK.green, x + 0.25, 1.3, 0.29, 1);
      right.box(0.2, 0.012, 0.12, TONE.dark, x + 0.22, 0.93, 0.345);
      right.item("gear", { at: [x, 1.15, 0.28], led: [x + 0.25, 1.2, 0.2865], order: x < -1 ? 4 : undefined, use: "type", say: ["READ", "read the phrase back", "Sequencer"], cue: "beep", secs: 2.2, ramp: 0.5,
        read: ["Read back, a word at a time: every word must be one of the 2,048, spelled as the list spells it.", "Read back again, as BIP39 word numbers this time: 1 through 2048. Either way in gives the same phrase."],
        parts: [{ g: PART.cartridge(), at: [x + 0.22, 1.054, 0.34], slide: [0, -0.07] }] });
    }
    K.tubes(right, 0.75, 0.12, 0.93, 12); marked(B, 3, null, "Twelve of the phrase's words, in order. As BIP39 word numbers they run 1 through 2048.");
    K.tubes(right, 0.75, -0.14, 0.93, 12); marked(B, undefined, null, "The other twelve. With one word missing, pick it from Valid final word: 8 choices for 24 words, 128 for 12.");
    right.bev(0.56, 0.12, 0.2, TONE.graphite, 1.45, 0.93, -0.08, 0.02).box(0.5, 0.012, 0.03, INK.paper, 1.45, 1.05, -0.12);
    right.item("note", { at: [1.45, 1.0, 0.02], chase: [1.45 - 0.06 * 3.5, 0.99, 0.0265], step: 0.06, count: 8, order: 5, use: "place", say: ["CHECK", "run the checksum", "Checksum reader", "pass", "All 8 checksum bits agree: Checksum valid. Only 8 of the 2,048 words can finish a 24-word phrase."],
      alt: ["One word swapped for another: the checksum fails. It catches most typing mistakes. It cannot tell you that the phrase is yours.", "warn"] });
    // The backup: each word stamped into steel, and the safe the plate is kept in.
    const press = piece(B, -3.3, -0.6, Math.PI / 2);
    stand(press, 0.9, 0.9, 0.7, 0, 0, TONE.light);
    press.box(0.1, 1.3, 0.1, TONE.steel, -0.36, 0.9, -0.22).box(0.1, 1.3, 0.1, TONE.steel, 0.36, 0.9, -0.22).bev(0.92, 0.2, 0.44, TONE.graphite, 0, 2.2, -0.08, 0.03).box(0.5, 0.02, 0.36, TONE.dark, 0, 0.9, 0.04).box(0.3, 0.05, 0.012, INK.orange, 0, 2.27, 0.146, 0.8).block(0.5, 0.42, 2.5);
    press.item("gear", { at: [0, 1.1, 0.36], order: 6, use: "pull", say: ["STAMP", "stamp the next word in steel", "Steel plate press"], cue: "drop", mode: "step", count: 24, secs: 1.5,
      read: (n) => `Word ${n} of 24 stamped in steel. Fire and flood will not take it; a photo of it would.`,
      parts: [{ g: PART.ram("1.2"), at: [0, 1.5, 0.04], lift: -0.44, early: 0.5 }, { g: PART.steel(), at: [0, 0.93, 0.04], slide: [0, 0.2], late: 0.7 }] });
    const safe = piece(B, -F.hw + 0.62, 1.5, Math.PI / 2);
    stand(safe, 0.9, 1.2, 0.84, 0, 0, TONE.graphite);
    safe.box(0.72, 0.84, 0.012, "#0c1117", 0, 0.24, 0.422).box(0.66, 0.02, 0.006, TONE.steel, 0, 0.62, 0.433).box(0.34, 0.03, 0.006, "#c5ccd3", 0.1, 0.645, 0.4335).box(0.2, 0.26, 0.006, INK.paper, -0.18, 0.7, 0.434).box(0.3, 0.2, 0.006, "#c9a26b", 0.12, 0.3, 0.4335).block(0.5, 0.48, 1.3);
    safe.item("gear", { at: [0, 0.75, 0.44], order: 7, use: "dial", say: ["SAFE", "open or shut the backup safe", "Backup safe"], cue: "seal", mode: "toggle",
      read: (on) => on ? "Open: the steel backup. The passphrase is not on it: that is kept somewhere else." : "Shut and locked. A backup is only as safe as the place it is kept.",
      parts: [{ g: PART.safeDoor(), at: [-0.4, 0.2, 0.455], swing: ["y", -1.75] }] });
    K.stool(piece(B, 2.4, -0.5), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 22);
  };

  // ---- 04 Key Station: a seed train, the line of addresses it fills, their labels, and the two places they go ------
  const keys = (B, F, A) => {
    // The seed: a flask on the bench at the bay's front. Then each vessel larger than the last, in a row down the
    // bay's side toward its back, every one of them worked from the aisle the row leaves clear down the middle.
    const bench = piece(B, -F.hw + 0.75, 4.5, Math.PI / 2);
    K.bench(bench, { w: 2.6 }); bench.block(1.3, 0.42, 1.9);
    K.flask(bench, -0.7, 0, 0.93, 1.3); marked(B, 1, null, "The seed, m: one small culture. Every address in this bay is grown from it.");
    K.flask(bench, -0.3, -0.1, 0.93, 0.9); marked(B, undefined, null, "A second seed would be a second wallet: nothing of this one's.");
    K.tubes(bench, 0.6, 0.12); marked(B, undefined, null, "A sample of every address derived. Wallets look about 20 unused addresses ahead.");
    const r1 = piece(B, -3.0, 2.55, Math.PI / 2), r2 = piece(B, -3.0, 0.25, Math.PI / 2);
    K.bioreactor(r1, { r: 0.34, h: 0.8, level: 0.7, order: 2, read: "purpose: the Script type picks the branch. 84' Native SegWit, 86' Taproot, 44' Legacy, 49' Nested SegWit." }); r1.block(0.78, 0.5, 2, 0.3, 0);
    K.bioreactor(r2, { r: 0.52, h: 1.2, level: 0.62, order: 3, read: "coin: 0' is Bitcoin. The same seed on another network grows a different line." }); r2.block(0.95, 0.66, 2.4, 0.29, 0);
    const t1 = piece(B, -3.0, -1.95, Math.PI / 2), t2 = piece(B, -2.8, -4.35, Math.PI / 2);
    K.tank(t1, { r: 0.78, h: 1.7, legs: 0.7, level: 0.55, order: 4, read: "account: 0' is the first. Another account is another branch of the same seed." }); t1.block(0.86, 0.86, 4);
    K.tank(t2, { r: 1.18, h: 2.5, legs: 0.85, level: 0.7, order: 5, read: "The last split: /0 is the receive branch, /1 the change branch. Ten addresses of each are shown by default." }); t2.block(1.26, 1.26, 5);
    // The transfer lines overhead: one header down the row, a drop into each vessel, and the last across to the line.
    const run = piece(B, 0, 0, 0);
    K.pipe(run, [[-3.0, 1.62, 2.55], [-3.0, 4.6, 2.55], [-3.0, 4.6, 0.25], [-3.0, 2.02, 0.25]], 0.035, TONE.wfi);
    K.pipe(run, [[-3.0, 4.6, 0.25], [-3.0, 4.6, -1.55], [-3.0, 2.72, -1.55]], 0.045, TONE.cip);
    K.pipe(run, [[-3.0, 4.6, -1.55], [-3.0, 4.6, -4.0], [-3.0, 3.82, -4.0]], 0.06, TONE.steam);
    K.pipe(run, [[-2.4, 3.8, -4.7], [-2.4, 5.4, -4.7], [3.3, 5.4, -4.7], [3.3, 5.4, 3.1], [3.3, 1.75, 3.1]], 0.06, TONE.wfi);
    // The filling line down the bay's other side: twenty vials, ten to receive and ten for change, and their label printer.
    const fill = piece(B, 3.3, 0.2, Math.PI / 2);
    K.conveyor(fill, { len: 6.4, order: 6, use: "pick" }); fill.block(3.3, 0.36, 1.8);
    fill.bev(0.5, 0.7, 0.5, TONE.white, -2.9, 1.0, 0, 0.04).cyl(0.03, 0.08, TONE.steel, -2.9, 0.935, 0, 6);
    A.vials = [];
    for (let i = 0; i < 20; i++) A.vials.push(fill.point(2.7 - i * 0.215 - (i > 9 ? 0.35 : 0), 0.93, 0, {}));
    fill.bev(0.34, 0.26, 0.4, TONE.graphite, -2.3, 1.2, -0.02, 0.03).box(0.04, 0.3, 0.04, TONE.steel, -2.3, 0.9, -0.24).box(0.04, 0.3, 0.04, TONE.steel, -2.3, 0.9, 0.24).box(0.2, 0.012, 0.012, INK.paper, -2.3, 1.27, -0.226);
    fill.item("gear", { at: [-2.3, 1.25, -0.24], dirs: [Math.PI], order: 7, use: "feed", say: ["LABEL", "print the next address label", "Label printer"], cue: "tick", mode: "step", count: 20, secs: 1.2,
      read: (n) => `Label ${n} of 20: ${n <= 10 ? "receive" : "change"} address ${(n - 1) % 10}. Verify the first address on your signing device before you accept bitcoin.`,
      parts: [{ g: PART.label(), at: [-2.3, 1.275, -0.26], slide: [0, -0.15], show: true }], led: [-2.18, 1.36, -0.2265] });
    // Where what was derived goes, at the aisle's end: the recovery material's safe (private), and the watch-only window (public).
    const safe = piece(B, 0.3, -F.hd + 0.6, 0), watch = piece(B, 2.5, -F.hd + 0.6, 0);
    safe.bev(1.3, 1.9, 0.9, TONE.graphite, 0, 0.08, 0, 0.05).box(1.3, 0.1, 0.02, INK.red, 0, 1.7, 0.455, 0.6).geo("round", moved(turnedX(disc(0.16, 0.05, TONE.steel, 14), Math.PI / 2), 0, 1.015, 0.45)).block(0.7, 0.5, 2.2);
    A.safe = safe.point(0, 1.42, 0.458, {});
    safe.item("gear", { at: [0, 1.0, 0.45], led: [0.45, 1.3, 0.4565], tone: "red", order: 8, use: "dial", say: ["TRY", "try the safe", "Recovery material safe"], cue: "warn", secs: 1.4, ramp: 0.3,
      read: ["Locked. Recovery material can recreate the wallet and spend from it: the words, the seed, the root key. Hidden until revealed, and only offline.", "Still locked. Revealed, it is hidden again after 5 idle minutes."],
      parts: [{ g: PART.bar(), at: [0, 1.015, 0.525], swing: ["z", 0.34] }] });
    K.bare.cabinet(watch, { w: 1.6 }); watch.block(0.85, 0.45, 2.4).box(1.6, 0.08, 0.02, INK.green, 0, 2.24, 0.425, 0.6);
    watch.item("gear", { at: [0, 1.3, 0.4], led: [0.5, 1.99, 0.4365], order: 9, use: "door", say: ["VIEW", "look at the watch-only exports", "Watch-only exports"], cue: "pass", secs: 2.4, ramp: 0.6,
      read: ["A watch-only export cannot spend. It still shows the whole account's history and balance, so treat it as private.", "Watch-only: it can watch and receive, never spend. Verify the first address on your signing device before accepting bitcoin."],
      parts: [{ g: PART.xpub(), at: [0, 1.1, 0.2], lift: 0.28, show: true }] });
    A.watch = watch.point(0, 2.02, 0.44, {});
    K.stool(piece(B, -2.3, 4.6), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 44);
  };

  // ---- 05 MS Station: three co-signers' key posts on one valve, their backups apart, and the quorum on a dial -------
  const multisig = (B, F, A) => {
    A.posts = [];
    [-2.6, 0, 2.6].forEach((x, i) => {
      // A co-signer: a feed vessel, and a post in front of it with a key to turn.
      const feed = piece(B, x, -0.2, 0), post = piece(B, x, 3.0 + (i === 1 ? 0.5 : 0), 0);
      K.tank(feed, { r: 0.55, h: 1.25, legs: 0.6, level: 0.5 + i * 0.12, motor: false, order: 1 + i, read: `Co-signer ${i + 1}'s vessel. Its valve alone moves nothing: it takes 2 of the 3 to open the wallet.` }); feed.block(0.62, 0.62, 3);
      post.bev(0.42, 0.06, 0.42, TONE.dark, 0, 0, 0, 0.02).box(0.16, 1.02, 0.14, TONE.steel, 0, 0.06, 0).bev(0.46, 0.34, 0.2, TONE.graphite, 0, 1.04, 0.02, 0.03).cyl(0.07, 0.03, TONE.steel, 0, 1.19, 0.13, 10).block(0.26, 0.24, 1.5);
      A.posts.push({ lamp: post.point(0.14, 1.3, 0.125, {}), key: post.point(0, 1.205, 0.165, {}), stand: post.point(0, 0, 0.9, {}), plate: post.point(-0.08, 1.1, 0.125, {}) });
      const run = piece(B, 0, 0, 0);
      K.pipe(run, [[x, 0.42, -0.2], [x, 0.42, -2.2]], 0.045, [TONE.wfi, TONE.cip, TONE.gas][i]);
      // Its backup, in a box of its own on the bay's far side from the next: opened, there is one steel plate in it.
      const box1 = piece(B, -F.hw + 0.62, -4.5 + i * 1.15, Math.PI / 2);
      stand(box1, 0.52, 0.86, 0.5, 0, 0, TONE.white);
      box1.bev(0.46, 0.28, 0.4, TONE.graphite, 0, 0.86, 0, 0.015).box(0.47, 0.05, 0.41, [TONE.wfi, TONE.cip, TONE.gas][i], 0, 0.94, 0).box(0.4, 0.004, 0.34, "#0c1117", 0, 1.14, 0).box(0.3, 0.008, 0.2, "#c5ccd3", 0, 1.146, 0).block(0.3, 0.3, 1.25);
      box1.item("gear", { at: [0, 1.15, 0.22], order: 5 + i, use: "dial", say: ["BACKUP", "open or shut this co-signer's backup", `Co-signer ${i + 1}'s backup`], cue: "key", mode: "toggle",
        read: (on) => on ? `Co-signer ${i + 1}'s backup: its own seed, and a copy of the descriptor with it.` : "Shut. No two backups under one roof, or one fire takes the quorum.",
        parts: [{ g: PART.boxLid(), at: [0, 1.158, -0.2], swing: ["x", -1.15] }] });
    });
    // The manifold they feed, the dial that counts their signatures, and the wallet's vessel past the valve.
    const run = piece(B, 0, 0, 0);
    K.pipe(run, [[-2.6, 0.42, -2.2], [2.6, 0.42, -2.2]], 0.06, TONE.steam);
    K.pipe(run, [[0, 0.42, -2.2], [0, 0.42, -3.0]], 0.07, TONE.steam);
    run.bev(0.5, 0.4, 0.4, TONE.dark, 0, 0.22, -2.75, 0.04).cyl(0.05, 0.3, TONE.steel, 0, 0.6, -2.75, 8).block(0.3, 0.25, 1.1, 0, -2.75);
    // (the dial stands on a mast off the manifold, over the vessels' heads: a mark for each signature, the quorum's green)
    run.cyl(0.035, 1.8, TONE.steel, 1.3, 0.42, -2.2, 6).geo("round", moved(turnedX(disc(0.3, 0.04, INK.paper, 20), Math.PI / 2), 1.3, 2.5, -2.2)).geo("round", moved(turnedX(torus(0.3, 0.02, TONE.dark, 0, 20, 6), Math.PI / 2), 1.3, 2.5, -2.17));
    for (let i = 0; i < 4; i++) run.geo("flat", moved(turnedZ(box({ w: 0.03, h: 0.07, d: 0.006, color: i >= 2 ? INK.green : TONE.dark, offset: { x: 0, y: 0.225, z: 0 } }), 1.1 - i * 0.733), 1.3, 2.5, -2.156));
    A.valve = run.point(0, 0.93, -2.75, {});
    A.gauge = run.point(1.3, 2.5, -2.14, {});
    run.box(0.66, 0.14, 0.02, TONE.graphite, 1.3, 2.01, -2.175);
    A.quorum = run.point(1.3, 2.08, -2.16, {});
    const vault = piece(B, 0, -4.4, 0);
    K.tank(vault, { r: 1.05, h: 2.2, legs: 0.8, level: 0, demo: true, order: 4, use: "wheel" }); vault.block(1.12, 1.12, 5);
    A.level = vault.point(0, 0.8 + 2.2 * 0.21, 1.085, {});
    A.vaultLamp = vault.point(-0.7, 3.9, 0, {});
    // The policy sheet: printed here, and needed with the keys to restore the wallet.
    const bench = piece(B, F.hw - 0.75, -3.6, -Math.PI / 2);
    K.bench(bench, { w: 2.8 }); bench.block(1.4, 0.42, 1.9);
    bench.bev(0.6, 0.3, 0.46, TONE.white, -0.6, 0.93, 0, 0.03).box(0.42, 0.01, 0.3, INK.paper, -0.6, 1.24, 0.1).box(0.2, 0.05, 0.012, INK.teal, -0.7, 1.05, 0.232, 0.8);
    bench.item("gear", { at: [-0.6, 1.1, 0.23], led: [-0.42, 1.075, 0.2365], order: 8, use: "feed", say: ["PRINT", "print the policy sheet", "Policy sheet printer"], cue: "tick", secs: 2, ramp: 0.6,
      read: ["Policy sheet: 2 of 3, with every co-signer's public key and its key origin. Print or save it with the backups.", "Printed again: one for each co-signer. It displays no private keys."],
      parts: [{ g: PART.sheet(), at: [-0.6, 1.2525, 0.1], slide: [0, 0.24], show: true }] });
    for (let i = 0; i < 3; i++) bench.box(0.3, 0.02, 0.4, i === 1 ? "#c9a26b" : INK.paper, 0.45 + i * 0.04, 0.93 + i * 0.022, 0.02 - i * 0.02);
    bench.item("gear", { at: [0.5, 1.0, 0.24], use: "note", say: ["READ", "read the descriptor", "Wallet descriptor"], cue: "tick", secs: 2.4, ramp: 0.6, read: "wsh(sortedmulti(2, …)): the wallet's recipe. It cannot spend. Keep a copy with every seed backup.",
      parts: [{ g: PART.sheet(), at: [0.53, 1.0, -0.02], lift: 0.24, swing: ["x", 0.85], show: true }] });
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 55);
  };

  // A screen `w` across, and where its picture hangs: on two posts from the floor, or `hung` from the roof on two
  // rods with its foot `y` up, over whatever stands before it, so nothing in its bay stands in front of it and it
  // keeps nobody off the floor under it.
  const display = (B, x, z, w = 3.5, turnBy = 0, y = 1.2, hung = false) => {
    const P = piece(B, x, z, turnBy), h = w * 0.55, top = y + h + 0.3;
    P.bev(w + 0.4, h + 0.3, 0.12, TONE.graphite, 0, y, 0, 0.03);
    if (hung) {
      for (const sx of [-1, 1]) P.cyl(0.03, LAYOUT.HALL.h - top - 0.05, TONE.steel, sx * (w / 2 - 0.1), top + 0.05, 0, 6);
      P.box(w + 0.44, 0.05, 0.16, TONE.steel, 0, top, 0).box(w + 0.1, 0.03, 0.02, INK.orange, 0, y - 0.03, 0.052, 0.9);
    } else P.box(0.14, top + 0.02, 0.14, TONE.steel, -w / 2 - 0.15, 0, 0).box(0.14, top + 0.02, 0.14, TONE.steel, w / 2 + 0.15, 0, 0).box(w + 0.7, 0.08, 0.5, TONE.dark, 0, 0, 0).block(w / 2 + 0.3, 0.3, 4);
    return P.point(0, y + (h + 0.3) / 2, 0.066, {});
  };

  // ---- 03 Private key: one key under glass, the brain wallet behind its warning, a scanner, a booth and a shredder --
  const privkey = (B, F, A) => {
    const hood = piece(B, 0.6, -2.4, 0);
    K.cabinet(hood, { w: 1.9, demo: true, order: 1, use: "pick" }); hood.block(1.0, 0.45, 2.4);
    // (the key itself stands on a post under the glass: it lights and turns once it is derived)
    hood.cyl(0.14, 0.04, TONE.graphite, 0, 0.93, 0.02, 12).cyl(0.02, 0.11, TONE.steel, 0, 0.97, 0.02, 6);
    A.key = hood.point(0, 1.08, 0.02, {});
    // The brain wallet: under a bell jar on a red-topped plinth, its warning on a post behind.
    const jar = piece(B, -2.6, -2.4, 0);
    jar.bev(1.0, 0.95, 0.9, TONE.white, 0, 0, 0, 0.04).box(1.0, 0.07, 0.9, INK.red, 0, 0.95, 0).glassCyl(0.34, 0.6, 0, 1.02, 0, 14).cyl(0.36, 0.03, TONE.steel, 0, 1.02, 0, 14)
      .lathe([[0, 0], [0.16, 0.04], [0.21, 0.14], [0.19, 0.25], [0.1, 0.32], [0, 0.33]], "#e59aa6", 0, 1.08, 0, 10).box(0.06, 1.25, 0.06, TONE.steel, 0, 1.02, -0.4).block(0.55, 0.5, 2.6);
    A.warn = jar.point(0, 2.08, -0.36, {});
    // (the guesses a computer makes at it, on a counter in the plinth's face)
    jar.bev(0.5, 0.16, 0.1, TONE.graphite, 0, 0.5, 0.47, 0.02).box(0.42, 0.1, 0.006, "#0c1117", 0, 0.53, 0.523);
    jar.item("gear", { at: [0, 1.2, 0.45], led: [0.38, 0.8, 0.4565], tone: "red", order: 2, use: "gauge", say: ["GUESS", "let a computer guess at the brain wallet", "Brain wallet"], cue: "warn", secs: 3, ramp: 0.5,
      read: ["A brain wallet is one fast hash of a sentence you remember. Watch the counter: a computer can try billions of sentences.", "People choose sentences other people can guess. The key is only as strong as the sentence."],
      parts: [0, 1, 2, 3, 4, 5].map((i) => ({ g: PART.digit(), at: [(i - 2.5) * 0.066, 0.58, 0.497], spin: ["x", 46 - i * 7] })) });
    // The scanner: a camera on an arm over a card.
    const scan = piece(B, F.hw - 0.75, 0.2, -Math.PI / 2);
    K.bench(scan, { w: 2.2, shelf: false }); scan.block(1.1, 0.42, 1.6);
    scan.box(0.05, 0.6, 0.05, TONE.steel, -0.3, 0.93, -0.25).box(0.05, 0.05, 0.36, TONE.steel, -0.3, 1.5, -0.1).bev(0.16, 0.1, 0.16, TONE.graphite, -0.3, 1.4, 0.06, 0.02).box(0.04, 0.02, 0.04, INK.light, -0.3, 1.39, 0.06, 1);
    A.card = scan.point(-0.3, 0.936, 0.06, {});
    scan.item("gear", { at: [-0.3, 1.1, 0.2], led: [-0.3, 1.45, 0.1465], order: 3, use: "place", say: ["SCAN", "scan the card", "QR scanner"], cue: "beep", secs: 1.6, ramp: 0.7,
      read: ["Scanned: a QR code comes in through the camera, never over a network. Scanning cannot tell where a QR came from.", "Scanned. If the QR is not from your own backup, it derives someone else's wallet."],
      parts: [{ g: PART.scan(), at: [-0.3, 0.945, -0.07], slide: [0, 0.26], show: true }] });
    scan.box(0.62, 0.02, 0.12, TONE.steel, 0.6, 0.93, -0.12).box(0.03, 0.26, 0.03, TONE.steel, 0.31, 0.95, -0.12).box(0.03, 0.26, 0.03, TONE.steel, 0.89, 0.95, -0.12).rod(0.31, 1.2, -0.12, 0.89, 1.2, -0.12, 0.008, TONE.dark, 5);
    [INK.paper, INK.blue, INK.orange, INK.red].forEach((color, i) => scan.box(0.08, 0.15, 0.012, color, 0.39 + i * 0.14, 1.03, -0.12).rod(0.39 + i * 0.14, 1.18, -0.12, 0.39 + i * 0.14, 1.2, -0.12, 0.004, TONE.dark, 4));
    scan.item("note", { at: [0.6, 1.05, 0.1], chase: [0.39, 0.93, 0.02], step: 0.14, count: 4, flat: true, order: 3.5, use: "pick", say: ["FORMATS", "look over the key formats", "Key formats", "tick", "Four ways to write one key: WIF starts 5, K or L; hex is 64 characters; a mini key starts with S; a brain wallet is only hashed text."] });
    // Secure entry: a keypad under a hood that comes down over it, so nobody reads the words over a shoulder.
    const booth = piece(B, -2.7, 2.0, 0.6);
    stand(booth, 0.5, 0.95, 0.4, 0, 0, TONE.white);
    // (its keypad's desk slopes up toward its back; `on` lays a thing on the slope)
    const on = (g, lx, ly, lz) => moved(turnedX(moved(g, lx, ly, lz), 0.3), 0, 1.04, 0.02);
    booth.geo("flat", on(bevelBox({ w: 0.56, h: 0.05, d: 0.4, color: TONE.graphite, bevel: 0.01 }), 0, 0, 0)).box(0.05, 1.9, 0.05, TONE.steel, -0.31, 0, -0.2).box(0.05, 1.9, 0.05, TONE.steel, 0.31, 0, -0.2).box(0.67, 0.05, 0.05, TONE.steel, 0, 1.9, -0.2).block(0.36, 0.3, 2);
    for (let i = 0; i < 12; i++) booth.geo("flat", on(box({ w: 0.07, h: 0.012, d: 0.05, color: i === 11 ? INK.orange : TONE.shade }), -0.135 + (i % 4) * 0.09, 0.031, -0.1 + Math.floor(i / 4) * 0.07));
    A.hood = booth.point(0, 1.68, 0.02, {});
    booth.item("note", { at: [0, 1.1, 0.24], demo: true, order: 4, use: "type", say: ["SECURE", "turn Secure entry on or off", "Secure entry booth"] });
    // What is not kept is destroyed.
    const shred = piece(B, 2.2, -F.hd + 0.7, 0);
    stand(shred, 0.7, 0.92, 0.5, 0, 0, TONE.white);
    shred.box(0.4, 0.02, 0.06, TONE.dark, 0, 0.92, 0.05).glass(0.5, 0.42, 0.01, 0, 0.2, 0.285).box(0.46, 0.38, 0.005, "#101820", 0, 0.22, 0.2545).block(0.4, 0.3, 1);
    for (let i = 0; i < 7; i++) shred.box(0.4 - (i % 3) * 0.06, 0.03, 0.005, INK.paper, (i % 2 ? 0.02 : -0.02), 0.23 + i * 0.022, 0.2615);
    shred.item("gear", { at: [0, 1.0, 0.27], order: 5, use: "feed", say: ["SHRED", "shred a sheet", "Shredder"], cue: "servo", secs: 1.9, ramp: 0.8,
      read: ["Shredded. A key written on paper is still a key.", "Shredded: the draft, the misprint, the photocopy. One backup, kept on purpose.", "Shredded. If you would not post it, do not leave it in the bin."],
      parts: [{ g: PART.paper(), at: [0, 1.2, 0.05], lift: -0.3, show: true }, { g: PART.strips(), at: [0, 0.54, 0.27], lift: -0.2, show: true, late: 0.4 }], led: [0.26, 0.86, 0.2565] });
    K.stool(piece(B, 2.2, 0.2), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 33);
  };

  // ---- 06 PSBT stations: a line past the inspector, the microscopes for its nonces, a fee balance and a signer that will not sign --
  const psbt = (B, F, A) => {
    // Unsigned transactions come in on a cart, and go down the line past the inspector.
    const cart = piece(sub(B), 3.0, 3.4, 0.4); K.cart(cart, { order: 1, read: "Unsigned transactions, brought in by hand: Paste the PSBT, Upload .psbt File, or Scan PSBT QR." }); cart.block(0.5, 0.4, 1.1);
    for (let i = 0; i < 4; i++) cart.bev(0.3, 0.06, 0.2, i % 2 ? INK.paper : TONE.shade, -0.2 + (i % 2) * 0.36, 0.88 + (i >> 1) * 0.065, 0, 0.01);
    const belt = piece(B, 0, 0.6, 0);
    K.conveyor(belt, { len: 5.2, order: 2, use: "pick" }); belt.block(2.7, 0.36, 1.8);
    A.belt = [belt.point(-2.3, 0.93, 0, {}), belt.point(2.3, 0.93, 0, {})];
    // (the inspector's wall, hung over the line itself, near enough to read from the console)
    A.wall = display(B, 0, 0.2, 3.6, 0, 2.75, true);
    // The Nonce Inspector: two microscopes.
    const bench = piece(B, -F.hw + 0.75, -3.4, Math.PI / 2);
    K.bench(bench, { w: 2.8 }); bench.block(1.4, 0.42, 1.9);
    K.scope(bench, -0.6, 0); marked(B, 3, null, "Nonce Inspector: every signature holds a one-time number, a nonce. This is the first signature's.");
    K.scope(bench, 0.1, 0.02); marked(B, 4, null, "The second signature's nonce. If a signer uses one twice, the private key can be worked out: do not broadcast.");
    for (let i = 0; i < 3; i++) bench.bev(0.3, 0.05, 0.2, i % 2 ? INK.paper : TONE.shade, 0.85, 0.93 + i * 0.055, 0, 0.01);
    // The fee: what goes in on one pan, what comes out on the other.
    const scale = piece(B, 2.4, -2.9, 0);
    stand(scale, 0.8, 0.9, 0.5, 0, 0, TONE.white);
    scale.box(0.08, 0.8, 0.08, TONE.steel, 0, 0.96, -0.08).bev(0.5, 0.06, 0.3, TONE.graphite, 0, 0.9, 0, 0.01).box(0.3, 0.04, 0.012, INK.teal, 0, 0.6, 0.256, 0.8).box(0.035, 0.035, 0.035, INK.orange, 0.2, 0.96, 0.08, 0.6).block(0.62, 0.3, 2.1);
    scale.item("gear", { at: [0, 1.3, 0.26], order: 5, use: "weigh", say: ["WEIGH", "weigh inputs against outputs", "Fee balance"], cue: "tick", secs: 3, ramp: 0.9,
      read: ["Inputs 0.7500 on one pan, outputs 0.7495 on the other. The 0.0005 between them is the fee.", "It never quite balances: the difference is what the miners keep. Check that it is small."],
      parts: [{ g: PART.beam(), at: [0, 1.74, -0.08], swing: ["z", 0.11] }, { g: PART.pan("in"), at: [-0.42, 1.36, -0.08], lift: -0.046 }, { g: PART.pan("out"), at: [0.42, 1.36, -0.08], lift: 0.046 }] });
    // The signer, locked out: the inspector reads, and never signs.
    const signer = piece(B, -2.8, 2.6, Math.PI / 2);
    stand(signer, 0.8, 0.9, 0.6, 0, 0, TONE.light);
    signer.box(0.08, 1.1, 0.08, TONE.steel, -0.32, 0.9, -0.2).box(0.08, 1.1, 0.08, TONE.steel, 0.32, 0.9, -0.2).bev(0.8, 0.18, 0.4, TONE.graphite, 0, 2.0, -0.08, 0.03).box(0.84, 0.05, 0.05, INK.red, 0, 1.3, 0.2, 0.5).box(0.05, 0.4, 0.05, INK.red, -0.39, 0.9, 0.2).box(0.05, 0.4, 0.05, INK.red, 0.39, 0.9, 0.2).block(0.46, 0.38, 2.3);
    A.never = signer.point(-0.04, 2.09, 0.126, {});
    signer.item("gear", { at: [0, 1.1, 0.32], order: 6, use: "pull", tone: "red", say: ["SIGN", "try the signing press", "Signing press"], cue: "warn", secs: 1.3,
      read: ["Locked out. The inspector never signs: signing happens on your own device, after you have read every line.", "Still locked. Reading a transaction and signing it are two jobs, kept apart on purpose."],
      parts: [{ g: PART.ram("0.5"), at: [0, 1.62, 0.02], lift: -0.06 }], lamp: [0.33, 2.09, 0.136] });
    K.stool(piece(B, -2.6, -2.4), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 66);
  };

  // ---- 07 Lightning: an instrument that takes an invoice apart, a spark across a gap, and the glass an invoice runs out by --
  const lightning = (B, F, A) => {
    const bench = piece(B, 0, -1.3, 0);
    K.bench(bench, { w: 4.6, shelf: false }); bench.block(2.3, 0.42, 2.2);
    for (let i = 0; i < 4; i++) bench.bev(0.5, 0.2, 0.52, i % 2 ? TONE.white : TONE.shade, -1.5, 0.93 + i * 0.21, 0, 0.02).box(0.14, 0.06, 0.012, INK.teal, -1.6, 1.0 + i * 0.21, 0.262, 0.8);
    bench.bev(1.5, 0.75, 0.62, TONE.white, 0.2, 0.93, 0, 0.05).box(0.5, 0.3, 0.012, TONE.screen, 0.55, 1.2, 0.312).box(0.4, 0.2, 0.012, INK.orange, 0.55, 1.25, 0.318, 0.8).cyl(0.09, 0.5, TONE.steel, -0.35, 1.68, 0, 10);
    K.pipe(bench, [[-1.24, 1.3, 0.1], [-0.56, 1.3, 0.1]], 0.02, TONE.gas);
    K.tubes(bench, 1.35, 0.12, 0.93, 10); marked(B, 1, null, "An invoice, a sample at a time. Paste it, or Scan invoice or offer QR.");
    bench.item("gear", { at: [-1.5, 1.3, 0.26], led: [-1.33, 1.03, 0.2665], order: 2, use: "gauge", say: ["CHECK", "check the modules", "Instrument stack"], cue: "tick", secs: 2.4, ramp: 0.6,
      read: ["Modules ready: pump, column, lamp and tray. The invoice comes apart a field at a time.", "A BOLT11 invoice or a BOLT12 offer goes in. It is only read: nothing is paid, created or sent."],
      parts: [{ g: TRAY(), at: [-1.5, 1.145, 0.1], slide: [0, 0.3], show: true }] });
    bench.item("note", { at: [0.2, 1.3, 0.31], demo: true, order: 3, use: "type", say: ["DECODE", "decode an example invoice", "Analyser"] });
    A.busy = bench.point(-0.3, 1.52, 0.326, {});
    // The networks an invoice's first letters name: a bin for each, Bitcoin's in orange.
    [INK.orange, TONE.cip, TONE.wfi, TONE.gas].forEach((color, i) => bench.bev(0.11, 0.16, 0.2, TONE.shade, 1.8 + i * 0.14, 0.93, -0.14, 0.012).box(0.08, 0.03, 0.012, color, 1.8 + i * 0.14, 1.03, -0.034, 0.7));
    bench.item("note", { at: [2.0, 1.0, 0.1], chase: [1.8, 0.93, 0.02], step: 0.14, count: 4, flat: true, order: 2.5, use: "pick", say: ["NETWORK", "sort the sample by network", "Network sorter", "tick", "The start of an invoice names its network: lnbc is Bitcoin, real coins; lntb Testnet; lntbs Signet; lnbcrt Regtest."] });
    A.wall = display(B, 0, -2.2, 3.5, 0, 2.3, true);
    // Lightning itself, the bay's left hand: a coil that throws a spark across its gap, over head height.
    const gap = piece(B, -3.5, 0.9, 0.5);
    stand(gap, 1.2, 0.6, 0.9, 0, 0, TONE.graphite);
    for (const sx of [-1, 1]) {
      gap.cyl(0.06, 1.75, TONE.steel, sx * 0.42, 0.6, 0, 8).lathe([[0, -0.16], [0.11, -0.115], [0.16, 0], [0.11, 0.115], [0, 0.16]], TONE.light, sx * 0.42, 2.5, 0, 12);
      for (let i = 0; i < 9; i++) gap.geo("round", moved(torus(0.13, 0.018, sx < 0 ? "#b87333" : TONE.dark, 0, 12, 5), sx * 0.42, 0.78 + i * 0.14, 0));
    }
    gap.box(0.4, 0.14, 0.012, INK.amber, 0, 0.3, 0.456, 0.6).block(0.64, 0.5, 2.7);
    gap.item("gear", { at: [0, 1.3, 0.46], order: 4, use: "switch", say: ["SPARK", "throw the spark", "Spark coil"], cue: "zap", secs: 1.5, ramp: 0.12,
      read: ["A spark across the gap. Decode an invoice before you pay it: who you would pay, how much, and until when.", "It jumps, or it does not. This station never pays, creates or sends anything."],
      parts: [{ g: PART.arc("a"), at: [0, 2.5, 0], spin: ["x", 46], show: true }, { g: PART.arc("b"), at: [0, 2.5, 0], spin: ["x", -31], show: true }], led: [0.32, 0.37, 0.4565], tone: "amber" });
    // A node, the bay's right hand: the seed formats it can be made from, and the one public key other nodes know it by.
    const node1 = piece(B, 3.5, 0.9, -0.5);
    stand(node1, 0.9, 2.3, 0.7, 0, 0, TONE.graphite);
    node1.geo("round", moved(turnedX(disc(0.21, 0.012, "#101820", 20), Math.PI / 2), 0, 1.85, 0.35)).geo("round", moved(turnedX(torus(0.24, 0.03, TONE.steel, 0, 20, 6), Math.PI / 2), 0, 1.85, 0.37))
      .box(0.62, 0.3, 0.006, "#0c1117", 0, 1.0, 0.353).box(0.7, 0.04, 0.24, TONE.steel, 0, 0.7, 0.45).block(0.52, 0.6, 2.4, 0, 0.1);
    [TONE.wfi, TONE.cip, TONE.gas].forEach((color, i) => node1.bev(0.14, 0.22, 0.16, TONE.graphite, -0.24 + i * 0.24, 0.74, 0.45, 0.012).box(0.145, 0.04, 0.165, color, -0.24 + i * 0.24, 0.9, 0.45));
    node1.item("gear", { at: [0, 1.2, 0.58], order: 3.5, use: "feed", line: "One key, public.", say: ["LOAD", "load the next seed format", "Node"], cue: "key", mode: "step", count: 3, secs: 1.8, ramp: 0.45,
      read: (n) => ["aezeed: LND's cipher seed, 24 words. It notices a wrong passphrase.", "BIP-39: LDK's. It cannot notice a wrong passphrase: that only derives a different wallet.", "hsm_secret: Core Lightning's. The node key is the public identity other nodes see: a single key, not a channel backup."][n - 1],
      parts: [{ g: PART.cartridge(), at: [0, 1.15, 0.62], slide: [0, -0.2], show: true }, { g: PART.keyGlow(), at: [0, 1.85, 0.364], show: true, late: 0.5 }] });
    // The scanner an invoice comes in by, at the bench's end, and by the way in the glass it runs out by.
    bench.box(0.05, 0.6, 0.05, TONE.steel, -2.05, 0.93, -0.25).box(0.05, 0.05, 0.36, TONE.steel, -2.05, 1.5, -0.1).bev(0.16, 0.1, 0.16, TONE.graphite, -2.05, 1.4, 0.06, 0.02).box(0.04, 0.02, 0.04, INK.light, -2.05, 1.39, 0.06, 1).box(0.26, 0.004, 0.26, INK.paper, -2.05, 0.93, 0.07);
    for (const [qx, qz] of [[-0.08, -0.01], [0.08, -0.01], [-0.08, 0.15], [0, 0.07], [0.07, 0.14]]) bench.box(0.05, 0.004, 0.05, TONE.dark, -2.05 + qx, 0.932, qz);
    bench.item("gear", { at: [-2.05, 1.1, 0.2], led: [-2.05, 1.45, 0.1465], order: 0.5, use: "place", say: ["SCAN", "scan an invoice or offer", "Invoice scanner"], cue: "beep", secs: 1.6, ramp: 0.7,
      read: ["Scanned: a BOLT11 invoice. Its first letters name its network, before anything else is read.", "Scanned: a BOLT12 offer. An offer's signature is not checked here, so it is never marked verified."],
      parts: [{ g: PART.scan(), at: [-2.05, 0.945, -0.06], slide: [0, 0.26], show: true }] });
    const glass = piece(B, 2.6, 3.3, -0.4);
    stand(glass, 0.5, 0.95, 0.5, 0, 0, TONE.white);
    glass.box(0.3, 0.05, 0.012, INK.orange, 0, 0.6, 0.256, 0.7).box(0.03, 0.34, 0.03, TONE.steel, 0, 0.95, -0.18).box(0.03, 0.34, 0.03, TONE.steel, 0, 0.95, 0.18).rod(0, 1.24, -0.18, 0, 1.24, 0.18, 0.012, TONE.dark, 6).block(0.32, 0.32, 1.5);
    glass.item("gear", { at: [0, 1.2, 0.26], order: 5, use: "turn", say: ["TURN", "turn the expiry glass", "Expiry glass"], cue: "tick", mode: "toggle",
      read: () => "Turned. An invoice expires: this one in 1 hour. After that it is no use to anyone, and you ask for a new one.",
      parts: [{ g: PART.hourglass(), at: [0, 1.24, 0], swing: ["z", Math.PI] }] });
    K.stool(piece(B, 1.0, -0.2), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 77);
  };

  // ---- 08 Bitcoin Core: a wallet file's records in cold storage, its disc, its card index, and a rack with no cable in it --
  const core = (B, F, A) => {
    A.lamps = [];
    const unit = (x, z, turnBy, i) => { const P = piece(B, x, z, turnBy); K.freezer(P, { tone: i % 2 ? TONE.white : TONE.shade, demo: true, order: i === 2 || i === 6 ? 3 : undefined, use: "door" }); P.block(0.47, 0.45, 2.2); A.lamps.push(P.point(0.3, 1.9, 0.447, {})); };
    [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5].forEach((x, i) => unit(x, -F.hd + 0.6, 0, i));
    [-2.9, -1.9, -0.9, 0.1].forEach((z, i) => unit(F.hw - 0.6, z, -Math.PI / 2, i));
    // The file itself: a disc in a reader, and its descriptors printed out.
    const bench = piece(B, -F.hw + 0.75, 1.6, Math.PI / 2);
    K.bench(bench, { w: 2.8 }); bench.block(1.4, 0.42, 1.9);
    bench.bev(0.5, 0.1, 0.42, TONE.graphite, -0.6, 0.93, 0, 0.02).box(0.3, 0.03, 0.012, INK.teal, -0.6, 0.96, 0.216, 0.8);
    bench.item("gear", { at: [-0.6, 1.05, 0.22], order: 1, use: "feed", say: ["READ", "read the wallet file", "Disc reader"], cue: "servo", secs: 2.6, ramp: 0.7,
      read: ["wallet.dat read: 12 records. It is checked against itself, never against a node.", "Read again: the same 12 records, the same answer. A check you can repeat is a check you can trust."],
      parts: [{ g: PART.platter(), at: [-0.6, 1.035, 0], spin: ["y", 26] }], led: [-0.42, 0.985, 0.2165] });
    for (let i = 0; i < 4; i++) bench.box(0.3, 0.012, 0.4, i % 2 ? INK.paper : "#e8ecef", 0.5 + (i % 2) * 0.03, 0.93 + i * 0.013, 0.02);
    bench.item("gear", { at: [0.5, 1.0, 0.24], order: 2, use: "note", say: ["READ", "read the descriptors", "Descriptor printout"], cue: "tick", secs: 2.4, ramp: 0.6,
      read: ["Every descriptor ends in a checksum, recomputed here. One wrong character and it will not import.", "A descriptor's range is checked too, with the network the file was made for, its version and its flags."],
      parts: [{ g: PART.sheet(), at: [0.53, 0.99, 0.02], lift: 0.24, swing: ["x", 0.85], show: true }] });
    // The card index: a drawer for the record being checked.
    const index = piece(B, 2.0, 3.0, -0.4);
    stand(index, 0.9, 1.3, 0.6, 0, 0, TONE.white);
    for (let i = 0; i < 3; i++) if (i !== 1) index.box(0.8, 0.34, 0.012, TONE.shade, 0, 0.14 + i * 0.38, 0.302).box(0.26, 0.03, 0.03, TONE.dark, 0, 0.33 + i * 0.38, 0.32);
    index.box(0.8, 0.34, 0.006, "#101820", 0, 0.52, 0.303).block(0.5, 0.35, 1.4);
    index.item("gear", { at: [0, 0.75, 0.32], order: 4, use: "drawer", say: ["PULL", "pull the next record", "Card index"], cue: "drop", mode: "step", count: 12, secs: 1.8,
      read: (n) => `Record ${n} of 12 pulled, and checked against its neighbours: no duplicates, no orphans.`,
      parts: [{ g: PART.drawer(), at: [0, 0.52, 0.31], slide: [0, 0.34] }] });
    // It runs no node: the rack's cable hangs out of it.
    const rack = piece(B, -2.5, -2.6, 0.5);
    stand(rack, 0.7, 1.95, 0.7, 0, 0, TONE.graphite);
    rack.box(0.56, 1.6, 0.012, "#0c1117", 0, 0.24, 0.352).block(0.42, 0.42, 2.1);
    for (let i = 0; i < 6; i++) rack.box(0.5, 0.16, 0.012, "#1b232c", 0, 0.3 + i * 0.25, 0.357).box(0.03, 0.03, 0.012, "#39414a", -0.2, 0.37 + i * 0.25, 0.3625);
    rack.box(0.06, 0.06, 0.04, TONE.steel, 0.3, 1.6, 0.37);
    rack.item("gear", { at: [0, 1.2, 0.37], order: 5, use: "gauge", tone: "red", say: ["PLUG", "try the network cable", "Unplugged rack"], cue: "tick", secs: 2.4, ramp: 1.1,
      read: ["No node here: the cable stays out. This check needs no network, and gets none.", "Still out. Everything it checks is in the file in front of it."],
      parts: [{ g: PART.plug(), at: [0.3, 1.6, 0.39], swing: ["z", 0.5] }], led: [-0.2, 1.75, 0.3625] });
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 88);
  };

  // ---- 09 BIP-85 Station: one parent's reservoir, a robot that fills a well for each child, and the family it makes --
  const bip85 = (B, F, A) => {
    const deck = piece(B, 0, -1.2, 0);
    K.handler(deck, { w: 3.4, order: 2, use: "type" }); deck.block(1.75, 0.5, 2.2);
    K.bare.flask(deck, -1.45, 0.3, 0.9, 1.5);
    deck.box(2.3, 0.03, 0.14, TONE.graphite, 0.25, 0.9, 0.36);
    A.wells = [];
    for (let i = 0; i < 10; i++) A.wells.push(deck.point(-0.78 + i * 0.23, 0.93, 0.36, {}));
    A.head = deck.point(-1.45, 1.55, 0.36, {});
    // The index it is set to, on a dial on its front.
    deck.geo("round", moved(turnedX(disc(0.19, 0.03, INK.paper, 20), Math.PI / 2), -1.45, 0.52, 0.475));
    for (let i = 0; i < 10; i++) deck.geo("flat", moved(turnedZ(box({ w: 0.014, h: 0.04, d: 0.006, color: i ? TONE.dark : INK.orange, offset: { x: 0, y: 0.155, z: 0 } }), -i * Math.PI / 5), -1.45, 0.52, 0.51));
    A.dial = deck.point(-1.45, 0.52, 0.505, {});
    // The children, grown apart.
    const grow = piece(B, 0, -F.hd + 0.6, 0);
    [-2.6, -1.7, -0.8, 0.8, 1.7, 2.6].forEach((x, i) => K.incubator(grow, { ox: x, order: i === 1 || i === 4 ? 3 + (i > 2) : undefined, read: "A child, grown apart from the rest. A leaked child does not reveal the parent; a leaked parent reveals every child." }));
    grow.block(3.1, 0.42, 2.2);
    // The family: one parent bottle, and a child for each index, none of which leads back to it.
    const bench = piece(B, F.hw - 0.75, 1.2, -Math.PI / 2); K.bench(bench, { w: 3 }); bench.block(1.5, 0.42, 1.9);
    bench.glassCyl(0.1, 0.34, -1.15, 0.93, -0.05, 10).liquid([[0, 0], [0.085, 0], [0.085, 0.24], [0, 0.24]], -1.15, 0.93, -0.05, TONE.media, 10).cyl(0.06, 0.05, TONE.dark, -1.15, 1.27, -0.05, 8).rod(-1.15, 1.3, -0.05, 1.15, 1.3, -0.05, 0.012, TONE.steel, 5);
    for (let i = 0; i < 10; i++) { const x = -0.75 + i * 0.21; bench.glassCyl(0.045, 0.14, x, 0.93, -0.05, 8).liquid([[0, 0], [0.036, 0], [0.036, 0.09], [0, 0.09]], x, 0.93, -0.05, TONE.media, 8).cyl(0.03, 0.03, INK.blue, x, 1.07, -0.05, 8).rod(x, 1.1, -0.05, x, 1.3, -0.05, 0.006, TONE.steel, 4); }
    bench.item("note", { at: [0.2, 1.0, 0.1], chase: [-0.75, 0.93, 0.04], step: 0.21, count: 10, flat: true, order: 1, use: "pick", say: ["COUNT", "count the children", "Family rack", "tick", "Ten children from one parent, each a seed of its own. A leaked child does not reveal the parent; a leaked parent reveals every child."] });
    A.print = display(B, -2.7, 1.8, 2.1, 0.45);
    // What kind of child: a selector with a mark for each application, BIP39's at its top.
    const sel = piece(B, -F.hw + 0.55, -1.4, Math.PI / 2);
    stand(sel, 0.56, 1.1, 0.44, 0, 0, TONE.white);
    sel.box(0.36, 0.1, 0.012, TONE.screen, 0, 0.92, 0.226).box(0.28, 0.05, 0.012, INK.teal, 0, 0.945, 0.232, 0.8).geo("round", moved(turnedX(disc(0.21, 0.03, INK.paper, 20), Math.PI / 2), 0, 0.62, 0.22)).block(0.34, 0.28, 1.2);
    for (let i = 0; i < 5; i++) sel.geo("flat", moved(turnedZ(box({ w: 0.018, h: 0.05, d: 0.006, color: i ? TONE.dark : INK.orange, offset: { x: 0, y: 0.17, z: 0 } }), -i * Math.PI * 2 / 5), 0, 0.62, 0.255));
    sel.item("gear", { at: [0, 0.8, 0.24], order: 1.5, use: "dial", line: "Application set.", say: ["SET", "set the application", "Application selector"], cue: "key", mode: "step", count: 5, secs: 0.9,
      read: (n) => ["Application 39: the child is a BIP39 phrase.", "Application 2: the child is a WIF key.", "Application 32: the child is an XPRV.", "Application 128169: the child is HEX.", "Application 707764: the child is a Base64 password."][n % 5],
      parts: [{ g: PART.dial(), at: [0, 0.62, 0.25], index: ["z", -Math.PI * 2 / 5] }], led: [0.2, 0.97, 0.2265] });
    K.stool(piece(B, 1.9, 0.6), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 99);
  };

  // ---- 10 Privacy stations: a partition with two hatches, a tote for every payment, the tube they go by, and the code book --
  const privacy = (B, F, A) => {
    const wall = piece(B, -0.8, 0, 0);
    K.hatch(wall, { ox: -1.5, w: 2.9, order: 2, use: "door" }); K.hatch(wall, { ox: 1.5, w: 2.9, order: 2.5, use: "door" }); wall.block(3.0, 0.3, 2.6);
    A.hatch = wall.point(-1.5, 1.2, 0, {});
    A.plate = wall.point(1.5, 2.26, 0.058, {});
    const shelf = piece(B, -0.6, -3.6, 0);
    for (const y of [0.5, 1.2, 1.9]) shelf.box(5.6, 0.05, 0.6, TONE.steel, 0, y, 0);
    for (const x of [-2.8, -0.93, 0.93, 2.8]) shelf.box(0.06, 2.0, 0.6, TONE.steel, x, 0, 0);
    shelf.block(2.85, 0.34, 2.2);
    shelf.item("note", { at: [0, 1.3, 0.3], demo: true, order: 3, use: "pick", say: ["SEND", "send a payment to the one address", "Tote shelf"] });
    A.totes = [];
    for (let i = 0; i < 12; i++) A.totes.push(shelf.point(-2.3 + (i % 6) * 0.92, i < 6 ? 1.25 : 0.55, 0, {}));
    // A payment goes by tube: one capsule at a time, to an address nobody has seen.
    const tube = piece(B, 3.0, -1.6, -Math.PI / 2);
    stand(tube, 0.56, 1.0, 0.5, 0, 0, TONE.white);
    tube.glassCyl(0.1, 4.2, 0, 1.0, 0, 10).cyl(0.12, 0.05, TONE.steel, 0, 1.0, 0, 10).cyl(0.12, 0.05, TONE.steel, 0, 5.15, 0, 10).box(0.3, 0.16, 0.012, TONE.screen, 0, 0.7, 0.256).box(0.2, 0.06, 0.012, INK.teal, 0, 0.75, 0.262, 0.8).block(0.34, 0.32, 5.2);
    K.pipe(tube, [[0, 5.2, 0], [0, 5.6, 0], [0, 5.6, 3.6]], 0.1, TONE.cip);
    tube.item("gear", { at: [0, 1.1, 0.26], order: 1, use: "feed", say: ["SEND", "send a capsule up the tube", "Pneumatic tube"], cue: "valve", secs: 1.7, ramp: 0.8,
      read: ["Sent. On chain it lands on an address nobody has seen before.", "Sent again: the same published address, and another new one on chain.", "Sent. Two payments to you, and nothing on chain that joins them."],
      parts: [{ g: PART.capsule(), at: [0, 1.08, 0], lift: 3.9, show: true }], led: [0.2, 0.9, 0.2565] });
    // The label every parcel gets, and the code book.
    const bench = piece(B, F.hw - 0.75, 3.2, -Math.PI / 2); K.bench(bench, { w: 2.6 }); bench.block(1.3, 0.42, 1.9);
    bench.bev(0.5, 0.26, 0.4, TONE.white, 0.8, 0.93, 0, 0.03);
    bench.item("gear", { at: [0.8, 1.1, 0.2], led: [0.95, 1.06, 0.2065], order: 4, use: "feed", say: ["PRINT", "print a label", "Label printer"], cue: "tick", secs: 1.4, ramp: 0.5,
      read: ["A label is an address of its own off the one you publish, so you can tell who paid. Label 0 is kept for change: do not hand it out.", "Another label, another address to hand out. They all lead back to the same keys."],
      parts: [{ g: PART.label(), at: [0.8, 1.195, 0.12], slide: [0, 0.16], show: true }] });
    bench.box(0.3, 0.03, 0.42, "#27313b", -0.55, 0.93, 0.02).box(0.14, 0.012, 0.38, INK.paper, -0.625, 0.96, 0.02).box(0.14, 0.012, 0.38, INK.paper, -0.475, 0.96, 0.02);
    for (let i = 0; i < 5; i++) bench.box(0.1, 0.002, 0.008, TONE.dark, -0.625, 0.9725, -0.1 + i * 0.05).box(0.1, 0.002, 0.008, TONE.dark, -0.475, 0.9725, -0.1 + i * 0.05);
    bench.item("gear", { at: [-0.55, 1.0, 0.24], order: 5, use: "note", say: ["WRITE", "write a contact's payment code down", "Payment code book"], cue: "tick", secs: 1.4,
      read: ["BIP-47: derive your own payment code, decode a contact's, and list the addresses the two of you share, 10 to a page.", "The first payment to a new contact is announced by a notification transaction, which leaves a link on chain between the two wallets."],
      parts: [{ g: PART.pencil(), at: [-0.5, 0.975, 0.1], slide: [0.06, 0.02], wobble: [0.012, 0.01, 7] }] });
    A.from = piece(B, -2.3, 2.2, 0).point(0, 1.2, 0, {});
    K.stool(piece(B, 2.4, 3.2), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 110);
  };

  // ---- 11 Vanity: a floor of grinders, each a Worker, the fans that cool them, and the odds they work against --------
  const vanity = (B, F, A) => {
    A.rotors = [];
    let n = 0;
    for (const z of [-0.4, -2.8]) for (const x of [-3, -1, 1, 3]) { const P = piece(B, x, z, 0); K.centrifuge(P, { order: n === 1 || n === 6 ? 2 + (n > 3) : undefined, use: "lid" }); P.block(0.42, 0.44, 1.2); A.rotors.push(P.point(0, 1.012, -0.04, {})); n++; }
    // (the formula, hung over the grinders' front row)
    A.wall = display(B, 0, -1.2, 3.0, 0, 2.7, true);
    // The odds: every character asked for is 32 times the work.
    const bench = piece(B, F.hw - 0.75, 3.0, -Math.PI / 2); K.bench(bench, { w: 2.6, shelf: false }); bench.block(1.3, 0.42, 1.9);
    bench.box(0.05, 0.47, 0.05, TONE.steel, -0.85, 0.93, -0.26).box(0.05, 0.47, 0.05, TONE.steel, 0.85, 0.93, -0.26).bev(1.9, 0.44, 0.06, TONE.graphite, 0, 1.4, -0.26, 0.015);
    A.odds = bench.point(0, 1.62, -0.228, {});
    bench.bev(0.5, 0.16, 0.22, TONE.graphite, -1.02, 0.93, 0, 0.02).box(0.42, 0.1, 0.006, "#0c1117", -1.02, 0.96, 0.113);
    bench.item("gear", { at: [-1.02, 1.05, 0.14], order: 1.5, use: "gauge", line: "Still counting.", say: ["COUNT", "run the candidate counter", "Candidate counter"], cue: "servo", secs: 2.6, ramp: 0.5,
      read: ["One passphrase after another, on a key you already hold. The default range is 1,000,000 candidates.", "Still counting. Every single try costs 2,048 rounds of stretching."],
      parts: [0, 1, 2, 3, 4, 5].map((i) => ({ g: PART.digit(), at: [-1.02 + (i - 2.5) * 0.066, 1.01, 0.085], spin: ["x", 40 - i * 6] })) });
    bench.item("note", { at: [0.2, 1.2, 0.2], chase: [-0.66, 0.93, 0.25], step: 0.44, count: 4, flat: true, order: 1, use: "gauge", say: ["ODDS", "read the odds board", "Odds board", "tick", "Each character you ask for multiplies the tries by 32: 32, then 1,024, then 32,768, then over a million."] });
    // Grinding is heat: the fans that carry it off.
    const fans = piece(B, -3.2, -F.hd + 0.6, 0);
    stand(fans, 1.1, 2.2, 0.6, 0, 0, TONE.white);
    fans.geo("round", moved(turnedX(disc(0.42, 0.03, "#101820", 20), Math.PI / 2), 0, 1.66, 0.302)).geo("round", moved(turnedX(torus(0.42, 0.03, TONE.steel, 0, 20, 6), Math.PI / 2), 0, 1.66, 0.34)).box(0.5, 0.2, 0.012, TONE.screen, 0, 0.9, 0.306).box(0.3, 0.08, 0.012, INK.teal, -0.05, 0.96, 0.312, 0.8).block(0.6, 0.36, 2.3);
    fans.item("gear", { at: [0, 1.0, 0.32], order: 4, use: "dial", line: "Cooler already.", say: ["FANS", "switch the cooling fans", "Cooling fans"], cue: "servo", mode: "toggle",
      read: (on) => on ? "Fans on. Grinding is only heat and patience: it makes no new entropy, and no new key." : "Fans off.",
      parts: [{ g: PART.fan(), at: [0, 1.66, 0.345], spin: ["z", 22] }], led: [0.3, 0.96, 0.3125] });
    K.stool(piece(B, 2.3, 3.0), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 121);
  };

  // ---- 12 Entropy Journal: the notebook's desk, its files, the board that is wiped, and the autoclave that is End Session --
  const journal = (B, F, A) => {
    const clave = piece(B, 0.6, -3.6, 0);
    K.autoclave(clave, { vent: LAYOUT.HALL.h - 0.4, order: 5, use: "turn" }); clave.block(1.0, 0.8, 3);
    A.steam = clave.point(-0.25, 1.9, 0.95, {});
    const desk = piece(B, -F.hw + 0.75, 1.4, Math.PI / 2); K.bench(desk, { w: 3.2 }); desk.block(1.6, 0.42, 1.9);
    desk.box(0.34, 0.02, 0.44, INK.paper, -0.7, 0.93, 0.02).box(0.34, 0.02, 0.44, INK.paper, -0.34, 0.93, 0.02).box(0.02, 0.025, 0.44, TONE.graphite, -0.52, 0.93, 0.02);
    for (let i = 0; i < 6; i++) desk.box(0.26, 0.004, 0.012, TONE.dark, -0.7, 0.951, -0.14 + i * 0.06);
    desk.item("gear", { at: [-0.52, 1.0, 0.24], order: 1, use: "note", say: ["WRITE", "write in the journal", "Lab notebook"], cue: "tick", secs: 1.4, read: "Written.",
      parts: [{ g: PART.pencil(), at: [-0.4, 0.9545, 0.08], slide: [0.1, 0.03], wobble: [0.012, 0.01, 7] }] });
    desk.bev(0.5, 0.24, 0.4, TONE.white, 0.5, 0.93, 0, 0.03).box(0.3, 0.01, 0.14, INK.paper, 0.5, 1.0, 0.22);
    desk.item("gear", { at: [0.5, 1.1, 0.2], led: [0.68, 1.1, 0.2065], order: 2, use: "feed", say: ["BACKUP", "download a backup", "Backup writer"], cue: "tick", secs: 1.6, ramp: 0.5, read: "Downloaded.",
      parts: [{ g: PART.label(), at: [0.5, 1.012, 0.2], slide: [0, 0.14], show: true }] });
    // Its files: notes, public keys, and the session's own.
    const files = piece(B, F.hw - 0.62, 0.6, -Math.PI / 2);
    stand(files, 0.9, 1.3, 0.6, 0, 0, TONE.shade);
    for (let i = 0; i < 3; i++) if (i !== 1) files.box(0.8, 0.34, 0.012, TONE.white, 0, 0.14 + i * 0.38, 0.302).box(0.26, 0.03, 0.03, TONE.dark, 0, 0.33 + i * 0.38, 0.32);
    files.box(0.8, 0.34, 0.006, "#101820", 0, 0.52, 0.303).block(0.5, 0.35, 1.4);
    files.item("gear", { at: [0, 0.75, 0.32], order: 3, use: "drawer", say: ["FILE", "open the next file drawer", "Filing cabinet"], cue: "drop", mode: "step", count: 3, secs: 1.8,
      read: (n) => ["Notes: timestamped pages, up to 100 of them.", "Keys: what made each key: the rolls, the words, the path. Never the results.", "Session: a report and a log. Revealed, the report holds recovery material: treat it like a seed backup."][n - 1],
      parts: [{ g: PART.drawer(), at: [0, 0.52, 0.31], slide: [0, 0.34] }] });
    // What the page remembers is wiped: the board says how.
    const board = piece(B, -2.2, -F.hd + 0.6, 0);
    board.box(0.08, 2.0, 0.08, TONE.steel, -1.05, 0, 0).box(0.08, 2.0, 0.08, TONE.steel, 1.05, 0, 0).bev(2.2, 1.2, 0.06, TONE.white, 0, 0.9, 0, 0.02).box(2.3, 0.06, 0.4, TONE.dark, 0, 0, 0).box(2.0, 0.04, 0.08, TONE.steel, 0, 0.86, 0.05).block(1.15, 0.24, 2.1);
    board.item("gear", { at: [0, 1.4, 0.06], order: 4, use: "wipe", say: ["WIPE", "wipe the board, or write on it again", "Wipe board"], cue: "servo", mode: "toggle",
      read: (on) => on ? "Wiped: 0x55, then 0xAA, then 0xFF, then zero. What was not downloaded is gone." : "Notes again. They live only in this page's memory.",
      parts: [{ g: PART.scribble(), at: [0, 1.5, 0.033], hide: true }, { g: PART.wiper(), at: [-0.95, 1.5, 0.07], slide: [1.9, 0] }] });
    const bins = piece(B, 2.8, 3.6, 0); K.drum(bins, 0, 0, INK.red); K.drum(bins, 0.56, 0.1, INK.red); K.park(bins, 0.66, 0.42, 0.28, 0.05); bins.block(0.6, 0.35, 1, 0.28, 0);
    K.stool(piece(B, -2.6, 1.4), 0, 0);
    A.console = consoleAt(B, 0, F.edge - CONSOLE_IN).point(...SCREEN_AT, {});
    dress(B, F, 132);
  };

  const BUILD = { entropy, seed, privkey, keys, multisig, psbt, lightning, core, bip85, privacy, vanity, journal };
  /** Every furnished bay's meshes and anchors, made once a page. */
  const build = cached(() => {
    const out = {}, strays = [];
    for (const b of BAYS) {
      const make = BUILD[b.id];
      if (!make) continue;
      const F = frameOf(b), B = bag(F.x, F.z, F.turn), A = {};
      make(B, F, A);
      // Everything a station builds stands inside its own bay's outline, and so out of the floor's marked aisles and
      // in front of the deck's columns.
      const r = (v) => Math.round(v * 100) / 100;
      for (const k of B.blocks) {
        const out = k[0] < b.x - b.hw - 1e-6 || k[1] > b.x + b.hw + 1e-6 || k[2] < b.z - b.hd - 1e-6 || k[3] > b.z + b.hd + 1e-6;
        const aisle = CM.AISLES.some((a) => k[0] < a[1] - 1e-6 && k[1] > a[0] + 1e-6 && k[2] < a[3] - 1e-6 && k[3] > a[2] + 1e-6);
        if (out || aisle) strays.push(`${b.id} [${r(k[0])}, ${r(k[1])}] x [${r(k[2])}, ${r(k[3])}] ${aisle ? "in an aisle" : "outside its bay"}`);
      }
      out[b.id] = { ...close(B), A, F };
    }
    if (strays.length) throw new Error(`cleanroom-stations: ${strays.length} thing(s) stand outside their bays: ${strays.join("; ")}`);
    return out;
  });
  // Lamps a station lights: one small mesh in each colour, shared.
  const LAMP = models.variants((key) => noShadow(box({ w: 0.07, h: 0.07, d: 0.03, color: { green: INK.green, red: INK.red, amber: INK.amber, off: "#39414a" }[key], emissive: key === "off" ? 0 : 1 })));
  const CAP = models.variants((key) => noShadow(merge(box({ w: 0.07, h: 0.17, d: 0.07, color: "#dfe7ec", offset: { x: 0, y: 0.085, z: 0 } }), box({ w: 0.08, h: 0.05, d: 0.08, color: { off: "#59636d", receive: INK.green, change: INK.blue }[key], emissive: key === "off" ? 0 : 0.9, offset: { x: 0, y: 0.195, z: 0 } }))));
  const VIAL24 = models.variants((key) => noShadow(merge(box({ w: 0.08, h: 0.22, d: 0.08, color: "#dfe7ec", offset: { x: 0, y: 0.11, z: 0 } }), box({ w: 0.09, h: 0.06, d: 0.09, color: key === "off" ? "#59636d" : key === "sum" ? INK.green : INK.blue, emissive: key === "off" ? 0 : 0.8, offset: { x: 0, y: 0.25, z: 0 } }))));
  const KEY = cached(() => merge(models.turnedX(models.turn([[0, 0], [0.05, 0], [0.05, 0.03], [0, 0.03]], 10, "#e8c15a"), Math.PI / 2), box({ w: 0.035, h: 0.11, d: 0.02, color: "#e8c15a", offset: { x: 0, y: 0.07, z: 0.02 } })));
  const WHEEL = cached(() => { const g = merge(models.torus(0.2, 0.025, INK.red, 0, 16, 6), ...[0, 1, 2].map((i) => models.turnedY(box({ w: 0.4, h: 0.03, d: 0.03, color: INK.red }), i * Math.PI / 3))); return g; });
  const LEVEL = cached(() => noShadow(box({ w: 0.055, h: 1, d: 0.02, color: TONE.media, emissive: 0.8, offset: { x: 0, y: 0.5, z: 0 } })));
  // What the other stations move or light: a tray of vials on the PSBT line, a grinder's rotor, the liquid handler's
  // head, a parcel and the tote it ends in, and a card with the app's address as a QR for the scanner.
  const TRAY = cached(() => merge(models.bevelBox({ w: 0.34, h: 0.05, d: 0.22, color: TONE.graphite, bevel: 0.01, offset: { x: 0, y: 0.025, z: 0 } }), ...[-0.1, 0, 0.1].map((x) => box({ w: 0.06, h: 0.16, d: 0.06, color: "#dfe7ec", offset: { x, y: 0.13, z: 0 } })),
    ...[-0.1, 0, 0.1].map((x) => box({ w: 0.07, h: 0.04, d: 0.07, color: INK.orange, emissive: 0.7, offset: { x, y: 0.23, z: 0 } }))));
  const ROTOR = cached(() => merge(models.turn([[0, 0], [0.24, 0], [0.24, 0.035], [0, 0.035]], 14, TONE.steel), box({ w: 0.4, h: 0.012, d: 0.05, color: INK.orange, emissive: 0.6, offset: { x: 0, y: 0.041, z: 0 } }), box({ w: 0.05, h: 0.012, d: 0.4, color: TONE.dark, offset: { x: 0, y: 0.044, z: 0 } })));
  const HEAD = cached(() => merge(models.bevelBox({ w: 0.3, h: 0.22, d: 0.2, color: TONE.white, bevel: 0.02 }), ...[-0.09, -0.03, 0.03, 0.09].map((x) => box({ w: 0.018, h: 0.2, d: 0.018, color: TONE.steel, offset: { x, y: -0.2, z: 0 } })),
    box({ w: 0.12, h: 0.03, d: 0.012, color: INK.teal, emissive: 0.9, offset: { x: 0, y: 0.04, z: 0.106 } })));
  const PARCEL = cached(() => merge(models.bevelBox({ w: 0.34, h: 0.22, d: 0.26, color: INK.orange, bevel: 0.02 }), box({ w: 0.2, h: 0.1, d: 0.012, color: INK.paper, offset: { x: 0, y: 0, z: 0.136 } })));
  // (a tote: empty, holding a payment, or under the scan's light)
  const TOTE = models.variants((key) => merge(models.bevelBox({ w: 0.7, h: 0.4, d: 0.46, color: key === "on" ? "#f2b24c" : key === "found" ? "#ffd27a" : key === "scan" ? "#e6f1f7" : "#cfd6dc", bevel: 0.03, offset: { x: 0, y: 0.2, z: 0 } }),
    box({ w: 0.3, h: 0.14, d: 0.012, color: key === "on" || key === "found" ? INK.green : key === "scan" ? INK.light : "#8b959e", emissive: key === "off" ? 0 : key === "found" ? 1 : 0.9, offset: { x: 0, y: 0.2, z: 0.236 } })));
  const CARD = cached(() => BL.labDoors.picture(0.3, 0.3, 500, (g, W) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, W);
    const q = BL.qr.encode("https://entropylab.online"), c = W / (q.size + 4);
    g.fillStyle = "#111111";
    for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.modules[y * q.size + x]) g.fillRect((x + 2) * c, (y + 2) * c, c + 0.5, c + 0.5);
  }, 0.9));
  const PLATE = models.variants((key) => BL.labDoors.picture(...{ bank: [5.2, 0.24, 300], safe: [1.1, 0.16, 300], watch: [1.3, 0.16, 300], warn: [1.7, 0.26, 300], sp: [2.5, 0.2, 300], never: [0.56, 0.12, 600], quorum: [0.62, 0.1, 600] }[key], (g, W, H) => {
    g.fillStyle = "#0f151c"; g.fillRect(0, 0, W, H); g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = key === "safe" || key === "warn" || key === "never" ? "#ff4438" : key === "watch" ? "#26b54c" : "#eef6f8";
    const words = { bank: "BIP39 WORD BANK  ·  2,048 WORDS  ·  11 BITS EACH", safe: "RECOVERY MATERIAL · PRIVATE", watch: "WATCH-ONLY EXPORTS · PUBLIC", warn: "BRAIN WALLET WARNING · READ BEFORE USE", sp: "ONE ADDRESS, PUBLISHED ONCE · sp1q…", never: "IT NEVER SIGNS", quorum: "QUORUM: 2 OF 3" }[key];
    g.font = `700 ${H * 0.52}px ${SANS}`;
    const rows = g.measureText(words).width > W * 0.94 * 1.3 ? words.split(" · ") : [words];
    rows.forEach((row, i) => { fit(g, row, H * (rows.length > 1 ? 0.36 : 0.52), SANS, W * 0.92, "700"); g.fillText(row, W / 2, H * (rows.length > 1 ? 0.31 + i * 0.42 : 0.54)); });
  }, 0.9));

  // The vanity bay's odds: what each character asked for costs.
  const ODDS = cached(() => BL.labDoors.picture(1.8, 0.36, 420, (g, W, H) => {
    g.fillStyle = "#0f151c"; g.fillRect(0, 0, W, H); g.textAlign = "center"; g.textBaseline = "alphabetic";
    g.fillStyle = "#9aa4ad"; fit(g, "EACH CHARACTER ASKED FOR MULTIPLIES THE TRIES BY ABOUT 32", H * 0.15, SANS, W * 0.94, "700"); g.fillText("EACH CHARACTER ASKED FOR MULTIPLIES THE TRIES BY ABOUT 32", W / 2, H * 0.22);
    [["1 character", "32"], ["2 characters", "1,024"], ["3 characters", "32,768"], ["4 characters", "1,048,576"]].forEach(([label, tries], i) => {
      const x = W * (0.133 + i * 0.2445);
      g.fillStyle = "#19222c"; g.fillRect(x - W * 0.112, H * 0.32, W * 0.224, H * 0.6);
      g.fillStyle = "#ff9900"; g.fillRect(x - W * 0.112, H * 0.32, W * 0.224, H * 0.03);
      g.fillStyle = "#9aa4ad"; fit(g, label, H * 0.14, SANS, W * 0.2, ""); g.fillText(label, x, H * 0.54);
      g.fillStyle = "#eef6f8"; fit(g, tries, H * 0.25, MONO, W * 0.2, "600"); g.fillText(tries, x, H * 0.83);
    });
  }, 0.9));
  // What the other pieces work with, each made once: a tank's hand wheel on its stem, a bioreactor's drive, a drum's
  // lid in its colour, a dewar's plug, a balance's weight, and the small lights (a lamp on a face, a tile on a bench).
  const WHEELV = cached(() => merge(models.turnedX(WHEEL(), Math.PI / 2), moved(models.turnedX(models.turn([[0, 0], [0.035, 0], [0.035, 0.16], [0, 0.16]], 8, TONE.steel), Math.PI / 2), 0, 0, -0.16)));
  const SPINNER = cached(() => merge(models.turn([[0, 0], [0.05, 0], [0.05, 0.1], [0, 0.1]], 10, TONE.dark), box({ w: 0.3, h: 0.06, d: 0.022, color: INK.orange, offset: { x: 0, y: 0.06, z: 0 } }), box({ w: 0.022, h: 0.05, d: 0.3, color: TONE.steel, offset: { x: 0, y: 0.06, z: 0 } })));
  const LID = models.variants((key) => { const [r, color] = key.split("|"); return merge(models.turn([[0, 0], [+r, 0], [+r, 0.06], [0, 0.06]], 12, color), box({ w: 0.14, h: 0.03, d: 0.04, color: TONE.dark, offset: { x: 0, y: 0.075, z: 0 } })); });
  const PLUG = models.variants((r) => merge(models.turn([[0, 0], [+r, 0], [+r, 0.07], [0, 0.07]], 12, TONE.dark), models.turn([[0, 0.07], [0.03, 0.07], [0.03, 0.16], [0, 0.16]], 8, TONE.steel)));
  const WEIGHT = cached(() => merge(models.turn([[0, 0], [0.03, 0], [0.03, 0.04], [0.012, 0.045], [0.012, 0.06], [0, 0.06]], 10, "#e8c15a")));
  // A freezer's door, hinged down its left edge (`h` tall, in its body's tone), and an incubator's: a steel frame with
  // its handle, and the pane in it.
  const DOOR = models.variants((key) => { const [h, tone] = key.split("|"); return merge(box({ w: 0.84, h: +h, d: 0.03, color: tone, offset: { x: 0.42, y: +h / 2, z: 0 } }), box({ w: 0.8, h: +h - 0.08, d: 0.006, color: TONE.shade, offset: { x: 0.42, y: +h / 2, z: 0.018 } }),
    box({ w: 0.035, h: 0.7, d: 0.044, color: TONE.dark, offset: { x: 0.75, y: Math.min(+h - 0.5, 0.85), z: 0.043 } })); });
  const PANE_FRAME = cached(() => merge(...[[0.35, 0.015, 0.7, 0.03], [0.35, 0.645, 0.7, 0.03], [0.015, 0.33, 0.03, 0.66], [0.685, 0.33, 0.03, 0.66]].map(([x, y, w, h]) => box({ w, h, d: 0.024, color: TONE.steel, offset: { x, y, z: 0 } })),
    box({ w: 0.03, h: 0.34, d: 0.04, color: TONE.steel, offset: { x: 0.62, y: 0.33, z: 0.03 } })));
  const PANE = cached(() => { const g = noShadow(box({ w: 0.64, h: 0.6, d: 0.012, color: TONE.glass, offset: { x: 0.35, y: 0.33, z: 0 } })); g.glass = 0.1; return g; });
  const TONES = { off: "#39414a", green: INK.green, amber: INK.amber, red: INK.red };
  const LED = models.variants((key) => noShadow(box({ w: 0.022, h: 0.022, d: 0.012, color: TONES[key], emissive: key === "off" ? 0 : 1 })));
  const TILE = models.variants((key) => noShadow(box({ w: 0.026, h: 0.012, d: 0.026, color: TONES[key], emissive: key === "off" ? 0 : 1, offset: { x: 0, y: 0.003, z: 0 } })));
  // A speck no eye finds: what a pointer picks a big machine by, where it has no working part of its own to pick.
  const SPECK = cached(() => noShadow({ verts: [0, 0, 0, 0.001, 0, 0, 0, 0, 0.001], faces: [{ i: [0, 2, 1], color: [20, 24, 28], emissive: 0 }], lines: [] }));
  // What working each kind of piece is called on the act button, what the hint says of it, and its name.
  const WORK = {
    tank: ["VALVE", "turn the tank's valve", "Process tank"], bioreactor: ["STIR", "start the bioreactor's agitator", "Bioreactor"], bottles: ["CHECK", "check the media bottles", "Media bottles"],
    tubes: ["SCAN", "scan the tube rack", "Tube rack"], flask: ["CHECK", "check the culture flask", "Culture flask"], balance: ["WEIGH", "weigh on the balance", "Balance"], scope: ["LOOK", "look down the microscope", "Microscope"],
    cabinet: ["AIRFLOW", "start the cabinet's airflow", "Biosafety cabinet"], freezer: ["CHECK", "check the freezer", "Freezer"], dewar: ["OPEN", "open the dewar", "Nitrogen dewar"],
    incubator: ["CHECK", "check the incubator", "Incubator"], cart: ["PUSH", "push the cart", "Lab cart"], drum: ["OPEN", "open the drum", "Waste drum"], stool: ["SIT", "sit down", "Lab stool"],
    gases: ["GAUGE", "read the gas gauge", "Gas cylinders"], gear: ["USE", "work it", "Machine"], safety: ["TEST", "test the eyewash", "Safety station"], shaker: ["SHAKE", "run the orbital shaker", "Orbital shaker"], isolator: ["USE", "work the glove box", "Glove-box isolator"], centrifuge: ["RUN", "run the grinders", "Grinder"],
    handler: ["RUN", "run the liquid handler", "Liquid handler"], conveyor: ["RUN", "run the line", "Inspection line"], autoclave: ["RUN", "run the autoclave", "Autoclave"], hatch: ["PASS", "use the pass-through", "Pass-through hatch"],
    store: ["PICK", "work the vial carousel", "Vial carousel"]
  };

  /** A visit's stations. */
  const create = ({ hud, steam = null, puff = null, sound = null, sit = null, onWhole = null }) => {
    const made = build(), nodes = [], floors = [], blocks = [], spots = [], picks = [], screens = [], ticks = [], resets = [], peeks = {}, items = [], mains = {}, consoles = {}, tally = {}, teases = {}, openers = {};
    const node = (geometry, at, turnBy = 0, tilt = 0) => { const n = createNode({ geometry, position: { x: at.x, y: at.y, z: at.z }, rotation: { x: tilt, y: at.turn + turnBy, z: 0 }, sightHidden: true }); nodes.push(n); return n; };
    // A station's screen: painted when `dirty`, one screen a frame.
    const show = (id, at, w, h, px, paint, tilt = 0) => { const s = screen(w, h, px); s.paint = paint; s.dirty = true; s.node = node(s.geo, at, 0, tilt); picks.push({ node: s.node, id, radius: Math.max(w, h) * 0.6 }); screens.push(s); if (!consoles[id]) consoles[id] = s; return s; };
    // A bay's pieces worked so far by the visitor, its demonstration among them: its console counts them, and once
    // they have all been worked the bay is whole (`onWhole`: its totem's light turns green), until End Session.
    const count = (id) => { const T = tally[id], s = consoles[id]; if (!T || !s) return; s.badge = `${T.seen.size}/${T.total}`; s.whole = T.seen.size === T.total; s.dirty = true; };
    const mark = (id, what) => {
      const T = tally[id];
      if (!T || T.seen.has(what)) return;
      T.seen.add(what); count(id);
      if (T.seen.size < T.total) return;
      const bay = BAYS.find((b) => b.id === id);
      say("ready", { x: bay.x, y: 2, z: bay.z });
      let whole = true;
      for (const k in tally) if (tally[k].seen.size < tally[k].total) whole = false;
      toast(whole ? "Every piece of every station worked. The whole lab is yours." : `${bay.name}: every piece worked.`);
      if (onWhole) onWhole(id, true);
    };
    // What a station says to its visitor is a sentence to be read, and the page's toast shows for under three seconds:
    // so a reading is shown again until it has been up long enough for its length (about seventeen letters a second,
    // nine seconds at most), unless something else has taken the toast's place meanwhile.
    let told = "", toldFor = 0, toldAt = 0;
    const toast = (text) => { told = text; toldFor = Math.min(9, text.length * 0.058) - 2.8; toldAt = 0; hud.toast(text, "cleanroom"); };
    ticks.push((dt) => {
      if (toldFor <= 0) return;
      toldAt += dt;
      if (toldAt < 2.4) return;
      toldAt = 0; toldFor -= 2.4;
      // Still the line in the message list (hud.js `toastShown`): written over again so it stays up.
      if (BL.hud.toastShown("cleanroom", told)) hud.toast(told, "cleanroom"); else toldFor = 0;
    });
    // A place to stand and press: the act button's word for it, what the press does (`tip`, for the hint), and the press.
    // (`use` and `order`: how a member of staff stands working it, and where it comes in the bay's workflow)
    // A station whose demonstration is a procedure gives `label` and `tip` as functions of the step it has reached
    // (each returning one of a fixed list of words, so reading them every frame makes nothing).
    const word = (v) => typeof v === "function" ? v() : v;
    const spot = (id, at, reach, label, tip, press, learn = false, use = "type", order = 90) => {
      const s = { id, x: at.x, y: 1.25, z: at.z, face: at.face === undefined ? at.turn + Math.PI : at.face, reach, learn, use, order, console: false, get label() { return word(label); }, get tip() { return word(tip); },
        press: () => { const did = press(); if (did !== false) mark(id, "demo"); return did; } };
      spots.push(s); (mains[id] = mains[id] || []).push(s);
      return s;
    };
    // Each bay's meshes, and a group for each of its moving parts, which a piece slides or shakes as one.
    const groups = {};
    for (const id in made) {
      const m = made[id];
      for (const key of ["body", "glow", "liquid", "glass", "floor"]) if (m[key]) { const n = createNode({ geometry: m[key], sightHidden: key !== "body" }); nodes.push(n); if (key === "floor") floors.push(n); }
      for (const b of m.blocks) blocks.push(b);
      groups[id] = m.subs.map((part) => {
        const g = createNode({});
        for (const key of ["body", "glow", "liquid", "glass"]) if (part[key]) addChild(g, createNode({ geometry: part[key], sightHidden: key !== "body" }));
        nodes.push(g);
        return g;
      });
    }
    const front = (at, out = 0.85) => ({ x: at.x + Math.sin(at.turn) * out, z: at.z + Math.cos(at.turn) * out, face: at.turn + Math.PI });
    // A demonstration runs across its bay's own machines. `machine(id, name, n)` is the n-th piece of that name in
    // the bay; `run` works it where it stands, quietly (its parts move and it sounds low, with no reading: the
    // demonstration says what is going on); `put` sets a switch. `later(seconds, fn)` has a thing happen that long
    // on, so a press sets a whole run going; End Session forgets what was still to come.
    const machine = (id, name, n = 0) => { for (let i = 0; i < items.length; i++) if (items[i].id === id && items[i].name === name && n-- === 0) return items[i]; return null; };
    // (`SILENT`: the piece moves and makes no sound of its own; the demonstration sounds what it wants heard)
    const SILENT = 2;
    const run = (id, name, n = 0) => { const it = machine(id, name, n); if (it) it.press(SILENT); return it; };
    const put = (id, name, a, b) => { const it = machine(id, name); if (it && it.set) it.set(a, b); return it; };
    // (a piece looked up once, the first time its bay's demonstration reaches for it)
    const pieceOf = (id, name, n = 0) => { let it = null; return () => it || (it = machine(id, name, n)); };
    // The session's log, which the Journal's console shows and End Session wipes: what each station was given,
    // never what it made.
    const LOG = [];
    let events = 0;
    const logged = (text) => { LOG.push(text); if (LOG.length > 4) LOG.shift(); events++; if (consoles.journal) consoles.journal.dirty = true; };
    resets.push(() => { LOG.length = 0; events = 0; });
    const queue = [];
    // (a callback that changes a bay checks the bay still stands where it was asked from: the visitor may have pressed on)
    const later = (seconds, fn) => { queue.push({ t: seconds, fn }); };
    ticks.push((dt) => { for (let i = queue.length - 1; i >= 0; i--) { const q = queue[i]; q.t -= dt; if (q.t <= 0) { queue.splice(i, 1); q.fn(); } } });
    resets.push(() => { queue.length = 0; });
    // What a bay makes of its visitor working one of its pieces: `before[id](item)` may refuse it with a word why
    // (a deck dealt unshuffled), and `after[id](item)` takes it into the bay's own count (a card toward the deck).
    const before = {}, after = {};
    // A demonstration's steps down a console's screen: done, being done, and still to come.
    const steps = (s, list, at, y0 = 0.36, gap = 0.098, size = 0.046) => {
      const { g, W, H } = s;
      list.forEach((text, i) => {
        const y = H * (y0 + i * gap), mark = H * size * 0.62;
        g.fillStyle = i < at ? UI.green : i === at ? UI.orange : UI.faint; g.fillRect(W * 0.05, y - mark * 0.92, mark, mark);
        g.textAlign = "left"; g.fillStyle = i < at ? UI.fg : i === at ? UI.orange : UI.muted; fit(g, text, H * size, SANS, W * 0.84, i === at ? "700" : "400"); g.fillText(text, W * 0.05 + mark * 1.7, y);
      });
    };
    // A station's sound, where it happens (cleanroom-audio.js's cues).
    const say = (name, at, loud = 1) => { if (sound) sound(name, at.x, at.y === undefined ? 1 : at.y, at.z, loud); };
    let grindOf = null, grindAt = { x: 0, z: 0 };

    // 01: a press rolls a handful of five dice in the glove box and enters their faces: the log writes them down, the
    // console counts the rolls and their bits toward each phrase length, and the wall shows how the faces fell beside
    // what every other way of bringing entropy in this bay has brought so far: cards dealt (shuffled first, and
    // shuffled again once all 52 are out), coins flipped, and numbered balls drawn, each counted in its own bits.
    if (made.entropy) {
      const A = made.entropy.A, S = { rolls: 0, faces: [0, 0, 0, 0, 0, 0], hand: [0, 0, 0, 0, 0], t: 0, hop: 0, cards: 0, deck: 0, cardBits: 0, shuffled: false, flips: 0, heads: 0, draws: 0, note: "" };
      const dice = A.dice.map((at) => node(DIE(), at)), rnd = (n) => BL.math.randomInt ? BL.math.randomInt(n) : Math.floor(Math.random() * n);
      // Each die's turn at rest, set as it is rolled (`models.dieRotationFor`).
      const ups = A.dice.map((at) => ({ x: 0, y: at.turn, z: 0 }));
      const wordsFor = (rolls) => rolls >= 100 ? 24 : rolls >= 87 ? 21 : rolls >= 75 ? 18 : rolls >= 62 ? 15 : rolls >= 50 ? 12 : 0;
      // (worked by the staff, one die only hops where it lies: no roll is counted)
      teases.entropy = () => { if (S.t <= 0) S.hop = 0.5; };
      const con = show("entropy", A.console, 0.86, 0.54, 620, (s) => {
        head(s, "BRING YOUR OWN ENTROPY", "Dice rolls");
        const bits = S.rolls * Math.log2(6), words = wordsFor(S.rolls);
        line(s, `${S.rolls} of 100 recommended rolls`, 0.37, 0.068);
        bar(s, 0.4, S.rolls / 100, UI.orange, 0.045);
        for (const [n, w] of [[50, 12], [62, 15], [75, 18], [87, 21], [100, 24]]) { s.g.fillStyle = S.rolls >= n ? UI.fg : UI.muted; s.g.font = `600 ${s.H * 0.046}px ${MONO}`; s.g.textAlign = "center"; s.g.fillText(`${w}`, s.W * (0.05 + 0.9 * n / 100) - (n === 100 ? s.W * 0.02 : 0), s.H * 0.51); }
        line(s, S.rolls ? `Entered  ${S.hand.join(" ")}` : "Enter each face, 1 to 6", 0.64, 0.068, S.rolls ? UI.fg : UI.muted);
        line(s, `${bits.toFixed(1)} bits estimated`, 0.76, 0.068, UI.orange);
        line(s, words ? `Enough for ${words} words.` : "Use only for testing until 50.", 0.86, 0.052, words ? UI.green : UI.muted, SANS);
        line(s, "Press to roll five dice", 0.955, 0.046, UI.faint, SANS);
      }, -0.42);
      // What each way of bringing entropy has brought: how many, and the bits they hold.
      const WAYS = [["Dice rolls", () => S.rolls, () => S.rolls * Math.log2(6)], ["Cards", () => S.cards, () => S.cardBits], ["Coin flips", () => S.flips, () => S.flips], ["Base-64 digits", () => S.draws, () => S.draws * 6]];
      const wall = show("entropy", A.wall, 3.5, 1.9, 300, (s) => {
        head(s, "DIE DISTRIBUTION", "Fairness Analysis");
        const { g, W, H } = s, n = S.rolls, expect = n / 6, most = Math.max(4, ...S.faces, expect * 1.4), x0 = W * 0.05, room = W * 0.46, bw = room / 6;
        // Pearson's chi-squared over the six faces, and where it falls (five degrees of freedom).
        let chi = 0;
        if (n) for (const f of S.faces) chi += (f - expect) * (f - expect) / expect;
        const erf = (x) => { const t = 1 / (1 + 0.3275911 * x), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return y; };
        const pct = n ? Math.max(0, erf(Math.sqrt(chi / 2)) - Math.sqrt(2 / Math.PI) * Math.exp(-chi / 2) * (Math.sqrt(chi) + Math.pow(chi, 1.5) / 3)) * 100 : 0;
        const tone = n < 30 ? UI.muted : pct < 80 ? UI.green : pct < 90 ? "#c9a44a" : UI.red;
        S.faces.forEach((f, i) => {
          const hgt = H * 0.37 * f / most, x = x0 + i * bw + bw * 0.16;
          g.fillStyle = UI.panel; g.fillRect(x, H * 0.375, bw * 0.68, H * 0.37); g.fillStyle = n < 30 ? UI.accent : tone; g.fillRect(x, H * 0.745 - hgt, bw * 0.68, hgt);
          g.fillStyle = UI.fg; g.font = `600 ${H * 0.055}px ${MONO}`; g.textAlign = "center"; g.fillText(`${i + 1}`, x + bw * 0.34, H * 0.82); g.fillStyle = UI.muted; g.fillText(`${f}`, x + bw * 0.34, H * 0.355);
        });
        if (n) { g.fillStyle = UI.fg; g.fillRect(x0, H * 0.745 - H * 0.37 * expect / most, room, 2); }
        const verdict = n < 30 ? `Needs 30 rolls to judge · ${n} so far` : pct < 80 ? "No frequency warning" : pct < 90 ? "Borderline frequency result" : "Frequency imbalance warning";
        g.textAlign = "left"; g.fillStyle = tone; fit(g, verdict, H * 0.048, SANS, room); g.fillText(verdict, x0, H * 0.905);
        g.fillStyle = UI.muted; fit(g, "Checks face counts only.", H * 0.04, SANS, room, "400"); g.fillText("Checks face counts only.", x0, H * 0.965);
        const rx = W * 0.56, rw = W * 0.39;
        g.fillStyle = UI.accent; fit(g, "WHAT YOU HAVE BROUGHT", H * 0.046, SANS, rw, "700"); g.fillText("WHAT YOU HAVE BROUGHT", rx, H * 0.34);
        WAYS.forEach(([label, count, bitsOf], i) => {
          const y = H * (0.45 + i * 0.128), b = bitsOf(), text = `${label} · ${count()}`, full = b >= 128 ? UI.green : UI.orange;
          g.textAlign = "left"; g.fillStyle = count() ? UI.fg : UI.muted; fit(g, text, H * 0.052, SANS, rw * 0.62); g.fillText(text, rx, y);
          g.textAlign = "right"; g.fillStyle = count() ? full : UI.faint; g.font = `600 ${H * 0.052}px ${MONO}`; g.fillText(`${Math.floor(b)} bits`, rx + rw, y);
          g.fillStyle = UI.faint; g.fillRect(rx, y + H * 0.02, rw, H * 0.03); g.fillStyle = full; g.fillRect(rx, y + H * 0.02, rw * Math.min(1, b / 256), H * 0.03);
          g.fillStyle = UI.bg; g.fillRect(rx + rw / 2 - 1.5, y + H * 0.02, 3, H * 0.03);
        });
        g.textAlign = "left"; g.fillStyle = UI.muted; fit(g, "Half a bar is 12 words, all of it 24.", H * 0.044, SANS, rw, "400"); g.fillText("Half a bar is 12 words, all of it 24.", rx, H * 0.965);
      });
      spot("entropy", front(A.console), 1.25, "ROLL", "roll five dice", () => {
        const was = wordsFor(S.rolls);
        for (let i = 0; i < 5; i++) { const f = rnd(6) + 1, turn = models.dieRotationFor(f, A.dice[i].turn), up = ups[i]; S.hand[i] = f; S.faces[f - 1]++; up.x = turn.x; up.y = turn.y; up.z = turn.z; }
        S.rolls += 5; S.t = 0.8; S.hop = 0; S.note = `rolls ${S.rolls - 4} to ${S.rolls}: ${S.hand.join(" ")}`;
        con.dirty = wall.dirty = true; say("roll", A.die);
        // (the faces are written down as the dice come to rest)
        later(0.85, () => run("entropy", "Roll log"));
        logged(`01 Dice rolls · ${S.rolls} faces entered`);
        const now = wordsFor(S.rolls);
        if (now !== was) toast(`${S.rolls} rolls: about ${Math.round(S.rolls * Math.log2(6))} bits, enough for ${now} words.`);
        else if (S.rolls === 5) toast("Five faces entered: about 12.9 bits. One roll of a fair die is worth about 2.58.");
        else toast(`Entered ${S.hand.join(" ")}: ${S.rolls} rolls, about ${(S.rolls * Math.log2(6)).toFixed(1)} bits. ${now ? `Enough for ${now} words.` : `${50 - S.rolls} more for 12 words.`}`);
        return true;
      }).console = true;
      ticks.push((dt) => {
        if (S.hop > 0) { S.hop -= dt; if (S.t <= 0) dice[2].position.y = A.dice[2].y + Math.max(0, Math.sin((0.5 - S.hop) / 0.5 * Math.PI)) * 0.16; }
        if (S.t <= 0) return;
        S.t = Math.max(0, S.t - dt);
        // (each die comes down a moment after the one beside it, the face it rolled up)
        for (let i = 0; i < 5; i++) {
          const k = Math.max(0, Math.min(1, (S.t - (4 - i) * 0.05) / 0.6)), up = ups[i], d = dice[i];
          d.position.y = A.dice[i].y + Math.sin(k * Math.PI) * (0.2 + i * 0.012);
          d.rotation.x = up.x + k * (9 + i); d.rotation.z = up.z + k * (7 - i); d.rotation.y = up.y + k * 5;
        }
      });
      // The other ways in: a deck is shuffled before it is dealt, and again once it is out; each brings its own bits.
      before.entropy = (item) => item.name !== "Card shuffler" || S.shuffled ? null : S.deck >= 52
        ? "All 52 cards are dealt. For 24 words: shuffle again, deal 6 more. Run the orbital shaker."
        : "Shuffle first: a deck in order holds no entropy at all. Run the orbital shaker beside it.";
      after.entropy = (item) => {
        wall.dirty = true;
        if (item.name === "Orbital shaker") { S.shuffled = true; S.deck = 0; return "Shuffled: a deck has about 8 × 10^67 orders, about 225.6 bits. Now deal, and enter each card."; }
        if (item.name === "Card shuffler") {
          const b = Math.log2(52 - S.deck);
          S.deck++; S.cards++; S.cardBits += b; S.note = `card ${S.cards} of the deal`;
          logged(`01 Cards · ${S.cards} entered`);
          if (S.deck >= 52) { S.shuffled = false; return `All 52 dealt: about ${S.cardBits.toFixed(1)} bits in all. Not quite 24 words: shuffle again and deal 6 more.`; }
          return `Card ${S.deck} of 52: ${b.toFixed(1)} bits, ${S.cardBits.toFixed(1)} in all. Each card is worth a little less than the last.`;
        }
        if (item.name === "Coin flipper") { const f = rnd(2); item.land(f ? 0 : 1); S.flips++; S.heads += f; S.note = `flip ${S.flips}: a ${f}`; logged(`01 Number bases · ${S.flips} flips entered`); return `${f ? "Heads: a 1" : "Tails: a 0"}. ${S.flips} flip${S.flips === 1 ? "" : "s"}, ${S.heads} of them heads, ${S.flips} bit${S.flips === 1 ? "" : "s"}: 256 flips make 24 words.`; }
        if (item.name === "Number cage") { const ball = rnd(64); S.draws++; S.note = `ball ${ball}`; logged(`01 Number bases · ${S.draws} base-64 digits`); return `Ball ${ball}, of 0 to 63: six bits, ${ball.toString(2).padStart(6, "0")}. ${S.draws} drawn, ${S.draws * 6} bits: 43 draws make 24 words, each ball put back first.`; }
        if (item.name === "Roll log") return S.note ? `Written down: ${S.note}. The page forgets at End Session; your paper does not.` : "Nothing to write yet: roll, deal, flip or draw first.";
        return null;
      };
      resets.push(() => { S.rolls = S.t = S.hop = S.cards = S.deck = S.cardBits = S.flips = S.heads = S.draws = 0; S.shuffled = false; S.note = ""; S.faces.fill(0); S.hand.fill(0); for (let i = 0; i < 5; i++) { dice[i].position.y = A.dice[i].y; dice[i].rotation.x = dice[i].rotation.z = 0; dice[i].rotation.y = A.dice[i].turn; } con.dirty = wall.dirty = true; });
      peeks.entropy = () => ({ rolls: S.rolls, faces: S.faces.slice(), hand: S.hand.slice(), cards: S.cards, bits: S.cardBits, shuffled: S.shuffled, flips: S.flips, draws: S.draws });
    }

    // 02: the console takes a phrase through the tool a step a press. The shuttle runs from the word store and 23 of
    // the carousel's vials light; the last word is picked from the eight that can finish it and the checksum reader
    // agrees; the sequencers read it back and the wallet's fingerprint comes up; a passphrase changes that
    // fingerprint; the press stamps the words in steel and the safe takes the plate; and it is cleared.
    if (made.seed) {
      const A = made.seed.A, S = { stage: 0, pass: false, lit: 0, want: 0, trip: -1, spin: 0, stretch: -1 };
      const LABELS = ["PICK WORDS", "FINAL WORD", "DERIVE", "PASSPHRASE", "BACK UP", "CLEAR"];
      const TIPS = ["pick 23 words from the word bank", "pick the last word from Valid final word", "derive the wallet and read its fingerprint", "add a passphrase", "stamp the words in steel and lock them away", "clear the phrase"];
      const STEPS = ["Type or paste the words", "Pick the last from Valid final word", "Press Derive Key: read the fingerprint", "Add the passphrase: a different wallet", "Back the words up in steel"];
      const TITLES = ["Enter a phrase", "23 of 24 words", "Checksum valid", "Derived", "With passphrase", "Backed up"];
      const NOTES = ["24 words from one list of 2,048", "One word is missing", "Checksum valid · ready to derive", "Compare the Master fingerprint", "A different passphrase, a different wallet", "The passphrase is not on the plate"];
      node(WORD_BANK(), A.bank); node(PLATE("bank"), A.plate);
      const ring = createNode({ position: { x: A.carousel.x, y: 0, z: A.carousel.z }, sightHidden: true }), vials = [];
      nodes.push(ring);
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r = 0.62, n = createNode({ geometry: VIAL24("off"), position: { x: Math.sin(a) * r, y: 1.25 + (i % 2) * 0.34, z: Math.cos(a) * r }, sightHidden: true }); addChild(ring, n); vials.push(n); }
      const light = () => { const n = Math.floor(S.lit); for (let i = 0; i < 24; i++) vials[i].geometry = VIAL24(i >= n ? "off" : i === 23 ? "sum" : "word"); };
      const shuttle = node(PART.shuttle(), A.shuttle[0]);
      const hash = (text) => { const p = BL.lifehash ? BL.lifehash.make(text) : null; return p && p.colors ? p : null; };
      const marks = [hash("entropylab clean room · base seed"), hash("entropylab clean room · with passphrase")];
      const tile = (s, p, x, y, size) => {
        const { g } = s;
        if (!p) { g.fillStyle = UI.panel; g.fillRect(x, y, size, size); return; }
        const c = size / p.width;
        for (let j = 0; j < p.height; j++) for (let i = 0; i < p.width; i++) { const o = (j * p.width + i) * 3; g.fillStyle = `rgb(${p.colors[o]},${p.colors[o + 1]},${p.colors[o + 2]})`; g.fillRect(x + i * c, y + j * c, c + 0.6, c + 0.6); }
      };
      const con = show("seed", A.console, 0.86, 0.54, 620, (s) => {
        head(s, "SEED PHRASE", TITLES[S.stage]);
        steps(s, STEPS, S.stage);
        line(s, NOTES[S.stage], 0.875, 0.05, S.stage === 2 ? UI.green : UI.fg, SANS);
        line(s, `Press: ${TIPS[S.stage]}`, 0.955, 0.042, UI.faint, SANS);
      }, -0.42);
      const print = show("seed", A.print, 2.2, 1.3, 300, (s) => {
        head(s, "SEED PHRASE", S.stage < 3 ? TITLES[S.stage] : "Master fingerprint");
        const { g, W, H } = s, n = Math.floor(S.lit), size = H * 0.42, tx = W * 0.6, ty = H * 0.33;
        // The phrase's twenty-four places, four rows of six, each lit as its word is picked: the last carries the checksum.
        for (let i = 0; i < 24; i++) {
          const x = W * (0.05 + (i % 6) * 0.083), y = H * (0.33 + Math.floor(i / 6) * 0.115), on = i < n;
          g.fillStyle = !on ? UI.panel : i === 23 ? UI.green : UI.blue; g.fillRect(x, y, W * 0.074, H * 0.095);
          g.fillStyle = on ? UI.bg : UI.muted; g.font = `600 ${H * 0.045}px ${MONO}`; g.textAlign = "center"; g.fillText(`${i + 1}`, x + W * 0.037, y + H * 0.066);
        }
        const under = n < 23 ? "Each word: 11 bits" : n < 24 ? "8 of 2,048 words can finish it" : "The last word carries the checksum";
        g.textAlign = "left"; g.fillStyle = n === 24 ? UI.green : UI.muted; fit(g, under, H * 0.05, SANS, W * 0.5, "600"); g.fillText(under, W * 0.05, H * 0.87);
        // The wallet's fingerprint: none until it is derived, then the base seed's, then the passphrase's.
        if (S.stage >= 3) tile(s, marks[S.pass ? 1 : 0], tx, ty, size);
        else { g.fillStyle = UI.panel; g.fillRect(tx, ty, size, size); g.fillStyle = UI.faint; g.font = `700 ${H * 0.2}px ${MONO}`; g.textAlign = "center"; g.fillText("?", tx + size / 2, ty + size * 0.66); }
        const name = S.stage < 3 ? "Not derived yet" : S.pass ? "With passphrase" : "Base seed";
        g.textAlign = "left"; g.fillStyle = S.stage < 3 ? UI.faint : S.pass ? UI.orange : UI.fg; fit(g, name, H * 0.05, SANS, size, "600"); g.fillText(name, tx, H * 0.87);
        // (a passphrase is stretched in: the rounds run across under the picture)
        if (S.stretch >= 0) { g.fillStyle = UI.faint; g.fillRect(tx, H * 0.9, size, H * 0.03); g.fillStyle = UI.orange; g.fillRect(tx, H * 0.9, size * Math.min(1, S.stretch), H * 0.03); }
        const foot = S.stretch >= 0 ? `${Math.floor(Math.min(1, S.stretch) * 2048).toLocaleString("en-US")} of 2,048 rounds` : S.stage < 3 ? "A valid phrase is not the right phrase." : "Check it against the fingerprint on your signer.";
        g.textAlign = "left"; g.fillStyle = UI.muted; fit(g, foot, H * 0.042, SANS, W * 0.9, "400"); g.fillText(foot, W * 0.05, H * 0.965);
      });
      spot("seed", front(A.console), 1.25, () => LABELS[S.stage], () => TIPS[S.stage], () => {
        say("beep", A.console);
        if (S.stage === 0) { S.want = 23; S.trip = 0; S.spin = 1; run("seed", "BIP39 word bank"); toast("23 words picked from one list of 2,048: each word stands for 11 bits. One is still missing."); }
        else if (S.stage === 1) { S.want = 24; run("seed", "Checksum reader"); say("pass", A.print, 0.7); logged("02 Seed phrase · 24 words entered"); toast("Only 8 of the 2,048 words can finish this phrase: the last word carries the checksum. Checksum valid · ready to derive."); }
        else if (S.stage === 2) { run("seed", "Sequencer", 0); run("seed", "Sequencer", 1); run("seed", "Tube rack"); S.spin = 1; say("pass", A.print, 0.8); toast("Derived: the wallet's Master fingerprint. Compare it with the one your own signer shows."); }
        else if (S.stage === 3) { S.pass = true; S.stretch = 0; S.spin = 1; say("pass", A.print, 0.8); logged("02 Seed phrase · passphrase added"); toast("A passphrase is stretched in with the words: 2,048 rounds make the seed. A different passphrase makes a different wallet."); }
        else if (S.stage === 4) { const press = run("seed", "Steel plate press"); if (press) say("drop", press, 0.7); later(1.3, () => { if (S.stage !== 5) return; const safe = put("seed", "Backup safe", true); if (safe) say("seal", safe, 0.5); }); toast("Stamped in steel and locked away. The passphrase is not on the recovery sheet: it is kept somewhere else."); }
        else { S.want = 0; S.pass = false; S.stretch = -1; put("seed", "Backup safe", false); toast("Cleared. A passing checksum does not confirm this is the seed you intended."); }
        S.stage = (S.stage + 1) % 6; con.dirty = print.dirty = true;
        return true;
      }).console = true;
      // (worked by the staff, the carousel only spins up; a visitor at the word bank sends the shuttle out for a vial)
      teases.seed = () => { S.spin = 1; };
      after.seed = (item) => { if (item.name === "BIP39 word bank" && S.trip < 0) S.trip = 0; return null; };
      ticks.push((dt) => {
        S.spin = Math.max(0, S.spin - dt * 0.6); ring.rotation.y += dt * (0.25 + S.spin * 2.4);
        if (S.lit !== S.want) {
          const was = Math.floor(S.lit);
          S.lit = S.want > S.lit ? Math.min(S.want, S.lit + dt * 10) : S.want;
          if (Math.floor(S.lit) !== was) { light(); print.dirty = true; if (S.want > was) say("tick", A.carousel, 0.35); }
        }
        if (S.trip >= 0) {
          S.trip += dt / 2.6;
          const k = Math.sin(Math.min(1, S.trip) * Math.PI), e = k * k * (3 - 2 * k);
          shuttle.position.x = A.shuttle[0].x + (A.shuttle[1].x - A.shuttle[0].x) * e; shuttle.position.z = A.shuttle[0].z + (A.shuttle[1].z - A.shuttle[0].z) * e;
          if (S.trip >= 1) S.trip = -1;
        }
        if (S.stretch >= 0 && S.stretch < 1) { S.stretch = Math.min(1, S.stretch + dt / 0.9); print.dirty = true; }
      });
      resets.push(() => { S.stage = 0; S.pass = false; S.lit = S.want = 0; S.trip = S.stretch = -1; light(); shuttle.position.x = A.shuttle[0].x; shuttle.position.z = A.shuttle[0].z; con.dirty = print.dirty = true; });
      peeks.seed = () => ({ pass: S.pass, stage: S.stage, lit: Math.floor(S.lit) });
    }

    // 04: a press derives, and the Derivation path is built down the seed train a part at a time: the seed's flask
    // (m), the first vessel stirred (the purpose its script type picks), the second (the coin), the first tank's
    // valve (the account), the second's (receive and change), and then the line's twenty vials, ten to receive and
    // ten for change. Their first label is printed, and what was derived goes its two ways: the watch-only export
    // behind glass, the recovery material in the safe. The next press takes the next script type from the same seed.
    if (made.keys) {
      const A = made.keys.A, TYPES = [["Native SegWit", 84], ["Taproot", 86], ["Legacy", 44], ["Nested SegWit", 49]], S = { type: 0, lit: 20, t: -1, seg: 7, wink: 0, at: 0, runs: 0 };
      const SEG = ["m: the seed", "purpose", "coin: 0' is Bitcoin", "account: 0' is the first", "0 to receive · 1 for change", "address index 0 to 9"], BEATS = [0, 0.5, 1.0, 1.5, 2.0, 2.5];
      const train = [pieceOf("keys", "Culture flask"), pieceOf("keys", "Bioreactor", 0), pieceOf("keys", "Bioreactor", 1), pieceOf("keys", "Process tank", 0), pieceOf("keys", "Process tank", 1)];
      const vials = A.vials.map((at) => node(CAP("off"), at));
      node(PLATE("safe"), A.safe); node(PLATE("watch"), A.watch);
      const light = () => vials.forEach((n, i) => { n.geometry = CAP(i < S.lit ? (i < 10 ? "receive" : "change") : "off"); });
      const con = show("keys", A.console, 0.86, 0.54, 620, (s) => {
        head(s, "KEY STATION", "Create. Derive. Verify.");
        const [name, purpose] = TYPES[S.type], parts = ["m", `/${purpose}'`, "/0'", "/0'", "/{0-1}", "/{0-9}"], { g, W, H } = s, busy = S.t >= 0;
        line(s, `Script type: ${name}`, 0.365, 0.058, UI.orange, SANS);
        // The Derivation path: what the seed train has reached so far, the part it is at in orange.
        g.font = `600 ${H * 0.078}px ${MONO}`; g.textAlign = "left";
        let x = W * 0.05;
        parts.forEach((p, i) => { g.fillStyle = !busy || i < S.seg - 1 ? UI.fg : i === S.seg - 1 ? UI.orange : UI.faint; g.fillText(p, x, H * 0.495); x += g.measureText(p).width; });
        line(s, !busy ? "Derivation path" : S.seg === 2 ? `purpose: ${purpose}' is ${name}` : SEG[Math.max(0, S.seg - 1)], 0.595, 0.05, busy ? UI.orange : UI.muted, SANS);
        bar(s, 0.645, S.lit / 20, UI.green, 0.045);
        line(s, `${Math.min(10, S.lit)} receive · ${Math.max(0, S.lit - 10)} change`, 0.8, 0.058, UI.fg, SANS);
        line(s, busy ? "Deriving…" : "Press Derive Key for the next script type", 0.93, 0.046, UI.muted, SANS);
      }, -0.42);
      light();
      spot("keys", front(A.console), 1.25, "DERIVE", "derive the next script type", () => {
        if (S.t >= 0) return true;
        // (a vial a member of staff has lifted goes back on the line first: the tick only lowers one while it winks)
        vials[S.at].position.y = A.vials[S.at].y; S.wink = 0;
        S.type = (S.type + 1) % TYPES.length; S.lit = 0; S.t = 0; S.seg = 0; S.runs++; light(); con.dirty = true; say("beep", A.console);
        toast(`Deriving ${TYPES[S.type][0]}: watch the path grow down the seed train. The seed, its purpose, the coin, the account, then receive and change.`);
        return true;
      }).console = true;
      // (worked by the staff, one vial of the line is lifted out and looked at: no key is derived)
      teases.keys = () => { if (S.t >= 0 || S.wink > 0) return; S.wink = 1.1; S.at = Math.floor(Math.random() * 20); };
      ticks.push((dt) => {
        if (S.wink > 0) { S.wink -= dt; vials[S.at].position.y = A.vials[S.at].y + Math.max(0, Math.sin((1.1 - S.wink) / 1.1 * Math.PI)) * 0.2; if (S.wink <= 0) vials[S.at].position.y = A.vials[S.at].y; }
        if (S.t < 0) return;
        S.t += dt;
        let seg = 0;
        while (seg < 6 && S.t >= BEATS[seg]) seg++;
        if (seg !== S.seg) {
          // (each vessel answers as the path reaches it: the flask's light, a drive spinning up, a valve turned)
          S.seg = seg; con.dirty = true;
          const it = seg <= 5 ? train[seg - 1]() : null;
          if (it) { say(seg < 4 ? "tick" : "valve", it, seg < 4 ? 0.6 : 0.45); if (seg < 4) it.press(SILENT); else it.set(seg === 4 ? (S.runs % 2 ? 0.3 : 0.6) : (S.runs % 2 ? 0.82 : 0.5)); }
        }
        if (S.t < BEATS[5]) return;
        const to = Math.min(20, Math.floor((S.t - BEATS[5]) / 0.11));
        if (to === S.lit) return;
        S.lit = to; light(); con.dirty = true; say(to === 20 ? "pass" : "tick", A.vials[Math.min(19, to)]);
        if (to < 20) return;
        // The line is full: its first label, and the two places what was derived goes.
        const [name, purpose] = TYPES[S.type];
        S.t = -1; S.seg = 7; run("keys", "Label printer"); run("keys", "Watch-only exports"); run("keys", "Recovery material safe");
        logged(`04 Key Station · path m/${purpose}'/0'/0'`);
        toast(`${name}: m/${purpose}'/0'/0'. One seed, 10 receive and 10 change addresses. Verify the first on your signing device.`);
      });
      resets.push(() => { S.type = 0; S.lit = 20; S.t = -1; S.seg = 7; S.runs = 0; for (let i = 0; i < vials.length; i++) vials[i].position.y = A.vials[i].y; S.wink = 0; light(); con.dirty = true; });
      peeks.keys = () => { let lifted = 0; for (let i = 0; i < vials.length; i++) if (vials[i].position.y > A.vials[i].y + 1e-6) lifted++; return { type: TYPES[S.type][1], lit: S.lit, busy: S.t >= 0, lifted }; };
    }

    // 05: each co-signer's post has a key, and a vessel of its own behind it. A signature opens that vessel's valve
    // onto the manifold; with two of the three the manifold's valve opens too, the two vessels run down into the
    // wallet's, the dial's needle reaches the quorum and the policy sheet is printed. One signature moves nothing.
    // The backups teach the other half: two seeds out of their boxes still do not find the wallet without the
    // descriptor on the bench.
    if (made.multisig) {
      const A = made.multisig.A, HOME = [0.5, 0.62, 0.74], S = { signed: [false, false, false], when: [0, 0, 0], feed: HOME.slice(), clock: 0, open: 0, level: 0, nudge: 0 };
      const feeds = [0, 1, 2].map((i) => pieceOf("multisig", "Process tank", i)), boxes = [0, 1, 2].map((i) => pieceOf("multisig", `Co-signer ${i + 1}'s backup`));
      // (worked by the staff, the valve's wheel is only rocked: no key is turned)
      teases.multisig = () => { S.nudge = 1; };
      const lamps = A.posts.map((p) => node(LAMP("red"), p.lamp)), keysN = A.posts.map((p) => node(KEY(), p.key));
      const wheel = node(WHEEL(), A.valve), level = node(LEVEL(), A.level), vault = node(LAMP("red"), A.vaultLamp);
      wheel.rotation.x = Math.PI / 2; level.scale.y = 0.001;
      // The dial on its mast: its needle on the mark of how many have signed.
      const needle = node(PART.needle(), A.gauge);
      node(PLATE("quorum"), A.quorum); needle.rotation.z = 1.1;
      const count = () => (S.signed[0] ? 1 : 0) + (S.signed[1] ? 1 : 0) + (S.signed[2] ? 1 : 0);
      const con = show("multisig", A.console, 0.86, 0.54, 620, (s) => {
        head(s, "MS STATION", "Quorum 2 of 3");
        const n = count(), { g, W, H } = s;
        S.signed.forEach((on, i) => { const x = W * (0.05 + i * 0.31); g.fillStyle = UI.panel; g.fillRect(x, H * 0.33, W * 0.28, H * 0.2); g.fillStyle = on ? UI.green : UI.faint; g.fillRect(x, H * 0.33, W * 0.28, H * 0.025); g.fillStyle = UI.fg; g.font = `600 ${H * 0.06}px ${MONO}`; g.textAlign = "center"; g.fillText(`key ${i + 1}`, x + W * 0.14, H * 0.43); g.fillStyle = on ? UI.green : n >= 2 ? UI.faint : UI.muted; g.font = `${H * 0.045}px ${SANS}`; g.fillText(on ? "signed" : n >= 2 ? "not needed" : "waiting", x + W * 0.14, H * 0.5); });
        line(s, "wsh(sortedmulti(2, …))", 0.67, 0.07);
        line(s, n >= 2 ? "Quorum met: the valve is open. Any two would do." : n ? "1 of 2 signatures: nothing moves yet." : "0 of 2 signatures. Press to sign.", 0.8, 0.052, n >= 2 ? UI.green : UI.muted, SANS);
        line(s, "The descriptor is part of the backup.", 0.93, 0.045, UI.faint, SANS);
      }, -0.42);
      // A co-signer's key turned, or turned back: its lamp and its own vessel's valve, and with the quorum the
      // manifold's valve, the wallet's vessel and the policy sheet.
      const turn = (i, on) => {
        const had = count();
        S.signed[i] = on; S.when[i] = on ? ++S.clock : 0;
        lamps[i].geometry = LAMP(on ? "green" : "red"); keysN[i].rotation.z = on ? Math.PI / 2 : 0; con.dirty = true;
        const n = count();
        vault.geometry = LAMP(n >= 2 ? "green" : "red");
        for (let j = 0; j < 3; j++) { const to = n >= 2 && S.signed[j] ? 0.2 : HOME[j], f = feeds[j](); if (f && (j === i || to !== S.feed[j])) f.set(to); S.feed[j] = to; }
        say("key", A.posts[i].key);
        if (n >= 2 && had < 2) {
          say("valve", A.valve); later(1.1, () => { if (count() < 2) return; const sheet = run("multisig", "Policy sheet printer"); if (sheet) say("tick", sheet, 0.6); });
          logged("05 MS Station · 2 of 3 co-signers");
          toast("Two of three have signed: the valve opens and the wallet can spend. Any two would do; the third is not needed.");
        }
        return n;
      };
      A.posts.forEach((p, i) => spot("multisig", p.stand, 1.1, "TURN KEY", "turn this co-signer's key", () => { if (turn(i, !S.signed[i]) === 1) toast(S.signed[i] ? `Co-signer ${i + 1} signed: 1 of 2. Its own valve is open, and nothing moves: one signature is not enough.` : `Co-signer ${i + 1} withdrew: 1 of 2 left. The valve shuts.`); return true; }, false, "dial", 9 + i * 0.1));
      // The console signs for them in turn: the next co-signer's key until two have signed, then the first of those
      // two withdrawn, so a visitor sees one signature fall short and every pair of the three open the valve.
      spot("multisig", front(A.console), 1.25, () => count() >= 2 ? "WITHDRAW" : "SIGN", () => count() >= 2 ? "withdraw the first co-signer" : "sign with the next co-signer", () => {
        let first = -1, last = -1;
        for (let i = 0; i < 3; i++) if (S.signed[i]) { if (first < 0 || S.when[i] < S.when[first]) first = i; if (last < 0 || S.when[i] > S.when[last]) last = i; }
        say("beep", A.console);
        if (count() >= 2) { turn(first, false); toast(`Co-signer ${first + 1} withdrew: one signature is not enough, and the valve shuts. Any two of the three open it.`); return true; }
        let next = (last + 1) % 3;
        while (S.signed[next]) next = (next + 1) % 3;
        if (turn(next, true) < 2) toast(`Co-signer ${next + 1} signed: 1 of 2. Its own valve is open, and nothing moves. One more opens the wallet.`);
        return true;
      }).console = true;
      // The backups: how many of the three boxes stand open, and what that many seeds can do without the descriptor.
      after.multisig = (item) => {
        const k = boxes.findIndex((b) => b() === item);
        let open = 0;
        for (let i = 0; i < 3; i++) { const b = boxes[i](); if (b && b.step()) open++; }
        if (item.name === "Wallet descriptor") return open >= 2
          ? `${open} seeds and the descriptor: the wallet is found again. wsh(sortedmulti(2, …)) says which keys share it, in what order, and how many must sign.`
          : "wsh(sortedmulti(2, …)): the wallet's recipe. It cannot spend. Without it, m seeds are not enough to find the coins again.";
        if (k < 0 || !item.step()) return null;
        return open === 1 ? `Co-signer ${k + 1}'s seed, out of its box. One seed of three restores nothing in a 2 of 3.`
          : `${open} seeds out: enough to sign. But which keys share the wallet, in what order, how many must sign? Read the descriptor at the bench.`;
      };
      ticks.push((dt) => {
        const want = count() >= 2 ? 1 : 0;
        S.open += (want - S.open) * Math.min(1, dt * 3);
        S.nudge = Math.max(0, S.nudge - dt);
        wheel.rotation.y = A.valve.turn + S.open * Math.PI * 1.5 + Math.sin(S.nudge * 14) * 0.3 * S.nudge;
        S.level += ((want ? 0.6 : 0) - S.level) * Math.min(1, dt * (want ? 0.5 : 1.2));
        level.scale.y = Math.max(0.001, S.level * 2.2 * 0.58);
        needle.rotation.z += (1.1 - count() * 0.733 - needle.rotation.z) * Math.min(1, dt * 5);
      });
      resets.push(() => { S.signed.fill(false); S.when.fill(0); S.clock = 0; for (let j = 0; j < 3; j++) S.feed[j] = HOME[j]; lamps.forEach((n) => { n.geometry = LAMP("red"); }); keysN.forEach((n) => { n.rotation.z = 0; }); vault.geometry = LAMP("red"); con.dirty = true; });
      peeks.multisig = () => ({ signed: S.signed.slice(), open: S.open, level: S.level });
    }

    // 03: the console decodes one key, a step a press. The format is chosen at the rack of formats; Secure entry goes
    // on and the booth's hood comes down; the scanner reads a card straight into it; the key under glass lights and
    // turns as it is derived; and it is cleared: the hood lifts and the copy goes through the shredder.
    if (made.privkey) {
      const A = made.privkey.A, S = { stage: 0, secure: false, dip: 0, down: 0, glow: 0 };
      const LABELS = ["FORMAT", "SECURE", "SCAN QR", "DERIVE", "CLEAR"];
      const TIPS = ["choose the Private key format", "turn Secure entry on", "scan a key's QR into Secure entry", "derive this key's addresses", "clear the key and shred the copy"];
      const STEPS = ["Choose the Private key format", "Turn Secure entry on", "Scan QR: straight into Secure entry", "Press Derive Key", "Compare the address, then clear"];
      const TITLES = ["Decode one key", "Format: WIF", "Secure entry: on", "Scanned", "Derived"];
      const NOTES = ["WIF · hex · Mini key · Brain wallet", "Starts 5, K or L · 51 or 52 characters", "•••• ••••  limits copies while you type", "Valid · ready to derive", "A single key is not a seed"];
      node(PLATE("warn"), A.warn); node(CARD(), A.card, 0, -Math.PI / 2);
      const key = node(PART.wif("off"), A.key);
      const con = show("privkey", A.console, 0.86, 0.54, 620, (s) => {
        head(s, "PRIVATE KEY", TITLES[S.stage]);
        steps(s, STEPS, S.stage);
        line(s, NOTES[S.stage], 0.875, 0.05, S.stage >= 2 ? UI.orange : UI.fg, SANS);
        line(s, S.secure ? "Secrets still exist in memory." : "Secure entry: off on every load, never saved.", 0.955, 0.042, UI.faint, SANS);
      }, -0.42);
      // The booth's hood comes down over its keypad while Secure entry is on (and half way, a moment, when the staff
      // try it).
      const hood = node(PART.hood(), A.hood);
      spot("privkey", front(A.console), 1.25, () => LABELS[S.stage], () => TIPS[S.stage], () => {
        say("beep", A.console);
        if (S.stage === 0) { const rack = run("privkey", "Key formats"); if (rack) say("tick", rack, 0.6); toast("Private key format: WIF, the usual wallet format. On mainnet it starts 5, K or L, and is 51 or 52 characters."); }
        else if (S.stage === 1) { S.secure = true; say("seal", A.hood, 0.6); toast("Secure entry on: the hood is down. It limits the copies made while you type; the secret still exists in memory."); }
        else if (S.stage === 2) { const cam = run("privkey", "QR scanner"); if (cam) say("tick", cam, 0.6); toast("Scanned: a WIF goes straight into Secure entry. A photo of a secret's QR is a copy of the secret."); }
        else if (S.stage === 3) { S.glow = 1; key.geometry = PART.wif("on"); say("pass", A.key); logged("03 Private key · a WIF, by Secure entry"); toast("Derived: this one key's public keys and its addresses. A single key is not a seed: it has no words, and it makes no other addresses."); }
        else { S.secure = false; S.glow = 0; key.geometry = PART.wif("off"); say("seal", A.hood, 0.5); const bin = run("privkey", "Shredder"); if (bin) say("drop", bin, 0.5); toast("Cleared, and the copy shredded. Anyone who sees or copies a WIF can spend what that address holds."); }
        S.stage = (S.stage + 1) % 5; con.dirty = true;
        return true;
      }).console = true;
      teases.privkey = () => { S.dip = 1.8; };
      ticks.push((dt) => {
        S.dip = Math.max(0, S.dip - dt);
        S.down += ((S.secure ? 1 : S.dip > 0 ? 0.5 : 0) - S.down) * Math.min(1, dt * 5);
        hood.position.y = A.hood.y - S.down * 0.36;
        if (S.glow) key.rotation.y += dt * 1.8;
      });
      resets.push(() => { S.stage = 0; S.secure = false; S.dip = 0; S.glow = 0; key.geometry = PART.wif("off"); key.rotation.y = A.key.turn; con.dirty = true; });
      peeks.privkey = () => ({ secure: S.secure, stage: S.stage });
    }

    // 06: a press sends a transaction in on the cart and down the line, and each check works its own machine as it
    // passes: the fee balance weighs inputs against outputs, and the signing press at the line's end stays locked.
    // Three kinds by turns: one that passes; one whose change address has been swapped; and a signed one for the
    // Nonce Inspector's two microscopes, whose two signatures hold the same one-time number.
    if (made.psbt) {
      const A = made.psbt.A, S = { t: -1, n: 0, bad: false, kind: 0, step: 0, dry: 0 };
      const CHECKS = ["Parse (BIP-174)", "Fee from the PSBT's claims", "Sighash policy", "Output ownership"], NONCE = ["Read the signatures", "Signature 1: its nonce", "Signature 2: its nonce", "Compare the two"];
      const tray = node(TRAY(), A.belt[0]);
      tray.visible = false;
      node(PLATE("never"), A.never);
      // (worked by the staff, a tray runs half way down the line and back: nothing is inspected)
      teases.psbt = () => { if (S.t < 0 && !(S.dry > 0)) S.dry = 2.6; };
      const done = () => S.t >= 0 ? Math.min(4, Math.floor(S.t / 0.8)) : S.n ? 4 : 0;
      const con = show("psbt", A.console, 0.86, 0.54, 620, (s) => {
        const nonce = S.kind === 2;
        head(s, nonce ? "NONCE INSPECTOR" : "PSBT INSPECTOR", S.t >= 0 ? "Inspecting…" : !S.n ? "Ready" : nonce ? "A repeated nonce" : S.bad ? "ISSUES FOUND" : "CHECKS COMPLETE");
        (nonce ? NONCE : CHECKS).forEach((c, i) => { const ok = i < done(), wrong = ok && S.bad && i === 3; line(s, c, 0.4 + i * 0.105, 0.05, ok ? UI.fg : UI.faint, SANS); line(s, !ok ? "…" : wrong ? "Problem found" : "Completed", 0.4 + i * 0.105, 0.05, !ok ? UI.faint : wrong ? UI.red : UI.green, SANS, "right"); });
        line(s, nonce ? "A repeated nonce: do not broadcast." : "It never signs.", 0.93, 0.05, UI.muted, SANS);
      }, -0.42);
      const wall = show("psbt", A.wall, 3.6, 1.98, 290, (s) => {
        const nonce = S.kind === 2, over = S.t < 0 || done() === 4;
        head(s, nonce ? "NONCE INSPECTOR" : "PSBT INSPECTOR", nonce ? "Check for nonce reuse" : "See what's in a transaction");
        const { g, W, H } = s, card = (x, y, label, value, tone) => {
          g.fillStyle = UI.panel; g.fillRect(x, y, W * 0.26, H * 0.17); g.fillStyle = tone; g.fillRect(x, y, W * 0.008, H * 0.17);
          g.textAlign = "left"; g.fillStyle = UI.muted; fit(g, label, H * 0.045, SANS, W * 0.225, ""); g.fillText(label, x + W * 0.022, y + H * 0.062);
          g.fillStyle = UI.fg; g.font = `600 ${H * 0.068}px ${MONO}`; g.fillText(value, x + W * 0.022, y + H * 0.14);
        };
        const verdict = (rows, tone) => { g.fillStyle = tone; g.fillRect(W * 0.69, H * 0.33, W * 0.26, H * 0.37); g.fillStyle = UI.bg; g.textAlign = "center"; rows.forEach((w, i) => { fit(g, w, H * 0.066, SANS, W * 0.23, "700"); g.fillText(w, W * 0.82, H * (0.5 + i * 0.09)); }); };
        if (!S.n) { line(s, "Press Inspect at the console to send a transaction down the line.", 0.55, 0.055, UI.muted, SANS); return; }
        if (nonce) {
          // Two signatures, each with its one-time number drawn as a strip of marks: the same strip twice.
          [0, 1].forEach((k) => {
            const y = H * (0.33 + k * 0.2), seen = done() > k + 1;
            g.fillStyle = UI.panel; g.fillRect(W * 0.05, y, W * 0.59, H * 0.17); g.fillStyle = seen && over ? UI.red : UI.faint; g.fillRect(W * 0.05, y, W * 0.008, H * 0.17);
            g.textAlign = "left"; g.fillStyle = UI.muted; g.font = `${H * 0.045}px ${SANS}`; g.fillText(`signature ${k + 1} · its nonce`, W * 0.072, y + H * 0.062);
            for (let i = 0; i < 16; i++) { g.fillStyle = !seen ? UI.faint : (i * 7 + 3) % 5 < 2 ? UI.orange : UI.blue; g.fillRect(W * (0.072 + i * 0.034), y + H * 0.09, W * 0.028, H * 0.055); }
          });
          line(s, "Every signature holds a one-time number.", 0.8, 0.05, UI.muted, SANS);
          if (over) verdict(["DO NOT", "BROADCAST"], UI.red);
          line(s, over ? "Used twice, the private key can be worked out. Do not broadcast." : "Reading the two signatures…", 0.92, 0.05, over ? UI.red : UI.muted, SANS);
          return;
        }
        card(W * 0.05, H * 0.33, "input 0", "0.5000", UI.faint); card(W * 0.05, H * 0.53, "input 1", "0.2500", UI.faint);
        card(W * 0.38, H * 0.33, "payment", "0.6000", UI.accent); card(W * 0.38, H * 0.53, S.bad ? "change · not yours" : "change · yours", "0.1495", done() < 4 ? UI.faint : S.bad ? UI.red : UI.green);
        g.strokeStyle = UI.faint; g.lineWidth = 3;
        for (const y0 of [0.415, 0.615]) for (const y1 of [0.415, 0.615]) { g.beginPath(); g.moveTo(W * 0.31, H * y0); g.bezierCurveTo(W * 0.35, H * y0, W * 0.34, H * y1, W * 0.38, H * y1); g.stroke(); }
        line(s, done() >= 2 ? "0.7500 in − 0.7495 out = fee 0.0005" : "What the outputs do not claim is the fee.", 0.8, 0.05, done() >= 2 ? UI.fg : UI.muted, done() >= 2 ? MONO : SANS);
        if (over) verdict(S.bad ? ["ISSUES", "FOUND"] : ["LISTED CHECKS", "COMPLETE"], S.bad ? UI.red : UI.green);
        line(s, over ? S.bad ? "If you expected change, do not sign." : "Completed means only that the named check ran." : "Amounts are the PSBT's own claims.", 0.92, 0.05, over && S.bad ? UI.red : UI.muted, SANS);
      });
      spot("psbt", front(A.console), 1.25, "INSPECT", "inspect the next transaction", () => {
        if (S.t >= 0) return true;
        S.dry = 0; S.t = 0; S.kind = S.n % 3; S.n++; S.bad = S.kind > 0; S.step = 0; tray.visible = true; con.dirty = wall.dirty = true; say("beep", A.console);
        run("psbt", "Lab cart");
        toast(S.kind === 2 ? "A signed transaction comes in, for the Nonce Inspector: its two signatures go under the microscopes."
          : "An unsigned transaction comes in on the cart and goes down the line. Read where the coins go, and the fee, before you sign.");
        return true;
      }).console = true;
      ticks.push((dt) => {
        if (S.t < 0 && S.dry > 0) {
          S.dry -= dt;
          const e = Math.sin(Math.max(0, 1 - S.dry / 2.6) * Math.PI) * 0.5;
          tray.visible = S.dry > 0; tray.position.x = A.belt[0].x + (A.belt[1].x - A.belt[0].x) * e; tray.position.z = A.belt[0].z + (A.belt[1].z - A.belt[0].z) * e;
        }
        if (S.t < 0) return;
        S.t += dt;
        const k = Math.min(1, S.t / 3.4);
        tray.position.x = A.belt[0].x + (A.belt[1].x - A.belt[0].x) * k; tray.position.z = A.belt[0].z + (A.belt[1].z - A.belt[0].z) * k;
        if (done() !== S.step) {
          // (each check works its machine: the balance for the fee, a microscope for each signature's nonce)
          S.step = done(); con.dirty = wall.dirty = true; say("tick", A.wall);
          if (S.kind < 2 && S.step === 2) run("psbt", "Fee balance");
          if (S.kind === 2 && (S.step === 2 || S.step === 3)) run("psbt", "Microscope", S.step - 2);
        }
        if (S.t < 3.6) return;
        S.t = -1; tray.visible = false; con.dirty = wall.dirty = true; say(S.bad ? "warn" : "pass", A.wall);
        // (and at the line's end the press stays locked, whatever the verdict)
        run("psbt", "Signing press");
        logged(`06 PSBT stations · transaction ${S.n} inspected`);
        toast(S.kind === 2 ? "A repeated nonce: two signatures hold the same one-time number, so the private key can be worked out. Do not broadcast."
          : S.bad ? "ISSUES FOUND: the change goes to an address that is not yours. If you expected change, do not sign."
          : "LISTED CHECKS COMPLETE. That means only that each check ran. The inspector never signs: that is your own device's job.");
      });
      resets.push(() => { S.t = -1; S.n = 0; S.bad = false; S.kind = 0; S.dry = 0; tray.visible = false; con.dirty = wall.dirty = true; });
      peeks.psbt = () => ({ runs: S.n, bad: S.bad, kind: S.kind, busy: S.t >= 0 });
    }

    // 07: a press scans an example invoice and takes it apart, and each field that comes off the instrument works the
    // piece of the bay that stands for it: its first letters light their network's bin, the node it would pay lights
    // the node's key, its expiry turns the glass over, and a spark jumps as the last is read. Every second invoice is
    // for another network, and is reported.
    if (made.lightning) {
      const A = made.lightning.A, S = { t: -1, n: 0, step: 0, kind: 0, warm: 0, lit: false };
      const FIELDS = [["network", "lnbc · Bitcoin"], ["amount", "21,000 sats"], ["description", "bananas"], ["payment hash", "shown in full"], ["node", "recovered from the signature"], ["expiry", "1 hour"]], OTHER = "lntb · Testnet";
      const sorter = pieceOf("lightning", "Network sorter"), glass = pieceOf("lightning", "Expiry glass"), coil = pieceOf("lightning", "Spark coil");
      const shown = () => S.t >= 0 ? Math.min(6, Math.floor(S.t / 0.5)) : S.n ? 6 : 0;
      const con = show("lightning", A.console, 0.86, 0.54, 620, (s) => {
        const n = shown(), off = S.kind === 1 && n > 0;
        head(s, "LIGHTNING", "Decode an invoice");
        line(s, S.t >= 0 ? "Decoding…" : !S.n ? "Paste or scan, then Decode" : off ? "Decoded · network mismatch" : "Decoded", 0.4, 0.058, off ? UI.red : S.n ? UI.orange : UI.fg, SANS);
        line(s, `${n} of 6 fields read`, 0.52, 0.07);
        bar(s, 0.565, n / 6, UI.orange, 0.045);
        line(s, n ? `${FIELDS[n - 1][0]}: ${n === 1 && S.kind === 1 ? OTHER : FIELDS[n - 1][1]}` : "who you would pay, how much, until when", 0.74, 0.05, n ? UI.fg : UI.muted, SANS);
        line(s, "It never pays, creates or sends anything.", 0.85, 0.046, UI.muted, SANS);
        line(s, "An example invoice: not a real payment.", 0.945, 0.042, UI.faint, SANS);
      }, -0.42);
      const wall = show("lightning", A.wall, 3.5, 1.925, 290, (s) => {
        head(s, "DECODE", "What is in an invoice");
        const { g, W, H } = s, n = shown(), base = H * 0.76;
        g.strokeStyle = UI.faint; g.lineWidth = 2; g.beginPath(); g.moveTo(W * 0.05, base); g.lineTo(W * 0.95, base); g.stroke();
        FIELDS.forEach(([label, value], i) => {
          if (i >= n) return;
          const x = W * (0.12 + i * 0.152), hgt = H * (0.2 + ((i * 37) % 23) / 100), off = i === 0 && S.kind === 1;
          g.fillStyle = off ? UI.red : UI.orange; g.beginPath(); g.moveTo(x - W * 0.035, base); g.quadraticCurveTo(x, base - hgt * 2, x + W * 0.035, base); g.fill();
          g.textAlign = "center"; g.fillStyle = UI.fg; g.font = `700 ${H * 0.032}px ${SANS}`; g.fillText(label.toUpperCase(), x, base + H * 0.055);
          g.fillStyle = off ? UI.red : UI.muted; g.font = `${H * 0.032}px ${SANS}`; rowsOf(g, off ? OTHER : value, W * 0.135).forEach((row, k) => g.fillText(row, x, base + H * (0.103 + k * 0.042)));
        });
        if (!n) line(s, "Press Decode at the console.", 0.55, 0.055, UI.muted, SANS);
        else if (S.kind === 1 && S.t < 0) { g.textAlign = "right"; g.fillStyle = UI.red; fit(g, "A network that does not match the page's is reported.", H * 0.04, SANS, W * 0.5, "700"); g.fillText("A network that does not match the page's is reported.", W * 0.95, H * 0.34); }
      });
      spot("lightning", front(A.console), 1.25, "DECODE", "scan and decode an example invoice", () => {
        if (S.t >= 0) return true;
        S.t = 0; S.kind = S.n % 2; S.n++; S.step = 0; con.dirty = wall.dirty = true; say("beep", A.console);
        // (in by the scanner, and through the instrument's modules)
        run("lightning", "Invoice scanner"); run("lightning", "Instrument stack"); run("lightning", "Tube rack");
        toast("Scanned: the invoice goes into the instrument and comes apart a field at a time. Its first letters name its network.");
        return true;
      }).console = true;
      // (the analyser's lamp is amber while it decodes, and a moment when the staff work it)
      const busy = node(LAMP("off"), A.busy);
      teases.lightning = () => { S.warm = 1.8; };
      ticks.push((dt) => {
        S.warm = Math.max(0, S.warm - dt);
        const lit = S.t >= 0 || S.warm > 0;
        if (lit !== S.lit) { S.lit = lit; busy.geometry = LAMP(lit ? "amber" : "off"); }
        if (S.t < 0) return;
        S.t += dt;
        if (shown() !== S.step) {
          S.step = shown(); con.dirty = wall.dirty = true; say("tick", A.wall);
          // The field just read, where it stands in the bay.
          if (S.step === 1 && sorter()) sorter().set(S.kind + 1, S.kind ? "red" : "green");
          if (S.step === 5) run("lightning", "Node");
          if (S.step === 6 && glass()) glass().set(!glass().step());
        }
        if (S.t < 3.2) return;
        S.t = -1; con.dirty = wall.dirty = true; say(S.kind ? "warn" : "pass", A.wall);
        if (coil()) { coil().press(SILENT); say("zap", coil(), 0.45); }
        logged(`07 Lightning · invoice ${S.n} decoded`);
        toast(S.kind ? "Decoded: lntb, a Testnet invoice. A network that does not match the page's is reported. Nothing was paid."
          : "Decoded: who you would pay, how much, and until when. This one runs out in an hour. Nothing was paid.");
      });
      resets.push(() => { S.t = -1; S.n = 0; S.kind = 0; con.dirty = wall.dirty = true; });
      peeks.lightning = () => ({ runs: S.n, kind: S.kind, busy: S.t >= 0 });
    }

    // 08: a press checks the wallet file. The disc spins up in its reader; the freezers that are its records open and
    // light amber one after another as each is read, the card index's drawer coming out for them; the printed
    // descriptors light as their checksums are recomputed; and the lamps go green. Every second file has a
    // descriptor whose checksum does not match: its freezer stays red and the verdict is a failure. Either way the
    // rack's cable is left hanging: no node is asked.
    if (made.core) {
      const A = made.core.A, S = { t: -1, n: 0, at: -1, kind: 0 }, CHECKS = ["Network", "Client version", "Wallet flags", "Descriptor checksums", "Ranges", "Private keys match public"], BAD = 7;
      const lamps = A.lamps.map((at) => node(LAMP("off"), at));
      const light = () => lamps.forEach((n, i) => { const bad = S.kind === 1 && i === BAD; n.geometry = LAMP(S.t < 0 ? !S.n ? "off" : bad ? "red" : "green" : i < S.at ? (bad ? "red" : "green") : i === S.at ? "amber" : "off"); });
      const con = show("core", A.console, 0.86, 0.54, 620, (s) => {
        const failed = S.kind === 1;
        head(s, "BITCOIN CORE", S.t >= 0 ? "Checking wallet.dat…" : !S.n ? "Check a wallet file" : failed ? "1 CHECK(S) FAILED" : "ALL CHECKS PASSED");
        const n = S.t >= 0 ? Math.floor((S.at + 1) / 2) : S.n ? 6 : 0;
        CHECKS.forEach((c, i) => { const wrong = failed && i === 3 && i < n; line(s, c, 0.38 + i * 0.082, 0.045, i < n ? UI.fg : UI.faint, SANS); line(s, i >= n ? "…" : wrong ? "FAILED" : "pass", 0.38 + i * 0.082, 0.045, i >= n ? UI.faint : wrong ? UI.red : UI.green, SANS, "right"); });
        line(s, failed && S.t < 0 ? "Stop: one wrong character and it will not import." : "Passed means the records agree with each other.", 0.95, 0.04, failed && S.t < 0 ? UI.red : UI.muted, SANS);
      }, -0.42);
      spot("core", front(A.console), 1.25, "CHECK", "check the wallet file", () => {
        if (S.t >= 0) return true;
        S.t = 0; S.at = -1; S.kind = S.n % 2; S.n++; light(); con.dirty = true; say("beep", A.console);
        const disc = run("core", "Disc reader"); if (disc) say("tick", disc, 0.7);
        toast("wallet.dat is read from its disc, and every record in it checked against the others. No node is asked.");
        return true;
      }).console = true;
      ticks.push((dt) => {
        if (S.t < 0) return;
        S.t += dt;
        const at = Math.min(lamps.length, Math.floor(S.t / 0.28));
        if (at === S.at) return;
        S.at = at; light(); con.dirty = true;
        if (at < lamps.length) {
          say(S.kind === 1 && at === BAD + 1 ? "warn" : "tick", A.lamps[at]);
          if (openers.core && openers.core[at]) openers.core[at]();
          // (a record pulled at the card index for every fourth; the descriptors read as their checks are reached)
          if (at % 4 === 0) run("core", "Card index");
          if (at === 6) run("core", "Descriptor printout");
          return;
        }
        S.t = -1; light(); con.dirty = true; say(S.kind ? "seal" : "pass", A.console);
        run("core", "Unplugged rack");
        logged(`08 Bitcoin Core · wallet.dat checked`);
        toast(S.kind ? "1 CHECK(S) FAILED: a descriptor's checksum does not match. Stop: one wrong character and it will not import."
          : "ALL CHECKS PASSED. Passed means only that the file's records agree with each other. No node was asked.");
      });
      resets.push(() => { S.t = -1; S.n = 0; S.at = -1; S.kind = 0; light(); con.dirty = true; });
      peeks.core = () => ({ runs: S.n, kind: S.kind, busy: S.t >= 0 });
    }

    // 09: a press derives the next child. The robot's head draws from the one parent's reservoir, carries it to the
    // well of that index and fills it; the index's dial turns to it, that child's vial lights on the family's rack,
    // an incubator opens to take it, and the screen shows the parent's picture beside the child's with its path.
    // The application's selector changes the path, and so the child; the family rack asks for the last child again,
    // and the same one comes back.
    if (made.bip85) {
      const A = made.bip85.A, S = { index: -1, t: 1, made: 0, bob: 0, app: 0, again: 0, filled: true, fx: 0, fz: 0 }, wells = A.wells.map((at) => node(CAP("off"), at)), headN = node(HEAD(), A.head);
      // (each application's own part of the path: a length where it takes one)
      const APPS = [["BIP39 phrase · 24 words", "39'/0'/24'"], ["WIF", "2'"], ["XPRV", "32'"], ["HEX", "128169'/bytes'"], ["Base64 password", "707764'/length'"]];
      const rack = pieceOf("bip85", "Family rack"), selector = pieceOf("bip85", "Application selector");
      const pic = (text) => { const p = BL.lifehash ? BL.lifehash.make(text) : null; return p && p.colors ? p : null; }, parent = pic("entropylab clean room · parent"), kids = [];
      const tile = (s, p, x, y, size) => { const { g } = s; if (!p) { g.fillStyle = UI.panel; g.fillRect(x, y, size, size); return; } const c = size / p.width; for (let j = 0; j < p.height; j++) for (let i = 0; i < p.width; i++) { const o = (j * p.width + i) * 3; g.fillStyle = `rgb(${p.colors[o]},${p.colors[o + 1]},${p.colors[o + 2]})`; g.fillRect(x + i * c, y + j * c, c + 0.6, c + 0.6); } };
      const path = () => `m/83696968'/${APPS[S.app][1]}/${Math.max(0, S.index)}'`, ease = (k) => k * k * (3 - 2 * k);
      const con = show("bip85", A.console, 0.86, 0.54, 620, (s) => {
        head(s, "BIP-85 STATION", "Child seeds from a parent key");
        line(s, `Application: ${APPS[S.app][0]}`, 0.4, 0.052, UI.muted, SANS);
        line(s, path(), 0.535, 0.066);
        line(s, S.index < 0 ? "Press to derive child 0" : S.again > 0 ? `Child ${S.index} again: the same child` : `Child ${S.index}`, 0.69, 0.068, UI.orange);
        line(s, "Same parent, same settings: the same child.", 0.82, 0.046, UI.muted, SANS);
        line(s, "Write the index down with the child's purpose.", 0.93, 0.042, UI.faint, SANS);
      }, -0.42);
      const print = show("bip85", A.print, 2.1, 1.155, 320, (s) => {
        head(s, "ONE PARENT", S.index < 0 ? "Many children" : S.again > 0 ? `Child ${S.index}, again` : `Child ${S.index}`);
        const { W, H } = s, size = H * 0.48, at = S.app * 10 + S.index;
        tile(s, parent, W * 0.08, H * 0.36, size);
        if (S.index >= 0) { if (!kids[at]) kids[at] = pic(`entropylab clean room · application ${S.app} · child ${S.index}`); tile(s, kids[at], W * 0.92 - size, H * 0.36, size); }
        s.g.fillStyle = S.index < 0 ? UI.faint : UI.orange; s.g.font = `700 ${H * 0.16}px ${MONO}`; s.g.textAlign = "center"; s.g.fillText("→", W / 2, H * 0.66);
        line(s, "Parent", 0.95, 0.052, UI.fg, SANS); line(s, S.index < 0 ? "Child" : APPS[S.app][0].split(" · ")[0], 0.95, 0.052, S.index < 0 ? UI.faint : UI.fg, SANS, "right");
      });
      spot("bip85", front(A.console), 1.25, "DERIVE", "derive the next child", () => {
        if (S.t < 1) return true;
        S.index = (S.index + 1) % 10; S.t = 0; S.made++; S.again = 0; S.filled = false; S.fx = headN.position.x; S.fz = headN.position.z; con.dirty = print.dirty = true; say("beep", A.console); say("servo", A.head);
        logged(`09 BIP-85 · application ${APPS[S.app][1].split("'")[0]}, index ${S.index}`);
        if (S.made === 1) toast("Child 0, drawn from the one parent. Whoever has the parent can remake every child; a child does not lead back to it.");
        else if (S.made === 11) toast("Child 0 again: the same parent, application and index always give the same child.");
        else toast(`Child ${S.index}: ${path()}. Another index, another child of the same parent. Write the index down.`);
        return true;
      }).console = true;
      ticks.push((dt) => {
        if (S.again > 0) { S.again -= dt; if (S.again <= 0) con.dirty = print.dirty = true; }
        if (S.t >= 1) return;
        S.t = Math.min(1, S.t + dt / 1.6);
        // The head: back over the parent's reservoir, down into it, across to the child's well, and down again.
        const to = A.wells[S.index], t = S.t, back = t < 0.2 ? ease(t / 0.2) : 1, out = t < 0.4 ? 0 : t < 0.75 ? ease((t - 0.4) / 0.35) : 1;
        const hx = S.fx + (A.head.x - S.fx) * back, hz = S.fz + (A.head.z - S.fz) * back;
        headN.position.x = hx + (to.x - hx) * out; headN.position.z = hz + (to.z - hz) * out;
        headN.position.y = A.head.y - (t >= 0.2 && t < 0.4 ? Math.sin((t - 0.2) / 0.2 * Math.PI) : t >= 0.75 ? Math.sin((t - 0.75) / 0.25 * Math.PI) : 0) * 0.34;
        if (S.t >= 0.87 && !S.filled) {
          // (filled: its vial on the family's rack, and an incubator to grow it apart from the others)
          S.filled = true; wells[S.index].geometry = CAP("receive"); say("drop", A.wells[S.index]);
          if (rack()) rack().set(S.index + 1, "green");
          run("bip85", "Incubator", S.index % 6);
        }
      });
      // The knob on its front stands at the index derived; worked by the staff, the head only bobs where it is.
      const knob = node(PART.dial(), A.dial);
      teases.bip85 = () => { if (S.t >= 1 && !(S.bob > 0)) S.bob = 1; };
      ticks.push((dt) => {
        knob.rotation.z += (-Math.max(0, S.index) * Math.PI / 5 - knob.rotation.z) * Math.min(1, dt * 6);
        if (!(S.bob > 0) || S.t < 1) return;
        S.bob -= dt;
        headN.position.y = A.head.y - (S.bob > 0 ? Math.abs(Math.sin((1 - S.bob) * Math.PI * 2)) * 0.12 : 0);
      });
      // Another application is another path, and so another child of the same index; the rack asks for one again.
      after.bip85 = (item) => {
        if (item === selector()) { S.app = item.step() % 5; S.again = 0; con.dirty = print.dirty = true; return S.index < 0 ? null : `${APPS[S.app][0].split(" · ")[0]}: the path is now ${path()}. Same parent, same index, a different child.`; }
        if (item !== rack() || S.index < 0) return null;
        S.again = 4; con.dirty = print.dirty = true; item.set(S.index + 1, "green");
        return `Child ${S.index} asked for again: the same child. The parent's backup covers it, as long as you wrote the index down.`;
      };
      resets.push(() => { S.index = -1; S.t = 1; S.made = 0; S.bob = 0; S.app = 0; S.again = 0; wells.forEach((n) => { n.geometry = CAP("off"); }); headN.position.x = A.head.x; headN.position.z = A.head.z; headN.position.y = A.head.y; con.dirty = print.dirty = true; });
      peeks.bip85 = () => ({ index: S.index, made: S.made, app: S.app });
    }

    // 10: the console goes through the SP Station's three modes. Receive: the one address is derived, and its label
    // printed. Send, twice: a capsule goes up the tube and a parcel through the hatch into a tote of its own, never
    // the same one. Verify: a light runs along the shelf and finds every tote that holds one of yours.
    if (made.privacy) {
      const A = made.privacy.A, S = { n: 0, rack: 0, t: -1, peek: 0, mode: 0, scan: -1, at: -1, found: 0, derived: 0 }, totes = A.totes.map((at) => node(TOTE("off"), at)), parcel = node(PARCEL(), A.from);
      const LABELS = ["RECEIVE", "SEND", "SEND", "VERIFY"], TIPS = ["derive the silent payment address", "send a payment to the one address", "send another payment to the same address", "scan the outputs for your payments"];
      const MODES = ["Receive", "Send", "Send", "Verify"], STEPS = ["Receive: Derive silent payment address", "Send: Compute taproot outputs", "Send again, to the same address", "Verify: Scan pasted outputs"];
      parcel.visible = false;
      node(PLATE("sp"), A.plate);
      const con = show("privacy", A.console, 0.86, 0.54, 620, (s) => {
        head(s, "SP STATION", `Mode: ${MODES[S.mode]}`);
        steps(s, STEPS, S.mode, 0.36, 0.092);
        line(s, `${S.n} payment${S.n === 1 ? "" : "s"} · ${S.n} address${S.n === 1 ? "" : "es"} on chain`, 0.765, 0.062, UI.orange);
        line(s, S.scan >= 0 ? "Scanning the outputs…" : S.found ? `Scan found ${S.found} of yours.` : S.derived ? "One address, published once: sp1q…" : "No address derived yet.", 0.865, 0.048, S.found && S.scan < 0 ? UI.green : S.derived ? UI.fg : UI.muted, SANS);
        line(s, "The scan key finds them. Only the spend key spends.", 0.95, 0.04, UI.faint, SANS);
      }, -0.42);
      // (worked by the staff, a parcel is only held up at the hatch: nothing is sent)
      teases.privacy = () => { if (S.t < 0 && !(S.peek > 0)) S.peek = 1.6; };
      // (`S.rack` of the shelf's totes hold a payment: a full rack is carried off before the next parcel, so a
      // payment never lands in a tote that holds one, however many are sent)
      const paint = () => { for (let i = 0; i < totes.length; i++) totes[i].geometry = TOTE(i === S.at ? (i < S.rack ? "found" : "scan") : i < S.rack ? "on" : "off"); };
      spot("privacy", front(A.console), 1.25, () => LABELS[S.mode], () => TIPS[S.mode], () => {
        if (S.t >= 0 || S.scan >= 0) return true;
        say("beep", A.console);
        if (S.mode === 0) {
          // Receive: derived again it is the same address, so it is published once.
          S.derived++; const label = run("privacy", "Label printer"); if (label) say("tick", label, 0.6); say("pass", A.plate, 0.6);
          toast(S.derived === 1 ? "Derived: one silent payment address, sp1q… You publish it once, and every payment still lands on a fresh address."
            : "Derived again: the same sp1q address. It never changes; what changes is where each payment lands on chain.");
        } else if (S.mode === 3) { S.scan = 0; S.at = -1; S.found = 0; }
        else { if (S.rack === totes.length) { S.rack = 0; paint(); } S.peek = 0; S.t = 0; parcel.visible = true; say("door", A.hatch, 0.6); const tube = run("privacy", "Pneumatic tube"); if (tube) say("valve", tube, 0.4); }
        S.mode = (S.mode + 1) % 4; con.dirty = true;
        return true;
      }).console = true;
      ticks.push((dt) => {
        if (S.scan >= 0) {
          // Verify: the scan's light along the shelf, a tote at a time; the ones that hold a payment answer.
          S.scan += dt;
          const at = Math.floor(S.scan / 0.14);
          if (at !== S.at) { S.at = at < totes.length ? at : -1; paint(); if (at < totes.length) { if (at < S.rack) { S.found++; say("pass", A.totes[at], 0.5); } else say("tick", A.totes[at], 0.3); } con.dirty = true; }
          if (at >= totes.length) { S.scan = -1; con.dirty = true; toast(S.found ? `Scan: ${S.found} payment${S.found === 1 ? "" : "s"} found, each on an address of its own. Nothing on chain joins them to each other, or to the address you published.` : "Scan: nothing found yet. Send a payment first."); }
        }
        if (S.t < 0 && S.peek > 0) {
          S.peek -= dt;
          parcel.visible = S.peek > 0; parcel.position.x = A.hatch.x; parcel.position.z = A.hatch.z + 0.5; parcel.position.y = A.hatch.y + Math.sin(Math.max(0, 1 - S.peek / 1.6) * Math.PI) * 0.12;
        }
        if (S.t < 0) return;
        S.t += dt;
        const to = A.totes[S.rack], k = Math.min(1, S.t / 0.8), j = Math.max(0, Math.min(1, (S.t - 0.8) / 0.9)), mx = A.from.x + (A.hatch.x - A.from.x) * k, mz = A.from.z + (A.hatch.z - A.from.z) * k;
        parcel.position.x = mx + (to.x - mx) * j; parcel.position.z = mz + (to.z - mz) * j; parcel.position.y = A.from.y + (A.hatch.y - A.from.y) * k + (to.y + 0.5 - A.hatch.y) * j;
        if (S.t < 1.7) return;
        say("drop", to); S.n++; S.rack++; S.t = -1; parcel.visible = false; paint(); con.dirty = true;
        logged(`10 SP Station · payment ${S.n} sent`);
        toast(S.n === 1 ? "It landed on an address of its own. Send another: the address published is the same, the one on chain is new."
          : S.rack === 1 ? `Payment ${S.n}: the full rack was carried off, and this one starts the next. Still the one published address, and a new one on chain every time.`
            : `Payment ${S.n}: the same published address, and another new one on chain. Nothing joins the two.`);
      });
      resets.push(() => { S.n = S.rack = 0; S.t = S.scan = -1; S.at = -1; S.peek = 0; S.mode = 0; S.found = 0; S.derived = 0; parcel.visible = false; paint(); con.dirty = true; });
      peeks.privacy = () => { let lit = 0; for (const n of totes) if (n.geometry === TOTE("on") || n.geometry === TOTE("found")) lit++; return { sent: S.n, mode: S.mode, found: S.found, derived: S.derived, busy: S.t >= 0 || S.scan >= 0, lit }; };
    }

    // 11: a press starts the Workers grinding for a prefix, two characters then three by turns, at one steady rate, so
    // the third character is felt: about 32 times the wait. While they grind the fans run, the candidate counter
    // turns and the odds board shows the column they are working against; the Worker that finds the match spins on
    // after the rest have stopped. A press while they grind stops them. A demonstration: nothing is hashed and no
    // address is made.
    if (made.vanity) {
      // The characters asked for after bc1q, from Bech32's own alphabet: it has no b, i, o or 1.
      const WANT = "sat";
      const A = made.vanity.A, RATE = 2000, S = { on: false, stopped: false, tries: 0, need: 0, chars: 3, found: 0, spin: 0, shown: 0, win: -1, after: 0, tease: 0 }, rotors = A.rotors.map((at) => node(ROTOR(), at));
      const counter = pieceOf("vanity", "Candidate counter"), fans = pieceOf("vanity", "Cooling fans"), odds = pieceOf("vanity", "Odds board");
      const fmt = (n) => Math.floor(n).toLocaleString("en-US");
      // (what the screens show: the run under way or just over, else the one the next press starts)
      const chars = () => S.on || S.found || S.stopped ? S.chars : S.chars === 2 ? 3 : 2, tries = () => S.on || S.stopped ? S.tries : S.found;
      node(ODDS(), A.odds);
      const con = show("vanity", A.console, 0.86, 0.54, 620, (s) => {
        const n = chars();
        head(s, "VANITY", S.on ? "Grinding…" : S.found ? "Match found" : S.stopped ? "Stopped" : "Grind a vanity address");
        line(s, `bc1q + ${WANT.slice(0, n)}`, 0.42, 0.075, UI.orange);
        line(s, `${fmt(tries())} tries`, 0.57, 0.07);
        line(s, `About ${fmt(Math.pow(32, n))} expected for ${n} characters`, 0.7, 0.045, UI.muted, SANS);
        line(s, S.on ? "Press again to stop the Workers." : (S.found || S.stopped) && n === 2 ? "Next: three characters, about 32 times the wait." : "Each character multiplies the work by about 32.", 0.8, 0.045, UI.fg, SANS);
        line(s, "Generates no new entropy.", 0.89, 0.044, UI.muted, SANS);
        line(s, "A demonstration: no address is made here.", 0.96, 0.038, UI.faint, SANS);
      }, -0.42);
      const wall = show("vanity", A.wall, 3.5, 1.925, 290, (s) => {
        head(s, "VANITY FORMULA", "Prefix + Custom chars = Vanity Prefix");
        const { g, W, H } = s, cell = (x, w, label, value, tone) => { g.fillStyle = UI.panel; g.fillRect(W * x, H * 0.34, W * w, H * 0.2); g.fillStyle = tone; g.fillRect(W * x, H * 0.34, W * w, H * 0.02); g.textAlign = "left"; g.fillStyle = UI.muted; g.font = `${H * 0.04}px ${SANS}`; g.fillText(label, W * (x + 0.02), H * 0.41); g.fillStyle = UI.fg; g.font = `600 ${H * 0.07}px ${MONO}`; g.fillText(value, W * (x + 0.02), H * 0.5); };
        const n = chars();
        cell(0.05, 0.22, "Prefix", "bc1q", UI.faint); cell(0.31, 0.22, "Custom chars", WANT.slice(0, n), UI.orange); cell(0.57, 0.38, "Vanity Prefix", `bc1q${WANT.slice(0, n)}…`, UI.green);
        line(s, `${fmt(tries())} tries`, 0.7, 0.085, S.on ? UI.fg : S.found ? UI.green : S.stopped ? UI.muted : UI.faint);
        line(s, "8 Workers · 2,048 rounds a try", 0.7, 0.05, UI.muted, SANS, "right");
        line(s, S.on ? `About ${fmt(Math.pow(32, n))} tries expected: each character multiplies the work by about 32.` : S.found ? "A match: write the passphrase down with the seed." : S.stopped ? `Stopped short of about ${fmt(Math.pow(32, n))} tries.` : "Press Grind at the console.", 0.86, 0.05, UI.muted, SANS);
        line(s, "A demonstration: nothing is hashed and no address is made.", 0.95, 0.04, UI.faint, SANS);
      });
      const cool = () => { if (!S.on && fans()) fans().set(false); };
      spot("vanity", front(A.console), 1.25, () => S.on ? "STOP" : "GRIND", () => S.on ? "stop the Workers" : "start the Workers grinding", () => {
        say("beep", A.console);
        if (S.on) {
          // Stopped short: the count stands, and says how far there was still to go.
          S.on = false; S.stopped = true; S.found = 0; S.win = -1; con.dirty = wall.dirty = true; later(2.5, cool);
          toast(`Stopped at ${fmt(S.tries)} tries. ${S.chars} characters take about ${fmt(Math.pow(32, S.chars))}: every character costs 32 times the last.`);
          return true;
        }
        S.chars = S.chars === 2 ? 3 : 2; S.tries = S.found = S.shown = 0; S.win = -1; S.stopped = false;
        S.need = Math.max(1, Math.min(Math.pow(32, S.chars) * (S.chars === 2 ? 4 : 2.5), Math.ceil(-Math.log(1 - Math.random()) * Math.pow(32, S.chars))));
        S.on = true; con.dirty = wall.dirty = true;
        // (the fans come on with the Workers, and the odds board shows the column they are up against)
        if (fans()) fans().set(true);
        if (odds()) odds().set(S.chars, "green");
        if (S.chars === 3) toast("Three characters: about 32,768 tries, 32 times as many as two. The Workers grind until one finds it; press again to stop them.");
        return true;
      }).console = true;
      ticks.push((dt) => {
        S.tease = Math.max(0, S.tease - dt); S.after = Math.max(0, S.after - dt);
        S.spin += ((S.on ? 1 : S.tease > 0 ? 0.3 : 0) - S.spin) * Math.min(1, dt * 2.5);
        for (let i = 0; i < rotors.length; i++) { const k = i === S.win && S.after > 0 ? Math.max(S.spin, Math.min(1, S.after)) : S.spin; if (k > 0.002) rotors[i].rotation.y += dt * k * (34 + i * 3); }
        if (!S.on) return;
        // (the counter turns for as long as they grind)
        if (counter() && !counter().busy()) counter().press(SILENT);
        S.tries += dt * RATE;
        if (S.tries - S.shown > RATE * 0.06) { S.shown = S.tries; con.dirty = wall.dirty = true; }
        if (S.tries < S.need) return;
        S.on = false; S.found = S.need; S.win = Math.floor(Math.random() * rotors.length); S.after = 3; con.dirty = wall.dirty = true; say("pass", A.rotors[S.win]);
        later(3.5, cool);
        logged(`11 Vanity · ${S.chars} custom chars matched`);
        toast(`Worker ${S.win + 1} found it after ${fmt(S.need)} tries. It made no new key: write the passphrase it found down with the seed.`);
      });
      resets.push(() => { S.on = S.stopped = false; S.tries = S.found = 0; S.chars = 3; S.win = -1; S.after = 0; con.dirty = wall.dirty = true; });
      teases.vanity = () => { S.tease = 2.2; };
      peeks.vanity = () => ({ on: S.on, tries: S.tries, found: S.found, chars: S.chars, need: S.need, prefix: `bc1q${WANT.slice(0, chars())}` });
      grindOf = () => S.spin; grindAt = { x: made.vanity.F.x, z: made.vanity.F.z };
    }

    // 12: the console keeps the session's log: what each station in the lab was given, never what it made. End
    // Session wipes it the way the app wipes its memory, in four passes, each over a piece of the bay: 0x55 and the
    // board's wiper crosses the notes, 0xAA and the files' drawer goes, 0xFF and the red drum takes what touched a
    // secret, then zero: every station in the lab is back as it began, and the autoclave lets off steam.
    if (made.journal) {
      const A = made.journal.A, PASSES = ["0x55", "0xAA", "0xFF", "zero"], BYTES = ["55", "AA", "FF", "00"], S = { ended: 0, t: 0, wipe: -1, pass: -1, cell: -1 };
      const board = pieceOf("journal", "Wipe board");
      const con = show("journal", A.console, 0.86, 0.54, 620, (s) => {
        const { g, W, H } = s, wiping = S.wipe >= 0;
        head(s, "ENTROPY JOURNAL", wiping ? "End Session" : "Notes · Keys · Session");
        if (wiping) {
          // The page's memory, overwritten a pass at a time.
          for (let j = 0; j < 3; j++) for (let i = 0; i < 12; i++) { const done = S.pass >= 0 && (j * 12 + i) / 36 <= (S.wipe - S.pass * 0.7) / 0.7; g.fillStyle = UI.panel; g.fillRect(W * (0.05 + i * 0.075), H * (0.33 + j * 0.105), W * 0.068, H * 0.09); g.fillStyle = done ? UI.orange : UI.faint; g.font = `600 ${H * 0.048}px ${MONO}`; g.textAlign = "center"; g.fillText(done ? BYTES[S.pass] : S.pass > 0 ? BYTES[S.pass - 1] : "··", W * (0.084 + i * 0.075), H * (0.395 + j * 0.105)); }
        } else {
          if (!LOG.length) line(s, "Nothing entered yet this session.", 0.4, 0.048, UI.muted, SANS);
          LOG.forEach((text, i) => line(s, text, 0.38 + i * 0.082, 0.044, i === LOG.length - 1 ? UI.fg : UI.muted, SANS));
        }
        PASSES.forEach((p, i) => { const x = W * (0.05 + i * 0.2275); g.fillStyle = wiping && i < S.pass ? UI.green : wiping && i === S.pass ? UI.orange : UI.panel; g.fillRect(x, H * 0.7, W * 0.2175, H * 0.075); g.fillStyle = wiping && i <= S.pass ? UI.bg : UI.muted; g.font = `600 ${H * 0.046}px ${MONO}`; g.textAlign = "center"; g.fillText(p, x + W * 0.10875, H * 0.753); });
        line(s, wiping ? `Pass ${S.pass + 1} of 4: every byte overwritten` : `${events} event${events === 1 ? "" : "s"} in the session log · ${S.ended} session${S.ended === 1 ? "" : "s"} ended`, 0.865, 0.046, wiping ? UI.orange : UI.fg, SANS);
        line(s, "Lives only in the page's memory. Inputs, not results.", 0.95, 0.04, UI.faint, SANS);
      }, -0.42);
      spot("journal", front(A.console), 1.25, "END SESSION", "end the session and wipe every station", () => {
        if (S.wipe >= 0) return true;
        S.wipe = 0; S.pass = -1; con.dirty = true; say("beep", A.console);
        toast("End Session: the page's memory is overwritten four times over: 0x55, 0xAA, 0xFF, then zero.");
        return true;
      }).console = true;
      teases.journal = () => { if (S.t <= 0) S.t = 0.5; };
      ticks.push((dt) => {
        if (S.t > 0) { S.t -= dt; if (steam) steam(A.steam.x, A.steam.y, A.steam.z); }
        if (S.wipe < 0) return;
        S.wipe += dt;
        // (the console is painted again as each byte of the pass is written, not every frame)
        const pass = Math.min(4, Math.floor(S.wipe / 0.7)), cell = Math.floor(S.wipe / 0.7 * 36);
        if (cell !== S.cell) { S.cell = cell; con.dirty = true; }
        if (pass === S.pass) return;
        S.pass = pass;
        if (pass < 4) {
          const it = pass === 0 ? board() : pass === 1 ? run("journal", "Filing cabinet") : pass === 2 ? run("journal", "Waste drum") : null;
          if (pass === 0 && it) it.set(true);
          say("tick", it || A.console, 0.7);
          return;
        }
        // The last pass is done: every station as it began, the board left clean, and the steam.
        reset(); S.ended++; S.wipe = -1; S.pass = -1; S.t = 1.4; con.dirty = true; say("seal", A.steam); say("steam", A.steam);
        if (board()) board().set(true, true);
        toast("Session ended: every station in the lab is wiped. Nothing was saved, and what was not downloaded is gone.");
      });
      // The notebook and the backup writer say what this session holds.
      after.journal = (item) => item.name === "Lab notebook" ? (events ? `Notes: ${events} event${events === 1 ? "" : "s"} this session, the last "${LOG[LOG.length - 1]}". Inputs, never results. It lives in the page's memory until End Session.` : "Notes: nothing entered yet. Work a station, and what you gave it is written here.")
        : item.name === "Backup writer" ? `Download backup: entropylab-journal.json, ${events} event${events === 1 ? "" : "s"}. A password encrypts the file, and a lost password cannot be recovered.` : null;
      peeks.journal = () => ({ ended: S.ended, wiping: S.wipe >= 0, events });
    }

    // ---- every other piece of a station: what a visitor or a member of staff can work ---------------------------
    // Each answers with a part of its own (a valve wheel and the level it moves, a drive that spins, a lid, a tray
    // that shakes, a cart that rolls, a row of lights), a sound where it is, and a reading for the visitor who worked
    // it (`press(quiet)` leaves the reading out and plays the sound low, for the staff). A piece its bay runs as its
    // demonstration runs that. `sx, sz` is where to stand to work it, clear of everything for a body's breadth out
    // along its front, and `face` the way to face it from there; `pick` the node a pointer finds it by.
    const BODY = 0.5, near1 = { x: 0, z: 0 };
    const bayOf = {};
    for (const b of BAYS) bayOf[b.id] = b;
    // Clear floor for a body `r` round: on the lab floor and touching nothing (come from nowhere, so a place inside
    // something is never taken for one already stood in).
    const clear = (x, z, r = BODY) => CM.supportAt(x, z, 0) === 0 && CM.clearAt(x, z, 0, r, 1e6, 1e6);
    const FRONT = [0];
    const standAt = (id, at, dirs, out) => {
      const b = bayOf[id];
      for (const dir of dirs) {
        const a = at.turn + dir, dx = Math.sin(a), dz = Math.cos(a);
        for (let d = 0.3; d <= 1.9; d += 0.05) {
          const x = at.x + dx * d, z = at.z + dz * d;
          if (Math.abs(x - b.x) > b.hw - 0.1 || Math.abs(z - b.z) > b.hd - 0.1) break;
          if (clear(x, z)) { out.x = x + dx * 0.05; out.z = z + dz * 0.05; return true; }
        }
      }
      return false;
    };
    // The nearest of a bay's own consoles and posts that does something (a console that only opens the lesson last).
    const mainOf = (id, x, z) => {
      const list = mains[id];
      if (!list) return null;
      let best = null, most = Infinity;
      for (let i = 0; i < list.length; i++) { const s = list[i], d = Math.hypot(s.x - x, s.z - z) + (s.learn ? 100 : 0); if (d < most) { most = d; best = s; } }
      return best;
    };
    // A row of lights: at rest only its middle one is in the graph, dark; run, they all show and light in turn.
    const chaseOf = (it, on) => {
      const out = [], geo = it.flat ? TILE : LED, c = Math.cos(it.chase.turn), sn = Math.sin(it.chase.turn), mid = it.count >> 1;
      for (let i = 0; i < it.count; i++) { const n = node(geo("off"), { x: it.chase.x + c * i * it.step, y: it.chase.y, z: it.chase.z - sn * i * it.step, turn: it.chase.turn }); n.visible = i === mid; out.push(n); }
      return { pick: out[mid], light: (n, tone = on, only = false) => { for (let i = 0; i < out.length; i++) { out[i].geometry = geo((only ? i === n - 1 : i < n) ? tone : "off"); out[i].visible = n > 0 || i === mid; } } };
    };
    const equip = (id, it) => {
      const W = it.say || WORK[it.kind];
      if (!W) return;
      const at = it.at, S = { t: -1, for: 0 }, stood = standAt(id, at, it.dirs || FRONT, near1);
      const item = { id, kind: it.kind, label: W[0], tip: W[1], name: W[2], x: at.x, y: at.y, z: at.z, sx: stood ? near1.x : at.x, sz: stood ? near1.z : at.z, stand: stood, reach: stood ? 0.9 : 1.35,
        face: 0, demo: !!it.demo, seat: null, pick: null, press: null, repeat: false, secs: 0, busy: () => S.t >= 0 };
      item.face = Math.atan2(at.x - item.sx, at.z - item.sz);
      if (!stood) item.face = at.turn + Math.PI;
      // (what the piece reads to whoever worked it, kept until its bay has had its say of it: `after`)
      let said = null;
      const tell = (text) => { said = text; };
      const begin = (seconds, cue, quiet, loud = 0.8) => { if (S.t >= 0) return false; S.t = 0; S.for = seconds; if (quiet !== SILENT) say(cue, at, quiet ? loud * 0.35 : loud); return true; };
      const ends = (fn) => { resets.push(() => { S.t = -1; fn(); }); };
      const mist = (p, n, vy, spread = 0.12) => { if (puff) for (let i = 0; i < n; i++) puff(p.x + (Math.random() - 0.5) * spread, p.y, p.z + (Math.random() - 0.5) * spread, (Math.random() - 0.5) * 0.3, vy * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.5); };
      // What every piece of its kind has, worked or not: a freezer's door, an incubator's panes. `swing(e)` opens them.
      const hinges = [];
      if (it.door) hinges.push(node(DOOR(`${Math.round(it.tall * 100) / 100}|${it.skin}`), it.door));
      if (it.pane) for (let k = 0; k < it.panes; k++) {
        const pivot = createNode({ position: { x: it.pane.x, y: it.pane.y + k * 0.92, z: it.pane.z }, rotation: { x: 0, y: it.pane.turn, z: 0 } });
        addChild(pivot, createNode({ geometry: PANE_FRAME() }), createNode({ geometry: PANE(), sightHidden: true }));
        nodes.push(pivot); hinges.push(pivot);
      }
      const swing = (e) => { for (let i = 0; i < hinges.length; i++) hinges[i].rotation.y = at.turn - e * 1.75; };
      const ajar = (t, total, a = 0.4) => { const k = Math.min(1, t / a) * Math.min(1, Math.max(0, (total - t) / a)); return k * k * (3 - 2 * k); };
      if (it.demo) {
        // Its bay's own machine: the visitor's press runs the demonstration; a member of staff's only works it where it
        // stands (`teases`), and either way its own door opens a moment.
        item.press = (quiet) => {
          if (hinges.length && S.t < 0) { S.t = 0; S.for = 1.8; if (quiet !== SILENT) say("seal", at, quiet ? 0.2 : 0.5); }
          if (quiet) { if (teases[id]) teases[id](item); return true; }
          const main = mainOf(id, item.x, item.z);
          return main ? main.press() : true;
        };
        if (hinges.length) {
          ticks.push((dt) => { if (S.t < 0) return; S.t += dt; swing(ajar(S.t, S.for)); if (it.fog && Math.random() < dt * 8) mist(it.fog, 1, 0.15, 0.6); if (S.t >= S.for) { S.t = -1; swing(0); } });
          ends(() => swing(0));
          (openers[id] = openers[id] || []).push(() => { if (S.t < 0) { S.t = 0; S.for = 1.1; } });
        }
        item.repeat = true; item.secs = hinges.length ? 2 : 1.4;
      } else if (it.kind === "gear") {
        // A station's own machine: its parts move as its spec says (`lift`, `slide` in the piece's own frame, `swing`
        // and `spin` about an axis, there only while it runs (`show`) or gone once it has (`hide`), late in the run
        // or early), once out and back, as a switch that stays where it is put (`toggle`), or a step at a time
        // through `count` of them (`step`, a part with `index` standing turned to the step reached). A part that
        // must come to rest a set way up does not `spin` but `flip`: [axis, n] turns it over n whole times in a run
        // and half a turn more or less, so it lands flat on the face the run was given (`item.land`: 0 as built,
        // 1 turned over; a run nobody gave one lands on either).
        const cs = Math.cos(at.turn), sn = Math.sin(at.turn), mode = it.mode || "once", ramp = it.ramp || 0.35;
        const parts = it.parts.map((p) => { const n = node(p.g, p.at, p.turn || 0, p.tilt || 0); if (p.show) n.visible = false; return { p, n, x: n.position.x, y: n.position.y, z: n.position.z, rx: n.rotation.x, ry: n.rotation.y, rz: n.rotation.z }; });
        const lamp = it.led ? node(LED("off"), it.led) : it.lamp ? node(LAMP("off"), it.lamp) : null, lit = (on) => { if (lamp) lamp.geometry = (it.led ? LED : LAMP)(on ? it.tone || "green" : "off"); };
        const pose = (e, turn, done = 1) => {
          for (let i = 0; i < parts.length; i++) {
            const q = parts[i], p = q.p, k = p.late ? Math.max(0, (e - p.late) / (1 - p.late)) : p.early ? Math.min(1, e / p.early) : e;
            if (p.index) q.n.rotation[p.index[0]] = q["r" + p.index[0]] + p.index[1] * (S.n - (S.adv ? 1 - done * done * (3 - 2 * done) : 0));
            if (p.lift) q.n.position.y = q.y + p.lift * k;
            if (p.slide || p.wobble) {
              // (`wobble`: [dx, dz, n] shakes it n times to and fro over the run, as a pencil writes)
              let ax = p.slide ? p.slide[0] * k : 0, az = p.slide ? p.slide[1] * k : 0;
              if (p.wobble) { const w = Math.sin(done * p.wobble[2] * Math.PI * 2) * Math.min(1, k * 2); ax += p.wobble[0] * w; az += p.wobble[1] * w; }
              q.n.position.x = q.x + ax * cs + az * sn; q.n.position.z = q.z - ax * sn + az * cs;
            }
            if (p.swing) q.n.rotation[p.swing[0]] = q["r" + p.swing[0]] + p.swing[1] * k;
            if (p.spin) q.n.rotation[p.spin[0]] += turn * p.spin[1];
            if (p.flip) q.n.rotation[p.flip[0]] = q["r" + p.flip[0]] + Math.PI * (S.from + (2 * p.flip[1] + S.face - S.from) * done * done * (3 - 2 * done));
            if (p.show) q.n.visible = k > 0.02;
            if (p.hide) q.n.visible = k < 0.5;
          }
        };
        S.n = 0; S.on = 0; S.e = 0; S.said = 0; S.face = S.from = 0;
        const flips = it.parts.some((p) => p.flip);
        item.land = (face) => { S.face = face ? 1 : 0; };
        item.pick = lamp || (parts.find((q) => !q.p.show && !q.p.hide) || parts.find((q) => !q.p.show) || { n: null }).n; item.use = it.use || "note";
        // (a member of staff works it again and again while it stands at it, unless it is a switch)
        item.repeat = mode !== "toggle"; item.secs = it.secs || 1.6;
        // (for its bay's demonstration: a switch put one way without a sound, and the step it stands at)
        // (`now`: there at once, with no travel)
        item.set = (on, now) => { if (mode !== "toggle") return; if (!!S.on !== !!on) { S.on = on ? 1 : 0; S.t = 0; lit(!!S.on); } if (now) { S.e = S.on; pose(S.e, 0); } };
        item.step = () => mode === "toggle" ? S.on : S.n;
        const says = (quiet) => { if (quiet || !it.read) return; tell(typeof it.read === "function" ? it.read(mode === "toggle" ? S.on : S.n) : Array.isArray(it.read) ? it.read[S.said++ % it.read.length] : it.read); };
        item.press = (quiet) => {
          if (mode === "toggle") { S.on = S.on ? 0 : 1; S.t = 0; if (quiet !== SILENT) say(it.cue || "tick", at, quiet ? 0.25 : 0.8); lit(!!S.on); says(quiet); return true; }
          if (!begin(it.secs || 1.6, it.cue || "tick", quiet)) return true;
          S.adv = mode === "step" && !quiet;
          if (S.adv) S.n = S.n % it.count + 1;
          if (flips) { S.from = S.face; S.face = Math.random() < 0.5 ? 1 : 0; }
          lit(true); says(quiet);
          return true;
        };
        ticks.push((dt) => {
          if (S.t < 0) return;
          if (mode === "toggle") {
            S.e += (S.on - S.e) * Math.min(1, dt * 4.5);
            pose(S.e * S.e * (3 - 2 * S.e), dt * S.e);
            if (it.mist && S.e > 0.5 && Math.random() < dt * 6) mist(it.mist, 1, it.mistV || 0.3, 0.3);
            if (!S.on && S.e < 0.004) { S.e = 0; pose(0, 0); S.t = -1; }
            return;
          }
          S.t += dt;
          pose(ajar(S.t, S.for, ramp), dt * Math.sin(Math.min(1, S.t / S.for) * Math.PI), Math.min(1, S.t / S.for));
          if (it.mist && Math.random() < dt * 10) mist(it.mist, 1, it.mistV || 0.3, 0.25);
          if (S.t >= S.for) { S.t = -1; pose(0, 0); lit(false); }
        });
        ends(() => { S.n = S.on = S.e = S.said = S.face = S.from = 0; S.adv = false; pose(0, 0); lit(false); });
      } else if (it.kind === "tank") {
        // A hand wheel on the tank's front: a turn of it fills the tank or draws it down, and the sight glass follows.
        const wheel = node(WHEELV(), it.wheel), level = node(LEVEL(), it.level);
        wheel.scale.x = wheel.scale.y = wheel.scale.z = 0.65;
        S.fill = S.to = it.fill; level.scale.y = Math.max(0.001, it.span * S.fill); item.pick = wheel;
        item.press = (quiet) => {
          if (!begin(2.6, "valve", quiet, 1)) return true;
          S.to = S.to > 0.5 ? 0.2 + Math.random() * 0.14 : 0.62 + Math.random() * 0.26;
          if (!quiet) tell(it.read || `Valve open: ${S.to > S.fill ? "filling" : "drawing down"} to ${Math.round(S.to * 100)}%.`);
          return true;
        };
        ticks.push((dt) => {
          if (S.t < 0) return;
          S.t += dt;
          wheel.rotation.z += dt * 6 * Math.sin(Math.min(1, S.t / S.for) * Math.PI) * (S.to > S.fill ? 1 : -1);
          S.fill += (S.to - S.fill) * Math.min(1, dt * 1.6); level.scale.y = Math.max(0.001, it.span * S.fill);
          if (S.t >= S.for) S.t = -1;
        });
        // (for its bay's demonstration: its valve turned to a level, without a sound)
        item.set = (to) => { S.to = to; S.t = 0; S.for = 2.6; };
        ends(() => { S.fill = S.to = it.fill; level.scale.y = Math.max(0.001, it.span * S.fill); });
      } else if (it.kind === "bioreactor") {
        // Its agitator's drive on top spins up and winds down, and its exhaust filter breathes.
        const fan = node(SPINNER(), it.spinner);
        item.pick = fan;
        item.press = (quiet) => { if (!begin(5.5, "servo", quiet, 1)) return true; if (!quiet) tell(it.read || `Agitator on: ${90 + Math.floor(Math.random() * 60)} rpm, 37.0 °C, pH 7.1.`); return true; };
        ticks.push((dt) => { if (S.t < 0) return; S.t += dt; const k = Math.sin(Math.min(1, S.t / S.for) * Math.PI); fan.rotation.y += dt * 18 * k; if (Math.random() < dt * 5 * k) mist(it.vent, 1, 0.5, 0.2); if (S.t >= S.for) S.t = -1; });
        ends(() => {});
      } else if (it.kind === "dewar" || it.kind === "drum") {
        // The lid lifts and tips back, and is set down again; a dewar breathes cold air while it is open.
        const drum = it.kind === "drum", lid = node(drum ? LID(`${Math.round(it.size * 1000) / 1000}|${it.color}`) : PLUG(String(Math.round(it.size * 1000) / 1000)), it.lid), y0 = lid.position.y;
        const says = drum ? it.color === INK.red ? "Red drum: anything that touched a secret. It is destroyed, never binned." : it.color === INK.yellow ? "Yellow drum: chemical waste, sealed and logged." : "Blue drum: gloves, wipes and wrappers."
          : "Liquid nitrogen at −196 °C. The cloud is only cold air.";
        item.pick = lid;
        item.press = (quiet) => { if (!begin(drum ? 1.9 : 2.8, drum ? "drop" : "steam", quiet, drum ? 0.8 : 0.5)) return true; if (!quiet) tell(says); return true; };
        ticks.push((dt) => {
          if (S.t < 0) return;
          S.t += dt;
          const k = Math.min(1, S.t / 0.4) * Math.min(1, Math.max(0, (S.for - S.t) / 0.4)), e = k * k * (3 - 2 * k);
          lid.position.y = y0 + e * (drum ? 0.14 : 0.24); lid.rotation.x = -e * (drum ? 0.9 : 0.5);
          if (!drum && Math.random() < dt * 14 * e) mist(it.fog, 1, -0.25, 0.3);
          if (S.t >= S.for) { S.t = -1; lid.position.y = y0; lid.rotation.x = 0; }
        });
        ends(() => { lid.position.y = y0; lid.rotation.x = 0; });
      } else if (it.kind === "cart") {
        // It rolls out along its own length and back onto its marks.
        // (away from whoever pushes it)
        const g = groups[id][it.sub], ax = Math.cos(at.turn), az = -Math.sin(at.turn), from = (item.sx - at.x) * ax + (item.sz - at.z) * az < -0.2 ? 1 : -1, dx = ax * from, dz = az * from;
        const tag = node(SPECK(), at);
        item.pick = tag;
        item.press = (quiet) => { if (!g || !begin(2.4, "roll", quiet, 0.7)) return true; if (!quiet) tell(it.read || "Rolled out, and back onto its marks."); return true; };
        ticks.push((dt) => { if (S.t < 0 || !g) return; S.t += dt; const k = Math.sin(Math.min(1, S.t / S.for) * Math.PI), e = k * k * (3 - 2 * k) * it.slide; g.position.x = dx * e; g.position.z = dz * e; if (S.t >= S.for) { S.t = -1; g.position.x = g.position.z = 0; } });
        ends(() => { if (g) g.position.x = g.position.z = 0; });
      } else if (it.kind === "shaker") {
        // Its tray, and the flasks on it, go round in a small circle.
        const g = groups[id][it.sub], lamp = node(LED("off"), it.led);
        item.pick = lamp;
        item.press = (quiet) => { if (!g || !begin(4.5, "servo", quiet, 0.7)) return true; lamp.geometry = LED("green"); if (!quiet) tell(it.read || "Orbital shaker: 120 turns a minute. Shuffling, the lab's way."); return true; };
        ticks.push((dt) => { if (S.t < 0 || !g) return; S.t += dt; const k = Math.sin(Math.min(1, S.t / S.for) * Math.PI) * 0.014; g.position.x = Math.cos(S.t * 13) * k; g.position.z = Math.sin(S.t * 13) * k; if (S.t >= S.for) { S.t = -1; g.position.x = g.position.z = 0; lamp.geometry = LED("off"); } });
        ends(() => { if (g) g.position.x = g.position.z = 0; lamp.geometry = LED("off"); });
      } else if (it.kind === "safety") {
        // The eyewash runs from both nozzles for a moment.
        item.press = (quiet) => { if (!begin(1.9, "valve", quiet, 0.7)) return true; if (!quiet) tell("Eyewash tested: both nozzles run clear. It is tested every week, and never blocked."); return true; };
        ticks.push((dt) => {
          if (S.t < 0) return;
          S.t += dt;
          if (puff && S.t < 1.5 && Math.random() < dt * 40) { const s = Math.random() < 0.5 ? -1 : 1, c = Math.cos(at.turn), sn = Math.sin(at.turn); puff(it.spray.x + s * 0.07 * c, it.spray.y, it.spray.z - s * 0.07 * sn, -s * 0.25 * c, 1.1 + Math.random() * 0.4, s * 0.25 * sn, 0.45); }
          if (S.t >= S.for) S.t = -1;
        });
        ends(() => {});
      } else if (it.kind === "stool") {
        // A place to sit: the scene's crew seats the visitor's Ooga on it, and Space gets it up again. Which way it
        // faces, and where it gets up to, are settled once every piece of its bay is known.
        const seat = { x: it.seat.x, y: it.seat.y, z: it.seat.z, ry: at.turn, walkAt: { x: item.sx, z: item.sz }, floor: 0, sitter: null };
        item.seat = seat; item.pick = node(SPECK(), { x: at.x, y: at.y - 0.03, z: at.z, turn: at.turn }); item.sx = at.x; item.sz = at.z; item.reach = 0.8;
        item.press = (quiet) => { if (quiet || !sit) return true; if (sit(seat)) say("tick", at, 0.5); else tell("No room to sit down here."); return true; };
      } else {
        // The pieces that answer with their own small light, or a row of them lit one after another, and a reading.
        const chase = it.chase ? chaseOf(it, "green") : null, tone = it.tone || (it.kind === "scope" || it.kind === "cabinet" ? "amber" : "green");
        const lamp = it.lamp ? node(LAMP("off"), it.lamp) : it.led ? node(LED("off"), it.led) : null, lit = (on) => { if (lamp) lamp.geometry = (it.lamp ? LAMP : LED)(on ? tone : "off"); };
        const weight = it.weight ? node(WEIGHT(), it.weight) : null;
        if (weight) weight.visible = false;
        item.pick = lamp || (chase ? chase.pick : null);
        const n = it.count || 0, READ = it.say ? [W[3], () => W[4]] : it.read ? ["tick", () => it.read] : {
          bottles: ["tick", () => `Media bottles: ${n} of ${n} labelled, capped and in date.`], tubes: ["tick", () => `Rack scanned: ${n * 2} tubes, each in its numbered place.`],
          flask: ["tick", () => "Culture flask: clear and even. Nothing growing that should not be."], balance: ["beep", () => `Balance: ${(8 + Math.random() * 40).toFixed(3)} g, tared with the shield down.`],
          scope: ["beep", () => "In focus. Look before you trust."], cabinet: ["valve", () => "Airflow on. The cabinet's air curtain keeps the work clean."],
          freezer: ["seal", () => `Freezer: −${(79.4 + Math.random() * 1.2).toFixed(1)} °C, door sealed.`], incubator: ["beep", () => `Incubator: ${(36.9 + Math.random() * 0.2).toFixed(1)} °C, 5.0% CO2.`],
          gases: ["valve", () => `Regulator: ${Math.round(120 + Math.random() * 60)} bar left in the cylinder.`]
        }[it.kind];
        const seconds = chase && n > 1 ? 0.5 + n * 0.16 : 2.6;
        // (a piece with a second answer gives it every other time a visitor works it, its lights in red)
        S.turn = 0; S.red = false; S.one = 0;
        // (for its bay's demonstration: only the k-th of its row lit, in a colour, for as long as a working lasts)
        item.set = (k, tone) => { S.t = 0; S.for = seconds; S.one = k; S.red = tone === "red"; lit(true); };
        item.press = (quiet) => {
          const second = !quiet && !!it.alt && S.turn % 2 === 1;
          if (!begin(seconds, second ? it.alt[1] : READ[0], quiet)) return true;
          S.red = second; S.one = 0; if (!quiet) S.turn++;
          lit(true); if (weight) weight.visible = true; if (!quiet) tell(second ? it.alt[0] : READ[1]());
          return true;
        };
        ticks.push((dt) => {
          if (S.t < 0) return;
          S.t += dt;
          if (chase) chase.light(S.one || (n > 1 ? Math.floor(S.t / 0.16) + 1 : 1), S.red ? "red" : "green", S.one > 0);
          if (hinges.length) swing(ajar(S.t, S.for));
          if (it.fog && S.t < 1.6 && Math.random() < dt * 9) mist(it.fog, 1, 0.15, 0.6);
          if (it.air && Math.random() < dt * 12) mist(it.air, 1, -0.9, 0.9);
          if (S.t >= S.for) { S.t = -1; lit(false); swing(0); if (chase) chase.light(0); if (weight) weight.visible = false; }
        });
        ends(() => { S.turn = 0; S.red = false; S.one = 0; lit(false); swing(0); if (chase) chase.light(0); if (weight) weight.visible = false; });
      }
      if (!item.pick) item.pick = node(SPECK(), { x: at.x - Math.sin(at.turn) * 0.2, y: at.y, z: at.z - Math.cos(at.turn) * 0.2, turn: at.turn });
      // How a member of staff works it (cleanroom-staff.js's poses), and the visitor's own working of it counted.
      if (!item.use) item.use = it.use || (it.demo ? "type" : it.kind);
      item.order = it.order; item.line = it.line || null;
      if (!it.demo) {
        const own = item.press;
        item.press = (quiet) => {
          // (its bay may refuse a visitor's working of it, and say why; else the working is counted, and its bay told)
          const no = !quiet && before[id] ? before[id](item) : null;
          if (no) { toast(no); say("warn", at, 0.5); return true; }
          said = null;
          const did = own(quiet);
          if (quiet) return did;
          // (a working that took: its bay may put its own words in the place of the piece's; then it is counted)
          const more = said !== null && after[id] ? after[id](item) : null;
          if (more || said) toast(more || said);
          mark(id, item);
          return did;
        };
      }
      items.push(item);
    };
    for (const id in made) for (const it of made[id].items) equip(id, it);
    for (const id in made) { tally[id] = { seen: new Set(), total: items.filter((i) => i.id === id && !i.demo).length + (mains[id] ? 1 : 0) }; count(id); }
    resets.push(() => { for (const id in tally) { tally[id].seen.clear(); count(id); if (onWhole) onWhole(id, false); } });
    // A stool faces what it stands at, the nearest other piece of its bay, and its sitter gets up behind it or to
    // whichever side is clear.
    for (const it of items) {
      if (!it.seat) continue;
      let ry = it.seat.ry, most = 2.4;
      for (const o of items) { if (o.seat || o.id !== it.id) continue; const d = Math.hypot(o.x - it.x, o.z - it.z); if (d < most) { most = d; ry = Math.atan2(o.x - it.x, o.z - it.z); } }
      it.seat.ry = ry;
      for (const a of [Math.PI, Math.PI / 2, -Math.PI / 2, 0]) { const x = it.x + Math.sin(ry + a) * 0.62, z = it.z + Math.cos(ry + a) * 0.62; if (clear(x, z, 0.45)) { it.seat.walkAt.x = x; it.seat.walkAt.z = z; break; } }
    }

    // One screen is painted a frame, when what it shows has changed.
    let turnAt = 0;
    const update = (dt) => {
      for (let i = 0; i < ticks.length; i++) ticks[i](dt);
      for (let k = 0; k < screens.length; k++) {
        const s = screens[(turnAt + k) % screens.length];
        if (!s.dirty) continue;
        s.dirty = false; s.paint(s); s.geo.imageSurface.version++;
        turnAt = (turnAt + k + 1) % screens.length;
        break;
      }
    };
    // What a walker at (x, z) with its feet on the lab floor can work: the nearest console, post or piece within its
    // reach; and anywhere else inside a bay's lines that bay's own demonstration, so Space works wherever a visitor
    // stands in a station.
    const near = (x, z, feet) => {
      if (feet > 0.4) return null;
      let best = null, most = Infinity;
      for (let i = 0; i < spots.length; i++) { const s = spots[i], d = Math.hypot(s.x - x, s.z - z); if (d < s.reach && d < most) { most = d; best = s; } }
      for (let i = 0; i < items.length; i++) { const s = items[i], d = Math.hypot(s.sx - x, s.sz - z); if (d < s.reach && d < most) { most = d; best = s; } }
      if (best) return best;
      for (let i = 0; i < BAYS.length; i++) { const b = BAYS[i]; if (Math.abs(x - b.x) < b.hw && Math.abs(z - b.z) < b.hd) return mainOf(b.id, x, z); }
      return null;
    };
    const reset = () => { for (const fn of resets) fn(); };
    const liveGeometry = (set) => { for (const key of ["green", "red", "amber", "off"]) { set.add(LAMP(key)); set.add(LED(key)); set.add(TILE(key)); } for (const key of ["off", "receive", "change"]) set.add(CAP(key)); for (const key of ["off", "on", "scan", "found"]) set.add(TOTE(key)); for (const key of ["off", "word", "sum"]) set.add(VIAL24(key)); for (const key of ["off", "on"]) set.add(PART.wif(key)); };
    // What each station's demonstration stands at, for a check.
    const state = () => { const out = {}; for (const id in peeks) out[id] = peeks[id](); return out; };
    return { nodes, floors, blocks, spots, picks, items, near, mainOf, clear, tally, update, reset, state, liveGeometry, furnished: Object.keys(made), grindAt, get grind() { return grindOf ? grindOf() : 0; } };
  };
  /** Every station's boxes for the floor: what its equipment keeps walkers off. */
  const blocks = () => { const out = [], made = build(); for (const id in made) for (const b of made[id].blocks) out.push(b); return out; };
  BL.cleanroomStations = { build, blocks, create, frameOf };
})();
