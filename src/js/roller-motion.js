// Time-parametric cabin and recovery poses. Only the room creates trips and encounters.
(() => {
  "use strict";
  const BL=globalThis.BL=globalThis.BL || {};
  const height=15.2,board=3000,doors=1000,travel=5500,exit=1300;
  const clamp=t=>Math.max(0,Math.min(1,t));
  const ease=t=>{t=clamp(t);return t*t*(3-2*t);};
  const mix=(a,b,t)=>a+(b-a)*t;
  // Idle patrols use the shared clock. The room samples the same path once when pursuit starts.
  const patrol=(guard,index,now)=>guard.z+(guard.patrol ? .82*Math.sin(now/2200+index*Math.PI):0);
  const cabin=(trip,now,out)=>{
    const moving=now-trip.close-doors,progress=ease(moving/travel);
    out.y=mix(trip.from,trip.to,progress);
    out.open=1-ease((now-trip.close)/doors)+ease((moving-travel)/doors);
    out.phase=now<trip.close?"boarding":moving<0?"closing":moving<travel?"travel":moving<travel+doors?"opening":"exiting";
    return out;
  };
  const rider=(trip,p,now,out)=>{
    const walk=ease((now-p.start)/900),leave=ease((now-trip.arrive)/exit);
    const x=-16+p.dx,z=-32+p.dz;
    out.x=mix(mix(p.x,x,walk),x,leave);
    out.z=mix(mix(p.z,z,walk),trip.to?-38.5:-27.5,leave);
    out.y=mix(trip.from,trip.to,ease((now-trip.close-doors)/travel));
    out.tilt=0;
  };
  const caught=(a,now,out)=>{
    const t=now-a.start,lift=ease(t/350);
    out.x=a.x;out.z=a.z;out.y=height+lift*1.8;out.tilt=lift*Math.PI;
    if(now<a.release){
      let remaining=Math.max(0,t-1150)*.004;
      for(const [x,z] of a.path){
        const length=Math.hypot(x-out.x,z-out.z);
        if(length>remaining){out.x=mix(out.x,x,remaining/length);out.z=mix(out.z,z,remaining/length);break;}
        out.x=x;out.z=z;remaining-=length;
      }
      out.y+=.5*ease((now-a.release+550)/550);
    }else if(now<a.impact){
      const u=clamp((now-a.release)/(a.impact-a.release));
      out.x=4.1;out.z=mix(-39,-27,u);
      out.y=mix(height+2.3,a.paneY,u)+12*u*(1-u);
      out.tilt=Math.PI*(1+u);
    }else{
      const u=clamp((now-a.impact)/(a.land-a.impact)),rise=ease((now-a.land-3000)/900);
      out.x=mix(4.1,4.5,u);out.z=mix(-27,-26,u);
      out.y=a.paneY*(1-u*(.35+.65*u));
      out.tilt=Math.PI*.5*ease(u)*(1-rise);
    }
  };
  BL.rollerMotion={height,board,doors,travel,exit,patrol,cabin,rider,caught};
})();
