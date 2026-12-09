// The High Rollers floor is the treasury's own ice slab. All table placements are in hall metres.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,S=BL.scene;
  const gold="#cf9f55",cream="#ffe4a1",green="#154438",brass="#856036",red="#762936",stone="#28393c";
  const places=[];
  for(const kind of ["poker","blackjack"])for(const z of [-47,-60])for(const side of [-1,1]){
    const index=places.length%4, poker=kind==="poker";
    places.push({kind,index,x:-6+side*(poker?6:13.635),z,yaw:side*Math.PI/2,
      name:"hr-"+(poker?"p":"b")+(index+1),label:(poker?"Poker":"Blackjack")+" "+(index+1)});
  }
  const near=(x,z)=>places.find(q=>Math.abs(q.x-x)<3.65 && Math.abs(q.z-z)<4.25);
  const staff=(parent,x,z,yaw)=>{
    const rig=BL.agent.create({groundAt:()=>0,x,z,managed:true,scale:BL.pokerModels.DEALER_SCALE});
    rig.poseManaged(1,x,0,z,yaw,0,false,true);
    if(rig.wear.fitted)rig.wear.outfit("poker");
    S.addChild(parent,rig.root);return rig;
  };
  const build=(root,lite)=>{
    const PM=BL.pokerModels,kit=PM.geometry(),solids=[],parts=[],seats=[],dealers=[];
    const add=(parent,geometry,x=0,y=0,z=0,yaw=0)=>{
      const n=S.createNode({geometry,position:{x,y,z},rotation:{x:0,y:yaw,z:0}});
      S.addChild(parent,n);return n;
    };
    const box=(x,y,z,w,h,d,color,emissive=0)=>parts.push(M.box({w,h,d,color,emissive,offset:{x,y,z}}));
    const block=(x,z,w,d)=>solids.push({x:x+6,z:z+53.25,w,d});
    const deck=add(root,null,0,15.2,0);
    const chips=["#aa4145","#e1bd74","#287664","#e6d9c2"].map(color=>
      M.lathe({segments:8,color,profile:[[.08,0],[.08,lite?.09:.028]]}));
    const blackjack=BL.blackjackFloor.build(places.slice(4),kit,lite);
    for(const q of places){
      const {x,z,yaw,index}=q;
      if(q.kind==="blackjack"){
        const table=blackjack[index];
        table.root.rotation.y=yaw;S.addChild(deck,table.root);
        seats.push(...table.chairs);
        for(const b of BL.blackjackFloor.blocks([{x:0,z:0}]))block(x+Math.sign(yaw)*b.z,z-Math.sign(yaw)*b.x,b.hz,b.hx);
      }else{
        const table=add(deck,null,x,0,z,yaw);
        add(table,kit.base);
        dealers.push(staff(table,0,PM.DEALER_Z,0));
        block(x+Math.sign(yaw)*PM.DEALER_Z,z,.45,.46);
        for(const [mesh,a,b] of [[kit.stone,PM.TOP_A,PM.TOP_B],[kit.rim,4.5*PM.TABLE_K,2.92*PM.TABLE_K],[kit.felt,PM.FELT_A,PM.FELT_B]]){
          const n=add(table,mesh);n.scale.x=a;n.scale.z=b;
        }
        const lamp=add(table,kit.shade,0,0,0);
        lamp.glow=1;
        for(const side of [-1,1]){
          for(let c=0;c<4;c++)for(let level=0;level<(lite?1:3);level++){
            add(table,chips[c],side*(.24+c*.17),PM.FELT_Y+.03*level,.36);
          }
        }
        block(x,z,PM.TABLE_HZ,PM.TABLE_HX);
        for(const s of PM.SEATS){
          seats.push(add(table,kit.chair,s.tuckX,0,s.tuckZ,s.yaw));
          block(x+Math.sign(yaw)*s.tuckZ,z-Math.sign(yaw)*s.tuckX,.36,.36);
        }
      }
      {
        const plate=BL.pokerIce.line((q.kind==="poker"?"P":"B")+(index+1),.065,cream,lite);
        box(x,3.36,z,1.35,.62,.14,green);
        box(x,3.7,z,1.43,.07,.2,gold);
        box(x,3.02,z,1.43,.07,.2,gold);
        add(deck,plate.geometry,x,3.36,z+.09);
        for(const side of [-1,1])box(x+side*.55,2.96,z,.035,.86,.035,brass);
      }
      // A narrow double inlay marks the bay without covering the ice between the chairs.
      for(const side of [-1,1]){
        box(x,.013,z+side*3.98,5.46,.024,.06,gold);
        box(x+side*2.7,.013,z,.06,.024,8,gold);
        box(x,.015,z+side*3.88,5.24,.024,.07,red);
      }
    }
    const rail=(x,z,xx,zz)=>{
      const count=Math.ceil(Math.hypot(xx-x,zz-z)/2.4);
      for(let i=0;i<=count;i++){
        const a=x+(xx-x)*i/count,b=z+(zz-z)*i/count;
        box(a,.52,b,.13,1.04,.13,brass);box(a,.12,b,.24,.24,.24,stone);
        box(a,1.08,b,.18,.13,.18,gold);
        if(i%3===0){
          box(a,1.34,b,.19,.38,.19,cream,.9);box(a,1.57,b,.29,.1,.29,brass);
          box(a,1.67,b,.1,.12,.1,gold);
        }
      }
      for(const y of [.17,.54,1])parts.push(M.beam(x,y,z,xx,y,zz,y===1?.11:.055,y===.54?green:gold));
    };
    rail(-25.85,-69.35,13.85,-69.35);rail(-25.85,-37.15,-18.25,-37.15);rail(-13.75,-37.15,13.85,-37.15);
    for(const x of [-25.85,13.85])rail(x,-69.35,x,-37.15);
    for(const x of [-18.25,-13.75])rail(x,-37.15,x,-34.25);
    box(-16,-.06,-35.625,4.5,.12,2.75,stone);
    for(const dx of [-1.9,-1.7,1.7,1.9])box(-16+dx,.014,-35.625,.065,.024,2.75,gold);
    for(const x of [-20,8]){
      for(const side of [-1,1]){
        const xx=x+side*2.1;
        box(xx,1.82,-66.45,.26,3.64,.26,green);box(xx,.24,-66.45,.48,.48,.48,brass);
        for(const y of [.52,2.85,3.45])box(xx,y,-66.45,.39,.13,.39,gold);
        for(let k=0;k<4;k++)box(xx-side*k*.14,1.9,-66.45+.05*(k%2),.16,2.94,.15,k%2?red:"#972f3e");
      }
      box(x,3.65,-66.45,4.76,.24,.55,green);box(x,3.51,-66.45,4.82,.07,.56,gold);
      box(x,.33,-66.45,3.2,.58,1.24,red);box(x,.86,-66.96,3.2,1.08,.22,red);
      for(let i=-2;i<=2;i++)box(x+i*.63,.66,-66.37,.61,.17,.92,"#a83e4a");
      for(const [w,d,y,c] of [[6.5,3.5,.012,gold],[6.36,3.36,.022,red],[5.9,2.9,.032,"#5a2937"]])box(x,y,-66.45,w,.012,d,c);
      for(let j=-5;j<=5;j++)for(const side of [-1,1]){
        const diamond=M.box({w:.13,h:.018,d:.13,color:gold});
        parts.push(M.moved(M.turnedY(diamond,Math.PI/4),x+j*.52,.046,-66.45+side*1.56));
      }
      for(const side of [-1,1]){
        box(x+side*1.46,.14,-66.03,.16,.26,.16,gold);
        box(x+side*1.49,.78,-66.4,.22,.42,1.09,red);
        box(x+side*1.49,1,-66.4,.23,.045,1.09,gold);
        const xx=x+side*2.79;
        box(xx,.35,-66.45,.21,.65,.21,brass);box(xx,.69,-66.45,.76,.09,.76,gold);
        box(xx,.76,-66.45,.7,.05,.7,green);box(xx,1,-66.45,.16,.43,.16,cream,.87);
      }
      block(x,-66.45,3.2,.65);
    }
    add(deck,BL.pokerMarble.staticMesh(M.merge(...parts)));
    return {deck,seats,solids,blackjack,dealers};
  };
  const lift=(root,add,mesh)=>{
    const {x,z}=BL.pokerVault.LIFT,height=15.2,frame=[],cab=[];
    for(const side of [-1,1]){
      for(const end of [-1,1]){
        const dx=side*2.32,dz=end*2.32;
        frame.push(mesh(.21,19.8,.21,green,dx,9.9,dz),mesh(.08,19.8,.08,gold,dx-side*.11,9.9,dz-end*.11));
        for(const y of [.25,3.75,4.2,15.2,19.4])frame.push(mesh(.37,.19,.37,gold,dx,y,dz));
        for(let y=5;y<15;y+=1.2)frame.push(mesh(.1,.53,.1,cream,dx,y,dz+.11,.72));
      }
      cab.push(mesh(.13,1,4.43,green,side*2.16,.5,0),mesh(.16,.09,4.48,gold,side*2.16,1,0));
      for(let k=-2;k<=2;k++)cab.push(mesh(.09,4.2,.07,brass,side*2.17,2.1,k));
      for(const y of [0,height])for(const end of [-1,1]){
        frame.push(mesh(4.84,.31,.34,green,0,y+4.13,2.3*end),mesh(4.88,.075,.37,gold,0,y+3.95,2.3*end));
      }
    }
    for(const side of [-1,1]){
      for(let i=-2;i<=2;i++)frame.push(mesh(.035,19.76,.035,gold,side*2.44,9.88,2.32+i*.039));
      for(const end of [-1,1]){
        const xx=side*2.31;
        for(let k=0;k<6;k++){
          const y=4.56+1.66*k;
          frame.push(M.beam(xx,y,end*2.23,xx,y+1.66,end*.55,.065,brass),
            M.beam(xx,y,end*.55,xx,y+1.66,end*2.23,.065,gold));
        }
        for(const y of [2.6,17.8])frame.push(mesh(.32,.74,.29,cream,xx,y,end*2.44,.91));
      }
      cab.push(mesh(.15,.7,4.22,"#653d28",side*2.12,.48,0),mesh(.09,.08,4.32,gold,side*1.96,1.14,0));
    }
    for(let k=0;k<4;k++)frame.push(mesh(5.14-.53*k,.21,5.14-.53*k,k%2?brass:gold,0,19.7+k*.21,0));
    for(const y of [0,height]){
      const side=y?-1:1;
      frame.push(mesh(3.2,.46,.18,stone,0,y+3.67,side*2.39));
      const label=BL.pokerIce.line(y?"CASINO":"HIGH ROLLERS",.055,cream,false);
      add(root,label.geometry,x,y+3.67,z+side*2.51).rotation.y=y?Math.PI:0;
    }
    for(const y of [0,4.21])cab.push(mesh(4.5,.12,4.5,stone,0,y-.06,0),mesh(4.53,.04,4.53,gold,0,y-.11,0));
    const car=add(root,M.merge(...cab),x,0,z);
    add(root,M.merge(...frame),x,0,z);
    const glass=mesh(.085,3.1,4.3,"#a2c5c1",0,2.57,0);
    glass.glassOpacity=.26;glass.glassGrazing=.56;glass.castShadow=false;
    for(const side of [-1,1])add(car,glass,side*2.17);
    // A brass pointer follows the car between the two landing marks on both jambs.
    for(const side of [-1,1]){
      add(car,mesh(.32,.23,.21,cream,0,0,0,.94),side*2.31,2.95,2.45);
    }
    const leaves=[];
    for(const end of [-1,1])for(const side of [-1,1]){
      const leaf=add(car,M.merge(mesh(2.21,4.13,.08,green,0,2.07,0),mesh(2.05,3.8,.10,gold,0,2.07,0),
        mesh(1.96,3.69,.12,red,0,2.07,0),mesh(.10,3.5,.14,brass,side*.75,2.07,0)),0,0,end*2.17);
      leaves.push({end,side,leaf});
    }
    const operator=staff(car,1.2,-1,Math.PI/2),usher=staff(root,x,-28.7,0);
    const guards=[staff(root,-6,-48.5,0),staff(root,-6,-61.5,Math.PI)];
    for(const g of guards)g.root.position.y=height;
    add(car,mesh(.42,.75,.61,brass,0,.38,0),1.89,0,-.72);
    const lever=add(car,mesh(.1,.78,.1,gold,0,.39,0),1.9,.78,-.72);
    add(lever,mesh(.25,.25,.25,red,0,.8,0));
    const liftPose=(y,open,boarding=false)=>{
      car.position.y=y;
      for(const d of leaves){
        const gap=d.end>0?y===0:y===height;
        d.leaf.position.x=d.side*(1.11+(gap?open:0)*1.06);
        d.leaf.scale.x=gap?1-open*.94:1;
      }
      usher.root.position.x=x+(boarding?1.75:0);
      lever.rotation.x=y>0 && y<height?.67:-.3;
      operator.root.rotation.y=Math.PI/2+lever.rotation.x*.18;
      operator.parts.armR.rotation.x=-1.36-lever.rotation.x*.38;
      usher.parts.armL.rotation.x=boarding?-1.42:-.16;
      usher.parts.armL.rotation.z=boarding ? .58 : 0;
    };
    liftPose(0,1);
    const disposeStaff=()=>{operator.dispose();usher.dispose();for(const guard of guards)guard.dispose();};
    const showStaff=on=>{operator.root.visible=usher.root.visible=on;};
    return {car,liftPose,guards,showStaff,disposeStaff};
  };
  BL.highRollers={build,lift,near,places};
})();
