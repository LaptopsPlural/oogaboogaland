// A round seen from the rail. Only public cards enter the presentation queue.
(() => {
  "use strict";
  const BL = window.BL, S = BL.scene, PM = BL.pokerModels, D = BL.pokerDeal, T = BL.pokerRules.DEAL;
  const feltShuffle = BL.models.cached(() => D.buildShuffleTable(BL.blackjackFloor.FELT_Y + .001));
  const beat = T.TAKE + T.BEAT_HOLE;
  const create = (root, agent, dealerZ, seats) => {
    const offset = dealerZ - PM.DEALER_Z, back = PM.card(null);
    const packets = Array.from({ length: 3 }, () => D.stack(root, back));
    const discards = D.stack(root, back);
    discards.position.x = -.46; discards.position.y = .805; discards.position.z = -.47;
    const wanted = new Float64Array(6), hands = new Float64Array(6), pupils = D.dealerEyes(agent);
    const shuffleClock = new Float64Array([0,1]);
    const sampleShuffle = D.bindShuffle(feltShuffle(), packets, wanted, shuffleClock, 0, 1);
    const sourceX = D.DECK.x, sourceZ = D.DECK.z + offset;
    const lanes = Array.from({ length: 1 + seats.length * 2 }, () => []);
    const events = [], spare = [], signals = [];
    const headPitch = agent.parts.head.rotation.x;
    let lastSignal = -1, ack = null, ackUntil = 0;
    const acknowledge = sign => { ack = sign; ackUntil = time + 1.4; changed++; };
    let time = 0, next = 0, end = 0, shuffleAt = -Infinity, shuffled = -1, riffle = -1;
    let part = -1, cueRound = -1, cueSeat = -1, cuePart = -1, cueAt = -Infinity, still = false;
    let round = -1, turn = -1, packet = 52, changed = 0, cards = 0, riffles = 0;
    let discarded = 0, resting = false, waiting = false;
    const chipSlides = [];
    agent.chest.rotation.x = D.LEAN;
    const home = () => {
      const deck = packets[0]; deck.visible = true;
      packets[1].visible = packets[2].visible = false;
      deck.position.x = sourceX; deck.position.y = D.DECK.y; deck.position.z = sourceZ;
      deck.rotation.x = deck.rotation.y = deck.rotation.z = 0; D.stackHeight(deck, packet * D.PER);
      wanted[0] = D.GRIP.x; wanted[1] = D.GRIP.y; wanted[2] = D.GRIP.z + offset;
      wanted[3] = D.REST_R.x; wanted[4] = D.REST_R.y; wanted[5] = D.REST_R.z + offset;
    };
    home(); hands.set(wanted);
    const aim = () => { D.aim(agent, "armL", hands, 0); D.aim(agent, "armR", hands, 3); };
    aim();
    const acquire = () => {
      let n = spare.pop();
      if (!n) { n = S.createNode(); S.addChild(root, n); }
      n.visible = false; n.shown = undefined; n.face = null; return n;
    };
    const release = n => { n.visible = false; spare.push(n); };
    const clear = snap => {
      const gatherAt = Math.max(time, end);
      if (snap) {
        for (const e of events) if (e.kind === "collect") release(e.n);
        events.length = 0; next = end = time; shuffleAt = -Infinity; shuffled = -1; discarded = 0; discards.visible = false;
      }
      let gathered = 0;
      for (const lane of lanes) {
        for (const n of lane) {
          if (snap) release(n);
          else schedule("collect", n, discards.position.x, .81 + D.PER * gathered++, discards.position.z, 0, null, gatherAt + gathered * .012, .46);
        }
        lane.length = 0;
      }
      if (gathered) next = end;
    };
    // Keep destinations on the event. Later snapshots can arrive while earlier cards are still in flight.
    const schedule = (kind, n, x, y, z, yaw, face, start, duration) => {
      events.push({ kind, n, x, y, z, yaw, face, start, duration, began: false });
      end = Math.max(end, start + duration);
    };
    const sync = (s, snap) => {
      turn = s.phase === "players" ? s.turn : -1; part = s.part; still = snap === "calm";
      if (turn !== cueSeat || part !== cuePart || round !== s.round) cueAt = -Infinity;
      resting = false; waiting = !snap && s.phase === "bets" && !s.due;
      const opening = round !== s.round, immediate = snap || round < 0 || s.round < round;
      if (immediate || opening || s.phase === "bets" && lanes[0].length) {
        clear(immediate); packet = 52;
      }
      if (s.phase === "bets" && shuffled !== s.round && !snap && (!immediate || s.due)) {
        shuffleAt = Math.max(time, end); shuffled = s.round; riffle = -1;
        next = end = shuffleAt + D.SH_TIME;
      }
      if (immediate || opening) {
        signals.length = 0; agent.parts.head.rotation.x = headPitch;
        if (opening || !s.signal || s.signal.seq < lastSignal) { lastSignal = -1; ack = null; }
      }
      const sign = s.signal;
      if (sign && sign.seq > lastSignal) {
        lastSignal = sign.seq;
        if (immediate && !opening && snap === "calm") acknowledge(sign);
        if (!immediate && !opening && s.phase !== "bets") {
          const start = Math.max(time, end);
          signals.push({ seat: sign.seat, action: sign.action, start, seen:false });
          next = end = start + BL.blackjackRules.SIGNAL_MS / 1000;
        }
      }
      round = s.round;
      const place = (id, k, value, split) => {
        const lane = lanes[id], j = (id - 1) >> 1, seat = seats[j];
        const yaw = id ? seat.yaw + Math.PI : 0, spacing = split ? .065 : .088;
        const dx = Math.min(k, 10) * spacing - .09 + (split ? ((id - 1) % 2 - .5) * .56 : 0);
        const x = (id ? seat.cardX : 0) + Math.cos(yaw) * dx;
        const z = (id ? seat.cardZ : -.38) - Math.sin(yaw) * dx, y = .808 + k * .008;
        let n = lane[k], fresh = !n;
        if (fresh) lane[k] = n = acquire();
        const moved = !fresh && (n.tx !== x || n.tz !== z || n.ty !== y);
        const reveal = !fresh && n.face !== value;
        n.scale.x = n.scale.z = PM.CARD_K * (split ? .82 : 1); n.scale.y = PM.CARD_K;
        n.tx = x; n.tz = z; n.ty = y; n.face = value;
        if (immediate) {
          n.visible = true; n.position.x = x; n.position.y = y; n.position.z = z;
          n.rotation.y = yaw; n.rotation.z = 0; n.geometry = PM.card(value); n.shown = value;
          packet = packet > 1 ? packet - 1 : 52; return;
        }
        if (fresh) {
          const start = Math.max(next, time) + T.TAKE;
          schedule("pitch", n, x, y, z, yaw, value, start, T.FLY + T.FLY_M * Math.hypot(x-sourceX, z-sourceZ));
          next = start + beat - T.TAKE;
        } else if (reveal || moved) {
          const start = Math.max(end, time) + (reveal ? T.TAKE : 0);
          schedule(reveal ? "turn" : "slide", n, x, y, z, yaw, value, start, reveal ? .35 : .18);
          next = start + (reveal ? .35 : .18);
        }
      };
      if (opening && !immediate && s.dealer.length) {
        for (let k = 0; k < 2; k++) {
          s.seats.forEach((p, j) => { if (p?.hands[0]) place(1 + j*2, k, p.hands[0].cards[k], false); });
          place(0, k, k === 1 ? null : s.dealer[k], false);
        }
      }
      s.seats.forEach((p, j) => {
        if (!p) return;
        const first = 1 + j*2, split = p.hands.length === 2;
        if (split && !lanes[first+1].length && lanes[first].length === 2) {
          // Move the original second card to the new hand before drawing either replacement.
          lanes[first+1].push(lanes[first].pop());
          place(first, 0, p.hands[0].cards[0], true); place(first+1, 0, p.hands[1].cards[0], true);
        }
        p.hands.forEach((h, part) => h.cards.forEach((v, k) => place(first + part, k, v, split)));
      });
      s.dealer.forEach((v, k) => place(0, k, v, false));
      if (immediate) { changed++; home(); }
    };
    // The dealer rakes a losing bet to the rack and sends a winning stack out along the felt.
    const slideChips = (node, x, z, toX, toZ, collect, seat) => {
      chipSlides.push({node, x, z, toX, toZ, collect, start: Math.max(time, end) + seat * .17});
      resting = false;
    };
    const poseSignal = (cave, j) => {
      const sign = signals[0], elapsed = sign ? time - sign.start : -1;
      if (!sign || sign.seat !== j || elapsed < 0 || elapsed >= .56) {
        if (cave.blackjackSign) { BL.pokerTells.settle(cave); cave.blackjackSign = false; }
        return;
      }
      cave.blackjackSign = true;
      const u = elapsed / .56, reach = Math.min(1, u / .23, (1-u) / .22);
      const hand = Math.min(1, Math.max(0, (u-.23)/.55)), hit = sign.action === "hit";
      const scale = cave.root.scale.x || 1;
      // Lay the right hand over the near rail. Hit dips twice to the felt. Stand sweeps horizontally.
      const x = -.13 + (hit ? 0 : .30*Math.sin(2*Math.PI*hand));
      const y = hit ? .86 + .085*Math.cos(4*Math.PI*hand) : .95;
      if (!cave.modelled || !cave.parts.forearmR) {
        const arm = cave.parts.armR;
        if (arm) {
          arm.rotation.x = -.9 - reach*(hit ? .56 + .18*Math.cos(4*Math.PI*hand) : .67);
          arm.rotation.y = reach*(hit ? .08 : .50*Math.sin(2*Math.PI*hand));
        }
        return;
      }
      BL.pokerTells.handle(cave, reach, x/scale, (y-cave.root.position.y)/scale, .91/scale);
    };
    const update = (dt, far) => {
      time += dt;
      if (ack && time >= ackUntil) { ack = null; changed++; }
      for (const sign of signals) {
        if (time < sign.start + .32) break;
        if (!sign.seen) { sign.seen = true; acknowledge(sign); }
      }
      while (signals.length && time >= signals[0].start + BL.blackjackRules.SIGNAL_MS/1000) { signals.shift(); changed++; }
      const sign = signals[0], acknowledging = sign && time >= sign.start;
      if (waiting && !far && time >= end && time >= shuffleAt + D.SH_TIME) {
        shuffleAt = time; next = end = time + D.SH_TIME; riffle = -1;
      }
      if (resting && !events.length && !chipSlides.length && time > end && time - dt > end) return;
      home();
      const sh = time - shuffleAt;
      if (sh >= 0 && sh < D.SH_TIME) {
        discarded = 0; discards.visible = false;
        shuffleClock[0] = sh;
        const key = sampleShuffle();
        for (const deck of packets) {
          deck.position.z += offset;
          // These packets pivot about the short end resting on the felt.
          deck.rotation.x = deck.rotation.z; deck.rotation.z = 0;
        }
        wanted[2] += offset; wanted[5] += offset;
        if (key >= 0 && key !== riffle) riffles++;
        riffle = key;
      }
      let keep = 0;
      for (const e of events) {
        const age = time - e.start, n = e.n, pitch = e.kind === "pitch", flip = e.kind === "turn", sweep = e.kind === "collect";
        // Just one free hand pitches, even while the previous card is landing.
        if (age >= -T.TAKE && age < T.BEAT_HOLE && (pitch || flip || sweep)) {
          const reach = pitch ? Math.max(0, .3 * Math.sin(Math.PI * age / (T.BEAT_HOLE + .1))) : 0;
          wanted[3] = pitch ? sourceX - .1 + (e.x-sourceX)*reach : flip ? e.x : -.45;
          wanted[4] = pitch ? D.DECK.y + packet * D.PER + .07 : .89;
          wanted[5] = pitch ? sourceZ - .05 + (e.z-sourceZ)*reach : flip ? e.z : discards.position.z;
        }
        if (age < 0) { events[keep++] = e; continue; }
        if (!e.began) {
          e.began = true;
          e.sx = pitch ? sourceX : n.position.x; e.sz = pitch ? sourceZ : n.position.z;
          e.sy = pitch ? D.DECK.y + packet * D.PER : n.position.y;
          e.angle = pitch ? 0 : n.rotation.y; e.startFace = n.shown;
          if (pitch) { packet = packet > 1 ? packet - 1 : 52; D.stackHeight(packets[0], packet * D.PER); }
        }
        const u = Math.min(1, age / e.duration), glide = 1 - (1-u)*(1-u);
        const roll = u*u*(3-2*u), arc = pitch ? .10 : flip ? .085 : .028;
        n.visible = true; n.position.x = e.sx + (e.x-e.sx)*glide; n.position.z = e.sz + (e.z-e.sz)*glide;
        n.position.y = e.sy + (e.y-e.sy)*glide + arc * Math.sin(Math.PI*glide);
        n.rotation.y = e.angle + Math.atan2(Math.sin(e.yaw-e.angle),Math.cos(e.yaw-e.angle))*glide;
        const angle = sweep && e.startFace != null ? Math.PI*roll : (pitch || flip) && e.face !== null ? Math.PI*(1-roll) : 0;
        const face = sweep ? e.startFace : e.face;
        n.geometry = angle < Math.PI/2 && face != null ? PM.card(face) : back;
        n.rotation.z = angle >= Math.PI/2 ? angle-Math.PI : angle;
        if (u < 1) events[keep++] = e;
        else if (sweep) {
          release(n); discards.visible = true; D.stackHeight(discards, ++discarded * D.PER);
        }
        else { n.shown = e.face; changed++; if (pitch || flip) cards++; }
      }
      events.length = keep;
      let sliding = 0;
      for (const c of chipSlides) {
        const u = Math.min(1, Math.max(0, (time-c.start)/.52)), amount = u*u*(3-2*u);
        c.node.position.x = c.x + (c.toX-c.x)*amount; c.node.position.z = c.z + (c.toZ-c.z)*amount;
        if (u > 0 && u < 1) {
          wanted[3] = -.35 + .32*c.node.position.x; wanted[4] = .92;
          wanted[5] = sourceZ + .30*(c.node.position.z-sourceZ);
        }
        if (u < 1) chipSlides[sliding++] = c;
        else if (c.collect) c.node.visible = false;
      }
      chipSlides.length = sliding;
      // Invite the next hand only once its cards and the previous player's signal have landed.
      if (turn >= 0 && !keep && !signals.length && (round !== cueRound || turn !== cueSeat || part !== cuePart)) {
        cueRound = round; cueSeat = turn; cuePart = part; cueAt = time;
      }
      const age = time - cueAt, inviting = turn >= 0 && age < .65 && !acknowledging && !keep && !still;
      if (inviting) {
        const chair = seats[turn], reach = Math.sin(Math.PI * age / .65);
        wanted[3] += (chair.betX - wanted[3]) * .22 * reach;
        wanted[4] += .10 * reach;
        wanted[5] += (chair.betZ - wanted[5]) * .24 * reach;
      }
      const ease = far ? 1 : 1 - Math.exp(-24*dt);
      for (let i = 0; i < 6; i++) hands[i] += (wanted[i] - hands[i])*ease;
      aim();
      const seat = acknowledging ? seats[sign.seat] : turn >= 0 && !keep && sh >= D.SH_TIME ? seats[turn] : null;
      const look = seat ? Math.atan2(seat.x, seat.z-dealerZ-.25) : 0, head = agent.parts.head;
      const headYaw = Math.max(-.45, Math.min(.45, look)), gaze = far ? 1 : 1 - Math.exp(-6*dt);
      head.rotation.y += (headYaw-head.rotation.y)*gaze;
      const nod = acknowledging ? Math.min(1, Math.max(0, (time-sign.start-.32)/.40)) : 0;
      head.rotation.x = headPitch + .19*Math.sin(Math.PI*nod);
      resting = !inviting && !keep && !sliding && time > end + .3 && (far || Math.abs(headYaw-head.rotation.y) < .0001 && Math.abs(hands[3]-wanted[3]) < .0001 && Math.abs(hands[5]-wanted[5]) < .0001);
      if (pupils) pupils.position.x += (.04*Math.max(-1,Math.min(1,(look-headYaw)/.6))-pupils.position.x)*gaze;
    };
    return { sync, update, poseSignal,
      invited(s) { return turn >= 0 && cueRound === s.round && cueSeat === s.turn && cuePart === s.part; }, get acknowledged() { return ack; }, slideChips, resetChips() { chipSlides.length = 0; }, get busy() { return signals.length > 0 || events.some(e => e.kind !== "collect"); },
      glanceAt(id) {
        const lane = lanes[id];
        if (!lane?.length) return null;
        const n = lane[id === 0 ? 0 : (lane.length-1)>>1];
        return n.shown !== undefined ? n.position : null;
      },
      shown(id) { return lanes[id].filter(n => n.shown !== undefined).map(n => n.shown); },
      get changed() { return changed; }, get cards() { return cards; }, get riffles() { return riffles; } };
  };
  BL.blackjackDealer = { create };
})();
