// Cached geometry for the one dressed sleeping room, basement room 6 (door sign 3D3C7381), in the room's own frame:
// origin on the floor at the room's centre, +z toward the window, +x toward the bed's wall (the left as you walk
// in), so the scene turns it by `PI - room.angle`. `fit(room)` comes first: it reads the room's width and corridor,
// so the set stands against the walls of any 5 or 5.5 m room and the curtain fills its corridor. `SWAP` -1 puts the
// poster, its tunnel and miner on the bed's wall and the tank and skeleton painting on the right (+1 the reverse);
// the desk keeps its side, since the bed is always rear-left. Round things are turned on a
// lathe or drawn along a path and shaded smooth (`turned`, `ball`, the shared `tube` and `torus`); flat ones keep
// their facets. `build()` (or `build.steps(slice)`, a builder at a time) returns `room`, every still part that is
// neither glass nor small merged into one mesh (desk, stools, tank stand, the rock round the poster's tunnel, frames,
// screens' cases, laptops, the plush, the guitar, the screens' lights and the tunnel's sky), `fine` (the small things
// a room away cannot show: fruit, candy, keys, pebbles, strings, the miner's parts), `glass` (both bowls, the tank's
// panes and water, and the light the bowls throw on the desk) and `canvases` (painted planes, each the scene's own
// node: the skeleton painting, the three desk screens and the two laptops). None of it collides or casts: the room
// keeps the collision, routes and bed it had before it was dressed. The middle screen is a live Cloud Hopper board
// (`liveBoard(viewed)`). The moving parts have their own geometry (`turtle`, `turtleHead`, `poster`,
// `fan`, `led`, `screen`, `found`, `strands`; `posterArtPlane` is the poster's art), `bunting()` is the cut-paper flags on one clear canvas, their anchors
// are in `AT` and the poke spheres in `PICKS` (kind, variant, x, y, z, radius). `turtleAt(t, pose)` writes where the
// turtle is at clock `t` seconds along its route round the room: the same on every page. Every picture and screen
// is painted in code; none copies a photograph or anyone's artwork.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { geometry, pushVert, face, box, bevelBox, tube, torus, prism, merge, moved, turnedX, turnedY, turnedZ, shaded, cached, noShadow } = BL.models;
  const { mulberry32, hexToRgb } = BL.math;
  const TAU = Math.PI * 2;
  const SWAP = -1;
  // Authored for a 5 m room; `out` moves anything more than 0.9 m off the centre line out by the room's extra
  // half-width, and `swap` mirrors the poster's and the tank's pieces to their side before that.
  const FIT = { dw: 0, corridor: 3.7, room: null };
  const out = (x) => x + (x > 0.9 ? FIT.dw : x < -0.9 ? -FIT.dw : 0);
  const AT = {
    poster: { x: 0, y: 2.3, z: -1 },
    fan: { x: 0, y: 0.971, z: -1.05 },
    led: { x: 0, y: 0.943, z: -1.11 },
    screen: { x: 0, y: 0.97, z: -0.91 },
    curtain: { z: -3.9, top: 3.58, xs: [] },
    bump: 0
  };
  const POSTER = { width: 1, height: 1.5, open: 1.9 };
  // A small hole worn through the poster's lower part, over the tunnel's mouth beside the miner, on a 64 x 96 grid
  // (the art is painted at three times that): the miner's light blinks through it while the poster is down. Its
  // column is the one over z -1.1 on whichever wall the poster hangs.
  const POSTER_HOLE = { x: 0, y: 80, z: -1.1 };

  // A picture: one ink index a pixel, row 0 at the top.
  const picture = (w, h) => {
    const px = new Uint8Array(w * h), inks = [null];
    const ink = (hex) => {
      let i = inks.indexOf(hex);
      if (i < 0) { i = inks.length; inks.push(hex); }
      return i;
    };
    const pic = {
      w, h, px, inks,
      set: (x, y, hex) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = ink(hex); },
      rect: (x0, y0, x1, y1, hex) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) pic.set(x, y, hex); },
      ellipse: (cx, cy, rx, ry, hex) => {
        for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x - cx) / rx, dy = (y - cy) / ry;
          if (dx * dx + dy * dy <= 1) pic.set(x, y, hex);
        }
      },
      line: (x0, y0, x1, y1, hex, wide = 0) => {
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
        for (let k = 0; k <= n; k++) {
          const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n;
          if (wide) pic.rect(Math.round(x - wide), Math.round(y - wide), Math.round(x + wide), Math.round(y + wide), hex);
          else pic.set(x, y, hex);
        }
      },
      text: (words, x, y, hex, scale = 1) => {
        const glyphs = BL.hubModels.SIGN_GLYPHS;
        for (const ch of words) {
          if (ch === " ") { x += 3 * scale; continue; }
          const g = glyphs[ch];
          if (!g) throw new Error(`No sign glyph for "${ch}"`);
          for (let r = 0; r < g.length; r++) for (let c = 0; c < g[r].length; c++) if (g[r][c] === "1") pic.rect(x + c * scale, y + r * scale, x + c * scale + scale - 1, y + r * scale + scale - 1, hex);
          x += (g[0].length + 1) * scale;
        }
        return x;
      },
      textWidth: (words, scale = 1) => {
        let x = 0;
        for (const ch of words) x += ch === " " ? 3 * scale : (BL.hubModels.SIGN_GLYPHS[ch][0].length + 1) * scale;
        return x - scale;
      }
    };
    return pic;
  };
  // Bake a picture on a plane as rectangles of one ink, each a run along its row; `grow` grows each run down while
  // the rows under it match, which suits flat art and loses to plain runs on noisy art, so `paint` keeps whichever
  // has fewer quads. `o` is its top-left corner, `r` one pixel to the right, `d` one pixel down.
  const rectangles = (pic, o, r, d, emissive, grow) => {
    const geo = { verts: [], faces: [], lines: [] }, colors = pic.inks.map((hex) => hex && hexToRgb(hex)), { w, h, px } = pic;
    const used = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w;) {
      const c = px[y * w + x];
      if (!c || used[y * w + x]) { x++; continue; }
      let x1 = x;
      while (x1 < w && px[y * w + x1] === c && !used[y * w + x1]) x1++;
      let y1 = y + 1;
      for (; grow && y1 < h; y1++) {
        let k = x;
        while (k < x1 && px[y1 * w + k] === c && !used[y1 * w + k]) k++;
        if (k < x1) break;
      }
      for (let yy = y; yy < y1; yy++) used.fill(1, yy * w + x, yy * w + x1);
      const i = geo.verts.length / 3;
      for (const [u, v] of [[x, y1], [x1, y1], [x1, y], [x, y]]) {
        geo.verts.push(o[0] + r[0] * u + d[0] * v, o[1] + r[1] * u + d[1] * v, o[2] + r[2] * u + d[2] * v);
      }
      geo.faces.push({ i: [i, i + 1, i + 2, i + 3], color: colors[c], emissive });
      x = x1;
    }
    return geo;
  };
  const paint = (pic, o, r, d, emissive = 0) => {
    const runs = rectangles(pic, o, r, d, emissive, false), grown = rectangles(pic, o, r, d, emissive, true);
    return noShadow(grown.faces.length < runs.faces.length ? grown : runs);
  };

  // ---------- painted canvases ----------
  // The pictures and screens are painted once on small canvases with 2D paths, read nearest so they keep a
  // painted-pixel look, and shown on their own planes: `canvasPlane` lays one canvas on a
  // quad facing +z, leaving `hole` (canvas pixels) open, and the scene stands each plane on its own node. Every
  // picture is drawn here in code; none copies a photograph or anyone's artwork.
  const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const rng = mulberry32;
  const grid = (w, h) => { const c = canvas(w, h), ctx = c.getContext("2d"); ctx.imageSmoothingEnabled = false; return [c, ctx]; };
  const rect = (ctx, x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const ell = (ctx, x, y, rx, ry, col, rot = 0) => { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, 7); ctx.fill(); };
  const poly = (ctx, pts, col) => { ctx.fillStyle = col; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); };
  const roundRect = (ctx, x, y, w, h, r, fill, stroke) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); } };
  // A Cloud Hopper time as the game's own board shows it: mm:ss.cs.
  const clock = (ms) => { const v = Math.floor(ms / 10); return `${String(Math.floor(v / 6000)).padStart(2, "0")}:${String(Math.floor(v / 100) % 60).padStart(2, "0")}.${String(v % 100).padStart(2, "0")}`; };
  const canvasPlane = (c, w, h, { y0 = -h / 2, glow = LAMP, smooth = false, hole = null } = {}) => {
    const geo = geometry(), x0 = -w / 2;
    const quad = (a, b, cx, d) => { if (cx <= a || d <= b) return; const i = geo.verts.length / 3; geo.verts.push(a, b, 0, cx, b, 0, cx, d, 0, a, d, 0); face(geo, [i, i + 1, i + 2, i + 3], [255, 255, 255], { emissive: glow }); };
    if (!hole) quad(x0, y0, x0 + w, y0 + h);
    else {
      const X = (px) => x0 + px / c.width * w, Y = (py) => y0 + h - py / c.height * h, [hx0, hy0, hx1, hy1] = hole;
      quad(x0, y0, x0 + w, Y(hy1)); quad(x0, Y(hy0), x0 + w, y0 + h); quad(x0, Y(hy1), X(hx0), Y(hy0)); quad(X(hx1), Y(hy1), x0 + w, Y(hy0));
    }
    geo.imageSurface = { canvas: c, version: 1, rect: [x0, y0, w, h], background: null, tessellated: false, smooth };
    return noShadow(geo);
  };


  const skullArt = () => {
    const [c, ctx] = grid(144, 192), r = rng(907);
    const g = ctx.createLinearGradient(0, 0, 0, 192); g.addColorStop(0, "#1a0f33"); g.addColorStop(0.6, "#3a1d60"); g.addColorStop(1, "#5a2878"); rect(ctx, 0, 0, 144, 192, g);
    for (let k = 0; k < 70; k++) rect(ctx, Math.floor(r() * 144), Math.floor(26 + r() * 100), 1, 1, k % 3 ? "#cfc3ff" : "#fff2a8");
    ell(ctx, 112, 44, 13, 13, "#fff3c4"); ell(ctx, 117, 41, 11, 11, "#2a1648"); // moon
    // papel picado string
    ctx.strokeStyle = "#140a26"; ctx.beginPath(); ctx.moveTo(0, 6); ctx.quadraticCurveTo(72, 14, 144, 6); ctx.stroke();
    const FL = ["#ff4f9a", "#ffb02e", "#3fd6a0", "#58a8ff", "#c56bff", "#ff6b3d"];
    for (let k = 0; k < 7; k++) {
      const x = 4 + k * 20, y = 8 + Math.sin(k / 6 * Math.PI) * 4; rect(ctx, x, y, 16, 17, FL[k % 6]);
      for (let n = 0; n < 8; n++) poly(ctx, [[x + n * 2, y + 17], [x + n * 2 + 2, y + 17], [x + n * 2 + 1, y + 19]], FL[k % 6]);
      ell(ctx, x + 8, y + 8, 3, 3, "#1a0f33"); for (const [dx, dy] of [[3, 3], [13, 3], [3, 13], [13, 13]]) rect(ctx, x + dx, y + dy, 2, 2, "#1a0f33");
    }
    // marigold arch
    for (let k = 0; k <= 26; k++) { const a = Math.PI + k * Math.PI / 26, x = 72 + Math.cos(a) * 52, y = 104 + Math.sin(a) * 66; ell(ctx, x, y, 4, 4, k % 3 ? "#ff8a1a" : "#ffc23a"); ell(ctx, x - 1, y - 1, 1.4, 1.4, "#ffe08a"); }
    const BONE = "#f1ebde", SH = "#bdb4a3", HOLE = "#1b1026";
    // skull with a crown of marigolds, tilted
    ctx.save(); ctx.translate(72, 64); ctx.rotate(-0.12);
    ell(ctx, 0, 0, 15, 14, BONE); rect(ctx, -10, 6, 20, 10, BONE); rect(ctx, -10, 12, 20, 2, SH);
    ell(ctx, -6, 0, 4.6, 5, HOLE); ell(ctx, 6, 0, 4.6, 5, HOLE); ell(ctx, -6, 0, 2, 2, "#ff4f9a"); ell(ctx, 6, 0, 2, 2, "#3fd6a0");
    poly(ctx, [[-1.5, 6], [1.5, 6], [0, 9]], HOLE); for (let x = -8; x <= 6; x += 3) rect(ctx, x, 13, 2, 3, HOLE);
    for (let k = 0; k < 7; k++) ell(ctx, -15 + k * 5, -13 + Math.abs(k - 3) * 1.2, 3.2, 3.2, k % 2 ? "#ff9a1f" : "#ff5a3a");
    for (const [dx, dy] of [[-10, -6], [10, -6], [0, -9]]) { ell(ctx, dx, dy, 1.5, 1.5, "#58a8ff"); }
    ctx.restore();
    // spine, ribs, pelvis
    rect(ctx, 69, 82, 6, 52, BONE); for (let y = 88; y <= 116; y += 6) { ell(ctx, 72, y, 18 - (y - 88) * 0.25, 2.2, BONE); ell(ctx, 72, y + 1.5, 16 - (y - 88) * 0.25, 1, SH); }
    ell(ctx, 72, 132, 14, 7, BONE); ell(ctx, 66, 132, 3, 3, HOLE); ell(ctx, 78, 132, 3, 3, HOLE);
    const bone = (x0, y0, x1, y1) => { ctx.strokeStyle = BONE; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ell(ctx, x1, y1, 3, 3, BONE); };
    bone(56, 86, 40, 70); bone(40, 70, 32, 46); bone(88, 86, 104, 100); bone(104, 100, 116, 88);
    ell(ctx, 30, 38, 7, 8, "#e8342e"); rect(ctx, 25, 34, 10, 2, "#ffd23a"); rect(ctx, 29, 45, 2, 6, "#7a4a22"); // maracas
    ell(ctx, 120, 80, 7, 8, "#2fbf6b"); rect(ctx, 115, 76, 10, 2, "#ff4f9a"); rect(ctx, 119, 87, 2, 6, "#7a4a22");
    // skirt of banana leaves, legs mid-step
    for (let k = 0; k < 9; k++) poly(ctx, [[56 + k * 4, 134], [60 + k * 4, 134], [57 + k * 4 + (k % 3 - 1) * 2, 152 + (k % 2) * 4]], k % 2 ? "#3aa845" : "#5fd35a");
    bone(64, 150, 56, 178); bone(80, 150, 94, 160); bone(94, 160, 96, 180); rect(ctx, 48, 178, 12, 4, BONE); rect(ctx, 94, 180, 12, 4, BONE);
    for (const x of [12, 124]) { rect(ctx, x, 164, 8, 24, "#f3ead2"); rect(ctx, x, 164, 8, 2, "#d9cfb0"); ell(ctx, x + 4, 158, 3, 5, "#ffcc33"); ell(ctx, x + 4, 159, 1.4, 2.6, "#fff3b0"); }
    rect(ctx, 0, 186, 144, 6, "#140a26");
    return c;
  };

  const posterArt = (hole = true) => {
    // A homage to the classic prehistoric-adventure film poster, drawn as our own: a stock blocky Ooga (not a person)
    // standing front-on in a wide stance in a hazy gold desert under sandy cliffs. Nothing traced or copied.
    const [c, ctx] = grid(192, 288), r = rng(1966);
    const sky = ctx.createLinearGradient(0, 0, 0, 200); sky.addColorStop(0, "#c89a3a"); sky.addColorStop(0.45, "#e8c26a"); sky.addColorStop(1, "#f6dfa0"); rect(ctx, 0, 0, 192, 200, sky);
    ell(ctx, 140, 108, 26, 26, "rgba(255,246,210,0.55)"); ell(ctx, 140, 108, 14, 14, "rgba(255,250,228,0.75)");
    // far cliffs behind, sandy and layered
    poly(ctx, [[60, 200], [70, 150], [92, 138], [118, 146], [150, 132], [176, 140], [192, 136], [192, 200]], "#c99a5a");
    poly(ctx, [[60, 200], [70, 158], [92, 150], [118, 156], [150, 144], [176, 152], [192, 148], [192, 200]], "#b8864a");
    for (let k = 0; k < 7; k++) rect(ctx, 70 + k * 18, 160 + (k % 3) * 9, 14, 2, "rgba(120,80,40,0.35)");
    // big sandy cliff rising on the left, ledged
    poly(ctx, [[0, 288], [0, 70], [18, 64], [34, 84], [46, 110], [52, 150], [62, 196], [70, 288]], "#a8743e");
    poly(ctx, [[0, 70], [18, 64], [34, 84], [26, 88], [12, 76], [0, 80]], "#d8a868");
    for (let k = 0; k < 9; k++) { const y = 96 + k * 20; rect(ctx, 0, y, 44 + Math.min(k, 5) * 3, 2, "rgba(90,56,26,0.45)"); rect(ctx, 4, y + 3, 36 + k * 2, 1, "rgba(240,200,140,0.35)"); }
    // pale pebbly desert floor
    const fl = ctx.createLinearGradient(0, 196, 0, 288); fl.addColorStop(0, "#e2c48a"); fl.addColorStop(1, "#cfa86c"); poly(ctx, [[40, 288], [56, 196], [192, 192], [192, 288]], fl);
    for (let k = 0; k < 160; k++) { const y = 200 + r() * 88, x = 50 + r() * 142; ell(ctx, x, y, 1 + r() * 2.2, 0.8 + r() * 1.2, ["#bfa070", "#f0dcb0", "#a88a5a", "#d8c090"][k % 4]); }
    // drifting dust across the scene
    for (let k = 0; k < 22; k++) { ctx.fillStyle = `rgba(255,240,200,${0.08 + r() * 0.12})`; ctx.beginPath(); ctx.ellipse(r() * 192, 90 + r() * 170, 20 + r() * 40, 2 + r() * 3, -0.15, 0, 7); ctx.fill(); }
    // her shadow on the sand
    ell(ctx, 116, 254, 34, 5, "rgba(110,70,30,0.35)");
    // the Ooga: stock block head and brow ridge, long brown hair, front-on, feet planted wide, arms out and down
    const cx = 112, SK = "#d9a47a", SKD = "#b07650", HAIR = "#a8461e", HAIRH = "#d06a32", FUR = "#c99a62", FURD = "#9a6e3e", HIDE = "#7a5230", TRIM = "#f0e4c8";
    // long flowing auburn hair, lifted by the desert wind to one side
    poly(ctx, [[cx - 13, 104], [cx + 13, 104], [cx + 16, 130], [cx + 24, 150], [cx + 30, 158], [cx + 16, 156], [cx + 12, 146], [cx - 12, 150], [cx - 15, 128]], HAIR);
    for (let k = 0; k < 7; k++) rect(ctx, cx - 11 + k * 3.5, 108 + (k % 3) * 4, 1.5, 30 + (k % 2) * 8, HAIRH);
    rect(ctx, cx - 9, 104, 18, 21, SK); rect(ctx, cx - 10, 101, 20, 6, HAIR); rect(ctx, cx - 6, 101, 8, 2, HAIRH);
    rect(ctx, cx - 8, 110, 16, 2, "#7a4e30"); rect(ctx, cx - 7, 113, 4, 3, "#fbf7ee"); rect(ctx, cx + 3, 113, 4, 3, "#fbf7ee"); rect(ctx, cx - 5, 114, 2, 2, "#2a1a12"); rect(ctx, cx + 4, 114, 2, 2, "#2a1a12");
    rect(ctx, cx - 2, 117, 3, 3, SKD); rect(ctx, cx - 4, 122, 8, 1.5, "#8c4a3a"); rect(ctx, cx - 8, 112, 2, 1, "#2a1a12"); rect(ctx, cx + 6, 112, 2, 1, "#2a1a12"); rect(ctx, cx - 7, 118, 2, 2, "rgba(230,110,110,0.6)"); rect(ctx, cx + 5, 118, 2, 2, "rgba(230,110,110,0.6)");
    rect(ctx, cx - 3, 125, 6, 4, SK);                                                    // neck
    rect(ctx, cx - 12, 129, 24, 32, SK);                                                 // torso
    // cave-style hide top, one shoulder strap, pale fur trim and a torn hem
    poly(ctx, [[cx - 12, 133], [cx - 6, 129], [cx + 12, 131], [cx + 12, 150], [cx - 12, 150]], FUR); poly(ctx, [[cx - 12, 133], [cx - 6, 129], [cx - 3, 130], [cx - 10, 135]], TRIM);
    for (let k = 0; k < 6; k++) poly(ctx, [[cx - 12 + k * 4, 150], [cx - 8 + k * 4, 150], [cx - 10 + k * 4, 154 + (k % 2) * 2]], FUR);
    for (const [dx, dy] of [[-7, 138], [2, 136], [8, 143], [-3, 145]]) ell(ctx, cx + dx, dy, 1.6, 1.2, FURD);
    rect(ctx, cx - 12, 147, 24, 1, "rgba(150,120,80,0.6)");
    // fur-and-hide skirt to the knee with torn edges, a hide belt
    rect(ctx, cx - 13, 159, 26, 4, HIDE); rect(ctx, cx - 13, 158, 26, 1.5, TRIM);
    poly(ctx, [[cx - 14, 163], [cx + 14, 163], [cx + 17, 186], [cx - 17, 186]], FUR);
    for (let k = 0; k < 8; k++) poly(ctx, [[cx - 17 + k * 4.3, 186], [cx - 13 + k * 4.3, 186], [cx - 15 + k * 4.3, 191 + (k % 3)]], FUR);
    for (const [dx, dy] of [[-9, 170], [4, 168], [10, 178], [-4, 180], [-12, 182]]) ell(ctx, cx + dx, dy, 1.8, 1.3, FURD);
    // arms held out and down at the sides
    ctx.strokeStyle = SK; ctx.lineWidth = 6; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(cx - 13, 133); ctx.lineTo(cx - 26, 170); ctx.moveTo(cx + 13, 133); ctx.lineTo(cx + 26, 170); ctx.stroke();
    rect(ctx, cx - 30, 168, 7, 6, SKD); rect(ctx, cx + 23, 168, 7, 6, SKD);
    // legs planted wide; fur wraps at the ankles over hide boots
    ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(cx - 8, 188); ctx.lineTo(cx - 20, 236); ctx.moveTo(cx + 8, 188); ctx.lineTo(cx + 20, 236); ctx.stroke();
    for (const s2 of [-1, 1]) { const fx = cx + s2 * 20; rect(ctx, fx - 6, 236, 12, 12, HIDE); rect(ctx, fx - 7, 246, 15, 4, "#7a5230"); rect(ctx, fx - 6, 230, 12, 7, TRIM); for (let k = 0; k < 3; k++) poly(ctx, [[fx - 6 + k * 4, 237], [fx - 2 + k * 4, 237], [fx - 4 + k * 4, 240]], TRIM); }
    // title: chunky letters with a dark keyline, then a strap line
    const title = (t, y, size) => { ctx.font = `900 ${size}px "DejaVu Sans Mono", monospace`; ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.fillStyle = "#3a1e0e"; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 3], [2, 3], [-2, 3]]) ctx.fillText(t, 96 + dx, y + dy); ctx.fillStyle = "#fff6dc"; ctx.fillText(t, 96, y); ctx.fillStyle = "rgba(255,190,90,0.6)"; ctx.fillRect(14, y + size * 0.62, 164, 2); };
    title("ONE MILLION", 10, 28); title("SATS B.C.", 40, 30);
    ctx.font = "bold 9px monospace"; ctx.fillStyle = "#4a2810"; ctx.textAlign = "center"; ctx.fillText("STACK  BEFORE  HISTORY", 96, 76);
    ctx.textAlign = "left";
    // paper edge
    ctx.strokeStyle = "#efe0c0"; ctx.lineWidth = 4; ctx.strokeRect(2, 2, 188, 284);
    if (hole) { // the worn hole over the tunnel's mouth, with torn pale paper round it
      const hx = POSTER_HOLE.x * 3 + 9, hy = POSTER_HOLE.y * 3 + 9; for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, rr = 9 + (k % 3) * 1.5; ell(ctx, hx + Math.cos(a) * rr, hy + Math.sin(a) * rr, 3, 3, "#ecdcb4"); }
      ctx.save(); ctx.fillStyle = "#120c08"; ctx.beginPath(); for (let k = 0; k <= 16; k++) { const a = k / 16 * Math.PI * 2, rr = 8 + (k % 2) * 1.6; k ? ctx.lineTo(hx + Math.cos(a) * rr, hy + Math.sin(a) * rr) : ctx.moveTo(hx + rr, hy); } ctx.fill(); ctx.restore();
    }
    return c;
  };

  const blockFrenzyScreen = () => {
    const W = 400, H = 250, [c, ctx] = grid(W, H), r = rng(5);
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#7cc7ff"); sky.addColorStop(1, "#cdeeff"); rect(ctx, 0, 0, W, H, sky);
    for (let k = 0; k < 7; k++) ell(ctx, r() * W, 20 + r() * 50, 30 + r() * 30, 8 + r() * 6, "rgba(255,255,255,0.8)");
    // the far red fort on its island
    poly(ctx, [[250, 98], [370, 98], [356, 122], [264, 122]], "#6b5a48"); rect(ctx, 262, 80, 96, 18, "#8f8f8a"); rect(ctx, 262, 78, 96, 4, "#ff4a3a"); rect(ctx, 300, 84, 18, 14, "#4b4b48");
    for (const x of [270, 340]) { rect(ctx, x, 66, 10, 14, "#7a5a3a"); poly(ctx, [[x - 4, 66], [x + 14, 66], [x + 5, 58]], "#c98a3a"); }
    // the near island: grass, stone wall with blue caps, a zipline
    poly(ctx, [[-20, 128], [W + 20, 120], [W + 20, H], [-20, H]], "#4f9a3a");
    for (let k = 0; k < 400; k++) rect(ctx, r() * W, 125 + r() * (H - 125), 2, 1, r() < 0.5 ? "#5fb048" : "#3f8a30");
    ctx.strokeStyle = "#ff8a7a"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(360, 60); ctx.lineTo(410, 140); ctx.stroke();
    poly(ctx, [[0, 150], [120, 132], [120, 160], [0, 186]], "#9a958c"); poly(ctx, [[0, 146], [120, 128], [120, 134], [0, 152]], "#3a8dff");
    poly(ctx, [[280, 132], [W, 146], [W, 190], [280, 162]], "#9a958c"); poly(ctx, [[280, 128], [W, 142], [W, 148], [280, 134]], "#3a8dff");
    // trees
    for (const [x, y] of [[30, 112], [380, 108], [210, 104]]) { rect(ctx, x - 3, y, 6, 22, "#6b4426"); ell(ctx, x, y - 6, 16, 14, "#2f7a2a"); ell(ctx, x - 5, y - 10, 9, 7, "#4fa040"); }
    // crates and the stand with the glowing block
    for (const [x, y] of [[150, 150], [168, 150], [159, 136]]) { rect(ctx, x, y, 18, 16, "#b07a3e"); ctx.strokeStyle = "#6b4426"; ctx.lineWidth = 1.5; ctx.strokeRect(x + 1, y + 1, 16, 14); ctx.beginPath(); ctx.moveTo(x + 1, y + 1); ctx.lineTo(x + 17, y + 15); ctx.stroke(); }
    poly(ctx, [[204, 196], [262, 196], [256, 178], [210, 178]], "#8c8c88"); rect(ctx, 210, 174, 46, 5, "#a8a8a4");
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; rect(ctx, 233 + Math.cos(a) * 44 - 5, 192 + Math.sin(a) * 16 - 2, 10, 4, "#3a8dff"); }
    const glow = ctx.createRadialGradient(233, 150, 4, 233, 150, 52); glow.addColorStop(0, "rgba(255,190,80,0.85)"); glow.addColorStop(1, "rgba(255,150,40,0)"); ctx.fillStyle = glow; ctx.fillRect(170, 90, 130, 120);
    poly(ctx, [[216, 142], [233, 134], [250, 142], [250, 166], [233, 174], [216, 166]], "#f7931a"); poly(ctx, [[216, 142], [233, 150], [233, 174], [216, 166]], "#d87a10"); poly(ctx, [[233, 134], [250, 142], [233, 150], [216, 142]], "#ffc061");
    ctx.font = "bold 18px monospace"; ctx.fillStyle = "#fff3d6"; ctx.textAlign = "center"; ctx.fillText("₿", 242, 166); ctx.textAlign = "left";
    // two Oogas with paint guns, a blue splat and a red one
    const oo = (x, y, team) => { rect(ctx, x - 6, y - 26, 12, 12, "#d9a47a"); rect(ctx, x - 6, y - 28, 12, 4, "#5a3a20"); rect(ctx, x - 7, y - 14, 14, 14, team); rect(ctx, x - 5, y, 4, 8, "#d9a47a"); rect(ctx, x + 1, y, 4, 8, "#d9a47a"); rect(ctx, x + 6, y - 10, 12, 3, "#2a2a2e"); };
    oo(110, 210, "#3a8dff"); oo(320, 176, "#ff4a3a");
    for (const [x, y, col] of [[290, 214, "#3a8dff"], [180, 222, "#ff4a3a"], [70, 170, "#3a8dff"]]) { ell(ctx, x, y, 12, 4, col); for (let k = 0; k < 6; k++) ell(ctx, x + Math.cos(k) * 15, y + Math.sin(k) * 6, 2, 1.2, col); }
    // a glowing quiz pad
    poly(ctx, [[330, 228], [370, 228], [380, 244], [320, 244]], "#0f3a1a"); ctx.strokeStyle = "#39ff6a"; ctx.lineWidth = 1.5; ctx.strokeRect(334, 231, 40, 10);
    // HUD: score card top-left, timer top-right, hotbar bottom
    const card = (x, y, w, h) => { ctx.fillStyle = "rgba(14,16,22,0.82)"; ctx.fillRect(x, y, w, h); ctx.strokeStyle = "rgba(255,255,255,0.15)"; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); };
    card(8, 8, 150, 26); ctx.font = "bold 10px monospace"; ctx.fillStyle = "#9cc8ff"; ctx.fillText("BLUE", 16, 25); ctx.font = "bold 15px monospace"; ctx.fillStyle = "#ffffff"; ctx.fillText("2", 46, 27);
    ctx.font = "bold 10px monospace"; ctx.fillStyle = "#ffb0a6"; ctx.fillText("RED", 66, 25); ctx.font = "bold 15px monospace"; ctx.fillStyle = "#ffffff"; ctx.fillText("1", 90, 27);
    rect(ctx, 106, 18, 44, 4, "#5fd35a"); rect(ctx, 106, 24, 30, 4, "#ff8a2a");
    card(W - 128, 8, 120, 26); ctx.font = "bold 13px monospace"; ctx.fillStyle = "#ffffff"; ctx.fillText("2:47", W - 120, 26); ctx.font = "bold 8px monospace"; ctx.fillStyle = "#cfd6e0"; ctx.fillText("THEIRS HOME", W - 76, 25);
    ctx.font = "900 26px monospace"; ctx.textAlign = "center"; ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillText("BLOCK FRENZY", W / 2 + 2, 62); ctx.fillStyle = "#fff6e0"; ctx.fillText("BLOCK FRENZY", W / 2, 60); ctx.textAlign = "left";
    for (let k = 0; k < 8; k++) { card(W - 16 - (8 - k) * 22, H - 28, 20, 20); if (k === 0) { ctx.strokeStyle = "#ffb02e"; ctx.lineWidth = 2; ctx.strokeRect(W - 16 - 8 * 22 + 1, H - 27, 18, 18); } rect(ctx, W - 16 - (8 - k) * 22 + 5, H - 20, 10, 4, ["#3a8dff", "#4f7a3a", "#d8d8d8", "#a8c8ff", "#777", "#777", "#999", "#777"][k]); }
    // the minimap
    card(W - 40, 44, 32, 60); rect(ctx, W - 32, 52, 16, 6, "#ff4a3a"); rect(ctx, W - 32, 90, 16, 6, "#3a8dff"); rect(ctx, W - 26, 70, 4, 4, "#f7931a");
    return c;
  };

  const museumScreen = () => {
    const W = 400, H = 250, [c, ctx] = grid(W, H), r = rng(714);
    const sky = ctx.createRadialGradient(W / 2, -40, 20, W / 2, 60, 320); sky.addColorStop(0, "#1f2a5a"); sky.addColorStop(1, "#0a0f26"); rect(ctx, 0, 0, W, H, sky);
    for (let k = 0; k < 180; k++) rect(ctx, r() * W, r() * 150, 1, 1, `rgba(220,230,255,${0.3 + r() * 0.6})`);
    for (let k = 0; k < 12; k++) { const x = 250 + r() * 140, y = 20 + r() * 110, g = ctx.createRadialGradient(x, y, 0, x, y, 7); g.addColorStop(0, "rgba(255,200,120,0.95)"); g.addColorStop(1, "rgba(255,160,60,0)"); ctx.fillStyle = g; ctx.fillRect(x - 8, y - 8, 16, 16); }
    // the ₿ mosaic in its gold ring
    const mx = 200, my = 52; const halo = ctx.createRadialGradient(mx, my, 4, mx, my, 40); halo.addColorStop(0, "rgba(255,160,60,0.55)"); halo.addColorStop(1, "rgba(80,40,30,0.2)"); ctx.fillStyle = halo; ctx.beginPath(); ctx.ellipse(mx, my, 40, 34, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "#ffb028"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(mx, my, 40, 34, 0, 0, 7); ctx.stroke();
    const B = ["..#.#..", "######.", ".#....#", ".#....#", ".#####.", ".#....#", ".#....#", "######.", "..#.#.."];
    B.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === "#") { rect(ctx, mx - 14 + i * 4, my - 18 + j * 4, 3.4, 3.4, (i + j) % 3 ? "#ffb52e" : "#fff2d6"); } }));
    // the timeline arc with its pins and labels
    ctx.strokeStyle = "rgba(90,220,255,0.9)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(W / 2, 40, 260, 92, 0, 0.12 * Math.PI, 0.88 * Math.PI); ctx.stroke();
    ctx.strokeStyle = "rgba(90,220,255,0.35)"; ctx.lineWidth = 7; ctx.stroke();
    ctx.font = "7px monospace"; ctx.fillStyle = "#cfe8ff";
    [[40, 96, "1989"], [96, 112, "1992"], [150, 124, "1994"], [250, 124, "1997"], [312, 110, "1998"], [356, 94, "1999"]].forEach(([x, y, t]) => { ctx.fillStyle = "rgba(160,230,255,0.8)"; ctx.fillRect(x, y - 16, 1, 14); ell(ctx, x, y - 17, 2, 2, "#7fe6ff"); ctx.fillStyle = "#d8ecff"; ctx.fillText(t, x - 8, y + 2); });
    ctx.font = "bold 11px sans-serif"; ctx.fillStyle = "#fff4e0"; ctx.fillText("GENESIS MUSEUM", 12, 20); ctx.font = "7px monospace"; ctx.fillStyle = "#9fc8e8"; ctx.fillText("BEFORE THE BLOCK · 1974–2009", 12, 30);
    // the glass floor: a dim world map of dots and block-cube arcs
    const floor = ctx.createLinearGradient(0, 150, 0, H); floor.addColorStop(0, "#1c2d36"); floor.addColorStop(1, "#2a4450"); rect(ctx, 0, 150, W, H - 150, floor);
    for (let k = 0; k < 260; k++) { const x = r() * W, y = 160 + r() * 90; if (Math.sin(x * 0.03) + Math.cos(y * 0.1) > 0.2) rect(ctx, x, y, 1, 1, "rgba(150,220,180,0.6)"); }
    for (let k = 0; k < 14; k++) { ctx.strokeStyle = "rgba(120,255,170,0.7)"; ctx.strokeRect(20 + k * 27 + Math.sin(k) * 6, 200 + Math.cos(k * 1.3) * 22, 5, 5); }
    // the ring of plinths, perspective, cyan screens
    for (let k = 0; k < 14; k++) {
      const a = Math.PI * (0.06 + k * 0.064), x = W / 2 - Math.cos(a) * 190, y = 150 + Math.sin(a) * 6, s = 0.9 + Math.sin(a) * 0.2;
      rect(ctx, x - 13 * s, y - 2, 26 * s, 14 * s, "#141c26"); rect(ctx, x - 13 * s, y - 3, 26 * s, 2, "#2fd0ff"); rect(ctx, x - 9 * s, y + 2, 12 * s, 7 * s, "#0d3a48");
      for (let l = 0; l < 3; l++) rect(ctx, x - 8 * s, y + 3 + l * 2, 9 * s, 1, "#6fe8ff");
      rect(ctx, x - 6 * s, y - 10 * s, 10 * s, 8 * s, ["#c8bca8", "#8c8c8c", "#e0d8c8", "#6a6a6a"][k % 4]);
    }
    // the middle plinth: a round black drum with its amber rim and screen, the statue's hologram over it (as on the
    // genesis future-models branch): a hooded figure sat cross-legged with a laptop, seen from the side so the laptop shows, faceless, cyan scan-lined light, two halo rings
    const cx = W / 2;
    ctx.fillStyle = "rgba(255,170,40,0.35)"; ctx.beginPath(); ctx.ellipse(cx, 198, 60, 10, 0, 0, 7); ctx.fill();
    rect(ctx, cx - 48, 180, 96, 34, "#0e1218"); ctx.fillStyle = "#0e1218"; ctx.beginPath(); ctx.ellipse(cx, 214, 48, 7, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#1a2028"; ctx.beginPath(); ctx.ellipse(cx, 180, 48, 7, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "#ffa628"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(cx, 180, 48, 7, 0, 0, 7); ctx.stroke();
    ctx.strokeStyle = "rgba(120,240,255,0.9)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(cx, 178, 30, 4, 0, 0, 7); ctx.stroke();
    for (let k = 0; k < 9; k++) rect(ctx, cx - 44 + k * 11, 196, 6, 1.5, "rgba(255,166,40,0.55)"); // a plain amber light band, no text
    const glow = ctx.createRadialGradient(cx, 140, 4, cx, 140, 60); glow.addColorStop(0, "rgba(90,230,255,0.35)"); glow.addColorStop(1, "rgba(90,230,255,0)"); ctx.fillStyle = glow; ctx.fillRect(cx - 70, 80, 140, 110);
    const holo = canvas(W, H), h = holo.getContext("2d"), fig = (fill) => { h.fillStyle = fill;
      // seen from the side, three-quarter on: the figure faces right, sat cross-legged, hands on an open laptop
      h.beginPath(); h.ellipse(cx - 6, 104, 10, 12, 0.3, 0, 7); h.fill();                                      // hood
      h.beginPath(); h.moveTo(cx - 14, 110); h.quadraticCurveTo(cx - 24, 128, cx - 20, 152); h.lineTo(cx + 14, 152); h.quadraticCurveTo(cx + 10, 128, cx + 2, 114); h.fill(); // back and chest
      h.beginPath(); h.ellipse(cx + 2, 160, 28, 8, 0, 0, 7); h.fill();                                        // crossed legs
      h.save(); h.strokeStyle = fill; h.lineWidth = 6; h.lineCap = "round"; h.beginPath(); h.moveTo(cx, 122); h.lineTo(cx + 14, 140); h.stroke(); h.restore(); // arm to the keys
      h.beginPath(); h.moveTo(cx + 6, 146); h.lineTo(cx + 32, 146); h.lineTo(cx + 36, 142); h.lineTo(cx + 10, 142); h.fill(); // laptop base on the knees
      h.beginPath(); h.moveTo(cx + 14, 143); h.lineTo(cx + 35, 141); h.lineTo(cx + 40, 115); h.lineTo(cx + 19, 118); h.fill(); }; // its lid, open toward him
    fig("rgba(120,235,255,0.55)");
    h.globalCompositeOperation = "source-atop"; for (let y = 90; y < 172; y += 2) { h.fillStyle = y % 4 ? "rgba(210,250,255,0.35)" : "rgba(20,80,110,0.35)"; h.fillRect(0, y, W, 1); }
    for (let x = cx - 34; x < cx + 44; x += 4) { h.fillStyle = "rgba(220,255,255,0.18)"; h.fillRect(x, 90, 1, 82); }
    h.globalCompositeOperation = "source-over"; h.strokeStyle = "rgba(200,250,255,0.9)"; h.lineWidth = 0.8;
    h.beginPath(); h.ellipse(cx - 6, 104, 10, 12, 0.3, 0, 7); h.stroke();
    h.beginPath(); h.moveTo(cx + 14, 143); h.lineTo(cx + 35, 141); h.lineTo(cx + 40, 115); h.lineTo(cx + 19, 118); h.closePath(); h.stroke();
    h.beginPath(); h.moveTo(cx + 6, 146); h.lineTo(cx + 32, 146); h.lineTo(cx + 36, 142); h.lineTo(cx + 10, 142); h.closePath(); h.stroke();
    h.fillStyle = "rgba(230,255,255,0.75)"; h.beginPath(); h.moveTo(cx + 16, 140); h.lineTo(cx + 33, 138.5); h.lineTo(cx + 37.5, 117.5); h.lineTo(cx + 20.5, 120); h.fill(); // the lid's lit screen
    for (let l = 0; l < 5; l++) { h.fillStyle = "rgba(20,110,140,0.7)"; h.fillRect(cx + 20 + l * 0.8, 123 + l * 3.6, 10 - l, 1.2); }
    h.fillStyle = "rgba(4,20,30,0.55)"; h.beginPath(); h.ellipse(cx - 1, 106, 5, 7, 0.3, 0, 7); h.fill();   // the hood's empty dark, turned to the screen: no face
    ctx.save(); ctx.translate(cx, 168); ctx.scale(1.3, 1.3); ctx.translate(-cx, -168); ctx.drawImage(holo, 0, 0); ctx.restore();
    for (const [y, rx, a] of [[132, 50, 0.8], [168, 60, 0.6]]) { ctx.strokeStyle = `rgba(140,240,255,${a})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(cx, y, rx, 5, 0, 0, 7); ctx.stroke(); ctx.strokeStyle = `rgba(140,240,255,${a * 0.35})`; ctx.lineWidth = 4; ctx.stroke(); }
    // a slim visitor bar
    ctx.fillStyle = "rgba(10,14,24,0.8)"; ctx.fillRect(8, H - 22, 150, 14); ctx.font = "8px monospace"; ctx.fillStyle = "#cfe8ff"; ctx.fillText("WALK TO A PLINTH · E TO READ", 14, H - 12);
    return c;
  };

  const cloudHopperPlay = () => {
    const W = 400, H = 250, c = canvas(W, H), ctx = c.getContext("2d"), r = rng(88);
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#6fb6f2"); sky.addColorStop(0.55, "#ffe0b8"); sky.addColorStop(0.56, "#3a9ad8"); sky.addColorStop(1, "#1f6fb0"); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ell(ctx, 300, 120, 22, 22, "#fff2c8");
    for (let k = 0; k < 120; k++) rect(ctx, r() * W, 140 + r() * 110, 4 + r() * 8, 1, "rgba(255,255,255,0.35)");
    for (const [x, w] of [[40, 50], [330, 40], [190, 26]]) { ctx.fillStyle = "#4f9a4a"; ctx.beginPath(); ctx.moveTo(x - w, 140); ctx.quadraticCurveTo(x, 118, x + w, 140); ctx.fill(); rect(ctx, x - w, 139, 2 * w, 2, "#e6d8a8"); }
    const cloud = (x, y, s) => { for (const [dx, dy, rr] of [[-1, 0.2, 0.7], [0, -0.2, 0.9], [1, 0.2, 0.7], [0.5, 0.3, 0.6], [-0.5, 0.3, 0.6]]) ell(ctx, x + dx * 26 * s, y + dy * 20 * s, 30 * s * rr, 20 * s * rr, "#ffffff"); ell(ctx, x, y + 12 * s, 44 * s, 8 * s, "rgba(150,180,220,0.6)"); };
    [[210, 112, 0.25], [230, 124, 0.35], [175, 140, 0.5], [250, 166, 0.75], [140, 214, 1.15]].forEach(([x, y, s]) => cloud(x, y, s));
    // the Ooga, arms up mid-hop between clouds, a dotted arc
    ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.setLineDash([3, 4]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(150, 196); ctx.quadraticCurveTo(205, 110, 248, 150); ctx.stroke(); ctx.setLineDash([]);
    const ox = 200, oy = 150; rect(ctx, ox - 8, oy - 30, 16, 15, "#d9a47a"); rect(ctx, ox - 8, oy - 32, 16, 5, "#5a3a20"); rect(ctx, ox - 5, oy - 25, 3, 3, "#2a1a12"); rect(ctx, ox + 2, oy - 25, 3, 3, "#2a1a12");
    rect(ctx, ox - 9, oy - 15, 18, 16, "#d9a441"); rect(ctx, ox - 15, oy - 30, 5, 16, "#d9a47a"); rect(ctx, ox + 10, oy - 30, 5, 16, "#d9a47a"); rect(ctx, ox - 7, oy + 1, 5, 9, "#d9a47a"); rect(ctx, ox + 3, oy + 1, 5, 7, "#d9a47a");
    // HUD card, as in the game
    roundRect(ctx, 120, 8, 160, 52, 9, "rgba(19,42,64,0.92)", "rgba(120,190,230,0.6)");
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "bold 8px monospace"; ctx.fillStyle = "#8fd6ff"; ctx.fillText("CLOUD HOPPER · LEVEL 1", 200, 18);
    ctx.font = "bold 18px monospace"; ctx.fillStyle = "#ffffff"; ctx.fillText("00:24.61", 200, 34);
    ctx.font = "7px monospace"; ctx.fillStyle = "#e0ecf4"; ctx.fillText("Global best · Bitclank-Bill", 200, 50); ctx.textAlign = "left";
    return c;
  };

  const codeEditor = () => {
    const W = 400, H = 250, c = canvas(W, H), ctx = c.getContext("2d");
    rect(ctx, 0, 0, W, H, "#1b1e26"); rect(ctx, 0, 0, W, 18, "#14161c"); rect(ctx, 0, 18, 26, H - 18, "#171a21"); rect(ctx, 0, 18, 4, H, "#14161c");
    roundRect(ctx, 30, 2, 120, 16, 4, "#1b1e26"); ctx.font = "9px monospace"; ctx.fillStyle = "#e8c06a"; ctx.textBaseline = "middle"; ctx.fillText("headquarters-den.js", 38, 10);
    ctx.fillStyle = "#6b7280"; ctx.fillText("den-shell.js", 162, 10);
    const K = "#c792ea", S = "#c3e88d", N = "#f78c6c", F = "#82aaff", C = "#5c6773", T = "#d6deeb";
    const lines = [
      [[C, "// the fruit bowl: sea-green glass, a cobalt lip"]],
      [[K, "const "], [T, "fruit = ["], [S, "\"mango\""], [T, ", "], [S, "\"dragonfruit\""], [T, ", "], [S, "\"pineapple\""], [T, ","]],
      [[T, "  "], [S, "\"starfruit\""], [T, ", "], [S, "\"papaya\""], [T, "];"]],
      [[K, "for "], [T, "("], [K, "const "], [T, "f "], [K, "of "], [T, "fruit) "], [F, "heap"], [T, "(bowl, f);"]],
      [],
      [[C, "// the desk's middle screen: live Cloud Hopper times"]],
      [[K, "const "], [T, "boards = ["], [N, "1"], [T, ", "], [N, "2"], [T, ", "], [N, "3"], [T, ", "], [N, "4"], [T, "]"]],
      [[T, "  ."], [F, "map"], [T, "((n) => "], [S, "`cloud-hopper-l${n}`"], [T, ");"]],
      [[F, "watchScores"], [T, "(boards, "], [F, "repaint"], [T, ");"]],
      [],
      [[C, "// the poster swings up; the miner blinks NEW BLOCK"]],
      [[T, "poster.rotation.z = open ? -"], [N, "1.9"], [T, " : "], [N, "0"], [T, ";"]],
      [[K, "if "], [T, "(block) miner."], [F, "show"], [T, "("], [S, "\"NEW BLOCK\""], [T, ");"]],
    ];
    ctx.font = "9.5px monospace";
    lines.forEach((parts, i) => { const y = 30 + i * 15; ctx.fillStyle = "#4b5263"; ctx.textAlign = "right"; ctx.fillText(String(i + 41), 21, y); ctx.textAlign = "left"; let x = 32; for (const [col, t] of parts) { ctx.fillStyle = col; ctx.fillText(t, x, y); x += ctx.measureText(t).width; } });
    rect(ctx, 32 + 0, 30 + 8 * 15 - 6, 1.5, 12, "#ffcc66");
    rect(ctx, 0, H - 14, W, 14, "#2a6fb0"); ctx.fillStyle = "#e8f2ff"; ctx.font = "8px monospace"; ctx.fillText("hq-den   Ln 49, Col 1   JavaScript", 8, H - 7);
    return c;
  };



  // The middle screen's live board: the four Cloud Hopper boards (`cloud-hopper-l1`..`l4`) through the page's own
  // `BL.highscores` (its same-origin GET and live pushes), watched only while the room is in view (`liveBoard(viewed)`,
  // called by the scene each frame, and with false when the island is left; `watching` says whether it is). The canvas is
  // repainted only when what it shows changes; offline it keeps the last good board and greys its tag.
  const BOARD = { canvas: null, surface: null, rows: [null, null, null, null], status: ["loading", "loading", "loading", "loading"], shown: "", off: [] };
  // `rows[k]` is level k+1's fastest runs ([{ username, score }], score in ms) or null before the first read; `live`
    // false greys the tag and says the board shown is the last good one.
    const paintBoard = (c, rows, live) => {
    const W = c.width, H = c.height, ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0d1a2a"); g.addColorStop(1, "#08101a"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < 6; k++) { ctx.fillStyle = "rgba(160,210,255,0.05)"; ctx.beginPath(); ctx.ellipse(60 + k * 80, 250 - (k % 2) * 14, 60, 18, 0, 0, 7); ctx.fill(); }
    ctx.textBaseline = "middle"; ctx.font = "bold 13px monospace"; ctx.fillStyle = "#8fd6ff"; ctx.fillText("CLOUD HOPPER · TOP TIMES", 16, 20);
    roundRect(ctx, W - 74, 10, 60, 20, 10, live ? "#3a0e12" : "#1c2228", live ? "#ff4a4a" : "#6a7480"); ctx.fillStyle = live ? "#ff4a4a" : "#6a7480"; ctx.beginPath(); ctx.arc(W - 62, 20, 4, 0, 7); ctx.fill(); ctx.font = "bold 11px monospace"; ctx.fillStyle = live ? "#ffd6d6" : "#aab4be"; ctx.fillText("LIVE", W - 52, 21);
    const LV = [["LEVEL 1", "Floating Isles", "#7fd0ff"], ["LEVEL 2", "Amber Spires", "#ffb45a"], ["LEVEL 3", "Aurora Heights", "#7dffb0"], ["LEVEL 4", "Thunderhead", "#c8a8ff"]];
    LV.forEach(([lv, name, accent], i) => {
      const x = 12 + (i % 2) * 232, y = 38 + Math.floor(i / 2) * 112, w = 224, h = 104;
      roundRect(ctx, x, y, w, h, 10, "#132a40", "rgba(120,190,230,0.45)");
      ctx.fillStyle = accent; ctx.fillRect(x + 10, y + 10, 3, 18);
      ctx.font = "bold 9px monospace"; ctx.fillStyle = accent; ctx.fillText(lv, x + 18, y + 14);
      ctx.font = "bold 12px sans-serif"; ctx.fillStyle = "#f2f6fa"; ctx.fillText(name, x + 18, y + 27);
      [0, 1, 2].forEach((r) => {
        const run = rows[i] && rows[i][r], top = r === 0, rk = String(r + 1), who = run ? run.username : "· · · · · ·", time = run ? clock(run.score) : "--:--.--";
        const ry = y + 46 + r * 19;
        if (top) { roundRect(ctx, x + 6, ry - 9, w - 12, 18, 5, "rgba(255,196,60,0.16)", "rgba(255,196,60,0.6)"); }
        ctx.font = "bold 11px monospace"; ctx.fillStyle = top ? "#ffcf4a" : "#6f8aa0"; ctx.fillText(rk, x + 14, ry);
        if (top) { ctx.fillStyle = "#ffcf4a"; ctx.beginPath(); ctx.moveTo(x + 26, ry + 4); ctx.lineTo(x + 26, ry - 3); ctx.lineTo(x + 29, ry); ctx.lineTo(x + 32, ry - 5); ctx.lineTo(x + 35, ry); ctx.lineTo(x + 38, ry - 3); ctx.lineTo(x + 38, ry + 4); ctx.fill(); }
        ctx.font = top ? "bold 11px monospace" : "11px monospace"; ctx.fillStyle = top ? "#ffffff" : "#5d7488"; ctx.fillText(who, x + 44, ry);
        ctx.font = "bold 11px monospace"; ctx.fillStyle = top ? "#bfe8ff" : "#4d6274"; ctx.textAlign = "right"; ctx.fillText(time, x + w - 12, ry); ctx.textAlign = "left";
      });
    });
    ctx.font = "9px monospace"; ctx.fillStyle = "#6f8aa0"; ctx.fillText(live ? "live from the island's high scores · updates when a run lands" : "offline · showing the last board read", 16, H - 8);
    return c;
  };
  const topRuns = (data) => (data.runs || Object.entries(data.highscores || {}).map(([username, score]) => ({ username, score, achieved: data.achieved?.[username] || 0 }))
    .sort((a, b) => a.score - b.score || a.achieved - b.achieved || a.username.localeCompare(b.username))).slice(0, 3).map(({ username, score }) => ({ username, score }));
  const repaintBoard = () => {
    const live = BOARD.status.every((s) => s === "ready" || s === "loading"), shown = JSON.stringify([BOARD.rows, live]);
    if (!BOARD.surface || shown === BOARD.shown) return;
    BOARD.shown = shown;
    paintBoard(BOARD.canvas, BOARD.rows, live);
    BOARD.surface.version++;
  };
  const liveBoard = (viewed) => {
    if (viewed && !BOARD.off.length && BOARD.surface && BL.highscores) {
      for (let k = 0; k < 4; k++) BOARD.off.push(BL.highscores.watch(`cloud-hopper-l${k + 1}`,
        (data) => { if (data) { BOARD.rows[k] = topRuns(data); repaintBoard(); } },
        (status) => { BOARD.status[k] = status; repaintBoard(); }));
    } else if (!viewed && BOARD.off.length) for (const off of BOARD.off.splice(0)) off();
  };
  const textPicture = (words, w, h, ink, back) => {
    const pic = picture(w, h);
    pic.rect(0, 0, w - 1, h - 1, back);
    pic.text(words, Math.round((w - pic.textWidth(words)) / 2), Math.round((h - 5) / 2), ink);
    return pic;
  };

  // ---------- forms ----------
  const rgb = (c) => typeof c === "string" ? hexToRgb(c) : c;
  // A colour `k` of the way from one to another, as a face takes it.
  const tint = (a, b, k) => { const p = rgb(a), q = rgb(b); return [Math.round(p[0] + (q[0] - p[0]) * k), Math.round(p[1] + (q[1] - p[1]) * k), Math.round(p[2] + (q[2] - p[2]) * k)]; };
  // The same odd number for the same two whole numbers, 0 to 1: a fleck's shade, a pebble's lean.
  const speck = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  // A part turned about y from a profile of [radius, height], read up its outside and down its inside. `ink(t, a)`
  // colours the band `t` of the way along the profile at angle `a` round it, so a fruit can blush on one side;
  // `warp(a, t)` scales the radius there, for what is not quite round (a husk, a rock, a marigold).
  const turned = (profile, segments, ink, { emissive = 0, warp = null } = {}) => {
    const geo = geometry(), n = profile.length - 1;
    const rings = profile.map(([r, y], p) => {
      const ring = [];
      for (let s = 0; s < segments; s++) {
        const a = s / segments * TAU, rr = warp ? r * warp(a, p / n) : r;
        ring.push(pushVert(geo, Math.cos(a) * rr, y, Math.sin(a) * rr));
      }
      return ring;
    });
    for (let p = 0; p < n; p++) for (let s = 0; s < segments; s++) {
      const s2 = (s + 1) % segments;
      face(geo, [rings[p][s], rings[p + 1][s], rings[p + 1][s2], rings[p][s2]], rgb(typeof ink === "function" ? ink((p + 0.5) / n, (s + 0.5) / segments * TAU) : ink), { emissive });
    }
    return geo;
  };
  // A ball, `squash` its height against its width.
  const ball = (r, ink, segments = 8, bands = 4, squash = 1, opts) =>
    turned(Array.from({ length: bands + 1 }, (_, k) => [Math.sin(k / bands * Math.PI) * r, -Math.cos(k / bands * Math.PI) * r * squash]), segments, ink, opts);
  const stretched = (geo, sx, sy, sz) => {
    const v = geo.verts;
    for (let i = 0; i < v.length; i += 3) { v[i] *= sx; v[i + 1] *= sy; v[i + 2] *= sz; }
    return geo;
  };
  // A part built round its own origin, tipped (`pitch` leans its top toward +z, `roll` toward -x), turned and stood
  // in the room.
  const set = (geo, x, y, z, yaw = 0, pitch = 0, roll = 0) => {
    if (pitch) turnedX(geo, pitch);
    if (roll) turnedZ(geo, roll);
    if (yaw) turnedY(geo, yaw);
    return moved(geo, out(x), y, z);
  };
  // A box from its two corners, in the room's frame; `slab` the same with its edges chamfered, like planed timber.
  const block = (x0, y0, z0, x1, y1, z1, color, emissive = 0) => box({ w: x1 - x0, h: y1 - y0, d: z1 - z0, color, emissive, offset: { x: out((x0 + x1) / 2), y: (y0 + y1) / 2, z: (z0 + z1) / 2 } });
  const slab = (x0, y0, z0, x1, y1, z1, color, bevel) => bevelBox({ w: x1 - x0, h: y1 - y0, d: z1 - z0, color, bevel, offset: { x: out((x0 + x1) / 2), y: (y0 + y1) / 2, z: (z0 + z1) / 2 } });
  const swap = (x0, y0, z0, x1, y1, z1, color, emissive = 0) => block(Math.min(SWAP * x0, SWAP * x1), y0, z0, Math.max(SWAP * x0, SWAP * x1), y1, z1, color, emissive);
  const swapSlab = (x0, y0, z0, x1, y1, z1, color, bevel) => slab(Math.min(SWAP * x0, SWAP * x1), y0, z0, Math.max(SWAP * x0, SWAP * x1), y1, z1, color, bevel);
  // A moving part's own geometry, mirrored to face the room from the poster's wall (+x on the right wall).
  const facing = (x0, y0, z0, x1, y1, z1, color, emissive = 0) => box({ w: x1 - x0, h: y1 - y0, d: z1 - z0, color, emissive, offset: { x: SWAP * (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 } });
  // The lantern lights the room when the sun does not: every face keeps at least this much of its own colour in
  // the dark.
  const LAMP = 0.24;
  const lamplit = (geo) => {
    for (const f of geo.faces) if (f.emissive < LAMP) f.emissive = LAMP;
    return geo;
  };
  // What the room's builders fill: `solid` (collides, casts), `deco` and `fine` (the small things, shown only from
  // near), each with `round` parts shaded smooth and `flat` ones that keep their facets; `glow`, lit faces; `glass`;
  // `canvases`, painted planes the scene stands on their own nodes ({ geometry, at, yaw, tilt }: turned `yaw` about y,
  // then leant back `tilt` about the plane's own x).
  const groups = () => ({ solid: { round: [], flat: [] }, deco: { round: [], flat: [] }, fine: { round: [], flat: [] }, glow: [], glass: { round: [], flat: [] }, canvases: [] });
  const WOOD = "#8a5a32", WOOD_LIGHT = "#a8703e", WOOD_DARK = "#5c3a1e", WALNUT = "#6b4a2b", IRON = "#2c2e33", PLASTIC = "#1c1d21", BRASS = "#c79a3e";
  // The carved walls step on the island's quarter-metre grid: the left wall's face lies 2.39 to 2.64 out, the right
  // wall's 2.38 to 2.65, so what hangs on them stands on the nearest face and what stands against them clears it.
  const WALL_LEFT = 2.33;
  const DESK = { x0: -2.4, x1: -1.65, z0: 0.1, z1: 1.9, top: 0.74 };
  const MONITORS = [0.42, 1.0, 1.58];
  const LAPTOPS = [0.5, 1.5];
  const STOOLS = [0.5, 1.5];
  const FRUIT = { x: -1.88, z: 1.0 }, CANDY = { x: -1.86, z: 0.2 };
  const TANK = { x0: 1.45, x1: 2.25, z0: -1.95, z1: -1.45, stand: 0.55, tank: 0.42 };
  const HOLE = { z0: -1.35, z1: -0.65, y0: 0.925, y1: 1.775, front: -2.05, back: -2.37 };
  const SURROUND = { z0: -1.58, z1: -0.42, y0: 0, y1: 2.18 };

  // The desk: a top of five walnut planks on turned legs, a drawer with brass pulls, three screens on round feet (the
  // outer two toed in), two open laptops, a mug, and two round stools on splayed legs.
  const desk = (G, art) => {
    const { x0, x1, z0, z1, top } = DESK, planks = 5, wide = (x1 - x0) / planks, under = top - 0.045;
    for (let k = 0; k < planks; k++) G.solid.flat.push(slab(x0 + k * wide, under, z0, x0 + (k + 1) * wide, top, z1, k % 2 ? WALNUT : "#775334", 0.007));
    G.solid.flat.push(block(x0 + 0.05, top - 0.125, z0 + 0.05, x1 - 0.05, under, z0 + 0.075, WOOD_DARK), block(x0 + 0.05, top - 0.125, z1 - 0.075, x1 - 0.05, under, z1 - 0.05, WOOD_DARK),
      block(x0 + 0.05, top - 0.125, z0 + 0.075, x0 + 0.075, under, z1 - 0.075, WOOD_DARK), block(x1 - 0.075, top - 0.125, z0 + 0.075, x1 - 0.05, under, z1 - 0.075, WOOD_DARK),
      slab(x1 - 0.054, top - 0.118, 0.62, x1 - 0.04, top - 0.052, 1.38, WOOD, 0.004));
    for (const z of [0.84, 1.16]) G.deco.round.push(set(ball(0.012, BRASS), x1 - 0.034, top - 0.085, z));
    const LEG = [[0.017, 0], [0.021, 0.015], [0.019, 0.05], [0.024, 0.3], [0.031, 0.5], [0.029, 0.55], [0.036, 0.57], [0.036, 0.6], [0.03, 0.615], [0.034, under]];
    for (const x of [x0 + 0.065, x1 - 0.065]) for (const z of [z0 + 0.065, z1 - 0.065]) G.solid.round.push(set(turned(LEG, 8, (t) => t > 0.55 && t < 0.8 ? WOOD : WOOD_DARK), x, 0, z));
    // One picture a screen, as Billy asked: Block Frenzy on the left, the live Cloud Hopper board in the middle, the
    // Genesis Museum on the right (sat at the desk, the left is +z).
    const shows = [art.museum, BOARD.canvas, art.frenzy];
    MONITORS.forEach((z, k) => {
      const at = (geo) => set(geo, -2.25 + Math.abs(k - 1) * 0.04, 1.135, z, (k - 1) * 0.2);
      G.deco.flat.push(at(bevelBox({ w: 0.028, h: 0.35, d: 0.56, color: PLASTIC, bevel: 0.006 })), at(bevelBox({ w: 0.03, h: 0.2, d: 0.3, color: "#26282e", bevel: 0.01, offset: { x: -0.026 } })),
        at(box({ w: 0.03, h: 0.05, d: 0.05, color: IRON, offset: { x: -0.05, y: -0.06 } })));
      G.deco.round.push(at(moved(turned([[0.013, -0.395], [0.013, -0.05]], 8, IRON), -0.058, 0, 0)),
        at(moved(turned([[0, -0.395], [0.085, -0.395], [0.09, -0.391], [0.086, -0.386], [0.03, -0.379], [0.013, -0.375]], 14, (t) => t > 0.4 ? "#3a3d44" : IRON), -0.058, 0, 0)));
      const yaw = (k - 1) * 0.2, screen = canvasPlane(shows[k], 0.52, 0.31, { glow: 1 });
      if (shows[k] === BOARD.canvas) BOARD.surface = screen.imageSurface;
      G.canvases.push({ geometry: screen, at: { x: out(-2.25 + Math.abs(k - 1) * 0.04) + 0.0155 * Math.cos(yaw), y: 1.135, z: z - 0.0155 * Math.sin(yaw) }, yaw: Math.PI / 2 + yaw });
      G.glow.push(at(box({ w: 0.002, h: 0.005, d: 0.012, color: "#5dff9e", emissive: 1, offset: { x: 0.0145, y: -0.166, z: -0.245 } })));
    });
    // The keys of a laptop, and its pad: dark on the bare metal.
    const keys = picture(38, 26);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 12; c++) if (r < 4 || c < 3 || c > 8) keys.rect(1 + c * 3, 2 + r * 2, 2 + c * 3, 2 + r * 2, "#2a2c31");
    keys.rect(10, 10, 26, 10, "#2a2c31");
    keys.rect(13, 14, 24, 22, "#9a9fa8");
    LAPTOPS.forEach((z, k) => {
      const at = (geo) => set(geo, -2.045, top, z, k ? -0.14 : 0.12), lid = (geo) => at(moved(turnedZ(geo, 0.24), 0, 0.012, 0));
      G.deco.flat.push(at(bevelBox({ w: 0.215, h: 0.012, d: 0.32, color: "#b4b9c2", bevel: 0.003, offset: { x: 0.1075, y: 0.006 } })),
        lid(bevelBox({ w: 0.008, h: 0.205, d: 0.32, color: "#b4b9c2", bevel: 0.003, offset: { y: 0.1025 } })), lid(box({ w: 0.001, h: 0.2, d: 0.314, color: "#101114", offset: { x: 0.0042, y: 0.103 } })));
      G.fine.flat.push(at(paint(keys, [0.004, 0.0125, 0.152], [0, 0, -0.008], [0.008, 0, 0])));
      // Cloud Hopper in play on the left laptop (+z), a code editor on the den's own builder on the right.
      const lit = canvasPlane(k ? art.play : art.code, 0.3, 0.19, { y0: 0.008, glow: 1 });
      lit.verts.forEach((v, i) => { if (i % 3 === 2) lit.verts[i] = 0.0052; });
      G.canvases.push({ geometry: lit, at: { x: out(-2.045), y: top + 0.012, z }, yaw: Math.PI / 2 + (k ? -0.14 : 0.12), tilt: 0.24 });
    });
    // A glazed mug of coffee by the far laptop, its handle to the room.
    const MUG = [[0, 0], [0.033, 0], [0.037, 0.004], [0.04, 0.03], [0.04, 0.046], [0.04, 0.088], [0.038, 0.092], [0.0345, 0.088], [0.0335, 0.074], [0, 0.074]];
    G.fine.round.push(set(turned(MUG, 12, (t) => t > 0.89 ? "#3a2416" : t > 0.6 ? "#f3ead2" : t > 0.34 && t < 0.44 ? "#f28a1e" : "#167a6b"), -1.76, top, 1.76),
      set(tube({ path: (t) => ({ x: 0.04 + 0.024 * Math.cos((t - 0.5) * Math.PI), y: 0.047 + 0.027 * Math.sin((t - 0.5) * Math.PI), z: 0 }), radius: () => 0.006, rings: 6, segments: 5, colorFn: () => "#167a6b" }), -1.76, top, 1.76, 0.5));
    const SEAT = [[0, 0.43], [0.15, 0.43], [0.178, 0.438], [0.186, 0.455], [0.18, 0.47], [0.15, 0.48], [0, 0.484]];
    for (const z of STOOLS) {
      G.solid.round.push(set(turned(SEAT, 14, (t) => t < 0.3 ? WOOD_DARK : t < 0.72 ? "#b8621e" : "#d98a2e"), -1.3, 0, z), set(torus(0.142, 0.007, WOOD_DARK, 0, 12, 4), -1.3, 0.17, z));
      for (let k = 0; k < 3; k++) {
        const a = k * TAU / 3 + z;
        G.solid.round.push(set(turned([[0.013, -0.435], [0.016, -0.41], [0.021, 0]], 6, WOOD_LIGHT), -1.3 + 0.09 * Math.cos(a), 0.435, z - 0.09 * Math.sin(a), a, 0, 0.2));
      }
    }
  };
  // The bowls, both blown glass: a wide one of Billy's five fruits (mango, pineapple, starfruit, and a dragon fruit and
  // a papaya cut open) and a footed dish of sea-glass candy. Glass has no bend to it here, so what it would do is drawn: a bright
  // rolled rim and foot, the candy's colours pooled in the dish's foot, and a patch of light thrown on the desk.
  const bowls = (G) => {
    const top = DESK.top, rand = mulberry32(433);
    const WIDE = [[0, 0], [0.06, 0], [0.066, 0.004], [0.064, 0.012], [0.052, 0.017], [0.082, 0.032], [0.12, 0.056], [0.143, 0.079], [0.15, 0.092], [0.147, 0.096],
      [0.142, 0.091], [0.133, 0.077], [0.108, 0.055], [0.072, 0.035], [0.038, 0.025], [0, 0.023]];
    G.glass.round.push(set(turned(WIDE, 24, (t) => t < 0.3 ? "#9fd8c8" : "#c8efe2"), FRUIT.x, top, FRUIT.z));
    G.fine.round.push(set(torus(0.1485, 0.003, "#e9fbf4", 0.5, 24, 4), FRUIT.x, top + 0.0945, FRUIT.z), set(torus(0.063, 0.003, "#d6f3ea", 0.4, 20, 4), FRUIT.x, top + 0.006, FRUIT.z));
    const fruit = (round, flat, dx, y, dz, yaw, pitch = Math.PI / 2, roll = 0) => {
      for (const g of round) G.fine.round.push(set(g, FRUIT.x + dx, top + y, FRUIT.z + dz, yaw, pitch, roll));
      for (const g of flat) G.fine.flat.push(set(g, FRUIT.x + dx, top + y, FRUIT.z + dz, yaw, pitch, roll));
    };
    // Billy's five: a mango, a small pineapple under its crown, a dragon fruit and a papaya each cut in half and laid
    // cut side up, and a starfruit, with a star sliced off it lying on the desk. A half is the turned fruit with its
    // near side drawn in to the axis (`warp` 0 there), so its cut is one flat face; seeds sit on that face.
    const MANGO = [[0, -0.052], [0.018, -0.046], [0.031, -0.03], [0.037, -0.008], [0.036, 0.014], [0.029, 0.034], [0.017, 0.047], [0, 0.052]];
    const mango = (turn) => [stretched(turned(MANGO, 10, (t, a) => tint(tint("#f6b23a", "#e8432e", Math.max(0, Math.min(1, 0.45 + 0.75 * Math.cos(a - turn))) * (0.3 + 0.7 * t)), "#93b03c", t > 0.8 ? 0.5 : 0)), 1, 1, 0.84),
      moved(ball(0.005, "#4a3216", 6, 3), 0, 0.052, 0)];
    const half = (profile, segments, skin, flesh) => turned(profile, segments, (t, a) => Math.cos(a) > -0.05 ? flesh(t) : skin(t, a), { warp: (a) => Math.cos(a) > 0.01 ? 0 : 1 });
    // Seeds on a half's cut, inside `rx` of the axis and between heights y0 and y1, a hair proud of the face (+x).
    const seeds = (n, rx, y0, y1, color, size, seed) => {
      const r = mulberry32(seed), list = [];
      for (let k = 0; k < n; k++) { const v = r(), z = (r() * 2 - 1) * rx * Math.sin(Math.PI * Math.min(1, Math.max(0, v))); list.push(box({ w: 0.0012, h: size, d: size, color, offset: { x: 0.0008, y: y0 + (y1 - y0) * v, z } })); }
      return list;
    };
    fruit(mango(0.5), [], 0.0, 0.07, 0.072, 1.3);
    // The pineapple, stood at the back and leant on the glass: rows of eyes, and a crown of stiff blue-green leaves.
    const PINE = [[0, 0], [0.024, 0.004], [0.034, 0.02], [0.038, 0.045], [0.036, 0.07], [0.029, 0.09], [0.018, 0.1], [0, 0.104]];
    const crown = [];
    for (let k = 0; k < 13; k++) {
      const a = k * 2.4, up = k < 5 ? 0.07 : 0.045 + (k % 3) * 0.008, lean = k < 5 ? 0.012 : 0.032;
      crown.push(tube({ path: (t) => ({ x: Math.cos(a) * lean * t * t * 1.4, y: 0.1 + up * t, z: Math.sin(a) * lean * t * t * 1.4 }), radius: (t) => 0.0045 * (1 - t * 0.85), rings: 4, segments: 4, colorFn: (t) => k % 2 ? "#4f8a5a" : "#6aa86a" }));
    }
    fruit([turned(PINE.flatMap(([r, y], i) => i ? [[(r + PINE[i - 1][0]) / 2, (y + PINE[i - 1][1]) / 2], [r, y]] : [[r, y]]), 16, (t, a) => { const row = Math.floor(t * 14), col = Math.floor(a / TAU * 16); return (row + col) % 2 ? tint("#d09a26", "#ecbc44", speck(row, col)) : tint("#b07a22", "#94621c", speck(col, row)); }), ...crown], [], -0.07, 0.03, 0.02, 0.4, 0, 0.22);
    // The starfruit on its side at the back: five waxy ridges, yellow going green at their edges.
    const STAR = [[0, -0.058], [0.016, -0.05], [0.026, -0.03], [0.03, 0], [0.026, 0.03], [0.016, 0.05], [0, 0.058]];
    const star = (a) => 0.6 + 0.4 * Math.abs(Math.cos(a * 2.5)) ** 1.5;
    fruit([turned(STAR, 20, (t, a) => star(a) > 0.92 ? "#a8c43a" : "#f2d23a", { warp: star })], [], -0.025, 0.078, -0.085, 0.3);
    // The dragon fruit, halved: magenta skin with green-tipped scales, white flesh speckled with black seeds.
    const DRAGON = [[0, -0.047], [0.02, -0.042], [0.033, -0.028], [0.038, -0.006], [0.036, 0.016], [0.028, 0.034], [0.015, 0.045], [0, 0.048]];
    const scales = [];
    for (let k = 0; k < 10; k++) {
      const y = -0.032 + (k % 5) * 0.016, a = Math.PI * (0.62 + (k % 4) * 0.25 + (k > 4 ? 0.12 : 0)), r = 0.036 * Math.cos(y / 0.05);
      const leaf = (len, color, from) => moved(turnedY(turnedZ(box({ w: len, h: 0.003, d: 0.009, color, offset: { x: from + len / 2 } }), 0.5), -a), Math.cos(a) * r, y, Math.sin(a) * r);
      scales.push(leaf(0.012, "#e2337a", 0), leaf(0.008, "#8ac43a", 0.011));
    }
    fruit([half(DRAGON, 14, () => "#e2337a", (t) => t > 0.92 || t < 0.08 ? "#f6c8dc" : "#f7f4ee")], [...scales, ...seeds(46, 0.028, -0.036, 0.036, "#141010", 0.0022, 7)], 0.066, 0.084, 0.03, 0.4, Math.PI / 2, 1.35);
    // The papaya, halved: yellow-green skin, deep orange flesh round a hollow of glossy black seeds.
    const PAPAYA = [[0, -0.066], [0.016, -0.06], [0.025, -0.044], [0.03, -0.02], [0.034, 0.008], [0.036, 0.03], [0.031, 0.05], [0.018, 0.063], [0, 0.068]];
    const hollow = box({ w: 0.0012, h: 0.07, d: 0.026, color: "#c0502a", offset: { x: 0.0006, y: 0.012 } }), pips = [];
    for (let k = 0; k < 18; k++) { const r = mulberry32(21 + k); pips.push(moved(ball(0.0034, "#151110", 6, 3), 0.002, -0.016 + r() * 0.056, (r() - 0.5) * 0.02)); }
    fruit([half(PAPAYA, 14, (t) => t < 0.15 ? "#8a9a3a" : "#a8b83a", (t) => t > 0.9 || t < 0.1 ? "#ffb36a" : "#f47a2a"), ...pips], [hollow], 0.058, 0.07, -0.05, -0.5, Math.PI / 2, 1.35);
    // A star sliced off the fruit, lying on the desk beside the bowl.
    const slice = turned([[0, 0], [0.03, 0], [0.03, 0.007], [0, 0.007]], 20, (t) => t > 0.66 ? "#fff3a0" : t > 0.33 ? "#d8d04a" : "#f2d23a", { warp: star });
    G.fine.round.push(set(slice, FRUIT.x + 0.15, top, FRUIT.z + 0.19, 0.4));
    for (let k = 0; k < 5; k++) G.fine.round.push(set(ball(0.0022, "#8a5a2a", 5, 2, 0.6), FRUIT.x + 0.15 + Math.cos(k * TAU / 5 + 0.3) * 0.007, top + 0.0072, FRUIT.z + 0.19 + Math.sin(k * TAU / 5 + 0.3) * 0.007));

    const DISH = [[0, 0], [0.044, 0], [0.048, 0.004], [0.046, 0.009], [0.02, 0.014], [0.011, 0.022], [0.01, 0.036], [0.016, 0.046], [0.034, 0.054], [0.062, 0.068], [0.079, 0.09], [0.085, 0.114], [0.083, 0.118],
      [0.0795, 0.113], [0.073, 0.091], [0.056, 0.073], [0.03, 0.062], [0, 0.06]];
    G.glass.round.push(set(turned(DISH, 20, (t) => t < 0.45 ? "#a9dfe6" : "#d2f1f1"), CANDY.x, top, CANDY.z));
    G.fine.round.push(set(torus(0.084, 0.0026, "#effcfb", 0.5, 20, 4), CANDY.x, top + 0.117, CANDY.z), set(torus(0.046, 0.0026, "#dff6f5", 0.4, 16, 4), CANDY.x, top + 0.006, CANDY.z),
      set(ball(0.007, "#f4fffd", 6, 3, 1.6, { emissive: 0.5 }), CANDY.x, top + 0.03, CANDY.z));
    const SEA = ["#9fe3d6", "#6fc7d9", "#3f8fd0", "#bfe8c4", "#f4f1e4", "#e9b872", "#7fd0b0", "#c9b6e6", "#f2a6b8", "#5fb6a0"];
    const candy = (k, x, y, z) => G.fine.round.push(set(stretched(ball(0.0105 + rand() * 0.004, (t) => tint(SEA[k % SEA.length], "#ffffff", t > 0.5 ? 0.38 : 0.08), 8, 4, 0.62, { emissive: 0.2 }), 1.25, 1, 1),
      x, y, z, rand() * TAU, (rand() - 0.5) * 0.9, (rand() - 0.5) * 0.9));
    for (let k = 0; k < 30; k++) {
      const layer = k < 8 ? 0 : k < 18 ? 1 : k < 26 ? 2 : 3, reach = [0.036, 0.054, 0.05, 0.022][layer] * Math.sqrt(0.12 + 0.88 * rand()), a = k * 2.399;
      candy(k, CANDY.x + Math.cos(a) * reach, top + [0.068, 0.08, 0.093, 0.105][layer], CANDY.z + Math.sin(a) * reach);
    }
    candy(2, CANDY.x + 0.115, top + 0.007, CANDY.z + 0.06); candy(5, CANDY.x + 0.13, top + 0.007, CANDY.z + 0.005); candy(8, CANDY.x + 0.095, top + 0.007, CANDY.z - 0.055);
    // The candy's colours, pooled and pale in the dish's foot, and the light both bowls throw on the desk.
    G.fine.round.push(set(turned([[0.043, 0.0012], [0, 0.0012]], 16, (t, a) => tint(SEA[Math.floor(a / TAU * 16) % SEA.length], "#ffffff", 0.55), { emissive: 0.3 }), CANDY.x, top, CANDY.z));
    for (const [c, r, dx, dz] of [[CANDY, 0.04, 0.07, 0.03], [FRUIT, 0.06, 0.1, 0.04]])
      G.glass.round.push(set(stretched(turned([[r, 0.0015], [r * 0.5, 0.0015], [0, 0.0015]], 12, (t) => t > 0.5 ? "#f0d49a" : "#d8b878", { emissive: 0.5 }), 1, 1, 0.55), c.x + dx, top, c.z + dz, 0.4));
  };
  // The tank, empty: a cabinet with two doors, a rimmed glass box of shallow water over sand and pebbles, a basking
  // rock under a clamp lamp, and water grass. The turtle lives elsewhere.
  const tank = (G) => {
    const { x0, x1, z0, z1, stand, tank: h } = TANK, cz = (z0 + z1) / 2, b = stand, rand = mulberry32(73);
    G.solid.flat.push(swap(x0 + 0.03, 0, z0 + 0.03, x1 - 0.03, 0.04, z1 - 0.03, "#2a1a0e"), swapSlab(x0, 0.04, z0, x1, stand - 0.03, z1, WOOD_DARK, 0.008), swapSlab(x0 - 0.015, stand - 0.03, z0 - 0.015, x1 + 0.015, stand, z1 + 0.015, WOOD_LIGHT, 0.008));
    const mid = (x0 + x1) / 2;
    for (const [xa, xb] of [[x0 + 0.03, mid - 0.008], [mid + 0.008, x1 - 0.03]]) G.deco.flat.push(swapSlab(xa, 0.09, z1 - 0.004, xb, stand - 0.07, z1 + 0.008, WOOD, 0.005));
    for (const x of [mid - 0.035, mid + 0.035]) G.deco.round.push(set(ball(0.011, BRASS), SWAP * x, 0.3, z1 + 0.014));
    const ix0 = x0 + 0.02, ix1 = x1 - 0.02, iz0 = z0 + 0.02, iz1 = z1 - 0.02, R = 0.011;
    for (const [y0, y1] of [[b, b + 0.028], [b + h - 0.018, b + h]])
      G.deco.flat.push(swap(ix0 - R, y0, iz0 - R, ix1 + R, y1, iz0 + R, PLASTIC), swap(ix0 - R, y0, iz1 - R, ix1 + R, y1, iz1 + R, PLASTIC), swap(ix0 - R, y0, iz0 + R, ix0 + R, y1, iz1 - R, PLASTIC), swap(ix1 - R, y0, iz0 + R, ix1 + R, y1, iz1 - R, PLASTIC));
    G.deco.flat.push(swap(ix0 + R, b, iz0 + R, ix1 - R, b + 0.045, iz1 - R, "#d8c79c"));
    const GRAVEL = ["#c9b48a", "#a8936a", "#e9dcb8", "#8a7a5a", "#b9a47c"];
    for (let k = 0; k < 22; k++) {
      const x = ix0 + 0.04 + rand() * (ix1 - ix0 - 0.34), z = iz0 + 0.04 + rand() * (iz1 - iz0 - 0.08);
      G.fine.round.push(set(ball(0.014 + rand() * 0.012, GRAVEL[k % GRAVEL.length], 6, 3, 0.6), SWAP * x, b + 0.047, z, rand() * TAU));
    }
    // The rock stands out of the water at the wall's end, its top warm from the lamp.
    const ROCK = [[0.13, 0], [0.128, 0.07], [0.105, 0.14], [0.065, 0.19], [0, 0.205]];
    G.deco.round.push(set(stretched(turned(ROCK, 9, (t, a) => tint(tint("#5f5c58", "#98938a", t), "#e6d2a2", t > 0.6 ? 0.3 : 0.05 * speck(Math.round(a * 2), 3)), { warp: (a) => 0.84 + 0.28 * speck(Math.round(a * 1.432), 7) }), 1, 1, 0.78),
      SWAP * (ix1 - 0.17), b + 0.04, cz));
    for (const [px, pz, ph, lean] of [[ix0 + 0.09, iz0 + 0.08, 0.3, 0.05], [ix0 + 0.13, iz0 + 0.11, 0.24, -0.06], [ix0 + 0.06, iz0 + 0.13, 0.2, 0.08], [ix0 + 0.16, iz0 + 0.07, 0.17, -0.04], [ix0 + 0.2, iz1 - 0.08, 0.22, 0.06]])
      G.fine.round.push(set(tube({ path: (t) => ({ x: lean * t * t, y: ph * t, z: 0 }), radius: (t) => 0.008 * (1 - 0.8 * t), rings: 5, segments: 4, colorFn: (t) => t > 0.5 ? "#5fbf4a" : "#2f7a2a" }), SWAP * px, b + 0.045, pz, ph * 17));
    // The lamp: a gooseneck clamped to the back rim, its brass shade over the rock.
    const lamp = (geo) => set(geo, SWAP * (ix1 - 0.17), b + h, iz0, -Math.PI / 2);
    G.deco.flat.push(lamp(box({ w: 0.03, h: 0.04, d: 0.03, color: IRON, offset: { y: -0.01 } })));
    G.deco.round.push(lamp(tube({ path: (t) => ({ x: t * t * 0.12, y: 2 * (1 - t) * t * 0.3 + t * t * 0.23, z: 0 }), radius: () => 0.006, rings: 8, segments: 5, colorFn: () => IRON })),
      lamp(moved(turnedZ(turned([[0.064, -0.075], [0.061, -0.048], [0.046, -0.02], [0.02, -0.005], [0, 0]], 12, (t) => t < 0.2 ? "#e0b85a" : BRASS), 0.35), 0.125, 0.235, 0)),
      lamp(moved(turnedZ(merge(turned([[0, -0.066], [0.06, -0.066]], 12, "#ffdf9a", { emissive: 1 }), moved(ball(0.02, "#fff6d0", 8, 4, 1, { emissive: 1 }), 0, -0.05, 0)), 0.35), 0.125, 0.235, 0)));
    G.glass.flat.push(swap(ix0, b + 0.028, iz0, ix1, b + h - 0.018, iz1, "#d5ece8"), swap(ix0 + 0.006, b + 0.03, iz0 + 0.006, ix1 - 0.006, b + 0.17, iz1 - 0.006, "#69bcd6"));
  };
  // The framed skeleton painting on the tank's wall by the door (`side` +1 would hang it on the bed's wall, -1 on
  // the right): four chamfered bars round a dark slip, and the painting its own canvas plane just proud of the slip.
  const HUNG = { skull: { top: 2.45, z: -1.3, w: 0.75, h: 1.0 } };
  const pictures = (G) => {
    const frame = (art, { top, z: zCenter, w, h }, color, slip, side) => {
      const zr = zCenter + w / 2, zl = zCenter - w / 2, x = side * WALL_LEFT, B = 0.06;
      const bar = (depth, y0, z0, y1, z1, c) => G.deco.flat.push(slab(Math.min(x, x - side * depth), y0, z0, Math.max(x, x - side * depth), y1, z1, c, 0.012));
      bar(0.04, top - h - B, zl - B, top + B, zl, color); bar(0.04, top - h - B, zr, top + B, zr + B, color);
      bar(0.04, top, zl, top + B, zr, color); bar(0.04, top - h - B, zl, top - h, zr, color);
      G.deco.flat.push(block(Math.min(x, x - side * 0.012), top - h, zl, Math.max(x, x - side * 0.012), top, zr, slip));
      G.canvases.push({ geometry: canvasPlane(art, w, h), at: { x: out(x - side * 0.014), y: top - h / 2, z: zCenter }, yaw: -side * Math.PI / 2 });
    };
    frame(skullArt(), HUNG.skull, "#2b2b30", "#1a1218", SWAP);
  };
  // The wrestling buddy: a soft, muscly Ooga toy sat at the foot of the bed facing the door, bald, bearded, in a
  // purple singlet with a teal belt and boots. Every part of it is a stuffed ball.
  const plush = (G) => {
    const cx = 1.66, cz = -0.38, y = 0.25, S = "#d9a47a", SUIT = "#7b3fbf", TRIM = "#1fbfae";
    const puff = (r, color, dx, dy, dz, sx = 1, sy = 1, sz = 1) => G.deco.round.push(set(stretched(ball(r, color, r > 0.06 ? 12 : 8, r > 0.06 ? 6 : 4), sx, sy, sz), cx + dx, y + dy, cz + dz));
    puff(0.1, SUIT, 0, 0.14, 0, 1, 1.15, 0.8);
    G.deco.round.push(set(stretched(torus(0.093, 0.013, TRIM, 0, 12, 4), 1, 1, 0.82), cx, y + 0.085, cz));
    puff(0.018, BRASS, 0, 0.085, -0.082, 1.2, 1, 0.5);
    for (const s of [-1, 1]) {
      puff(0.046, S, s * 0.045, 0.046, -0.09, 1, 1, 1.6);
      puff(0.047, TRIM, s * 0.045, 0.05, -0.18, 1, 1.05, 1.2);
      puff(0.052, S, s * 0.108, 0.205, 0);
      puff(0.047, S, s * 0.145, 0.14, -0.012, 1, 1.15, 1);
      puff(0.04, S, s * 0.152, 0.075, -0.045, 1, 1, 1.2);
      puff(0.036, S, s * 0.14, 0.04, -0.085);
      puff(0.043, "#3fd06a", s * 0.15, 0.088, -0.04, 1, 0.35, 1.2);
      puff(0.036, S, s * 0.04, 0.2, -0.062, 1.1, 0.9, 0.6);
      puff(0.008, "#1d1b1a", s * 0.028, 0.325, -0.07);
    }
    puff(0.076, S, 0, 0.305, -0.004);
    puff(0.066, "#3a2416", 0, 0.277, -0.026, 1, 0.75, 0.9);
    puff(0.013, "#b98058", 0, 0.305, -0.078);
    G.deco.flat.push(block(cx - 0.05, y + 0.338, cz - 0.074, cx + 0.05, y + 0.346, cz - 0.066, "#6b4a30"));
  };
  // The coconut electric guitar, hung neck up on the right wall between the skeleton painting and the desk: a body
  // of coconut, its sides rough husk and its face the cut (the dark shell's edge, a line of white meat, then a
  // polished top, split across the waist where the two halves meet), a palm-frond pickguard, two pickups, a bamboo
  // neck, a half-shell headstock with coir-twine pegs and strings, on an iron peg. Built facing +x from the wall.
  const GUITAR = { z: -0.4 };
  // The body's outline, a half-width at each height: the lower bout, the waist, the upper bout.
  const BODY = [[0.88, 0], [0.9, 0.09], [0.94, 0.155], [1.0, 0.186], [1.06, 0.19], [1.12, 0.176], [1.17, 0.152], [1.21, 0.137], [1.25, 0.142], [1.29, 0.152], [1.33, 0.146], [1.36, 0.122], [1.385, 0.07], [1.39, 0]];
  const guitar = (G) => {
    const X = -WALL_LEFT + 0.008, Z = GUITAR.z, HUSK = "#7a4a24", HUSK_DARK = "#4e2e14", MEAT = "#f3efe4", D = 0.072;
    const on = (geo, d, y, dz = 0) => moved(geo, out(X) + d, y, Z + dz);
    // A point of the body: `u` to the right as it is looked at, `d` out of the wall.
    const husk = geometry(), top = geometry(), pt = (g, u, y, d) => pushVert(g, out(X) + d, y, Z - u);
    const loop = [...BODY.map(([y, w]) => [w, y]), ...BODY.slice(1, -1).reverse().map(([y, w]) => [-w, y])];
    const rings = [[0.8, 0], [1, D * 0.45], [0.985, D]].map(([k, d]) => loop.map(([u, y]) => pt(husk, u * k, y, d)));
    for (let b = 0; b + 1 < rings.length; b++) for (let i = 0; i < loop.length; i++) {
      const j = (i + 1) % loop.length;
      face(husk, [rings[b][i], rings[b][j], rings[b + 1][j], rings[b + 1][i]], tint(HUSK, speck(i, b) > 0.5 ? "#a8783e" : HUSK_DARK, 0.15 + 0.45 * speck(i, 7)));
    }
    // The face, in strips up the body: from `e0` in from the edge to `e1` in (or to the middle).
    const lay = (e0, e1, ink) => {
      const inset = (w, e) => Math.max(0, w * 0.985 - e);
      for (let i = 0; i + 1 < BODY.length; i++) for (const s of [-1, 1]) {
        const [y0, w0] = BODY[i], [y1, w1] = BODY[i + 1], a0 = inset(w0, e0), a1 = inset(w1, e0), b0 = e1 === null ? 0 : inset(w0, e1), b1 = e1 === null ? 0 : inset(w1, e1);
        if (a0 + a1 - b0 - b1 < 1e-6) continue;
        const q = [pt(top, s * b0, y0, D), pt(top, s * a0, y0, D), pt(top, s * a1, y1, D), pt(top, s * b1, y1, D)];
        face(top, s > 0 ? q : q.reverse(), rgb(ink(i, s)));
      }
    };
    lay(0, 0.01, () => HUSK_DARK);
    lay(0.01, 0.022, () => MEAT);
    lay(0.022, null, (i, s) => tint("#8a5a32", "#a8703e", speck(i, s)));
    G.deco.round.push(husk);
    G.deco.flat.push(top);
    // Half a coconut `r` wide and `deep`, turned about the line out of the wall, for the headstock.
    const half = (r, deep, segments) => turnedZ(turned([[r * 0.34, 0], [r * 0.74, deep * 0.16], [r * 0.94, deep * 0.46], [r, deep * 0.8], [r * 0.985, deep], [r * 0.93, deep * 1.04],
      [r * 0.82, deep * 1.05], [r * 0.7, deep * 1.05], [r * 0.68, deep * 1.02], [0, deep * 1.02]], segments,
    (t, a) => t < 0.5 ? tint(HUSK, speck(Math.round(a * 9), 1) > 0.5 ? "#a8783e" : HUSK_DARK, 0.2 + 0.5 * speck(Math.round(a * 9), 2)) : t < 0.6 ? HUSK_DARK : t < 0.8 ? MEAT : tint("#8a5a32", "#b07a44", speck(Math.round(a * 4), 5))), -Math.PI / 2);
    G.deco.round.push(on(half(0.062, 0.05, 12), 0.012, 2.1));
    // The neck: bamboo, a ring at every node, flattened to the fingerboard.
    const NECK = [[0.02, 0]];
    for (let y = 0.11; y < 0.66; y += 0.155) NECK.push([0.019, y - 0.008], [0.0235, y], [0.019, y + 0.008]);
    NECK.push([0.02, 0.7]);
    G.deco.round.push(on(stretched(turned(NECK, 8, (t) => Math.floor(t * (NECK.length - 1)) % 3 ? "#9a8440" : "#cbb36a"), 0.8, 1, 1), 0.058, 1.36));
    const bar = (d0, d1, y0, y1, z0, z1, c, bucket = G.fine.flat) => bucket.push(block(X + d0, y0, Z + z0, X + d1, y1, Z + z1, c));
    bar(0.074, 0.081, 1.27, 2.05, -0.013, 0.013, "#3a2416", G.deco.flat);
    bar(D, D + 0.002, 1.207, 1.213, -0.105, 0.105, MEAT);
    for (let k = 0; k < 10; k++) bar(0.081, 0.083, 1.3 + k * 0.074 - 0.002, 1.3 + k * 0.074 + 0.002, -0.013, 0.013, "#d9c9a0");
    for (const z of [-0.009, -0.003, 0.003, 0.009]) bar(0.086, 0.0875, 0.975, 2.06, z - 0.0009, z + 0.0009, "#e8d9b0");
    bar(D, 0.09, 0.962, 0.98, -0.05, 0.05, "#cbb36a"); bar(0.083, 0.09, 2.045, 2.055, -0.019, 0.019, MEAT);
    for (const y of [1.07, 1.155]) {
      G.deco.flat.push(bevelBox({ w: 0.012, h: 0.03, d: 0.09, color: "#1d1b1a", bevel: 0.004, offset: { x: out(X) + D + 0.006, y, z: Z } }));
      for (let k = 0; k < 4; k++) bar(D + 0.012, D + 0.013, y - 0.003, y + 0.003, -0.015 + k * 0.008, -0.009 + k * 0.008, "#b9bec6");
    }
    for (const [y, dz] of [[0.95, 0.105], [1.0, 0.14]]) G.fine.round.push(on(turnedZ(turned([[0.014, 0], [0.013, 0.01], [0.008, 0.014], [0, 0.015]], 8, HUSK_DARK), -Math.PI / 2), D, y, dz));
    for (const y of [2.075, 2.125]) for (const s of [-1, 1])
      G.fine.round.push(on(turnedX(turned([[0.005, 0], [0.005, 0.016], [0.011, 0.02], [0.011, 0.03], [0, 0.032]], 6, "#b08a50"), s * Math.PI / 2), 0.04, y, s * 0.055));
    // The frond: a midrib up the lower bout's side and a leaflet either side of it at every step.
    for (let k = 0; k < 6; k++) {
      const t = k / 5, u = 0.125 - t * 0.05 - t * t * 0.03, y = 0.955 + t * 0.17, slope = Math.atan2(0.17, -0.05 - 0.06 * t), len = 0.056 * (1 - t * 0.45);
      for (const s of [-1, 1]) G.fine.flat.push(on(turnedY(turnedZ(prism([[0, 0], [len * 0.45, -0.009], [len, 0], [len * 0.45, 0.009]], 0.003, (k + (s > 0)) % 2 ? "#3f9a3a" : "#5fbf4a"), slope + s * 0.95), Math.PI / 2), D + 0.0015, y, -u));
    }
    G.fine.flat.push(on(turnedY(turnedZ(prism([[0, -0.003], [0.2, -0.0015], [0.2, 0.0015], [0, 0.003]], 0.004, "#2c6e2a"), Math.atan2(0.17, -0.08)), Math.PI / 2), D + 0.002, 0.945, -0.129));
    bar(-0.01, 0.05, 2.0, 2.022, -0.012, 0.012, IRON, G.deco.flat); bar(0.04, 0.05, 2.022, 2.045, -0.012, 0.012, IRON, G.deco.flat);
  };
  // The poster's secret: rough rock built out round a hole, a little timbered adit behind it, the miner inside.
  const tunnel = (G) => {
    const rand = mulberry32(2140), ROCK = ["#7d6f61", "#6a5e52", "#5e5449", "#877869"];
    const { z0, z1, y0, y1, front } = HOLE;
    // The rock stands a finger inside the tiled faces the shell lays over its sides.
    const s = { z0: SURROUND.z0 + 0.006, z1: SURROUND.z1 - 0.006, y0: SURROUND.y0, y1: SURROUND.y1 };
    const rough = (bx0, by0, bz0, bx1, by1, bz1, k) => G.solid.flat.push(swap(bx0, by0, bz0, bx1 - rand() * 0.03, by1, bz1, ROCK[k % ROCK.length]));
    let k = 0;
    for (let y = s.y0; y < s.y1 - 0.01; y += 0.27) {
      const top = Math.min(s.y1, y + 0.27);
      if (top <= y0 || y >= y1) { for (let z = s.z0; z < s.z1 - 0.01; z += 0.29) rough(-2.6, y, z, front - rand() * 0.02, top, Math.min(s.z1, z + 0.29), k++); continue; }
      rough(-2.6, y, s.z0, front, top, z0, k++);
      rough(-2.6, y, z1, front, top, s.z1, k++);
      if (y < y0) rough(-2.6, y, z0, front, y0, z1, k++);
      if (top > y1) rough(-2.6, y1, z0, front, top, z1, k++);
    }
    // A little mine adit behind the mouth, as deep as the old rings (to the wall's face): a flat floor, rough walls and an arched roof narrowing and darkening to a
    // patch of island sky, three timber sets, a plank floor with a tiny rail and a lamp hung from the middle cap.
    // Built in the unswapped frame (x out of the wall negative) and mirrored by SWAP, which also turns its faces.
    const BACK = HOLE.back, cz = (z0 + z1) / 2, hw0 = (z1 - z0) / 2 - 0.01, h0 = y1 - y0, slices = 8, arch = 9, ring = [];
    const at = (t, u) => {
      const sc = 1 - 0.3 * t, hw = hw0 * sc, wall = h0 * 0.45 * sc, rise = h0 * 0.5 * sc, n = 0.01 * (speck(Math.round(t * slices), Math.round(u * 10)) - 0.5);
      if (u <= 0) return [y0, cz + hw];
      if (u >= 1) return [y0, cz - hw];
      const a = u * Math.PI;
      return [y0 + wall + Math.sin(a) * rise + n, cz + Math.cos(a) * (hw + n)];
    };
    for (let k = 0; k <= arch; k++) ring.push(k / arch);
    const adit = geometry(), verts = [];
    for (let i = 0; i <= slices; i++) {
      const t = i / slices, x = front + (BACK - front) * t;
      verts.push([[x, y0, cz + hw0 * (1 - 0.3 * t)], ...ring.map((u) => { const [y, z] = at(t, u); return [x, y, z]; }), [x, y0, cz - hw0 * (1 - 0.3 * t)]]);
    }
    const id = verts.map((row) => row.map(([x, y, z]) => pushVert(adit, out(SWAP * x), y, z)));
    for (let i = 0; i < slices; i++) for (let k = 0; k < id[i].length - 1; k++) {
      const quad = [id[i][k], id[i + 1][k], id[i + 1][k + 1], id[i][k + 1]], shade = 1 - 0.6 * (i + 0.5) / slices;
      face(adit, SWAP < 0 ? quad.reverse() : quad, tint("#141210", ROCK[(i + k) % ROCK.length], shade), { emissive: 0 });
    }
    G.deco.flat.push(adit);
    // Planks underfoot and two rails.
    G.deco.flat.push(swap(BACK, y0 - 0.004, cz - hw0 * 0.8, front, y0 + 0.004, cz + hw0 * 0.8, "#5a4232"));
    for (const dz of [-0.06, 0.06]) G.deco.flat.push(swap(BACK, y0 + 0.004, cz + dz - 0.004, front - 0.01, y0 + 0.012, cz + dz + 0.004, "#4a4a50"));
    for (let k = 0; k < 3; k++) {
      const x = front - 0.05 - k * 0.11, t = (x - front) / (BACK - front), sc = 1 - 0.3 * t, hw = hw0 * sc * 0.86, cap = y0 + h0 * 0.45 * sc + h0 * 0.28 * sc;
      for (const sd of [-1, 1]) G.deco.flat.push(swapSlab(x - 0.012, y0, cz + sd * hw - 0.012, x + 0.012, cap, cz + sd * hw + 0.012, WOOD_LIGHT, 0.003));
      G.deco.flat.push(swapSlab(x - 0.014, cap, cz - hw - 0.02, x + 0.014, cap + 0.026, cz + hw + 0.02, WOOD, 0.003));
      if (k === 1) G.glow.push(set(ball(0.012, "#ffd28a", 6, 3, 1.3, { emissive: 1 }), SWAP * x, cap - 0.03, cz));
    }
    // The sky at the far end, with a cloud and the sea's line.
    const sw = hw0 * 0.7 * 0.92, sh = h0 * 0.86;
    G.glow.push(swap(BACK - 0.005, y0, cz - sw, BACK, y0 + sh, cz + sw, "#6fc4ff", 1));
    G.glow.push(swap(BACK + 0.001, y0, cz - sw, BACK + 0.002, y0 + sh * 0.32, cz + sw, "#2f8fd0", 1));
    G.glow.push(swap(BACK + 0.002, y0 + sh * 0.58, cz - sw * 0.7, BACK + 0.003, y0 + sh * 0.7, cz + sw * 0.1, "#f2fbff", 1));
    // The lottery miner on the tunnel's floor: a board with gold pins, a finned heat sink behind a round fan shroud,
    // three capacitors, a screen module with an aerial, and a cable off into the dark. Its fan, light and screen are
    // their own nodes.
    const lip = y0, small = G.fine;
    small.flat.push(swap(-2.22, lip, -1.13, -2.08, lip + 0.008, -0.85, "#1f6f3a"), swap(-2.21, lip + 0.008, -1.1, -2.165, lip + 0.084, -1.0, "#2c2e33"),
      swapSlab(-2.128, lip + 0.008, -0.985, -2.108, lip + 0.078, -0.835, "#2c2e33", 0.004));
    for (let c = 0; c < 6; c++) small.flat.push(swap(-2.2 + c * 0.006, lip + 0.084, -1.095, -2.197 + c * 0.006, lip + 0.096, -1.005, "#9aa0a8"));
    for (let c = 0; c < 8; c++) small.flat.push(swap(-2.085, lip + 0.008, -1.12 + c * 0.034, -2.08, lip + 0.011, -1.105 + c * 0.034, BRASS));
    small.round.push(set(turnedZ(torus(0.034, 0.004, "#3d3d44", 0, 14, 4), -Math.PI / 2), SWAP * -2.162, lip + 0.046, -1.05));
    for (let c = 0; c < 3; c++) small.round.push(set(turned([[0.006, 0], [0.006, 0.013], [0.004, 0.015], [0, 0.015]], 6, (t) => t > 0.5 ? "#c8ccd4" : "#2a5fd6"), SWAP * -2.1, lip + 0.008, -1.09 + c * 0.02));
    small.round.push(set(turned([[0.0018, 0], [0.0018, 0.085]], 5, "#9aa0a8"), SWAP * -2.118, lip + 0.078, -0.845), set(ball(0.005, BRASS, 6, 3), SWAP * -2.118, lip + 0.165, -0.845),
      tube({ path: (t) => ({ x: out(SWAP * (-2.2 - 0.16 * t)), y: lip + 0.012 - 0.008 * t + 0.02 * Math.sin(t * Math.PI), z: -1.115 - 0.12 * t * t }), radius: () => 0.004, rings: 6, segments: 5, colorFn: () => "#d9d9d9" }));
    // A peg for the poster's hinge.
    G.deco.flat.push(swap(-2.6, 2.27, -1.05, -2.02, 2.31, -0.95, IRON));
  };
  // Marigold pom-poms on a string, the curtain's one strand (variant flips the colour order), hung from its top: each
  // a ruffled ball, darker in the folds and underneath, a leaf by some.
  const strand = (v) => {
    const length = AT.curtain.top - 0.45, round = [], flat = [block(-0.003, -length, -0.003, 0.003, 0, 0.003, "#2f5a22")];
    for (let i = 0, y = -0.09; y > -length; i++, y -= 0.2) {
      const c = (i + v) % 3 === 0 ? "#ffb52e" : (i + v) % 7 === 3 ? "#e8402a" : "#f2861e";
      round.push(moved(ball(0.056, (t, a) => tint(c, "#7a2f0a", (Math.floor(a / TAU * 8) & 1 ? 0.14 : 0) + (t < 0.3 ? 0.22 : 0)), 8, 4, 0.86, { warp: (a, t) => 1 + 0.1 * Math.cos(a * 4 + i) * Math.sin(t * Math.PI) }), 0, y, 0));
      if ((i + v) % 4 === 1) flat.push(moved(turnedZ(prism([[0, 0], [0.03, -0.012], [0.06, 0], [0.03, 0.012]], 0.004, "#4fa04a"), 0.5), 0.03, y + 0.03, 0));
    }
    return lamplit(noShadow(shaded(round, flat)));
  };
  const strands = [cached(() => strand(0)), cached(() => strand(1))];
  // The pole over the doorway, a ball at each end, on two iron brackets.
  const curtainRod = (G) => {
    const z = AT.curtain.z, y = AT.curtain.top + 0.02, half = FIT.corridor / 2 + 0.14;
    G.deco.round.push(moved(turnedZ(turned([[0.022, -half], [0.022, half]], 8, WOOD_DARK), -Math.PI / 2), 0, y, z));
    for (const s of [-1, 1]) {
      G.deco.round.push(moved(ball(0.042, WOOD), s * half, y, z));
      G.deco.flat.push(box({ w: 0.02, h: 0.07, d: 0.05, color: IRON, offset: { x: s * (half - 0.12), y: y + 0.03, z } }));
    }
  };
  // The papel-picado bunting under the pole, on its own node at the curtain: cut-paper flags drawn once on a clear
  // canvas (flowers, suns and birds cut through them, a scalloped hem), one plane seen from both sides.
  const BUNTING = { drop: 0.3, px: 220 };
  const bunting = cached(() => {
    const half = FIT.corridor / 2, top = AT.curtain.top, px = BUNTING.px, canvas = document.createElement("canvas");
    canvas.width = Math.round(half * 2 * px); canvas.height = Math.round(BUNTING.drop * px);
    const ctx = canvas.getContext("2d"), FLAGS = ["#ff4f9a", "#c56bff", "#3fd6a0", "#58a8ff", "#ffd23a", "#ff8a2a"];
    const count = Math.max(1, Math.floor((half * 2 - 0.1) / 0.27)), w = 0.23 * px, h = 0.26 * px, gap = (canvas.width - count * w) / (count + 1);
    ctx.fillStyle = "#e8e2c8";
    ctx.fillRect(0, 0, canvas.width, 3);
    for (let k = 0; k < count; k++) {
      const x = gap + k * (w + gap);
      ctx.fillStyle = FLAGS[k % FLAGS.length];
      ctx.fillRect(x, 2, w, h * 0.86);
      for (let c = 0; c < 6; c++) { ctx.beginPath(); ctx.arc(x + (c + 0.5) * w / 6, 2 + h * 0.86, w / 12, 0, Math.PI); ctx.fill(); }
      // What is cut out of the paper: a row of slots, the flag's own motif, diamonds below, and pinholes in the hem.
      ctx.globalCompositeOperation = "destination-out";
      for (let c = 0; c < 5; c++) ctx.fillRect(x + w * (0.1 + c * 0.17), 2 + h * 0.07, w * 0.12, h * 0.035);
      const mx = x + w / 2, my = 2 + h * 0.4, r = w * 0.25;
      if (k % 3 === 0) {
        for (let p = 0; p < 8; p++) { ctx.beginPath(); ctx.ellipse(mx + Math.cos(p * Math.PI / 4) * r * 0.62, my + Math.sin(p * Math.PI / 4) * r * 0.62, r * 0.36, r * 0.15, p * Math.PI / 4, 0, TAU); ctx.fill(); }
        ctx.beginPath(); ctx.arc(mx, my, r * 0.17, 0, TAU); ctx.fill();
      } else if (k % 3 === 1) {
        ctx.beginPath(); ctx.arc(mx, my, r * 0.42, 0, TAU); ctx.fill();
        for (let p = 0; p < 12; p++) { ctx.beginPath(); ctx.moveTo(mx + Math.cos(p * Math.PI / 6 - 0.1) * r * 0.56, my + Math.sin(p * Math.PI / 6 - 0.1) * r * 0.56); ctx.lineTo(mx + Math.cos(p * Math.PI / 6) * r, my + Math.sin(p * Math.PI / 6) * r); ctx.lineTo(mx + Math.cos(p * Math.PI / 6 + 0.1) * r * 0.56, my + Math.sin(p * Math.PI / 6 + 0.1) * r * 0.56); ctx.fill(); }
      } else {
        ctx.beginPath(); ctx.ellipse(mx - r * 0.1, my + r * 0.1, r * 0.55, r * 0.3, -0.2, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(mx + r * 0.5, my - r * 0.22, r * 0.2, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.moveTo(mx + r * 0.68, my - r * 0.26); ctx.lineTo(mx + r * 0.98, my - r * 0.18); ctx.lineTo(mx + r * 0.66, my - r * 0.1); ctx.fill();
        ctx.beginPath(); ctx.moveTo(mx - r * 0.5, my + r * 0.05); ctx.lineTo(mx - r * 1.05, my - r * 0.3); ctx.lineTo(mx - r * 0.95, my + r * 0.35); ctx.fill();
        ctx.beginPath(); ctx.ellipse(mx - r * 0.05, my - r * 0.28, r * 0.42, r * 0.13, -0.5, 0, TAU); ctx.fill();
      }
      for (let c = 0; c < 4; c++) { const dx = x + w * (0.2 + c * 0.2), dy = 2 + h * 0.72; ctx.beginPath(); ctx.moveTo(dx, dy - h * 0.05); ctx.lineTo(dx + w * 0.05, dy); ctx.lineTo(dx, dy + h * 0.05); ctx.lineTo(dx - w * 0.05, dy); ctx.fill(); }
      for (let c = 0; c < 6; c++) { ctx.beginPath(); ctx.arc(x + (c + 0.5) * w / 6, 2 + h * 0.88, w / 40, 0, TAU); ctx.fill(); }
      ctx.globalCompositeOperation = "source-over";
    }
    const geo = geometry(), y0 = top - BUNTING.drop + 0.005, y1 = top + 0.005;
    for (const [z, order] of [[0.004, [0, 1, 2, 3]], [-0.004, [1, 0, 3, 2]]]) {
      const i = geo.verts.length / 3, corners = [[-half, y0], [half, y0], [half, y1], [-half, y1]];
      for (const c of order) geo.verts.push(corners[c][0], corners[c][1], z);
      face(geo, [i, i + 1, i + 2, i + 3], [255, 255, 255], { emissive: LAMP });
    }
    geo.imageSurface = { canvas, version: 1, rect: [-half, y0, half * 2, BUNTING.drop], background: null, tessellated: false };
    return noShadow(geo);
  });
  // The turtle: a red-eared slider, a domed shell of scutes in two greens over a yellow rim and belly, four olive
  // paddles and a tail; the head and neck are their own node, drawn in under the shell when he hides.
  const turtle = cached(() => {
    const SHELL = "#3f6b2a", LIGHT = "#5f8f3a", RIM = "#c9b04a", LEG = "#6b7a3a", wide = (geo) => stretched(geo, 0.92, 1, 1.18);
    const round = [wide(turned([[0.105, 0.03], [0.125, 0.04], [0.128, 0.052], [0.118, 0.075], [0.09, 0.105], [0.05, 0.126], [0, 0.134]], 12,
      (t, a) => t < 0.3 ? (Math.floor(a / TAU * 12) & 1 ? RIM : "#a8943c") : t > 0.85 ? LIGHT : (Math.floor(a / TAU * 12) + Math.floor(t * 6)) & 1 ? SHELL : LIGHT)),
    wide(turned([[0, 0.022], [0.1, 0.022], [0.105, 0.03]], 12, "#d9c46a")), moved(turnedX(turned([[0.012, 0], [0, 0.05]], 6, LEG), -Math.PI / 2), 0, 0.03, -0.145)];
    for (const [x, z] of [[-0.098, -0.1], [0.098, -0.1], [-0.1, 0.095], [0.1, 0.095]])
      round.push(moved(turnedY(stretched(ball(0.034, (t, a) => Math.floor(a / TAU * 8) % 4 === 1 ? "#b9b24a" : LEG), 1.35, 0.55, 0.9), Math.atan2(-z, x)), x, 0.02, z));
    return lamplit(noShadow(shaded(round)));
  });
  const turtleHead = cached(() => lamplit(noShadow(shaded([
    moved(turnedX(turned([[0.016, -0.03], [0.018, 0.02], [0.022, 0.04]], 8, "#6b7a3a"), Math.PI / 2), 0, 0.045, 0),
    moved(stretched(ball(0.026, (t, a) => Math.floor(a / TAU * 8) % 2 ? "#6b7a3a" : "#8a9a4a", 8, 5), 1, 0.85, 1.35), 0, 0.05, 0.05),
    moved(stretched(ball(0.009, "#d9342b", 6, 3), 0.4, 0.8, 1.3), -0.024, 0.056, 0.042), moved(stretched(ball(0.009, "#d9342b", 6, 3), 0.4, 0.8, 1.3), 0.024, 0.056, 0.042),
    moved(ball(0.0052, "#111010", 6, 3), -0.018, 0.062, 0.068), moved(ball(0.0052, "#111010", 6, 3), 0.018, 0.062, 0.068)
  ]))));
  // The poster hangs from its top edge: the hinge is the origin, the art faces into the room (+x from the right wall).
  // It is held between two wooden slats.
  const poster = cached(() => {
    const w = POSTER.width, h = POSTER.height;
    // The backing has the hole's box cut out of it, so the light behind shows through.
    const za = SWAP * w / 2 - SWAP * POSTER_HOLE.x * w / 64, zb = SWAP * w / 2 - SWAP * (POSTER_HOLE.x + 6) * w / 64;
    const z0 = Math.min(za, zb), z1 = Math.max(za, zb), y1 = -POSTER_HOLE.y * h / 96, y0 = -(POSTER_HOLE.y + 6) * h / 96, PAPER = "#d8c8a4";
    const back = merge(facing(-0.006, -h, -w / 2, 0, y0, w / 2, PAPER), facing(-0.006, y1, -w / 2, 0, 0, w / 2, PAPER),
      facing(-0.006, y0, -w / 2, 0, y1, z0, PAPER), facing(-0.006, y0, z1, 0, y1, w / 2, PAPER));
    const slat = (y) => bevelBox({ w: 0.022, h: 0.034, d: w + 0.05, color: WOOD_LIGHT, bevel: 0.006, offset: { x: SWAP * 0.002, y } });
    return lamplit(noShadow(merge(back, slat(-0.004), slat(-h + 0.004))));
  });
  // The poster's art, a child of the poster's node on its own canvas plane facing into the room, hung from its top
  // edge (the hinge) with the worn hole left open: a female Ooga in OBL's blocky style in the old film poster's wide
  // stance, under the title, in a hazy gold desert.
  const posterArtPlane = cached(() => {
    const hx = POSTER_HOLE.x * 3, hy = POSTER_HOLE.y * 3;
    return { geometry: lamplit(canvasPlane(posterArt(true), POSTER.width, POSTER.height, { y0: -POSTER.height, hole: [hx + 3, hy + 3, hx + 15, hy + 15] })), x: SWAP * 0.0015, yaw: SWAP * Math.PI / 2 };
  });
  // The miner's fan: a brass hub and five pitched blades, spun about the line out of the wall.
  const fan = cached(() => {
    const parts = [facing(0, -0.008, -0.008, 0.007, 0.008, 0.008, BRASS)];
    for (let k = 0; k < 5; k++) parts.push(turnedX(moved(turnedY(box({ w: 0.0015, h: 0.022, d: 0.012, color: "#9aa0a8", offset: { y: 0.018 } }), 0.45), SWAP * 0.003, 0, 0), k * TAU / 5));
    return noShadow(merge(...parts));
  });
  const led = cached(() => noShadow(shaded([moved(ball(0.006, "#46ff72", 6, 3, 1, { emissive: 1 }), SWAP * 0.003, 0, 0)])));
  // The light through the poster's hole: a soft green patch just behind it, and a brighter, wider one for a block.
  // Each fills the hole from behind; the poster hides the rest of it.
  const glint = cached(() => noShadow(merge(facing(-0.002, -0.055, -0.055, 0, 0.055, 0.055, "#1f7a3a", 1), facing(-0.001, -0.022, -0.022, 0.001, 0.022, 0.022, "#46ff72", 1))));
  const glintBright = cached(() => noShadow(merge(facing(-0.002, -0.055, -0.055, 0, 0.055, 0.055, "#7dffa0", 1), facing(-0.001, -0.03, -0.03, 0.001, 0.03, 0.03, "#f4fff6", 1))));
  // The miner's little screen, 0.135 by 0.047 m: its hash rate, and NEW BLOCK when the network finds one (the miner
  // only watches; it found nothing itself). Longer words take smaller pixels, centred on the same screen.
  const SCREEN = { idle: "12 TH", block: "NEW BLOCK" };
  const screenOf = (words) => () => {
    const pic = textPicture(words, Math.max(26, picture(1, 1).textWidth(words) + 4), 9, "#7dff96", "#0b1a12"), px = Math.min(0.135 / pic.w, 0.047 / pic.h);
    const geo = paint(pic, [0, pic.h * px / 2, SWAP * pic.w * px / 2], [0, 0, -SWAP * px], [0, -px, 0], 1);
    geo.words = words;
    return geo;
  };
  const screen = cached(screenOf(SCREEN.idle));
  const found = cached(screenOf(SCREEN.block));
  // `build()`: the room's still parts in one mesh (the furniture's shell and the `deco`, round parts shaded smooth, and
  // the lit `glow`), the `fine` things only worth drawing from near (fruit, candy, keys, pebbles, strings), and the
  // `glass` (bowls, tank and the light they throw), drawn see-through with a brighter edge. Underground, out of the
  // sun's reach, nothing casts. `build.steps(slice)` is the same a builder at a time, for a scene readying the room
  // while its visitor is still on the way (BL.buildTasks).
  const pause = function* (slice) { if (slice) yield* BL.buildTasks.pause(slice); };
  const build = BL.models.cachedSteps(function* (slice = null) {
    const G = groups(), art = {};
    // The desk's screens are painted first, a canvas a step.
    BOARD.canvas = canvas(480, 270);
    for (const [key, painter] of [["board", () => paintBoard(BOARD.canvas, BOARD.rows, true)], ["museum", museumScreen], ["frenzy", blockFrenzyScreen], ["play", cloudHopperPlay], ["code", codeEditor]]) {
      art[key] = painter();
      yield* pause(slice);
    }
    for (const part of [desk, bowls, tank, pictures, plush, guitar, tunnel, curtainRod]) { part(G, art); yield* pause(slice); }
    const room = lamplit(noShadow(shaded([...G.solid.round, ...G.deco.round], [...G.solid.flat, ...G.deco.flat, ...G.glow])));
    yield* pause(slice);
    const fine = lamplit(noShadow(shaded(G.fine.round, G.fine.flat)));
    yield* pause(slice);
    const glass = noShadow(shaded(G.glass.round, G.glass.flat));
    glass.glass = 0.2;
    return { room, fine, glass, canvases: G.canvases };
  });
  // What stands at the walls and on the floor, for the shell to shade behind and under: `shade` [the wall's side
  // (+1 the bed's), z0, y0, z1, y1], `glow` [side, z, y, reach, "r,g,b"] and `floor` [x0, z0, x1, z1].
  const lights = () => ({
    shade: [[-1, DESK.z0, 0, DESK.z1, DESK.top], [SWAP, TANK.z0, 0, TANK.z1, TANK.stand + TANK.tank], [-1, GUITAR.z - 0.18, 0.89, GUITAR.z + 0.18, 1.38], [-1, GUITAR.z - 0.03, 1.38, GUITAR.z + 0.03, 2.16],
      [SWAP, HUNG.skull.z - 0.435, HUNG.skull.top - 1.06, HUNG.skull.z + 0.435, HUNG.skull.top + 0.06]],
    glow: [[-1, 1.0, 1.15, 1.5, "90,255,180"]],
    floor: [[out(DESK.x0), DESK.z0, out(DESK.x1), DESK.z1], ...STOOLS.map((z) => [out(-1.47), z - 0.17, out(-1.13), z + 0.17]),
      [out(Math.min(SWAP * TANK.x0, SWAP * TANK.x1)), TANK.z0, out(Math.max(SWAP * TANK.x0, SWAP * TANK.x1)), TANK.z1]]
  });
  // Poke spheres, in the room's frame: kind, variant, x, y, z, radius; `fit` fills it.
  const PICKS = [];
  // The turtle's walk: a fixed route round the room's edge, away from the bed and the door's path, with a long
  // stop at each hiding place (under the desk, beside his tank, below the poster, behind the bed). It walks out
  // along the route and back again, so one lap is twice the route, a stop at each end and two at each middle hide.
  const ROUTES = {
    "1": [[-2.0, 1.0, 1], [-1.6, -0.1, 0], [-1.85, -1.75, 1], [-0.7, -2.05, 0], [1.25, -1.72, 1], [0.25, -0.3, 0], [0.2, 2.0, 0], [1.1, 2.15, 1]],
    "-1": [[-2.0, 1.0, 1], [-1.6, -0.1, 0], [-1.25, -1.72, 1], [0.6, -2.05, 0], [1.85, -1.75, 1], [0.3, -1.0, 0], [0.2, -0.3, 0], [0.2, 2.0, 0], [1.1, 2.15, 1]]
  };
  const SPEED = 0.06, STOP = 28;
  const legs = [];
  let lap = 0;
  const fit = (room) => {
    if (FIT.room) { if (FIT.room !== room.index + (room.basement ? 11 : 0)) throw new Error("The den is fitted to one room per page"); return; }
    FIT.room = room.index + (room.basement ? 11 : 0);
    FIT.dw = room.width / 2 - 2.5;
    FIT.corridor = room.corridorWidth ?? room.width - 1.3;
    const strands = Math.floor((FIT.corridor - 0.5) / 0.3) + 1;
    for (let i = 0; i < strands; i++) AT.curtain.xs.push(-(strands - 1) * 0.15 + i * 0.3);
    AT.poster.x = out(SWAP * -2.035); AT.fan.x = out(SWAP * -2.158); AT.led.x = out(SWAP * -2.09); AT.screen.x = out(SWAP * -2.104);
    AT.bump = out(SWAP * -1.65);
    POSTER_HOLE.x = Math.round((SWAP * (POSTER_HOLE.z - AT.poster.z) - POSTER.width / 2) * -64 / POSTER.width) - 3;
    AT.glint = { x: AT.poster.x - SWAP * 0.012, y: AT.poster.y - (POSTER_HOLE.y + 3) * POSTER.height / 96, z: POSTER_HOLE.z };
    PICKS.push(
      "denDesk", 0, out(-2.05), 1.05, 1.0, 0.7,
      "denFruit", 0, out(-1.86), 0.88, 1.0, 0.2,
      "denCandy", 0, out(-1.86), 0.86, 0.2, 0.16,
      "denTank", 0, out(SWAP * (TANK.x0 + TANK.x1) / 2), TANK.stand + 0.22, (TANK.z0 + TANK.z1) / 2, 0.45,
      "denSkull", 0, out(SWAP * (WALL_LEFT - 0.05)), 1.95, -1.3, 0.5,
      "denPlush", 0, out(1.66), 0.45, -0.38, 0.25,
      "denMiner", 0, out(SWAP * -2.15), 0.97, -1.0, 0.18,
      "denGuitar", 0, out(-WALL_LEFT + 0.08), 1.5, GUITAR.z, 0.4,
      "denCurtain", 0, 0, 2.2, AT.curtain.z, 0.9
    );
    const route = ROUTES[SWAP].map(([x, z, hide]) => [out(x), z, hide]);
    for (let i = 0; i < route.length; i++) {
      const [x, z, hide] = route[i];
      if (hide) { legs.push({ x0: x, z0: z, x1: x, z1: z, t: STOP, hide: true }); lap += STOP; }
      if (i + 1 < route.length) {
        const [nx, nz] = route[i + 1], t = Math.hypot(nx - x, nz - z) / SPEED;
        legs.push({ x0: x, z0: z, x1: nx, z1: nz, t, hide: false });
        lap += t;
      }
    }
  };
  const turtleAt = (t, pose) => {
    let left = ((t % (lap * 2)) + lap * 2) % (lap * 2);
    const back = left >= lap;
    if (back) left -= lap;
    for (let n = 0; n < legs.length; n++) {
      const leg = legs[back ? legs.length - 1 - n : n];
      if (left > leg.t) { left -= leg.t; continue; }
      const k = left / leg.t, ax = back ? leg.x1 : leg.x0, az = back ? leg.z1 : leg.z0, bx = back ? leg.x0 : leg.x1, bz = back ? leg.z0 : leg.z1;
      pose.x = ax + (bx - ax) * k;
      pose.z = az + (bz - az) * k;
      pose.hide = leg.hide;
      if (!leg.hide) pose.yaw = Math.atan2(bx - ax, bz - az);
      pose.step = leg.hide ? 0 : left;
      return pose;
    }
    return pose;
  };
  BL.headquartersDen = { SWAP, FIT, AT, POSTER, HOLE, SURROUND, PICKS, LAMP, SCREEN, lamplit, fit, build, lights, bunting, turtle, turtleHead, poster, posterArtPlane, liveBoard, fan, led, glint, glintBright, screen, found, strands, turtleAt,
    get watching() { return BOARD.off.length > 0; } };
})();
