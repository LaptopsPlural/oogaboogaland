// Public Genesis treasury. Geometry, furniture and walk bounds share hall coordinates.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,S=BL.scene;
  const {bounds,stations,near}=BL.pokerTreasuryLayout;
  const brass="#ad8147",gold="#e3bd75",walnut="#4d3024",green="#234337",red="#773641";
  const solids=[],rect=(x,z,w,d)=>solids.push({x,z,hx:w/2,hz:d/2});
  for(const [,x,z,w,d] of stations)rect(x,z,w,d);
  for(const x of [-24.75,12.75])for(const z of [-42.5,-53.25,-66.3])rect(x,z,1.65,1.65);
  for(const x of [-17.2,5.2])rect(x,-44,7,1.16);
  for(const x of [-23.625,11.625])for(const [a,b] of [[-51.9,-45.1],[-57.8,-54.3]])rect(x,(a+b)/2,1.25,b-a+.5);
  for(const x of [-18,6]){
    for(const dx of [-2.04,2.04])rect(x+dx,-62.3,3.9,1.18);
    rect(x,-64.5,2.55,1.15);
  }
  rect(-9.65,-33.28,.88,5.05);
  const inside=(x,z)=>x>=bounds.x0 && x<=bounds.x1 && z>=bounds.z0 && z<=bounds.z1;
  const throat=(x,z)=>Math.abs(x+6)<=3 && z>=-37 && z<=-34.65;
  const lane=(z,r)=>z>=-40.55+r && z<=-37.05-r;
  const clear=(ax,az,bx,bz,r)=>{
    // Side doors carry the existing terrace circuit through the public arrival hall.
    if(lane(az,r) && lane(bz,r))return true;
    if(!inside(bx,bz) && !throat(bx,bz))return throat(ax,az) && bz>=-35 && Math.abs(bx+6)<3-r;
    if(bz>-37-r || az>-37-r){
      if(Math.max(Math.abs(ax+6),Math.abs(bx+6))>2.95-r && !(lane(az,0) && lane(bz,0)))return false;
    }
    if(bz<bounds.z0+.9+r || (bx<bounds.x0+.9+r || bx>bounds.x1-.9-r) && !lane(bz,r))return false;
    for(const f of solids)if(BL.pokerModels.crosses(ax,az,bx,bz,r,f))return false;
    return true;
  };
  const buildSteps=function* (renderer){
    const lite=renderer.kind==="canvas2d",root=S.createNode(),slice={budget:BL.buildTasks.SLICE_MS,until:0,work:0};
    const furnishings=S.createNode();
    S.addChild(root,furnishings);
    let parent=root;
    const node=(g,x=0,y=0,z=0,yaw=0)=>{
      const n=S.createNode({geometry:g,position:{x,y,z},rotation:{x:0,y:yaw,z:0}});
      n.glow=1;S.addChild(parent,n);return n;
    };
    const box=(x,y,z,w,h,d,color,glow=.30)=>M.box({w,h,d,color,emissive:glow,offset:{x,y,z}});
    const bevel=(x,y,z,w,h,d,color,cut=.09)=>M.bevelBox({w,h,d,color,bevel:cut,emissive:.34,offset:{x,y,z}});
    const parts=[],install=()=>{if(parts.length){node(BL.pokerMarble.staticMesh(M.merge(...parts)));parts.length=0;}};
    const label=(word,x,y,z,cell)=>node(BL.pokerIce.line(word,cell,gold,lite).geometry,x,y,z);
    const ice=(g,frost=false)=>{
      BL.pokerIce.material(g,lite);g.castShadow=false;
      if(frost){g.glassOpacity=.86;g.glassGrazing=.12;}
      return g;
    };
    // One continuous material on each slab, subdivided for local Canvas face ordering.
    const slab=(y,h)=>{
      const g=M.geometry(),tone=BL.math.hexToRgb("#497892"),light=BL.math.hexToRgb("#628da6");
      for(let j=0;j<5;j++)for(let i=0;i<8;i++){
        const x=bounds.x0+i*5,z=bounds.z0+j*6.5;
        for(const side of [-1,1]){
          const yy=side>0?y:y-h,ids=[[x,z],[x,z+6.5],[x+5,z+6.5],[x+5,z]].map(([xx,zz])=>M.pushVert(g,xx,yy,zz));
          M.face(g,side>0?ids:ids.reverse(),(i+j)%3?tone:light,{emissive:.32});
        }
      }
      node(ice(g,true));
      for(const x of [bounds.x0,bounds.x1])parts.push(box(x,y-h/2,-53.25,.05,h,32.5,"#47758b"));
      for(const z of [bounds.z0,bounds.z1])parts.push(box(-6,y-h/2,z,40,h,.05,"#47758b"));
    };
    slab(0,.50);slab(bounds.deck,.6);install();
    for(const x of [-25.55,13.55]){
      const side=x<0?1:-1;
      const blocks=[];
      for(let i=0;i<8;i++)for(let j=0;j<4;j++){
        const z=-69.5+(i+.5)*3.625,y=(j+.5)*3.65;
        blocks.push(bevel(x,y,z,.90,3.67,3.65,(i+j)%2?"#436e89":"#527e98",.18));
        if((i+j)%3===0)blocks.push(M.beam(x+side*.44,y-1.6,z-.8,x+side*.44,y+1.65,z+.9,.045,"#90bdd0",.54));
      }
      blocks.push(bevel(x,9.1,-38.75,.9,11,3.50,"#527e98"));
      node(ice(M.merge(...blocks)));
    }
    const back=[];
    for(let i=0;i<10;i++)for(let j=0;j<4;j++)back.push(bevel(-24+i*4,(j+.5)*3.65,-69.05,4.02,3.67,.9,
      (i+j)%2?"#46758b":"#365d76",.15));
    node(ice(M.merge(...back)));yield* BL.buildTasks.pause(slice);
    // The lower casino roof meets a solid ice return along its actual faceted elevation.
    const returnWall=M.geometry();
    for(let x=-26;x<14;x+=.5){
      const a=Math.min(bounds.ceiling,BL.pokerVault.surfaceAt(x,lite)),b=Math.min(bounds.ceiling,BL.pokerVault.surfaceAt(x+.5,lite));
      if(a===bounds.ceiling && b===bounds.ceiling)continue;
      for(const z of [-37,-37.9]){
        const v=[[x,a],[x+.5,b],[x+.5,bounds.ceiling],[x,bounds.ceiling]].map(([xx,y])=>M.pushVert(returnWall,xx,y,z));
        M.face(returnWall,z===-37?v:v.reverse(),BL.math.hexToRgb("#59879d"),{emissive:.32});
      }
    }
    node(ice(returnWall));
    for(const side of [-1,1]){
      const x=-6+side*3.48;
      parts.push(bevel(x,3.01,-35.88,.84,6.02,.91,"#578299",.17));
      for(const y of [.18,3.85,6.02])parts.push(bevel(x,y,-35.8,.93,.16,.98,brass));
      parts.push(bevel(x,4.94,-35.33,.31,.63,.30,"#ffca80"));
    }
    // The radial door stands open on the west jamb, on two collared barrel hinges.
    for(const y of [1.06,3.54]){
      parts.push(bevel(-9.59,y,-35.65,.77,.55,.96,brass));
      parts.push(M.moved(M.lathe({segments:lite?8:16,color:gold,emissive:.36,
        profile:[[0,-.54],[.19,-.54],[.25,-.45],[.25,-.31],[.18,-.3],[.18,.3],[.25,.31],[.25,.45],[.19,.54],[0,.54]]}),-9.34,y,-35.34));
    }
    for(let band=0;band<3;band++){
      const r=2.44+band*.23,z=-35.83+band*.14;
      for(let i=0;i<24;i++){
        const a=Math.PI*i/24,b=Math.PI*(i+1)/24;
        parts.push(M.beam(-6+r*Math.cos(a),2.26+r*Math.sin(a),z,-6+r*Math.cos(b),2.26+r*Math.sin(b),z,.18,band===1?gold:brass));
        if(!(i%2))parts.push(bevel(-6+r*Math.cos(a),2.26+r*Math.sin(a),z+.10,.17,.17,.13,gold,.04));
      }
    }
    install();
    for(const x of [-24.75,12.75])for(const z of [-42.5,-53.25,-66.3]){
      node(ice(bevel(x,7.3,z,1.65,14.6,1.65,"#47758e",.27)));
      for(const y of [.25,4.9,9.5,14.3])parts.push(bevel(x,y,z,1.70,.17,1.70,brass));
      const xx=x+(x<0?.84:-.84);parts.push(box(xx,4.45,z,.25,.67,.38,"#ffc27e",.93));
    }
    for(const x of [-10.5,-1.5])parts.push(box(x,14.51,-53.25,.18,.18,31,brass));
    for(const z of [-43,-59])parts.push(box(-6,14.51,z,38,.18,.18,brass));
    for(const x of [-10.5,-1.5])parts.push(box(x,.002,-53.25,.035,.004,30,brass));
    install();
    parent=furnishings;
    for(const x of [-17.2,5.2]){
      parts.push(bevel(x,.54,-44,6.98,1.08,1.1,green),bevel(x,1.09,-44,7,.12,1.16,walnut));
      for(let j=-3;j<=3;j++){
        const xx=x+j;parts.push(box(xx,.56,-43.44,.87,.74,.02,walnut),box(xx,.56,-43.42,.74,.60,.02,green));
        parts.push(box(xx,4.85,-44,.065,2.9,.09,brass));
      }
      for(let j=-3;j<=3;j++){
        const xx=x+j;
        for(let level=0;level<3;level++){
          const yy=1.21+level*.13;
          parts.push(bevel(xx,yy,-44.13,.67,.12,.36,level===1?brass:gold,.03));
        }
        for(const dx of [-.33,.33])parts.push(box(xx+dx,2.22,-44.34,.046,2.19,.055,gold));
      }
      for(const dx of [-3.42,0,3.42])parts.push(bevel(x+dx,3.73,-44,.13,5.15,.16,brass));
      for(const y of [3.43,5.28,6.30])parts.push(bevel(x,y,-44,7,.15,.25,gold));
      install();
    }
    for(const x of [-23.625,11.625]){
      for(const [a,b] of [[-51.9,-45.1],[-57.8,-54.3]]){
        const side=x<0?1:-1,span=b-a,mid=(a+b)/2,n=Math.round(span/.90);
        parts.push(bevel(x,3.4,mid,.70,6.8,span,walnut));
        for(let j=0;j<n;j++)for(let k=0;k<5;k++){
          const z=a+(j+.5)*span/n,y=.8+k*1.2,xx=x+side*.38;
          parts.push(bevel(xx,y,z,.09,.97,span/n-.09,k%2?green:"#52594e",.04),
            box(xx+side*.07,y,z-.21,.06,.19,.08,gold));
          if(k<2)for(let c=0;c<3;c++)parts.push(box(xx+side*.12,y-.17+c*.07,z+.08,.14,.06,.25,["#965451","#d7a85b","#557881"][c]));
        }
        for(let j=0;j<=n;j++){const z=a+j*span/n;parts.push(box(x+side*.48,3.4,z,.08,6.8,.065,brass));}
        for(let k=0;k<=5;k++)parts.push(box(x+side*.43,.20+k*1.2,mid,.21,.09,span,gold));
        parts.push(bevel(x,6.85,mid,1.04,.23,span+.32,brass));install();
      }
      yield* BL.buildTasks.pause(slice);
    }
    const moving=[];
    for(let i=0;i<stations.length;i++){
      const [name,x,z,w,d,h]=stations[i],top=Math.min(h-.48,.95);
      parts.push(bevel(x,top/2,z,w,top,d,walnut),bevel(x,top,z,w,.09,d,brass),
        box(x,top*.48,z+d/2,.78*w,.58*top,.04,green));
      for(const side of [-1,1]){
        const xx=x+side*(w*.5-.11);
        parts.push(box(xx,top*.5,z+d*.5,.12,top,.09,brass),box(xx,top+.08,z-d*.36,.12,.17,.12,gold));
        for(const yy of [.08,top-.09])parts.push(box(x,yy,z+d*.5,w,.044,.075,gold));
        for(let j=0;j<3;j++){
          const count=lite?1:2+(i+j)%3;
          for(let k=0;k<count;k++)parts.push(box(x+side*(w*.5-.32),top+.09+k*.063,z+.24*j-.14,
            .28,.058,.18,["#c89544","#923f38","#4a8477"][j]));
        }
      }
      const brassWheel=(radius,wire)=>M.turnedX(M.torus(radius,wire,gold,.39,20,6),Math.PI/2);
      let mechanism;
      if(i===0 || i===1){
        for(let j=-1;j<=1;j++)parts.push(bevel(x+j*.82,top+.10,z,.67,.16,1.2,green));
        mechanism=M.merge(...[-1,0,1].map(j=>M.moved(M.turnedZ(M.lathe({segments:12,profile:[[.17,-.31],[.17,.31]],color:j?brass:gold}),Math.PI/2),0,0,j*.33)));
      }else if(i===2 || i===5 || i===6){
        parts.push(bevel(x,top+.25,z,1.45,.48,.72,green));
        mechanism=i===6?M.merge(...[-1,0,1].map(j=>bevel(j*.39,0,0,.33,.33,.33,"#82b7cc"))):
          M.merge(bevel(0,0,0,1.05,.13,.68,"#c5ae7d"),box(0,.07,0,.03,.02,.67,brass));
      }else if(i===3){
        parts.push(box(x-.5,top+.31,z,.14,.64,.30,brass),box(x,top+.59,z,1.1,.10,.30,brass));
        mechanism=bevel(0,0,0,.49,.21,.46,gold);
      }else if(i===4){
        // The hinged leaf and the stored bars stay above the counter, inside its walk block.
        const y=(top+h)/2;
        parts.push(bevel(x,y,z-.31,1.9,h-top,.24,green));
        for(const dx of [-.87,.87])parts.push(box(x+dx,y,z,.13,h-top,.78,brass));
        for(const yy of [top+.09,y, h-.09]){
          parts.push(box(x,yy,z,1.79,.1,.81,brass));
          if(yy<h-.1)for(let j=-1;j<=1;j++)for(let k=0;k<2;k++)
            parts.push(bevel(x+j*.47,yy+.14+k*.14,z+.13,.42,.13,.36,gold,.025));
        }
        mechanism=M.merge(bevel(.83,0,0,1.65,h-top-.12,.12,green),M.moved(brassWheel(.28,.05),.83,0,.1),
          box(.83,0,.12,.57,.06,.06,gold),box(.83,0,.12,.06,.57,.06,gold));
      }else{
        parts.push(bevel(x,top+(h-top)/2,z,2,h-top,.87,green));
        mechanism=M.merge(brassWheel(.33,.055),box(0,0,0,.68,.06,.05,brass),box(0,0,0,.06,.68,.05,brass));
      }
      const n=node(mechanism,i===4?x-.83:x,i===4 || i===7?(top+h)/2:Math.min(h-.12,top+.51),z+(i===4 || i===7?.47:0));
      moving.push(n);label(name.toUpperCase(),x,top*.50,z+d/2+.05,.037);install();
    }
    const furniture=BL.pokerModels.geometry();
    for(const x of [-18,6]){
      for(const [w,d,y,c] of [[9,4.75,.008,gold],[8.84,4.59,.014,red],[8.3,4.10,.020,"#63313b"]])parts.push(box(x,y,-63.2,w,.006,d,c));
      for(const dx of [-2.04,2.04])node(furniture.sofa,x+dx,.025,-62.3,Math.PI/2);
      node(furniture.lowTable,x,.025,-64.5,Math.PI/2);
      parts.push(bevel(x,6.25,-68.40,6,8.5,.35,brass),bevel(x,6.25,-68.18,5.66,8.05,.12,green));
      for(const dx of [-2.62,2.62]){
        parts.push(box(x+dx,6.25,-68.07,.08,7.74,.09,gold));
        for(const y of [2.5,10])parts.push(box(x,y,-68.07,5.33,.08,.09,gold));
      }
      for(let j=-3;j<=3;j++)for(const side of [-1,1]){
        const xx=x+j*.88;
        parts.push(M.moved(M.turnedY(box(0,0,0,.18,.014,.18,gold),Math.PI/4),xx,.032,-63.2+side*2.13));
      }
      if(x>0)label("BTC",x,6,-68.10,.25);
      else for(const [dx,y,w,h] of [[0,7.6,1.55,1.42],[0,5.98,2.1,1.83],[-.62,4.45,.69,1.35],[.62,4.45,.69,1.35],[-1.27,6.15,.45,1.45],[1.27,6.15,.45,1.45]])
        parts.push(bevel(x+dx,y,-68.02,w,h,.24,"#b29269"));
      install();
    }
    label("GENESIS PUBLIC TREASURY",-6,11.5,-68.35,.17);
    const access=BL.pokerSalons.DOORS[1], storageDoor=node(M.merge(
      bevel(0,1.34,0,2.05,2.68,.29,brass),bevel(0,1.34,.15,1.82,2.48,.12,green),
      box(.63,1.15,.26,.13,.32,.12,gold)),access[2],0,access[3]);
    label("COLD STORAGE",access[2],2.15,access[3]+.25,.038);
    return {root,furnishings,moving,storageDoor,started:new Float64Array(stations.length),promptAfter:0};
  };
  BL.pokerTreasury=Object.freeze({bounds,stations,inside,throat,clear,near,buildSteps});
})();
