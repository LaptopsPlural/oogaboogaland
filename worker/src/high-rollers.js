import "../../src/js/roller-motion.js";
const M=globalThis.BL.rollerMotion;
const H=M.height,GRACE=15000;
// Admission counts free chips and each sitting's spendable stack once. A pot, wager
// or expected payout is never a stack. Read only the hosts identified by this wallet.
// If a concurrent cash-out changed the wallet, discard the mixed view and read again.
export async function qualifies(env,id){
  const read=()=>env.DB.prepare("SELECT chips, play, revision FROM poker_chips WHERE player_id = ?1").bind(id).first();
  for(let attempt=0;attempt<3;attempt++){
    const row=await read();
    if(!row)return false;
    if(row.chips>=100000)return true;
    const seats=Object.entries(JSON.parse(row.play));
    if(!seats.length)return false;
    const stacks=await Promise.all(seats.map(([name,at])=>{
      const host=env.GAMES.get(env.GAMES.idFromName(name));
      return host.ownedStack(name,id,at.sid);
    }));
    if((await read())?.revision!==row.revision)continue;
    if(stacks.some(n=>!Number.isSafeInteger(n) || n<0))throw new Error("Unsettled sitting");
    return stacks.reduce((sum,n)=>sum+n,row.chips)>=100000;
  }
  throw new Error("Wallet changed during admission");
}
export const fresh=()=>({revision:0,floor:0,trip:null,calls:[],grants:[],chase:[],guardAt:0,
  guards:[{x:-6,z:-48.5,patrol:true},{x:-6,z:-61.5,patrol:true}],catch:null,pane:{broken:false,event:0,repair:0}});
export const deck=p=>p.x>=-26 && p.x<=14 && p.z>=-69.5 && p.z<=-37 && p.y>=H-.35 && p.y<H+2.75;
export const near=(p,floor)=>Math.abs(p.y-floor)<.45 && Math.abs(p.x+16)<3.3 && Math.abs(p.z-(floor?-35.8:-28.4))<2;
export const guest=(s,id)=>s.grants.find(g=>g.id===id);
export const passenger=(s,id)=>s.trip?.riders.find(r=>r.id===id);
export const controlled=(s,id)=>!!passenger(s,id) || s.catch?.id===id;
const remove=(list,id)=>{const i=list.findIndex(p=>p.id===id);if(i>=0)list.splice(i,1);};
const grant=(s,id,now)=>{
  if(!guest(s,id))s.grants.push({id,start:now,visit:s.revision+1});
  remove(s.chase,id);
};
export function visit(s,p,qualified,now){
  if(!deck(p) || controlled(s,p.id) || guest(s,p.id))return;
  if(qualified)grant(s,p.id,now);
  else if(!s.chase.some(a=>a.id===p.id))s.chase.push({id:p.id});
}
export function leave(s,id,now=Date.now()){
  remove(s.grants,id);remove(s.chase,id);
  if(s.trip)remove(s.trip.riders,id);
  if(s.catch?.id===id && now<s.catch.release)s.catch=null;
  s.calls=s.calls.filter(c=>c.id!==id);
}
function start(s,to,now,empty){
  const close=now+(empty?0:M.board),arrive=close+2*M.doors+M.travel;
  s.trip={from:s.floor,to,close,arrive,end:arrive+M.exit,riders:[]};
}
export function request(s,p,floor,qualified,now){
  if(!near(p,floor) || controlled(s,p.id) || p.pokerVoice!=null || p.cabinet || p.j>1)return "Use the lift on foot with a free Ooga.";
  if(!floor && !qualified)return "High Rollers requires 100,000 chips.";
  if(!s.trip && s.floor!==floor){start(s,floor,now,true);return "Lift called. Board when the doors open.";}
  if(!s.trip)start(s,floor?0:H,now,false);
  const trip=s.trip;
  if(trip.from!==floor || now>trip.close-950){
    if(trip.to!==floor && !s.calls.some(c=>c.floor===floor))s.calls.push({floor,id:p.id});
    return "Wait for the lift to empty, then board.";
  }
  if(trip.riders.length>=4)return "The cabin is full.";
  let i=0;
  while(trip.riders.some(r=>r.slot===i))i++;
  trip.riders.push({id:p.id,slot:i,start:now,x:p.x,z:p.z,dx:i%2?.45:-.85,dz:(i<2?-.83:.83)*(floor?-1:1)});
  if(!floor)grant(s,p.id,now);
  remove(s.chase,p.id);
  return "";
}
// Walk the longitudinal aisles between chair banks, changing lanes only in a cross aisle.
// A player beside a chair can be reached from the nearest aisle without crossing the felt.
const lanes=[-23.85,-15.8,-6,3.8,11.85],rows=[-65,-53.5,-40];
function nearest(values,x){
  let best=values[0];
  for(const value of values)if(Math.abs(x-value)<Math.abs(x-best))best=value;
  return best;
}
function route(from,to){
  const start=nearest(lanes,from.x),end=nearest(lanes,to.x),path=[];
  const add=(x,z)=>{
    const last=path.at(-1);
    if(last?last[0]!==x || last[1]!==z:from.x!==x || from.z!==z)path.push([x,z]);
  };
  if(Math.abs(from.z-to.z)<1 && Math.abs(from.z-nearest(rows,from.z))<1.5){
    add(to.x,to.z);return path;
  }
  if(start===end){
    add(start,from.z);add(end,to.z);
  }else{
    const row=nearest(rows,(from.z+to.z)/2);
    if(Math.abs(from.z-row)>1.6)add(start,from.z);
    add(Math.abs(from.z-row)>1.6?start:from.x,row);
    if(Math.abs(to.z-row)>1.6){add(end,row);add(end,to.z);}
    else add(to.x,row);
  }
  add(to.x,to.z);return path;
}
function carryPath(p){
  const path=route(p,{x:-6,z:-39});
  path.push([4.1,-39]);
  return path;
}
function capture(s,p,index,now){
  const path=carryPath(p);
  let length=0,x=p.x,z=p.z;
  for(const [xx,zz] of path){length+=Math.hypot(xx-x,zz-z);x=xx;z=zz;}
  const release=now+1700+Math.ceil(length*250);
  // Faceted surface at x=4.1, between the ridge and the first full-detail join.
  const radius=(23.9**2+6.1**2)/12.2,paneY=16-4.1*Math.tan(Math.asin(11/radius)/4);
  const impact=release+Math.round(1000*Math.sqrt(2*(H+2.3+3-paneY)/9.81)+1000*Math.sqrt(6/9.81));
  const land=impact+Math.round(1000*Math.sqrt(2*paneY/9.81));
  s.catch={id:p.id,event:s.revision+1,guard:index,start:now,x:p.x,z:p.z,path,release,impact,paneY,land,end:land+3900};
  remove(s.chase,p.id);
}
function pursue(s,players,now){
  const step=Math.min(.6,Math.max(0,now-s.guardAt)*.0038);
  s.guardAt=now;
  for(const [index,g] of s.guards.entries()){
    if(s.catch?.guard===index)continue;
    let target=null,distance=Infinity;
    for(const a of s.chase){
      const p=players.get(a.id);
      if(!p || p.held || !deck(p) || p.cabinet || p.pokerVoice!=null || controlled(s,p.id))continue;
      const d=Math.hypot(g.x-p.x,M.patrol(g,index,now)-p.z);
      if(d<distance){distance=d;target=p;}
    }
    if(target && g.patrol){g.z=M.patrol(g,index,now);g.patrol=false;}
    g.target=target?.id || 0;
    if(!target)continue;
    if(distance<=1.08 && target.y<=H+1.25 && !s.catch){
      capture(s,target,index,now);continue;
    }
    let remaining=step;
    if(distance<1.08)continue;
    for(const [x,z] of route(g,target)){
      const length=Math.hypot(x-g.x,z-g.z);
      if(length>remaining){
        g.x+=(x-g.x)*remaining/length;g.z+=(z-g.z)*remaining/length;break;
      }
      g.x=x;g.z=z;remaining-=length;
    }
  }
}
export function advance(s,players,now){
  const trip=s.trip;
  if(trip && now>=trip.end){
    s.floor=trip.to;s.trip=null;
    for(const r of trip.riders){
      const p=players.get(r.id);
      if(p)M.rider(trip,r,now,p);
      if(!s.floor || !p)leave(s,r.id);
    }
    const call=s.calls.shift();
    if(call && call.floor!==s.floor && players.has(call.id))start(s,call.floor,now,true);
  }
  for(let i=s.chase.length-1;i>=0;i--){
    const p=players.get(s.chase[i].id);
    if(!p || p.held || !p.body || p.zone!=="emberden" || !deck(p))s.chase.splice(i,1);
  }
  if(s.chase.length)pursue(s,players,now);
  else for(const g of s.guards)g.target=0;
  const a=s.catch;
  if(a && now>=a.release){
    const guard=s.guards[a.guard];
    guard.x=3.6;guard.z=-39;guard.target=0;
  }
  if(a && now>=a.impact && !a.hit){
    if(!s.pane.broken)s.pane.event=a.event;
    s.pane.broken=true;s.pane.repair=a.impact+12000;a.hit=true;
  }
  if(a && now>=a.end){
    const p=players.get(a.id);
    if(p)M.caught(a,now,p);
    s.catch=null;
  }
  if(s.pane.broken && now>=s.pane.repair){
    const occupied=Array.from(players.values()).some(p=>p.zone==="emberden" && Math.abs(p.x-4.1)<1.8 && Math.abs(p.z+27)<1.8 && p.y>13 && p.y<18);
    if(occupied)s.pane.repair=now+1000;
    else s.pane.broken=false;
  }
  for(const g of s.grants.slice())if(g.until && g.until<=now && !controlled(s,g.id))leave(s,g.id);
}
export function disconnect(s,id,now){
  if(passenger(s,id) && now<s.trip.close){leave(s,id,now);return;}
  if(s.catch?.id===id && now<s.catch.release)s.catch=null;
  s.calls=s.calls.filter(c=>c.id!==id);
  const g=guest(s,id);
  if(g)g.until=now+GRACE;
  remove(s.chase,id);
}
export function delay(s,now){
  let due=Infinity;
  if(s.trip)due=Math.min(due,s.trip.end);
  if(s.chase.length)due=Math.min(due,now+125);
  if(s.catch)due=Math.min(due,s.catch.hit?s.catch.end:s.catch.impact);
  if(s.pane.broken)due=Math.min(due,s.pane.repair);
  for(const g of s.grants)if(g.until && !controlled(s,g.id))due=Math.min(due,g.until);
  return Math.max(1,due-now);
}
