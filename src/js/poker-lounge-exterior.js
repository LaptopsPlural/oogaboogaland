// The chapel's outside, on its island floating in space: walls, roof and glass round the nave, the island's ground and
// parapet, the rock tapering under it and the roots hanging from that (`pokerRoots`). The shrine grid locates both the
// buttresses and their living foundations.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,S=BL.scene,C=BL.pokerCathedral, tau=2*Math.PI;
  const add=(parent,geometry,x=0,y=0,z=0)=>{
    const n=S.createNode({geometry,position:{x,y,z}});S.addChild(parent,n);return n;
  };
  const box=(x,y,z,w,h,d,color)=>M.box({w,h,d,color,offset:{x,y,z}});
  // The outside's measures, shared with the island camera and its check (scene-poker.js, test/run.mjs): the roof's
  // eave under the room's height and its ridge over the eave, and how far it hangs past the walls; and the buttress piers
  // (`pokerCrossing.PIER`, whose walk blocks are the same tiers). The parapet's measures are `pokerCrossing.PARAPET`.
  const ROOF=Object.freeze({eaveDrop:.12,rise:7.8,hangX:.55,hangZ:.52});
  const PIER=BL.pokerCrossing.PIER;
  const GLASS_BIAS=.5,stone="#f5f5f2",shadow="#ccced0",copper="#9a724e",masonryTone="#e8e8e5";
  // The chapel's floating island (`BL.pokerCrossing.ISLE`), the chapel at its middle, so in the shell's frame the island's
  // middle is the origin. Bearings run from +z toward +x. Its flat top fills the outline at y 0 out to a rim of RIM
  // points (lite RIM_LITE) on `pokerRoots.reach`, the parapet stands on that rim, and under it the rock tapers by the
  // roots' own rule (`pokerRoots.inset`: at depth y its outline is the rim shrunk by inset(y)), never inside it, so every
  // root leaves the rock where its list says. The rock is a shell of RINGS: a moss lip over the rim and the overhang under
  // it, then STRATA, cliff bands each standing out at the taper's reach at its own top and stepping in under its foot to
  // the next, so the island hangs as broken tiers of rock, not a cone; the bands tilt and roll round the island together,
  // a little belly through the upper half, crags (`SPURS`) running down it, pinching to a point (BOTTOM) just past DEPTH
  // under the chapel, with rock spires hanging from the steps. `ringAt` is the one shape: the mesh is built from it, and
  // the cliff roots hug it through `radiusAt`.
  const I=BL.pokerCrossing.ISLE,P=BL.pokerCrossing.PARAPET,R=BL.pokerRoots,rgb=BL.math.hexToRgb;
  const RIM=64,RIM_LITE=32,rimCount=lite=>lite?RIM_LITE:RIM,BOTTOM=-37;
  // The underside's own faint glow at height y: from 0.08 under the lip to 0.4 deep down.
  const EMBER=y=>Math.min(.4,.08+.01*-y);
  const shade=(hex,k)=>rgb(hex).map(v=>Math.round(v*k));
  // Strata, top down: a cliff band from `top` to `foot`, its face's colour and the pale seam along its top, in the
  // island's old bedding palette, darkening with depth.
  const STRATA=Object.freeze([[-1.4,-4.6,"#a8795c","#d8a87e"],[-5.2,-8.9,"#8a6853","#cf9a70"],[-9.6,-13.2,"#a07058","#dcaa80"],
    [-13.9,-17.8,"#8a6452","#c99470"],[-18.5,-22.1,"#86634f","#bd8c68"],[-22.8,-26.6,"#7a5c49","#a87c60"],
    [-27.3,-30.7,"#7a604d","#a27a5e"],[-31.4,-34.2,"#6e5949","#94705a"]].map(Object.freeze));
  // Each ring: its height, the height whose taper sets its reach (`at`), a factor on that reach and metres further out,
  // its colour (the faces down to it take it), and its band (a stratum's rings share their small wobble); a face from
  // a band's foot to the next band's top is the step's dark underside.
  const RINGS=(()=>{
    const list=[{y:0,at:0,k:1,off:0,band:-1},{y:-.12,at:-.12,k:1,off:.35,color:rgb("#5d6b3e"),band:-1},
      {y:-.7,at:-.7,k:1,off:.28,color:rgb("#4d5a35"),band:-1,drip:true},{y:-1.15,at:-1.15,k:1.01,off:0,color:rgb("#7a5a45"),band:0}];
    let under=shade("#7a5a45",.6);
    STRATA.forEach(([top,foot,wall,seam],s)=>{
      const band=s+1;
      list.push({y:top,at:top,k:1,off:0,color:under,band},{y:top-.4,at:top,k:1.015,off:0,color:rgb(seam),band},
        {y:(top+foot)/2,at:top,k:1.005,off:0,color:rgb(wall),band,mid:true},{y:foot,at:top,k:.99,off:0,color:shade(wall,.85),band});
      under=shade(wall,.5);
    });
    // The foot: on the taper at DEPTH, where the deepest roots leave it, then a short boss down to the point.
    list.push({y:-R.DEPTH,at:-R.DEPTH,k:1,off:0,color:under,band:9},{y:BOTTOM+1.2,at:-R.DEPTH,k:.5,off:0,color:rgb("#3c312a"),band:9});
    return Object.freeze(list.map(Object.freeze));
  })();
  const SPURS=(()=>{
    const random=BL.math.mulberry32(4111);
    return Object.freeze(Array.from({length:9},()=>Object.freeze([random()*tau,.05+random()*.08,-3-random()*7,-18-random()*13])));
  })();
  // The strata's common roll round the island, eased in over the top 6 m of rock so the rim stays level, and each band's
  // own small wobble, under half the 0.6 m between one band's foot and the next one's top.
  const roll=(th,y)=>(1.1*Math.sin(2*th+.6)+.6*Math.sin(5*th+2.1))*Math.min(1,Math.max(0,(-y-1.15)/6));
  const wobble=(band,th)=>band<1||band>8?0:.14*Math.sin(9*th+1.9*band);
  // How far the crags stand out at bearing th and height y, a factor over 1.
  const spur=(th,y)=>{
    let k=0;
    for(const [at,size,top,bottom] of SPURS){
      const c=Math.cos(th-at);
      if(y>top||y<bottom||c<=0)continue;
      k+=size*Math.pow(c,30)*Math.pow(Math.sin(Math.PI*(top-y)/(top-bottom)),.6);
    }
    return k;
  };
  // Ring j at bearing th: its height y and distance d out from the island's middle. A rock ring stands at the taper's
  // reach at its band's top or further out (the cap under the rim is wider than the taper below the moss), so a root
  // leaving at 96% of the taper's reach at its own height starts in rock.
  const ringAt=(th,j)=>{
    const g=RINGS[j],shift=roll(th,g.y)+wobble(g.band,th),y=g.y+shift+(g.drip?.22*Math.sin(9*th+1.3)+.12*Math.sin(23*th):0);
    let d=R.reach(th,R.inset(Math.min(0,g.at+shift)))*g.k;
    if(g.band>=0){
      const deep=Math.min(1,-y/8),belly=1+.07*Math.sin(Math.PI*Math.min(1,-y/30))*Math.min(1,-y/4);
      const chisel=1+deep*(.07+.03*Math.sin(9*th+1.7*j)+.02*Math.cos(5*th-.9*j)+.012*Math.sin(7*th)+.006*Math.sin(17*th));
      // Never out past the rim: under it the rock falls away inward, at least a quarter of each metre down.
      d=Math.min(d*belly*chisel*(1+spur(th,y)),R.reach(th,.6-.25*y));
    }
    return {y,d:d+g.off};
  };
  // The rock's distance out at bearing th and height y, between its rings (the point under the chapel at -DEPTH).
  const radiusAt=(th,y)=>{
    let y0=0,d0=R.reach(th,0);
    for(let j=1;j<=RINGS.length;j++){
      const p=j<RINGS.length?ringAt(th,j):{y:BOTTOM,d:0};
      if(y>=p.y)return d0+(p.d-d0)*(y0-y)/(y0-p.y||1);
      y0=p.y;d0=p.d;
    }
    return 0;
  };
  // Where the rock's face stands at height y on the line z (shell frame), on the side `side` of the chapel.
  const hugX=(side,z,y)=>{
    let x=30;
    for(let k=0;k<8;k++){const d=radiusAt(Math.atan2(side*x,z),y);x=Math.sqrt(Math.max(0,d*d-z*z));}
    return x;
  };
  const rock=lite=>{
    const g=M.geometry(),N=rimCount(lite),rows=[],random=BL.math.mulberry32(29531);
    const tone=(c,i,k)=>{const t=.89+.12*Math.sin(i*.82)+.055*Math.cos(i*2.7+k);return c.map(v=>Math.min(255,Math.round(v*t)));};
    for(let j=0;j<RINGS.length;j++){
      const row=[];
      for(let i=0;i<N;i++){const th=i/N*tau,p=ringAt(th,j);row.push(M.pushVert(g,Math.sin(th)*p.d,p.y,Math.cos(th)*p.d));}
      // Wound to face out and down (the bearings run clockwise seen from above).
      if(j)for(let i=0;i<N;i++){const k=(i+1)%N;M.face(g,[rows[j-1][i],row[i],row[k],rows[j-1][k]],tone(RINGS[j].color,i,j));}
      rows.push(row);
    }
    const tip=M.pushVert(g,0,BOTTOM,0),last=rows[rows.length-1],dark=rgb("#3a2f29");
    for(let i=0;i<N;i++)M.face(g,[last[i],tip,last[(i+1)%N]],tone(dark,i,0));
    // Weathered blocks jut from the cliffs' feet, smaller where the rock has pinched in; moss tufts on the lip.
    const minerals=["#574842","#68554b","#846e59","#a98d70"].map(rgb),moss=["#46522f","#55623a","#66733f","#77834a"].map(rgb);
    const ledges=RINGS.map((ring,j)=>ring.band>0 && ring.band<9 && ring.k<1?j:-1).filter(j=>j>=0),v=g.verts;
    for(let n=0;n<(lite?40:96);n++){
      const i=3*rows[ledges[Math.floor(random()*ledges.length)]][Math.floor(random()*N)];
      const scale=(.35+random()*.9)*Math.min(1,Math.hypot(v[i],v[i+2])/20);
      BL.hubModels.puff(g,v[i],v[i+1],v[i+2],scale*(1+random()),scale*(.5+random()*.65),scale*(1+random()),minerals,random,3,7);
    }
    // (none by the parapet's gap, where they would come up through the deck's end)
    if(!lite)for(let n=0;n<48;n++){
      const i=3*rows[1][Math.floor(random()*N)],s=.35+random()*.5;
      if(v[i+2]>0 && Math.abs(v[i])<BL.pokerCrossing.GAP_HALF+2)continue;
      BL.hubModels.puff(g,v[i],v[i+1]-.2,v[i+2],s*(1.2+random()),s*.55,s*(1.2+random()),moss,random,3,6);
    }
    // Rock spires hang from the steps' undersides, each from inside its band's cliff, none lower than the point.
    const spires=[],count=lite?7:16,feet=RINGS.map((ring,j)=>ring.band>1 && ring.band<9 && ring.k<1?j:-1).filter(j=>j>=0);
    for(let n=0;n<count;n++){
      const th=(n+.3+random()*.5)/count*tau,foot=ringAt(th,feet[Math.floor(random()*feet.length)]),out=foot.d*(.8+random()*.08);
      const top=foot.y+1,len=top-Math.max(-34,foot.y-3-random()*8),w=Math.min(2.4,.12*foot.d)*(.7+random()*.4);
      const spire=M.lathe({profile:[[0,-len],[w*.18,-len*.84],[w*.45,-len*.58],[w*.75,-len*.3],[w,0],[w*.7,.3],[0,.4]],
        segments:lite?5:7,color:STRATA[2+n%6][2]});
      const sv=spire.verts;
      for(let k=0;k<sv.length;k+=3)if(Math.hypot(sv[k],sv[k+2])>1e-6){sv[k]+=(random()-.5)*w*.35;sv[k+2]+=(random()-.5)*w*.35;}
      spires.push(M.moved(spire,Math.sin(th)*out,top,Math.cos(th)*out));
    }
    // Below the moss lip the rock glows faintly in its own colours, more with depth, so the moon's far side still reads
    // as rock against the night (`EMBER`): build-time only, honoured alike by both renderers.
    const out=M.merge(g,...spires),ov=out.verts;
    for(const f of out.faces){
      let y=0;for(const i of f.i)y+=ov[3*i+1];y/=f.i.length;
      if(y<RINGS[3].y)f.emissive=EMBER(y);
    }
    out.twoSided=true;return out;
  };
  // A cubic spine with a common tangent at each knot keeps the branching contours continuous.
  const spline=points=>t=>{
    const u=Math.min(1,t)*(points.length-1),i=Math.min(points.length-2,Math.floor(u)),s=u-i;
    const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)];
    const axis=j=>b[j]+.5*s*((c[j]-a[j])+s*(2*a[j]-5*b[j]+4*c[j]-d[j]+s*(3*b[j]-3*c[j]+d[j]-a[j])));
    return {x:axis(0),y:axis(1),z:axis(2)};
  };
  const rootWood=(r,lite)=>{
    const wood=[],random=BL.math.mulberry32(78219);
    for(const side of [-1,1])for(let j=0;j<C.bayCount;j++){
      const anchor=C.shrineAt(r,side,j),z=anchor.z,offset=random()*2-1;
      for(let n=0;n<(j%2?1:2);n++){
        const dir=n?-1:(j%2?-1:1),drop=8+random()*9,turn=dir*(2.2+random()*4.1);
        const corner=(j===0?1:j===C.bayCount-1?-1:0)*(n?0:1);
        const toe=turn*.7+corner*7.1,edge=hugX(side,z+dir*1.8,0),from=Math.abs(anchor.x);
        // On the rock's face at height y, `out` metres proud of it, at z (local to the anchor).
        const face=(dz,y,out)=>[hugX(side,z+dz,y)+out,y,dz];
        // Across the apron a root lies sunk in the ground, its back a low hump (at most about 0.35 m up), so none
        // stands between an island camera and the Ooga; under the parapet it goes over the rim and grips the rock down.
        const path=spline([[from,-.85,0],[(from+edge)/2,-.78,offset+dir*.8],[edge-.8,-.82,dir*1.8],
          face(turn,-2.2,.3),face(turn+.5*dir+corner*2,-4.2,.35),face(turn-.9*dir+corner*4,-7.3,.35),
          face(toe,-drop*.83,.3),face(toe+.9*dir,-drop,.2)]);
        const world=t=>{const p=path(t);return {x:p.x*side,y:p.y,z:z+p.z};};
        const radius=t=>(n?.85:1.24)*Math.pow(1-t,.76)+.035;
        const grain=random()*tau;
        BL.pokerShrineTrees.grow(wood,world,radius(0),.035,lite?16:28,12,grain);
        // Low ridges follow the twists of the parent, disappearing back into it near the toe.
        for(let rib=0;rib<3;rib++){
          const trace=t=>{
            const p=world(t),angle=grain+rib*tau/3+2*t;
            p.x+=side*.80*radius(t)*Math.cos(angle);p.z+=.78*radius(t)*Math.sin(angle);return p;
          };
          BL.pokerShrineTrees.grow(wood,trace,.24*radius(0),.008,16,5,grain+rib);
        }
        for(const branch of [.5,.68]){
          const start=world(branch),end=world(branch+.22),kick=dir*(2.1+random()*1.8);
          const fork=spline([[start.x,start.y,start.z],[start.x+side*.36,start.y-.82,start.z+kick*.33],
            [end.x+side*.65,end.y+.25,end.z+kick],[end.x-side*2,end.y-2.5,end.z+kick*1.35]]);
          BL.pokerShrineTrees.grow(wood,fork,radius(branch)*.48,.012,lite?8:14,7,grain);
        }
      }
    }
    const g=M.merge(...wood),bounds=S.boundsOf(g);g.smooth=true;
    g.imageSurface={canvas:BL.pokerShrineTrees.barkAtlas(),version:1,atlas:true,atlasMin:bounds.min,atlasMax:bounds.max,rect:[0,0,1,1],smooth:true};
    return g;
  };
  const AISLE=2.75, BEND=6, TRAIL=14.5, TRAIL_HALF=1.35;
  const trailDistance=(r,x,z)=>Math.hypot(Math.max(0,Math.abs(x)-r.w/2+BEND),Math.max(0,Math.abs(z)-r.d/2+BEND));
  // The beds follow the walks. Leave room for the whole mature plant beside each path.
  const bedSpace=(r,x,z,rad)=>{
    const a=r.w/2,b=r.d/2;
    return BL.pokerCrossing.rim(r.x+x,r.z+z,P.t+rad+.6) &&
      (Math.abs(x)>a+3.6+rad || Math.abs(z)>b+.6+rad) &&
      (z<b || Math.abs(x)>AISLE+rad) && Math.abs(trailDistance(r,x,z)-TRAIL)>TRAIL_HALF+rad;
  };
  const trailMesh=r=>{
    const g=M.geometry(),cx=r.w/2-BEND,cz=r.d/2-BEND,rows=[];
    for(let k=0;k<4;k++)for(let j=0;j<=9;j++){
      const angle=(k+j/9)*Math.PI/2,dx=Math.cos(angle),dz=Math.sin(angle);
      const x=k===0||k===3?cx:-cx,z=k<2?cz:-cz;
      rows.push([x,z,dx,dz]);
      if(k===0 && j===9)rows.push([AISLE,z,0,1],[-AISLE,z,0,1]);
    }
    const widths=[-TRAIL_HALF-.09,-TRAIL_HALF,TRAIL_HALF,TRAIL_HALF+.09];
    const edging=rgb("#afa596");
    for(let i=0;i<rows.length;i++){
      const a=rows[i],b=rows[(i+1)%rows.length];
      if(a[0]===AISLE && b[0]===-AISLE)continue;
      const point=([x,z,dx,dz],w)=>[x+dx*(TRAIL+w),.024,z+dz*(TRAIL+w)];
      for(const j of [0,2]){
        const pts=[point(a,widths[j]),point(b,widths[j]),point(b,widths[j+1]),point(a,widths[j+1])];
        M.face(g,pts.map(p=>M.pushVert(g,...p)),edging);
      }
    }
    g.castShadow=false;return g;
  };
  // A branching green trunk carries loose parasols of tiny yellow blossoms.
  const paloVerde=(seed,lite)=>{
    const g=M.geometry(),H=BL.hubModels,rand=BL.math.mulberry32(seed);
    g.normals=[];
    const bark=rgb("#83915d"),leaves=["#667f50","#9bad58","#c6cd68","#e9da6e"].map(rgb);
    const flowers=["#e4b33c","#ffd659","#ffe77b","#fff4a2"].map(rgb);
    for(let j=0;j<5;j++){
      const a=(j+rand()*.5)*tau/5,dx=Math.cos(a),dz=Math.sin(a),h=1.7+rand()*.7;
      H.limb(g,0,.01,0,dx*.7,h,dz*.7,.19,.13,7,bark);
      for(let k=-1;k<=1;k++){
        const reach=1.5+rand()*1.0,angle=a+k*.66,tx=Math.cos(angle)*reach,tz=Math.sin(angle)*reach,ty=h+1+rand()*.9;
        H.limb(g,dx*.7,h,dz*.7,tx,ty,tz,.13,.048,6,bark);
        H.leafy(H.padNormals(g),tx,ty+.15,tz,1.12,.47,1.04,leaves,rand,lite?6:14,.22);
        for(let q=0;q<(lite?3:8);q++){
          const turn=rand()*tau,radius=.8*Math.sqrt(rand());
          H.puff(g,tx+Math.cos(turn)*radius,ty+.37+.2*rand(),tz+Math.sin(turn)*radius,.23,.12,.19,flowers,rand,2,5);
        }
      }
    }
    g.twoSided=true;g.sway=.026;return g;
  };
  // Flowering islands in the gravel. Each cup has an amber throat and a scalloped lip.
  const wildflowers=(variant,lite)=>{
    const g=M.geometry(),rand=BL.math.mulberry32(857+variant),H=BL.hubModels;
    const sage=["#607954","#799361","#95a86b","#b0bf80"].map(rgb);
    const petals=[["#ff922e","#ffcc56"],["#a772d6","#e0b9ff"],["#ee6371","#ffb099"],["#ffd856","#fff0a1"]][variant].map(rgb);
    const stem=rgb("#7e935c"),heart=rgb("#f9bb4b");
    for(let j=0;j<(lite?7:15);j++){
      const phi=j*2.4,radius=1.25*Math.sqrt(rand()),x=Math.cos(phi)*radius,z=Math.sin(phi)*radius;
      H.puff(g,x,.18,z,.53,.26,.46,sage,rand,3,7);
      for(let k=0;k<(lite?2:4);k++){
        const tx=x+(rand()-.5)*.67,tz=z+(rand()-.5)*.66,y=.32+.42*rand(),size=.07+.095*rand();
        H.limb(g,x,.19,z,tx,y,tz,.013,.008,4,stem);
        const base=M.pushVert(g,tx,y,tz),ring=[];
        for(let n=0;n<10;n++){
          const a=phi-n*tau/10,r=size*(n%2?.7:1);
          ring.push(M.pushVert(g,tx+Math.cos(a)*r,y+r*(n%2?.4:.69),tz+Math.sin(a)*r));
        }
        for(let n=0;n<10;n++)M.face(g,[base,ring[n],ring[(n+1)%10]],petals[n%2],{emissive:.2});
        H.puff(g,tx,y+.025,tz,.035,.035,.035,[heart,heart,heart,heart],rand,2,5);
      }
    }
    g.twoSided=true;g.sway=.27;return g;
  };
  // Several stalks of penstemon share a woody crown. The tallest stalk's top corolla
  // opens horizontally toward local +Z, giving visiting birds a real feeding point.
  const trumpetPlant=(variant,lite)=>{
    const g=M.geometry(),H=BL.hubModels,rand=BL.math.mulberry32(1177+variant);
    const colors=[["#b72e59","#fb5775","#ffb38f"],["#7f4bab","#bb74e2","#efd5ff"],["#cb532d","#ff8452","#ffda83"]][variant].map(rgb);
    const greens=["#405f52","#5d8462","#7ba06e","#a6bb80"].map(rgb);
    const throat=rgb("#9b4551"),petals=lite?6:9;
    for(let j=0;j<(lite?5:8);j++){
      const a=j*2.4,reach=j?.3+rand()*.42:0,x=reach*Math.sin(a),z=reach*Math.cos(a),h=j?.65+.51*rand():1.34;
      H.limb(g,0,.03,0,x*.8,h*.62,z*.8,.028,.018,5,greens[0]);
      H.limb(g,x*.8,h*.62,z*.8,x,h,z,.018,.009,5,greens[1]);
      for(let k=0;k<4;k++){
        const u=.45+k*.18,b=k===3 && j===0?0:a+k*2.4,dx=Math.sin(b),dz=Math.cos(b);
        const tx=x*u,ty=h*u,tz=z*u,rows=[];
        for(const [length,rise,radius] of [[0,0,.018],[.077,.028,.038],[.16,.05,.058],[.21,.055,.088]]){
          const ring=[];
          for(let n=0;n<petals;n++){
            const phi=n*tau/petals,lat=Math.cos(phi)*radius;
            ring.push(M.pushVert(g,tx+dx*length+dz*lat,ty+rise+Math.sin(phi)*radius,tz+dz*length-dx*lat));
          }
          rows.push(ring);
        }
        for(let m=0;m<3;m++)for(let n=0;n<petals;n++){
          const next=(n+1)%petals;
          M.face(g,[rows[m][n],rows[m][next],rows[m+1][next],rows[m+1][n]],colors[m],{emissive:.12});
        }
        M.face(g,rows[2],throat);
      }
      H.puff(g,x*.55,.17,z*.55,.36,.21,.36,greens,rand,3,6);
    }
    g.twoSided=true;g.sway=.105;return g;
  };
  const gardenSteps=function* (parent,r,lite,slice){
    const rand=BL.math.mulberry32(17021),H=BL.hubModels,trees=[],flowers=[],stone=M.geometry();
    const minerals=["#a57564","#bf927a","#d6aa87","#ead0a6"].map(rgb);
    add(parent,trailMesh(r));
    const soil=M.geometry(),gravel=["#bfaa91","#cbb59b","#d5c0a6"].map(rgb);
    // Shallow gravel pockets under planting leave visible marble between the beds.
    const pocket=(x,z,radius)=>{
      const ring=[];
      for(let j=0;j<10;j++){
        const a=-tau*j/10,d=radius*(.93+.07*Math.sin(j*3+x+z));
        ring.push(M.pushVert(soil,x+Math.cos(a)*d,.016,z+Math.sin(a)*d*.88));
      }
      M.face(soil,ring,gravel[Math.abs(Math.floor(x+z))%3]);
    };
    const place=(geo,x,z,scale)=>{
      const n=add(parent,geo,x,0,z);n.rotation.y=rand()*tau;n.scale.x=n.scale.y=n.scale.z=scale;n.sightHidden=true;return n;
    };
    for(let i=0;i<3;i++){trees.push(paloVerde(478+i,lite));yield* BL.buildTasks.pause(slice);}
    for(let i=0;i<4;i++){flowers.push(wildflowers(i,lite));yield* BL.buildTasks.pause(slice);}
    for(const [x,z,s] of [[-8,32,1.08],[12,22,.93],[22,31,1.2],[-21,21,1.15],[31,10,1.3],[-32,4,1.06],
      [30,-18,1.08],[-31,-16,1.23],[-16,-30,1.04],[7,-33,1.26],[23,-23,1.07]])
      if(bedSpace(r,x,z,.62))place(trees[Math.floor(rand()*3)],x,z,s);
    // Each colony has its own dominant species and bloom colour. Broad sweeps change palette as the path turns.
    const species=["saguaro","ocotillo","organ","yucca","agave0","agave1","pearPurple","pear","golden","aloe"];
    for(let i=0;i<(lite?190:340);i++){
      const x=(rand()*2-1)*I.a,z=(rand()*2-1)*I.b;
      if(!bedSpace(r,x,z,1.25))continue;
      const zone=.5+.24*Math.sin(x*.14+Math.sin(z*.13))+.22*Math.cos(z*.18+x*.07);
      const bloom=Math.min(3,Math.floor(zone*4));
      const show=rand(),scale=.76+rand()*.73;
      pocket(x,z,Math.min(1.24,scale));
      if(show<.17){
        const h=.5+rand()*.8;
        for(let k=0;k<3;k++)H.puff(stone,x+rand()*1.2,.13,z+rand()*.72,h*(1.5-k*.32),h*(.52-k*.1),h*(1.03-k*.2),minerals,rand,3,7);
      }else if(show<.61){
        const kind=species[Math.floor(rand()*species.length)];
        place(BL.pokerDesertGarden.geometryOf(kind,i%2,lite),x,z,scale*(kind==="saguaro"?1.4:1.1));
      }else place(flowers[bloom],x,z,scale);
      // Low drifts double back toward the big specimens, leaving pockets of open sand.
      for(let k=0;k<(lite?1:3);k++){
        const xx=x+(rand()-.5)*5,zz=z+(rand()-.5)*3;
        if(bedSpace(r,xx,zz,1))place(flowers[bloom],xx,zz,.67+rand()*.65);
      }
      if(i%8===0)yield* BL.buildTasks.pause(slice);
    }
    // Silhouettes for the walker's eye line: saguaro spires above prickly pear and blue agave.
    for(const [x,z,yaw] of [[-6.7,35.5,.45],[8.4,30.3,2.2],[-8.2,20.8,3.5],[12.2,38,1.2],
      [31,5,1.7],[-31,-10,2.7],[26,-26,.8],[-5,-32,3.7],[-22,29,1.1]]){
      const group=[["saguaro",0,0,1.73],["pearPurple",1.35,.5,1.65],["agave0",-1.45,.4,2.1],
        ["golden",.8,-1.35,1.63],["yucca",-1.1,-1.55,1.5],["agave1",1.9,-.9,1.5]];
      for(const [kind,dx,dz,size] of group){
        const xx=x+dx*Math.cos(yaw)-dz*Math.sin(yaw),zz=z+dx*Math.sin(yaw)+dz*Math.cos(yaw);
        if(bedSpace(r,xx,zz,.85))place(BL.pokerDesertGarden.geometryOf(kind,0,lite),xx,zz,size);
      }
      yield* BL.buildTasks.pause(slice);
    }
    // A continuous flowering edge brings the landscape right up to the arrival walk.
    for(const side of [-1,1])for(let i=0;i<21;i++){
      const z=r.d/2+1+i*1.07,x=side*(AISLE+1.45+.6*Math.sin(i*.48+side));
      if(!bedSpace(r,x,z,.76))continue;
      place(flowers[(Math.floor(i/6)+(side>0?2:0))%4],x,z,.9+.25*rand());
      if(i%4===1)place(BL.pokerDesertGarden.geometryOf("agave1",i%2,lite),x+side*1.2,z,1.5);
    }
    const trumpets=[0,1,2].map(i=>trumpetPlant(i,lite));
    const carpet=lite?flowers:[0,1,2,3].map(i=>wildflowers(i,true));
    const stops=[[],[],[],[],[]],visitors=[],stems=[];
    // Flowering borders on both shores of the loop, with larger drifts behind them.
    // The lattice is jittered but repeatable, including on the far side of the building.
    for(let z=-I.b+2;z<I.b-1;z+=lite?2.55:2.02){
      for(let x=-I.a+2;x<I.a-1;x+=lite?2.75:2.19){
        const xx=x+(rand()-.5)*1.3,zz=z+(rand()-.5)*1.3;
        const edge=Math.abs(trailDistance(r,xx,zz)-TRAIL)-TRAIL_HALF;
        const aisle=zz>r.d/2?Math.abs(xx)-AISLE:Infinity;
        const near=Math.min(edge,aisle);
        if(near>6 || !bedSpace(r,xx,zz,.85))continue;
        const band=Math.sin(xx*.15+zz*.18+Math.sin(zz*.22));
        const col=Math.min(3,Math.floor((band+1)*2));
        const size=.75+.35*rand();
        pocket(xx,zz,size);
        place(carpet[col],xx,zz,size);
        if(near>3.4 && rand()<.27)place(BL.pokerDesertGarden.geometryOf(col%2?"pearPurple":"agave0",col%2,lite),xx,zz,1.15+.4*rand());
      }
      yield* BL.buildTasks.pause(slice);
    }
    // Each bird works a short run of blooming penstemon in one bed, away from the masonry.
    const runs=[
      [[-4.35,38],[-4.6,34.5],[-5.4,30],[-7,32]],
      [[4.1,20.2],[4.5,22.4],[8,22],[6.8,19.3]],
      [[28,11],[28.8,7],[28.3,2],[30,5]],
      [[-28.4,2],[-29,-3],[-28.5,-8],[-30,-5]],
      [[1,-29],[4,-30],[8,-29.8],[5,-31.3]]
    ];
    for(let i=0;i<runs.length;i++){
      for(const [x,z] of runs[i]){
        const geo=trumpets[i%3],scale=1.05+.18*rand(),n=place(geo,x,z,scale);
        const dx=Math.sin(n.rotation.y),dz=Math.cos(n.rotation.y);
        const height=1.34*.99+.055,phase=(r.x+x)*.37+(r.z+z)*.29;
        const bend=wind=>{
          const t=1.9*wind+phase;
          return (Math.sin(t)+.35*Math.sin(2.3*t+1.7))*geo.sway*height*height;
        };
        stops[i].push({x:x+.21*scale*dx,y:height*scale,z:z+.21*scale*dz,dx,dz,bend});
        if(lite)stems.push({n,bend,height:height*scale});
        pocket(x,z,.83);
        place(carpet[(i+1)%4],x+.55,z-.32,.72);
      }
      visitors.push(BL.pokerLoungeHummingbird.amongFlowers(parent,stops[i],3767+i));
      yield* BL.buildTasks.pause(slice);
    }
    soil.castShadow=false;add(parent,soil);add(parent,stone);
    return (dt,calm,wind)=>{
      for(const update of visitors)update(dt,calm,wind);
      // Canvas has no wind shader. Lean its feeding stalks around their planted feet.
      for(const s of stems){
        const tilt=s.bend(wind)/s.height,yaw=s.n.rotation.y;
        s.n.rotation.z=-tilt*(.8*Math.cos(yaw)-.6*Math.sin(yaw));
        s.n.rotation.x=tilt*(.8*Math.sin(yaw)+.6*Math.cos(yaw));
      }
    };
  };
  // The rim's points (shell frame), clockwise in x, z seen from above: the ground's edge and the parapet's foot.
  const rimPoints=lite=>Array.from({length:rimCount(lite)},(_,i)=>{const th=i/rimCount(lite)*tau,d=R.reach(th,0);return [Math.sin(th)*d,Math.cos(th)*d];});
  // The part of the convex polygon `poly` ([x, z] points) inside the convex polygon `hull` (both clockwise), or fewer
  // than three points.
  const clipTo=(poly,hull)=>{
    let out=poly;
    for(let i=0;i<hull.length && out.length;i++){
      const [ax,az]=hull[i],[bx,bz]=hull[(i+1)%hull.length],side=p=>(bx-ax)*(p[1]-az)-(bz-az)*(p[0]-ax),input=out;
      out=[];
      for(let k=0;k<input.length;k++){
        const p=input[k],q=input[(k+1)%input.length],sp=side(p),sq=side(q);
        if(sp<=0)out.push(p);
        if(sp<0 && sq>0 || sp>0 && sq<0){const t=sp/(sp-sq);out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);}
      }
    }
    return out;
  };
  // A flat face at y 0, facing up, over a clockwise polygon.
  const flat=(g,poly,color)=>{const base=g.verts.length/3;for(const [x,z] of poly)M.pushVert(g,x,0,z);M.face(g,poly.map((_,i)=>base+i),color);};
  // White, veined flags run from the bridge to the door and around the chapel. Trim the
  // perimeter to the island's outline; the planting pockets sit just above the stone.
  const islandTop=(r,lite)=>{
    const hull=rimPoints(lite),a=r.w/2,b=r.d/2,parts=[],trim=M.geometry();
    const cells=(u,v)=>{
      const count=Math.max(1,Math.round((v-u)/5));
      return Array.from({length:count},(_,i)=>[u+(v-u)*i/count,u+(v-u)*(i+1)/count]);
    };
    const xs=[...cells(-I.a,-a),...cells(-a,-AISLE),[-AISLE,0],[0,AISLE],...cells(AISLE,a),...cells(a,I.a)];
    const zs=[...cells(-I.b,-b),...cells(-b,b),...cells(b,I.b)];
    let seed=131;
    for(const [xa,xb] of xs)for(const [za,zb] of zs){
      const x=(xa+xb)/2,z=(za+zb)/2;
      if(Math.abs(x)<a && Math.abs(z)<b)continue;
      const cell=[[xa,zb],[xb,zb],[xb,za],[xa,za]],polygon=clipTo(cell,hull);
      if(polygon.length<3)continue;
      if(polygon.length===4 && cell.every(([u,v])=>polygon.some(([cx,cz])=>cx===u && cz===v))){
        parts.push(BL.pokerFloor.chapelFlag(xb-xa,zb-za,x,z,++seed,lite));
      }else flat(trim,polygon,rgb("#eceeec"));
    }
    return M.merge(...parts,trim);
  };
  // The parapet round the island's rim, the chapel's stone: its outer face on the rim, its inner face P.t in, where the
  // walk stops, P.h high to the top of its coping, which overhangs both faces; pilasters along it, and a newel either side
  // of its gap at the north (`GAP_HALF` either side of the deck's line), which takes the bridge's last balustrade newels
  // into it.
  const parapet=lite=>{
    const g=M.geometry(),N=rimCount(lite),H=P.h,T=P.t,CAP=.08,OVER=.05,FOOT=-.1,NEWEL=.7,gx=BL.pokerCrossing.GAP_HALF+NEWEL/2;
    const masonry=["#ededea","#e6e7e5","#f4f3ef","#e1e3e3"].map(rgb),capTone=rgb(stone),footTone=rgb(shadow);
    // A quad turned to face along `nx, ny, nz`.
    const quad=(pts,color,nx,ny,nz)=>{
      const base=g.verts.length/3;for(const p of pts)M.pushVert(g,...p);
      const [a,b,c]=pts,ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],wx=c[0]-a[0],wy=c[1]-a[1],wz=c[2]-a[2];
      const facing=(uy*wz-uz*wy)*nx+(uz*wx-ux*wz)*ny+(ux*wy-uy*wx)*nz,ids=[base,base+1,base+2,base+3];
      M.face(g,facing<0?ids.reverse():ids,color);
    };
    // The newel's bearing on the rim, then every rim point between the two newels the long way round.
    let gap=Math.atan2(gx,I.b);
    for(let k=0;k<6;k++)gap=Math.asin(gx/R.reach(gap,0));
    const bearings=[gap];
    for(let i=1;i<N;i++){const th=i/N*tau;if(th>gap && th<tau-gap)bearings.push(th);}
    bearings.push(tau-gap);
    const at=(th,shrink,y)=>{const d=R.reach(th,shrink);return [Math.sin(th)*d,y,Math.cos(th)*d];};
    const courses=lite?[[FOOT,H-CAP]]:[[FOOT,.22],[.22,.52],[.52,H-CAP]];
    for(let i=0;i+1<bearings.length;i++){
      const p=bearings[i],q=bearings[i+1],m=(p+q)/2,ox=Math.sin(m),oz=Math.cos(m);
      courses.forEach(([y0,y1],k)=>{
        const color=lite?footTone:k===0?footTone:masonry[(i+k)%4];
        quad([at(p,0,y0),at(q,0,y0),at(q,0,y1),at(p,0,y1)],color,ox,0,oz);
        quad([at(p,T,y0),at(q,T,y0),at(q,T,y1),at(p,T,y1)],color,-ox,0,-oz);
      });
      quad([at(p,-OVER,H),at(q,-OVER,H),at(q,T+OVER,H),at(p,T+OVER,H)],capTone,0,1,0);
      quad([at(p,-OVER,H-CAP),at(q,-OVER,H-CAP),at(q,-OVER,H),at(p,-OVER,H)],capTone,ox,0,oz);
      quad([at(p,T+OVER,H-CAP),at(q,T+OVER,H-CAP),at(q,T+OVER,H),at(p,T+OVER,H)],capTone,-ox,0,-oz);
    }
    const parts=[g];
    // Pilasters every few rim points, square to the rim.
    for(let i=2;i+2<bearings.length;i+=lite?4:3){
      const th=bearings[i],[x,,z]=at(th,T/2,0),[ax,,az]=at(bearings[i-1],T/2,0),[bx,,bz]=at(bearings[i+1],T/2,0),turn=Math.atan2(-(bz-az),bx-ax);
      parts.push(M.moved(M.turnedY(box(0,(H+.07)/2+FOOT/2,0,.55,H+.07-FOOT,T+.14,stone),turn),x,0,z));
      if(!lite)parts.push(M.moved(M.turnedY(box(0,H+.1,0,.62,.06,T+.2,masonryTone),turn),x,0,z));
    }
    // The gap's newels, taller, with a ball on each.
    for(const s of [-1,1]){
      const [x,,z]=at(s<0?tau-gap:gap,T/2,0);
      parts.push(box(x,(1.25+FOOT)/2,z,NEWEL,1.25-FOOT,NEWEL,stone),box(x,1.29,z,NEWEL+.1,.08,NEWEL+.1,masonryTone),
        M.moved(M.lathe({profile:[[0,0],[.16,.02],[.12,.08],[.2,.22],[.12,.38],[0,.42]],segments:lite?6:10,color:stone}),x,1.33,z));
    }
    return M.merge(...parts);
  };
  const build=(r,glasswork,entry,lite)=>{
    const root=S.createNode(),shell=add(root,null,r.x,r.y,r.z),a=r.w/2,b=r.d/2;
    const pack=g=>BL.pokerMarble.staticMesh(g);
    add(shell,pack(rock(lite)));add(shell,pack(rootWood(r,lite)));
    const ground=add(shell,pack(islandTop(r,lite))),wall=add(shell,pack(parapet(lite)));
    // The roots hanging under the island, in the room's frame, drawn whenever the island is (`pokerRoots`, cached); its
    // cradle roots hang under the far deck instead (scene-poker.js).
    const hanging=R.build(lite),roots=[add(root,hanging.roots),add(root,hanging.nodules)];
    const parts=[],eave=r.h-ROOF.eaveDrop,ridge=eave+ROOF.rise;
    // The doorway's two-centred arch: its half width at height y, and its crown.
    const door=BL.pokerLoungeDoor,crownTop=door.crown(0),arc=Array.from({length:door.course+1},(_,i)=>door.point(1,i));
    const archHalf=y=>{
      if(y<=door.spring)return door.half;
      for(let i=1;i<arc.length;i++)if(arc[i][1]>=y)return arc[i-1][0]+(arc[i][0]-arc[i-1][0])*(y-arc[i-1][1])/(arc[i][1]-arc[i-1][1]);
      return 0;
    };
    const widthInside=r.w-.24,depthInside=r.d-.24;
    const vaultSurface=()=>glasswork.vault.imageSurface;
    const beam=(p,q,w,color)=>parts.push(M.beam(...p,...q,w,color));
    const masonry=["#ededea","#e6e7e5","#f4f3ef","#e1e3e3"];
    // One instanced bay. Its local +Z faces out; jambs sit in front of the glazing plane.
    const bayParts=[],width=C.bayWidth(r);
    const arch=(cx,base,spring,top,rad,depth,girth,color)=>{
      for(const s of [-1,1]){
        let x=cx+s*rad,y=spring;
        bayParts.push(M.beam(x,base,depth,x,y,depth,girth,color));
        for(let j=1;j<=10;j++){
          const t=j/10,xx=cx+s*rad*(1-t*t),yy=spring+(top-spring)*(1.66*t-.66*t*t);
          bayParts.push(M.beam(x,y,depth,xx,yy,depth,girth,color));x=xx;y=yy;
        }
      }
    };
    const rad=width/2-.92;
    const low=BL.pokerLoungeStone.sill,spring=low+5.5,top=low+8.68;
    for(const cx of [-rad/2,rad/2])arch(cx,low,spring,top,rad/2,.28,.18,stone);
    arch(0,low-.3,spring,low+12,rad+.26,.55,.42,stone);
    arch(0,low-.3,spring,low+12.3,rad+.56,.33,.20,shadow);
    // The bands keep behind the nave's wall finish (0.15 inside the wall line), where both now draw together.
    for(const y of [.48,1,low-.35,low-.1,eave-.45,eave])bayParts.push(box(0,y,.25,width,.18,.72,stone));
    const bay=pack(M.merge(...bayParts));
    const pierParts=[];
    for(const [level,height,w,d] of PIER.tiers){
      const z=PIER.out(d);
      pierParts.push(box(0,level,z,w,height,d,shadow),box(0,level+height/2,z,w+PIER.cap,.23,d+PIER.cap,stone));
    }
    pierParts.push(M.moved(M.lathe({profile:[[.67,0],[.76,.16],[.5,.45],[.44,1],[.52,1.14],[.07,3.05],[0,3.32]],segments:8,color:stone}),0,18.9,.47));
    const pier=pack(M.merge(...pierParts));
    for(const s of [-1,1]){
      for(let j=0;j<C.bayCount;j++){
        const z=C.bayCenter(r,j);
        add(shell,bay,s*a,0,z).rotation.y=s*Math.PI/2;
        const source=glasswork.windows[s<0?j:2*C.bayCount-1-j];
        const glass=add(shell,source.geometry,s*(a+.12),0,source.position.z);glass.rotation.y=source.rotation.y;
        // Canvas 2D sorts by face centres: the glass hangs 0.02 off the courses, so it sorts in front of them.
        if(lite)glass.depthBias=-GLASS_BIAS;
      }
      for(const z of PIER.z)add(shell,pier,s*a,0,z).rotation.y=s*Math.PI/2;
      // Broad courses carry the shadows between the eight deep reveals. They stand behind the nave's wall finish and its
      // end glass (0.15 inside the wall lines) and in front of nothing the windows and murals hang on outside.
      for(let j=0;j<12;j++)parts.push(box(s*(a-.01),eave*(j+.5)/12,0,.22,eave/12-.024,r.d+.1,masonry[j%4]));
      for(let j=0;j<12;j++){
        const y0=eave*j/12+.012,y1=eave*(j+1)/12-.012,color=masonry[(j+2)%4];
        const course=(ya,yb,open)=>{
          if(open<=0){parts.push(box(0,(ya+yb)/2,s*(b-.035),r.w,yb-ya,.17,color));return;}
          for(const side of [-1,1])parts.push(box(side*(a+open)/2,(ya+yb)/2,s*(b-.035),a-open,yb-ya,.17,color));
        };
        if(s<0 || y0>=crownTop){course(y0,y1,0);continue;}
        // The front's courses leave the doorway open: square to the spring, then in steps up the arch, each as wide as
        // the arch at its foot, the surround covering what a step cuts past the arch.
        let y=y0;
        if(y<door.spring){const top=Math.min(y1,door.spring);course(y,top,door.half);y=top;}
        while(y<y1 && y<crownTop){const top=Math.min(y1,y+.25,crownTop);course(y,top,archHalf(y));y=top;}
        if(y<y1)course(y,y1,0);
      }
      // Each gable takes a triangular piece from its own end of the vault painting.
      const gable=M.geometry(),hem=-s*depthInside/2;
      M.pushVert(gable,-widthInside/2,hem,0);
      M.pushVert(gable,widthInside/2,hem,0);
      // A narrow fourth corner under the ridge cap keeps a drawable image quad in Canvas 2D.
      M.pushVert(gable,.015,hem+s*(ridge-eave),0);
      M.pushVert(gable,-.015,hem+s*(ridge-eave),0);
      M.face(gable,s>0?[0,1,2,3]:[1,0,3,2],[255,255,255],{emissive:.72});
      gable.castShadow=false;
      Object.defineProperty(gable,"imageSurface",{get:vaultSurface});
      const pane=add(shell,gable,0,eave-s*hem,s*(b+.065));
      pane.rotation.x=s>0?0:Math.PI;
      pane.scale.x=r.w/widthInside;
      const end=s>0?glasswork.entrance:glasswork.hearth;
      const mural=add(shell,s>0?glasswork.exteriorEntrance:end.geometry,0,0,s*(b+BL.pokerTimelineGlass.portrait.faceZ));
      mural.rotation.y=end.rotation.y;
      if(s>0){glasswork.outerPortrait=mural;mural.visible=end.visible;}
      if(lite)mural.depthBias=-GLASS_BIAS;
      if(s<0){
        // The rose belongs to the hearth end alone. Its marble chimney stands
        // in front of the handoff at the same width and height as seen inside.
        const chimney=add(shell,BL.pokerHearth.surround(BL.pokerHearth.crownY,lite),0,0,-b-.1);
        chimney.scale.x=chimney.scale.y=chimney.scale.z=2;chimney.rotation.y=Math.PI;
        // The nave's own rose window (its fog flags are its builder's, poker-cathedral.js).
        const rose=add(shell,C.roseGlass(),0,20.66,-b-2.02);
        rose.rotation.y=Math.PI;rose.scale.x=rose.scale.y=2;
      }else{
        const doorway=add(shell,null,0,0,2*b+.45);doorway.rotation.y=Math.PI;
        add(doorway,BL.pokerLoungeDoor.surround(),0,0,b);
        for(const leaf of entry.leaves)add(doorway,leaf.geometry).position=leaf.position;
      }
      for(const dir of [-1,1]){
        beam([dir*(a+ROOF.hangX),eave,s*(b+ROOF.hangZ)],[0,ridge+.14,s*(b+ROOF.hangZ)],.28,stone);
      }
      for(let j=0;j<=C.bayCount;j++){
        const z=(b+ROOF.hangZ)*(2*j/C.bayCount-1);
        beam([0,ridge+.06,z],[s*(a+ROOF.hangX),eave-.16,z],.13,copper);
      }
    }
    // Local X/Y match the interior vault plan (world X/-Z). Stretch the outer
    // rim to the eaves so the entire painting crosses the ridge exactly once.
    const roof=M.panel({w:widthInside,h:depthInside,tilesX:8,tilesY:8,color:"#ffffff",emissive:.72});
    for(let i=0;i<roof.verts.length;i+=3){
      roof.verts[i+2]=ridge+(eave-.22-ridge)*Math.abs(roof.verts[i])/(widthInside/2);
    }
    roof.castShadow=false;
    Object.defineProperty(roof,"imageSurface",{get:vaultSurface});
    const roofNode=add(shell,roof);roofNode.rotation.x=-Math.PI/2;
    roofNode.scale.x=(r.w+1.1)/widthInside;roofNode.scale.y=(r.d+1.04)/depthInside;
    beam([0,ridge+.23,-b-.57],[0,ridge+.23,b+.57],.49,copper);
    add(shell,pack(M.merge(...parts)));
    return {root,ground,wall,roots};
  };
  // What stands solid round the chapel for a camera on its island, in the world (`r` the chapel's room): `nave`, its
  // walls up to the eave and the roof falling from the ridge over its middle (x = cx) to the eave at the wall line (the
  // eaves' overhang, 27 m up, left out);
  // `boxes`, six numbers a box (x0, y0, z0, x1, y1, z1): each buttress pier's tiers and finial, and the two newels at the
  // parapet's gap; and `isle`, the island's outline (`pokerCrossing.ISLE`: cx, cz, a, b, n), solid under its top (`top`)
  // down to `bottom`, and the parapet round it, from the rim `t` in and from `foot` up to `top + h`, open where |x - gx|
  // is under `gap` on the north side (z > cz). Outside the rim is the void. Made once a page.
  let solidCache=null;
  const solids=r=>{
    if(solidCache)return solidCache;
    const X=BL.pokerCrossing,a=r.w/2,b=r.d/2,eave=r.y+r.h-ROOF.eaveDrop,list=[];
    const push=(x0,y0,z0,x1,y1,z1)=>list.push(Math.min(x0,x1),y0,Math.min(z0,z1),Math.max(x0,x1),y1,Math.max(z0,z1));
    for(const s of [-1,1])for(const pz of PIER.z){
      const wx=r.x+s*a,z=r.z+pz;
      for(const [level,height,w,d] of PIER.tiers){
        const half=(w+PIER.cap)/2,out=PIER.out(d)+(d+PIER.cap)/2;
        push(wx,r.y+level-height/2,z-half,wx+s*out,r.y+level+height/2+.115,z+half);
      }
      push(wx,r.y+18.9,z-.76,wx+s*1.23,r.y+22.22,z+.76);
    }
    // The gap's newels (`parapet`), 0.7 m square to the top of their balls, standing on the rim either side of the gap.
    for(const s of [-1,1])push(X.X+s*X.GAP_HALF,r.y-.1,X.LAND_Z-.6,X.X+s*(X.GAP_HALF+.7),r.y+1.75,X.LAND_Z+.1);
    solidCache=Object.freeze({nave:Object.freeze({x0:r.x-a,x1:r.x+a,z0:r.z-b,z1:r.z+b,y0:r.y-30,
      eave,ridge:eave+ROOF.rise,cx:r.x}),boxes:Float64Array.from(list),
      isle:Object.freeze({cx:I.cx,cz:I.cz,a:I.a,b:I.b,n:I.n,top:r.y,bottom:r.y+BOTTOM,foot:r.y-.1,h:P.h,t:P.t,gx:X.X,gap:X.GAP_HALF})});
    return solidCache;
  };
  // The island's own geometries, unpacked, for the checks (test/run.mjs): the ground, the parapet and the rock.
  const isle=(r,lite)=>({ground:islandTop(r,lite),parapet:parapet(lite),rock:rock(lite)});
  BL.pokerLoungeExterior=Object.freeze({build,gardenSteps,solids,isle,ROOF,PIER});
})();
