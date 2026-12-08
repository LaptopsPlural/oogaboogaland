// The two dry Ember Den stair cores meet one gallery below the vault. Coordinates are hall metres.
(() => {
  "use strict";
  const BL=window.BL, M=BL.models, S=BL.scene;
  const half=1.30, tread=.32, bronze="#a07b4f", stone="#304e50", rim="#b99865";
  const cores=[], floors=[];
  const deck=(x0,x1,z0,z1,y)=>{
    const p={x0,x1,z0,z1,y};floors.push(p);return p;
  };
  const gallery=deck(-40.9,28.9,-40,-37,-3.2);
  for(const east of [false,true]){
    const x=east?27.6:-39.6, outer=east?31:-43;
    const innerEdge=east?20.8:-32.8, low=Math.min(x,outer)-half,high=Math.max(x,outer)+half;
    const top=deck(x-half,x+half,-27.5,-24.9,.04);
    const connector=deck(x-half,x+half,-37,-35.9,-3.2);
    const landings=[deck(low,high,-35.9,-33.2,-3.2),deck(low,high,-29.04,-26.44,-5.5),
      deck(Math.min(low,innerEdge),Math.max(high,innerEdge),-35.9,-33.2,-7.8),deck(low,high,-27.44,-24.84,-11.1),
      deck(Math.min(x-half,innerEdge),Math.max(x+half,innerEdge),-35.9,-33.2,-14.4)];
    const flights=[];
    for(const [cx,z,y,end,n] of [[x,-27.5,.04,-3.2,18],[outer,-33.2,-3.2,-5.5,13],
      [x,-29.04,-5.5,-7.8,13],[outer,-33.2,-7.8,-11.1,18],[x,-27.44,-11.1,-14.4,18]]){
      const dir=cx===x?-1:1, zz=z+dir*tread*n;
      const p={x0:cx-half,x1:cx+half,z0:Math.min(z,zz),z1:Math.max(z,zz),y,start:z,dir,n,rise:(end-y)/n};
      floors.push(p);flights.push(p);
    }
    cores.push({x,outer,top,connector,landings,flights});
  }
  // The wet face of each core stands 20 cm beyond the clear stair and landing edges.
  const shells=cores.map(c=>Object.freeze({x0:Math.min(c.x,c.outer)-half-.2,x1:Math.max(c.x,c.outer)+half+.2,z0:-36,z1:-24.84}));
  Object.freeze(shells);
  const level=(p,z)=>p.n?p.y+p.rise*Math.min(p.n,Math.max(1,Math.ceil((z-p.start)*p.dir/tread))):p.y;
  const heightAt=(x,z,feet)=>{
    if(z< -40 || z> -24.84 || x< -44.3 || x>32.3)return -Infinity;
    let best=-Infinity;
    for(let i=0;i<floors.length;i++){
      const p=floors[i];
      if(x<p.x0 || x>p.x1 || z<p.z0 || z>p.z1)continue;
      const y=level(p,z);
      if(y<=feet+.32 && y>=feet-.42 && y>best)best=y;
    }
    return best;
  };
  const galleryRoof=gallery.y+2.7;
  const ceilingAt=(x,z,feet)=>{
    if(feet>=galleryRoof || z<gallery.z0 || z>shells[0].z0)return Infinity;
    if(z<=gallery.z1 && x>=gallery.x0 && x<=gallery.x1)return galleryRoof;
    for(const core of cores){
      const link=core.connector;
      if(z>=link.z0 && x>=link.x0 && x<=link.x1)return galleryRoof;
    }
    return Infinity;
  };
  const inMouth=(x,z,r)=>z>=-27.5-r && z<=-24.9+r &&
    (Math.abs(x-cores[0].x)<=half+r || Math.abs(x-cores[1].x)<=half+r);
  const cutout=(x,z,r)=>z> -35.9-r && z< -27.5+r &&
    (Math.abs(x-cores[0].x)<half+r || Math.abs(x-cores[1].x)<half+r);
  // Ask for support under the body on both sides. At the top pad its inner edge joins the terrace.
  const supported=(x,z,y)=>heightAt(x,z,y)!==-Infinity || y>-.28 && inMouth(x,z,.65) && !cutout(x,z,0);
  const clear=(ax,az,bx,bz,y,r)=>{
    const dist=Math.hypot(bx-ax,bz-az),steps=Math.max(1,Math.ceil(dist/.16));
    for(let i=1;i<=steps;i++){
      const x=ax+(bx-ax)*i/steps,z=az+(bz-az)*i/steps;
      const h=heightAt(x,z,y);
      if(h===-Infinity || !supported(x-r,z,h) || !supported(x+r,z,h) || !supported(x,z-r,h) || !supported(x,z+r,h))return false;
      y=h;
    }
    return true;
  };
  const build=()=>{
    const root=S.createNode();
    const box=(parts,x0,x1,z0,z1,base,top,color)=>parts.push(M.box({w:x1-x0,h:top-base,d:z1-z0,color,emissive:.28,
      offset:{x:(x0+x1)/2,y:(base+top)/2,z:(z0+z1)/2}}));
    const install=(parts,glass=false)=>{
      const mesh=BL.pokerMarble.staticMesh(M.merge(...parts));mesh.castShadow=false;
      if(glass){mesh.glassOpacity=.19;mesh.glassGrazing=.24;}
      const node=S.createNode({geometry:mesh});node.glow=1;S.addChild(root,node);
    };
    const glass=[];
    for(const [index,core] of cores.entries()){
      const parts=[];
      for(const p of [core.top,core.connector,...core.landings])box(parts,p.x0,p.x1,p.z0,p.z1,p.y-.16,p.y,stone);
      for(const p of core.flights){
        for(let i=1;i<=p.n;i++){
          const a=p.start+p.dir*tread*(i-1),b=p.start+p.dir*tread*i,y=p.y+i*p.rise;
          box(parts,p.x0,p.x1,Math.min(a,b),Math.max(a,b),y-.23,y,stone);
          box(parts,p.x0,p.x1,Math.min(a,a+p.dir*.036),Math.max(a,a+p.dir*.036),y-.04,y+.002,rim);
        }
        for(const x of [p.x0-.034,p.x1+.034]){
          parts.push(M.beam(x,p.y+1.05,p.start,x,p.y+p.rise*p.n+1.05,p.start+p.dir*p.n*tread,.07,bronze,.28));
          for(let i=0;i<=p.n;i+=3){
            const z=p.start+p.dir*i*tread,y=p.y+i*p.rise;
            parts.push(M.beam(x,y,z,x,y+1.05,z,.065,bronze,.28));
          }
        }
      }
      const shell=shells[index],bottom=core.landings[4].y-.18,top=.08;
      // Frames and panes share their opening extents. The inner face admits each basement
      // landing and the rear face opens into the dry gallery connector.
      const pane=(x0,x1,z0,z1,y0,y1)=>{
        if(x0>=x1 || z0>=z1 || y0>=y1)return;
        box(glass,x0,x1,z0,z1,y0,y1,"#7bada6");
        box(parts,x0,x1,z0,z1,y0,y0+.055,bronze);
        box(parts,x0,x1,z0,z1,y1-.055,y1,bronze);
      };
      const inner=index?shell.x0:shell.x1,outer=index?shell.x1:shell.x0;
      pane(outer-.025,outer+.025,shell.z0,shell.z1,bottom,top);
      pane(shell.x0,shell.x1,shell.z1-.025,shell.z1+.025,bottom,top);
      pane(inner-.025,inner+.025,core.landings[0].z1,shell.z1,bottom,top);
      let base=bottom;
      for(const landing of [core.landings[4],core.landings[2]]){
        pane(inner-.025,inner+.025,shell.z0,landing.z1,base,landing.y);
        base=landing.y+2.7;
      }
      pane(inner-.025,inner+.025,shell.z0,core.landings[0].z1,base,top);
      const link=core.connector;
      pane(shell.x0,link.x0,shell.z0-.025,shell.z0+.025,bottom,top);
      pane(link.x1,shell.x1,shell.z0-.025,shell.z0+.025,bottom,top);
      pane(link.x0,link.x1,shell.z0-.025,shell.z0+.025,bottom,link.y);
      pane(link.x0,link.x1,shell.z0-.025,shell.z0+.025,galleryRoof,top);
      for(const x of [link.x0,link.x1])pane(x-.025,x+.025,link.z0,shell.z0,link.y,galleryRoof);
      box(parts,link.x0,link.x1,link.z0,shell.z0,galleryRoof,galleryRoof+.10,stone);
      for(const x of [shell.x0,shell.x1])for(let z=shell.z0;z<=shell.z1;z+=2.68){
        if(x===inner && z<=core.landings[0].z1)continue;
        box(parts,x-.045,x+.045,z-.045,z+.045,bottom,top,bronze);
      }
      box(parts,shell.x0,shell.x1,shell.z0,shell.z1,bottom-.12,bottom,stone);
      install(parts);
    }
    const p=gallery, frame=[];
    box(frame,p.x0,p.x1,p.z0,p.z1,p.y-.18,p.y,stone);
    box(frame,p.x0,p.x1,p.z0,p.z1,galleryRoof,galleryRoof+.14,stone);
    const wall=(x0,x1,z)=>{
      box(glass,x0,x1,z-.025,z+.025,p.y,-.5,"#7bada6");
      for(let x=x0;x<x1;x+=3.8)box(frame,x,x+.065,z-.05,z+.05,p.y,-.5,bronze);
      box(frame,x0,x1,z-.05,z+.05,p.y+.96,p.y+1.03,rim);
    };
    wall(p.x0,p.x1,p.z0);wall(cores[0].connector.x1,cores[1].connector.x0,p.z1);
    for(const x of [p.x0,p.x1])box(glass,x-.025,x+.025,p.z0,p.z1,p.y,-.5,"#7bada6");
    install(frame);install(glass,true);return root;
  };
  BL.pokerVaultStairs=Object.freeze({heightAt,ceilingAt,clear,inMouth,cutout,shells,build});
})();
