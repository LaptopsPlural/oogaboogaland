// The Ember Den's Bitcoin showpieces. All motion shares the scene clock and a fixed set of nodes.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene;
  const BRASS = "#b8893b", LIGHT = "#e2c88d", BLACK = "#17140f", ORANGE = "#f7931a";
  const MOON_RADIUS = 26;
  const cache = M.scopedMap();
  const box = (x, y, z, w, h, d, color, emissive = 0) => M.box({ w, h, d, color, emissive, offset: { x, y, z } });
  const turn = (profile, color, segments, emissive = 0) => M.lathe({ profile, color, segments, emissive });
  const child = (root, geometry, x = 0, y = 0, z = 0) => {
    const n = S.createNode({ geometry, position: { x, y, z } });
    S.addChild(root, n);
    return n;
  };

  // The low-resolution map keeps the crater chain visible on Canvas and while the full atlas decodes.
  // Both maps use east-positive longitude, north at the top, with the near side centred on local +z.
  const lunarSurface = (sparse, canvas) => {
    const key = "luna-" + sparse + "-" + canvas;
    if (cache.has(key)) return cache.get(key);
    const map = BL.pokerMoonMap, land = M.geometry();
    const cols = sparse ? 64 : 96, rows = cols / 2, radius = MOON_RADIUS;
    const samples = map.fallback;
    const nibble = offset => {
      const digit = samples.charCodeAt(offset);
      return digit <= 57 ? digit - 48 : (digit | 32) - 87;
    };
    const sample = (u, v, channel) => {
      const x = Math.floor(u * map.width) % map.width, y = Math.min(map.height - 1, Math.floor(v * map.height));
      const at = (y * map.width + x) * 4 + channel * 2;
      return nibble(at) * 16 + nibble(at + 1);
    };
    land.normals = [];
    // The overlapping basins interrupt the silhouette as they turn toward the limb.
    for (let j = 0; j <= rows; j++) {
      const v = j / rows, lat = Math.PI * (0.5 - v), cosLat = Math.cos(lat), y = Math.sin(lat);
      for (let i = 0; i < cols; i++) {
        const u = i / cols, lon = (u - 0.5) * Math.PI * 2;
        const r = radius - 1.6 * sample(u, v, 1) / 255;
        const x = Math.sin(lon) * cosLat, z = Math.cos(lon) * cosLat;
        M.pushVert(land, x*r, y*r, z*r);
        land.normals.push(x, y, z);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = (i + 1) % cols, a = j*cols, b = a+cols;
      const face = j === 0 ? [a+i, b+i, b+k] : j === rows-1 ? [a+i, b+i, a+k] : [a+i, b+i, b+k, a+k];
      const u = (i + 0.5) / cols, v = (j + 0.5) / rows;
      const tone = sample(u, v, 0);
      M.face(land, face, [tone, tone, Math.min(255, tone + 3)], { emissive: 0.76 });
    }
    land.castShadow = false; land.fogPierce = 1;
    if (!canvas && typeof Image === "function") {
      const image = new Image();
      image.onload = () => { land.imageSurface = { canvas: image, version: 1, rect: [0,0,1,1], lunar: true, smooth: true }; };
      image.src = map.jpeg;
    }
    BL.pokerMarble.staticMesh(land);
    cache.set(key, land); return land;
  };
  const hangMoon = (rig, sparse, canvas) => {
    const p = rig.parts.planets.find(planet => planet.key === "giant");
    // Replace Jupiter's complete local assembly, including moons and ring bands, in this room's rig.
    for (let i=rig.parts.spins.length-1;i>=0;i--) {
      if (rig.parts.spins[i].node.parent === p.ringNode) rig.parts.spins.splice(i,1);
    }
    for (const m of p.moons) rig.parts.moons.splice(rig.parts.moons.indexOf(m),1);
    for (const n of p.node.children.slice()) S.removeChild(p.node, n);
    const frame = S.createNode(); S.addChild(p.node, frame);
    frame.rotation.y = Math.atan2(-p.dir[0], -p.dir[2]);
    frame.rotation.x = Math.asin(p.dir[1]);
    const globe = child(frame, lunarSurface(sparse, canvas));
    const hole = rig.parts.blackHole = BL.pokerBlackHole.create(rig.parts.still, MOON_RADIUS, canvas);
    const update = rig.update;
    // The original giant turned 0.05 radians per second. Its polar axis stays fixed as the marking rotates out of sight.
    rig.update = (dt, t, opts) => {
      update(dt, t, opts);
      hole.update(dt);
      globe.rotation.y = (globe.rotation.y + dt * 0.05) % (2 * Math.PI);
    };
  };

  // Blocks depart along the north-south diameter of the entrance lake.
  const LANE_SPLIT = 29.88, BIRTH = LANE_SPLIT + .34;
  const {spans,outletBed,bankAt,FORK,BANK,CHANNEL_HALF,OUTLET,TRACK_Y} = BL.pokerFloor.gallery;
  const POOL = BL.pokerFloor.MEDALLIONS[1], GLASS_BOTTOM = BL.pokerFloor.TOP;
  const HEADROOM = .028, WATER_Y = GLASS_BOTTOM-HEADROOM, EDGE = .12, PANE_Y = GLASS_BOTTOM+.032;

  const fanAt = z => {
    const t = Math.max(0, Math.min(1, (LANE_SPLIT-z)/2.6));
    return t*t*(3-2*t);
  };
  // A four-metre loop wraps from the bed onto either bank. Projecting diagonally
  // across the section gives upright walls and the flat bed the same glyph scale.
  const CODE_LENGTH=4, CODE_WIDTH=9, DIAGONAL=Math.SQRT1_2;
  const channelLining = lite => {
    const tiles=new Map(), panels=[];
    let straightMesh;
    const ink=[210,199,183], tileAt=z=>Math.floor((z-WELL.near)/CODE_LENGTH)*CODE_LENGTH+WELL.near;
    const strip=(a,b,c,d)=>{
      const length=Math.max(b[2]-a[2],c[2]-d[2]);
      const cuts=[0,1];
      for(let z=tileAt(a[2])+CODE_LENGTH;z<Math.max(b[2],c[2])-1e-6;z+=CODE_LENGTH)
        cuts.push((z-a[2])/length);
      const steps=lite?Math.ceil(length/.48):1;
      for(let k=1;k<steps;k++)cuts.push(k/steps);
      cuts.sort((x,y)=>x-y);
      const mix=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t);
      for(let k=1;k<cuts.length;k++){
        const lo=cuts[k-1],hi=cuts[k];if(hi-lo<1e-6)continue;
        const start=tileAt(a[2]+length*(lo+hi)/2);
        let g=tiles.get(start);
        if(!g){g=M.geometry();g.castShadow=false;tiles.set(start,g);}
        const points=[mix(a,b,lo),mix(a,b,hi),mix(d,c,hi),mix(d,c,lo)];
        M.face(g,points.map(([x,y,z])=>M.pushVert(g,(x+y)*DIAGONAL,z-start,(x-y)*DIAGONAL)),ink,{emissive:.85});
      }
    };
    const section=(za,zb,innerA,innerB,outerA,outerB,side,bed,innerWall)=>{
      const at=(x,y,z)=>[side*x,y,z];
      const face=(a,b,c,d)=>side===1?strip(a,b,c,d):strip(d,c,b,a);
      face(at(innerA,bed,za),at(innerB,bed,zb),at(outerB,bed,zb),at(outerA,bed,za));
      face(at(outerA,bed,za),at(outerB,bed,zb),at(outerB,PANE_Y,zb),at(outerA,PANE_Y,za));
      if(innerWall)face(at(innerA,PANE_Y,za),at(innerB,PANE_Y,zb),at(innerB,bed,zb),at(innerA,bed,za));
    };
    const bed=TRACK_Y-.074;
    for(const {za,zb,side,ia,ib,oa,ob} of spans){
      if(zb!==OUTLET){section(za,zb,ia,ib,oa,ob,side,bed,ia||ib);continue;}
      const n=BL.pokerFloor.lakeSectors(lite);
      for(let k=0;k<n/16;k++){
        const a=k*2*Math.PI/n,b=(k+1)*2*Math.PI/n;
        const x=side*POOL.ro*Math.sin(a),u=side*POOL.ro*Math.sin(b);
        const z=POOL.z-POOL.ro*Math.cos(a),v=POOL.z-POOL.ro*Math.cos(b);
        const left=[x,bed,za],right=[u,bed,za],l=[x,outletBed(x),z],r=[u,outletBed(u),v];
        if(side===1)strip(left,l,r,right);else strip(right,r,l,left);
        if(k===n/16-1){
          const top=[u,PANE_Y,za],end=[u,PANE_Y,v];
          if(side===1)strip(right,r,end,top);else strip(top,end,r,right);
        }
      }
    }
    for(const side of [-1,1])section(WELL.far,WELL.near,0,0,WELL.half-.025,WELL.half-.025,side,-WELL.depth-.015,false);
    for(const [start,g] of tiles){
      // The straight sections on either side of the bull instance one mesh.
      const straight=start>=WELL.near && start+CODE_LENGTH<=-FORK || start>=FORK && start+CODE_LENGTH<=26;
      if(straight && !straightMesh)straightMesh=g;
      panels.push({start,mesh:straight?straightMesh:g});
    }
    // Looking back from the vault, the widening exposes two returns and the step
    // below the incoming channel. Fold the running code down this entire end wall.
    const endWall=M.geometry(), bottom=-WELL.depth-.015;
    endWall.castShadow=false;
    const endPanel=(left,right,top)=>{
      const cols=lite?Math.ceil((right-left)/.48):1, rows=lite?Math.ceil((top-bottom)/.48):1;
      // At the crease, use the same column and repeating row as the well bed.
      const vertex=(i,j)=>M.pushVert(endWall,(left+(right-left)*i/cols+bottom)*DIAGONAL,
        (top-bottom)*j/rows,0);
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)
        M.face(endWall,[vertex(i,j),vertex(i,j+1),vertex(i+1,j+1),vertex(i+1,j)],ink,{emissive:.85});
    };
    endPanel(-WELL.half,-CHANNEL_HALF,PANE_Y);
    endPanel(-CHANNEL_HALF,CHANNEL_HALF,bed);
    endPanel(CHANNEL_HALF,WELL.half,PANE_Y);
    panels.push({mesh:endWall,start:WELL.near,foldY:bottom});
    return panels;
  };
  const channelMesh = lite => {
    const frame=M.geometry(), pane=M.geometry();
    const brass=BL.math.hexToRgb(BRASS);
    const glass=BL.math.hexToRgb("#bad3d4");
    const quad=(g,a,b,c,d,color,emissive,side)=>{
      const ids=[a,b,c,d].map(([x,y,z])=>M.pushVert(g,side*x,y,z));
      M.face(g,side>0?ids:ids.reverse(),color,{emissive});
    };
    const band=(g,za,zb,a,b,c,d,y,color,light,side)=>
      quad(g,[a,y,za],[b,y,zb],[c,y,zb],[d,y,za],color,light,side);
    for(const {za,zb,side,ia,ib,oa,ob} of spans){
      const lakeJoin=zb===OUTLET;
      const end=lakeJoin?POOL.z-POOL.ro*Math.cos(Math.PI/8):zb;
      const edge=(a,b,inner)=>{
        if(inner)band(frame,za,end,a,b,b+.035,a+.035,PANE_Y+.001,brass,.62,side);
        else band(frame,za,end,a-.035,b-.035,b,a,PANE_Y+.001,brass,.62,side);
      };
      edge(oa,ob,false);
      if(ia || ib)edge(ia,ib,true);
      if(lakeJoin){
        // Meet the circular pane on its actual rim vertices, including on Canvas.
        const n=BL.pokerFloor.lakeSectors(lite);
        for(let k=0;k<n/16;k++){
          const a=k*2*Math.PI/n,b=(k+1)*2*Math.PI/n;
          const x=POOL.ro*Math.sin(a),u=POOL.ro*Math.sin(b);
          const z=POOL.z-POOL.ro*Math.cos(a),v=POOL.z-POOL.ro*Math.cos(b);
          quad(pane,[x,PANE_Y,za],[x,PANE_Y,z],[u,PANE_Y,v],[u,PANE_Y,za],glass,.32,side);
        }
      }else{
        band(pane,za,zb,ia,ib,ob,oa,PANE_Y,glass,.32,side);
      }
    }
    frame.castShadow=false;
    pane.glassOpacity=.065; pane.glassGrazing=.38; pane.castShadow=false;
    return {frame,pane,lining:channelLining(lite)};
  };
  // The brass fixes the shoreline. A fine surface above the orange bed carries the
  // same world-space wave packets and sloping normals as the Mempool island’s lake.
  const entrancePool = lite => {
    const g=M.geometry(), rings=lite?14:56, sectors=BL.pokerFloor.lakeSectors(lite);
    const center=M.pushVert(g,0,WATER_Y,0), amber=BL.math.hexToRgb("#ab6028");
    let inner;
    for(let j=1;j<=rings;j++){
      const outer=[], r=POOL.ro*j/rings, y=GLASS_BOTTOM-HEADROOM*ease((POOL.ro-r)/EDGE);
      for(let i=0;i<sectors;i++){
        const a=2*Math.PI*i/sectors;
        outer.push(M.pushVert(g,r*Math.sin(a),y,r*Math.cos(a)));
      }
      for(let i=0;i<sectors;i++){
        const k=(i+1)%sectors;
        M.face(g,inner?[outer[i],outer[k],inner[k],inner[i]]:[outer[i],outer[k],center],amber,{emissive:.18});
      }
      inner=outer;
    }
    for(const f of g.faces)f.lake=true;
    g.castShadow=false;g.glass=.54;
    return g;
  };
  const poolCover = lite => {
    const g=M.geometry(), sectors=BL.pokerFloor.lakeSectors(lite), y=PANE_Y;
    const vertex=(a,r,h)=>M.pushVert(g,r*Math.sin(a),h,r*Math.cos(a));
    const top=BL.math.hexToRgb("#bed3cc"), edge=BL.math.hexToRgb("#7caaac");
    const center=M.pushVert(g,0,y,0);
    for(let i=0;i<sectors;i++){
      const a=i*2*Math.PI/sectors, b=(i+1)*2*Math.PI/sectors;
      const u=vertex(a,POOL.ro,y), v=vertex(b,POOL.ro,y);
      M.face(g,[u,v,center],top,{emissive:.32});
      // The circular cover and channel are one clear surface at their shared arc.
      if(Math.abs((a+b)*.5-Math.PI)>Math.PI/8)
        M.face(g,[v,u,vertex(a,POOL.ro,GLASS_BOTTOM),vertex(b,POOL.ro,GLASS_BOTTOM)],edge,{emissive:.55});
    }
    g.glassOpacity=.07;g.glassGrazing=.26;g.castShadow=false;
    return g;
  };
  // The transaction backlog fills in three layers of nine, just under the glass.
  const LOCK_Z = -30.75;
  const WELL = BL.pokerFloor.LOCK_WELL;
  const GRID_FRONT=WELL.near+.09, GRID_BED=TRACK_Y-.074;
  const CELL=.225, PITCH=.238, GROUP_STEP=.88, CELLS=27, CAPACITY=CELLS*2;
  const slotZ=i=>GRID_FRONT+CELL/2+Math.floor(i/CELLS)*GROUP_STEP+Math.floor(i/3)%3*PITCH;
  const GRID_CENTER_Y=GRID_BED+CELL/2+PITCH, FRONT_CENTER_Z=GRID_FRONT+CELL/2+PITCH;
  const BACK_FACE=slotZ(CAPACITY-1)+CELL/2;
  const dock=(p,i)=>{
    p.x=(i%3-1)*PITCH;
    p.y=GRID_BED+CELL/2+Math.floor(i%CELLS/9)*PITCH;
    p.z=slotZ(i);
  };
  const ease = t => { t=Math.max(0,Math.min(1,t)); return t*t*(3-2*t); };
  // The chained blocks pass through this curtain at the vault threshold.
  const INTAKE_Z = WELL.far + .36;
  const ICE_INK=["#164867","#20668b","#2f89af","#55b9dd","#a5efff"], ICE_BACK="#071825";
  const codeRain = (columns,rows,period,seed,rect,background,tones,gpu=false) => {
    // Paint a repeating strip per column once. Scrolling windows into those strips
    // gives each stream its own pace on both renderers without rebuilding any glyphs.
    const cell=6, glyphs=BL.hubModels.MATRIX_GLYPHS;
    const canvas=document.createElement("canvas"), atlas=document.createElement("canvas");
    canvas.width=atlas.width=columns*cell; canvas.height=rows;
    atlas.height=period+canvas.height;
    const ctx=canvas.getContext("2d"), ink=atlas.getContext("2d"), rand=BL.math.mulberry32(seed);
    const speeds=[], offsets=[];
    ink.fillStyle=background; ink.fillRect(0,0,atlas.width,atlas.height);
    for(let i=0;i<columns;i++){
      speeds.push(7+rand()*13); offsets.push(Math.floor(rand()*period));
      let age=0, length=7;
      for(let y=0;y<period;y+=8){
        if(age>=length){age=0;length=5+Math.floor(rand()*10);}
        const glyph=glyphs[Math.floor(rand()*glyphs.length)];
        ink.fillStyle=tones[Math.min(4,Math.floor(5*(age/Math.max(1,length-1))**2))];
        for(let r=0;r<glyph.length;r++)for(let c=0;c<glyph[r].length;c++)
          if(glyph[r][c]==="1")ink.fillRect(i*cell+1+c,y+1+r,1,1);
        age++;
      }
    }
    ink.drawImage(atlas,0,0,atlas.width,canvas.height,0,period,atlas.width,canvas.height);
    const surface={canvas,version:0,rect,smooth:false};
    const shifts=gpu?new Int32Array(72):null;
    if(gpu){
      surface.rain={shifts,period,rows,revision:0,contacts:new Float32Array(8),frost:0};
      surface.canvas=atlas;
    }
    let painted=-1;
    const scroll=(time,calm)=>{
      const tick=calm?0:Math.floor(time*20);
      if(tick===painted)return false;
      painted=tick;
      for(let i=0;i<columns;i++){
        const y=(period-(Math.floor(tick*speeds[i]/20)+offsets[i])%period)%period;
        if(gpu)shifts[i]=y;
        else ctx.drawImage(atlas,i*cell,y,cell,canvas.height,i*cell,0,cell,canvas.height);
      }
      if(gpu)surface.rain.revision++;
      else surface.version++;
      return true;
    };
    return {surface,scroll,ctx};
  };
  const intakeWall = (root, lite) => {
    const width=WELL.half*2, height=WELL.depth+PANE_Y, g=M.geometry();
    const cols=lite?10:1, rows=lite?4:1;
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const x=width*i/cols-WELL.half, y=height*j/rows, dx=width/cols, dy=height/rows;
      M.face(g,[[x,y],[x+dx,y],[x+dx,y+dy],[x,y+dy]].map(([u,v])=>M.pushVert(g,u,v,0)),
        [242,252,255],{emissive:1});
    }
    g.castShadow=false;
    child(root,g,0,0,INTAKE_Z-LOCK_Z);
    if(typeof CanvasRenderingContext2D==="undefined")return ()=>{};
    const rain=codeRain(48,Math.round(288*height/width),384,9137,[-WELL.half,0,width,height],
      ICE_BACK,ICE_INK,!lite);
    const {ctx,surface}=rain, canvas=ctx.canvas;
    g.imageSurface=surface;
    const glow=document.createElement("canvas");glow.width=glow.height=48;
    const brush=glow.getContext("2d"), light=brush.createRadialGradient(24,24,0,24,24,24);
    light.addColorStop(0,"rgba(121,232,255,.78)");light.addColorStop(.45,"rgba(33,166,240,.36)");
    light.addColorStop(1,"rgba(17,113,205,0)");brush.fillStyle=light;brush.fillRect(0,0,48,48);
    return (time,calm,links)=>{
      if(!rain.scroll(time,calm))return;
      const contacts=surface.rain?.contacts;
      if(contacts)contacts.fill(0);
      if(!calm)for(const {node:n} of links){
        if(!n.visible)continue;
        const p=n.position, size=n.scale.x*.73, reach=n.scale.z*.36+.16;
        const contact=1-Math.abs(p.z-INTAKE_Z)/reach;
        if(contact<=0)continue;
        const x=(p.x+WELL.half)*canvas.width/width, y=(PANE_Y-p.y)*canvas.height/height;
        const radius=(size*.5+.10)*canvas.width/width;
        if(contacts){
          if(ease(contact)>contacts[3]){
            contacts[0]=x;contacts[1]=y;contacts[2]=radius;contacts[3]=ease(contact);
          }
          continue;
        }
        ctx.globalAlpha=ease(contact);
        ctx.drawImage(glow,x-radius,y-radius,radius*2,radius*2);
      }
      ctx.globalAlpha=1;
    };
  };
  const glacierLock = () => {
    // Build in local coordinates, looking into the lock along -z. Keep the runner itself as the floor.
    const iron = "#304552", frame = [];
    const pane=M.geometry(), near=WELL.near-LOCK_Z, far=WELL.far-LOCK_Z, cap=WELL.depth+PANE_Y;
    const railY=WELL.depth+TRACK_Y;
    const glass=(x0,z0,x1,z1)=>{
      const ids=[[x0,z0],[x0,z1],[x1,z1],[x1,z0]].map(([x,z])=>M.pushVert(pane,x,cap,z));
      M.face(pane,ids,BL.math.hexToRgb("#a7ced9"),{emissive:.47});
    };
    glass(-WELL.half,far,WELL.half,near);
    const end=far-1.4, length=far-end, center=(far+end)/2;
    frame.push(box(0,railY-.09,center,WELL.half*2,.08,length,iron),
      box(0,cap/2,end,WELL.half*2,cap,.08,iron),
      box(0,cap,center,WELL.half*2,.06,length,iron));
    for (const side of [-1,1]) {
      const x=side*(WELL.half-.025);
      frame.push(box(x,cap/2,center,.05,cap,length,iron));
      frame.push(box(x,cap-.024,(near+far)/2,.05,.045,near-far,LIGHT,.32),
        box(side*1.958,.19,(near+far)/2,.018,.022,near-far,"#8cced7",.75));
    }
    pane.glassOpacity=.065; pane.glassGrazing=.32; pane.castShadow=false;
    return { frame:M.merge(...frame), pane };
  };
  const packetMesh = () => {
    const g = M.bevelBox({ w:1, h:1, d:1, bevel:.075, color:ORANGE });
    // Leave shadow on the side faces so even a small packet reads as a solid cube.
    for (const f of g.faces) {
      const a = f.i[0]*3, b = f.i[1]*3, c = f.i[2]*3, v = g.verts;
      const ny = (v[b+2]-v[a+2])*(v[c]-v[a]) - (v[b]-v[a])*(v[c+2]-v[a+2]);
      if (ny > .5) f.color = BL.math.hexToRgb("#ffc263");
      f.emissive = ny > .5 ? .52 : .18;
    }
    g.castShadow = false;
    return g;
  };

  const FROST_START = -16, FROZEN = -32;
  // Canvas paints flat faces. Each facet has a fixed nucleation depth; feather its colour
  // continuously as the packet travels. WebGL resolves the crystal front per fragment.
  const canvasPacket = (warm, turn) => {
    const g = M.geometry(), facets = [], v = warm.verts;
    g.verts = v.slice();
    const add = (ids, f) => {
      let x=0,y=0,z=0;
      for (const i of ids) { x+=g.verts[3*i]; y+=g.verts[3*i+1]; z+=g.verts[3*i+2]; }
      x/=ids.length; y/=ids.length; z/=ids.length;
      const grain = Math.sin(8*x+5*z+turn)*Math.sin(7*y-3*z);
      const depth = .48 + .42*y + .15*x + .12*z + .12*grain;
      const cold = BL.math.hexToRgb(y>.42 ? "#c7e8ef" : "#83b8cd");
      if(Math.abs(y)<.18 && Math.abs(x+.51*z)<.42){
        cold[0]=Math.min(255,cold[0]+39); cold[2]-=23;
      }
      const color = f.color.slice();
      M.face(g,ids,color,{emissive:f.emissive});
      facets.push({ color, warm:f.color, cold, depth });
    };
    for (const f of warm.faces) {
      if (f.i.length===4 && [0,1,2].some(k=>f.i.every(i=>v[3*i+k]===v[3*f.i[0]+k]))) {
        const mid = [0,0,0];
        for (const i of f.i) for (let k=0;k<3;k++) mid[k]+=v[i*3+k]*.25;
        const center=M.pushVert(g,...mid);
        for (let i=0;i<4;i++) add([center,f.i[i],f.i[(i+1)%4]],f);
      } else add(f.i,f);
    }
    g.castShadow=false;
    let last=-1;
    return {geometry:g, update(frost) {
      if (frost===last) return;
      last=frost;
      for (const f of facets) {
        const t=Math.max(0,Math.min(1,(frost-f.depth+.18)/.36)), u=t*t*(3-2*t);
        for (let k=0;k<3;k++) f.color[k]=Math.round(f.warm[k]+u*(f.cold[k]-f.warm[k]));
      }
    }};
  };

  // A two-sided quotation board faces both approaches to the bull.
  const bullQuote = root => {
    const y=4.42, width=3.8, top=y+.55, join=top+.62;
    const frame=M.merge(box(0,y,0,width,1.10,.12,BRASS,.37),
      box(0,y,0,width-.08,1.02,.15,"#131d21",.28),
      M.beam(-1.44,top,0,0,join,0,.022,BRASS),M.beam(1.44,top,0,0,join,0,.022,BRASS),
      M.beam(0,join,0,0,BL.pokerVault.hang(0),0,.019,BRASS));
    const board=child(root,frame), lines=[];
    for(const yaw of [0,Math.PI]){
      const face=child(board,null,0,y,0);face.rotation.y=yaw;
      BL.pokerClub.line(face,0,.22,2,9,.125)("BTC / USD");
      const digits=child(face,null,0,-.30,.135);
      digits.scale.x=digits.scale.y=2.6;
      lines.push(BL.pokerClub.line(digits,0,0,(width-.32)/2.6,14,0));
    }
    const usd=new Intl.NumberFormat("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
    let shown;
    return (snap,now)=>{
      const price=snap.priceAt>0 && now-snap.priceAt<90000 && Number.isFinite(snap.priceUsd) && snap.priceUsd>0
        ? Math.round(snap.priceUsd*100) : 0;
      if(price===shown)return;
      shown=price;
      const label=price?usd.format(price/100):"AWAITING PRICE";
      for(const line of lines)line(label);
    };
  };

  const gallery = lite => {
    const key = lite ? "gallery-lite" : "gallery";
    if (cache.has(key)) return cache.get(key);
    const n = lite ? 16 : 32;
    const plinth = turn([[0, 0], [2.3, 0], [2.3, 0.14], [1.98, 0.24], [1.86, 0.49], [1.78, 0.56], [0, 0.56]], BLACK, n);
    const bronze = BL.pokerMarble.staticMesh(BL.pokerBull.build(lite));
    const base = M.merge(plinth, turn([[1.88, 0.41], [1.91, 0.44], [1.9, 0.48], [1.86, 0.49]], BRASS, n));
    const block = packetMesh();
    block.frostZ = [FROST_START, 1/(FROST_START-FROZEN)];
    const g = { base, bronze, block, safe:BL.pokerMarble.staticMesh(BL.pokerIce.door(lite)),
      channel:channelMesh(lite), pool:entrancePool(lite), cover:poolCover(lite), lock:glacierLock(), sill:BL.pokerIce.intakeRime(lite,WELL.half) };
    cache.set(key, g); return g;
  };
  // Stationary amber over the scrolling glyphs. Its winding shallows lose depth in
  // streaks as the water drains out of the lake, across both banks and the bed.
  const WASH_START=22, WASH_END=WASH_START+2*CODE_LENGTH;
  const outletWash = (width,rows) => {
    const canvas=document.createElement("canvas");canvas.width=width;canvas.height=rows;
    const ctx=canvas.getContext("2d"), image=ctx.createImageData(width,rows);
    for(let y=0;y<rows;y++){
      const z=WASH_END-(y+.5)*(WASH_END-WASH_START)/rows;
      const distance=POOL.z-POOL.ro-z;
      for(let x=0;x<width;x++){
        const across=((x+.5)/width-.5)*CODE_WIDTH;
        const currents=Math.sin(7*across+.85*distance)+.46*Math.sin(13*across-1.3*distance);
        const wet=ease(1.13-distance/3.05+.17*currents);
        const glint=.5+.5*Math.sin(11*across+.9*distance+.75*currents);
        const at=4*(y*width+x);
        image.data[at]=79+wet*(62+8*glint);
        image.data[at+1]=37+wet*(43+6*glint);
        image.data[at+2]=17+wet*(15+3*glint);
        image.data[at+3]=Math.round(255*wet);
      }
    }
    ctx.putImageData(image,0,0);return canvas;
  };
  const lineChannel = (root,panels,lite) => {
    const rect=[-CODE_WIDTH*DIAGONAL/2,0,CODE_WIDTH*DIAGONAL,CODE_LENGTH];
    // The two palettes have identical glyphs and scroll phases, so only their ink changes.
    const stream=(back,ink)=>codeRain(72,192,192,1749,rect,back,ink,!lite);
    const warm=typeof CanvasRenderingContext2D==="undefined"?null:
      stream("#191311",["#653318","#8e4619","#b95d1d","#e48430","#ffb656"]);
    const cold=warm && stream(ICE_BACK,ICE_INK);
    const skins=new Map(), blends=[], outflows=[], half=Math.PI/8;
    const wash=warm && outletWash(warm.surface.canvas.width,2*warm.ctx.canvas.height);
    if(warm && !lite){
      // Stack matching warm and cold pigment bands; the shader reads the same scrolling texel from both.
      const period=warm.surface.rain.period, atlas=document.createElement("canvas");
      atlas.width=wash.width;atlas.height=2*period+wash.height;
      const ink=atlas.getContext("2d");
      ink.drawImage(warm.surface.canvas,0,0,atlas.width,period,0,0,atlas.width,period);
      ink.drawImage(cold.surface.canvas,0,0,atlas.width,period,0,period,atlas.width,period);
      ink.drawImage(wash,0,2*period);
      warm.surface.canvas=atlas;
      warm.surface.rain.washStart=WASH_START;
      warm.surface.rain.washScale=1/(WASH_END-WASH_START);
      warm.surface.rain.frost=1/(FROST_START-FROZEN);
      warm.surface.rain.start=FROST_START;
    }
    for(const {mesh,start,foldY} of panels){
      const endWall=foldY!==undefined;
      let skin=mesh;
      if(lite && warm && start>=WASH_START){
        const canvas=document.createElement("canvas"), source=warm.surface.canvas;
        canvas.width=source.width;canvas.height=source.height;
        const surface={...warm.surface,canvas,version:0};
        outflows.push({ctx:canvas.getContext("2d"),surface,row:(WASH_END-start-CODE_LENGTH)*canvas.height/CODE_LENGTH});
        skin={...mesh,imageSurface:surface};
      }else if(warm && (!lite || start>=FROST_START)){
        if(!skins.has(mesh))skins.set(mesh,{...mesh,imageSurface:warm.surface});
        skin=skins.get(mesh);
        if(!lite && !warm.surface.owner)warm.surface.owner=skin;
      }else if(cold){
        let surface=cold.surface;
        if(start+CODE_LENGTH>FROZEN){
          const canvas=document.createElement("canvas");
          canvas.width=surface.canvas.width;canvas.height=surface.canvas.height;
          const ctx=canvas.getContext("2d");
          // Row zero is the pool end of this panel. Anchor the ramp in world space
          // so every floor and wall row agrees, including across shared tile edges.
          const row=z=>(start+CODE_LENGTH-z)*canvas.height/CODE_LENGTH;
          if(endWall){
            // Every row of this face is at the same distance from the vault.
            const frost=(FROST_START-start)/(FROST_START-FROZEN);
            ctx.fillStyle="rgba(0,0,0,"+frost+")";
          }else{
            const mask=ctx.createLinearGradient(0,row(FROST_START),0,row(FROZEN));
            mask.addColorStop(0,"transparent");mask.addColorStop(1,"black");
            ctx.fillStyle=mask;
          }
          surface={...surface,canvas,version:0};
          blends.push({ctx,surface});
        }
        skin={...mesh,imageSurface:surface};
      }
      const n=child(root,skin,endWall?-foldY:0,endWall?foldY:0,start);
      if(endWall)n.scale.x=1/DIAGONAL;
      else n.quaternion=new Float32Array([Math.cos(half)*DIAGONAL,Math.sin(half)*DIAGONAL,
        Math.sin(half)*DIAGONAL,Math.cos(half)*DIAGONAL]);
    }
    return (time,calm)=>{
      if(!warm || !warm.scroll(time,calm) || !lite)return;
      for(const {ctx,surface,row} of outflows){
        const {width,height}=surface.canvas;
        ctx.drawImage(warm.surface.canvas,0,0);
        ctx.drawImage(wash,0,row,width,height,0,0,width,height);
        surface.version++;
      }
      cold.scroll(time,calm);
      for(const {ctx,surface} of blends){
        ctx.globalCompositeOperation="copy";
        ctx.drawImage(warm.surface.canvas,0,0);
        ctx.globalCompositeOperation="destination-out";
        ctx.fillRect(0,0,surface.canvas.width,surface.canvas.height);
        ctx.globalCompositeOperation="destination-over";
        ctx.drawImage(cold.surface.canvas,0,0);
        surface.version++;
      }
    };
  };
  const build = lite => {
    const g = gallery(lite), root = S.createNode(), packets = [], backlog=[];
    const count=CAPACITY+(lite?16:40);
    child(root, g.base);
    child(root,g.channel.frame); child(root,g.channel.pane);
    const paintChannel=lineChannel(root,g.channel.lining,lite);
    const waves={data:new Float32Array(BL.poolWater.WAVE_CAP*4),count:0,
      surface:new Float32Array([POOL.x,POOL.z,POOL.ro-EDGE,0]),suction:new Float32Array(4),
      basin:new Float32Array([.20,.075,HEADROOM])};
    child(root,{...g.pool,lakeWaves:waves,lakeClear:new Float32Array([0,LANE_SPLIT-.22,1.03,.22])},POOL.x,0,POOL.z);
    child(root,g.cover,POOL.x,0,POOL.z);
    const wave=(x,z,r,amplitude)=>{
      if(waves.count===BL.poolWater.WAVE_CAP)return;
      const i=waves.count++*4;
      waves.data[i]=x;waves.data[i+1]=z;waves.data[i+2]=r;waves.data[i+3]=amplitude;
    };
    const lock = child(root,null,0,-WELL.depth,LOCK_Z);
    child(lock,g.lock.frame); child(lock,g.lock.pane);
    const paintIntake=intakeWall(lock,lite);
    child(root,g.sill,0,PANE_Y,INTAKE_Z);
    const iceChain = BL.pokerIceChain.build(root,lite,INTAKE_Z);
    const halving = BL.pokerHalving.build(root,lite);
    const clock = BL.pokerHourglass.build(lite);
    S.addChild(root, clock.root);
    // Fixed lengths of amber inlay run from the hourglass, past the bull's west flank, to the vault.
    const ribbon=child(root,null), ribbonParts=[], amber=box(0,0,0,.27,.018,1,"#ffc364",1);
    amber.castShadow=false;ribbon.visible=false;
    const pathX=t=>BL.pokerHourglass.X*(1-t)-9.65*t-2.15*Math.sin(Math.PI*t);
    for(let i=0;i<32;i++){
      const a=i/32,b=(i+1)/32, x=pathX(a),dx=pathX(b)-x, dz=(-31.05-BL.pokerHourglass.Z)/32;
      const n=child(ribbon,amber,x+dx/2,.038,BL.pokerHourglass.Z+(i+.5)*dz);
      n.rotation.y=Math.atan2(dx,dz);n.scale.z=Math.hypot(dx,dz)*.985;ribbonParts.push(n);
    }
    const blockRibbon=(phase,calm)=>{
      ribbon.visible=phase>=0 && phase<1;
      if(!ribbon.visible)return;
      const fade=calm ? Math.min(1,phase/.18,(1-phase)/.27) : 1;
      for(let i=0;i<ribbonParts.length;i++){
        const n=ribbonParts[i],trail=phase*1.42-i/(ribbonParts.length-1);
        n.visible=calm || trail>=0 && trail<.42;
        n.smokeOpacity=fade*fade*(3-2*fade);
        if(n.visible)n.glow=calm?.85:1.7*(1-trail/.42);
      }
    };
    const bronze = child(root, g.bronze, 0, 0.56, 0);
    bronze.scale.x = bronze.scale.z = 1.04;
    bronze.scale.y = 1.10;
    bronze.rotation.y = -0.72;
    const quote=bullQuote(root);
    const vaultDoor = child(root,g.safe,-9.65,0,-33.28);
    vaultDoor.rotation.y=Math.PI/2;vaultDoor.scale.x=.89;vaultDoor.scale.z=.69;
    const aquarium = BL.pokerAquarium.build(lite);
    const random = BL.math.mulberry32(210000);
    const seeded=CELLS+6;
    for(let i=0;i<count;i++){
      const lane=(i&1?1:-1)*(.27+random()*.26), size=.19+random()*.12;
      const turn=(i%4)*Math.PI/2, ice=lite?canvasPacket(g.block,turn):null;
      const n=child(root,ice?ice.geometry:g.block);
      const p={n,lane,turn,ice,size,drift:(random()-.5)*.96,phase:random()*2*Math.PI,
        looseZ:BIRTH,x:0,y:0,z:0,packed:i<seeded,fusing:false,fromX:0,fromY:0,fromZ:0};
      if(p.packed){
        dock(p,i);backlog.push(p);
        n.position.x=p.x;n.position.y=p.y;n.position.z=p.z;
        n.scale.x=n.scale.y=n.scale.z=CELL;
      }else{
        const start=slotZ(seeded)+1.5;
        p.looseZ=start+(BIRTH-start)*(i-seeded)/(count-seeded);
        n.scale.x=n.scale.y=n.scale.z=size;
      }
      n.rotation.y=turn;
      packets.push(p);
    }
    const seen=new Set(), ids=new Array(64), streaks=[];
    const streak=box(0,0,0,.042,.23,.042,"#ffe6ad",.82);streak.castShadow=false;
    for(let i=0;i<(lite?6:14);i++){const n=child(root,streak);n.visible=false;streaks.push(n);}
    let cursor=0,nextStar=0;
    const observe=rows=>{
      for(let i=Math.min(rows.length,10)-1;i>=0;i--){
        const tx=rows[i];
        if(!tx || typeof tx.txid!=="string" || !/^[0-9a-f]{64}$/i.test(tx.txid) || seen.has(tx.txid) ||
           !Number.isSafeInteger(tx.value) || tx.value<=0 || tx.value>21e14)continue;
        seen.delete(ids[cursor]);ids[cursor]=tx.txid;seen.add(tx.txid);cursor=(cursor+1)%ids.length;
        const seed=parseInt(tx.txid.slice(-8),16), s=streaks[nextStar];
        nextStar=(nextStar+1)%streaks.length;
        s.position.x=(seed%57)-28;s.position.z=(Math.floor(seed/57)%75)-37;
        s.position.y=21+(seed%11);s.rotation.z=-.32;s.visible=true;
        const p=packets[seed%count], size=.12+Math.min(.32,.037*Math.log1p(tx.value/1e5));
        p.size=size;
        aquarium.visit(tx.value);
      }
    };
    let cycle=iceChain.cycle;
    const releaseBatch=()=>{
      const taken=Math.min(CELLS,backlog.length);
      for(let i=0;i<taken;i++){
        const p=backlog[i], pos=p.n.position;
        p.fusing=true;p.packed=false;p.fromX=pos.x;p.fromY=pos.y;p.fromZ=pos.z;
        p.looseZ=BIRTH+i*.55;
      }
      backlog.copyWithin(0,taken);backlog.length-=taken;
      for(let i=0;i<backlog.length;i++)dock(backlog[i],i);
    };
    const update = (dt, time, calm=false, floorVisible=true) => {
      aquarium.update(dt,time,calm);
      for(const s of streaks)if(s.visible){
        s.position.x-=dt*.52;s.position.y-=dt*1.72;
        if(s.position.y<16.8 || calm)s.visible=false;
      }
      const chain = BL.chain.snapshot;
      const now = Date.now();
      const fresh = chain.socketAt > 0 && now - chain.socketAt < 90000;
      if(cycle!==iceChain.cycle){cycle=iceChain.cycle;releaseBatch();}
      const step=dt*(fresh?1+chain.gale*2:.65), assembly=iceChain.assembly;
      const settle=1-Math.exp(-dt*5);
      if(floorVisible)quote(chain,now);
      waves.count=0;
      waves.surface[3]=time*.75;
      waves.basin[1]=calm?0:.075;
      for (const p of packets) {
        if(p.fusing && assembly>=1)p.fusing=false;
        if(p.fusing){
          // Keep all three axes of the grid intact until the labelled block encloses it.
          const t=ease(assembly/.80), seal=ease((assembly-.72)/.28);
          const size=CELL*(1-seal);
          p.n.visible=size>.001;p.n.scale.x=p.n.scale.y=p.n.scale.z=size;
          p.n.position.x=p.fromX+(p.x-p.fromX)*t;
          p.n.position.y=p.fromY+(-.68+p.y-GRID_CENTER_Y-p.fromY)*t;
          p.n.position.z=p.fromZ+(iceChain.socket.position.z+p.z-FRONT_CENTER_Z-p.fromZ)*t;
          continue;
        }
        if(!p.packed){
          p.looseZ-=step;
          // Keep a circulating pool even after both visible cubes fill. Additional
          // arrivals merge into the upstream face, never crossing the vault threshold.
          const full=backlog.length===CAPACITY;
          const mouth=full?BACK_FACE:slotZ(backlog.length);
          if(!full && p.looseZ<=mouth+.82){
            dock(p,backlog.length);backlog.push(p);p.packed=true;
          }else if(full && p.looseZ<mouth){
            p.looseZ=BIRTH-(mouth-p.looseZ);
          }
        }
        p.n.visible=p.packed || p.looseZ<=BIRTH;
        if(!p.n.visible)continue;
        if(p.packed){
          const n=p.n, pos=n.position;
          pos.x+=(p.x-pos.x)*settle;pos.z+=(p.z-pos.z)*settle;
          pos.y+=(p.y-pos.y)*settle;
          n.rotation.y+=(p.turn-n.rotation.y)*settle;
          n.scale.x=n.scale.y=n.scale.z=n.scale.x+(CELL-n.scale.x)*settle;
          if(p.ice)p.ice.update(Math.max(0,Math.min(1,(FROST_START-pos.z)/(FROST_START-FROZEN))));
          continue;
        }
        p.n.scale.x=p.n.scale.y=p.n.scale.z=p.size;
        const z=p.looseZ, distance=BIRTH-z, side=Math.sign(p.lane), fan=fanAt(z);
        // Once past the bull the two tributaries spill across the whole channel.
        const spread=ease((-FORK-z)/3);
        p.n.position.x=side*bankAt(z)+p.lane*fan*(1-spread)
          +(p.drift+.09*Math.sin(z*.81+p.phase))*spread;
        p.n.rotation.z=0;
        p.n.position.z = z;
        if (p.ice) p.ice.update(Math.max(0,Math.min(1,(FROST_START-z)/(FROST_START-FROZEN))));
        const size=p.n.scale.y;
        p.n.position.y=TRACK_Y+.05+size*.5;
        if(backlog.length===CAPACITY){
          const gap=z-BACK_FACE;
          if(gap<1){
            const align=ease(1-gap);
            p.n.position.x+=(0-p.n.position.x)*align;
            p.n.position.y+=(GRID_CENTER_Y-p.n.position.y)*align;
            p.n.scale.x=p.n.scale.y=p.n.scale.z=size*ease(gap/.32);
          }
        }
        // Release the submerged block’s mound into a travelling crest and a smaller trailing wave.
        if(!calm && distance<.44+3.66/.70){
          const sourceZ=BIRTH-Math.min(distance,.44), amplitude=.11+size*.42;
          const age=distance-.44, r=Math.max(0,age)*.70;
          const strength=ease(distance/.43)*(1-ease((r-2.82)/.84))/(1+.64*r);
          wave(0,sourceZ,r,amplitude*strength);
          if(age>.32){
            const tail=(age-.32)*.66;
            wave(0,sourceZ,tail,.34*amplitude*ease((age-.32)/.24)*(1-ease((tail-2.72)/.53))/(1+.8*tail));
          }
        }
        const u = Math.max(0,1-z*z/(FORK*FORK));
        const f = Math.max(0,Math.min(1,(LANE_SPLIT-z)/2.6));
        const dx = -6*side*BANK*z*u*u/(FORK*FORK) - p.lane*6*f*(1-f)/2.6;
        p.n.rotation.y = p.turn+Math.atan(dx);
      }
      if(!floorVisible)return;
      paintChannel(time,calm);
      paintIntake(time,calm,iceChain.links);
    };
    update(0, 0);
    const dispose = () => { while (root.children.length) S.removeChild(root, root.children[root.children.length - 1]); };
    return { root, clock, vaultDoor, iceChain, halving, aquarium, observe, blockRibbon, update, dispose };
  };
  BL.pokerHall = Object.freeze({ build, hangMoon, lunarSurface });
})();
