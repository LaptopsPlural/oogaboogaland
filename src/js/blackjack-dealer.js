// A round seen from the rail. Only public cards enter the presentation queue.
(() => {
  "use strict";
  const BL = window.BL, S = BL.scene, PM = BL.pokerModels, D = BL.pokerDeal, T = BL.pokerRules.DEAL;
  const feltShuffle = BL.models.cached(() => D.buildShuffleTable(BL.blackjackFloor.FELT_Y + .001));
  const M = BL.models, R = BL.blackjackRules, beat = T.TAKE + T.BEAT_HOLE;
  // The shoe stands at the dealer's left, its mouth turned in to the table. A card leaves at MOUTH. The block of cards in it
  // is BLOCK long when full, and the tray of played ones at the dealer's right rises THIN a card.
  const SHOE_AT = { x: .71, y: .792, z: -.4, yaw: -1.05, size: .8 }, THIN = .0007, BLOCK = .36, FRONT = .14;
  const MOUTH = { x: SHOE_AT.x + Math.sin(SHOE_AT.yaw) * .3 * SHOE_AT.size, y: SHOE_AT.y + .05, z: SHOE_AT.z + Math.cos(SHOE_AT.yaw) * .3 * SHOE_AT.size };
  const TRAY = { x: -.46, y: .802, z: -.47 };
  // The peek: a black plate let into the felt at the dealer's edge, a raised guide across one end of it and a mirror in a
  // little window beside that. The dealer's two cards go in under the guide together, lying sideways, from PAIR to PAIR.x +
  // IN. The shuffle is played AHEAD of it and the tray.
  const PEEK = { x: .25, y: .79, z: -.625 }, PAIR = { x: -.11, z: -.555 }, IN = .1, AHEAD = .36;
  const peekMesh = M.cached(() => {
    const PLATE = "#20262a", DARK = "#0b0e10", at = (x, y, z) => ({ x, y, z });
    const parts = [M.box({ w: .28, h: .01, d: .13, color: PLATE, offset: at(0, .005, 0) }), M.box({ w: .07, h: .012, d: .14, color: "#343c42", offset: at(-.1, .042, 0) }),
      M.box({ w: .066, h: .014, d: .078, color: DARK, offset: at(-.015, .014, 0) }), M.box({ w: .046, h: .004, d: .05, color: "#dcebf0", emissive: .3, offset: at(-.015, .022, 0) }),
      M.moved(M.lathe({ segments: 8, color: "#f2cf62", profile: [[0, 0], [.017, 0], [.017, .008], [0, .01]] }), .07, .01, 0)];
    for (const z of [-.066, .066]) parts.push(M.box({ w: .07, h: .042, d: .008, color: PLATE, offset: at(-.1, .021, z) }));
    return M.merge(...parts);
  });
  // How far `k` is from `from` to `to`, eased.
  const eased = (k, from, to) => { const v = Math.max(0, Math.min(1, (k-from) / (to-from))); return v*v*(3-2*v); };
  const shoeMesh = M.cached(() => {
    const W = PM.CARD_L + .07, DARK = "#1d2429", BRASS = "#b49252";
    const parts = [M.box({ w: W, h: .02, d: .62, color: DARK, offset: { x: 0, y: .01, z: 0 } }),
      M.box({ w: W, h: .27, d: .02, color: DARK, offset: { x: 0, y: .135, z: -.3 } }),
      M.box({ w: W, h: .03, d: .02, color: BRASS, offset: { x: 0, y: .03, z: .3 } })];
    for (const x of [-W / 2, W / 2]) parts.push(M.box({ w: .018, h: .25, d: .46, color: DARK, offset: { x, y: .135, z: -.08 } }),
      M.box({ w: .018, h: .13, d: .16, color: DARK, offset: { x, y: .075, z: .23 } }), M.box({ w: .024, h: .014, d: .46, color: BRASS, offset: { x, y: .265, z: -.08 } }));
    return M.merge(...parts);
  });
  // (as tall as all six decks, which it holds as the shuffle begins)
  const trayMesh = M.cached(() => {
    const H = R.SHOE * THIN + .01, W = PM.CARD_W + .05, L = PM.CARD_L + .05, parts = [M.box({ w: W, h: .012, d: L, color: "#1d2429", offset: { x: 0, y: 0, z: 0 } })];
    for (const x of [-W / 2, W / 2]) parts.push(M.box({ w: .014, h: H, d: .12, color: "#1d2429", offset: { x, y: H / 2, z: -L / 2 + .06 } }));
    parts.push(M.box({ w: W, h: H, d: .014, color: "#1d2429", offset: { x: 0, y: H / 2, z: -L / 2 } }));
    return M.merge(...parts);
  });
  const blockMesh = M.cached(() => M.merge(M.box({ w: PM.CARD_L, h: PM.CARD_W * .86, d: 1, color: "#efe9da", offset: { x: 0, y: PM.CARD_W * .43, z: -.5 } })));
  const create = (root, agent, dealerZ, seats) => {
    const offset = dealerZ - PM.DEALER_Z, back = PM.card(null);
    const packets = Array.from({ length: 3 }, () => D.stack(root, back));
    const discards = D.stack(root, back);
    discards.position.x = TRAY.x; discards.position.y = TRAY.y + .006; discards.position.z = TRAY.z;
    const shoe = S.createNode({ geometry: shoeMesh(), position: { x: SHOE_AT.x, y: SHOE_AT.y, z: SHOE_AT.z }, rotation: { x: 0, y: SHOE_AT.yaw, z: 0 }, scale: { x: SHOE_AT.size, y: SHOE_AT.size, z: SHOE_AT.size } });
    const block = S.createNode({ geometry: blockMesh(), position: { x: 0, y: .022, z: FRONT } });
    // The next card, leaning on the block with its back to the mouth.
    const lean = S.createNode({ position: { x: 0, y: .13, z: FRONT + .05 }, rotation: { x: 1.12, y: 0, z: 0 } });
    S.addChild(lean, S.createNode({ geometry: back, rotation: { x: 0, y: Math.PI / 2, z: 0 }, scale: { x: PM.CARD_K, y: PM.CARD_K, z: PM.CARD_K } }));
    S.addChild(shoe, block, lean); S.addChild(root, shoe, S.createNode({ geometry: peekMesh(), position: { x: PEEK.x, y: PEEK.y, z: PEEK.z } }), S.createNode({ geometry: trayMesh(), position: { x: TRAY.x, y: TRAY.y, z: TRAY.z } }));
    // The cards in the shoe and in the tray as they stand on the felt.
    let inShoe = R.SHOE, discarded = 0, shoeNo = -1;
    const stock = (left, played) => {
      block.visible = lean.visible = left > 0; block.scale.z = Math.max(.004, BLOCK * left / R.SHOE);
      discards.visible = played > 0; if (played > 0) D.stackHeight(discards, played * THIN);
    };
    const wanted = new Float64Array(6), hands = new Float64Array(6), pupils = D.dealerEyes(agent);
    const shuffleClock = new Float64Array([0,1]);
    const sampleShuffle = D.bindShuffle(feltShuffle(), packets, wanted, shuffleClock, 0, 1);
    const sourceX = MOUTH.x, sourceZ = MOUTH.z;
    const H = R.HANDS, lanes = Array.from({ length: 1 + seats.length * H }, () => []);
    // How a seat's hands share its room: spread GAP apart, their cards SIZE of a card, as many as it has.
    const GAP = [0, 0, .56, .34, .25], SIZE = [1, 1, .82, .68, .58];
    let phase = "";
    const events = [], spare = [], signals = [];
    const headPitch = agent.parts.head.rotation.x;
    let lastSignal = -1, ack = null, ackUntil = 0;
    const acknowledge = sign => { ack = sign; ackUntil = time + 1.4; changed++; };
    let time = 0, next = 0, end = 0, shuffleAt = -Infinity, riffle = -1;
    let part = -1, cueRound = -1, cueSeat = -1, cuePart = -1, cueAt = -Infinity, still = false;
    let round = -1, turn = -1, changed = 0, cards = 0, riffles = 0;
    let resting = false;
    const chipSlides = [];
    agent.chest.rotation.x = D.LEAN;
    const home = () => {
      for (const deck of packets) deck.visible = false;
      stock(inShoe, discarded);
      // The left hand at the shoe's mouth, the right on the rail.
      wanted[0] = sourceX + .02; wanted[1] = .93; wanted[2] = sourceZ - .12;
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
        for (const e of events) if (e.kind === "collect" || e.kind === "burn") release(e.n);
        events.length = 0; next = end = time; shuffleAt = -Infinity;
      }
      let gathered = 0;
      for (const lane of lanes) {
        for (const n of lane) {
          if (snap) release(n);
          else schedule("collect", n, TRAY.x, TRAY.y + .01 + THIN * (discarded + gathered++), TRAY.z, 0, null, gatherAt + gathered * .012, .46);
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
      resting = false;
      const opening = round !== s.round, immediate = snap || round < 0 || s.round < round;
      if (immediate || opening || s.phase === "bets" && lanes[0].length) {
        clear(immediate);
      }
      // (a server from before the shoe says nothing of one)
      const stand = s.shoe || { n: 0, left: R.SHOE };
      if (immediate) {
        inShoe = stand.left;
        discarded = Math.max(0, R.SHOE - inShoe - s.dealer.length - s.seats.reduce((n, p) => n + (p ? p.hands.reduce((m, h) => m + h.cards.length, 0) : 0), 0));
      } else if (stand.n !== shoeNo) {
        // All six decks riffled, cut and stood back in the shoe, then one card burned.
        shuffleAt = Math.max(time, end); riffle = -1; next = end = shuffleAt + R.SHUFFLE_S;
        const n = acquire();
        n.position.x = sourceX; n.position.y = MOUTH.y; n.position.z = sourceZ; n.rotation.y = 0;
        n.scale.x = n.scale.y = n.scale.z = PM.CARD_K;
        schedule("burn", n, TRAY.x, TRAY.y + .012, TRAY.z, 0, null, end + T.TAKE, .4);
        next = end;
      }
      shoeNo = stand.n;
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
      const place = (id, k, value, hands = 1) => {
        const lane = lanes[id], j = Math.floor((id - 1) / H), seat = seats[j], size = SIZE[hands];
        const yaw = id ? seat.yaw + Math.PI : 0, spacing = .088 * (hands > 1 ? size * .9 : 1);
        const dx = Math.min(k, 10) * spacing - .09 + (hands > 1 ? ((id - 1) % H - (hands - 1) / 2) * GAP[hands] : 0);
        const x = (id ? seat.cardX : 0) + Math.cos(yaw) * dx;
        const z = (id ? seat.cardZ : -.38) - Math.sin(yaw) * dx, y = id ? .808 + k * .008 : .812 + (k === 1 && value === null ? -.006 : k * .008);
        let n = lane[k], fresh = !n;
        if (fresh) lane[k] = n = acquire();
        const moved = !fresh && (n.tx !== x || n.tz !== z || n.ty !== y);
        const reveal = !fresh && n.face !== value;
        n.scale.x = n.scale.z = PM.CARD_K * size; n.scale.y = PM.CARD_K;
        n.tx = x; n.tz = z; n.ty = y; n.face = value;
        if (immediate) {
          n.visible = true; n.position.x = x; n.position.y = y; n.position.z = z;
          n.rotation.y = yaw; n.rotation.z = 0; n.geometry = PM.card(value); n.shown = value;
          return;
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
          s.seats.forEach((p, j) => { if (p?.hands[0]) place(1 + j*H, k, p.hands[0].cards[k]); });
          place(0, k, k === 1 ? null : s.dealer[k]);
        }
      }
      // A ten is looked under at once; an ace once everyone has answered for insurance.
      if (!immediate && lanes[0].length === 2 && (opening && R.peeks(s.dealer[0]) && R.value(s.dealer[0]) < 11 || phase === "insurance" && s.phase !== "insurance" && round === s.round)) {
        const start = Math.max(end, time);
        for (const n of lanes[0]) schedule("peek", n, n.tx, n.ty, n.tz, 0, n.face, start, R.PEEK_S);
        next = end;
      }
      phase = s.phase;
      s.seats.forEach((p, j) => {
        if (!p) return;
        const first = 1 + j*H, n = p.hands.length;
        p.hands.forEach((h, k) => {
          // A hand split off: the second card of the one it came from moves over to start it, before either draws.
          const from = lanes[first + (h.from ?? 0)];
          if (k && !lanes[first+k].length && from.length === 2) lanes[first+k].push(from.pop());
        });
        p.hands.forEach((h, part) => h.cards.forEach((v, k) => place(first + part, k, v, n)));
      });
      s.dealer.forEach((v, k) => place(0, k, v));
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
      if (resting && !events.length && !chipSlides.length && time > end && time - dt > end) return;
      home();
      const sh = time - shuffleAt;
      if (sh >= 0 && sh < R.SHUFFLE_S) {
        // Poker's shuffle with its two riffles played over and over, a handful at a time: the tray empties as the shoe fills.
        const extra = R.SHUFFLE_S - D.SH_TIME, pair = extra / (R.RIFFLES / 2 - 1), turns = sh - T.GATHER;
        shuffleClock[0] = turns < 0 ? sh : turns < extra + pair ? T.GATHER + turns % pair : sh - extra;
        const key = sampleShuffle(), u = sh / R.SHUFFLE_S;
        inShoe = Math.round(R.SHOE * u); discarded = R.SHOE - inShoe; stock(inShoe, discarded);
        // The first handful comes off the tray, and the last goes to the shoe.
        const from = Math.max(0, 1 - sh / T.GATHER), to = Math.max(0, 1 - (R.SHUFFLE_S - sh) / T.HOME);
        const dx = from * (TRAY.x - D.DECK.x) + to * (sourceX - D.DECK.x), dz = AHEAD * (1 - from - to) + from * (TRAY.z - D.DECK.z - offset) + to * (sourceZ - D.DECK.z - offset);
        wanted[0] += dx; wanted[2] += dz; wanted[3] += dx; wanted[5] += dz;
        for (const deck of packets) {
          deck.position.x += dx; deck.position.z += offset + dz;
          // These packets pivot about the short end resting on the felt.
          deck.rotation.x = deck.rotation.z; deck.rotation.z = 0;
        }
        wanted[2] += offset; wanted[5] += offset;
        if (key >= 0 && key !== riffle) riffles++;
        riffle = key;
      } else if (sh >= R.SHUFFLE_S && sh - dt < R.SHUFFLE_S) { inShoe = R.SHOE; discarded = 0; stock(inShoe, discarded); changed++; }
      let keep = 0, peeking = 0;
      for (const e of events) {
        const age = time - e.start, n = e.n, burn = e.kind === "burn", pitch = e.kind === "pitch", flip = e.kind === "turn", sweep = burn || e.kind === "collect";
        // The left hand slides each card out of the shoe, even while the last one lands. The right turns cards over and gathers them.
        if (age >= -T.TAKE && age < T.BEAT_HOLE && (pitch || burn)) {
          const reach = Math.max(0, .3 * Math.sin(Math.PI * age / (T.BEAT_HOLE + .1)));
          wanted[0] = sourceX + (e.x-sourceX)*reach; wanted[1] = .9; wanted[2] = sourceZ - .05 + (e.z-sourceZ)*reach;
        } else if (age >= -T.TAKE && age < T.BEAT_HOLE && (flip || sweep)) {
          wanted[3] = flip ? e.x : -.45; wanted[4] = .89; wanted[5] = flip ? e.z : TRAY.z;
        }
        if (age < 0) { events[keep++] = e; continue; }
        if (!e.began) {
          e.began = true;
          e.sx = pitch ? sourceX : n.position.x; e.sz = pitch ? sourceZ : n.position.z;
          e.sy = pitch ? MOUTH.y : n.position.y;
          e.angle = pitch ? 0 : n.rotation.y; e.startFace = n.shown;
          if (pitch || burn) inShoe = Math.max(0, inShoe - 1);
        }
        const u = Math.min(1, age / e.duration), glide = 1 - (1-u)*(1-u);
        // The hole card is slid in flat, under the card showing.
        const tuck = pitch && e.y < .808, roll = u*u*(3-2*u), arc = tuck ? 0 : pitch ? .10 : flip ? .085 : .028;
        n.visible = true; n.position.x = e.sx + (e.x-e.sx)*glide; n.position.z = e.sz + (e.z-e.sz)*glide;
        n.position.y = e.sy + (e.y-e.sy)*(tuck ? Math.min(1, 2*glide) : glide) + arc * Math.sin(Math.PI*glide);
        n.rotation.y = e.angle + Math.atan2(Math.sin(e.yaw-e.angle),Math.cos(e.yaw-e.angle))*glide;
        const angle = sweep && e.startFace != null ? Math.PI*roll : (pitch || flip) && e.face !== null ? Math.PI*(1-roll) : 0;
        const face = sweep ? e.startFace : e.face;
        if (e.kind === "peek") {
          // The two cards squared up, the one showing on top, turned sideways and slid in to the mirror, then laid out again.
          const k = Math.max(0, Math.min(1, u / .45, (1-u) / .32));
          const square = eased(k, 0, .35), turned = eased(k, .25, .75); peeking = eased(k, .75, 1);
          const x = e.x + (PAIR.x-e.x)*square;
          n.position.x = x + IN*peeking; n.position.y = e.y; n.position.z = e.z + (PAIR.z-e.z)*turned; n.rotation.y = Math.PI/2*turned;
          wanted[3] = n.position.x - .16; wanted[4] = .88; wanted[5] = n.position.z + .06;
        }
        n.geometry = angle < Math.PI/2 && face != null ? PM.card(face) : back;
        n.rotation.z = angle >= Math.PI/2 ? angle-Math.PI : angle;
        if (u < 1) events[keep++] = e;
        else if (sweep) {
          release(n); discarded++;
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
      const seat = acknowledging ? seats[sign.seat] : turn >= 0 && !keep && !(sh >= 0 && sh < R.SHUFFLE_S) ? seats[turn] : null;
      const look = seat ? Math.atan2(seat.x, seat.z-dealerZ-.25) : 0, head = agent.parts.head;
      const headYaw = Math.max(-.45, Math.min(.45, look)), gaze = far ? 1 : 1 - Math.exp(-6*dt);
      head.rotation.y += (headYaw-head.rotation.y)*gaze;
      const nod = acknowledging ? Math.min(1, Math.max(0, (time-sign.start-.32)/.40)) : 0;
      head.rotation.x = headPitch + .19*Math.sin(Math.PI*nod) + .42*peeking;
      resting = !inviting && !keep && !sliding && time > end + .3 && (far || Math.abs(headYaw-head.rotation.y) < .0001 && Math.abs(hands[3]-wanted[3]) < .0001 && Math.abs(hands[5]-wanted[5]) < .0001);
      if (pupils) pupils.position.x += (.04*Math.max(-1,Math.min(1,(look-headYaw)/.6))-pupils.position.x)*gaze;
    };
    return { sync, update, poseSignal,
      invited(s) { return turn >= 0 && cueRound === s.round && cueSeat === s.turn && cuePart === s.part; }, get acknowledged() { return ack; }, slideChips, resetChips() { chipSlides.length = 0; }, get busy() { return signals.length > 0 || events.some(e => e.kind !== "collect" && e.kind !== "burn"); },
      get shuffling() { return time < shuffleAt + R.SHUFFLE_S; },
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
