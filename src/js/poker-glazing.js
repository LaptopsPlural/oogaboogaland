// Banana Club's glass walls: the hall is a glass pavilion under its glass vault. On all four sides glass stands from a
// low white marble sill (SILL_TOP) to the cornice's foot (the vault's SPRING, 9.1 m) on gold posts and mullions with
// one gold transom (TRANSOM_Y). The posts divide each elevation into equal bays, including the west wing.
// The transom bisects the clear height. Outside the glass a narrow white marble terrace on a stepped podium runs all round behind a gold
// balustrade, covering the floor slab's edge. On the columns: a marble abacus under the cornice, a gilt twin sconce and
// two glowing uplight cups at the base; two more cups before each statue's plinth. On the arrival end the ₿IFRÖST
// mirror's arch gets a marble back and an entablature, so it stands free as a gate, and the board over it hangs on gold
// rods from the cornice. Everything glows only: no point light is added here. Nothing is a walk block or pick target.
// A pane can be thrown through (Ask Ooga To Move): `panes()` describes each for an aim, and a build's `shatter`,
// `update`, `intact` and `reset` break one into pooled shards and heal it within six seconds (see HEAL_AFTER).
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene, K = BL.pokerMarble, V = BL.pokerVault, BM = BL.bifrostModels, hexToRgb = BL.math.hexToRgb, Q = BL.math.quat;
  // The glass planes: the long sides at x +-SIDE_X (under the cornice, whose outer face is at 24.45), the ends at
  // z +-END_Z, outside the arrival mirror's backing (which reaches z 36.9). The glass runs from SILL_TOP to HEAD.
  const WALL_Z = 36.5, SIDE_X = 24.42, END_Z = 36.97, SILL_TOP = 0.68, HEAD = V.SPRING, TRANSOM_Y = (SILL_TOP + HEAD) / 2;
  // The sill: inner faces clear of the columns' bases (which reach x 24.35) and of the mirror's back (36.91).
  const SILL = Object.freeze({ inner: 24.38, outer: 24.85, endInner: 36.91, endOuter: 37.3, body: 0.56, bead: 0.6, coping: 0.33, copingOverhang: .03 });
  // The terrace, its top just over the floor's: out to x +-TERRACE.out and z +-TERRACE.endOut, on a stepped podium.
  const TERRACE = Object.freeze({ out: SILL.outer + 3.5, endOut: SILL.endOuter + 3.4, top: 0.04, under: -0.6, podium: -1.5, podiumIn: 24.7, podiumOut: SILL.outer + 3.25, podiumEnd: SILL.endOuter + 3.15 });
  // The balustrade on the terrace: its line at x +-RAIL.x and z +-RAIL.z, its height over the terrace.
  const RAIL = Object.freeze({ x: TERRACE.out - .3, z: TERRACE.endOut - .3, h: 1.05, pitch: 0.34, pitchLite: 1.1, sideSegments: 18, endSegments: 12 });
  // Members, metres: post (along the wall, then into it), mullion, transom height and depth.
  const POST = { w: 0.12, d: 0.16 }, MULLION = { w: 0.055, d: 0.1 }, TRANSOM = { h: 0.07, d: 0.12 }, LIGHT = 2.4;
  const extension = BL.pokerFloor.WEST_EXTENSION, WEST_X = -SIDE_X - extension;
  // Room-facing edge of the marble coping, including the west wing's translation.
  const innerSideX = side => side * (SILL.inner - SILL.copingOverhang) - (side < 0 ? extension : 0);
  const COLUMN_X = 23.8, COLUMN_Z = Object.freeze(Array.from({ length: 9 }, (_, k) => -34 + k * 8.5)), SCONCE_Y = 3.2;
  // Every column stands in line at x +-COLUMN_X, the west one at z 0 too: the halving dial hangs above its sconce.
  const columnX = side => side * COLUMN_X - (side < 0 ? extension : 0);
  const GOLD = K.GOLD, PALE_GOLD = "#e0c27e", WHITE = K.WHITE, SHADE = K.SHADE, FLAME = "#ffd27a", WAX = "#f4ead6", GLOW = "#ffe2a8";
  // The terrace, its podium and the balustrade stand outside under the moon alone, where no lamp reaches: their faces
  // keep a little of their own colour (MOONLIT, an emissive share), so they read as a pale edge against the night; so
  // does the sill's coping, which no lamp below it reaches. They cast no shadow: outside the glass only the moon could
  // draw one, and the balustrade's 25,000 faces are the shadow pass's largest single cost here.
  const MOONLIT = 0.25;
  const rgbs = new Map(), rgb = hex => { if (!rgbs.has(hex)) rgbs.set(hex, hexToRgb(hex)); return rgbs.get(hex); };
  const cache = M.scopedMap();
  const once = (key, make) => { if (cache.has(key)) return cache.get(key); const g = make(); cache.set(key, g); return g; };
  const noShadow = g => { g.castShadow = false; return g; };
  // Moonlit faces glow their share and take a little of the moon's cool colour (MOON_TINT, MOON_MIX).
  const MOON_TINT = [196, 210, 232], MOON_MIX = 0.3;
  const moonlit = g => {
    for (const f of g.faces) {
      f.emissive = Math.max(f.emissive || 0, MOONLIT);
      f.color = f.color.map((v, k) => Math.round(v + (MOON_TINT[k] - v) * MOON_MIX));
    }
    return g;
  };
  const box = (w, h, d, color, x, y, z, emissive = 0) => M.box({ w, h, d, color, emissive, offset: { x, y, z } });
  // A span [a, b] cut into lights no wider than LIGHT: the mullions' positions inside it.
  const splits = (a, b) => { const n = Math.ceil((b - a) / LIGHT - 1e-9), out = []; for (let k = 1; k < n; k++) out.push(a + (b - a) * k / n); return out; };
  // One division across the entire elevation keeps the grid in phase through the west extension.
  const grid = (a,b,count) => Object.freeze(Array.from({length:count+1},(_,i)=>a+(b-a)*i/count));
  const sideGrid=grid(-END_Z,END_Z,18), endGrid=grid(WEST_X,SIDE_X,13);
  const sidePosts=()=>sideGrid, endPosts=()=>endGrid;
  // Bays as [a, b] between neighbouring posts.
  const bays = posts => posts.slice(0, -1).map((a, k) => [a, posts[k + 1]]);
  // One pane: a unit quad in the plane x 0, y 0 to 1, z -0.5 to 0.5, facing -x (into the hall from the +x wall). A node
  // scales it to its light (y by height, z by width) and turns it onto its wall.
  const pane = () => once("pane", () => {
    const geo = M.merge(), ids = [[0, 0, -0.5], [0, 0, 0.5], [0, 1, 0.5], [0, 1, -0.5]].map(p => M.pushVert(geo, p[0], p[1], p[2]));
    M.face(geo, ids, rgb(V.GLAZE.color));
    return V.glaze(geo, V.GLAZE.wall);
  });
  // The lower tier's pane, from the sill to the transom: the same glass in bands, catching the lit hall as a window at
  // night does, a warm sheen fading up the pane (SHEEN: [top of the band as a share of the pane, colour], each band
  // glowing its colour, the top one the night's own, so it neither lightens nor darkens what lies beyond), denser than
  // the plain panes (SHEEN_OPACITY) so the warmth shows. Seen down a wall's length the sheens run together into a warm
  // line along the sill, where the marble walls' wash once was.
  const SHEEN = [[0.05, "#d9a462"], [0.12, "#a87842"], [0.21, "#6e4d2c"], [0.32, "#3c2c22"], [1, "#171624"]], SHEEN_OPACITY = 0.12;
  const paneLow = () => once("pane-low", () => {
    const geo = M.merge(), row = y => [M.pushVert(geo, 0, y, -0.5), M.pushVert(geo, 0, y, 0.5)];
    let below = row(0);
    for (const [to, hex] of SHEEN) {
      const above = row(to);
      M.face(geo, [below[0], below[1], above[1], above[0]], rgb(hex), { emissive: 1 });
      below = above;
    }
    V.glaze(geo, V.GLAZE.wall);
    geo.glassOpacity = SHEEN_OPACITY;
    return geo;
  });
  // Frames cast no shadow: the moon through the glass laid their posts and mullions over the floor as a grid.
  // A long side's frame, built at +x (a node turned half about y stands it at -x): sill, coping, posts, mullions, the
  // transom and a head rail under the cornice.
  const OPEN = 4.25;
  // The terrace door's upper light: glass from the top of the TERRACE sign over the door (poker-terrace.js) to the head.
  const OPEN_TOP = 4.74;
  const eastWing=grid(OPEN,END_Z,8);
  const eastGrid=Object.freeze([...eastWing].reverse().map(z=>-z).concat(eastWing));
  const side = (lite, east = false) => once("side:" + lite + ":" + east, () => {
    const len = east ? SILL.endOuter - OPEN : SILL.endOuter * 2, x0 = SILL.inner, x1 = SILL.outer, w = x1 - x0, mid = (x0 + x1) / 2, tall = HEAD - SILL_TOP, ym = (SILL_TOP + HEAD) / 2;
    const parts = [M.merge(K.slab({ w, h: SILL.body, d: len, seed: 51, veins: 8, offset: { x: mid, y: SILL.body / 2, z: 0 } })),
      box(w + 0.04, 0.09, len + 0.02, SHADE, mid, 0.045, 0),
      box(0.02, 0.025, len - 0.2, GOLD, x0 - 0.005, 0.34, 0),
      box(w + 0.02, SILL.bead - SILL.body, len + 0.02, GOLD, mid, (SILL.body + SILL.bead) / 2, 0),
      box(w + 0.1, SILL_TOP - SILL.bead, len + 0.1, WHITE, mid + .05 - SILL.copingOverhang, (SILL.bead + SILL_TOP) / 2, 0, MOONLIT),
      box(0.09, 0.04, len - 0.4, PALE_GOLD, SIDE_X, SILL_TOP + 0.02, 0)];
    if (east) {
      const half = M.merge(...parts), midZ = OPEN + len / 2;
      parts.length = 0;
      parts.push(M.moved(M.merge(half), 0, 0, midZ), M.moved(half, 0, 0, -midZ));
    }
    parts.push(box(TRANSOM.d, 0.06, END_Z * 2, PALE_GOLD, SIDE_X, HEAD - 0.03, 0));
    const posts = east?eastGrid:sideGrid;
    for (const z of posts) parts.push(box(POST.d, tall, Math.abs(z) === END_Z ? POST.d : POST.w, GOLD, SIDE_X, ym, z));
    for (const [a, b] of bays(posts)) {
      if (east && Math.abs((a+b)/2)<OPEN) {
        if (!lite) for (const z of splits(a, b)) parts.push(box(MULLION.d, HEAD - OPEN_TOP, MULLION.w, GOLD, SIDE_X, (OPEN_TOP + HEAD) / 2, z));
        parts.push(box(TRANSOM.d, TRANSOM.h, b - a, GOLD, SIDE_X, OPEN_TOP + TRANSOM.h / 2, (a + b) / 2));
        continue;
      }
      if (!lite) for (const z of splits(a, b)) parts.push(box(MULLION.d, tall, MULLION.w, GOLD, SIDE_X, ym, z));
      parts.push(box(TRANSOM.d, TRANSOM.h, b - a, GOLD, SIDE_X, TRANSOM_Y, (a + b) / 2));
    }
    return noShadow(M.merge(...parts));
  });
  // An end wall's frame, built at +z (a node turned half about y stands it at -z): sill and coping between the long
  // sides', a marble head over the glass from the cornice out to the glass, equally spaced posts (the
  // corners are the long sides'), mullions, the transom and the head rail.
  // The bridge to the chapel leaves the bar end's walkway at x = -BRIDGE_X (local +x turns west on the bar end), through
  // a gap in the balustrade as wide as the chapel's door (BRIDGE_HALF either side).
  const BRIDGE_X = 19.58, BRIDGE_HALF = BL.pokerLoungeDoor.half;
  // The threshold, crown and chapel deck share one axis. The ice clips the regular
  // glass grid where it crosses a bay. World x offsets are shared with collision.
  const barDoor = Object.freeze({ x:-BRIDGE_X, cut:4.68,
    top:7.12, crown:Object.freeze([
      [-4.115,2.80],[-4.02,3.76],[-3.69,4.42],[-3.48,4.69],[-3.08,5.22],
      [-2.51,5.74],[-1.82,5.95],[-1.25,6.34],[-.73,6.44],[0,6.88],
      [.58,6.79],[1.09,6.75],[1.71,6.71],[2.20,6.65],[2.70,6.55],
      [3.08,6.20],[3.48,5.83],[3.63,5.36],[3.82,4.87],[4.115,4.10]
    ].map(Object.freeze)) });
  const entryHead=x=>Math.abs(x+6)<3?6:Math.abs(x-barDoor.x)<barDoor.cut?barDoor.top:0;
  const inBarDoor = x => entryHead(x)>0;
  // Clip the panes and transom at the jambs while keeping the upstairs bars on their grid.
  const endLights = bar => {
    const lights=[];
    for(const [a,b] of bays(endGrid)){
      const mid=(a+b)/2, cuts=[a];
      if(bar)for(const jamb of [barDoor.x-barDoor.cut,barDoor.x+barDoor.cut,-9,-3])
        if(jamb>a && jamb<b)cuts.push(jamb);
      cuts.push(b);
      for(const [left,right] of bays(cuts))lights.push({left,right,mid,open:bar && inBarDoor((left+right)/2)});
    }
    return lights;
  };
  const barHeadroom = x => {
    const u=x-barDoor.x, line=barDoor.crown;
    if(u<line[0][0])return 0;
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i];
      if(u<=b[0])return a[1]+(b[1]-a[1])*(u-a[0])/(b[0]-a[0]);
    }
    return 0;
  };
  const end = (lite,bar=false) => once("end:"+lite+":"+bar, () => {
    const z0 = SILL.endInner, z1 = SILL.endOuter, d = z1 - z0, mid = (z0 + z1) / 2, span = SILL.inner * 2;
    const parts = [];
    const sill=(a,b)=>{
      const w=b-a,x=(a+b)/2;
      parts.push(M.merge(K.slab({ w, h:SILL.body, d, seed:52, veins:8, offset:{x,y:SILL.body/2,z:mid} })),
        box(w,.09,d+.04,SHADE,x,.045,mid),box(w-.2,.025,.02,GOLD,x,.34,z0-.005),
        box(w,SILL.bead-SILL.body,d+.02,GOLD,x,(SILL.body+SILL.bead)/2,mid),
        box(w-.1,SILL_TOP-SILL.bead,d+.05,WHITE,x,(SILL.bead+SILL_TOP)/2,mid+.025,MOONLIT),
        box(w,.04,.09,PALE_GOLD,x,SILL_TOP+.02,END_Z));
    };
    if(bar){
      const centre=-barDoor.x;
      sill(-SILL.inner,3);sill(9,centre-barDoor.cut);sill(centre+barDoor.cut,SILL.inner+extension);
      const start=36.2;
      parts.push(K.slab({w:2*barDoor.cut,h:.14,d:z1-start,seed:62,veins:3,on:"top",
        offset:{x:centre,y:TERRACE.top-.07,z:(start+z1)/2}}));
    }else sill(-SILL.inner-extension,SILL.inner);
    parts.push(box(span+extension, 0.06, TRANSOM.d, PALE_GOLD, (bar?1:-1)*extension/2, HEAD - 0.03, END_Z),
      // The head: the cornice's line carried out over the glass, its top a hair under the cornice's.
      box(SIDE_X * 2 + 0.06, V.FOOT - 0.02 - HEAD, END_Z + 0.08 - WALL_Z, WHITE, 0, (HEAD + V.FOOT - 0.02) / 2, (END_Z + 0.08 + WALL_Z) / 2),
      box(SIDE_X * 2 + 0.08, 0.1, 0.08, GOLD, 0, HEAD + 0.05, END_Z + 0.08));
    // Both frames read the same world coordinates; the bar end turns half a turn at placement.
    const sign=bar?-1:1;
    const upright=(x,w,d,bottom)=>parts.push(box(w,HEAD-bottom,d,GOLD,sign*x,(HEAD+bottom)/2,END_Z));
    for(const x of endGrid.slice(1,-1))
      upright(x,POST.w,POST.d,bar && inBarDoor(x)?entryHead(x):SILL_TOP);
    for(const {left,right,mid,open} of endLights(bar)){
      if(!lite && mid>left && mid<right)upright(mid,MULLION.w,MULLION.d,open?entryHead(mid):SILL_TOP);
      if(!open)parts.push(box(right-left,TRANSOM.h,TRANSOM.d,GOLD,sign*(left+right)/2,TRANSOM_Y,END_Z));
    }
    return noShadow(M.merge(...parts));
  });
  // A baluster: turned and gold on the full set (four sides, so a long run stays cheap), a plain bar on the lite set.
  const baluster = (lite, x, y, z) => {
    if (lite) return box(0.035, RAIL.h - 0.18, 0.035, GOLD, x, y + 0.11 + (RAIL.h - 0.18) / 2, z);
    const h = RAIL.h - 0.18, g = M.lathe({ segments: 4, color: GOLD, profile: [[0, 0], [0.032, 0], [0.032, 0.06 * h], [0.042, 0.34 * h], [0.016, 0.82 * h], [0.028, 0.9 * h], [0.028, h], [0, h]] });
    return M.moved(g, x, y + 0.11, z);
  };
  const newel = (x, y, z) => [box(0.15, RAIL.h + 0.06, 0.15, GOLD, x, y + (RAIL.h + 0.06) / 2, z), box(0.2, 0.05, 0.2, PALE_GOLD, x, y + RAIL.h + 0.085, z),
    M.moved(M.lathe({ segments: 6, color: GOLD, profile: [[0, 0], [0.05, 0.02], [0.065, 0.08], [0.03, 0.15], [0, 0.17]] }), x, y + RAIL.h + 0.11, z)];
  // A run of balustrade between newels at `from` and `to` along one axis at the other coordinate `at`: rails top and
  // bottom and balusters between, the newels at both ends when asked.
  const run = (parts, lite, alongZ, at, from, to, segments, ends) => {
    const y = TERRACE.top, pitch = lite ? RAIL.pitchLite : RAIL.pitch, P = (a, b) => alongZ ? [at, b] : [b, at];
    for (let s = 0; s <= segments; s++) {
      const u = from + (to - from) * s / segments;
      if ((s > 0 && s < segments) || ends) { const [x, z] = P(0, u); parts.push(...newel(x, y, z)); }
      if (s === segments) break;
      const v = from + (to - from) * (s + 1) / segments, len = Math.abs(v - u), m = (u + v) / 2, [mx, mz] = P(0, m);
      parts.push(alongZ ? box(0.1, 0.08, len, GOLD, mx, y + RAIL.h - 0.04, mz) : box(len, 0.08, 0.1, GOLD, mx, y + RAIL.h - 0.04, mz));
      parts.push(alongZ ? box(0.08, 0.06, len, GOLD, mx, y + 0.08, mz) : box(len, 0.06, 0.08, GOLD, mx, y + 0.08, mz));
      const n = Math.max(1, Math.round(len / pitch));
      for (let k = 0; k < n; k++) { const [bx, bz] = P(0, u + (v - u) * (k + 0.5) / n); parts.push(baluster(lite, bx, y, bz)); }
    }
  };
  // What lies outside a long side, built at +x: the terrace slab with a gold nosing, the podium under it with a gold
  // band, and the balustrade with its corner newels.
  const terraceSide = (lite, east = false) => once("terrace-side:" + lite + ":" + east, () => {
    const T=TERRACE,parts=[],sign=east?1:-1;
    const left=east?-35.9:24.9,right=east?-24.9:35.9;
    // Keep the full terrace beside each stair core, cutting only the strip above its descending flight.
    const section=(a,b,outer,trim)=>{
      const mid=(a+b)/2,d=b-a,w=outer-SILL.outer;
      parts.push(M.merge(K.slab({w,h:T.top-T.under,d,seed:61,veins:10,on:"top",
        offset:{x:(SILL.outer+outer)/2,y:(T.top+T.under)/2,z:mid}})));
      if(trim)parts.push(box(.05,.1,d,GOLD,outer+.02,T.top-.05,mid));
      const end=Math.min(outer,T.podiumOut),start=Math.max(a,-T.podiumEnd),stop=Math.min(b,T.podiumEnd);
      if(stop>start)parts.push(box(end-T.podiumIn,T.under-T.podium,stop-start,SHADE,(T.podiumIn+end)/2,(T.under+T.podium)/2,(start+stop)/2));
    };
    section(-T.endOut,left,T.out,true);section(left,right,26.3,false);section(right,T.endOut,T.out,true);
    const rail=(a,b)=>run(parts,lite,true,RAIL.x,sign*a,sign*b,Math.max(1,Math.round(RAIL.sideSegments*(b-a)/(2*RAIL.z))),true);
    rail(-RAIL.z,-35.9);
    if(east){rail(-24.9,-BL.pokerTerrace.halfSpan);rail(BL.pokerTerrace.halfSpan,RAIL.z);}
    else {
      const walk=BL.pokerPromenade;
      rail(-24.9,walk.exitZ-walk.half);rail(walk.exitZ+walk.half,RAIL.z);
    }
    return noShadow(moonlit(M.merge(...parts)));
  });
  // What lies outside an end wall, built at +z, fitted between the long sides' pieces.
  const terraceEnd = (lite,rear=false) => once("terrace-end:"+lite+":"+rear, () => {
    const T=TERRACE, d=T.endOut-SILL.endOuter, pd=T.podiumEnd-(SILL.endInner-.1), parts=[];
    // This mesh faces +z and turns through pi at the rear of the hall.
    const vault=BL.pokerTreasury.bounds;
    const sections=rear?[[-RAIL.x,-vault.x1],[-vault.x0,RAIL.x]]:[[-RAIL.x,RAIL.x]];
    for(const [a,b] of sections){
      const railBays=Math.max(1,Math.round(RAIL.endSegments*(b-a)/(2*RAIL.x)));
      run(parts,lite,false,RAIL.z,a,b,railBays,false);
      const slabA=Math.max(-SILL.outer,a),slabB=Math.min(SILL.outer,b);
      if(slabB>slabA)parts.push(M.merge(K.slab({w:slabB-slabA,h:T.top-T.under,d,seed:62,veins:10,on:"top",
        offset:{x:(slabA+slabB)/2,y:(T.top+T.under)/2,z:(SILL.endOuter+T.endOut)/2}})));
      const trimA=a===-RAIL.x?-T.out-.07:a,trimB=b===RAIL.x?T.out+.07:b;
      parts.push(box(trimB-trimA,.1,.05,GOLD,(trimA+trimB)/2,T.top-.05,T.endOut+.02));
      const pa=Math.max(-T.podiumIn,a),pb=Math.min(T.podiumIn,b);
      if(pb>pa)parts.push(box(pb-pa,T.under-T.podium,pd,SHADE,(pa+pb)/2,(T.under+T.podium)/2,T.podiumEnd-pd/2),
        box(pb-pa,.05,pd+.06,GOLD,(pa+pb)/2,T.under-.12,T.podiumEnd-pd/2+.03));
    }
    return noShadow(moonlit(M.merge(...parts)));
  });
  // The marble abacus a column carries under the cornice: a gold bead on the capital, a veined block, a gold lip.
  const abacus = () => once("abacus", () => M.merge(box(1.02, 0.04, 1.02, GOLD, 0, 8.82, 0), M.merge(K.slab({ w: 1.12, h: 0.22, d: 1.12, seed: 71, veins: 2, on: "sides", offset: { y: 8.95 } })),
    box(1.16, 0.04, 1.16, PALE_GOLD, 0, HEAD - 0.02, 0)));
  // A gilt twin sconce on a column, built against x 0 and reaching toward -x (into the hall from the +x columns):
  // a backplate, two swept arms to drip pans and candles. Its flames are `flame`, apart, so they alone pierce the haze.
  const ARMS = [-0.2, 0.2];
  const sconce = () => once("sconce", () => {
    const parts = [box(0.04, 0.38, 0.14, GOLD, -0.02, 0, 0), M.moved(M.lathe({ segments: 8, color: PALE_GOLD, profile: [[0, 0], [0.05, 0], [0.04, -0.05], [0, -0.07]] }), -0.05, -0.19, 0)];
    for (const z of ARMS) {
      parts.push(M.beam(-0.04, -0.08, 0, -0.17, -0.04, z * 0.7, 0.03, GOLD), M.beam(-0.17, -0.04, z * 0.7, -0.24, 0.06, z, 0.03, GOLD));
      parts.push(M.moved(M.lathe({ segments: 8, color: GOLD, profile: [[0, 0], [0.025, 0], [0.07, 0.03], [0.065, 0.04], [0, 0.03]] }), -0.24, 0.06, z));
      parts.push(M.moved(M.lathe({ segments: 6, color: WAX, profile: [[0, 0], [0.022, 0], [0.022, 0.15], [0, 0.15]] }), -0.24, 0.09, z));
    }
    return M.merge(...parts);
  });
  const flame = () => once("flame", () => {
    const geo = M.merge(...ARMS.map(z => M.moved(M.lathe({ segments: 6, color: FLAME, emissive: 1, profile: [[0, 0], [0.02, 0.025], [0, 0.075]] }), -0.24, 0.245, z)));
    geo.fogPierce = 1;
    return noShadow(geo);
  });
  // An uplight: a small gilt cup on the floor with its lit mouth glowing.
  const cup = () => once("cup", () => M.merge(M.lathe({ segments: 8, color: GOLD, profile: [[0, 0], [0.07, 0], [0.075, 0.02], [0.11, 0.1], [0.095, 0.1], [0.06, 0.07], [0, 0.07]] }),
    M.lathe({ segments: 8, color: GLOW, emissive: 1, profile: [[0, 0.085], [0.09, 0.085], [0.09, 0.086], [0, 0.086]] })));
  // The arrival mirror's arch, standing free: a veined marble back closing the arch from its course's sides to its top
  // (z from the ring's back to the sill), an entablature over the arch, gilt finials at its ends, and two gold rods from
  // the cornice to the ₿IFRÖST board, which hangs where it did. Built in world coordinates at the +z end.
  const PORTAL_Z = WALL_Z - BM.MIRROR_Z - 0.05, OUTER = BM.WINDOW.halfW + BM.FRAME.band + BM.FRAME.course, ARCH_TOP = BM.WINDOW.spring + OUTER;
  const BOARD_Y = BM.WINDOW_TOP + BM.FRAME.band + 1.15, BOARD_Z = WALL_Z - 0.07, BOARD_TOP = BOARD_Y + (1.1 * 80 / 124 + 0.14) / 2;
  const portal = () => once("portal", () => {
    const back = WALL_Z, rear = SILL.endInner, front = PORTAL_Z - BM.FRAME.courseFront - 0.15, e = [ARCH_TOP, ARCH_TOP + 0.12, ARCH_TOP + 0.16, ARCH_TOP + 0.26];
    const parts = [M.merge(K.slab({ w: OUTER * 2, h: ARCH_TOP, d: rear - back, seed: 81, veins: 6, offset: { y: ARCH_TOP / 2, z: (back + rear) / 2 } })),
      box(OUTER * 2 + 0.3, e[1] - e[0], rear - front, WHITE, 0, (e[0] + e[1]) / 2, (front + rear) / 2),
      box(OUTER * 2 + 0.4, e[2] - e[1], rear - front + 0.04, GOLD, 0, (e[1] + e[2]) / 2, (front + rear) / 2 - 0.02),
      box(OUTER * 2 + 0.6, e[3] - e[2], rear - front + 0.1, WHITE, 0, (e[2] + e[3]) / 2, (front + rear) / 2 - 0.05),
      box(OUTER * 2 + 0.04, 0.05, rear - back, GOLD, 0, 0.12, (back + rear) / 2)];
    for (const s of [-1, 1]) parts.push(M.moved(M.lathe({ segments: 8, color: GOLD, profile: [[0, 0], [0.1, 0], [0.1, 0.06], [0.05, 0.1], [0.09, 0.22], [0.04, 0.34], [0, 0.38]] }), s * (OUTER + 0.12), e[3], (front + rear) / 2));
    for (const s of [-1, 1]) parts.push(M.beam(s * 0.8, BOARD_TOP - 0.03, BOARD_Z, s * 0.8, HEAD + 0.02, BOARD_Z, 0.026, GOLD), box(0.09, 0.03, 0.09, PALE_GOLD, s * 0.8, HEAD - 0.015, BOARD_Z));
    return M.merge(...parts);
  });
  // One tessellation per detail level. Clip each seed's region at the perpendicular bisectors of
  // its neighbours. The resulting convex pieces tile the opening exactly in pane coordinates.
  const fractureSets = new Map();
  const fractureSet = lite => {
    if (fractureSets.has(lite)) return fractureSets.get(lite);
    const cols = lite ? 3 : 7, rows = lite ? 4 : 9, random = BL.math.mulberry32(8103);
    const cells = Array.from({length:cols*rows}, (_, i) => ({
      x:(i % cols + .08 + .84 * random()) / cols, y:(Math.floor(i / cols) + .08 + .84 * random()) / rows
    }));
    for (const cell of cells) {
      let polygon = [[0,0],[1,0],[1,1],[0,1]];
      for (const other of cells) {
        if (other === cell) continue;
        const nx = other.x - cell.x, ny = other.y - cell.y, d = (other.x+cell.x)*nx/2 + (other.y+cell.y)*ny/2;
        const clipped = [];
        for (let i=0;i<polygon.length;i++) {
          const a=polygon[i], b=polygon[(i+1)%polygon.length];
          const da=a[0]*nx+a[1]*ny-d, db=b[0]*nx+b[1]*ny-d;
          if (da<=0) clipped.push(a);
          if ((da<0)!==(db<0)) { const f=da/(da-db); clipped.push([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]); }
        }
        polygon=clipped;
      }
      const g=M.merge(), front=[], back=[], lip=[];
      for (const v of polygon) {
        const x=v[0]-cell.x, y=v[1]-cell.y;
        front.push(M.pushVert(g,x*.977,y*.977,.005));
        lip.push(M.pushVert(g,x,y,0)); back.push(M.pushVert(g,x*.985,y*.985,-.005));
      }
      M.face(g,front,rgb("#a6c7cd")); M.face(g,back.slice().reverse(),rgb("#a6c7cd"));
      for(let i=0;i<front.length;i++) {
        const j=(i+1)%front.length;
        M.face(g,[front[i],lip[i],lip[j],front[j]],rgb("#e7faff"),{emissive:.33});
        M.face(g,[lip[i],back[i],back[j],lip[j]],rgb("#62aca9"));
      }
      V.glaze(g,.85); g.glassOpacity=.32; cell.geometry=g;
    }
    fractureSets.set(lite,cells); return cells;
  };
  // A small group of diced fragments ejected at contact. Shared by the whole particle pool.
  const shard = () => once("shard", () => {
    const g = M.bevelBox({ w:.065,h:.049,d:.022,color:"#b0d1d7",bevel:.006 });
    return V.glaze(g,.92);
  });
  const waterfront = lite => once(lite ? "waterfront-lite" : "waterfront", () => {
    const frame = [], apron = [], centre = WEST_X + extension / 2;
    frame.push(box(.23, V.FOOT - HEAD, END_Z * 2, WHITE, WEST_X, (HEAD + V.FOOT) / 2, 0));
    for (const z of COLUMN_Z) frame.push(box(extension, .18, .14, GOLD, centre, V.FOOT - .08, z));
    for (const s of [-1, 1]) {
      const z = s * END_Z;
      frame.push(box(extension, V.FOOT - HEAD, .22, WHITE, centre, (V.FOOT + HEAD) / 2, z));
      const depth = TERRACE.endOut - SILL.endOuter;
      apron.push(box(extension, TERRACE.top - TERRACE.podium, depth, WHITE, -SILL.outer - extension / 2,
        (TERRACE.top + TERRACE.podium) / 2, s * (SILL.endOuter + depth / 2)));
      run(apron, lite, false, s * RAIL.z, -RAIL.x - extension, -RAIL.x, 3, false);
    }
    return { westFrame: noShadow(M.merge(...frame)), westApron: noShadow(moonlit(M.merge(...apron))) };
  });
  // Every geometry of one set, for the room's record and the checks.
  const parts = (lite = false) => ({ ...waterfront(lite), pane: pane(), paneLow: paneLow(), side: side(lite), eastSide: side(lite, true), eastTerrace: terraceSide(lite, true), end: end(lite), barEnd:end(lite,true), bridgeTerrace:terraceEnd(lite,true), terraceSide: terraceSide(lite), terraceEnd: terraceEnd(lite), abacus: abacus(),
    sconce: lite ? null : sconce(), flame: lite ? null : flame(), cup: cup(), portal: portal(), shard: lite ? null : shard() });
  // The panes, one a bay and tier on every wall, in the order the glazing stands them (a pane's id is its place here):
  // the +x side's bays and tiers, the +z end's, then the -x side's and the -z end's. Each describes its glass for an
  // aim (poker-carry.js's aimAt) and for its node: `wall`, `tier` (0 the lower, from the sill to the transom; 1 the
  // upper, to the head), its centre (`cx`, `cy`, `cz`), its outward normal (`nx`, `ny`, `nz`), the unit along the wall
  // (`ux`, `uz`: +z on the sides, +x on the ends), `halfW` along it and `halfH` up, `y0` and `y1`, the clear an edge
  // keeps (`edge`: a post; the column cylinders are checked separately), its mullions as coordinates along the wall
  // (`members`, `memberHalf` each; none on the lite set), and what lies outside: the balustrade's line from the glass
  // and its top over the floor (`rail`), and the glass's head (`ceiling`). `x`, `z`, `ry` and `len` place its node.
  const TIERS = [[SILL_TOP, TRANSOM_Y], [TRANSOM_Y, HEAD]], COLUMN_BASE = 0.55, RAIL_TOP = TERRACE.top + RAIL.h + 0.28;
  const layouts = new Map();
  const layout = lite => {
    if (layouts.has(lite)) return layouts.get(lite);
    const list = [];
    const add = (wall, tier, s, a, b, alongZ, y0=TIERS[tier][0], bars=splits(a,b)) => {
      const y1=TIERS[tier][1], mid = s * (a + b) / 2, len = b - a;
      const members = Object.freeze(lite ? [] : bars.map(m => s * m).sort((p, q) => p - q));
      const x = alongZ ? (s < 0 ? WEST_X : SIDE_X) : mid, z = alongZ ? mid : s * END_Z;
      list.push(({ id: list.length, wall, tier, cx: x, cy: (y0 + y1) / 2, cz: z, nx: alongZ ? s : 0, ny: 0, nz: alongZ ? 0 : s, ux: alongZ ? 0 : 1, uz: alongZ ? 1 : 0,
        halfW: len / 2, halfH: (y1 - y0) / 2, y0, y1, edge: POST.w / 2 + 0.02, members, memberHalf: MULLION.w / 2,
        rail: Object.freeze({ dist: alongZ ? RAIL.x - SIDE_X : RAIL.z - END_Z, top: RAIL_TOP }), ceiling: HEAD,
        x, z, ry: alongZ ? (s > 0 ? 0 : Math.PI) : -s * Math.PI / 2, len }));
    };
    for (const s of [1, -1]) {
      for (const [a,b] of bays(s>0?eastGrid:sideGrid)) {
        if(s>0 && Math.abs((a+b)/2)<OPEN){ add("+x",1,s,a,b,true,OPEN_TOP); continue; }
        for(const tier of [0,1])add(s>0?"+x":"-x",tier,s,a,b,true);
      }
      for(const {left,right,mid,open} of endLights(s<0)){
        const a=s>0?left:-right,b=s>0?right:-left, bars=mid>left && mid<right?[s*mid]:[];
        if(!open)add(s>0?"+z":"-z",0,s,a,b,false,SILL_TOP,bars);
        add(s>0?"+z":"-z",1,s,a,b,false,open?entryHead((left+right)/2):TRANSOM_Y,bars);
      }
    }
    // Frozen only once all exist: by then every pane has the one map with its fields' final representations, so the
    // frozen panes share one map too and an aim's reads of them stay monomorphic and box nothing.
    const frozen = Object.freeze(list.map(d => Object.freeze(d)));
    layouts.set(lite, frozen);
    return frozen;
  };
  const panes = (lite = false) => layout(lite);
  // What stands inside the glass and stops a throw short of it: the eighteen columns (vertical cylinders to the head),
  // the arrival mirror's freestanding back and entablature, and the BANANA POKER sign over the bar (boxes). The room's
  // furniture (the bar, the cage) is the scene's to add, through `pokerCarry.box` and `cylinder`. Every blocker has the
  // one shape poker-carry.js reads (`kind`, a cylinder's `x`, `z`, `r`, and the box's or the cylinder's bounds), each
  // frozen once all exist (as the panes are), so the aim's reads of them stay monomorphic.
  const blocker = (kind, x, z, r, x0, x1, y0, y1, z0, z1) => ({ kind, x, z, r, x0, x1, y0, y1, z0, z1 });
  const cylinder = (x, z, r, y0, y1) => blocker("cylinder", x, z, r, x - r, x + r, y0, y1, z - r, z + r);
  const slab = (x0, x1, y0, y1, z0, z1) => blocker("box", (x0 + x1) / 2, (z0 + z1) / 2, 0, x0, x1, y0, y1, z0, z1);
  const barGlass=Object.freeze({left:-V.HALF_SPAN,right:-2,z:-36.24});
  const BLOCKERS = Object.freeze([
    ...[-1, 1].flatMap(s => COLUMN_Z.filter(z => s < 0 || z !== 0).map(z => cylinder(columnX(s,z), z, COLUMN_BASE, 0, HEAD))),
    slab(-OUTER - 0.3, OUTER + 0.3, 0, ARCH_TOP + 0.26, PORTAL_Z - BM.FRAME.courseFront - 0.15, SILL.endInner),
    slab(barDoor.x+barDoor.cut,-9,0,HEAD,barGlass.z-.02,barGlass.z+.02),
    slab(-9,-3,6,HEAD,barGlass.z-.02,barGlass.z+.02),slab(-3,barGlass.right,0,HEAD,barGlass.z-.02,barGlass.z+.02),
    slab(barGlass.left,barDoor.x+barDoor.cut,barDoor.top,HEAD,barGlass.z-.02,barGlass.z+.02),
    slab(-6.75, 6.75, 4.6, 8.2, -36.6, -36.1)].map(b => Object.freeze(b)));
  const blockers = () => BLOCKERS;
  const HEAL_AFTER = 3, HEAL_TIME = 2.5, SHARD_LIFE = 2.9, SHARDS_PER = 88, MAX_BROKEN = 2, SHARD_CAP = SHARDS_PER * MAX_BROKEN;
  const supportAt = (x,z) => x>=-TERRACE.out-extension && x<=TERRACE.out && Math.abs(z)<=TERRACE.endOut || BL.pokerTerrace?.contains(x,z) ? TERRACE.top : -Infinity;
  const hash = (seed, k) => { const s = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
  // A shard's tumble: q turned by the world-frame angular velocity w[i..i+2] over dt, as quat.integrate does, reading the
  // rates from an array so no number is boxed between calls (and with no Math.hypot, which allocates on V8 here).

  const turn = (q, w, i, dt) => {
    const hx = w[i] * dt / 2, hy = w[i + 1] * dt / 2, hz = w[i + 2] * dt / 2, x = q[0], y = q[1], z = q[2], s = q[3];
    q[0] = x + hy * z - hz * y + hx * s; q[1] = y + hz * x - hx * z + hy * s; q[2] = z + hx * y - hy * x + hz * s; q[3] = s - hx * x - hy * y - hz * z;
    const len = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) || 1;
    q[0] /= len; q[1] /= len; q[2] /= len; q[3] /= len;
  };
  // Where the uplight cups stand: two at each column's flanks and two before each statue's plinth, as [x, z].
  const CUPS = Object.freeze([
    ...[-1, 1].flatMap(s => COLUMN_Z.filter(z => s < 0 || z !== 0).flatMap(z => [[columnX(s) + s * .1, z - 0.66], [columnX(s) + s * .1, z + 0.66]])),
    ...BL.pokerStatues.SLOTS.flatMap(({ x, z }) => { const front = x - Math.sign(x) * (BL.pokerStatues.PLINTH.w / 2 + 0.16); return [[front, z - 0.45], [front, z + 0.45]]; })
  ].map(p => Object.freeze(p)));
  const build = (lite = false) => {
    const p = parts(lite), root = S.createNode(), walkway = S.createNode(), glass = lite ? [p.pane] : [p.pane, p.paneLow], flames = [];
    S.addChild(root,walkway);
    const put = (geo, x, y, z, ry = 0, parent=root) => { const n = S.createNode({ geometry: geo, position: { x, y, z } }); n.rotation.y = ry; S.addChild(parent, n); return n; };
    for (const s of [1, -1]) {
      const ry = s > 0 ? 0 : Math.PI;
      // The terrace's nodes glow, so its moonlit share shows.
      put(s > 0 ? p.eastSide : p.side, s < 0 ? -extension : 0, 0, 0, ry).glow = 1;
      put(s<0?p.barEnd:p.end, 0, 0, 0, ry).glow = 1;
      put(s>0?p.eastTerrace:p.terraceSide, s < 0 ? -extension : 0, 0, 0, ry, walkway).glow = 1;
      put(s<0?p.bridgeTerrace:p.terraceEnd, 0, 0, 0, ry, walkway).glow = 1;
    }
    put(p.westFrame, 0, 0, 0);
    put(p.westApron, 0, 0, 0, 0, walkway).glow = 1;
    // The panes, one a bay and tier on every wall, all one geometry: the long sides facing -x / +x, the ends -z / +z.
    // The lower tier's panes glow their sheen; the lite set (Canvas 2D, which sorts its translucent faces by depth and
    // drew the bands over the sill) keeps plain panes there.
    const list = layout(lite), paneNodes = list.map(d => {
      const low = d.tier === 0 && !lite, n = put(low ? p.paneLow : p.pane, d.x, d.y0, d.z, d.ry);
      n.scale.y = d.y1 - d.y0; n.scale.z = d.len; if (low) n.glow = 1;
      return n;
    });
    for (const s of [1, -1]) for (const z of COLUMN_Z) {
      if (s > 0 && z === 0) continue;
      const pier = columnX(s,z);
      put(p.abacus, pier, 0, z);
      if (p.sconce) { const x = pier - s * .41, ry = s > 0 ? 0 : Math.PI; put(p.sconce, x, SCONCE_Y, z, ry); const f = put(p.flame, x, SCONCE_Y, z, ry); f.glow = 1; flames.push(f); }
    }
    for (const [x, z] of CUPS) put(p.cup, x, 0, z).glow = 1;
    put(p.portal, 0, 0, 0);
    const cells=fractureSet(lite), perPane=lite ? cells.length : SHARDS_PER;
    const shards=[], slots=[], ages=new Float64Array(MAX_BROKEN), slotOf=new Int8Array(list.length).fill(-1);
    // Position, velocity, angular velocity, three local scales and release time. No allocations on a hit or frame.
    const stride=13, motion=new Float64Array(MAX_BROKEN*perPane*stride);
    for (let s=0;s<MAX_BROKEN;s++) {
      const sides=[put(null,0,0,0),put(null,0,0,0)];
      slots.push({id:-1,left:0,right:0,sides});
      for(let j=0;j<perPane;j++){const n=put(null,0,0,0);n.quaternion=Q.create();n.visible=false;shards.push(n);}
    }
    const pieceOfPane = (node,d,left,right,height) => {
      const middle=(left+right)/2;
      node.position.x=d.cx+d.ux*middle; node.position.y=d.y0; node.position.z=d.cz+d.uz*middle;
      node.rotation.y=d.ry; node.scale.z=right-left; node.scale.y=height;
    };
    const heal = s => {
      const slot=slots[s], d=list[slot.id], n=paneNodes[d.id];
      pieceOfPane(n,d,-d.halfW,d.halfW,d.y1-d.y0); n.visible=true;
      slot.sides[0].geometry=slot.sides[1].geometry=null;
      for(let j=0;j<perPane;j++){const sh=shards[s*perPane+j];sh.visible=false;sh.geometry=null;}
      slotOf[d.id]=-1;slot.id=-1;ages[s]=0;
    };
    let seq=0;
    const intact=id=>slotOf[id]<0;
    const shatter=(id,point,velocity,seed)=>{
      if(!Number.isInteger(id) || !list[id] || !intact(id))return false;
      let s=slots.findIndex(slot=>slot.id<0);
      if(s<0){s=ages[0]>=ages[1]?0:1;heal(s);}
      const d=list[id], slot=slots[s], n=paneNodes[id], sd=seed ?? ++seq;
      const ix=point?.x ?? d.cx, iy=point?.y ?? d.cy, iz=point?.z ?? d.cz;
      const along=(ix-d.cx)*d.ux+(iz-d.cz)*d.uz, center=d.cx*d.ux+d.cz*d.uz;
      let left=-d.halfW,right=d.halfW;
      for(const member of d.members){const u=member-center;if(u<along)left=u;else{right=u;break;}}
      slot.id=id;ages[s]=0;slot.left=left;slot.right=right;slotOf[id]=s;n.visible=false;
      for(let j=0;j<2;j++){
        const a=j?right:-d.halfW,b=j?d.halfW:left,side=slot.sides[j];
        if(b>a){side.geometry=n.geometry;side.glow=n.glow;pieceOfPane(side,d,a,b,d.y1-d.y0);}
      }
      const vx=velocity?.x ?? d.nx,vy=velocity?.y ?? 0,vz=velocity?.z ?? d.nz;
      const width=right-left,height=d.y1-d.y0, yaw=Math.atan2(-d.uz,d.ux);
      for(let j=0;j<perPane;j++){
        const i=s*perPane+j,m=i*stride,h=j*13,sh=shards[i],cell=cells[j];
        const u=cell ? left+cell.x*width : Math.max(left,Math.min(right,along+(hash(sd,h)-.5)*.72));
        const y=cell ? d.y0+cell.y*height : Math.max(d.y0,Math.min(d.y1,iy+(hash(sd,h+1)-.5)*.65));
        const du=u-along,dy=y-iy,dist=Math.sqrt(du*du+dy*dy),near=Math.exp(-1.35*dist);
        const transfer=(cell ? .08+.72*near : .35+.58*hash(sd,h+3)), spread=(.2+near)*hash(sd,h+4);
        sh.position.x=motion[m]=d.cx+d.ux*u; sh.position.y=motion[m+1]=y; sh.position.z=motion[m+2]=d.cz+d.uz*u;
        motion[m+3]=vx*transfer+d.ux*du*spread;motion[m+4]=vy*transfer+dy*spread;
        motion[m+5]=vz*transfer+d.uz*du*spread;
        const spin=(cell?3:9)*(1+near);
        motion[m+6]=(hash(sd,h+6)-.5)*spin;motion[m+7]=(hash(sd,h+7)-.5)*spin;motion[m+8]=(hash(sd,h+8)-.5)*spin;
        const size=.55+hash(sd,h+9);
        sh.scale.x=motion[m+9]=cell?width:size;sh.scale.y=motion[m+10]=cell?height:size;sh.scale.z=motion[m+11]=cell?1:size;
        motion[m+12]=cell ? Math.min(.17,dist*(.018+.018*hash(sd,h+10))) : 0;
        sh.geometry=cell?cell.geometry:p.shard;
        Q.fromEuler(sh.quaternion,0,yaw,0);sh.visible=true;
      }
      return true;
    };
    const update=dt=>{
      for(let s=0;s<slots.length;s++){
        const slot=slots[s];if(slot.id<0)continue;
        const before=ages[s],t=ages[s]+=dt,d=list[slot.id],n=paneNodes[d.id];
        if(t>=HEAL_AFTER+HEAL_TIME){heal(s);continue;}
        if(t>=HEAL_AFTER){
          const v=(t-HEAL_AFTER)/HEAL_TIME;
          pieceOfPane(n,d,slot.left,slot.right,Math.max(.001,(d.y1-d.y0)*v*v*(3-2*v)));n.visible=true;
        }
        for(let j=0;j<perPane;j++){
          const i=s*perPane+j,m=i*stride,sh=shards[i];
          if(!sh.visible)continue;
          if(t>=SHARD_LIFE){sh.visible=false;continue;}
          const elapsed=t-Math.max(before,motion[m+12]);if(elapsed<=0)continue;
          // Substeps keep a chip from skipping the sill or bouncing harder on a slow display.
          const steps=Math.max(1,Math.ceil(elapsed*120)),h=elapsed/steps;
          for(let k=0;k<steps;k++){
            motion[m]+=motion[m+3]*h;motion[m+2]+=motion[m+5]*h;
            motion[m+1]+=(motion[m+4]-.5*9.81*h)*h;motion[m+4]-=9.81*h;
            const floor=supportAt(motion[m],motion[m+2])+.014;
            if(motion[m+1]<floor){
              motion[m+1]=floor;motion[m+4]=motion[m+4]<-.7 ? -motion[m+4]*.21 : 0;
              const friction=Math.exp(-12*h);motion[m+3]*=friction;motion[m+5]*=friction;
              motion[m+6]*=friction;motion[m+7]*=friction;motion[m+8]*=friction;
              if(motion[m+4]===0) {const q=sh.quaternion, blend=1-Math.exp(-14*h); // Settle flat, shortest rotation of the local normal to the deck.
                const nx=2*(q[0]*q[2]+q[3]*q[1]), ny=2*(q[1]*q[2]-q[3]*q[0]), nz=1-2*(q[0]*q[0]+q[1]*q[1]);
                const sign=ny>=0?1:-1;motion[m+6]-=nz*sign*blend*4;motion[m+8]+=nx*sign*blend*4;
              }
            }
            turn(sh.quaternion,motion,m+6,h);
          }
          sh.position.x=motion[m];sh.position.y=motion[m+1];sh.position.z=motion[m+2];
          const fade=Math.min(1,(SHARD_LIFE-t)/.32);
          sh.scale.x=motion[m+9]*fade;sh.scale.y=motion[m+10]*fade;sh.scale.z=motion[m+11]*fade;
        }
      }
    };
    const broken = () => { let k = 0; for (let s = 0; s < MAX_BROKEN; s++) if (slots[s].id >= 0) k++; return k; };
    const shardsOut = () => { let k = 0; for (let i = 0; i < shards.length; i++) if (shards[i].visible) k++; return k; };
    // Every pane whole and every shard pooled at once, for a scene's leave.
    const reset = () => { for (let s = 0; s < MAX_BROKEN; s++) if (slots[s].id >= 0) heal(s); };
    const dispose = () => { reset(); while (root.children.length) S.removeChild(root, root.children[root.children.length - 1]); };
    return { root, walkway, glass, flames, shardNodes:shards, dispose, panes: () => list, blockers, shatter, update, intact, broken, shards: shardsOut, reset };
  };
  // `balustrade` (a run of the walkway's rail, newels and balusters) and `moonlit` dress the chapel's bridge in the same family.
  BL.pokerGlazing = Object.freeze({ barDoor, barHeadroom, barGlass, OPEN, OPEN_TOP, BRIDGE_X, BRIDGE_HALF, SIDE_X, WEST_X, innerSideX, END_Z, SILL_TOP, HEAD, TRANSOM_Y, SILL, TERRACE, RAIL, columnX, COLUMN_X, COLUMN_Z, SCONCE_Y, CUPS, PORTAL_Z, BOARD_Y, BOARD_Z,
    supportAt, HEAL_AFTER, HEAL_TIME, SHARD_LIFE, SHARDS_PER, SHARD_CAP, MAX_BROKEN, sidePosts, endPosts, parts, panes, blockers, build, balustrade: run, moonlit });
})();
