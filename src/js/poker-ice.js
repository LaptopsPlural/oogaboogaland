// Glacier stone shared by the Genesis Vault, its lettering and the Cold Storage cavern.
(() => {
  "use strict";
  const BL = window.BL,
    M = BL.models,
    rgb = BL.math.hexToRgb,
    TAU = Math.PI * 2;
  const palette = ["#254966", "#355e7c", "#487996", "#6596b0", "#86b4c7", "#b2d9e7", "#e1f4f8"];
  const chip = (w, h, d, x, y, z, color, bevel, emissive = 0.28) => M.bevelBox({ w, h, d, color, bevel, emissive, offset: { x, y, z } });
  const bounds = g => {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < g.verts.length; i++) {
      const axis = i % 3,
        value = g.verts[i];
      lo[axis] = Math.min(lo[axis], value);
      hi[axis] = Math.max(hi[axis], value);
    }
    return { lo, hi };
  };
  const glacier = BL.pokerMarble.mineralAtlas(() => BL.pokerIceMap, 640);
  const ice = (g, lite) => {
    g.chrome = 0.15;
    if (!lite && typeof CanvasRenderingContext2D !== "undefined") {
      const { lo, hi } = bounds(g);
      glacier(g, lo, hi);
    }
    return g;
  };
  // Fractured prism with an asymmetric broken tip. Winding also works for hanging icicles.
  const shard = (x, y, z, radius, height, lean, random) => {
    const g = M.geometry(),
      sides = 5,
      rings = [],
      angle = random() * TAU;
    for (const [level, width] of [[0, 0.78], [0.23, 1], [0.71, 0.49]]) {
      const row = [];
      for (let i = 0; i < sides; i++) {
        const a = angle + (TAU * i) / sides;
        row.push(
          M.pushVert(
            g,
            x + lean * level + radius * width * Math.cos(a),
            y + height * (level + 0.055 * Math.sin(a)),
            z + radius * width * Math.sin(a)
          )
        );
      }
      rings.push(row);
    }
    const tip = M.pushVert(g, x + lean + radius * 0.26, y + height, z + radius * 0.19);
    for (let i = 0; i < sides; i++) {
      const k = (i + 1) % sides,
        tone = 2 + Math.floor(random() * 5);
      for (let j = 0; j < 3; j++) {
        const f = j === 2 ? [rings[j][i], tip, rings[j][k]] : [rings[j][i], rings[j + 1][i], rings[j + 1][k], rings[j][k]];
        M.face(g, height > 0 ? f : f.reverse(), rgb(palette[Math.min(6, tone + (j === 2 ? 1 : 0))]), { emissive: 0.33 });
      }
    }
    return g;
  };
  // A glacier sill connects the circular vault footing to the code intake below it.
  // Cross sections run from buried ice to an overhang. The tears deepen in clusters.
  const intakeRime = (lite, half) => {
    const ledge=M.geometry(), parts=[ledge], random=BL.math.mulberry32(4186);
    const section=[
      [-1.08,.18],[-1,.32],[-.90,.23],[-.79,.37],[-.69,.25],[-.59,.11],
      [-.43,.14],[-.31,.075],[-.21,.09],[-.12,.18],[.03,.12],[.18,.065],
      [.30,.10],[.42,.25],[.49,.29],[.60,.17],[.73,.13],[.85,.33],[.96,.26],[1.08,.19]
    ];
    let previous;
    for(const [u,drop] of section){
      const x=u*half, tongue=.045+drop*.44+random()*.045;
      const row=[
        M.pushVert(ledge,x,.10+drop*.27,-.56),
        M.pushVert(ledge,x+.03*random(),.022+drop*.11,.014+.018*random()),
        M.pushVert(ledge,x,-drop*.48,tongue),
        M.pushVert(ledge,x+.035*(random()-.5),-drop,tongue-.06-.035*random()),
        M.pushVert(ledge,x,-drop*.55,-.16)
      ];
      if(previous) for(let j=0;j<4;j++){
        const tone=[3,4,3,1][j], shade=rgb(palette[tone+(random()>.68?1:0)]);
        M.face(ledge,[previous[j],previous[j+1],row[j+1]],shade,{emissive:.33});
        M.face(ledge,[previous[j],row[j+1],row[j]],rgb(palette[tone]),{emissive:.31});
      }
      previous=row;
    }
    // The pendant tips grow from the underside and leave the packet lanes clear.
    for(const [u,drop] of [[-.93,.32],[-.81,.27],[-.75,.19],[-.14,.19],[.43,.31],[.49,.23],[.86,.35]]){
      parts.push(shard(half*u,-drop*.23,.052,.07+random()*.035,-drop,.07*(random()-.5),random));
    }
    const sill=ice(M.merge(...parts),lite);
    sill.castShadow=false;
    return sill;
  };
  const door = lite => {
    const parts = [],
      n = lite ? 32 : 72,
      random = BL.math.mulberry32(1983),
      cy = 2.26;
    const wheel = (profile, color, glow = 0.34) =>
      M.moved(M.turnedX(M.lathe({ profile, color, segments: n, emissive: glow }), Math.PI / 2), 0, cy, 0);
    parts.push(chip(5.65, 4.6, 0.5, 0, 2.3, -0.32, palette[0], 0.2));
    const layers = [[2.32, 0.02, 4], [2.19, 0.13, 1], [2.07, 0.23, 5], [1.98, 0.29, 1], [1.84, 0.36, 3], [1.74, 0.39, 1], [1.64, 0.42, 3]];
    for (const [r, z, c] of layers) parts.push(wheel([[0, z - 0.14], [r - 0.05, z - 0.14], [r, z - 0.05], [r - 0.045, z], [0, z]], palette[c]));
    parts.push(wheel([[0.72, 0.49], [0.8, 0.49], [0.88, 0.56], [0.84, 0.66], [0.76, 0.69], [0.72, 0.63], [0.72, 0.49]], palette[5]));
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n,
        c = Math.cos(a),
        s = Math.sin(a);
      if (i % (n / 8) === 0) parts.push(chip(0.095, 0.095, 0.055, 2.13 * c, cy + 2.13 * s, 0.16, palette[6], 0.02));
      if (i % 2 === 0) parts.push(M.beam(1.72 * c, cy + 1.72 * s, 0.385, 1.83 * c, cy + 1.83 * s, 0.385, 0.023, palette[5]));
    }
    for (let i = 0; i < 6; i++) {
      const a = (TAU * i) / 6;
      const spoke = M.beam(0, cy, 0.58, 0.8 * Math.cos(a), cy + 0.8 * Math.sin(a), 0.6, 0.088, palette[5]);
      for (const face of spoke.faces) face.emissive = 0.52;
      parts.push(spoke);
    }
    parts.push(wheel([[0, 0.59], [0.22, 0.59], [0.23, 0.66], [0.19, 0.72], [0, 0.72]], palette[4]));
    for (const side of [-1, 1]) {
      parts.push(
        chip(0.56, 4.51, 0.54, side * 2.27, 2.25, -0.01, palette[3], 0.21),
        chip(0.4, 4.2, 0.41, side * 2.51, 2.1, -0.07, palette[2], 0.18)
      );
      for (let k = 0; k < 9; k++) {
        const a = ((k + 0.45) * Math.PI) / 9,
          x = side * (2.1 * Math.sin(a) + 0.47),
          y = cy + 2.12 * Math.cos(a);
        parts.push(shard(x, y - 0.3, 0.07, 0.24 + random() * 0.11, 0.61 + random() * 0.52, side * (0.22 + 0.21 * Math.cos(a)), random));
      }
      for (let i = 0; i < (lite ? 12 : 25); i++) {
        const shoulder = i % 2,
          t = random(),
          x = side * (1.85 + t * 0.94);
        const y = shoulder ? 3.46 + random() * 0.72 : -0.12;
        parts.push(
          shard(
            x,
            y,
            0.02 + random() * 0.21,
            0.12 + random() * 0.25,
            0.42 + random() * (shoulder ? 1.08 : 1.68),
            side * (0.12 + 0.55 * t),
            random
          )
        );
      }
    }
    // A minting die around the handwheel. The lower lines run left to right with
    // their crowns toward the hub, just as on the reverse of a coin.
    parts.push(wheel([[0.95, 0.422], [0.98, 0.448], [1.57, 0.448], [1.6, 0.422]], "#263d49"));
    for (const radius of [0.97, 1.59]) parts.push(wheel([
      [radius - 0.017, 0.446], [radius, 0.47], [radius + 0.017, 0.446]
    ], "#d1ab74", 0.48));
    const legend = (words, cell, radius, up, color) => {
      const g = line(words, cell, color, true).geometry, v = g.verts;
      for (let i = 0; i < v.length; i += 3) {
        const angle = v[i] / radius, r = radius + up * v[i + 1];
        v[i] = r * Math.sin(angle);
        v[i + 1] = cy + up * r * Math.cos(angle);
        v[i + 2] = 0.449 + 0.3 * v[i + 2];
      }
      parts.push(g);
    };
    legend("GENESIS BLOCK", 0.07, 1.31, 1, "#fff0c9");
    legend("THE TIMES 03/JAN/2009 CHANCELLOR ON", 0.026, 1.13, -1, "#e7f4ef");
    legend("BRINK OF SECOND BAILOUT FOR BANKS", 0.034, 1.43, -1, "#e7f4ef");
    // The die's two lozenge stops separate the legends at three and nine o'clock.
    for (const side of [-1, 1]) {
      const mark = M.prism([[0, -0.065], [0.11, 0], [0, 0.065], [-0.11, 0]], 0.026, "#dab987", 0.52);
      parts.push(M.moved(mark, side * 1.38, cy, 0.47));
    }
    parts.push(wheel([[0.12, 0.721], [0.145, 0.747], [0.178, 0.747], [0.195, 0.72]], "#caab7e", 0.43));
    // Pinned bronze straps bridge the ice and the jamb. The alternating collars leave
    // a dark joint between each knuckle and a polished lip at either end of the pin.
    for (const y of [1.2, 3.3]) {
      parts.push(chip(0.66, 0.19, 0.23, -1.99, y, 0.37, "#89684e", 0.055));
      for (const dy of [-0.122, 0, 0.122]) {
        const collar = M.lathe({ segments: lite ? 8 : 16, profile: [
          [0.079, -0.054], [0.091, -0.042], [0.091, 0.04], [0.079, 0.053]
        ], color: dy === 0 ? "#947352" : "#b59a74" });
        parts.push(M.moved(collar, -2.19, y + dy, 0.49));
      }
      for (const dy of [-0.19, 0.19]) parts.push(chip(0.17, 0.044, 0.17, -2.19, y + dy, 0.49, "#d6b781", 0.016));
    }
    return ice(M.merge(...parts), lite);
  };
  // Centre the visible carving, including the date's separator, using ink bounds rather than the font's trailing advance.
  const line = (text, cell, color, lite) => {
    let { geometry } = BL.poolModels.carve(text, { joined:true, cell, color, emissive: 0.69 });
    if (text.includes("·") && !BL.hubModels.SIGN_GLYPHS["·"]) {
      let advance = 0;
      for (const ch of text.slice(0, text.indexOf("·"))) advance += ch === " " ? 2.4 : 4;
      geometry = M.merge(geometry, chip(cell, cell, 0.08, (advance + 1) * cell, -2 * cell, 0.16, color, 0.015, 0.69));
    }
    const { lo, hi } = bounds(geometry);
    M.moved(geometry, -(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]);
    return { geometry: ice(geometry, lite), width: hi[0] - lo[0], height: hi[1] - lo[1] };
  };
  // A seam has an uneven spine and two exposed fracture planes. Its crystals grow
  // from the spine, leaving the open part of an arch and the sign face clear.
  const rimeSeam=(parts,path,width,random)=>{
    const g=M.geometry();let last;
    for(let i=0;i<path.length;i++){
      const [x,y,z]=path[i],a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
      const dx=b[0]-a[0],dy=b[1]-a[1],radius=width*(.74+.48*random()),scale=radius/(Math.hypot(dx,dy)||1);
      const nx=-dy*scale,ny=dx*scale,offset=(random()-.5)*.46;
      const row=[M.pushVert(g,x+nx,y+ny,z),M.pushVert(g,x+nx*offset,y+ny*offset,z+radius*.84),
        M.pushVert(g,x-nx,y-ny,z)];
      if(last)for(let k=0;k<2;k++){
        const tone=2+k+Math.floor(random()*2);
        M.face(g,[last[k],last[k+1],row[k+1]],rgb(palette[tone]),{emissive:.36});
        M.face(g,[last[k],row[k+1],row[k]],rgb(palette[tone+1]),{emissive:.38});
      }
      last=row;
    }
    parts.push(g);
  };
  const spray=(parts,x,y,z,angle,length,radius,random)=>{
    const prism=shard(0,0,0,radius,length,length*(random()-.5)*.36,random);
    parts.push(M.moved(M.turnedZ(prism,angle),x,y,z));
  };
  // Half-widths along the freeze front, in hall metres. The west sheet climbs high over the bar end
  // before breaking into the waterfront bays. The east sheet drops toward the bottle rail.
  const wallRime = (west, lite) => {
    const G = BL.pokerGlazing, glass = G.barGlass, clamp = BL.math.clamp;
    const random = BL.math.mulberry32(west ? 27791 : 80347), g = M.geometry(), parts = [g];
    const paths = west ? [
      [[-1.8,3.2,.95],[-4.2,4.5,1.35],[-7.5,5.25,1.1],[-11,5.0,.93],[-14.4,5.85,1.12],
       [-17.5,7.25,.70],[-21.2,7.7,.52],[-25.8,7.05,.69],[-30.3,7.7,.35],[G.WEST_X+.35,8.8,.02]],
      [[-2.7,1.0,.66],[-5.4,1.5,.75],[-8.2,2.9,.57],[-10.1,3.2,.38],[-13.2,4.5,.03]],
      [[-4.3,6.9,1.12],[-7.1,7.45,.99],[-10.5,7.24,.54],[-13.4,8.3,.36],[-17.3,8.92,.02]],
      [[-24.9,7.22,.50],[-26.5,6.25,.48],[-27.7,4.2,.28],[-31.4,3.35,.21],[-34.7,2.17,.02]]
    ] : [
      [[1.65,2.1,1.0],[3.7,3.72,1.38],[6.6,4.6,.95],[9.5,4.3,.73],[12.7,3.12,.91],
       [16.2,3.65,.64],[19.1,3.04,.40],[21.7,3.48,.26],[G.SIDE_X-.32,4.8,.02]],
      [[4.2,6.17,1.2],[7.6,6.45,1.15],[10.5,7.35,.87],[14.0,7.65,.7],[17.3,7.14,.52],[21.0,8.42,.29],[23.84,8.78,.02]],
      [[2.3,.9,.65],[5.5,1.55,.61],[7.8,1.22,.34],[10.3,2.14,.02]],
      [[12.3,3.36,.56],[14.1,2.14,.43],[16.8,1.37,.36],[20.9,.81,.02]]
    ];
    // Depth is relative to the end glass. Near the vault it meets the surround and over the bar
    // it follows the second, inset facade; the branches stay behind the bar fittings.
    const front = (x,y) => {
      const facade = clamp(1-Math.max(glass.left-x,x-glass.right,0)/.85,0,1);
      const surround = clamp(1-Math.max(Math.abs(x)-2.6,0)/1.1,0,1);
      const board = clamp(1-Math.max(Math.abs(x)-6.3,Math.abs(y-6.4)-1.55,0)/1.05,0,1);
      return .045 + Math.max(facade*(G.END_Z+glass.z), surround*.83, board*.63);
    };
    const height = (x,y) => clamp(y,.10,G.HEAD-.08);
    // Frost collects under the cornice and fans down the cold panes. Deep pockets meet the main
    // seams at different bays; the thin, ragged sill under each pocket catches the light.
    const extent = west ? -G.WEST_X : G.SIDE_X, outward = west ? -1 : 1;
    const pockets = west ? [[1,5,1.2],[8.2,5.3,1.75],[16.4,3.7,1.28],[24.9,4.8,2.0],[32,2.8,.77]]
      : [[2.9,5.2,1.38],[8.7,4.2,1.85],[14.4,5.1,1.37],[20.8,2.8,1.02]];
    const steps = Math.ceil(extent/(lite?.64:.34));
    let previous;
    for (let i=0;i<=steps;i++) {
      const u=extent*i/steps, x=u*outward, top=G.HEAD-.025;
      let depth=.11+.07*Math.sin(u*1.6);
      for (const [centre,span,drop] of pockets) {
        const t=Math.max(0,1-Math.abs(u-centre)/span);
        depth+=drop*t*t*(3-2*t);
      }
      const y=top-depth*(.88+.21*random());
      const toe=x+outward*Math.min(.43,depth*.22)*Math.sin(u*.83);
      const row=[[x,top,.035],[x,top-depth*.36,.084],[toe,y+.055,.064],[toe,y,.023]]
        .map(([xx,yy,z])=>M.pushVert(g,xx,yy,front(xx,yy)+z));
      if (previous) for (let k=0;k<3;k++) {
        const indices=[previous[k],row[k],row[k+1],previous[k+1]];
        M.face(g,west?indices:indices.reverse(),rgb(palette[k===0?3:k===1?4:6]),{emissive:k===2?.52:.38});
      }
      previous=row;
    }
    const sheet = (path, forks) => {
      const rows = [];
      for (let j=1;j<path.length;j++) {
        const [x,y,w] = path[j-1], [bx,by,bw] = path[j];
        const dx=bx-x, dy=by-y, len=Math.hypot(dx,dy), nx=-dy/len, ny=dx/len;
        const count=Math.ceil(len/(lite?.86:.49));
        for (let i=j===1?0:1;i<=count;i++) {
          const t=i/count, width=w+(bw-w)*t;
          const shift=Math.sin(Math.PI*t)*(random()-.5)*Math.min(.48,width*.48);
          rows.push([x+dx*t+nx*shift,y+dy*t+ny*shift,width]);
        }
      }
      let last;
      for (let i=0;i<rows.length;i++) {
        const [x,y,w]=rows[i], a=rows[Math.max(0,i-1)], b=rows[Math.min(rows.length-1,i+1)];
        const dx=b[0]-a[0], dy=b[1]-a[1], len=Math.hypot(dx,dy), nx=-dy/len, ny=dx/len;
        const lower=w*(.65+.45*random()), upper=w*(.67+.49*random()), ridge=w*(random()-.5)*.38;
        const row = [-lower,ridge,upper].map((offset,k) => {
          const xx=x+nx*offset, yy=height(xx,y+ny*offset);
          return M.pushVert(g,xx,yy,front(xx,yy)+(k===1 ? .038+.095*w : .012+.016*random()));
        });
        if (last) for (let k=0;k<2;k++) {
          const shade=(ny>0 ? k : 1-k)===1 ? 4 : 3;
          M.face(g,[last[k],row[k],row[k+1]],rgb(palette[shade]),{emissive:.32});
          M.face(g,[last[k],row[k+1],last[k+1]],rgb(palette[shade+(random()<.35?1:0)]),{emissive:.34});
        }
        last=row;
        if (!forks || i===0 || i===rows.length-1) continue;
        const distance=Math.hypot(x-a[0],y-a[1]);
        if (w>.2 && random()<distance*.63) {
          const sign=random()<.5?-1:1, reach=(.36+.93*random())*Math.sqrt(w), along=(1.1+1.05*random())*reach;
          const tx=x+along*dx/len, ty=y+along*dy/len;
          sheet([[x,y,w*.36],[tx+nx*sign*reach*.66,ty+ny*sign*reach*.66,w*.20],
            [tx+along*.48*dx/len+nx*sign*reach,ty+along*.48*dy/len+ny*sign*reach,.013]],false);
        }
        if (w>.42 && random()<distance*(lite?.19:.36)) {
          const down=ny>0?-lower:upper, xx=x+nx*down*.86, yy=height(xx,y+ny*down*.86);
          spray(parts,xx,yy,front(xx,yy)+.025,Math.PI+(random()-.5)*.36,.19+w*.58*random(),.045+w*.065,random);
        }
      }
    };
    for (const path of paths) sheet(path,true);
    if(west){
      const door=G.barDoor, x=door.x, crown=door.crown;
      // Runoff from the hanging sheet spreads over the cold glass at the west shoulder.
      // The other bank is steeper, where the bottle racks shelter the foot of the ice.
      sheet([[-30.4,7.71,.28],[x-7.1,7.53,.48],[x-5.26,6.71,.74],[x-5.1,5.23,.48],
        [x-5.51,3.77,.36],[x-6.18,2.29,.12],[x-6.3,1.44,.025]],true);
      sheet([[x-5.25,5.98,.40],[x-6.55,5.17,.30],[x-7.35,4.98,.16],[-30.78,4.12,.025]],true);
      sheet([[-11.1,5.1,.46],[x+6.72,6.85,.42],[x+5.58,7.17,.56],[x+4.99,6.18,.37],[x+4.75,4.53,.13]],true);

      // The seam from the vault divides over the bottle niches. Its heavier fold
      // lands on the central pier; the thin tongue ends at the far springing.
      const bar=BL.pokerTerrace.westBar;
      sheet([[bar.x-2.1,5.30,.29],[bar.x-.77,5.08,.23],[bar.x-.30,4.76,.16],
        [bar.x,4.55,.11],[bar.x+.035,4.05,.018]],false);
      sheet([[bar.x-.77,5.08,.12],[bar.x+1.24,5.16,.095],[bar.x+3.25,4.76,.09],
        [bar.x+4.93,4.65,.06],[bar.x+5.98,4.39,.018]],false);

      // Cross-sections through one continuous ice mass. The courtyard face swells out
      // at the feet; above, a fractured overhang and thin flakes catch the hall light.
      const left=crown[0][0], right=crown[crown.length-1][0], cut=door.cut;
      const sections=[
        [left,0,-cut-1.18,0],[left,.62,-cut-.83,.79],[left,1.33,-cut-.70,1.55],
        [left,2.06,-cut-.93,2.37],
        ...crown.map(([u,y],i)=>{
          const side=Math.abs(u/cut), outer=u*(1.17+.11*side)+.11*Math.sin(u*2.4);
          const outerY=door.top+.46+.32*Math.sin(1.17*u)+.20*Math.cos(2.77*u);
          return [u,y,i===0?-cut-.96:i===crown.length-1?cut+.84:outer,outerY];
        }),
        [right,3.05,cut+.82,3.34],[right,2.24,cut+.50,2.09],
        [right,1.12,cut+.64,1.42],[right,.55,cut+.59,.64],[right,0,cut+.80,0]
      ];
      const shades=[3,2,2,4,5,3,4,2], veins=[];
      let last;
      for(const [u,y,outer,outerY] of sections){
        const dx=outer-u,dy=outerY-y, face=G.END_Z+glass.z;
        const bulge=.23+.21*Math.cos(u*1.36+y*.8)+.12*random();
        const ridge=.42+.11*Math.sin(u*1.6-y);
        const row=[[outer,outerY,-.18],[u+.32*dx,y+.32*dy,-.55-bulge],
          [u+.07*dx,y+.07*dy,-.32],[u,y,.08],[u+.12*dx,y+.12*dy,face+.13+bulge],
          [u+ridge*dx,y+ridge*dy,face+.38+bulge],[u+.77*dx,y+.77*dy,face+.14],[outer,outerY,face+.018]]
          .map(([xx,yy,z])=>M.pushVert(g,x+xx,yy,z));
        if(last)for(let i=0;i<row.length;i++){
          const next=(i+1)%row.length, tone=shades[i];
          M.face(g,[last[i],row[i],row[next]],rgb(palette[tone]),{emissive:.31});
          M.face(g,[last[i],row[next],last[next]],rgb(palette[tone+(random()<.44?1:0)]),{emissive:.35});
        }
        // A pale pressure seam emerges from the face, dies away, then reappears
        // across a different plate. The gaps leave broad stretches of blue ice.
        veins.push([x+u+ridge*dx,y+ridge*dy,face+.40+bulge]);
        last=row;
      }
      for(const [start,end,width] of [[1,8,.085],[9,16,.052],[17,24,.105],[26,30,.068]])
        rimeSeam(parts,veins.slice(start,end),width,random);

      // Pendant families grow at runoff lips. The tips stop above the shared
      // clearance profile and leave the bridge visible in the broad central bay.
      for(const [centre,span,drop] of [[-3.62,.64,.84],[-2.56,.46,.49],[.36,.41,.33],[2.89,.69,.67]]){
        const count=lite?3:6;
        for(let j=0;j<count;j++){
          const t=(j+.28+.44*random())/count, u=centre+(t-.5)*span;
          const length=drop*(.28+.72*Math.sin(Math.PI*t))*(.74+.35*random());
          const yy=G.barHeadroom(x+u)+.08+length;
          parts.push(shard(x+u,yy,front(x+u,yy)+.19,.047+length*.11,-length,.05*(random()-.5),random));
        }
      }
      // Split fins approach the foot of the arch from the wall, like broken
      // pressure plates embedded in the sill. Their tips lean away from the aisle.
      for(const side of [-1,1]){
        for(let j=0;j<(lite?3:6);j++){
          const t=j/6, u=side*(cut+.20+t*.74), h=(.39+random()*.9)*(1-.48*t);
          spray(parts,x+u,.01,.18+.57*random(),-side*(.18+.46*t),h,.12+.12*random(),random);
        }
      }
    }
    const frozen=ice(M.merge(...parts),lite);
    // Frost scatters light while the basin remains visible through the thin sheets.
    frozen.glassOpacity=.79; frozen.glassGrazing=.12; frozen.castShadow=false;
    return frozen;
  };
  const shelfIce=(cx,bays,rad,z,lite,width)=>{
    const parts=[],random=BL.math.mulberry32(cx<0?21903:51732);
    for(const offset of bays){
      const x=cx+offset,front=z+.29,path=[];
      // From the foot of one jamb, over the elliptical arch, down the other jamb.
      for(let i=0;i<6;i++)path.push([x-rad,.12+i*.557,front]);
      const steps=lite?10:21;
      for(let i=0;i<=steps;i++){
        const a=Math.PI*(1-i/steps);
        path.push([x+rad*Math.cos(a),3.46+.96*Math.sin(a),front]);
      }
      for(let i=5;i>=0;i--)path.push([x+rad,.12+i*.557,front]);
      rimeSeam(parts,path,rad<1?.09:.13,random);
      // The cap curls over the arch. Long pendant teeth hang at its shoulders,
      // with short upright blades between them above the racks of stemware.
      const cap=[],n=Math.ceil(rad*(lite?4:8));
      for(let j=0;j<=n;j++){
        const u=j/n,xx=x+(2*u-1)*(rad+.07),shoulder=Math.abs(2*u-1);
        cap.push([xx,4.55+.04*Math.sin(8*u+offset),z+.06]);
        // Runoff pools at the haunches. Leave the crown thin enough to read the brass arch.
        const runoff=shoulder*shoulder*(.72+.28*Math.cos(u*24+offset));
        const length=.10+random()*(.14+.45*runoff);
        if(cx>0 || runoff>.44 || j%4===1)
          spray(parts,xx,4.55,z+.09,(random()-.5)*.68,length,.07+.12*length,random);
        if(runoff>.35 || j%5===2)spray(parts,xx,4.54,z+.13,Math.PI+(random()-.5)*.23,
          .09+runoff*.75+random()*.1,.055+.065*runoff,random);
      }
      rimeSeam(parts,cap,.11,random);
      for(const side of [-1,1]){
        for(let y=.34+random()*.16;y<3.56;y+=.31+random()*(lite?.50:.28)){
          const length=.18+random()*.47;
          spray(parts,x+side*(rad+.025),y,front,Math.PI+side*(.25+random()*.47),length,.06+length*.10,random);
        }
      }
    }
    if(cx<0 && width>0){
      // Three runs of frost follow the architecture: the jamb feeds the cornice,
      // a thinner branch follows the first arch, and a frozen lip turns the counter.
      const end=cx-width/2,front=z+2.56,back=BL.pokerGlazing.barGlass.z-.14;
      const spring=cx+bays[0]-rad;
      rimeSeam(parts,[[end+.35,5.16,back+.49],[end+.52,4.91,z+.08],
        [spring+.71,4.66,z+.17],[spring+1.04,4.56,z+.21],[cx+bays[0],4.56,z+.19],
        [cx-.65,4.52,z+.20],[cx,4.54,z+.21],[cx+1.01,4.50,z+.19]],.13,random);
      rimeSeam(parts,[[end+.24,3.96,back+.46],[spring+.05,3.67,z+.24],
        [spring+.02,3.41,z+.34],[spring+.04,2.82,z+.31],[spring-.04,2.33,z+.35]],.095,random);

      // Sections along the aisle-facing edge and around its corner. A thin toe hangs
      // below the nosing; the wider upper face lies directly on the marble.
      const lip=M.geometry(), run=[
        [end-.15,back,.78,.42],[end-.15,back+.50,.36,.31],[end-.15,back+.94,.24,.16],
        [end-.15,front-1.43,.28,.19],[end-.15,front-.82,.20,.13],[end-.15,front-.33,.14,.09],
        [end-.15,front+.29,.22,.15],[end+.23,front+.29,.15,.12],
        [end+.65,front+.29,.10,.06],[end+1.02,front+.29,.054,.034],[end+1.35,front+.29,.009,.009]
      ];
      let previous;
      for(let i=0;i<run.length;i++){
        const [x,zz,w,drop]=run[i],a=run[Math.max(0,i-1)],b=run[Math.min(i+1,run.length-1)];
        const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),nx=dz/len,nz=-dx/len;
        const row=[[w,1.025],[w*.26,1.04+w*.14],[-.025,1.017],[-.029,.995-drop*.65],[.012,.995-drop]]
          .map(([v,y])=>M.pushVert(lip,x+nx*v,y,zz+nz*v));
        if(previous)for(let j=0;j<4;j++){
          const tone=[4,5,3,5][j];
          M.face(lip,[previous[j],previous[j+1],row[j+1]],rgb(palette[tone]),{emissive:.34});
          M.face(lip,[previous[j],row[j+1],row[j]],rgb(palette[tone+1]),{emissive:.33});
        }
        previous=row;
      }
      parts.push(lip);
    }
    if(cx>0){
      // On the low rail only the nosing and underside freeze, below the bottles.
      const half=bays[1]-rad,path=[];
      for(let i=0;i<=20;i++){
        const x=cx-half+2*half*i/20;
        path.push([x,.94+.017*Math.sin(i*1.2),z+.36]);
        if(i%3===0)spray(parts,x,.93,z+.34,Math.PI+.15*(random()-.5),.07+random()*.15,.046,random);
      }
      rimeSeam(parts,path,.042,random);
    }
    return ice(M.merge(...parts),lite);
  };
  const sign = lite => {
    const parts = [],
      random = BL.math.mulberry32(10309);
    for (const [w, h, z, c] of [[12.95, 3.27, -0.09, 3], [12.72, 3.1, 0.04, 5], [12.48, 2.9, 0.14, 1], [12.2, 2.69, 0.19, 0]])
      parts.push(chip(w, h, 0.22, 0, 0, z, palette[c], 0.1));
    for (const side of [-1, 1])
      for (const up of [-1, 1]) {
        // Fern frost grows toward the lettering from four symmetrical corners.
        for (let i = 0; i < (lite ? 6 : 13); i++) {
          const t = i / 13,
            x = side * (6.02 - 0.7 * t),
            y = up * (1.2 - 0.65 * t);
          parts.push(
            M.beam(x, y, 0.317, x - side * 0.23, y + up * 0.075, 0.318, 0.023, palette[5]),
            M.beam(x, y, 0.319, x + side * 0.045, y - up * 0.23, 0.319, 0.018, palette[4])
          );
        }
        parts.push(M.beam(side * 6.05, up * 1.23, 0.32, side * 5.31, up * 0.55, 0.32, 0.027, palette[5]));
        for (let i = 0; i < 3; i++)
          parts.push(shard(side * (6.18 + i * 0.08), up * (1.34 - 0.13 * i), 0.075, 0.09, up * (0.24 + 0.05 * i), side * 0.11, random));
      }
    // Overlapping fans follow the entire rim, with deeper growth at the
    // corners and scattered upright, oblique and hanging tips between them.
    for(const up of [-1,1]){
      const path=[],groups=lite?16:31;
      for(let j=0;j<=groups;j++){
        const u=j/groups,x=(2*u-1)*6.36,corner=Math.abs(2*u-1)**3;
        const y=up*(1.50+.04*Math.sin(j*1.7)),z=.22+.065*random();
        path.push([x,y,z]);
        for(let k=0;k<(lite?1:2)+(corner>.55?1:0);k++){
          const length=.19+.49*random()+.41*corner,radius=.10+length*.14;
          spray(parts,x+(random()-.5)*.22,y,z+.04*random(),(up>0?0:Math.PI)+(random()-.5)*1.65,length,radius,random);
        }
      }
      rimeSeam(parts,path,.18,random);
    }
    for(const side of [-1,1]){
      const path=[];
      for(let j=0,n=lite?5:10;j<=n;j++){
        const y=(2*j/n-1)*1.49,x=side*(6.33+.035*Math.sin(4*y));
        path.push([x,y,.23]);
        spray(parts,x,y,.24,-side*(.75+.95*random()),.27+.49*random(),.12+.10*random(),random);
      }
      rimeSeam(parts,path,.17,random);
    }
    return ice(M.merge(...parts), lite);
  };
  // Behind each alcove (`alcoves`, room-local { x, z }, x at the alcove's mouth) the shell is pushed back to `DENT`
  // from the middle, fully within `reach` along the wall and below 2.4 m, easing out over the next half metre and up to
  // 3.1 m, so the alcove sits in the wall's thickness; foot plates and icicles that would stand in it are left out.
  const DENT = 6.7, reach = 1.2;
  const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  const dent = (alcoves, x, y, z) => {
    for (const al of alcoves) {
      if (Math.sign(x) !== Math.sign(al.x)) continue;
      const k = ease((reach + 0.5 - Math.abs(z - al.z)) / 0.5) * ease((3.1 - y) / 0.7);
      if (k > 0 && Math.abs(x) < DENT) x += Math.sign(x) * (DENT - Math.abs(x)) * k;
    }
    return x;
  };
  const inAlcove = (alcoves, x, y, z) => alcoves.some(al => Math.sign(x) === Math.sign(al.x) && Math.abs(z - al.z) < reach + 0.5 && y < 3.1);
  const cavern = (r, lite, alcoves = []) => {
    const g = M.geometry(),
      parts = [g],
      random = BL.math.mulberry32(5617);
    const ribs = lite ? 12 : 24,
      cuts = lite ? 13 : 23,
      rows = [], spots = [];
    // Successive unequal cross sections form a continuous inward-facing shell; folded strata run along it.
    for (let j = 0; j <= cuts; j++) {
      const z = (j / cuts - 0.5) * (r.d + 2.6),
        row = [], spot = [];
      for (let i = 0; i <= ribs; i++) {
        const a = (Math.PI * i) / ribs,
          wave = Math.sin(z * 1.17 + 2.3 * a),
          bend = Math.sin(4 * a - z * 0.57);
        const x = -Math.cos(a) * (r.w / 2 - 0.28 + 0.2 * wave + 0.23 * bend);
        const y = -0.16 + Math.sin(a) * (r.h - 0.1 + 0.33 * wave + 0.29 * bend);
        row.push(M.pushVert(g, dent(alcoves, x, y, z), y, z));
        spot.push([x, y, z]);
      }
      rows.push(row);
      spots.push(spot);
    }
    const facet = (ids, t) => M.face(g, ids, rgb(palette[t]), { emissive: 0.32 + t * 0.035 });
    // Canvas 2D sorts whole faces, so under `lite` a shell triangle reaching into a dent is cut `SPLIT` ways a side
    // before denting: no long facet from the dent's back out to the plain wall then sorts over an alcove's arch. Every
    // cut triangle uses the same count and the dent is nil on the edges they share with uncut ones, so nothing cracks.
    const SPLIT = 4;
    const inDent = (p, q, s) => lite && alcoves.some(al => [p, q, s].some(v => Math.sign(v[0]) === Math.sign(al.x)) &&
      Math.min(p[1], q[1], s[1]) < 3.1 && Math.min(p[2], q[2], s[2]) < al.z + reach + 0.5 && Math.max(p[2], q[2], s[2]) > al.z - reach - 0.5);
    const cut = (p, q, s, t) => {
      const ids = [];
      for (let u = 0; u <= SPLIT; u++)
        for (let v = 0; v <= SPLIT - u; v++) {
          const at = k => p[k] + ((q[k] - p[k]) * u + (s[k] - p[k]) * v) / SPLIT, y = at(1), z = at(2);
          ids.push(M.pushVert(g, dent(alcoves, at(0), y, z), y, z));
        }
      const id = (u, v) => ids[u * (SPLIT + 1) - (u * (u - 1)) / 2 + v];
      for (let u = 0; u < SPLIT; u++)
        for (let v = 0; v < SPLIT - u; v++) {
          facet([id(u, v), id(u + 1, v), id(u, v + 1)], t);
          if (u + v < SPLIT - 1) facet([id(u + 1, v), id(u + 1, v + 1), id(u, v + 1)], t);
        }
    };
    for (let j = 0; j < cuts; j++)
      for (let i = 0; i < ribs; i++) {
        const a = rows[j],
          b = rows[j + 1],
          A = spots[j],
          B = spots[j + 1],
          fold = Math.sin(i * 1.12 + 0.75 * Math.sin(j * 0.46) + Math.cos(i * 0.36 - j * 0.21));
        const c = fold > 0.78 ? 4 : fold > 0.1 ? 3 : fold > -0.65 ? 2 : 1, d = random() > 0.82 ? Math.min(5, c + 1) : c;
        if (inDent(A[i], A[i + 1], B[i])) cut(A[i], A[i + 1], B[i], c);
        else facet([a[i], a[i + 1], b[i]], c);
        if (inDent(A[i + 1], B[i + 1], B[i])) cut(A[i + 1], B[i + 1], B[i], d);
        else facet([a[i + 1], b[i + 1], b[i]], d);
      }
    // Broken shelves fold across the ends of the chamber. A deep cleft sits just left of the plinth.
    for (const side of [-1, 1]) {
      const nx = lite ? 13 : 25,
        ny = lite ? 8 : 16,
        grid = [];
      for (let j = 0; j <= ny; j++) {
        const row = [];
        for (let i = 0; i <= nx; i++) {
          const x = (i / nx - 0.5) * (r.w + 1.8),
            v = j / ny;
          const y = -0.24 + (r.h + 1.1) * v + 0.25 * Math.sin(x * 0.66 + v * 2.8) + 0.22 * Math.cos(v * 5 + x * 0.25);
          const fold = Math.sin(j * 1.18 + x * 0.47 + 0.65 * Math.sin(x * 0.65 + j * 0.26));
          const cleft = Math.exp(-((x + 2.15 - 0.38 * y) ** 2) / 0.6 - (y - 2.0) ** 2 / 2.7);
          const z = side * (r.d / 2 + 0.12 + fold * 0.32 + 1.06 * cleft);
          row.push(M.pushVert(g, x, y, z));
        }
        grid.push(row);
      }
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const a = grid[j],
            b = grid[j + 1],
            f = [a[i], a[i + 1], b[i]],
            h = [a[i + 1], b[i + 1], b[i]];
          const x = g.verts[a[i] * 3],
            y = g.verts[a[i] * 3 + 1];
          const fold = Math.cos(j * 1.18 + x * 0.47 + 0.65 * Math.sin(x * 0.65 + j * 0.26));
          const c = Math.abs(x + 2.15 - 0.38 * y) < 0.55 && Math.abs(y - 2) < 1.5 ? 0 : fold > 0.77 ? 4 : fold > 0.08 ? 3 : fold > -0.57 ? 2 : 1;
          facet(side < 0 ? f : f.reverse(), c);
          facet(side < 0 ? h : h.reverse(), c);
        }
    }
    // The foot of the ice collects broken plates, particularly around the recessed deposit boxes.
    for (const side of [-1, 1]) {
      for (let j = 0; j < (lite ? 9 : 18); j++) {
        const z = -r.d / 2 + random() * r.d, plate = shard(side * (r.w / 2 - 0.62), -0.16, z, 0.16 + random() * 0.36, 0.34 + random() * 0.87, -side * random() * 0.32, random);
        if (!inAlcove(alcoves, side, 0, z)) parts.push(plate);
      }
      const dx = side * 3.64;
      parts.push(
        chip(3.28, 0.56, 0.95, dx, 0.24, -r.d / 2 + 0.11, palette[3], 0.22),
        chip(3.16, 0.22, 0.72, dx, 2.23, -r.d / 2 + 0.13, palette[4], 0.096)
      );
      for (const end of [-1, 1]) parts.push(chip(0.36, 2.12, 0.86, dx + end * 1.48, 1.11, -r.d / 2 + 0.11, palette[2], 0.15));
    }
    for (let k = 0; k < (lite ? 40 : 100); k++) {
      const a = 0.39 + random() * 2.36,
        z = (random() - 0.5) * (r.d - 0.36);
      const roof = Math.sin(a) * (r.h - 0.1 + 0.33 * Math.sin(z * 1.17 + 2.3 * a) + 0.29 * Math.sin(4 * a - z * 0.57)) - 0.16;
      const x = -Math.cos(a) * (r.w / 2 - 0.28 + 0.2 * Math.sin(z * 1.17 + 2.3 * a) + 0.23 * Math.sin(4 * a - z * 0.57));
      if (Math.abs(x) > 4.1 || roof > 4.12) {
        const icicle = shard(x, roof + 0.12, z, 0.045 + random() * 0.13, -0.2 - random() * 0.55, 0.075 * (random() - 0.5), random);
        if (!inAlcove(alcoves, x, roof, z)) parts.push(icicle);
      }
    }
    // Two frozen pendant crowns grow directly from the cave roof above the side seats.
    for(const side of [-1,1]){
      const x=side*3.35,z=-1.35;
      parts.push(M.moved(M.torus(.58,.089,"#9cd9ec",.58,lite?12:24,5),x,3.62,z));
      parts.push(shard(x,4.46,z,.17,-.88,.03,random));
      for(let j=0;j<(lite?6:12);j++){
        const a=j*TAU/(lite?6:12);
        parts.push(shard(x+.55*Math.cos(a),3.68,z+.55*Math.sin(a),.088,-.29-.31*random(),.08*Math.sin(a),random));
      }
    }
    // Uneven laminae make a natural split stump. Each circumference changes independently.
    const pedestal = [],
      count = lite ? 14 : 28;
    for (const [y, radius] of [[0, 1.61], [0.12, 1.55], [0.27, 1.4], [0.34, 1.49], [0.52, 1.28], [0.68, 1.19], [0.79, 1.08]]) {
      const row = [];
      for (let i = 0; i < count; i++) {
        const a = (TAU * i) / count,
          d = radius + 0.1 * Math.sin(a * 3 + 0.9 * y) + 0.065 * Math.cos(a * 7 - y * 3.8);
        row.push(M.pushVert(g, d * Math.cos(a), y + 0.045 * Math.sin(3 * a + 0.4) + 0.023 * Math.cos(5 * a), d * Math.sin(a)));
      }
      pedestal.push(row);
    }
    for (let j = 1; j < pedestal.length; j++)
      for (let i = 0; i < count; i++) {
        const k = (i + 1) % count,
          a = pedestal[j - 1],
          b = pedestal[j];
        facet([a[i], b[i], b[k], a[k]], [2, 3, 1, 4, 2, 5][j - 1]);
      }
    facet(pedestal[pedestal.length - 1].slice().reverse(), 4);
    // The top of the glacial floor uses the same fracture field. The flat collision floor is immediately beneath.
    // Under `lite` it stops at the alcoves' mouths, a strip on beneath each, so Canvas 2D's sort keeps it under them;
    // each strip is cut short either side of its alcove, or seen from close by its long run sorts over the alcove.
    const edges = lite && alcoves.length ? [-r.w / 2, Math.min(...alcoves.map(al => -Math.abs(al.x))), Math.max(...alcoves.map(al => Math.abs(al.x))), r.w / 2] : [-r.w / 2, r.w / 2];
    for (let k = 1; k < edges.length; k++) {
      const x0 = edges[k - 1], x1 = edges[k], al = lite && alcoves.find(al => Math.sign(al.x) === Math.sign(x0 + x1));
      const zs = al ? [r.d / 2 + 0.9, al.z + reach, al.z - reach, -r.d / 2 - 0.9] : [r.d / 2 + 0.9, -r.d / 2 - 0.9];
      for (let j = 1; j < zs.length; j++) {
        const floor = [[x0, 0.003, zs[j - 1]], [x1, 0.003, zs[j - 1]], [x1, 0.003, zs[j]], [x0, 0.003, zs[j]]];
        M.face(g, floor.map(p => M.pushVert(g, ...p)), rgb("#43586b"), { emissive: 0.28 });
      }
    }
    return ice(M.merge(...parts), lite);
  };
  // The tube's mouth in the Cold Storage floor: a dark well inside a jagged ring of rime about 0.7 m out. Flush with
  // the floor, emissive only and casting nothing; `depthOffset` keeps it over the floor it lies on.
  const tube = lite => {
    const g = M.geometry(), n = lite ? 12 : 28, well = [], lip = [], rime = [];
    for (let i = 0; i < n; i++) {
      const a = -TAU * i / n, c = Math.cos(a), s = Math.sin(a), out = 0.7 + 0.05 * Math.sin(5 * a + 0.7) + 0.03 * Math.cos(11 * a);
      well.push(M.pushVert(g, 0.46 * c, 0.012, 0.46 * s));
      lip.push(M.pushVert(g, 0.53 * c, 0.012, 0.53 * s));
      rime.push(M.pushVert(g, out * c, 0.012, out * s));
    }
    M.face(g, well, rgb("#060c12"), { emissive: 0.12 });
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      M.face(g, [well[i], lip[i], lip[k], well[k]], rgb("#2c5a75"), { emissive: 0.4 });
      M.face(g, [lip[i], rime[i], rime[k], lip[k]], rgb(i % 2 ? "#b6def0" : "#dcf4fb"), { emissive: 0.6 });
    }
    g.castShadow = false; g.depthOffset = true;
    return g;
  };
  const glyph = lite => ice(BL.factoryModels.smoothBitcoin(2.48, (2.48 * 0.32) / 1.9, "#9cd7eb", 0.49), lite);
  // A calved glacier with a snow lip, compressed blue bands and hanging splinters.
  // Keep the industrial deck on a separate mesh so only the ice samples the vault atlas.
  const floe = lite => {
    const g=M.geometry(), parts=[g], random=BL.math.mulberry32(17294), n=lite?28:54;
    const profile=[[.10,-10.9],[.40,-9.7],[.69,-7.3],[.90,-5.65],[.96,-4.2],[1,-3.15],[1,-2.33],[.97,-1.93]];
    const spur=Array.from({length:n},()=>random()-.5);
    let last=[];
    for(let j=0;j<profile.length;j++){
      const [radius,y]=profile[j], row=[];
      for(let i=0;i<n;i++){
        const angle=i*TAU/n, r=radius*(1+.10*spur[i]+.016*Math.sin(i*3+j));
        row.push(M.pushVert(g,19.5*r*Math.cos(angle),y+(j===7?.09:.54)*spur[(i+j)%n],6.2*r*Math.sin(angle)));
      }
      if(j)for(let i=0;i<n;i++){
        const next=(i+1)%n, shade=[0,1,2,3,2,4,4,5][j];
        M.face(g,[last[i],row[i],row[next]],rgb(palette[Math.min(6,shade+(spur[i]>.26?1:0))]),{emissive:.47});
        M.face(g,[last[i],row[next],last[next]],rgb(palette[Math.max(0,shade-(spur[next]<0?1:0))]),{emissive:.43});
      }
      if(j===profile.length-1)M.face(g,row.slice().reverse(),rgb(palette[6]),{emissive:.55});
      if(j===0)M.face(g,row,rgb(palette[1]),{emissive:.37});
      last=row;
    }
    for(let k=0;k<(lite?16:37);k++){
      const a=(k+.5)*TAU/(lite?16:37);
      parts.push(shard(19.1*Math.cos(a),-2.20,6.1*Math.sin(a),.22+.46*random(),-1.4-2.8*random(),.46*Math.cos(a),random));
    }
    return ice(M.merge(...parts),lite);
  };
  // ---- Cold Storage's two alcoves -------------------------------------------------------------------------------
  // The coin's lock: the SHA-256 of the word carved small on the Satoshi plinth's foot (`GENESIS`), as lower-case hex.
  // The padlock shows its first 8; the suite checks the constant against the word.
  const PREIMAGE = "GENESIS", HASH = "901131d838b17aac0f7885b81e03cbdc9f5157a00343d30ab22083685ed1416a";
  const HTLC = Object.freeze({ hash: HASH, shown: HASH.slice(0, 8) + "…" });
  // A flat polygon wound to face `n`, whatever order its corners come in.
  const facet = (g, pts, n, color, emissive) => {
    let nx = 0, ny = 0, nz = 0;
    for (let k = 0; k < pts.length; k++) { const p = pts[k], q = pts[(k + 1) % pts.length]; nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
    const ids = pts.map(p => M.pushVert(g, p[0], p[1], p[2]));
    M.face(g, nx * n[0] + ny * n[1] + nz * n[2] < 0 ? ids.reverse() : ids, color, { emissive });
  };
  const noCast = g => { g.castShadow = false; return g; };
  // Small raised lettering in the signs' alphabet, its front at z 0 and only `depth` deep.
  const small = (text, cell, color, emissive, depth) => {
    const g = line(text, cell, color, true).geometry, v = g.verts;
    for (let i = 2; i < v.length; i += 3) v[i] *= depth / 0.08;
    for (const f of g.faces) f.emissive = emissive;
    return g;
  };
  // The Temple's statue (satoshi-figure.js: OBL's Satoshi figure, inspired by Valentina Picozzi's sculpture in
  // Lugano) baked again in ice from the same shape, coarsely and in the Temple's own manner: upright plates across
  // the figure's width, each row of a plate one slab per run of body, facing -z with its seat on y 0 at life size.
  // About 1,900 faces, about 500 under `lite`; clear pale ice that glows a little and casts nothing.
  const FIGURE = { full: { plates: 16, row: 0.03, dz: 0.02 }, lite: { plates: 9, row: 0.06, dz: 0.04 } };
  const figure = lite => {
    const { inside, near } = BL.satoshiFigure, { plates, row, dz } = lite ? FIGURE.lite : FIGURE.full;
    const g = M.geometry(), W = 0.76, thick = W / plates * 0.62, rows = Math.ceil(0.9 / row), Z0 = -0.66, NZ = Math.ceil(0.96 / dz);
    const tone = (y, lift) => { const t = Math.min(1, y / 0.9), c = [0, 1, 2].map(k => Math.round([116, 178, 206][k] + ([226, 246, 251][k] - [116, 178, 206][k]) * t)); return c.map(v => Math.min(255, Math.round(v * lift))); };
    for (let i = 0; i < plates; i++) {
      const x = -W / 2 + (i + 0.5) * W / plates, xa = x - thick / 2, xb = x + thick / 2, runs = [];
      for (let r = 0; r < rows; r++) {
        const y = (r + 0.5) * row, parts = near(x, y), list = [];
        for (let k = 0; k < NZ;) {
          if (!inside(x, y, Z0 + (k + 0.5) * dz, parts)) { k++; continue; }
          let e = k + 1;
          while (e < NZ && inside(x, y, Z0 + (e + 0.5) * dz, parts)) e++;
          list.push([Z0 + k * dz, Z0 + e * dz]); k = e;
        }
        runs.push(list);
      }
      const covers = (list, za, zb) => list && list.some(([a, b]) => a <= (za + zb) / 2 && b >= (za + zb) / 2);
      for (let r = 0; r < rows; r++) {
        const y0 = r * row, y1 = y0 + row, glow = 0.42 + 0.06 * (i % 3);
        for (const [za, zb] of runs[r]) {
          facet(g, [[xb, y0, za], [xb, y0, zb], [xb, y1, zb], [xb, y1, za]], [1, 0, 0], tone(y1, 1), glow);
          facet(g, [[xa, y0, za], [xa, y0, zb], [xa, y1, zb], [xa, y1, za]], [-1, 0, 0], tone(y1, 0.96), glow);
          facet(g, [[xa, y0, za], [xb, y0, za], [xb, y1, za], [xa, y1, za]], [0, 0, -1], tone(y1, 0.84), glow);
          facet(g, [[xa, y0, zb], [xb, y0, zb], [xb, y1, zb], [xa, y1, zb]], [0, 0, 1], tone(y1, 0.84), glow);
          if (!covers(runs[r + 1], za, zb)) facet(g, [[xa, y1, za], [xb, y1, za], [xb, y1, zb], [xa, y1, zb]], [0, 1, 0], tone(y1, 1.08), glow + 0.08);
          if (!covers(runs[r - 1], za, zb)) facet(g, [[xa, y0, za], [xb, y0, za], [xb, y0, zb], [xa, y0, zb]], [0, -1, 0], tone(y0, 0.7), glow);
        }
      }
    }
    return noCast(g);
  };
  // Canvas 2D sorts whole faces by their middles: cut each upright quad of `g` (two corners level at its foot, two at
  // its head) at every whole `step` of height, so a tall jamb sorts a band at a time against the rime laid over it.
  // The cuts are at the same heights on every piece, so where a jamb and a side wall share a plane the same one wins
  // all the way up.
  const bands = (g, step) => {
    const v = g.verts, out = [], level = (y, at) => Math.abs(y - at) < 1e-6;
    for (const f of g.faces) {
      const ys = f.i.map(i => v[i * 3 + 1]), lo = Math.min(...ys), hi = Math.max(...ys), cuts = [];
      for (let y = (Math.floor(lo / step) + 1) * step; y < hi - 0.05; y += step) if (y > lo + 0.05) cuts.push((y - lo) / (hi - lo));
      const k = ys.findIndex((y, j) => level(y, lo) && level(ys[(j + 1) % ys.length], lo));
      if (f.i.length !== 4 || !cuts.length || k < 0 || !ys.every(y => level(y, lo) || level(y, hi))) { out.push(f); continue; }
      const [a, b, c, d] = [0, 1, 2, 3].map(j => f.i[(k + j) % 4]), at = (p, q, t) => M.pushVert(g, ...[0, 1, 2].map(x => v[p * 3 + x] + (v[q * 3 + x] - v[p * 3 + x]) * t));
      let A = a, B = b;
      for (const t of cuts) { const C = at(b, c, t), D = at(a, d, t); out.push({ ...f, i: [A, B, C, D] }); A = D; B = C; }
      out.push({ ...f, i: [A, B, c, d] });
    }
    g.faces = out;
    return g;
  };
  // An alcove's shell, front at z 0 and open toward +z, `DEPTH` deep: its back, sides, roof and floor, and a rime
  // surround with icicles over the mouth. Cold Storage's walls are dented back behind it (`cavern`).
  // Under `lite` its rime goes into `front` instead (the alcove functions' `front`, below).
  const NICHE = { half: 0.78, depth: 0.9, h: 2.4 };
  const niche = (lite, seed, front) => {
    const { half, depth, h } = NICHE, parts = [], random = BL.math.mulberry32(seed), upright = g => lite ? bands(g, 0.5) : g;
    parts.push(upright(chip(2 * half, h, 0.1, 0, h / 2, -depth - 0.05, palette[0], 0.04, 0.24)), chip(2 * half + 0.24, 0.14, depth + 0.1, 0, h + 0.07, -depth / 2 - 0.05, palette[1], 0.05),
      chip(2 * half, 0.06, depth, 0, 0.03, -depth / 2, palette[2], 0.02, 0.3));
    for (const side of [-1, 1]) parts.push(upright(chip(0.12, h, depth + 0.1, side * (half + 0.06), h / 2, -depth / 2 - 0.05, palette[1], 0.03)), upright(chip(0.24, h + 0.1, 0.2, side * (half + 0.12), (h + 0.1) / 2, -0.1, palette[4], 0.07, 0.34)));
    const path = [];
    for (let i = 0; i < 5; i++) path.push([-half - 0.12, 0.1 + i * 0.52, -0.02]);
    for (let i = 0, n = lite ? 6 : 12; i <= n; i++) { const a = Math.PI * (1 - i / n); path.push([(half + 0.12) * Math.cos(a), h + 0.04 + 0.22 * Math.sin(a), -0.02]); }
    for (let i = 4; i >= 0; i--) path.push([half + 0.12, 0.1 + i * 0.52, -0.02]);
    rimeSeam(lite ? front : parts, path, 0.1, random);
    for (let i = 0, n = lite ? 4 : 9; i < n; i++) {
      const x = (2 * (i + 0.5) / n - 1) * half, length = 0.1 + random() * 0.32;
      spray(parts, x, h + 0.01, -0.06, Math.PI + (random() - 0.5) * 0.3, length, 0.04 + 0.1 * length, random);
    }
    return M.merge(...parts);
  };
  // The Satoshi alcove: the shell, a carved ice plinth whose foot carries the word, and the figure's place on its top.
  // Canvas 2D sorts whole faces by their middles: the foot's front face, centred behind the word, sorted over its far
  // letters from either oblique, and the jambs' tall faces over the rime laid on them. So under `lite` the walls and jambs
  // come in bands (`niche`) and the word and the rime come back apart as `front`, for the scene to sort `FRONT_BIAS` nearer;
  // elsewhere `front` is null.
  const PLINTH = { top: 0.84, z: -0.5 }, FRONT_BIAS = 0.2;
  const satoshiAlcove = lite => {
    const { z } = PLINTH;
    const word = M.moved(small(PREIMAGE, 0.012, "#e8f7fb", 0.62, 0.012), 0, 0.075, z + 0.4), front = [];
    const shell = M.merge(niche(lite, 6203, front), chip(1.12, 0.15, 0.8, 0, 0.075, z, palette[2], 0.04), chip(0.94, 0.63, 0.66, 0, 0.465, z, palette[3], 0.07),
      chip(1.02, 0.07, 0.74, 0, 0.805, z, palette[5], 0.03, 0.36), ...(lite ? [] : [word]));
    return { shell, front: lite ? M.merge(...front, word) : null };
  };
  // The figure on the plinth, about its middle (0.21 m behind its origin): turned to face the room (+z), and `TURN` on
  // toward -x, the Satoshi alcove's way to the room's front, so its plates close into a figure from where most look.
  const TURN = 0.45;
  const satoshiFigure = lite => M.moved(M.turnedY(M.moved(figure(lite), 0, 0, 0.21), Math.PI - TURN), 0, PLINTH.top, PLINTH.z);
  // The coin alcove's shell and pedestal; then, each its own geometry about its own middle for the scene to move: a
  // thick orange coin with a raised ₿ on both faces, the clear ice block round it, a frosted padlock carrying the
  // hash's first 8 hex, and lightning round the block (hidden until the scene lets it crackle).
  const COIN = { y: 1.25, z: -0.48, block: [0.62, 0.6, 0.46] };
  const coinAlcove = lite => {
    const { z } = COIN, n = lite ? 14 : 32, front = [];
    const shell = M.merge(niche(lite, 7351, front), chip(0.8, 0.14, 0.8, 0, 0.07, z, palette[2], 0.04), chip(0.6, 0.74, 0.6, 0, 0.51, z, palette[3], 0.06), chip(0.74, 0.08, 0.74, 0, 0.92, z, palette[5], 0.03, 0.36));
    const disc = M.turnedX(M.lathe({ profile: [[0, -0.036], [0.188, -0.036], [0.2, -0.024], [0.2, 0.024], [0.188, 0.036], [0, 0.036]], color: "#f7931a", segments: n, emissive: 0.5 }), Math.PI / 2);
    const rim = M.turnedX(M.lathe({ profile: [[0.16, 0.034], [0.172, 0.044], [0.184, 0.034]], color: "#ffb347", segments: n, emissive: 0.6 }), Math.PI / 2);
    const mark = () => M.moved(BL.factoryModels.smoothBitcoin(0.2, 0.016, "#ffcf7a", 0.68), 0, 0, 0.036);
    const coin = noCast(M.merge(disc, rim, M.turnedY(M.merge(rim), Math.PI), mark(), M.turnedY(mark(), Math.PI)));
    const [bw, bh, bd] = COIN.block, block = noCast(M.bevelBox({ w: bw, h: bh, d: bd, color: "#c4ecf7", bevel: 0.035, emissive: 0.3 }));
    block.glassOpacity = 0.3; block.glassGrazing = 0.55;
    const arc = [];
    for (let i = 0, k = lite ? 6 : 10; i <= k; i++) { const a = Math.PI * i / k; arc.push(M.beam(0.075 * Math.cos(a), 0.1 + 0.08 * Math.sin(a), 0, 0.075 * Math.cos(a + Math.PI / k), 0.1 + 0.08 * Math.sin(a + Math.PI / k), 0, 0.026, "#d6ebf2", 0.4)); }
    arc.pop();
    const padlock = noCast(M.merge(M.bevelBox({ w: 0.3, h: 0.2, d: 0.06, color: "#e2f3f8", bevel: 0.02, emissive: 0.42 }), ...arc,
      M.moved(small(HTLC.shown.slice(0, 8), 0.0075, "#245572", 0.2, 0.006), 0, -0.045, 0.03), M.box({ w: 0.022, h: 0.04, d: 0.008, color: "#16384c", offset: { x: 0, y: 0.035, z: 0.031 } })));
    // Seven forked bolts from the block's edges out to the alcove's walls and pedestal, in the alcove's frame.
    const random = BL.math.mulberry32(2140), strokes = [];
    for (let b = 0; b < (lite ? 4 : 7); b++) {
      const a = TAU * (b + random() * 0.5) / (lite ? 4 : 7), steps = lite ? 3 : 5;
      let x = 0.33 * Math.cos(a), y = COIN.y + 0.32 * Math.sin(a), q = z + (random() - 0.5) * 0.3;
      const tx = 0.72 * Math.cos(a), ty = COIN.y + 0.95 * Math.sin(a), tq = z - 0.2 + random() * 0.4;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps, j = s < steps ? 0.09 : 0, nx = x + (tx - x) / (steps - s + 1) + (random() - 0.5) * j, ny = y + (ty - y) / (steps - s + 1) + (random() - 0.5) * j, nq = q + (tq - q) / (steps - s + 1);
        strokes.push(M.beam(x, y, q, nx, ny, nq, lite ? 0.02 : 0.013 * (1.4 - t * 0.6), "#d4f1ff"));
        if (s === 2 && !lite) strokes.push(M.beam(nx, ny, nq, nx + (random() - 0.5) * 0.3, ny + (random() - 0.5) * 0.3, nq, 0.008, "#d4f1ff"));
        x = nx; y = ny; q = nq;
      }
    }
    const bolts = noCast(M.merge(...strokes));
    for (const f of bolts.faces) f.emissive = 1;
    return { shell, front: lite ? M.merge(...front) : null, coin, coinIce: block, padlock, bolts };
  };
  BL.pokerIce = Object.freeze({ door, intakeRime, sign, line, wallRime, cavern, tube, glyph, floe, shelfIce, figure, satoshiAlcove, satoshiFigure, coinAlcove, NICHE, COIN, HTLC, FRONT_BIAS });
})();
