// Session authority for the four private poker suites. Only the room calls these methods.
// The caller supplies its authenticated account id and the server clock in milliseconds.
export const SUITE_COUNT=4, HOST_GRACE=60000, DOOR_HOLD=1800;
const LIMIT=32;
const member=(s,id)=>s.occupants.find(p=>p.id===id);
const granted=(s,id)=>s.host===id || s.whitelist.includes(id) || s.invites.some(i=>i.account===id);
const cross=(s,now)=>{s.opened=now;s.revision++;};
export const emptySuite=()=>({generation:0,revision:0,host:0,opened:0,occupants:[],whitelist:[],invites:[]});
export const createSuites=()=>Array.from({length:SUITE_COUNT},emptySuite);
export const summary=(s,index)=>({index,generation:s.generation,revision:s.revision,available:!s.host,opened:s.opened});
export const insideSuite=(s,id)=>!!member(s,id)?.present;
export const suiteAdmin=(s,id)=>id===s.host && insideSuite(s,id);

export function claim(s,id,generation,now) {
  if(s.host || s.generation!==generation)return false;
  s.generation++;s.host=id;s.occupants.push({id,since:now,present:true,until:0});cross(s,now);
  return true;
}

export function enter(s,id,generation,now) {
  if(!s.host || !s.occupants.length || s.generation!==generation || !granted(s,id))return false;
  const p=member(s,id);
  if(p?.present){if(now-s.opened>=1200)cross(s,now);return true;}
  if(!p && s.occupants.length>=LIMIT)return false;
  if(p){p.present=true;p.until=0;}
  else s.occupants.push({id,since:now,present:true,until:0});
  cross(s,now);return true;
}

// A disconnect keeps the seat's existing game deadlines. A voluntary crossing opens the door
// and releases occupancy immediately. Settlement belongs to the table host.
export function depart(s,id,now,disconnected=false) {
  const p=member(s,id);
  if(!p?.present)return false;
  if(disconnected){p.present=false;p.until=now+HOST_GRACE;s.revision++;}
  else {s.occupants.splice(s.occupants.indexOf(p),1);cross(s,now);}
  return true;
}

export function whitelist(s,actor,id,generation) {
  if(!suiteAdmin(s,actor) || generation!==s.generation || !Number.isSafeInteger(id) || id<=0)return false;
  if(s.whitelist.includes(id))return true;
  if(s.whitelist.length>=LIMIT)return false;
  s.whitelist.push(id);return true;
}

// The room gives the host the unguessable link once. Only its SHA-256 digest is kept here.
export function issueInvite(s,actor,generation,digest) {
  if(!suiteAdmin(s,actor) || generation!==s.generation || s.invites.length>=LIMIT || !/^[0-9a-f]{64}$/.test(digest))return false;
  s.invites.push({digest,account:0});return true;
}
export function redeem(s,id,generation,digest) {
  if(!s.host || s.generation!==generation)return false;
  const invite=s.invites.find(i=>i.digest===digest);
  if(!invite || invite.account && invite.account!==id)return false;
  invite.account=id;return true;
}

export function revoke(s,actor,generation,id,digest,now) {
  if(!suiteAdmin(s,actor) || generation!==s.generation)return false;
  if(digest){
    const invite=s.invites.find(i=>i.digest===digest);
    if(!invite)return false;
    s.invites.splice(s.invites.indexOf(invite),1);id=invite.account;
  }else{
    if(!Number.isSafeInteger(id) || id<=0 || id===s.host)return false;
    s.whitelist=s.whitelist.filter(a=>a!==id);s.invites=s.invites.filter(i=>i.account!==id);
  }
  if(id && !granted(s,id)) {
    const p=member(s,id);
    if(p){s.occupants.splice(s.occupants.indexOf(p),1);cross(s,now);}
  }
  return true;
}

// Reclaim only after the table confirms all accepted hands and chip returns settled.
// A restarted room retains the original deadlines and chooses the same successor.
export function reconcile(s,now,settled) {
  if(!s.host)return false;
  const before=s.occupants.length;
  s.occupants=s.occupants.filter(p=>p.present || p.until>now);
  if(member(s,s.host))return s.occupants.length!==before;
  const successor=s.occupants.filter(p=>p.present).sort((a,b)=>a.since-b.since || a.id-b.id)[0];
  if(successor){s.host=successor.id;s.revision++;return true;}
  if(s.occupants.length || !settled)return before!==s.occupants.length;
  const generation=s.generation, revision=s.revision+1;
  Object.assign(s,emptySuite(),{generation,revision});return true;
}


// Account deletion bypasses the reconnect lease. A closing session without a
// successor stays private until the table has finished returning chips.
export function forget(s,id,now,settled) {
  const before=s.occupants.length+s.whitelist.length+s.invites.length;
  s.occupants=s.occupants.filter(p=>p.id!==id);
  s.whitelist=s.whitelist.filter(account=>account!==id);
  s.invites=s.invites.filter(invite=>invite.account!==id);
  if(s.host!==id && before===s.occupants.length+s.whitelist.length+s.invites.length)return;
  if(s.host===id)s.host=-1;
  s.revision++;
  reconcile(s,now,settled);
}

export const privateVenues=Object.freeze(["suite-p1","suite-p2","suite-p3","suite-p4"]);
export const suiteIndex=name=>typeof name==="string" && name.startsWith("poker:")?privateVenues.indexOf(name.split(":")[1]):-1;

export function nextDeadline(s,now) {
  let next=Infinity;
  for(const p of s.occupants)if(!p.present)next=Math.min(next,p.until);
  // A final chip return may be retrying in the table host.
  if(s.host && !s.occupants.length)next=Math.min(next,now+5000);
  return next;
}

export function apply(s,actor,generation,op,arg,now) {
  if(s.generation!==generation)return false;
  switch(op) {
    case "claim":return claim(s,actor,generation,now);
    case "enter":return enter(s,actor,generation,now);
    case "leave":return depart(s,actor,now);
    case "disconnect":return depart(s,actor,now,true);
    case "invite":return issueInvite(s,actor,generation,arg,now);
    case "redeem":return redeem(s,actor,generation,arg);
    case "allow":return whitelist(s,actor,arg,generation);
    case "revoke":return revoke(s,actor,generation,typeof arg==="number"?arg:0,typeof arg==="string"?arg:"",now);
    default:return false;
  }
}

const validLink=value=>typeof value==="string" && /^[A-Za-z0-9_-]{43}$/.test(value);
export function parse(msg) {
  const {op,index,generation,arg}=msg;
  if(!Number.isInteger(index) || index<0 || index>=SUITE_COUNT || !Number.isSafeInteger(generation) || generation<0)return null;
  switch(op) {
    case "enter":case "claim":case "leave":case "invite":return {t:"suite",op,index,generation};
    case "allow":case "revoke":
      if(Number.isSafeInteger(arg) && arg>0 || op==="revoke" && validLink(arg))return {t:"suite",op,index,generation,arg};
      return null;
    case "redeem":return validLink(arg)?{t:"suite",op,index,generation,arg}:null;
    default:return null;
  }
}

export function atDoor(p,index) {
  const x=index%2?6:-18, y=index<2?-7.8:-14.4;
  return Math.abs(p.y-y)<.6 && Math.abs(p.x-x)<2.35 && Math.abs(p.z)<1.85;
}

export function atSuite(p) {
  if(Math.abs(p.z)>=12 || p.x< -35.8 || p.x>23.8 || p.x>=-18 && p.x<=6)return -1;
  const floor=p.y>=-7.9 && p.y< -1.8?0:p.y>=-14.5 && p.y< -8.4?2:-1;
  return floor<0?-1:floor+(p.x>6?1:0);
}
