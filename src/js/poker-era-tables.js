// Poker eras: each table's felt, rail leather and sign, and its theme piece on the small side table beside the sign,
// off the felt and clear of every seat's zone, the board, the pot, the burn pile and the dealer's deck.
(() => {
  "use strict";
  const BL=window.BL, M=BL.models, tau=Math.PI*2;
  const gold="#ce9b50", ink="#1b3030", ivory="#ffdfa0", copper="#926044";
  const box=(x,y,z,w,h,d,color,emissive=0)=>M.box({w,h,d,color,emissive,offset:{x,y,z}});
  const disc=(x,y,z,r,h,color,n=16,emissive=.18)=>M.moved(M.lathe({segments:n,profile:[[0,0],[r,0],[r,h],[0,h]],color,emissive}),x,y,z);
  const polygon=(g,points,color,emissive=.1)=>M.face(g,points.map(p=>M.pushVert(g,...p)),BL.math.hexToRgb(color),{emissive});
  const text=(value,cell,x,y,z,color=ivory,emissive=.88,depth=.08)=>{
    const g=BL.poolModels.carve(value,{ joined:true,cell,color,emissive}).geometry;
    if(depth!==.08)for(let i=2;i<g.verts.length;i+=3)g.verts[i]*=depth/.08;
    if(value.includes(".") && !BL.hubModels.SIGN_GLYPHS["."]){
      const dot=box(8*cell+.5*cell,-4*cell,.16,cell,cell,.08,ivory,.88);
      const joined=M.merge(g,dot);
      return centerText(joined,x,y,z);
    }
    return centerText(g,x,y,z);
  };
  const centerText=(g,x,y,z)=>{
    const b=BL.scene.boundsOf(g);
    return M.moved(g,x-b.center[0],y-b.center[1],z-b.min[2]);
  };
  // By table index; the count is BL.pokerRules.TABLES. LIGHTNING is pokerModels.LIGHTNING, MT. GOX the high roller's.
  const names=["SATOSHI","RUNNING BITCOIN","LIGHTNING","PROOF OF WORK","PIZZA DAY","THE HALVING","TWENTY ONE MILLION","MT. GOX"];
  const LIGHTNING=2, WORK=3, HALVING=5, TWENTY_ONE=6;
  // The nameplates lifted just over seated heads; the approved three (Satoshi, Pizza Day, Mt. Gox) keep their height.
  const LIFTED=new Set([1,2,3,5,6]);
  const sign=index=>{
    const name=names[index], cell=Math.min(.049,1.64/BL.poolModels.carveCells(name));
    // Lift the new nameplates just over seated heads, retaining the approved three signs at their original height.
    const lift=LIFTED.has(index) ? .54 : 0,feet=[];
    const p=[],front=[text("TABLE "+(index+1),.039,0,1.49,.081),text(name,cell,0,1.22,.081)];
    for(const x of [-.68,.68]){
      feet.push(disc(x,0,0,.17,.055,gold,10),box(x,.54+lift/2,0,.057,1.02+lift,.057,copper));
      if(lift)feet.push(disc(x,1.43,0,.06,.072,gold,8));
    }
    p.push(box(0,1.37,0,1.91,.65,.14,gold),box(0,1.37,0,1.85,.585,.155,ink));
    for(const z of [-.08,.08])p.push(box(0,1.365,z,1.66,.012,.012,gold,.34));
    if(index===HALVING)p.push(M.moved(splitSun(.234),0,1.77,0));
    else if(index===LIGHTNING){
      p.push(M.beam(-.28,1.71,0,.05,1.89,0,.044,blue,.65),M.beam(.05,1.89,0,-.02,1.76,0,.044,blue,.65),M.beam(-.02,1.76,0,.30,1.89,0,.044,blue,.65));
    }else if(index===TWENTY_ONE){
      const seal=M.turnedX(disc(0,0,0,.199,.048,gold,21,.47),Math.PI/2);
      p.push(M.moved(seal,0,1.78,-.024),text("21",.036,0,1.78,.03));
    }else for(let i=-3;i<=3;i++)p.push(box(i*.085,1.70,0,.055,.31-Math.abs(i)*.055,.07,gold,.2));
    const face=M.merge(...front);
    p.push(face,M.turnedY(M.merge(face),Math.PI));
    return M.merge(...feet,M.moved(M.merge(...p),0,lift,0));
  };
  const mint="#91e3bc", blue="#70cfff", amber="#ffb34c", enamel="#151e25";
  // A built piece moved onto its side table in place: its point (ox, oy, oz) to the table top's middle, scaled by k.
  const onStand=(g,ox,oy,oz,k)=>{
    const v=g.verts;
    for(let i=0;i<v.length;i+=3){v[i]=(v[i]-ox)*k;v[i+1]=(v[i+1]-oy)*k;v[i+2]=(v[i+2]-oz)*k;}
    return g;
  };
  const terminal=()=>{
    const parts=[box(0,.032,0,.43,.064,.30,"#423a32"),box(0,.092,-.035,.34,.11,.22,"#ae8863"),
      box(0,.23,-.02,.45,.27,.23,"#ccb898"),box(0,.23,.104,.367,.211,.025,enamel),
      box(0,.23,.120,.322,.166,.012,"#3d2a19",.32)];
    for(let i=0;i<3;i++)parts.push(box(-.049,.277-.035*i,.131,.166-i*.026,.012,.009,amber,.91));
    parts.push(box(.054,.207,.131,.031,.012,.009,amber,.96));
    for(let row=0;row<3;row++)for(let col=0;col<8;col++)
      parts.push(box((col-3.5)*.042,.075,.096+row*.038,.031,.017,.026,"#e2c69a"));
    return M.merge(...parts);
  };
  const crystal=(r,h,color,light="#dbfaff",shade="#4191c8")=>{
    const g=M.geometry();
    for(let i=0;i<6;i++){
      const a=i*tau/6,b=(i+1)*tau/6;
      const l=[r*Math.cos(a),h*.68,r*Math.sin(a)],q=[r*Math.cos(b),h*.68,r*Math.sin(b)];
      polygon(g,[[0,h,0],q,l],i%3===0?light:color,.8);
      polygon(g,[l,q,[0,0,0]],i%2?shade:color,.45);
    }
    return g;
  };
  const hashWheel=()=>{
    const drum=M.turnedZ(disc(0,-.075,0,.18,.15,enamel,16),Math.PI/2),p=[drum];
    // Two hexadecimal odometer drums share one axle. Each face is lettered at its tangent.
    for(let k=0;k<16;k++){
      const face=text("0123456789ABCDEF"[k],.0135,0,0,.181,"#f7c578",.37,.004);
      p.push(M.turnedX(face,k*tau/16));
    }
    return M.merge(...p);
  };
  const splitSun=(r)=>{
    const g=M.geometry();
    for(const side of [-1,1]){
      const start=side===1?-Math.PI/2:Math.PI/2;
      for(let i=0;i<16;i++){
        const a=start+i*Math.PI/16,b=start+(i+1)*Math.PI/16;
        const x=side*.055*r;
        const at=t=>[x+r*Math.cos(t),r*Math.sin(t),0];
        const triangle=[[x,0,.028],at(a),at(b)];
        polygon(g,triangle,side===1?(i%4?"#ffce6d":"#ffde97"):(i%4?"#986247":"#bc8861"),side===1?.67:.33);
        polygon(g,[...triangle].reverse(),side===1?amber:copper,.48);
      }
    }
    return g;
  };
  // Each era's theme piece, built about the middle of its side table's top (pokerModels.STAND_Y up, the top 0.9 by 0.55),
  // facing +z, the way the side table faces: out from its poker table toward the aisle. Each was the era's object on the
  // table, and is the same object here, moved and scaled to its side table; the rail bands and felt marks it came with
  // are gone with it, so nothing of an era lies on the felt.
  // Satoshi: the genesis block's "0" on a gold plaque, on a short brass post.
  const satoshi=()=>onStand(M.merge(disc(0,0,0,.13,.03,gold,16),box(0,.1,0,.035,.15,.035,gold),
    box(0,.25,0,.43,.16,.06,gold),box(0,.25,.04,.395,.131,.027,ink),text("0",.021,0,.25,.06)),0,0,0,1.35);
  // Running Bitcoin: the terminal that ran it, its screen lit.
  const runningBitcoin=()=>onStand(terminal(),0,0,0,1.25);
  // Lightning: two crystal posts joined by a silver conductor that loops forward across the top, forks off it; the spark
  // runs along it (`instruments`).
  const ARC=.24;
  const lightning=()=>{
    const p=[];
    for(const x of [-ARC,ARC])p.push(disc(x,0,0,.12,.042,"#586879"),disc(x,.041,0,.088,.026,blue,12,.66),M.moved(crystal(.1,.26,blue),x,.062,0));
    for(let i=0;i<12;i++){
      const a=Math.PI*i/12,b=Math.PI*(i+1)/12,at=(t,r)=>[r*Math.cos(t),.02,r*Math.sin(t)];
      p.push(M.beam(...at(a,ARC),...at(b,ARC),.02,blue,.57));
      if(i%3===1){const fork=at(a+.09,ARC*.8),tip=at(a+.2,ARC*.68);p.push(M.beam(...at(a,ARC),...fork,.014,"#99b5d1",.4),M.beam(...fork,...tip,.016,"#bdeaff",.6),disc(...tip,.016,.006,blue,8,.73));}
    }
    return M.merge(...p);
  };
  // Proof of Work: the hashing machine, its fan and its two hexadecimal wheels (`instruments` turns them).
  const workX=-1.08, workZ=-1.17, wheelX=workX+.24, axleY=1.095, WORK_Y=.886, WORK_K=.78;
  const proofOfWork=()=>{
    const p=[box(workX,.931,workZ,.94,.09,.39,"#614d44"),box(workX,.985,workZ,.89,.085,.34,enamel),
      box(workX-.17,axleY,workZ+.054,.44,.23,.205,"#a4754e"),box(workX-.17,axleY,workZ+.16,.414,.207,.018,"#111b1b"),
      text("000",.029,workX-.17,axleY,workZ+.171,"#f4b759",.44,.006)];
    for(const side of [-1,1])p.push(box(workX+side*.431,1.055,workZ,.06,.20,.36,copper));
    for(let k=0;k<11;k++)p.push(box(workX-.38+k*.073,1.14,workZ-.105,.026,.31,.17,k%2?copper:"#c18855"));
    for(const y of [axleY-.118,axleY+.118])
      p.push(box(wheelX,y,workZ+.19,.38,.058,.19,"#73503c"),box(wheelX,y,workZ+.29,.40,.022,.013,gold));
    // The wheel guard faces the aisle at an angle; the spokes and the motor cooling fins read in silhouette.
    const fan=[M.torus(.168,.026,"#be8050",.26,20,6),disc(0,-.027,0,.057,.068,gold,12)];
    for(let k=0;k<6;k++){
      const a=tau*k/6;fan.push(M.beam(0,0,0,.157*Math.cos(a),0,.157*Math.sin(a),.024,copper,.31));
    }
    p.push(M.moved(M.turnedY(M.turnedX(M.merge(...fan),Math.PI/2),-.55),workX-.50,1.105,workZ+.13));
    return onStand(M.merge(...p),workX+.1,WORK_Y,workZ,WORK_K);
  };
  // Pizza Day: eight separated slices on a peel, its handle along the table top.
  const pizza=()=>{
    const p=[],g=M.geometry(),x=0,z=0,y=.052,r=.42;
    p.push(disc(x,y-.052,z,r+.055,.035,gold,32),box(x-.38,y-.032,z,.44,.028,.088,gold));
    for(let i=0;i<8;i++){
      const a=i*tau/8+.024,b=(i+1)*tau/8-.024,m=(a+b)/2;
      const point=(ang,rad,h)=>[x+rad*Math.cos(ang),y+h,z+rad*Math.sin(ang)];
      polygon(g,[point(m,.029,0),point(b,r,0),point(m,r,0),point(a,r,0)],"#d99738",.30);
      polygon(g,[point(a,r-.062,.009),point(b,r-.062,.009),point(b,r,.009),point(m,r,.009),point(a,r,.009)],"#bd6e30");
      for(const [angle,rad,size] of [[m,.25,.045],[a+.18,.33,.035]]){
        const [px,py,pz]=point(angle,rad,.009);p.push(disc(px,py,pz,size,.012,"#a63c28",8,.30));
      }
    }
    return onStand(M.merge(g,...p),-.07,0,0,.55);
  };
  // The Halving: the split sun on its post, in its halo of rays.
  const halving=()=>{
    const p=[];
    p.push(disc(0,0,0,.26,.064,copper),box(0,.163,0,.062,.22,.06,gold),M.moved(splitSun(.243),0,.393,0));
    p.push(M.moved(M.turnedX(M.torus(.286,.013,gold,.45,32,6),Math.PI/2),0,.393,-.018));
    for(let j=0;j<16;j++){
      const a=j*Math.PI/15,dx=Math.cos(a),dy=Math.sin(a),r=j%3===0?.362:.324;
      p.push(M.beam(.272*dx,.393+.272*dy,-.018,r*dx,.393+r*dy,-.018,.015,gold,.36));
    }
    return onStand(M.merge(...p),0,0,0,.85);
  };
  // Twenty One Million: an assay balance in black lacquer with two hanging gold pans, in an oval of twenty-one set gems,
  // the last of them gold.
  const twentyOne=()=>{
    const p=[];
    p.push(disc(0,0,0,.18,.055,enamel),disc(0,.05,0,.12,.029,gold),box(0,.28,0,.046,.43,.046,gold),
      M.beam(-.29,.45,0,.29,.51,0,.032,gold));
    for(const s of [-1,1]){
      const xx=s*.25, yy=.48+s*.026;
      for(let k=0;k<3;k++){const a=k*tau/3;p.push(M.beam(xx,yy,0,xx+.1*Math.cos(a),yy-.20,.1*Math.sin(a),.009,gold));}
      p.push(disc(xx,yy-.22,0,.113,.024,"#e5b266",12,.4));
    }
    for(let i=0;i<21;i++){
      const a=(i+1)*tau/21-Math.PI/2,x=.37*Math.cos(a),z=.2*Math.sin(a),last=i===20;
      const setting=box(0,.011,0,last?.12:.08,.022,.064,last?gold:"#9b7556");
      const gem=M.bevelBox({w:last?.098:.063,h:last?.036:.02,d:.046,bevel:.008,color:last?"#f8b538":"#f6e6cb",emissive:last?.72:.52,offset:{x:0,y:.029,z:0}});
      p.push(M.moved(M.turnedY(M.merge(setting,gem),Math.atan2(-.2*Math.cos(a),-.37*Math.sin(a))),x,0,z));
    }
    return M.merge(...p);
  };
  // Mt. Gox: a split slate tablet standing on a gold foot, its two halves slipped along the fault and bridged by brass dogs.
  const mtGox=()=>{
    const p=[box(0,.025,0,.62,.05,.2,gold),box(0,.06,0,.58,.02,.17,"#171719")];
    // The two halves either side of a slanting fault, the right one slipped 3 cm down it; a dark crack zigzags down the
    // fault on each face.
    p.push(M.prism([[-.28,.07],[-.03,.07],[.02,.6],[-.28,.6]],.09,"#37413c",.1),M.prism([[-.006,.07],[.28,.07],[.28,.57],[.044,.57]],.09,"#41403a",.1));
    const crack=[[-.03,.07],[-.008,.2],[-.018,.3],[.006,.42],[-.002,.5],[.02,.6]];
    for(const z of [-.047,.047])for(let i=1;i<crack.length;i++)p.push(M.beam(crack[i-1][0],crack[i-1][1],z,crack[i][0],crack[i][1],z,.013,"#171719"));
    for(const y of [.22,.44])for(const z of [-.052,.052])p.push(box(0,y,z,.13,.026,.012,gold,.2),disc(-.05,y-.006,z+Math.sign(z)*.006,.012,.012,copper,6),disc(.05,y-.006,z+Math.sign(z)*.006,.012,.012,copper,6));
    return M.merge(...p);
  };
  const PIECES=[satoshi,runningBitcoin,lightning,proofOfWork,pizza,halving,twentyOne,mtGox];
  const piece=index=>PIECES[index]();
  // Satoshi's empty founder's chair, beside his table rather than on it, at (cx, cz) in the table's frame: a fan crest,
  // a medal and a reading light.
  const founder=(chair,cx,cz)=>{
    const p=[];
    const arm=[chair,box(0,.93,-.29,.79,.85,.12,"#3d2b23"),box(0,.94,-.21,.69,.74,.10,"#33262a")];
    for(const x of [-.39,.39])arm.push(box(x,.65,0,.10,.09,.65,gold));
    const medal=M.turnedX(disc(0,0,0,.255,.022,gold,24),Math.PI/2);
    arm.push(M.moved(medal,0,.98,-.155),text("B",.065,0,.98,-.13),box(-.035,.98,-.137,.014,.43,.015,gold),box(.043,.98,-.137,.014,.43,.015,gold));
    for(let k=-3;k<=3;k++)arm.push(box(k*.10,1.34,-.28,.084,.19-.033*Math.abs(k),.10,gold));
    p.push(disc(cx,.005,cz,.78,.11,"#382a26",24),disc(cx,.108,cz,.78,.025,gold,24),M.moved(M.turnedY(M.merge(...arm),.4),cx,.14,cz));
    p.push(box(cx-.83,.58,cz,.055,1.16,.055,gold),disc(cx-.83,.02,cz,.20,.06,gold),disc(cx-.83,1.14,cz,.22,.12,"#ffdd95",12,.82));
    return M.merge(...p);
  };
  // Moving parts belong to this visit's nodes, on each table's piece (pokerModels' `piece` node, at the side table's
  // top). Only their geometry is shared. Lightning's spark runs the conductor's loop; the hash wheels tick over.
  const instruments=(tables,kit)=>{
    const add=(i,g,x,y,z,k)=>{
      const n=BL.scene.createNode({geometry:g,position:{x,y,z}});n.scale.x=n.scale.y=n.scale.z=k;BL.scene.addChild(tables[i].piece,n);return n;
    };
    const spark=add(LIGHTNING,kit.spark,-ARC,.03,0,1);
    const wheel=dx=>add(WORK,kit.wheel,(wheelX+dx-workX-.1)*WORK_K,(axleY-WORK_Y)*WORK_K,.075*WORK_K,WORK_K);
    const wheels=[wheel(-.082),wheel(.082)];
    return (elapsed,calm)=>{
      const phase=elapsed%4.8/2.4;
      spark.visible=!calm && phase<1;
      if(spark.visible){
        const angle=Math.PI*(1-phase);
        spark.position.x=ARC*Math.cos(angle);spark.position.z=ARC*Math.sin(angle);
        spark.glow=.8+Math.sin(phase*Math.PI)*.65;
      }
      const tick=calm?0:elapsed/1.4,step=Math.floor(tick),f=Math.min(1,(tick-step)*5);
      wheels[1].rotation.x=-(step+f*f*(3-2*f))*tau/16;
      wheels[0].rotation.x=-(Math.floor(step/16)+(step%16===15?f*f*(3-2*f):0))*tau/16;
    };
  };
  const instrumentKit=()=>({spark:crystal(.038,.065,"#e8ffff"),wheel:hashWheel()});
  BL.pokerEraTables=Object.freeze({names,LIGHTNING,sign,piece,founder,instruments,instrumentKit});
})();
