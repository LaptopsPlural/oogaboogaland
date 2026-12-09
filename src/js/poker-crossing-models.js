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
  const START = C.HEAD_Z, UNDER = G.TERRACE.under, FLAME = "#ffd27a", BRONZE = "#5a4630";
  const box = (w, h, d, color, x, y, z, emissive = 0) => M.box({ w, h, d, color, emissive, offset: { x, y, z } });
  const cache = M.scopedMap();
  const once = (key, make) => { if (cache.has(key)) return cache.get(key); const g = make(); cache.set(key, g); return g; };
  // Where the lanterns stand: LANTERN_PAIRS pairs (the 45 m bridge's count, one at each of its eight inner newels a
  // side), one pair at every LANTERN_EVERY-th newel out from the walkway's; the landing's newels stand in the parapet's gap.
  const LANTERN_PAIRS = 8, LANTERN_EVERY = Math.floor((SEGMENTS - 2) / (LANTERN_PAIRS-1));
  const LANTERNS = Object.freeze(Array.from({ length: LANTERN_PAIRS * 2 }, (_, i) => {
    const s = i & 1 ? 1 : -1, k = Math.floor((SEGMENTS-(LANTERN_PAIRS-1)*LANTERN_EVERY)/2)+(i >> 1)*LANTERN_EVERY;
    return Object.freeze({ x: C.X + s * (EDGE - 0.16), z: C.HEAD_Z - k * SPAN });
  }));
  // The deck in two parts, split at the fog bank's front face (`BANK.z1`, a span boundary): `far` false the part out
  // of the bank, true the part inside it. Both parts meet under the same distance haze.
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
      parts.push(M.moved(BL.pokerFloor.bridgeSlab(2 * C.HALF,h,d,83+k,lite),C.X,y-h/2,z));
      for (const s of [-1, 1]) parts.push(K.slab({ w: KERB - C.HALF, h, d, seed: 97 + k, color: K.SHADE, veins: 2, on: "top", offset: { x: C.X + s * (C.HALF + KERB) / 2, y: y - h / 2, z } }));
    }
    const from = far ? SPLIT : START, to = far ? C.LAND_Z : SPLIT, len = from - to, mid = (from + to) / 2;
    for (const s of [-1, 1]) parts.push(box(0.05, 0.1, len, K.GOLD, C.X + s * (KERB + 0.02), y - 0.05, mid));
    // The walkway's newels stand at the head already: the first bay runs without, the rest with newels at both ends
    // (the split's newel stands in both parts, in the same place).
    for (const s of [-1, 1]) {
      if (far) G.balustrade(parts, lite, true, C.X + s * EDGE, SPLIT, C.LAND_Z, SEGMENTS - NEAR_BAYS, true);
      else {
        const x=C.X+s*EDGE;
        if(s>0)G.balustrade(parts,lite,true,x,START,SPLIT,NEAR_BAYS,true);
        else {
          const walk=BL.pokerPromenade,before=walk.joinZ+walk.half,after=walk.joinZ-walk.half;
          G.balustrade(parts,lite,true,x,START,before,Math.max(1,Math.round((START-before)/SPAN)),true);
          G.balustrade(parts,lite,true,x,after,SPLIT,Math.round((after-SPLIT)/SPAN),true);
        }
      }
    }
    // A capped lookout at the old bridge's inner end. Visitors enter from its western side.
    if(!far)G.balustrade(parts,lite,false,C.HEAD_Z,C.X-EDGE,C.X+EDGE,1,true);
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
  // the fog bank (its stone and flames), fading into the same haze as the near spans; `lanterns` are the flame
  // nodes, in LANTERNS' order, for a later dimming or flicker.
  // Canvas 2D sorts faces by their centres, and the pool's cells under the deck run 9 m deep: on the lite set the
  // bridge sorts LITE_BIAS nearer, so the water it stands over cannot paint across it (and the scene sorts the Ooga walking
  // it as much nearer with it, or the slab under its feet paints over its legs).
  const LITE_BIAS = 3;
  // One coplanar capture serves the outside walkway and the bridge. Each bay takes a smaller
  // share as the marble passes into the bank, even when the eye is still on the clear spans.
  const promenadePolish = () => once("polished-path", () => {
    const g=M.geometry(), T=G.TERRACE, sill=G.SILL, wing=BL.pokerFloor.WEST_EXTENSION;
    const strip=(x0,x1,z0,z1,strength)=>{
      const ids=[[x0,z1],[x1,z1],[x1,z0],[x0,z0]].map(([x,z])=>M.pushVert(g,x,-z,0));
      M.face(g,ids,[0,0,0]); g.faces[g.faces.length-1].glossScale=strength;
    };
    strip(-T.out-wing,-sill.outer-wing,-T.endOut,T.endOut,.75);
    strip(sill.outer,T.out,-T.endOut,-BL.pokerTerrace.halfSpan,.75);
    strip(sill.outer,T.out,BL.pokerTerrace.halfSpan,T.endOut,.75);
    for(const side of [-1,1]){
      const a=side*T.endOut,b=side*sill.endOuter;
      strip(-sill.outer-wing,sill.outer,Math.min(a,b),Math.max(a,b),.75);
    }
    for(let k=0;k<SEGMENTS;k++){
      const z1=k?C.HEAD_Z-k*SPAN:START,z0=C.HEAD_Z-(k+1)*SPAN;
      const clear=smooth((z0+z1)/2,SPLIT-12,SPLIT+18);
      if(clear>0)strip(C.X-C.HALF+.04,C.X+C.HALF-.04,z0+.018,z1-.018,clear);
    }
    g.reflector=true; g.gloss=BL.pokerFloor.GLOSS; g.trimReflectionInstances=true; g.castShadow=false;
    return g;
  });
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
    const polish = lite ? null : S.createNode({ geometry: { ...promenadePolish() }, position: {x:0,y:C.DECK_Y+.012,z:0},
      rotation:{x:-Math.PI/2,y:0,z:0}, sightHidden:true });
    if(polish)S.addChild(root,polish);
    return { root, far, lanterns, polish };
  };

  // Deep layers enclose the island. Detached banks roll over the water closer to the casino.
  // The mural's two eyes project complementary fans of amber light into the mist.
  // Canvas shares the banks, projected mark and eye lights and uses four layers for the deep fog.
  const FOG = "#444d58", FOG_RGB = Object.freeze(BL.math.hexToRgb(FOG));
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
  // The front portrait fills the same painted rectangle as the interior glass. Looking from
  // the bridge reverses its horizontal axis. The two shafts leave the eyes just above the paint.
  const portrait = BL.pokerTimelineGlass.portrait;
  const FRONT = FZ + portrait.faceZ + .025;
  const EYE_Y = .02 + (1 - portrait.eyeV) * (C.CHAPEL.h - .14);
  const EYE_X = (portrait.eyeU - .5) * (C.CHAPEL.w - .24);
  const THROW = 17, FIELD = 37, SWEEP_RATE = Math.PI * 2 / 24;
  const smooth = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  // Pictures as ImageData, made the first time the renderer asks: uploaded exactly as written, so a pixel's colour
  // stays the fog's however faint its alpha (a canvas's premultiplied black would ring the soft edges dark).
  const picture = (w, h, paint) => {
    const image = new ImageData(w, h), d = image.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) paint(d, (y * w + x) * 4, (x + 0.5) / w, 1 - (y + 0.5) / h);
    return image;
  };
  // A seeded lattice sampled at several scales. Bend the broad banks first, then carry thinner
  // horizontal filaments through them. Density and feathering vary continuously on all four edges.
  const UPPER = TALL / (TALL + DROP);
  const makeNoise = seed => {
    const rand = BL.math.mulberry32(seed), field = Float32Array.from({length:1024}, () => rand());
    return (x,y) => {
      const i=Math.floor(x), j=Math.floor(y), u=smooth(x-i,0,1), v=smooth(y-j,0,1);
      const a=field[(i&31)+((j&31)<<5)], b=field[((i+1)&31)+((j&31)<<5)];
      const c=field[(i&31)+(((j+1)&31)<<5)], e=field[((i+1)&31)+(((j+1)&31)<<5)];
      return (a+(b-a)*u)*(1-v)+(c+(e-c)*u)*v;
    };
  };
  const sheetImage = () => once("fog:sheet", () => {
    const noise = makeNoise(5021);
    return picture(192,384,(d,o,u,w)=>{
      const v=(w-1+UPPER)/UPPER, bend=noise(3*u,2*v+5)-.5;
      const base=noise(3*u+.7*bend,4*v+1.2*bend);
      const curl=noise(7*u+1.6*base,11*v+1.3*bend);
      const wisp=noise(15*u+2*curl,25*v+2*base);
      const mass=.56*base+.31*curl+.13*wisp;
      const top=1-smooth(v,.03+.32*base,.55+.4*curl);
      const edge=smooth(u,0,.24)*smooth(1-u,0,.24)*smooth(w,0,.17);
      const density=top*edge*(.12+.82*smooth(mass,.19,.84));
      const value=.84+.42*mass;
      for(let c=0;c<3;c++)d[o+c]=FOG_RGB[c]*value;
      d[o+3]=Math.round(255*density);
    });
  });
  // Canvas needs a drawable source. Share the exact WebGL density field for its four layers.
  const mistCanvas = () => once("fog:canvas",()=>{
    const image=sheetImage(), canvas=document.createElement("canvas");
    canvas.width=image.width; canvas.height=image.height;
    canvas.getContext("2d").putImageData(image,0,0);
    return canvas;
  });
  // Both pupils and every illuminated wisp use the same warm white core and honey-coloured fringe.
  const lampBrush = () => once("fog:lamp-brush", () => {
    const c = document.createElement("canvas"); c.width = c.height = 96;
    const ctx = c.getContext("2d"), glow = ctx.createRadialGradient(48,48,0,48,48,48);
    for (const [at,color] of [[0,"#fff0c7"],[.16,"rgba(255,222,159,.85)"],
      [.4,"rgba(255,193,112,.38)"],[.72,"rgba(245,163,89,.09)"],[1,"rgba(245,163,89,0)"]]) glow.addColorStop(at,color);
    ctx.fillStyle = glow; ctx.fillRect(0,0,96,96);
    return c;
  });
  // Sample the filled aperture shared with the chapel hearth. Integrating its area
  // lets wider scattering kernels soften both edges of a stroke while retaining its mass.
  const beamAperture = () => once("fog:aperture", () => {
    const size=256, c=document.createElement("canvas"); c.width=c.height=size;
    const ctx=c.getContext("2d");
    ctx.translate(size/2,size/2); ctx.scale(size*.245,-size*.245);
    ctx.beginPath();
    for(const ring of BL.factoryModels.bitcoinOutline()){
      ctx.moveTo(ring[0][0],ring[0][1]);
      for(let i=1;i<ring.length;i++)ctx.lineTo(ring[i][0],ring[i][1]);
      ctx.closePath();
    }
    ctx.fill("evenodd");
    const pixels=ctx.getImageData(0,0,size,size).data, stride=size+1;
    const integral=new Uint32Array(stride*stride);
    for(let y=0;y<size;y++){
      let row=0;
      for(let x=0;x<size;x++){
        row+=pixels[(y*size+x)*4+3];
        integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+row;
      }
    }
    return (x,y,radius)=>{
      const left=Math.max(0,Math.min(size,Math.round(x-radius))),right=Math.max(left,Math.min(size,Math.round(x+radius)));
      const top=Math.max(0,Math.min(size,Math.round(y-radius))),bottom=Math.max(top,Math.min(size,Math.round(y+radius)));
      if(left===right || top===bottom)return 0;
      return (integral[bottom*stride+right]-integral[top*stride+right]-integral[bottom*stride+left]+integral[top*stride+left]) /
        (255*(right-left)*(bottom-top));
    };
  });
  const scatterImage = (side, diffuse) => once("fog:scatter:"+side+":"+diffuse, () => {
    const size=256,c=document.createElement("canvas"); c.width=c.height=size;
    const ctx=c.getContext("2d"), raster=ctx.createImageData(size,size), data=raster.data;
    const sample=beamAperture(), noise=makeNoise(731);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=(x+.5)/size,v=(y+.5)/size;
      const curl=noise(5*u,4*v), roll=noise(3*u+.8*curl,8*v+.7*curl);
      const fold=noise(9*u+1.7*roll,13*v+curl);
      const air=.65*roll+.35*fold;
      const spread=diffuse?30:8;
      const px=x+.5+spread*(curl-.5), py=y+.5+spread*(fold-.5);
      const radius=(diffuse?13:3.2)*(1.3-.55*air);
      const body=.56*sample(px,py,radius)+.44*sample(px,py,2.1*radius);
      // Forward scatter carries a soft fringe away from the emitting eye.
      const dx=u-(.5+(side?1:-1)*EYE_X/FIELD),dy=v-.5;
      const fringe=.59*sample(px-30*dx,py-30*dy,10)+.41*sample(px-72*dx,py-72*dy,18);
      const ribbon=noise(5*u+1.4*curl,19*v+2*curl);
      const density=diffuse ? .018+1.45*smooth(air,.45,.70) :
        .49+.58*smooth(air,.35,.68)+.13*ribbon;
      const light=1-Math.exp(-density*((diffuse?.75:.93)*body+.52*fringe));
      // The fans overlap across the stem and bowls. Their shares sum to one as
      // they meet, so the middle of the mark never becomes a double-bright seam.
      const right=.10+.80*smooth(u+.24*(v-.5),.35,.59), share=side?right:1-right;
      const i=(y*size+x)*4;
      data[i]=255;data[i+1]=185+49*light;data[i+2]=111+78*light;
      data[i+3]=Math.round(255*light*share);
    }
    ctx.putImageData(raster,0,0);return c;
  });
  // Seen obliquely beside the mural, each fan has a continuous, softly feathered profile
  // between the pupil and the last illuminated mist. Its axis follows the same sweep as the rays.
  const shaftImage = () => once("fog:lamp-shaft", () => {
    const c=document.createElement("canvas"); c.width=192; c.height=96;
    const ctx=c.getContext("2d"), brush=lampBrush();
    ctx.globalCompositeOperation="lighter";
    for (let i=0;i<72;i++) {
      const t=i/71, radius=1.7+42*t, x=4+160*t;
      ctx.globalAlpha=(.105+.35*Math.exp(-9*t))*(1-smooth(t,.40,1));
      ctx.drawImage(brush,x-4-14*t,48-radius,8+28*t,2*radius);
    }
    return c;
  });
  const panel = (key, image, blend, bright) => once(key, () => {
    const g = BL.pokerTimelineGlass.hazePanel(1, 1);
    g.castShadow = false;
    g.imageSurface = { rect: [-0.5, -0.5, 1, 1], blend, cutout: true, soft: true, bright, fallback: image };
    return g;
  });
  // Backlit strands carried across the deck. Large eddies bend the narrow streaks inside them.
  const streamerImage = () => once("fog:streamer-image", () => {
    const noise = makeNoise(73);
    const image = picture(192,96,(d,o,u,v) => {
      const bend = noise(u*3, v*2), eddy = noise(6*u+2*bend, 6*v+2*bend);
      const grain = noise(15*u+2*eddy, 17*v+4*bend);
      const height = (v-.47-.34*(bend-.5)-.14*Math.sin(u*9+2*eddy))/.45;
      const fringe = Math.max(0,1-height*height) * smooth(u,0,.3) * smooth(1-u,0,.3);
      const filaments = smooth(.43*eddy+.32*grain+.25*bend,.22,.8);
      d[o]=126; d[o+1]=141; d[o+2]=155; d[o+3]=Math.round(135*fringe*filaments);
    });
    const canvas = document.createElement("canvas"); canvas.width=image.width; canvas.height=image.height;
    canvas.getContext("2d").putImageData(image,0,0); return canvas;
  });
  const sheetGeometry = () => lit(panel("fog:sheets", sheetImage, "alpha", 0));
  const lit = g => { g.fogPierce = 1; g.fogKeep = true; return g; };
  const shapeGeometry = h => once("fog:shape:"+h,()=>{
    const height=h+DROP, g=BL.pokerTimelineGlass.hazePanel(1,height);
    M.moved(g,0,SKIRT+height/2,0);
    g.imageSurface={rect:[-.5,SKIRT,1,height],blend:"alpha",cutout:true,soft:true,fallback:mistCanvas};
    g.castShadow=false;
    return lit(g);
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
  const bank = (tier, lite, phase = 0) => {
    const root = S.createNode({ sightHidden: true }), count = lite ? 0 : COUNTS[tier] || COUNTS.low;
    let sheets = null, last = 0, clock = phase;
    const shapes = [];
    if (lite) {
      for (const [z, w, h] of SHAPES) {
        const n = S.createNode({ geometry: shapeGeometry(h), position: { x: BX, y: 0, z }, scale: { x: w, y: 1, z: 1 }, sightHidden: true });
        n.glow = 1; n.smokeOpacity = 1; S.addChild(root, n); shapes.push(n);
      }

    } else {
      sheets = S.createNode({ geometry: sheetGeometry(), instanceData: new Float32Array(count * FLOATS), instanceCount: count, instanceVersion: 0,
        fixedInstanceCapacity: true, sightHidden: true });
      S.addChild(root, sheets);
    }
    // Near strands take the atmospheric colour at the same depth as the stone they cross.
    // Otherwise even a fully obscured rail cuts a sharp silhouette out of distant texture.
    const streamers = [], ribbon = panel("fog:streamer", streamerImage, "alpha", 0);
    const layers = lite ? 5 : 9;
    for (let i = 0; i < layers; i++) {
      const z = F + 16 - i * (F - LZ + 9) / (layers - 1);
      const n = S.createNode({ geometry: ribbon, position: { x: BX, y: 1.6 + 1.5 * Math.sin(i*4), z },
        rotation: { x: 0, y: .39 * Math.sin(i*8), z: .08 * Math.cos(i*5) },
        scale: { x: i < 2 ? (i ? -86 : 123) : i % 2 ? -24 : 22, y: i < 2 ? 12 : 7 + i%3, z: 1 }, sightHidden: true });
      n.glow = 1; S.addChild(root,n); streamers.push(n);
    }
    // Broad detached banks roll over the water in front of the deep mist. Each has its own
    // crest, wind phase and depth, so their overlap and parallax change as the player walks.
    const rollers = [], rollerGeo = panel("fog:rollers",streamerImage,"alpha",0);
    rollerGeo.fogPierce=1;
    const rollerCount=lite?5:8;
    for (let i=0;i<rollerCount;i++) {
      const t=i/(rollerCount-1), width=42+58*t;
      const n=S.createNode({geometry:rollerGeo,position:{x:BX,y:0,z:C.HEAD_Z-35-t*(C.HEAD_Z-F-30)},
        scale:{x:i%2?-width:width,y:9+10*t,z:1},sightHidden:true});
      n.glow=1; S.addChild(root,n); rollers.push(n);
    }
    const emitters = [-1,1].map((sign,side) => {
      const x = BX+sign*EYE_X, lamp = S.createNode({position:{x,y:EYE_Y,z:FRONT},sightHidden:true});
      S.addChild(root,lamp);
      const pupil = S.createNode({geometry:lit(panel("fog:pupil",lampBrush,"add",1)),
        scale:{x:1.35,y:.78,z:1},sightHidden:true});
      pupil.glow=1; S.addChild(lamp,pupil);
      // Reflected amber on the recessed face stays against the glass as the shaft sweeps out.
      const bounce=S.createNode({geometry:lit(panel("fog:hood-spill",lampBrush,"add",.24)),
        position:{x:-sign*.12,y:-.12,z:-.012},scale:{x:2.28,y:1.43,z:1},sightHidden:true});
      bounce.glow=1; S.addChild(lamp,bounce);
      const planes = [], fan = S.createNode({sightHidden:true}); S.addChild(lamp,fan);
      // The longitudinal image runs from -X to +X; turn that length out along +Z.
      for (let i=0;i<2;i++) {
        const plane=S.createNode({geometry:lit(panel("fog:shaft",shaftImage,"add",.25)),
          position:{x:0,y:0,z:THROW*.5},rotation:{x:0,y:-Math.PI/2,z:0},
          scale:{x:THROW,y:FIELD*.49,z:1},sightHidden:true});
        const cross=S.createNode({rotation:{x:0,y:0,z:i*Math.PI/2},sightHidden:true});
        plane.glow=1; planes.push(plane); S.addChild(cross,plane); S.addChild(fan,cross);
      }
      const layers = [];
      // A few depth samples are enough because the wisps overlap. The sharpest scattering
      // happens in the deep bank. Closer to the pupils clear air leaves a broad warm fan.
      for (const depth of [.26,.61,.98,1]) {
        const diffuse=depth<1;
        const geometry=lit(panel("fog:fan:"+side+":"+diffuse,()=>scatterImage(side,diffuse),"add",.33));
        const node=S.createNode({geometry,sightHidden:true});
        node.glow=1; S.addChild(root,node); layers.push({node,depth});
      }
      return {x,pupil,bounce,fan,planes,layers};
    });
    const update = (elapsed, eye, strength, light, calm, back = 0, density = 0) => {
      // The drift's own clock, held while calm; a restarted scene clock never runs it back.
      const dt = elapsed - last; last = elapsed;
      if (!calm && dt > 0) clock += Math.min(dt, 0.25);
      if (lite) {
        for (let i = 0; i < shapes.length; i++) {
          const n = shapes[i], p = SHAPES[i], z = p[0], w = p[1], h = p[2], x = BX + 4 * Math.sin(clock * 6.2832 / (90 + 17 * i) + i * 1.7);
          n.position.x = x;
          n.smokeOpacity = Math.min(1, strength + back) * p[3] * smooth(toRect(eye, x, SKIRT + (h + DROP) / 2, z, 0, w, h + DROP), NEAR.from, NEAR.to);
          n.visible = n.smokeOpacity > 0.002;
        }
      } else {
        const d = sheets.instanceData;
        for (let i = 0; i < count; i++) {
          const p = SHEETS[i], x = p[0], z = p[1], yaw = p[2], w = p[3], h = p[4], period = p[6], phase = p[7];
          const swing = 2.5 * p[5] * Math.sin(clock * 6.2832 / period + phase);
          const sx = x + swing * Math.cos(yaw), sz = z - swing * Math.sin(yaw), y = SKIRT + h / 2 + 0.3 * Math.sin(clock * 6.2832 / (period * 1.3) + phase * 2);
          // Seen edge on, a sheet would show as a streak: it fades as the eye comes round past its nearest edge.
          const near = smooth(toRect(eye, sx, y, sz, yaw, w, h), NEAR.from, NEAR.to);
          const frontView = Math.abs(eye.z - z) / (Math.hypot(eye.x - sx, eye.z - sz) || 1);
          const sideWeight = Math.abs(yaw) === H ? 1 - .95 * frontView : 1;
          const opacity = sideWeight * (yaw === 0 && z >= F - BACK ? Math.min(1, strength + back) : strength) * smooth(RECT.facing, 0.08, 0.4) * near;
          // Every other sheet mirrored, so neighbours do not repeat the picture.
          writeUpright(d, i * FLOATS, sx, y, sz, yaw, i & 1 ? -w : w, h, opacity);
        }
        sheets.instanceVersion++;
        sheets.visible = Math.max(strength, back) > 0.002;
      }
      for (let i = 0; i < streamers.length; i++) {
        const n = streamers[i], p = n.position;
        p.x = BX + 6 * Math.sin(i * 4.7 + clock * (.029 + .003 * (i % 4)));
        const distance = toRect(eye, p.x, p.y, p.z, n.rotation.y, n.scale.x, n.scale.y);
        n.smokeOpacity = smooth(distance, 1, 5) * (1 - (i < 2 ? .52 : 1) * smooth(distance, 19, 46)) * smooth(RECT.facing,.06,.35);
        n.visible = n.smokeOpacity > .005;
      }
      for (let i=0;i<rollers.length;i++) {
        const n=rollers[i], phase=i*2.39+clock*(.044+.004*(i%3)), side=i%2?1:-1;
        n.position.x=BX+side*(12+i%3*5)+11*Math.sin(phase);
        n.position.y=1.8+i%3*1.45+1.65*Math.cos(phase*.83+i);
        n.rotation.y=.22*Math.sin(i*4.2); n.rotation.z=.065*Math.sin(phase);
        n.scale.y=(10+1.55*i)*(1+.15*Math.sin(phase*.72));
        const distance=toRect(eye,n.position.x,n.position.y,n.position.z,n.rotation.y,n.scale.x,n.scale.y);
        n.smokeOpacity=(.71+.17*Math.cos(phase)) * smooth(distance,1,9) * smooth(RECT.facing,.07,.4);
        n.visible=n.smokeOpacity>.005;
      }
      const dz=eye.z-FRONT, distance=Math.hypot(eye.x-BX,eye.y-EYE_Y,dz);
      const clarity=1-smooth(distance,76,208), phase=clock*SWEEP_RATE;
      const yaw=.34*Math.sin(phase), wind=Math.sin(.39*phase);
      const pitch=.16, dx=Math.sin(yaw)*Math.cos(pitch), dy=-Math.sin(pitch), dzFan=Math.cos(yaw)*Math.cos(pitch);
      const bearing=Math.atan2(eye.x-BX,dz), onAxis=Math.exp(-3*(bearing-yaw)**2);
      const power=(.74+.26*light)*(.67+.33*onAxis);
      for (const source of emitters) {
        source.fan.rotation.y=yaw;
        source.fan.rotation.x=pitch;
        source.pupil.visible=dz>0;
        source.pupil.smokeOpacity=.90+.10*onAxis;
        source.bounce.visible=dz>0;
        source.bounce.smokeOpacity=.52+.14*onAxis;
        // End-on the scattering layers carry the light. Seen from the side the same
        // rotating fan shows in profile, including from the chapel forecourt.
        const profile=power*(1-smooth(distance,55,110));
        source.fan.visible=profile>.002;
        for (const plane of source.planes) plane.smokeOpacity=profile*.92;
        for (const layer of source.layers) {
          const n=layer.node, t=layer.depth, span=THROW*t;
          const z=FRONT+span*dzFan, gap=eye.z-z;
          // Near-eye scattering keeps the chapel bearing visible in optically thick fog.
          const k=1-density*(1-Math.min(1,10/Math.max(1,gap)));
          const drift=Math.sin(phase*.53+t*4)*(t===1?.25:1.2)*t;
          const x=source.x*(1-t)+BX*t+span*dx+drift;
          const y=EYE_Y+span*dy+wind*.26*t;
          n.position.x=eye.x+(x-eye.x)*k; n.position.y=eye.y+(y-eye.y)*k;
          n.position.z=eye.z-gap*k; n.scale.x=n.scale.y=FIELD*t*k;
          const focus=t===1 ? .78*clarity : t===.98 ? .62-.28*clarity : .16*(1-t);
          n.smokeOpacity=focus*power*smooth(gap,1.5,14);
          n.visible=n.smokeOpacity>.002;
        }
      }
    };
    const dispose = () => {
      if (root.parent) S.removeChild(root.parent, root);
      for (const n of root.children.slice()) S.removeChild(root, n);
      shapes.length = 0; sheets = null;
    };
    return { root, update, dispose, get clock(){return clock;} };
  };
  BL.pokerCrossingModels = Object.freeze({ SPAN, EDGE, LANTERNS, PIERS, TRUSS_Y, LITE_BIAS, bridge, FOG, FOG_RGB, SHEETS, SHAPES, SKIRT, COUNTS, bank });
})();
