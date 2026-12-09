// Private poker floors share an open, two-storey public aquarium lounge. All extents are hall metres.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,S=BL.scene;
  const west=-35.8,east=23.8,rear=-34,front=34,upper=-7.8,lower=-14.4,top=-1.8;
  const voidWest=-16,voidEast=4,voidBack=-11,voidFront=11;
  const suites=[],solids=[],balcony={x:-6,z:0,hx:10,hz:11};
  const green="#203c35",walnut="#47332a",gold="#b99759",red="#723d43",marble="#374940";
  const rect=(x0,x1,z0,z1,y)=>({x:(x0+x1)/2,z:(z0+z1)/2,hx:(x1-x0)/2,hz:(z1-z0)/2,y});
  for(const y of [upper,lower])for(const left of [true,false]){
    const x0=left?west:6,x1=left?-18:east,door=left?x1:x0,sign=left?-1:1,x=(x0+x1)/2;
    suites.push({x0,x1,door,sign,x,y,label:"Poker Suite P"+(suites.length+1)});
    const face=door+sign*.4;
    for(const z of [-12,12]) solids.push(rect(x0,x1,z-.15,z+.15,y));
    for(const [a,b] of [[-12,-1.2],[1.2,12]])solids.push(rect(face-.1,face+.1,a,b,y));
    solids.push(rect(x-BL.pokerModels.TABLE_HX,x+BL.pokerModels.TABLE_HX,-BL.pokerModels.TABLE_HZ,BL.pokerModels.TABLE_HZ,y));
    for(const s of BL.pokerModels.SEATS)solids.push(rect(x+s.tuckX-.30,x+s.tuckX+.30,s.tuckZ-.30,s.tuckZ+.30,y));
  }
  // Use the same placement for the furnishings and their walk blocks on either level.
  const furniture=[];
  const furnish=(kind,x,y,z,yaw,hx,hz)=>{
    furniture.push({kind,x,y,z,yaw});
    solids.push(rect(x-hx,x+hx,z-hz,z+hz,y));
  };
  for(const x of [-11,-1]){
    furnish("sofa",x,lower,0,x===-11?Math.PI:0,.60,2);
    for(const z of [-4.8,4.8])furnish("armchair",x,lower,z,z<0?Math.PI/2:-Math.PI/2,.48,.45);
  }
  furnish("lowTable",-6,lower,0,0,.5,.9);
  for(const q of suites){
    const x=q.x+q.sign*5.8;
    furnish("armchair",x,q.y,9.2,q.sign<0?Math.PI:0,.45,.48);
    furnish("lowTable",x,q.y,7.5,0,.5,.9);
  }
  // The central fixture lights both storeys. Each private floor uses the two table lamps
  // on its own side of the slab, so lights from the other floor never shine through it.
  const floorLamps=[upper,lower].map(y=>new Float32Array([
    -6,lower+6.8,0,18,2.65,1.86,1.16,0,
    (west-18)/2,y+3.3,0,12,2.4,1.72,1.1,0,
    (east+6)/2,y+3.3,0,12,2.4,1.72,1.1,0
  ]));
  const lighting=feet=>floorLamps[feet<(upper+lower)/2?1:0];
  // Select the supporting slab throughout the air above it. The center opens to the lower lounge.
  const levelAt=y=>y<lower-.40 || y>=top ? -Infinity : y<upper-.40 ? lower : upper;
  const floorAt=(x,z,y)=>{
    if(x<west || x>east || z<rear || z>front)return -Infinity;
    const level=levelAt(y);
    return level===upper && x>voidWest && x<voidEast && z>voidBack && z<voidFront ? lower : level;
  };
  const ceilingAt=(x,z,feet)=>{
    const floor=floorAt(x,z,feet);
    if(floor===-Infinity)return Infinity;
    return floor===lower && !(x>voidWest && x<voidEast && z>voidBack && z<voidFront)?upper-.60:top;
  };
  // Called on a supported private floor, with the walker's feet in hall coordinates.
  const areaAt=(x,z,y)=>{
    y=floorAt(x,z,y);
    if(z>=28)return "Whale Gallery";
    for(const suite of suites){
      if(Math.abs(suite.y-y)<.4 && Math.abs(z)<12 && x>=suite.x0 && x<=suite.x1 &&
        (x-suite.door)*suite.sign>.4)return suite.label;
    }
    if(Math.abs(y-lower)<.4 && x>=voidWest && x<=voidEast && z>=voidBack && z<=voidFront)return "Aquarium Lounge";
    return Math.abs(y-upper)<.4?"Upper Poker Gallery":"Lower Poker Gallery";
  };
  const doorway=(x,r)=>x>west+.4+r && x<west+3-r || x>east-3+r && x<east-.4-r;
  const clear=(ax,az,bx,bz,y,r)=>{
    y=floorAt(ax,az,y)===lower?lower:levelAt(y);
    if(y===-Infinity)return false;
    const enters=(az<rear)!==(bz<rear);
    if(enters && !doorway(ax+(bx-ax)*(rear-az)/(bz-az),r))return false;
    if(Math.min(az,bz)<rear && (!doorway(az<rear?ax:bx,r) || Math.min(az,bz)<rear-1.9+r))return false;
    if(bx<west+.18+r || bx>east-.18-r || bz>front-.18-r || bz<rear+r+.14 && !doorway(bx,r))return false;
    if(y>lower+1 && BL.pokerModels.crosses(ax,az,bx,bz,r,balcony))return false;
    for(const f of solids)if(Math.abs(f.y-y)<.4 && BL.pokerModels.crosses(ax,az,bx,bz,r,f))return false;
    return true;
  };
  const buildSteps=function* (renderer){
    const slice={budget:BL.buildTasks.SLICE_MS,until:0,work:0};
    const root=S.createNode(),g=BL.pokerModels.geometry(),parts=[],windows=[];
    const add=(geo,x=0,y=0,z=0,ry=0,sx=1,sz=1)=>{
      const n=S.createNode({geometry:geo,position:{x,y,z},rotation:{x:0,y:ry,z:0}});
      n.scale.x=sx;n.scale.z=sz;S.addChild(root,n);return n;
    };
    const box=(x0,x1,y0,y1,z0,z1,color,list=parts)=>list.push(M.box({w:x1-x0,h:y1-y0,d:z1-z0,color,emissive:.29,offset:{x:(x0+x1)/2,y:(y0+y1)/2,z:(z0+z1)/2}}));
    const beam=(x,y,z,xx,yy,zz,width,color)=>parts.push(M.beam(x,y,z,xx,yy,zz,width,color,.32));
    const floor=(x0,x1,z0,z1,y,h)=>box(x0,x1,y-h,y,z0,z1,marble);
    floor(west,east,rear,front,lower,.6);
    floor(west,east,rear,voidBack,upper,.6);floor(west,east,voidFront,front,upper,.6);
    floor(west,voidWest,voidBack,voidFront,upper,.6);floor(voidEast,east,voidBack,voidFront,upper,.6);
    box(west,east,top,top+.32,rear,front,"#3e3933");
    for(const [x,z,xx,zz] of [[voidWest,voidBack,voidWest,voidFront],[voidEast,voidBack,voidEast,voidFront],
      [voidWest,voidBack,voidEast,voidBack],[voidWest,voidFront,voidEast,voidFront]]){
      const n=Math.ceil(Math.hypot(x-xx,z-zz)/1.6);
      for(const h of [.28,1.08])beam(x,upper+h,z,xx,upper+h,zz,.06,gold);
      for(let i=0;i<n;i++){const t=i/n,px=x+(xx-x)*t,pz=z+(zz-z)*t;beam(px,upper,pz,px,upper+1.1,pz,.07,gold);}
    }
    for(const y of [upper,lower]){
      yield* BL.buildTasks.pause(slice);
      const lid=y+6;
      // The suite windows look into the same basin as the public front gallery.
      // Fit the jambs, curtain pleats and rails inside the solid side-wall envelope.
      for(const x of [west+.09,east-.09]){
        for(const [a,b] of [[rear,-10.8],[10.8,front]])box(x-.09,x+.09,y,lid,a,b,green);
        box(x-.09,x+.09,y,y+.70,-10.8,10.8,green);
        box(x-.09,x+.09,lid-.52,lid,-10.8,10.8,green);
        for(let bay=0;bay<4;bay++){
          const a=-10.8+5.4*bay,b=a+5.4;
          box(x-.024,x+.024,y+.70,lid-.52,a+.07,b-.07,"#73aaa5",windows);
          box(x-.09,x+.09,y+.70,lid-.52,a,a+.07,gold);
          box(x-.09,x+.09,y+.70,lid-.52,b-.07,b,gold);
        }
        for(const h of [y+.70,lid-.59])box(x-.089,x+.089,h,h+.07,-10.8,10.8,gold);
        for(const sign of [-1,1])for(let j=0;j<5;j++){
          const z=sign*(10.6-j*.14),cx=x+(x<0?1:-1)*(.048+.016*(j%2));
          box(cx-.023,cx+.023,y+.76,lid-.54,z-.074,z+.074,j%2?red:"#562c37");
          box(cx-.025,cx+.025,y+2.22,y+2.28,z-.074,z+.074,gold);
        }
      }
      for(const [a,b] of [[west,west+.4],[west+3,east-3],[east-.4,east]])box(a,b,y,lid,rear,rear+.18,green);
      for(const x of [west+.4,east-3])box(x,x+2.6,y+3.2,lid,rear,rear+.18,walnut);
      box(west,east,y,y+.52,front-.18,front,green);
      box(west,east,y+.52,lid-.4,front-.09,front-.04,"#73aaa5",windows);
      box(west,east,lid-.4,lid,front-.18,front,green);
      for(const h of [y+.46,lid-.43])box(west,east,h,h+.11,front-.29,front,gold);
      for(let x=west;x<east;x+=4.8){
        box(x,x+.13,y+.5,lid-.39,front-.21,front,gold);
        // Tie the pleats at the mullions, keeping the middle of each whale window clear.
        if(x<west+1 || x>east-1)continue;
        for(let j=-3;j<=3;j++){
          const xx=x+j*.13,depth=j%2?.31:.38;
          box(xx-.07,xx+.07,y+.54,lid-.42,front-depth,front-.17,j%2?"#7c2033":"#b33c46");
          box(xx-.075,xx+.075,y+2.1,y+2.24,front-depth-.03,front-.16,gold);
        }
        box(x-.61,x+.61,lid-.77,lid-.44,front-.42,front-.19,red);
        box(x-.64,x+.64,lid-.82,lid-.76,front-.44,front-.18,gold);
      }
      for(let x=west+4;x<east-4;x+=3.2){
        for(const h of [.35,1.24,5.42])box(x,x+3.13,y+h,y+h+.07,rear+.18,rear+.26,gold);
        for(const xx of [x,x+3.08])box(xx,xx+.05,y+.35,lid-.51,rear+.18,rear+.25,gold);
        box(x+.21,x+2.91,y+1.47,lid-.77,rear+.18,rear+.22,"#2a5045");
      }
    }
    // Reuse a single woven field for the four rooms and the public conversation group.
    // The flat motifs sit a few millimetres apart to keep both renderers free of z-fighting.
    const cloth=M.geometry();
    const weave=(points,y,color)=>{
      const ids=points.map(([x,z])=>M.pushVert(cloth,x,y,z));
      M.face(cloth,ids,BL.math.hexToRgb(color),{emissive:.30});
    };
    const band=(x0,x1,z0,z1,y,c)=>weave([[x0,z0],[x0,z1],[x1,z1],[x1,z0]],y,c);
    const diamond=(x,z,w,d,y,c)=>weave([[x-w,z],[x,z+d],[x+w,z],[x,z-d]],y,c);
    band(-1,1,-1,1,.014,red);band(-.98,.98,-.98,.98,.017,gold);
    band(-.96,.96,-.96,.96,.020,"#5b2732");band(-.86,.86,-.86,.86,.023,"#8b4352");
    for(let i=-4;i<=4;i++)for(const sign of [-1,1]){
      diamond(i*.195,sign*.91,.068,.032,.026,gold);
      diamond(sign*.91,i*.195,.032,.068,.026,gold);
    }
    for(const size of [.66,.51,.34])diamond(0,0,size,size,.028+(.66-size)*.02,size===.51?"#632f39":"#bf955e");
    for(const x of [-.62,.62])for(const z of [-.62,.62]){
      diamond(x,z,.19,.19,.032,"#542435");
      diamond(x,z,.14,.14,.035,gold);
      diamond(x,z,.09,.09,.038,red);
    }
    const rug=BL.pokerMarble.staticMesh(cloth);
    const lightTop=S.boundsOf(g.chandelier).max[1];
    const chandelier=(x,z,ceiling,scale)=>{
      const y=ceiling-lightTop*scale;
      for(const mesh of [g.chandelier,...g.amber]){
        const n=add(mesh,x,y,z,0,scale,scale);n.scale.y=scale;
      }
    };
    add(rug,-6,lower,0,0,7.4,6.8);
    chandelier(-6,0,top,1);
    root.suiteDoors=[];
    for(const q of suites){
      yield* BL.buildTasks.pause(slice);
      const {x,y,x0,x1,door,sign}=q,v=y+6,face=door+sign*.4;
      // The hinge sits on the room side. At ninety degrees both leaves clear the gallery.
      const leaves=[],signs=[];
      for(const side of [-1,1]){
        const leaf=M.merge(M.box({w:.10,h:3.14,d:1.18,color:walnut,offset:{x:0,y:1.57,z:-side*.59}}),
          M.box({w:.12,h:2.74,d:.94,color:gold,offset:{x:0,y:1.57,z:-side*.59}}),
          M.box({w:.14,h:2.62,d:.82,color:green,offset:{x:0,y:1.57,z:-side*.59}}));
        leaves.push(add(leaf,face,y,side*1.2,-side*sign*Math.PI/2));
      }
      for(const text of ["AVAILABLE","PRIVATE"]){
        const plaque=BL.pokerIce.line("P"+(root.suiteDoors.length+1)+" "+text,.053,gold,renderer.kind==="canvas2d");
        const n=add(plaque.geometry,face-sign*.16,y+3.68,0,-sign*Math.PI/2);n.visible=!signs.length;signs.push(n);
      }
      root.suiteDoors.push({leaves,signs});
      for(const z of [-12,12])box(x0,x1,y,v,z-.15,z+.15,green);
      for(const [a,b] of [[-12,-1.2],[1.2,12]]){
        box(face-.10,face+.10,y,v,a,b,green);
        for(const h of [.26,1.2,5.65])box(face-.13,face+.13,y+h,y+h+.055,a,b,gold);
        for(let z=a+.9;z<b-.3;z+=1.6)box(face-.12,face+.12,y+1.22,y+5.67,z,z+.04,gold);
      }
      box(face-.12,face+.12,y+3.25,v,-1.2,1.2,green);
      for(const side of [-1,1]){
        for(let j=0;j<8;j++){const z=side*(1.25+.10*j),edge=face+sign*(.18+.08*(j%2));
          box(edge-.07,edge+.07,y+.14,y+3.35,z-.075,z+.075,j%2?red:"#592f37");}
        // A shallow bronze-framed mirror stays inside the recessed frontage. Its smoked
        // static face catches the sconces without drawing a view into another suite.
        const z=side*6.4,sideOf=(offset,width,y0,y1,z0,z1,color)=>{
          const cx=face-sign*offset;box(cx-width/2,cx+width/2,y0,y1,z0,z1,color);
        };
        sideOf(.14,.08,y+1.45,y+4.72,z-1.12,z+1.12,gold);
        sideOf(.20,.035,y+1.55,y+4.62,z-1.02,z+1.02,"#536f72");
        for(const end of [-1,1]){
          const x=face-sign*.23,zz=z+end*1.40;
          parts.push(M.beam(x,y+2.4,zz,x-sign*.08,y+2.76,zz,.09,gold,.33));
          parts.push(M.bevelBox({w:.17,h:.34,d:.17,bevel:.04,color:"#f4c57c",emissive:.87,offset:{x:x-sign*.08,y:y+2.91,z:zz}}));
        }
      }
      add(rug,x,y,0,0,7.75,8.15);
      chandelier(x,0,v,.48);
      add(g.base,x,y);add(g.stone,x,y,0,0,BL.pokerModels.TOP_A,BL.pokerModels.TOP_B);
      add(g.rim,x,y,0,0,4.5*BL.pokerModels.TABLE_K,2.92*BL.pokerModels.TABLE_K);
      add(g.felt,x,y,0,0,BL.pokerModels.FELT_A,BL.pokerModels.FELT_B);
      for(const s of BL.pokerModels.SEATS)add(g.chair,x+s.tuckX,y,s.tuckZ,s.yaw);
    }
    for(const f of furniture)add(g[f.kind],f.x,f.y,f.z,f.yaw);
    add(BL.pokerMarble.staticMesh(M.merge(...parts)));
    const glass=M.merge(...windows);glass.glassOpacity=.18;glass.glassGrazing=.24;glass.castShadow=false;add(BL.pokerMarble.staticMesh(glass));
    // Upload each distinct mesh during the scene transition, including the hidden suites.
    const meshes=new Set(root.children.map(n=>n.geometry));
    for(const geometry of meshes){
      renderer.prepareGeometry(geometry);
      yield* BL.buildTasks.pause(slice);
    }
    return root;
  };
  BL.pokerBasement=Object.freeze({suites,floorAt,ceilingAt,areaAt,clear,lighting,buildSteps});
})();
