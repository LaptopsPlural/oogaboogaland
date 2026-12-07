// Cabinet at the Whitepaper Bar and the joinery and cipher table behind it.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene;
  const brass = "#bd894d", copper = "#dd975c";
  const ink = "#28201f";
  const box = (x,y,z,w,h,d,color,emissive=0) => M.box({w,h,d,color,emissive,offset:{x,y,z}});
  const mark = (x,y,z,h) => M.moved(BL.factoryModels.smoothBitcoin(h,.024,copper,.55),x,y,z);
  const wallTiles=M.scopedMap();
  const wallTile=(left,bottom,right,top)=>{
    const key=[left,bottom,right,top].join(":");
    if(wallTiles.has(key))return wallTiles.get(key);
    const g=M.geometry();
    const corners=[[left,bottom],[right,bottom],[right,top],[left,top]];
    M.face(g,corners.map(([x,y])=>M.pushVert(g,x,y,0)),[255,255,253],{emissive:.38});
    g.castShadow=false;
    if(typeof CanvasRenderingContext2D!=="undefined")g.imageSurface=BL.pokerDamaskMap.marble();
    else g.faces[0].color=BL.math.hexToRgb("#fafaf7");
    wallTiles.set(key,g);return g;
  };
  const interior = (lite,w,d) => {
    const parts=[], a=w/2, wallZ=-d/2;
    for(const side of [-1,1]){
      for(const y of [.15,1.34])parts.push(box(side*(a-.19),y,0,.14,.075,d-.24,"#f3f2ed",.25));

    }
    // Staggered firebricks, a coal bed and a low grate inset into the marble surround.
    const bricks=["#54413a","#655146","#59453d","#5f4b40"];
    for(let row=0;row<12;row++)for(let i=0;i<(row%2?8:7);i++){
      const left=Math.max(-1.66,-1.66+(i-(row%2)*.5)*.475);
      const right=Math.min(1.66,-1.66+(i+1-(row%2)*.5)*.475);
      parts.push(box((left+right)/2,.43+row*.217,wallZ+.76,right-left-.014,.205,.065,bricks[(i+row*3)%4],.22));
    }
    parts.push(box(0,1.48,wallZ+.67,3.42,2.64,.09,"#443731",.12));
    parts.push(box(0,.35,wallZ+1,3.15,.14,.85,ink));
    for(let i=-4;i<=4;i++)parts.push(M.beam(i*.32,.37,wallZ+1.40,i*.32,.61,wallZ+.81,.042,brass));
    return M.merge(...parts);
  };
  const passCard = () => M.merge(box(0,0,0,.44,.29,.045,copper,.44),box(0,0,.025,.38,.232,.01,"#624232",.38),
    mark(0,0,.053,.17),...[-1,1].map(s=>box(s*.165,0,.039,.018,.16,.01,brass,.5)));
  BL.pokerSpeakeasy=Object.freeze({interior,wallTile,passCard});
})();
