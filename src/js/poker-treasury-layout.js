// The public treasury in hall metres. The room and both renderers use the same exhibit reach.
(() => {
  "use strict";
  const BL=globalThis.BL=globalThis.BL || {};
  const bounds=Object.freeze({x0:-26,x1:14,z0:-69.5,z1:-37,ceiling:14.6,deck:15.2});
  const stations=[
    ["Counting machine",-21.5,-49,3.2,2,1.6,"The rollers count a demonstration batch of 21 chips."],
    ["Sorting bench",-14.2,-49,3.4,2,1.2,"The sorter separates chips into three denominations."],
    ["Mechanical ledger",-21.5,-55.2,3.2,1.8,1.5,"Account balance"],
    ["Stamp press",-14.2,-55.2,3.4,2,1.5,"The press stamps a treasury receipt for this demonstration."],
    ["Display safe",9.2,-49,3.4,2,2.5,"Gold bars and coloured chips fill the display safe."],
    ["Inspection desk",1.9,-49,3.4,2,1.2,"A bitcoin divides into 100,000,000 satoshis."],
    ["Genesis exhibit",9.2,-55.2,3.4,2,2.2,"Bitcoin block 0 dates to 3 January 2009. Its coinbase records that day's Times headline."],
    ["Lock demonstration",1.9,-55.2,3.4,2,1.8,"The wheel drives the model's radial locking bolts."]
  ];
  const near=(x,z)=>{
    for(let i=0;i<stations.length;i++){
      const s=stations[i],dx=Math.max(0,Math.abs(x-s[1])-s[3]/2),dz=Math.max(0,Math.abs(z-s[2])-s[4]/2);
      if(dx*dx+dz*dz<1.6*1.6)return i;
    }
    return -1;
  };
  BL.pokerTreasuryLayout=Object.freeze({bounds,stations,near,duration:2000});
})();
