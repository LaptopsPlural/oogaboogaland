// The west lantern walk. The V5 stations and island-bridge junction share one cross section for the slab, rails and walking surface.
(() => {
  "use strict";
  const BL = window.BL;
  const half = 1.75, railY = 1.05, exitX = -40.05;
  // x, floor y, z and the offset to the left edge per metre. At a corner the offset meets both straight edges.
  const crossing=BL.pokerCrossing, joinZ=-104.9, joinX=crossing.X-crossing.HALF;
  const stations = [[-38.4,.04,-21,0,1],[-47,.4,-21,-1,1],[-47,.4,-45,-1,-1],[-30.5,.4,-45,-1,-1],[-30.5,.4,joinZ,-1,-1],[joinX,crossing.DECK_Y,joinZ,0,-1]];
  const at = (s, offset) => [s[0]+offset*s[3],s[1],s[2]+offset*s[4]];
  const surface = [], rails = [];
  const strips = [-half,-1.61,-1.56,-1.45,0,1.45,1.56,1.61,half];
  const colors = ["#d6bd92","#d7aa63","#813f39","#36574d","#36574d","#813f39","#d7aa63","#d6bd92"];
  const point = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
  for (let i=1;i<stations.length;i++) {
    const start=stations[i-1], end=stations[i];
    for (let j=1;j<strips.length;j++) {
      const a=at(start,strips[j-1]), b=at(start,strips[j]), c=at(end,strips[j]), d=at(end,strips[j-1]);
      surface.push([a,b,c,colors[j-1],i],[a,c,d,colors[j-1],i]);
    }
    for (const side of [-1,1]) {
      let a=at(start,side*(half-.10));
      const b=at(end,side*(half-.10));
      if (i===1) a=point(a,b,(exitX-a[0])/(b[0]-a[0]));
      rails.push({a,b,leg:i,x:(a[0]+b[0])/2,z:(a[2]+b[2])/2,hx:Math.abs(b[0]-a[0])/2+.10,hz:Math.abs(b[2]-a[2])/2+.10});
    }
  }
  // Only the first and last runs slope. Use the actual triangulated top at the mitres.
  const walkFaces=[];
  for(let i=1;i<stations.length;i++){
    const a=at(stations[i-1],-half), b=at(stations[i-1],half), c=at(stations[i],half), d=at(stations[i],-half);
    // Use the same narrow strips as the rendered ramp where its mitred end skews the grade.
    const faces=surface.filter(row=>row[4]===i);
    walkFaces.push({x0:Math.min(a[0],b[0],c[0],d[0]),x1:Math.max(a[0],b[0],c[0],d[0]),
      z0:Math.min(a[2],b[2],c[2],d[2]),z1:Math.max(a[2],b[2],c[2],d[2]),faces});
  }
  const heightAt = (x,z) => {
    for(const leg of walkFaces){
      if(x<leg.x0 || x>leg.x1 || z<leg.z0 || z>leg.z1)continue;
      for(const tri of leg.faces){
        const a=tri[0],b=tri[1],c=tri[2];
        const bx=b[0]-a[0], bz=b[2]-a[2], cx=c[0]-a[0], cz=c[2]-a[2], det=bx*cz-bz*cx;
        const u=((x-a[0])*cz-(z-a[2])*cx)/det, v=(bx*(z-a[2])-bz*(x-a[0]))/det;
        if(u>=-1e-8 && v>=-1e-8 && u+v<=1+1e-8)return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
      }
    }
    return -Infinity;
  };
  const railsClear = (ax,az,bx,bz,r) => {
    for (let i=0;i<rails.length;i++) if (BL.pokerModels.crosses(ax,az,bx,bz,r,rails[i])) return false;
    return true;
  };
  const build = lamp => {
    const M=BL.models,S=BL.scene,root=S.createNode();
    const lantern=lamp(0,0,0);
    for(let k=0;k<lantern.verts.length;k+=3){lantern.verts[k]*=.5;lantern.verts[k+2]*=.5;}
    for(let leg=1;leg<stations.length;leg++){
      const slab=M.geometry(), parts=[slab];
      for(const [a,b,c,color,i] of surface) if(i===leg){
        const ids=[a,b,c].map(p=>M.pushVert(slab,...p));
        if((b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])<0) ids.reverse();
        M.face(slab,ids,BL.math.hexToRgb(color),{emissive:.21});
      }
      const underside=[at(stations[leg-1],-half),at(stations[leg-1],half),at(stations[leg],half),at(stations[leg],-half)];
      M.face(slab,underside.map(p=>M.pushVert(slab,p[0],p[1]-.24,p[2])),BL.math.hexToRgb("#453a34"));
      for(const side of [-1,1]){
        const a=at(stations[leg-1],side*half), b=at(stations[leg],side*half);
        const edge=[a,b,[b[0],b[1]-.24,b[2]],[a[0],a[1]-.24,a[2]]];
        if(side<0) edge.reverse();
        M.face(slab,edge.map(p=>M.pushVert(slab,...p)),BL.math.hexToRgb("#c7ac87"));
        for(const [drop,width,color] of [[.06,.055,"#efc579"],[.23,.08,"#83562f"]])
          parts.push(M.beam(a[0],a[1]-drop,a[2],b[0],b[1]-drop,b[2],width,color,.25));
      }
      for(const rail of rails) if(rail.leg===leg){
        const {a,b}=rail,n=Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/2.5);
        const dx=(b[0]-a[0])/n,dz=(b[2]-a[2])/n;
        // A single merged bronze roundel per bay, with the diamond picked out in gold.
        for(let i=0;i<n;i++){
          const [x,y,z]=point(a,b,(i+.5)/n);
          const vertex=(angle,r)=>[x+dx*r*Math.cos(angle),y+.61+.32*Math.sin(angle),z+dz*r*Math.cos(angle)];
          for(const count of [8,4]){
            const r=count===8?.18:.14;
            for(let k=0;k<count;k++){
              parts.push(M.beam(...vertex(k*2*Math.PI/count,r),...vertex((k+1)*2*Math.PI/count,r),
                count===8?.047:.035,count===8?"#815332":"#ebb864",.31));
            }
          }
        }
        for(const y of [.16,railY-.035]) parts.push(M.beam(a[0],a[1]+y,a[2],b[0],b[1]+y,b[2],.07,"#98724a",.24));
        for(let i=0;i<=n;i++){
          if(leg>1 && i===0)continue;
          const [x,y,z]=point(a,b,i/n);
          parts.push(M.beam(x,y,z,x,y+railY,z,.12,"#af8952",.25));
          parts.push(M.box({w:.19,h:.21,d:.19,color:"#64422f",offset:{x,y:y+.105,z},emissive:.24}));
          parts.push(M.box({w:.19,h:.06,d:.19,color:"#eabb66",offset:{x,y:y+.22,z},emissive:.33}));
          if(i%2===0 || i===n){
            parts.push(M.moved(M.merge(lantern),x,y+railY,z));
          }
        }
      }
      const geometry=BL.pokerMarble.staticMesh(M.merge(...parts));
      geometry.castShadow=false;
      const node=S.createNode({geometry});node.glow=1;S.addChild(root,node);
    }
    return root;
  };
  BL.pokerPromenade=Object.freeze({heightAt,railsClear,build,joinX,joinZ,exitX,exitZ:stations[0][2],half});
})();
