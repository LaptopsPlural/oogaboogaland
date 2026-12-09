// Rooms off the Ember Den floor. Door landings and walk limits use the same room coordinates as the art.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene;
  const GOLD = "#b8893b", LACQUER = "#191713", IVORY = "#efe6d2", WALNUT = "#3c271e", ICE = "#9cc9e3";
  const ROOMS = [
    { name: "Cypherpunk Lounge", x: BL.pokerCrossing.X, z: BL.pokerCrossing.CHAPEL_Z, y: 0, ...BL.pokerCrossing.CHAPEL },
    { name: "Cold Storage", x: 1, z: 0, y: -23, w: 13, d: 11, h: 5 },
    { name: "High Rollers", x: -6, z: -53.25, y: 15.2, w: 40, d: 32.5, h: 6 }
  ];
  // Where the secret way's tube comes up in Cold Storage, local to ROOMS[1]: near the front wall, clear of the plinth.
  const TUBE = Object.freeze({ x: -4.3, z: 3.2 });
  // Cold Storage's two alcoves, local to ROOMS[1]: each mouth on the side arch's collider line, set into the wall
  // behind it, and facing the room (a node's yaw turns +z to (sin yaw, cos yaw)). They stand 1 m toward the front,
  // where a walker reaches the mouth clear of the chairs at z -0.4 and of the tube.
  const ALCOVES = Object.freeze({ satoshi: Object.freeze({ x: -5.5, z: 1, yaw: Math.PI / 2 }), coin: Object.freeze({ x: 5.5, z: 1, yaw: -Math.PI / 2 }) });
  const club = ROOMS[2], shaft = BL.pokerVault.LIFT;
  const onDeck = (x,z) => Math.abs(x-club.x)<=club.w/2 && Math.abs(z-club.z)<=club.d/2;
  const onBridge = (x,z) => Math.abs(x-shaft.x)<=2.25 && z>=-37 && z<=-34.25;
  const roofHeight = (x,z,lite) => {
    if (Math.abs(x-shaft.x)<=shaft.half && Math.abs(z-shaft.z)<=shaft.half) return club.y+4.2;
    if (onDeck(x,z) || onBridge(x,z)) return club.y;
    return BL.pokerVault.surfaceAt(x,lite);
  };
  // The hearth's light in the chapel, from the middle of the hearth wall: across, up from the floor, out into the nave.
  const HEARTH_LIGHT = Object.freeze({ x: 0, y: 2.08, z: 2.78 });
  // From, to, local x/z of the control, and local x/z where the player arrives. -1 is the main floor.
  const DOORS = [
    [-1, 0, ROOMS[0].x, BL.pokerCrossing.FRONT_Z, 0, 3.5, "Chapel"],
    [-1, 1, -6, -68.35, 0, 3.5, "Cold Storage"],
    [-1, 2, shaft.x-1.9, -29.47, shaft.x-club.x, -38.7-club.z, "High Rollers"],
    [0, -1, 0, 5.1, -19.53, -34.0, "Back to the bar"],
    [1, -1, 0, 5.1, -6, -66, "Back to the treasury"],
    [2, -1, shaft.x-club.x-1.9, -34.65-club.z, shaft.x, -27.5, "Gaming floor"],
    [0, 0, .035, BL.pokerLoungeStone.tableZ(ROOMS[0])-.43, 0, 0, "Founders pass"]
  ];
  const mesh = (w, h, d, color, x, y, z, emissive = 0) => M.box({ w, h, d, color, emissive, offset: { x, y, z } });
  const add = (parent, geometry, x = 0, y = 0, z = 0) => {
    const n = S.createNode({ geometry, position: { x, y, z } }); S.addChild(parent, n); return n;
  };
  const letters = (text, cell, color, x, y, z) => {
    const g = BL.poolModels.carve(text, { joined:true, cell, color, emissive: 0.5 }); return M.moved(g.geometry, x - g.width / 2, y, z);
  };
  const cache = M.scopedMap();
  const interior = (id, lite) => {
    const key = id + ":" + lite;
    if (cache.has(key)) return cache.get(key);
    const r = ROOMS[id], a = r.w / 2, b = r.d / 2, ice = id === 1;
    const seats=[];
    const trim = ice ? "#7297ae" : GOLD, wall = ice ? "#263c4d" : LACQUER, parts = [], solids = [];
    const slab = (x, y, z, w, h, d, c, glow = 0) => parts.push(mesh(w, h, d, c, x, y, z, glow));
    const solid = (x, z, w, d) => solids.push({ x, z, w: w / 2, d: d / 2 });
    const bevel = (w, h, d, color, x, y, z, radius) => M.bevelBox({ w, h, d, color, bevel: radius, offset: { x, y, z } });
    const rail = (x, y, z, xx, yy, zz, width, color) => parts.push(M.beam(x, y, z, xx, yy, zz, width, color));
    const chair = (x, z, yaw, c) => {
      const seat = M.merge(bevel(0.96, 0.22, 0.88, WALNUT, 0, 0.24, 0, 0.05),
        bevel(0.79, 0.21, 0.69, c, 0, 0.44, 0.07, 0.08), bevel(0.89, 0.8, 0.24, c, 0, 0.71, -0.33, 0.09),
        bevel(0.13, 0.28, 0.7, c, -0.43, 0.54, 0.02, 0.05), bevel(0.13, 0.28, 0.7, c, 0.43, 0.54, 0.02, 0.05),
        mesh(0.73, 0.14, 0.65, trim, 0, 0.1, 0));
      if(ice){
        const tuft=[];
        for(let i=0;i<(lite?5:11);i++){
          const dx=(i/(lite?4:10)-.5)*.7;
          tuft.push(M.beam(dx,.93,-.16,dx*.94,.55+.04*Math.cos(i),-.10,.082,i%3?"#ced8d8":"#a1b6bf"));
        }
        parts.push(M.moved(M.turnedY(M.merge(...tuft),yaw),x,0,z));
      }
      parts.push(M.moved(M.turnedY(seat,yaw),x,0,z));
      solid(x, z, 1.05, 1.05);
    };
    const cylinder = (x, z, profile, c, glow = 0) => parts.push(M.moved(M.lathe({ profile, color: c, segments: lite ? 8 : 16, emissive: glow }), x, 0, z));
    // Canvas 2D sorts whole faces, so in Cold Storage the floor stops at the alcoves' mouths and a strip carries it on
    // beneath each: one slab across the room would sort nearer than, and paint over, the foot of everything in them.
    // Each strip is cut short either side of its alcove too, or seen from close by its long run sorts over the alcove.
    if (ice && lite) {
      slab(0, -0.14, 0, r.w - 2, 0.28, r.d, "#315267");
      for (const al of [ALCOVES.satoshi, ALCOVES.coin])
        for (const [z0, z1] of [[-b, al.z - 1.2], [al.z - 1.2, al.z + 1.2], [al.z + 1.2, b]]) slab(Math.sign(al.x) * (a - 0.5), -0.14, (z0 + z1) / 2, 1, 0.28, z1 - z0, "#315267");
    } else slab(0, -0.14, 0, r.w, 0.28, r.d, ice ? "#315267" : "#354c32");
    if (!ice) {
      // The two-sided hearth mural covers the back wall. A room-height backing
      // face sorts over half that painting when Canvas sees it through the door.
      if(!lite)slab(0, r.h / 2, -b, r.w, r.h, 0.22, wall);
      // The front wall stands separately so the bar shelf can look into the same room.
      for (const s of [-1, 1]) {
        slab(s * a, r.h / 2, 0, 0.22, r.h, r.d, wall);

      }
      // The lounge vault opens between its marble ribs onto the casino sky.
    }
    if (id === 0) {
      // The exterior masonry backs the entrance glass. The nave shares that wall when the doors open.
      const firstFitting=parts.length, halfDepth=r.d/4;
      parts.push(BL.pokerSpeakeasy.interior(lite,r.w/2,r.d/2));
      for(const side of [-1,1]){
        for(let j=0;j<=BL.pokerCathedral.bayCount;j++){
          const {x,z}=BL.pokerCathedral.pier(r,side,j);
          solid(x,z,1.7,1.7);
        }
        for(let j=0;j<BL.pokerCathedral.bayCount;j++){
          const shrine=BL.pokerCathedral.shrineAt(r,side,j);
          solid(shrine.x,shrine.z,2*shrine.w,2*shrine.d);
        }
      }
      solid(0,-b+1.76,11.55,3.32);
      // Split wood lies across the sloping grate, with a third log bridging the two.
      parts.push(BL.hubModels.log(-1.16,.54,-halfDepth+1.38,.84,.72,-halfDepth+1.04,.14,"#392922"),
        BL.hubModels.log(-.87,.67,-halfDepth+1.03,1.17,.53,-halfDepth+1.41,.13,"#493027"),
        BL.hubModels.log(-.55,.81,-halfDepth+1.06,.75,.76,-halfDepth+1.39,.105,"#372823"));
      const lounge=BL.pokerLoungeStone;
      lounge.sectional(seats,solid,r);
      for (let i=-3; i<=3; i++) rail(i*.39,.23,-halfDepth+1.54,i*.39,.53,-halfDepth+1.53,.038,GOLD);
      rail(-1.25,.50,-halfDepth+1.53,1.25,.50,-halfDepth+1.53,.038,GOLD);
      // The hearth and surrounding architectural fittings follow the enlarged room.
      for(let i=firstFitting;i<parts.length;i++){
        const verts=parts[i].verts;
        for(let j=0;j<verts.length;j++)verts[j]*=2;
      }
      for(const s of [-1,1]){
        const x=s*lounge.sideTableX,z=lounge.sideTableZ(r);
        parts.push(M.moved(M.merge(BL.pokerCathedral.pedestal()),x,0,z));
        solid(x,z,.98,.91);
      }
    } else if (ice) {
      // Drawer banks sit in shallow recesses in the far ice. Rime and inset metal catches articulate their faces.
      for (const side of [-1, 1]) {
        const x = side * 3.64, z = -b + 0.13;
        parts.push(bevel(2.82,1.83,0.42,"#1d3545",x,1.29,z,0.09));
        for (let row=0;row<3;row++) for (let col=0;col<3;col++) {
          const dx=x+(col-1)*0.91, y=0.73+row*0.56;
          parts.push(bevel(0.86,0.51,0.14,"#4a6479",dx,y,z+0.23,0.045));
          slab(dx,y+0.045,z+0.32,0.30,0.045,0.075,ICE,0.36);
        }
        solid(x,z,2.83,0.75);
        chair(side*4.15,-0.4,-side*1.55,"#aebfca");
        // Bound the lower arch where it meets a walker's shoulder.
        solid(side*(a-0.22),0,1.6,r.d);
        for (let i=0;i<8;i++) {
          const z=3.3-i*0.94, x=side*(1.22+1.08*Math.exp(-(z*z)/3));
          slab(x,0.017,z,0.12,0.026,0.22,"#ec973c",0.74);
        }
      }
      solid(0,0,3.18,3.18);
    }
    const built = { seats, geometry: BL.pokerMarble.staticMesh(M.merge(...parts)), solids };
    if (ice) {
      built.cavern = BL.pokerMarble.staticMesh(BL.pokerIce.cavern(r, lite, [ALCOVES.satoshi, ALCOVES.coin]));
      // The two alcoves' shells, plinth and pedestal in one static mesh in the room's frame; the figure and the coin's
      // pieces stay apart for the scene.
      const placed = (g, a) => M.moved(M.turnedY(g, a.yaw), a.x, 0, a.z), coin = BL.pokerIce.coinAlcove(lite), satoshi = BL.pokerIce.satoshiAlcove(lite);
      const shells = M.merge(placed(satoshi.shell, ALCOVES.satoshi), placed(coin.shell, ALCOVES.coin));
      shells.castShadow = false;
      built.alcoves = BL.pokerMarble.staticMesh(shells);
      // Canvas 2D only: the word and the rime, sorted nearer than the faces behind them (`pokerIce.FRONT_BIAS`).
      if (satoshi.front) {
        const front = M.merge(placed(satoshi.front, ALCOVES.satoshi), placed(coin.front, ALCOVES.coin));
        front.castShadow = false;
        built.alcoveFront = BL.pokerMarble.staticMesh(front);
      }
      built.figure = BL.pokerIce.satoshiFigure(lite);
      built.coin = coin;
      built.glyph = BL.pokerIce.glyph(lite);
      built.tube = BL.pokerIce.tube(lite);
    }
    cache.set(key, built);
    return built;
  };
  const fireplace=(room,r,lite)=>{
    const hearth=S.createNode({position:{x:0,y:0,z:-r.d/2},scale:{x:2,y:2,z:2}});
    S.addChild(room,hearth);
    const z=1.1;
    add(hearth,BL.pokerHearth.surround(BL.pokerHearth.crownY,lite),0,0,0);
    const fire=BL.pokerHearth.fire(lite);
    for(const p of fire.plumes){
      const node=add(hearth,p.geometry,p.x,.52,p.z+p.rz);
      node.scale.x=p.rx;node.scale.y=p.scaleY;node.scale.z=p.rz;
      node.rotation.y=Math.PI;
    }
    add(hearth,fire.behind,0,BL.pokerHearth.emblemY,.86);
    const coals=[];
    for(let k=0;k<37;k++){
      const x=1.29*Math.cos(k*2.4)*Math.sqrt((k+.5)/37),dz=.37*Math.sin(k*2.4)*Math.sqrt((k+.5)/37);
      coals.push(mesh(.12+(k%4)*.018,.069,.09,k%3?"#ac3a13":"#ffa13b",x,.45+(k%3)*.013,z+dz,k%3?.48:.88));
    }
    add(hearth,M.merge(...coals));
    const spark=mesh(.016,.034,.016,"#ffba58",0,0,0,1),sparks=[];
    spark.castShadow=false;
    for(let i=0;i<(lite?4:8);i++)sparks.push(add(hearth,spark));
    return (t,calm)=>{
      if(!room.visible)return 0;
      for(let i=0;i<sparks.length;i++){
        const n=sparks[i],life=(t*(.32+.035*(i%3))+i*.371)%1;
        n.visible=!calm && life>.04 && life<.95;
        if(!n.visible)continue;
        n.position.x=.82*Math.sin(i*12.9)+life*.12*Math.sin(t*1.67+i);
        n.position.y=.74+life*(.98+.40*Math.cos(i*2));
        n.position.z=1.25+.17*Math.cos(i*2.4)+.10*life*Math.sin(t+i);
        n.scale.x=n.scale.y=n.scale.z=Math.sin(Math.PI*life);
      }
      return fire.update(calm?0:t);
    };
  };
  const origin = i => i < 0 ? { x: 0, y: 0, z: 0 } : ROOMS[i];
  const build = (lite, storageDoor, den, onLoungeReady, prepare) => {
    let iceExhibit, glyph, figure, frozen, hearth, heirlooms, entry, wind, landscapes, exterior, gardenLife;
    const glasswork={};
    const chairs=[],roofSeats=[],windowLight=S.createNode({visible:false});
    windowLight.lights=new Float32Array(2*BL.pokerCathedral.bayCount*8);
    const root = S.createNode(), solids = [], targets = [], rooms = [];
    // The chapel is a whole second scene. Build it once on approach, or immediately for a room spawn.
    const lighting=new AbortController();
    const buildLounge=function* (slice){
      const r=ROOMS[0],entrance=rooms[0],g=interior(0,lite);
      entry=BL.pokerLoungeDoor.build(entrance,r,DOORS[0][3]-r.z-r.d/2);
      // The shut front leaves occlude the whole nave from the bridge and the forecourt. Keep the
      // doorway and its moving leaves drawable while Canvas skips the room behind them.
      const room=lite ? add(entrance,null) : entrance;
      room.geometry=g.geometry;solids[0]=g.solids;
      S.addChild(room,windowLight);
      if(!g.lawn)g.lawn=yield* BL.pokerLoungeGrass.buildSteps(r,lite,g.solids,slice);
      const meadow=BL.pokerLoungeGrass.install(room,r,g.lawn,lite);
      yield* BL.buildTasks.pause(slice);
      const {windows,rect}=BL.pokerLoungeStone.outfit(room,r,lite,windowLight);
      glasswork.windows=windows;
      wind=(time,calm,tier)=>{meadow(time,calm,tier);heirlooms.sway(time,calm);};
      // Crop the bookmatched marble at the edges of each wall.
      const pitch=3.64;
      const wall=(cx,cz,yaw,left,right,base,top,halfSpan)=>{
        // Keep a full panel on the centerline.
        // Door openings crop this same grid, so their jambs match on both sides.
        const columns=2*Math.round(halfSpan/pitch-.5)+1;
        const width=2*halfSpan/columns;
        const dx=Math.cos(yaw),dz=-Math.sin(yaw);
        for(let j=Math.floor(base/pitch);j<Math.ceil(top/pitch);j++){
          const v=j*pitch;
          for(let i=Math.floor(left/width+.5);i<Math.ceil(right/width+.5);i++){
            const u=(i-.5)*width;
            const paper=BL.pokerSpeakeasy.wallTile(Math.max(0,(left-u)/width),Math.max(0,(base-v)/pitch),
              Math.min(1,(right-u)/width),Math.min(1,(top-v)/pitch));
            const tile=add(room,paper,cx+dx*u,v,cz+dz*u);
            tile.rotation.y=yaw;tile.scale.x=width;tile.scale.y=pitch;
          }
        }
      };
      const a=r.w/2,b=r.d/2,top=r.h-.12;
      for(const side of [-1,1])wall(side*(a-.15),0,-side*Math.PI/2,.14-b,b-.14,.02,top,b-.14);
      for(const seat of g.seats){
        const chair=add(room,seat.geometry,seat.x,0,seat.z); chair.rotation.y=seat.yaw; chair.chaiseExtension=seat.extension; chairs.push(chair);
      }
      yield* BL.buildTasks.pause(slice);
      hearth=fireplace(room,r,lite);
      const {table,toys,blanket}=BL.pokerLoungeStone.firesideTable(room,r);
      yield* BL.buildTasks.pause(slice);
      heirlooms=yield* BL.pokerLoungeHeirlooms.createSteps(room,r,lite,g.solids,blanket,slice,windowLight);
      const gardens=S.createNode({position:{x:r.x,y:r.y,z:r.z}});
      gardenLife=yield* BL.pokerLoungeExterior.gardenSteps(gardens,r,lite,slice);
      const occluders=chairs.concat(table,toys,heirlooms.treeOccluders,heirlooms.items.filter(prop=>prop.footprint).map(prop=>prop.node));
      landscapes=BL.pokerTimelineGlass.install(room,r,windowLight,windows,rect,occluders,lite,g.lawn.ground,lighting.signal,glasswork);
      // The chapel's outside and its island stand in the world with the nave, seen from the hall and the bridge.
      // Built after the glass install: it hangs copies of the finished glasswork (windows, end murals, vault) and the entry's leaves.
      if(exterior)S.removeChild(root,exterior);
      exterior=BL.pokerLoungeExterior.build(r,glasswork,entry,lite).root;
      S.addChild(exterior,gardens);S.addChild(root,exterior);
      const surfaces=new Set();
      const gather=node=>{if(node.geometry)surfaces.add(node.geometry);for(const child of node.children)gather(child);};
      gather(entrance);gather(exterior);
      for(const geometry of surfaces){
        prepare(geometry);
        yield* BL.buildTasks.pause(slice);
      }
      onLoungeReady?.(heirlooms,landscapes,chairs,entry);
    };
    const lounge=BL.doorReady.create({code:"poker",scope:"poker",steps:buildLounge});
    const high=BL.highRollers.build(root,lite);
    ROOMS.forEach((r, i) => {
      if(i===2){rooms.push(high.deck);solids.push(high.solids);return;}
      if(i===0){
        rooms.push(add(root,null,r.x,r.y,r.z));solids.push([]);return;
      }
      const g = interior(i, lite), room = add(root, g.geometry, r.x, r.y, r.z);
      rooms.push(room); solids.push(i===1 ? g.solids.slice() : g.solids);
      if (g.cavern) {
        add(room, g.cavern);
        iceExhibit=BL.pokerIceChain.exhibit(room,solids[i]);
        add(room, g.tube, TUBE.x, 0, TUBE.z);
        glyph = add(room, g.glyph, 0, 2.22, 0);
        add(room, g.alcoves);
        if (g.alcoveFront) add(room, g.alcoveFront).depthBias = -BL.pokerIce.FRONT_BIAS;
        const s = ALCOVES.satoshi, c = ALCOVES.coin, anchor = add(room, null, c.x, 0, c.z), C = BL.pokerIce.COIN;
        figure = add(room, g.figure, s.x, 0, s.z); figure.rotation.y = s.yaw; anchor.rotation.y = c.yaw;
        frozen = { coin: add(anchor, g.coin.coin, 0, C.y, C.z), coinIce: add(anchor, g.coin.coinIce, 0, C.y, C.z),
          padlock: add(anchor, g.coin.padlock, 0, C.y - 0.17, C.z + C.block[2] / 2 + 0.032), bolts: add(anchor, g.coin.bolts) };
        frozen.bolts.visible = false;
      }
    });
    const {car,liftPose,guards,showStaff,disposeStaff}=BL.highRollers.lift(root,add,mesh);
    const roofScope=BL.pokerTerrace.mount({x:-6,y:club.y+1.62,z:-68});
    high.solids.push({x:0,z:-14.75,w:.62,d:.62});
    S.addChild(root,roofScope.root);
    // The chapel's own door is no control of the hall's, so it keeps an empty place among the targets as the way back
    // to the bar does.
    const facade=BL.pokerTimelineGlass.facade(root,lite);
    DOORS.forEach(([from, to, x, z, , , label], i) => {
      if (i === 0 || i === 3) { targets.push(S.createNode()); return; }
      if (i === 1) { targets.push(storageDoor); return; }
      const p = origin(from);
      if (i === 6) {
        const card = add(root, BL.pokerSpeakeasy.passCard(), p.x + x, p.y + .539, p.z + z);
        card.rotation.x=-Math.PI/2;card.rotation.y=.20;
        targets.push(card); return;
      }
      const parts = [mesh(1.9, 0.51, 0.12, LACQUER, 0, 0, 0), mesh(1.94, 0.045, 0.15, GOLD, 0, 0.27, 0),
        letters(label, Math.min(0.072, 0.44 / label.length), IVORY, 0, 0.09, -0.055)];
      const n = add(root, M.merge(...parts), p.x + x, p.y + 1.55, p.z + z);
      if (i === 3 || i === 4 || i===5) n.rotation.y = Math.PI;
      targets.push(n);
    });
    const gate=targets[2], meter=add(gate,mesh(1.92,.26,.13,LACQUER,0,-.42,0));
    BL.pokerClub.line(meter,0,-.44,1.74,16,.075)("100000 CHIPS");
    // The two closed rooms have opaque walls behind the bar. The rooftop is visible from outside.
    const show = id => {
      if(id===0 && !BL.offlineLoungePack && !lounge.ready)lounge.step(Infinity);
      if(id!==0)windowLight.visible=false;
      facade.visible=id<=0;
      rooms[2].visible = roofScope.root.visible = id !== 1;
      for (let i = 0; i < 2; i++) rooms[i].visible = i === id;
      for (let i = 0; i < targets.length; i++) targets[i].visible = i !== 0 && i !== 3 && DOORS[i][0] === id && (i !== 6 || !den.pass);
    };
    // Build in slices even if a flying visitor reaches the far end before the chapel is ready.
    const approach=(position,id)=>{
      if(lounge.ready || id!==-1 || BL.offlineLoungePack)return;
      const C=BL.pokerCrossing,out=C.zoneAt(position.x,position.z)!==C.ZONE.HALL;
      if(out || Math.abs(position.y)<6 && Math.hypot(position.x-C.X,position.z-C.HEAD_Z)<8)lounge.step(4);
    };
    // The chapel built at once, for a spawn inside it or out on the crossing.
    const finish=()=>{if(!lounge.ready && !BL.offlineLoungePack)lounge.step(Infinity);};
    // The nave drawn with the hall's view of it: inside, or through the open doors from the island.
    const nave=on=>{rooms[0].visible=windowLight.visible=on;};
    // The rooftop and its telescope, hidden with the rest of the hall's side behind the fog bank.
    const roofShown=on=>{rooms[2].visible=roofScope.root.visible=on;};
    const chapelView=eye=>{if(windowLight.visible)heirlooms?.view(eye);};
    show(-1);
    const dispose=()=>{
      lighting.abort();lounge.reset();heirlooms?.dispose();disposeStaff();
      for(const table of high.blackjack)table.agent.dispose();
      for(const dealer of high.dealers)dealer.dispose();
    };
    return { root, solids, targets, chairs, roofSeats, car, liftPose, showStaff, approach, finish, nave, roofShown, dispose, get ready(){return lounge.ready;}, get facadeReady(){return lounge.ready && glasswork.entranceSettled===true;}, get exterior(){return exterior;}, get hearth(){return hearth;}, get wind(){return wind;}, get gardenLife(){return gardenLife;},
      get heirlooms(){return heirlooms;}, get landscapes(){return landscapes;}, get entry(){return entry;}, get projector(){return windowLight.visible?windowLight.projector:null;}, windowLights:windowLight.lights, chapelView, iceExhibit, glyph, figure, frozen, roofScope, high, guards, show };
  };
  // Test the whole walking segment against furniture expanded by the visitor's body radius.
  const clear = (set, r, ax, az, bx, bz, radius, bounds = true) => {
    ax -= r.x; az -= r.z; bx -= r.x; bz -= r.z;
    if (bounds && (Math.abs(bx) > r.w / 2 - radius - 0.14 || bz < -r.d / 2 + radius + .14 || r !== ROOMS[0] && bz > r.d / 2 - radius - .14)) return false;
    for (const f of set) {
      const dx = bx - ax, dz = bz - az, w = f.w + radius, d = f.d + radius;
      if (Math.max(ax, bx) <= f.x - w || Math.min(ax, bx) >= f.x + w || Math.max(az, bz) <= f.z - d || Math.min(az, bz) >= f.z + d) continue;
      if (Math.abs(dx * (az - f.z) - dz * (ax - f.x)) < Math.abs(dx) * d + Math.abs(dz) * w || !dx && !dz) return false;
    }
    return true;
  };
  // The chapel's own walk, for a step inside it or through its door (the island and the bridge outside are the
  // crossing's, poker-crossing.js): between the inner leaves while they stand part shut, through the door's slot in the
  // front wall, then clear of the nave's furniture. A diagonal cannot cut either jamb.
  const loungeWalk=(salons,ax,az,bx,bz,radius)=>{
    const r=ROOMS[0],sill=r.z+r.d/2,front=sill-radius-.14,half=BL.pokerLoungeDoor.half,plane=sill+.085;
    // A step wholly clear of the nave and of the doorway's mouth is the crossing's alone.
    const near=(x,z)=>Math.abs(x-r.x)<r.w/2 && z<=sill && z>=sill-r.d || Math.abs(x-r.x)<half+radius && z>sill && z<=plane+radius+.14;
    if(!near(ax,az) && !near(bx,bz))return true;
    const slope=az===bz?0:(bx-ax)/(bz-az);
    // Whether `ok` holds where the step meets z0 and z1 (both ends of a step along x).
    const span=(z0,z1,ok)=>az===bz?ok(ax)&&ok(bx):ok(ax+slope*(z0-az))&&ok(ax+slope*(z1-az));
    const lo=Math.max(Math.min(az,bz),plane-radius-.14),hi=Math.min(Math.max(az,bz),plane+radius+.14);
    if(lo<=hi){
      const limit=(salons.entry?salons.entry.gap:0)-radius;
      if(!span(lo,hi,x=>Math.abs(x-r.x)>=half || Math.abs(x-r.x)<=limit))return false;
    }
    const low=Math.max(front,Math.min(az,bz)),high=Math.min(sill,Math.max(az,bz));
    if(low<=high && !span(low,high,x=>Math.abs(x-r.x)<=half-radius))return false;
    if(Math.min(az,bz)>=front)return true;
    return clear(salons.solids[0],r,az>front?ax+slope*(front-az):ax,Math.min(front,az),
      bz>front?ax+slope*(front-az):bx,Math.min(front,bz),radius);
  };
  BL.pokerSalons = Object.freeze({ ROOMS, DOORS, HEARTH_LIGHT, TUBE, ALCOVES, build, clear, loungeWalk, roofHeight, onDeck, onBridge });
})();
