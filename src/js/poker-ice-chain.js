// The Genesis Vault's four-link exhibit. Only a parent-linked header advances the display.
// The first four mainnet blocks also provide an inspectable historical exhibit without a feed.
(() => {
  "use strict";
  const BL=window.BL, M=BL.models, S=BL.scene;
  const ARCHIVE=[
    {"id":"0000000082b5015589a3fdf2d4baff403e6f0be035a5d9742c1cae6295464449","height":3,"parent":"000000006a625f06636b8bb6ac7b960a8d03705d1ace08b1a19da3fdcc99ddbd","time":1231470173,"txCount":1},
    {"id":"000000006a625f06636b8bb6ac7b960a8d03705d1ace08b1a19da3fdcc99ddbd","height":2,"parent":"00000000839a8e6886ab5951d76f411475428afc90947ee320161bbf18eb6048","time":1231469744,"txCount":1},
    {"id":"00000000839a8e6886ab5951d76f411475428afc90947ee320161bbf18eb6048","height":1,"parent":"000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f","time":1231469665,"txCount":1},
    {"id":"000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f","height":0,"parent":null,"time":1231006505,"txCount":1}
  ];
  const BLUE="#7ab5c6", GOLD="#efba60", INK="#20383d", RIME="#d4f5f4";
  const add=(root,geometry,x=0,y=0,z=0)=>{
    const n=S.createNode({geometry,position:{x,y,z}}); S.addChild(root,n); return n;
  };
  const box=(w,h,d,color,emissive=0)=>M.box({w,h,d,color,emissive});
  const bevel=(w,h,d,b,color,emissive)=>M.bevelBox({w,h,d,bevel:b,color,emissive});
  const cut=(text,cell,color)=>{
    const g=BL.pokerIce.line(text,cell,color,true).geometry;
    for(let i=2;i<g.verts.length;i+=3)g.verts[i]*=.10;
    return g;
  };
  const etch=(root,text,cell,x,y,z,color)=>{
    const n=add(root,cut(text,cell,color),x,y,z); n.rotation.x=-Math.PI/2; return n;
  };
  const body=M.cached(()=>bevel(.73,.46,.72,.065,BLUE,.55));
  const linkTrim=M.cached(()=>M.merge(
    M.moved(box(.033,.012,.68,GOLD,.88),-.269,.232,0),
    M.moved(bevel(.56,.011,.19,.005,INK,.35),.025,.232,0)));
  const glass=M.cached(()=>{
    const g=bevel(.39,.32,.29,.036,"#a0d3d8",.45);
    g.glassOpacity=.18; g.glassGrazing=.26; g.castShadow=false; return g;
  });
  const xAt=k=>1.25+.16*Math.sin(.85*k), zAt=k=>-30.02-.75*k;
  const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  const pose=(n,k)=>{
    n.position.x=xAt(k); n.position.z=zAt(k);
    n.rotation.y=-Math.atan(.16*.85*Math.cos(.85*k)/.75);
  };
  const suffix=hash=>hash.slice(-6).toUpperCase();
  const link=root=>{
    const node=add(root,body(),0,-.74);
    // Copper vein and dark inset put the lettering above the mineral facets.
    add(node,linkTrim());
    const height=add(node,null,.025,.241), own=add(node,null,0,.236,.25), parent=add(node,null,0,.236,-.25);
    for(const n of [height,own,parent])n.rotation.x=-Math.PI/2;
    return {node,own,parent,header:null,set(b){
      node.visible=!!b;
      if(!b || this.header?.id===b.id)return;
      this.header=b;
      height.geometry=cut(String(b.height),.0145,RIME);
      own.geometry=cut(suffix(b.id),.012,INK);
      parent.geometry=b.parent ? cut(suffix(b.parent),.012,INK) : null;
    }};
  };
  const build=root=>{
    const rail=add(root,null), sockets=[];
    // Each socket keeps its original pick surface. Repeated fittings share one draw mesh.
    const seat=bevel(.88,.085,.76,.032,"#273e44",.30);
    const fittings=M.merge(M.moved(box(.022,.025,.73,"#bb9258",.56),-.41,.05,0),
      M.moved(box(.022,.025,.73,"#bb9258",.56),.41,.05,0),M.moved(box(.038,.32,.59,"#35505b",.3),0,-.18,0));
    for(let k=-1;k<4;k++){
      const base=add(rail,seat,0,-1.008);
      pose(base,k);
      add(base,fittings);
      if(k===-1)for(const end of [-1,1])add(base,box(.80,.021,.024,GOLD,.54),0,.05,end*.358);
      sockets.push(base);
    }
    const links=Array.from({length:4},()=>link(rail));
    const crystals=[bevel(.67,.018,.033,.007,RIME,.76)];
    for(let i=0;i<9;i++){
      const x=-.29+i*.072,sgn=i%2?1:-1;
      const dz=sgn*(.049+.014*(i%3));
      crystals.push(M.beam(x,0,0,x+.045,.002,dz,.009,RIME),M.beam(x+.019,0,dz*.45,x+.050,0,dz*.51,.006,RIME));
    }
    const seam=add(rail,M.merge(...crystals));
    const marks=[-1,1].map(()=>add(rail,box(.34,.009,.026,GOLD,.95)));
    const streak=add(rail,box(.034,.012,.63,GOLD,1.0));
    const stateLabel=etch(rail,"REPLAY",.016,xAt(-1),-.945,zAt(-1),GOLD);
    const replayMark=cut("REPLAY",.018,GOLD), liveMark=cut("NEW BLOCK",.018,GOLD);
    const status=add(rail,null,.12,-.82,-30.22);status.rotation.x=-Math.PI/2;
    let headers=ARCHIVE, source=null, mode="archive", age=Infinity, sounded=false;
    const bind=()=>links.forEach((l,i)=>l.set(headers[i]));
    const start=kind=>{mode=kind;age=0;sounded=false;};
    const replay=()=>{if(mode==="live" && age<3.4)return false;start("replay");return true;};
    const update=(dt,calm,cue)=>{
      const rows=BL.chain.snapshot.headers;
      if(rows?.length && rows!==source){
        const old=headers[0], changed=rows[0].id!==old.id;
        const join=source && changed && BL.chain.snapshot.headerArrival && rows[0].parent===old.id &&
          Date.now()-BL.chain.snapshot.headerSeenAt<15000 && !document.hidden;
        source=rows;headers=rows;bind();
        if(join)start("live");
        else if(changed){age=Infinity;mode="tip";}
      }
      age+=dt;
      const active=age<3.4, glide=smooth(age/1.75), advance=smooth((age-2.40)/1.0);
      for(let i=0;i<links.length;i++) {
        const l=links[i]; if(!l.node.visible)continue;
        const k=active ? (i===0 ? -1-(1-glide)*.96+advance : i-1+advance) : i;
        pose(l.node,k);
        // A missing predecessor has no matching joint to illuminate.
        l.own.glow=l.parent.glow=1;
      }
      const joining=active && headers[1] && headers[0].parent===headers[1].id;
      if(joining)links[1].own.glow=links[0].parent.glow=1+.9*glide;
      for(let i=0;i<2;i++){
        const mark=marks[i],n=links[i].node,edge=i===0 ? -.193 : .193;
        mark.visible=!!joining && age>.82 && age<2.95;
        if(mark.visible){mark.rotation.y=n.rotation.y;mark.position.x=n.position.x+Math.sin(n.rotation.y)*edge;
          mark.position.z=n.position.z+Math.cos(n.rotation.y)*edge;mark.position.y=-.50;mark.scale.x=smooth((age-.82)/.65);}
      }
      seam.visible=!!joining && age>=1.60 || !active && !!headers[1];
      const k=active ? -.5+advance : .5;
      pose(seam,k); seam.position.y=-.497;
      seam.scale.x=joining && !calm ? .05+.95*smooth((age-1.60)/.70) : 1;
      streak.visible=!!joining && age>=1.75;
      if(streak.visible){pose(streak,-1+advance);streak.position.x-=.26;streak.position.y=-.497;streak.scale.z=smooth((age-1.75)/.64);}
      stateLabel.visible=!active;
      status.visible=active;status.geometry=mode==="live"?liveMark:replayMark;
      if(age>=1.75 && !sounded && mode!=="tip" && mode!=="archive"){sounded=true;if(cue)cue();}
      if(!active)mode=source?"tip":"archive";
    };
    bind();update(0,true);
    return {links,socket:sockets[0],replay,update,get headers(){return headers;},get mode(){return mode;},
      get historical(){return !source;}};
  };
  // The arrival faces the specimen and its separate offline signing case. Both respond to inspection.
  const exhibit=(room,solids)=>{
    const station=add(room,null,1.75,0,1.30);
    add(station,bevel(1.84,.75,.83,.055,INK,.31),0,.377);
    solids.push({x:1.75,z:1.30,w:.92,d:.415});
    const specimen=add(station,body(),-.45,.983);
    const stamp=add(specimen,null,0,.237);stamp.rotation.x=-Math.PI/2;
    add(station,M.beam(-.45,.02,.42,-.45,.02,1.56,.022,GOLD));
    add(station,M.beam(-.45,.02,1.56,-1.75,.02,3.73,.022,GOLD));
    add(station,box(.025,.744,.021,GOLD,.83),-.45,.379,.422);
    // The conductor stops at the specimen. A dry gap separates the signing-only device.
    add(station,box(.036,.012,.80,GOLD,.83),-.45,.757);
    const device=add(station,bevel(.35,.12,.245,.03,"#344956",.36),.48,.84);
    add(device,box(.16,.012,.072,"#b1dec5",.7),-.037,.066,-.022);
    add(device,box(.032,.014,.032,GOLD,.55),.104,.067,.042);
    const signer=add(station,glass(),.48,.90);
    etch(station,"OFFLINE",.012,.48,.758,.257,RIME);
    let last="";
    return {specimen,signer,update(b){
      if(last===b.id)return;
      last=b.id;stamp.geometry=cut(String(b.height),.017,INK);
    }};
  };
  const record=(headers,historical,signer)=>{
    const canvas=document.createElement("canvas");canvas.width=800;canvas.height=360;
    const c=canvas.getContext("2d");
    const print=(s,y,size,color)=>{c.fillStyle=color;c.font=size+"px monospace";c.fillText(s,28,y);};
    const board={title:signer?"Cold Storage signer":"Genesis Vault record",count:signer?1:Math.min(4,headers.length),
      index:0,version:0,canvas,
      get caption(){return signer?"Signing-only wallet":(historical?"Historical mainnet block ":"Mainnet block ")+headers[this.index].height;},
      get note(){return signer?"Signing keys stay offline.":headers[this.index].id;},
      go(i){
        this.index=Math.max(0,Math.min(this.count-1,Math.round(i)));
        const b=headers[this.index];
        c.fillStyle="#17292e";c.fillRect(0,0,800,360);
        print(signer?"OFFLINE SIGNER":"BLOCK "+b.height,58,34,"#eabe78");
        const date=new Date(b.time*1000).toISOString().replace("T"," ").slice(0,19)+" UTC";
        const lines=signer ? ["Private keys stay on the offline device.","An unsigned transaction can cross the air gap.","Its signature can return for broadcast.","Receiving and confirming a payment need no signature","from the receiving wallet."] :
          [date,b.txCount.toLocaleString("en-US")+" transaction"+(b.txCount===1?"":"s"),"BLOCK HASH",b.id.slice(0,32),b.id.slice(32)];
        lines.forEach((s,j)=>print(s,106+j*43,21,j===2&&!signer?"#eabe78":"#d9eeef"));
        this.version++;
      }};
    board.go(0);return board;
  };
  BL.pokerIceChain=Object.freeze({build,exhibit,record});
})();
