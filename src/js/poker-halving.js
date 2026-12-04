// The waterfront halving dial and the coin shower over a winning table.
(() => {
  "use strict";
  const BL=window.BL, M=BL.models, S=BL.scene;
  const x=BL.pokerGlazing.columnX(-1,0)+.72, z=0;
  const gold="#deae65", ivory="#f8e6be";
  const part=(parent,geometry,x=0,y=0,z=0)=>{
    const n=S.createNode({geometry,position:{x,y,z}}); S.addChild(parent,n); return n;
  };
  const dial=M.cached(()=>{
    const parts=[M.box({w:2.75,h:1.85,d:.11,color:"#563931"}),
      BL.pokerClub.word("NEXT HALVING",.043,0,.69,.07),
      M.moved(M.turnedX(M.torus(.39,.025,gold,.53,30,5),Math.PI/2),0,-.30,.08)];
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6, dx=Math.sin(a), dy=Math.cos(a);
      parts.push(M.beam(.29*dx,-.30+.29*dy,.10,.34*dx,-.30+.34*dy,.10,.016,gold));
    }
    return M.merge(...parts);
  });
  const build=(root,lite)=>{
    const mount=part(root,dial(),x,5.5,z); mount.rotation.y=Math.PI/2;
    const needle=part(mount,M.beam(0,-.065,0,0,.28,0,.024,ivory),0,-.30,.13);
    const counter=BL.pokerClub.line(mount,0,.34,2.45,19,.09);
    const coin=M.lathe({profile:[[0,0],[.088,0],[.094,.009],[.094,.024],[.085,.032],[0,.032]],segments:lite?8:14,color:gold,emissive:.77});
    const shower=part(root,null), coins=Array.from({length:lite?7:17},()=>part(shower,coin));
    let age=3, shownHeight=-1, highWater=0, party=0;
    shower.visible=false;
    const award = (table, places = BL.pokerModels.TABLES) => {
      const t=places[table];shower.position.x=t.x;shower.position.z=t.z;age=0;
    };
    const update=(dt,time,calm,snap,now)=>{
      const height=snap.heightAt>0 && now-snap.heightAt<150000 ? snap.height : 0;
      if(height!==shownHeight){
        needle.visible=height>0;
        if(height)needle.rotation.z=-2*Math.PI*(height%210000)/210000;
        counter(height ? (210000-height%210000)+" BLOCKS" : "AWAITING TIP");
        if(shownHeight>0 && highWater>0 && Math.floor(height/210000)>Math.floor(highWater/210000))party=12;
        highWater=Math.max(highWater,height);shownHeight=height;
      }
      party=Math.max(0,party-dt);
      age+=dt;
      if(party>0 && age>=2.1){
        shower.position.x=x;shower.position.z=z;age=0;
      }
      shower.visible=!calm && age<2.1;
      if(shower.visible) for(let i=0;i<coins.length;i++){
        const u=Math.max(0,Math.min(1,(age-(i%5)*.09)/1.68)), a=i*2.39996;
        const n=coins[i]; n.visible=u>0 && u<1;
        n.position.x=Math.cos(a)*u*1.32;n.position.z=Math.sin(a)*u*.84;
        n.position.y=1.23+3.8*u*(1-u)+u*.06;n.rotation.x=a+u*8;n.rotation.z=u*2.8;
      }
      return party/12;
    };
    return {mount,update,award};
  };
  BL.pokerHalving=Object.freeze({x,z,build});
})();
