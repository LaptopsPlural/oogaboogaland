(() => {
  "use strict";
  // The room's models, rules, cards and HUD are deferred on a hosted page and arrive in `prepare`; its preset stays
  // in the page, since the island's BIFROST window is tinted by it.
  const BL = window.BL, S = BL.scene, Themes = BL.pokerThemes;
  const presets = { entrance: { yaw: 0, pitch: 0.48, dist: 18, target: { x: 0, y: 1, z: 17 } } };
  const VIEW_NAMES = { entrance: "Overview" };
  let tableView = false, entranceView = false, blackjack = null;
  const renderOpts = { clear: [0.1, 0.12, 0.09], sky: [0.62, 0.57, 0.45], ground: [0.31, 0.36, 0.27],
    direct: [0.88, 0.77, 0.58], directStrength: 0.38, ambientFloor: 0.48, sun: { x: 0.2, y: 1, z: 0.3 },
    shadowCenter: { x: 0, y: 1.5, z: 0 }, shadowExtent: 35, stableShadowCasters: true, bloomStrength: 0.24,
    lights: new Float32Array(BL.glRenderer.POINT_LIGHT_CAPACITY * 8), lightCount: 11 };
  let root, camera, input, hud, panel, pilot, fx, people, avatar, room, mirror, game, world, session, go;
  let leaving = false, timer = 0, selected = 0, pendingStand = false, seatTable = -1, shownCountdown = null;
  // The tables' count (pokerRules.TABLES) arrives with the deferred rules, so everything sized by it is made on the first
  // `enter`: each table's last snapshot, its hand timers and its bots' timers, and CHAIRS of every per-chair array.
  const targets = [];
  let TABLE_N = 0, CHAIRS = 0, btnSlide = null, btnSeat = null, snapshots = null, holeDealing = null, botUntil = null, botFor = null, botPot = null, botPlan = null, nextHand = null, completed = null, humanAt = null;
  // The visitor's pre-action at their own table (Check/Fold, Check or Call Any), ticked before their turn: `{ kind,
  // hand, phase, bet }`, the table's current bet when ticked. Taken the moment the turn comes; a new hand or street
  // clears it, and a changed bet voids Check and Call Any (Check/Fold never puts a chip in, so it stays). Null for none.
  let preAction = null;
  // Post or wait for the big blind, the choice a new seat takes, remembered on this device.
  const PLAN_KEY = "ooga-poker-seat-plan";
  const seatPlan = () => { try { return localStorage.getItem(PLAN_KEY) === "wait" ? "wait" : "post"; } catch { return "post"; } };
  const rememberPlan = plan => { try { localStorage.setItem(PLAN_KEY, plan); } catch { /* the choice still holds this visit */ } };
  // A practice table's auto deal, as this device last set it in the Options pane (poker-hud.js `AUTO_KEY`), or null
  // where it never has (the table's own then stands).
  const autoDealSaved = () => { try { const v = localStorage.getItem(BL.pokerHud.AUTO_KEY); return v === "1" ? true : v === "0" ? false : null; } catch { return null; } };
  let HERO = "local-player", connecting = false, unsubscribeAccount = null, remotes = null, footsteps = null;
  let visit = 0, pendingLive = null, quickWait = -1;
  // The visitor's Ooga sits in a chair: the crew's resident hook holds it there (no fall, no walk pose) while the rest move.
  let seated = false;
  // A chair at a hosted table the visitor sat down in before the server gave it to them (`claimSeat`), as
  // `table * 9 + seat`, else -1: the seat request goes once the table's link is live (`claimSent`), and the visitor waits
  // in the chair, in their seat view, until the server's state seats them there. `unclaim`: let go after it was sent.
  // `ghostSeat`: a seat given after its claim was let go, which the visitor never sat in: stood up from as it comes,
  // without moving the Ooga walking the floor meanwhile.
  let claim = -1, claimSent = false, claimAt = 0, unclaim = false, ghostSeat = false, retake = false;
  // Which remote each of the room's chairs is honoured for this frame and last (poker-presence.js), and the resolver's one
  // input, made in `enter`: a table whose chairs changed hands rebuilds its figures and the panel its faces.
  let owner = null, lastOwner = null, lastBody = null, presenceInput = null;
  const seatOf = (t, s) => snapshots[t].seats[s];
  // Table emotes (poker-emotes.js), made in `enter`: for each of the room's chairs who sits there as last seen (the visitor's
  // Ooga or its remote record), the emoji showing and its time left, a count of the emotes it took (so a repeat restarts
  // the seat's pop), and the gesture playing and how far through it is; the panel's nine seats remember which chair's
  // emote they show. `heroChair` is the visitor's own chair, written in `sit`.
  let emoteBy = null, emoteEmoji = null, emoteTime = null, emoteCount = null, gestureKind = null, gestureT = null;
  let shownChair = null, shownCount = null, heroChair = -1, unsubscribeReactions = null;
  // A gesture dropped mid-run leaves no limb turned: the arms' y and a bowed head back to rest (the arms' x is the
  // sitting or standing pose's own, written every frame).
  const BOWS = ["armsUp", "headInHands", "shrug"];
  const settle = (cave, kind) => {
    const p = cave.parts;
    if (p.armL) p.armL.rotation.y = 0; if (p.armR) p.armR.rotation.y = 0;
    if (p.head && BOWS.includes(BL.pokerEmotes.GESTURES[kind])) p.head.rotation.x = 0;
  };
  const settleAt = k => {
    const by = emoteBy[k], kind = gestureKind[k];
    if (kind && by) { const cave = by === avatar ? avatar : remotes.body(by.id); if (cave) settle(cave, kind); }
  };
  const dropEmote = k => {
    settleAt(k);
    emoteEmoji[k] = ""; emoteTime[k] = 0; gestureKind[k] = 0; gestureT[k] = 0;
  };
  // A reaction from the room (id 0 is the visitor's own): it shows at the sender's chair, the visitor's while seated or
  // the one Level 1 matched that remote to, and plays its gesture there; a sender with no chair shows at none.
  const onReaction = (id, emoji) => {
    let k = -1;
    if (id === 0) { if (seated) k = heroChair; } else for (let c = 0; c < CHAIRS; c++) if (owner[c] && owner[c].id === id) { k = c; break; }
    if (k < 0) return;
    emoteEmoji[k] = emoji; emoteTime[k] = BL.pokerEmotes.SHOW_TIME; emoteCount[k]++;
    if (seatedUi && ((k / 9) | 0) === selected) seatedUi.pop(k % 9, emoji);
    const e = BL.pokerEmotes.byEmoji(emoji);
    // A gesture cut short by a newer one is settled first, so a bowed head or a turned arm the new one never writes is not left so.
    if (e && e.gesture) { if (gestureKind[k]) settleAt(k); gestureKind[k] = e.gesture; gestureT[k] = 0; }
  };
  // An emote goes to the room where it relays them, and comes back here as the page's own (id 0); with no live room
  // (signed out, a practice table, no backend) it plays at the visitor's own chair on this page alone.
  const roomEmotes = () => !!BL.net.state.reactions && BL.net.state.room === "live";
  const emote = id => {
    const e = BL.pokerEmotes.EMOTES.find(x => x.id === id);
    if (!e) return false;
    if (roomEmotes()) return BL.net.sendReaction(e.emoji);
    onReaction(0, e.emoji); return true;
  };
  // Tells and fidgets (poker-tells.js), made in `enter`: one tell state a chair, and one public view a table, refreshed
  // in `syncTable` and the only thing the tells are ever handed (never a snapshot, a seat or a card); whether a table's
  // view changed since it was last stepped; whether the tells run (not while a live table is down); the visitor's
  // reduced-motion wish (`calm`, no fidgets). `LOOK_YAW[j * 9 + s]` turns seat j's head toward seat s; a sweat bead sits
  // `BROW` of a figure's height over its root, scaled with it. A practice bot's decision is made by the rules' own
  // `botDecide` as its turn begins and taken at `botUntil` on the table clock, after a think time drawn by the spot
  // (`BL.pokerTells.think`); `botFor` and `botPot` name the turn it was drawn for (its clock's end and seat), and
  // `botPlan` holds the decision.
  let tells = null, tellViews = null, tellFresh = null, tellsOn = true, calm = false;
  // The tables' chips (poker-chips.js), made in `enter` with the room and dropped in `leave`; `sortPosed[k]` marks a
  // chair whose figure this page has reaching for its winnings pile, so its arms go back when it stops.
  let chips = null, sortPosed = null;
  // The table sounds' table (the one the visitor sits at or looks at, -1 none) and its dealer's riffles and cards and its
  // chips' landings as last heard; `refilledFor`, the hand Auto refill last refilled after.
  let soundTable = -1, soundRiffles = 0, soundCards = 0, soundChips = 0, refilledFor = -1;
  const LOOK_YAW = new Float32Array(81), BROW = 0.844;
  // A figure that stops being posed at a chair keeps its own arms' x (sitting or standing): only what a tell turned goes back.
  const unbend = cave => { const p = cave.parts; BL.pokerTells.unreach(cave); if (p.armL) p.armL.rotation.y = 0; if (p.armR) p.armR.rotation.y = 0; if (p.head) { p.head.rotation.x = 0; p.head.rotation.y = 0; } };
  // Whoever sits at table i's seat j as drawn: the visitor's Ooga, a signed-in player's own, else the bot or stand-in.
  const figureAt = (i, j) => { const k = i * 9 + j; if (seated && k === heroChair) return avatar; const r = owner[k], b = r ? remotes.body(r.id) : null; return b || room.tables[i].actors[j]; };
  const lookFor = k => {
    if (tells.fidget[k] !== BL.pokerTells.FIDGET.LOOK) return 0;
    const i = (k / 9) | 0, j = k - i * 9, turn = tellViews[i].turn;
    return turn < 0 || turn === j ? 0 : LOOK_YAW[j * 9 + turn];
  };
  // A seated figure's arms and head this frame, over the sitting pose: its chosen emote's gesture wins (a turn a tell
  // left on the head put back first), else its tell or fidget. A sitter the emote pass has not yet taken in at this chair
  // is left alone this frame, since the chair is reset for it first.
  const seatPose = (cave, k, by) => {
    if (emoteBy[k] !== by) return;
    if (gestureKind[k]) { if (tells.posed[k]) BL.pokerTells.settle(cave); BL.pokerEmotes.gesture(cave, gestureKind[k], gestureT[k]); }
    else BL.pokerTells.pose(cave, tells, k, lookFor(k));
  };
  // Table i's tells place no props of their own: a fold's cards go to the dealer's burn pile (poker-deal.js) and an all
  // in's push moves the table's own chips (poker-chips.js), so the tossed pair stays hidden.
  const placeProps = i => { room.tables[i].hideToss(); };
  // A chair's tell cleared at once, its bead and any prop it showed with it, so nothing lingers while the table is not
  // stepped (a paused practice game).
  const resetChair = k => {
    const i = (k / 9) | 0;
    BL.pokerTells.reset(tells, k); room.tables[i].setBeads(k - i * 9, 0); placeProps(i);
  };
  // A chair whose sitter changed: the one leaving, if a tell turned it and it is still here, is put back; the chair starts clean.
  const dropTell = k => {
    const old = emoteBy[k];
    if (old && tells.posed[k]) { const cave = old === avatar ? avatar : remotes.body(old.id); if (cave) unbend(cave); }
    resetChair(k);
  };
  // A table the page stops stepping (the session switched, a live table went down): its figures settle, its props hide,
  // and when it comes back its next step takes it in afresh, replaying nothing.
  const forgetTable = i => {
    const view = room.tables[i];
    for (let j = 0; j < 9; j++) { if (tells.posed[i * 9 + j]) { const f = figureAt(i, j); if (f) BL.pokerTells.settle(f); } view.setBeads(j, 0); }
    view.hideToss(); BL.pokerTells.forget(tells, i); tellFresh[i] = 0; botUntil[i] = 0; botFor[i] = -1; botPot[i] = -1; botPlan[i] = null;
  };
  // A seated figure sorting a won pot reaches for its winnings pile a pick at a time (`chips.reach`), only while no tell,
  // fidget or emote has its arms; when it stops, its arms go back to the sitting pose.
  const poseSorters = i => {
    for (let j = 0; j < 9; j++) {
      const k = i * 9 + j, r = chips.reach(i, j);
      if (!r && !sortPosed[k]) continue;
      const f = figureAt(i, j);
      if (!f || tells.posed[k] || gestureKind[k]) { sortPosed[k] = 0; continue; }
      if (r) { const p = f.parts; if (p.armR) { p.armR.rotation.x = -0.9 - 0.6 * r; p.armR.rotation.y = 0.25 * r; } if (p.armL) { p.armL.rotation.x = -0.9 - 0.3 * r; p.armL.rotation.y = -0.1 * r; } sortPosed[k] = 1; }
      else { sortPosed[k] = 0; BL.pokerTells.settle(f); }
    }
  };
  // Table i's tells for this frame, run only with a fresh view, someone on turn or a tell still running (a table with
  // nobody in a hand does nothing): its bots and stand-ins posed, each seat's sweat shown at the brow of the figure in
  // that chair (none over a chair whose sitter is out of it, as a visitor walking the floor while holding the seat), and
  // its props placed.
  const stepTells = (i, dt) => {
    const T = BL.pokerTells, v = tellViews[i];
    if (!snapshots[i]) return;
    // The result's tells (a cheer, a slump) wait for the dealer to show it, as the pot does: a runout still being dealt
    // gives nothing away.
    const over = snapshots[i].result ? 1 : 0;
    v.ended = !!over && !room.tables[i].deal.beforeResult;
    if (!(tellFresh[i] || v.turn >= 0 || tells.busy[i] || tells.hand[i] === -1 || over !== tells.ended[i])) return;
    tellFresh[i] = 0;
    // A look at its hand waits for the hand to be dealt.
    tells.hold[i] = room.tables[i].deal.dealing ? 1 : 0;
    T.step(tells, i, v, dt, Math.random, calm);
    // A table off in the distance keeps its tells' state, so they fire on time, but poses nobody (#959 part 14).
    if (!nearTable[i]) return;
    const view = room.tables[i];
    for (let j = 0; j < 9; j++) {
      const k = i * 9 + j, level = tells.sweat[k], f = level ? figureAt(i, j) : null;
      if (f) {
        view.setBeads(j, level);
        const bead = view.beadAt(j);
        if (bead) bead.position.y = f.root.position.y + f.root.scale.y * BROW * f.traits.height + 0.02;
      } else view.setBeads(j, 0);
      const actor = view.actors[j];
      if (actor) { T.pose(actor, tells, k, lookFor(k)); const e = k === debugPeek ? 1 : T.peekLift(tells, k); if (e > 0) reachPair(actor, i, j, e, true, REACH_SIDE_HIDE); }
    }
    placeProps(i);
  };
  // A practice bot on turn: as the turn begins (a new clock at the table) the rules' `botDecide` makes the decision and
  // a think time is drawn for it by the spot and the bot's own tempo, hashed from the name of the figure in its chair,
  // always inside its action clock; the decision is taken when the time is up. Returns whether the table changed.
  // (under debug, `botsHeld` keeps every practice bot from acting, for a check that plays their hands itself)
  let botsHeld = false;
  const botThink = (i, now) => {
    if (botsHeld) return false;
    const s = snapshots[i], c = s.clock, p = c ? s.seats[c.seat] : null;
    if (!p || !p.bot) return false;
    const t = session.tables[i];
    if (botFor[i] !== c.actEnd || botPot[i] !== c.seat) {
      botFor[i] = c.actEnd; botPot[i] = c.seat;
      const d = botPlan[i] = BL.pokerRules.botDecide(t, p.id);
      if (!d) return false;
      const allIn = d.action === "raise" ? d.amount === p.roundBet + p.stack : d.action === "call" && s.currentBet - p.roundBet >= p.stack;
      const T = BL.pokerTells, actor = room.tables[i].actors[c.seat], name = actor ? actor.traits.name : p.name;
      botUntil[i] = now + T.think(T.thinkKind(tellViews[i], d.action, allIn), name, Math.random(), Math.random(), Math.random(), c.actEnd - now, c.bankEnd - c.actEnd);
    }
    const d = botPlan[i];
    // A computer opponent waits for the cards being dealt to land before it acts.
    if (!d || now < botUntil[i] || room.tables[i].deal.dealing) return false;
    botPlan[i] = null;
    try { t.act(p.id, d.action, d.amount); } catch (error) { session.autoDeal[i] = false; panel.notice(error.message); }
    if (t.version === room.tables[i].version) return false;
    syncTable(i); return true;
  };
  // The time the deal needs between hands, where the table's dealer says (the collect, shuffle and chip sorting), and
  // whether it is ready to deal: with neither said, the five seconds and ready.
  const dealReady = i => { const d = room.tables[i].deal; if (!d || d.ready === undefined) return true; return typeof d.ready === "function" ? !!d.ready() : !!d.ready; };
  // The room's music and sound (poker-audio.js): where the visitor hears from, written in place each frame, the crowd's
  // footfalls handed on to it, and whether a table's result may dip the music (not on the visit's first refresh).
  let market = null, weather = null, sunrise = 0;
  let audio = null, cheers = false, gameCtx = null, unlistenBlock = null;
  let engineBlockAge = Infinity;
  // The floor inlay travels once. The chandeliers hold their light on the same wall clock
  // so returning from a background tab cannot extend the show.
  let blockLightStart = -Infinity;
  const RIBBON_MS = 5200;
  let blockLight, compactFloor, coarsePointer, motionPreference;
  const motionChanged = () => { calm = motionPreference.matches; };
  const onDenBlock = (x,z,height) => {
    if(document.hidden)return;
    blockLightStart = Date.now();
    blockLight.start(blockLightStart,height);
    salons.heirlooms?.block(height,salon===0 && !calm);
    engineBlockAge = 0;
    const door = BL.pokerSalons.DOORS[0];
    audio.blockChime(salon===0 ? door[2] : x, salon===0 ? door[3] : z);
  };
  const EAR = { x: 0, z: 0, fx: 0, fz: 1 }, onStep = (name, x, z) => audio.cue(name, x, z);
  // The crowd walking the floor (poker-crowd.js), as many as the renderer's tier carries, giving way to the bodies in
  // `crowdBodies`: the visitor's Ooga and the other players here, rewritten in place each frame.
  let crowd = null, renderer = null, crowdTimer = 0;
  const CROWD_CAP = { high: 64, medium: 40, low: 24 }, CANVAS_CAP = 12, crowdBodies = [], ownBody = { x: 0, z: 0, radius: 0 };
  const crowdCap = () => renderer.kind === "canvas2d" ? CANVAS_CAP : CROWD_CAP[renderer.quality];
  // The other players in the Den, each of whom takes a guest's place in the crowd.
  const playersHere = () => { let n = 0; for (const rec of BL.net.remotes.values()) if (rec.body && BL.remotePlayers.sameZone(rec)) n++; return n; };
  // The seated opponents who smoke (`pokerCrowdModels.SMOKERS`): `SEAT_SMOKES` cigar smoke batches a visit, shared out
  // each frame to the smokers seated nearest the view.
  const SEAT_SMOKES = 3, seatSmoked = [null, null, null], seatSmokedD = new Float64Array(SEAT_SMOKES), seatSmokedT = new Int32Array(SEAT_SMOKES);
  let seatSmokes = null;
  const smokeSeats = elapsed => {
    let found = 0;
    for (let i = 0; i < room.tables.length; i++) {
      const view = room.tables[i];
      for (let j = 0; j < view.actors.length; j++) {
        const a = view.actors[j];
        if (!a || !a.parts.cigar || !a.root.visible) continue;
        const dx = view.root.position.x + a.root.position.x - camera.position.x, dz = view.root.position.z + a.root.position.z - camera.position.z, d = dx * dx + dz * dz;
        let k;
        if (found < SEAT_SMOKES) k = found++;
        else if (d < seatSmokedD[SEAT_SMOKES - 1]) k = SEAT_SMOKES - 1;
        else continue;
        while (k > 0 && seatSmokedD[k - 1] > d) { seatSmoked[k] = seatSmoked[k - 1]; seatSmokedD[k] = seatSmokedD[k - 1]; seatSmokedT[k] = seatSmokedT[k - 1]; k--; }
        seatSmoked[k] = a; seatSmokedD[k] = d; seatSmokedT[k] = i;
      }
    }
    for (let k = 0; k < SEAT_SMOKES; k++) {
      if (k >= found) { seatSmokes[k].hide(); seatSmoked[k] = null; continue; }
      seatSmokes[k].update(elapsed, seatSmoked[k].parts.cigar, camera, room.tables[seatSmokedT[k]].root);
    }
  };
  const NO_ACTORS = [], CLEAR = { x: 0, z: 0 };
  // The night over the glass vault (cosmos.js): one rig a visit, made in `enter` (the lighter sky on the low tier and
  // Canvas 2D) and hung as the preset's `night.cosmos` says, on the scene's root. The far plane also clears the offshore water from the opposite terrace.
  const FAR = 2100;
  let cosmos = null, hallLightCount = 0, highLightCount = 0;
  // December's light snow outside the glass (poker-holiday.js), while the display stands; it shows wherever the night does.
  let snow = null;
  // On the Worker's page the island's driving rules hold in here too, and the Ooga driven is reported to the room
  // every frame, so signed-in players on the floor hear each other (voice needs a driven Ooga).
  const mayPossess = cave => BL.net.mayDrive(cave.traits.name, BL.contributors.stateFor(cave.contributor) === "working");
  const mayPick = c => !BL.net.mayDrive(c.name, BL.contributors.stateFor(c) === "working");
  const accountChanged = () => {
    if (!avatar) return;
    blackjack?.accountChanged();
    // A live game belongs to the account that joined it: signed out or switched, this page lets it go (the live seat
    // stays the server's, back on signing in again) and plays on locally (`toPractice`), rather than keeping a seat it
    // can no longer stand from.
    if (session?.live?.account && session.live.account !== String(BL.net.state.me?.id)) {
      panel.notice(seatTable >= 0 ? "Signed out of the live table: the game goes on here as practice, the other players now computer opponents." : "Account changed. Sign in to the original account to recover this game.");
      toPractice(true);
    }
    const released = BL.net.state.released;
    const denied = mayPossess(avatar) || (released && released.name === avatar.traits.name ? "That Ooga is no longer yours to drive" : null);
    BL.net.state.released = null;
    // Nobody walks the floor without an Ooga: one no longer theirs goes back out, where the island hands them their own.
    if (denied && people.player === avatar) { pilot.release(true); hud.toast(denied); leaveFloor(); }
    ensureLive();
  };
  // Back to this page's practice tables from the live ones, the live session let go. A visitor seated at a live table
  // (`carry`) plays on at a practice table built from it, in the same chair with the same chips, every other player in
  // it a computer opponent holding theirs. The hand in play cannot go on here, since its deck and the others' cards are
  // the server's: everyone's bets in it come back to their stacks, and this table deals the next hand. Its felt's limit
  // is as high as a hosted table's can be, and the felt carried over is seated before anything else, so no join has to
  // make room (which would cash an NPC down to a buy-in); racked chips go straight back on their racks.
  const toPractice = (carry = false) => {
    const at = seatTable, from = carry && at >= 0 ? session.tables[at].snapshot() : null, mine = from ? from.seats.findIndex(p => p?.id === HERO) : -1;
    if (seatTable >= 0 && mine < 0) placeInAisle();
    for (let i = 0; i < TABLE_N; i++) forgetTable(i);
    world.poker.clock = Math.max(world.poker.clock, session.clock || 0);
    session.live.dispose(); session = world.poker; HERO = "local-player"; pendingStand = false; preAction = null; selected = session.selected || 0;
    seatTable = session.tables.findIndex(t => t.snapshot().seats.some(s => s?.id === HERO));
    if (mine >= 0) {
      const R = BL.pokerRules, t = R.create({ racks: true, draw: true }), felt = p => p.stack + p.totalBet, me = from.seats[mine];
      t.setStack(R.STACKS[R.STACKS.length - 1]);
      const seat = (p, k, stack, racked) => k === mine ? t.join(HERO, "You", false, k, panel.chipStyle, stack, "post", racked) : t.join(BL.pokerCarry.botId(at, k), "Bot " + (k + 1), true, k, undefined, stack, "post", racked);
      // A seat with nothing on the felt sits with nothing on it (its rack, if any, racked), which needs no room either:
      // the visitor out of chips as they were, with practice's free refill to come.
      from.seats.forEach((p, k) => { if (p && (felt(p) > 0 || k === mine || p.rack > 0)) seat(p, k, felt(p), p.rack || 0); });
      // (a fresh table counts its hands from 1, so the live table's last finished hand is forgotten: `syncTable`'s result
      // handling would otherwise pass over the practice hand of that number)
      session.tables[at] = session.lent = t; session.autoDeal[at] = true; nextHand[at] = 5; completed[at] = 0;
      selected = seatTable = at; snapshots.fill(null); refresh(true); sit(mine); setView(true);
    } else { snapshots.fill(null); refresh(true); setView(false); }
    if (scene.debug) scene.debug.poker.session = session;
  };
  // A signed-in visitor plays only the live tables the Worker hosts (poker-live.js `hosted`): the floor connects them
  // as they arrive or sign in, a practice seat they held first is settled and stood up, and practice stays shut.
  const ensureLive = () => {
    if (!panel || leaving || connecting || session.live || !BL.pokerLive.hosted()) return;
    if (seatTable >= 0) {
      const t = session.tables[seatTable];
      while (t.playing) { const s = t.snapshot(), p = s.seats[s.turn]; if (p.id === HERO) t.act(HERO, "fold"); else BL.pokerRules.botAction(t, p.id); }
      syncTable(seatTable); cashOut(t); seatTable = -1; pendingStand = false; placeInAisle(); setView(false);
    }
    connectLive().catch(error => panel?.notice(error.message));
  };
  const PRACTICE_ONLY = new Set(["quick", "join", "seat", "bots", "bot-add", "bot-remove", "bot-leave", "start", "refill", "auto", "pause", "fold", "call", "raise", "sitout", "practice"]);
  // The crowd's whole view of table i, from what every player sees: the pot, the phase, the hand, its winner (the first
  // non-refund pot's first, once the hand has a result) and whether anyone still in it is all in. Never a seat's cards.
  const publicState = (i, out) => {
    const s = snapshots[i];
    out.pot = s.pot; out.phase = s.phase; out.hand = s.hand;
    let winner = -1, allIn = false;
    if (s.result) for (let k = 0; k < s.result.pots.length; k++) if (!s.result.pots[k].refund) { winner = s.result.pots[k].winners[0]; break; }
    for (let j = 0; j < s.seats.length; j++) { const p = s.seats[j]; if (p && p.inHand && p.stack === 0) allIn = true; }
    out.winner = winner; out.allIn = allIn;
    return out;
  };
  // Whether a human (the visitor or a live player) sits at each table, from its last snapshot: a table of computer
  // opponents alone deals itself from waiting too, every visit. The next hand there waits NEXT_FAR seconds instead of
  // five when the view is more than FAR_DEAL metres away, so the tables cost less while staying alive.
  const FAR_DEAL = 25, NEXT_FAR = 9;
  let dealerLag;
  // Keep time at every table. On small screens, sample distant hands at staggered 8 Hz intervals.
  const dealerStep = (i, dt, elapsed, distance2, focused) => {
    dealerLag[i] += dt;
    if (!focused && compactFloor.matches && distance2 > 14 * 14) {
      const phase = elapsed * 8 + i * .382;
      if (Math.floor(phase) === Math.floor(phase - dt * 8)) return 0;
    }
    const step = dealerLag[i]; dealerLag[i] = 0; return step;
  };
  const theme = Themes.club;
  // Cool skylight and weaker floor bounce leave shadow detail between the windows and hearth.
  const loungeFill={sky:[.39,.41,.45],ground:[.22,.21,.20],direct:[.74,.81,.96],
    bloomStrength:.27,fog:[.105,.105,.12],fogNear:32,fogFar:152};
  // The hall's own fill (Themes.light written into `hallFill` on enter) and the chapel's, mixed by `k` (0 the hall's, 1
  // the chapel's) into these arrays of the scene's own, so neither preset's arrays are written. Canvas 2D has no haze in
  // the hall, so the chapel's comes on whole from halfway.
  const hallFill = {}, FILL = { sky: [0, 0, 0], ground: [0, 0, 0], direct: [0, 0, 0], fog: [0, 0, 0] };
  const mix3 = (out, a, b, k) => { out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k; return out; };
  const applyFill = k => {
    if (k === fillShown) return;
    fillShown = k;
    if (k === 0) { Themes.light(renderOpts, renderer.kind); return; }
    const o = renderOpts, h = hallFill, l = loungeFill;
    o.sky = mix3(FILL.sky, h.sky, l.sky, k); o.ground = mix3(FILL.ground, h.ground, l.ground, k); o.direct = mix3(FILL.direct, h.direct, l.direct, k);
    o.bloomStrength = h.bloomStrength + (l.bloomStrength - h.bloomStrength) * k;
    if (h.fog) { o.fog = mix3(FILL.fog, h.fog, l.fog, k); o.fogNear = h.fogNear + (l.fogNear - h.fogNear) * k; o.fogFar = h.fogFar + (l.fogFar - h.fogFar) * k; }
    else if (k >= .5) { o.fog = l.fog; o.fogNear = l.fogNear; o.fogFar = l.fogFar; }
    else if (o.fog) { delete o.fog; delete o.fogNear; delete o.fogFar; }
  };
  const hearthLight=(lights,off,pulse,power)=>{
    const r=BL.pokerSalons.ROOMS[0],h=BL.pokerSalons.HEARTH_LIGHT;
    lights[off]=r.x+h.x;lights[off+1]=r.y+h.y;lights[off+2]=r.z-r.d/2+h.z;lights[off+3]=16;
    const glow=(1+pulse)*power;
    lights[off+4]=1.83*glow;lights[off+5]=.92*glow;lights[off+6]=.37*glow;lights[off+7]=0;
  };
  const clamp = BL.math.clamp;
  // Only the first HALL_SLOTS lights (a table's each, then the chandeliers') change with the action in the hall. The fixed
  // lamps follow in tier order, put in on `enter` and again on walking back from the lounge, whose shrine lights take
  // slots past them.
  const installHallLamps = () => {
    const models = BL.pokerModels, lights = renderOpts.lights;
    let offset = models.HALL_SLOTS * 8;
    lights.set(models.CLUB_LIGHTS, offset); offset += models.CLUB_LIGHTS.length;
    hallLightCount = offset / 8;
    for (const lamps of [models.COLONNADE, models.LOUNGE_LIGHTS, models.GAME_LIGHTS]) {
      lights.set(lamps, offset); offset += lamps.length;
    }
    highLightCount = offset / 8;
  };
  let salons = null, salon = -1, telescope = null, byScope = false, photo = null, terraceScope = null, basement = null, preparedBasement = null, preparedTreasury = null, treasury = null, suiteVisit = null, stationActive = -1, unlistenExhibits = null, basementArea = "", updateWall = null, shownWins = null, nextMorningCheck = 0;
  let tablePrompt, tableQuestion, tableSit, tableWatch, roomLeave = null, chipsBoard = null, den = null, roomFocus = null, roomCanvas = null;
  let rollerState=null,unlistenRollers=null;
  let wantTerracePack = true, liftRide = null, atClub = false, promenade = false;
  // Out on the crossing (poker-crossing.js): `crossing` is the zone the visitor's Ooga stands in this frame (`ZONE`: the
  // hall, the bridge, the island, the chapel), `doorSlide` how far the chapel's inner leaves stand open (by the Ooga's
  // distance to the door: 1 within 3 m, 0 past 8), `chapelLit` whether the light array holds the chapel's set rather than
  // the hall's, and `fillShown` how far the chapel's fill is mixed into the hall's (0 while the hall's own stands).
  // `packGate` and `packControl` are the offline edition's closed landing and its plaque at the bridge head, while the
  // lounge's art is still to choose.
  let crossing = 0, doorSlide = 0, chapelLit = false, fillShown = 0, packGate = null, packControl = null;
  // The fog over the crossing (poker-crossing.js `veil`), written into `veil` each frame from the walker's progress:
  // `crossingBridge` the bridge (its `far` part inside the fog bank), `fogBank` the bank itself and `bankTier` the
  // renderer tier it was built for, `chapelShown` whether the chapel, its island and the far bridge are drawn this frame,
  // and `chapelForced` a debug override of that (true or false; null follows the veil). `crossFog` is the fog colour the
  // scene owns, the hall's haze mixed into the bank's grey by the veil's `mix`, then into the nave's own past the sill.
  const veil = { near: 0, far: 0, mix: 0, sky: 0, sheets: 0, chapel: false, hallShown: true, set: 0, beams: 0 };
  const hallHaze = { near: theme.fogNear, far: theme.fogFar }, crossFog = [0, 0, 0], bankFog = [0, 0, 0];
  let crossingBridge = null, fogBank = null, bankTier = "", chapelShown = false, chapelForced = null, veilT = 0;
  // The secret way's arrival in Cold Storage (`ctx.place === "cold-storage"`): `tubeRise` seconds left of the Ooga's rise
  // from `TUBE_DEPTH` under the floor, the view held on the floor meanwhile; `tubeFx` the frost and whoosh still owed to
  // the first frame, once the room's ear stands there.
  const TUBE_RISE = 0.6, TUBE_DEPTH = 1.6;
  let tubeRise = 0, tubeFx = false;
  // A seat the live tables give back (`connectLive`) wins over Cold Storage: before it is taken, the Ooga goes back out
  // by the vault's door (DOORS[4]), whatever it was in the middle of there. A switch already under way stays under way.
  const quitColdStorage = () => {
    if (salon !== 1) return;
    tubeRise = 0; tubeFx = false;
    htlcHud.hold(); factoryReady.reset(); bolt = -1; salons.frozen.coin.glow = 1;
    arrive(4);
  };
  const tubeHold = drop => {
    const r = BL.pokerSalons.ROOMS[1], t = BL.pokerSalons.TUBE, p = avatar.root.position;
    p.x = r.x + t.x; p.z = r.z + t.z; p.y = avatar.baseY + r.y - drop; avatar.root.rotation.y = Math.atan2(t.x, t.z) + Math.PI;
  };
  // Cold Storage's frozen coin, a small hands-on HTLC (poker-ice.js `HTLC`): within COIN_REACH of the coin (`COIN_AT`,
  // the world point under the alcove's turn) its bolts flicker, and Action or a tap on the padlock opens the padlock's
  // dialog (poker-hud.js `htlc`). The words are hashed on this page (`crypto.subtle`); the right ones shatter the ice
  // through the pooled fx, set `world.htlc.solved` for the page life (never the save) and show the pretend card. Paying
  // nothing: `bolt` counts seconds of the coin's rising glow (-1 when none) while channel lines streak in on the overlay
  // from a fixed pool (`STREAK`: cos, sin, speed, phase; a plain hold under reduced motion) and the Factory's code is
  // readied (`factoryReady`, door-ready.js, as the hub readies Cold Storage's), then the same Ooga goes to the Factory's
  // conduit. Code that fails to come, or a wait past the hub's, says so once and hands the card and the Ooga back.
  const COIN_REACH = 2.9, BOLT_TIME = 1.5, STREAKS = 14, WRONG_PREIMAGE = "Wrong preimage · look at Satoshi's plinth", NO_HASH = "This browser cannot check a hash here";
  const COIN_AT = { x: 0, y: 0, z: 0 }, STREAK = new Float32Array(STREAKS * 4);
  const STREAK_GOLD = "#ffd84a", STREAK_ICE = "#9fe4ff";
  let htlcHud = null, factoryReady = null, bolt = -1, iceGeo = null;
  // What a switch `go` accepted was for (`"bolt"`, `"floor"` out through the mirror), for `stay` when the director
  // abandons it; `exitHeld` keeps a refused walk out of the mirror from asking again until the Ooga steps back out of it.
  let departing = null, exitHeld = false;
  // The shards' two looks, made once a page as the reticle's are.
  const iceShards = () => iceGeo || (iceGeo = [
    BL.models.box({ w: 0.07, h: 0.05, d: 0.035, color: "#d8f1ff", emissive: 0.7 }),
    BL.models.box({ w: 0.045, h: 0.08, d: 0.03, color: "#a9dcf5", emissive: 0.55 })
  ]);
  const nearCoin = () => salon === 1 && !!pilot.player && Math.hypot(avatar.root.position.x - COIN_AT.x, avatar.root.position.z - COIN_AT.z) <= COIN_REACH;
  const replayIce=()=>{
    const display=room.hall.iceChain;
    if(display.replay())hud.toast("Replay · "+(display.historical?"historical mainnet block ":"block ")+display.headers[0].height);
  };
  const inspectIce=signer=>{
    const display=room.hall.iceChain;
    hud.openBoard(BL.pokerIceChain.record(display.headers,display.historical,signer));
  };
  const nearIce=()=>{
    if (!pilot.player || seated || !avatar) return "";
    const p=avatar.root.position, pad=room.hall.iceChain.socket.position;
    if(salon<0 && Math.abs(p.y-avatar.baseY)<.5 && Math.hypot(p.x-pad.x,p.z-pad.z)<1.45)return "replay";
    const r=BL.pokerSalons.ROOMS[1];
    if(salon===1 && Math.hypot(p.x-r.x-1.75,p.z-r.z-1.30)<1.65)return p.x-r.x>1.75?"signer":"record";
    return "";
  };
  const useIce=kind=>{if(kind==="replay")replayIce();else inspectIce(kind==="signer");};
  const sealNote=()=>{if(salon<0 && !document.hidden)audio.cue("seal",1.25,-30);};
  const openHtlc = () => {
    if (bolt >= 0 || htlcHud.shown || leaving || roomLeave.open) return false;
    if (!nearCoin()) { hud.toast("Walk up to the frozen coin."); return false; }
    pilot.controls.reset(); pilot.setActive(false); hud.tooltip.hide();
    if (world.htlc.solved) htlcHud.openPay(); else htlcHud.openLock();
    return true;
  };
  const htlcClosed = () => { if (bolt < 0 && pilot) { pilot.controls.reset(); pilot.setActive(true); } };
  // The padlock's check, the same for Unlock and the debug handle: true once the words open it.
  // A browser without its hashing (`crypto.subtle`, as poker-crypto.js `ready` asks) says so in the dialog, once a try.
  const submitHtlc = async text => {
    const v = visit;
    let hex = "";
    try {
      if (!globalThis.crypto?.subtle) throw new Error("No hashing here");
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text).trim().toUpperCase())));
      for (const b of digest) hex += b.toString(16).padStart(2, "0");
    } catch { if (v === visit && htlcHud.lockOpen) htlcHud.refuse(NO_HASH); return false; }
    if (v !== visit || !htlcHud.lockOpen) return false;
    if (hex !== BL.pokerIce.HTLC.hash) { htlcHud.refuse(WRONG_PREIMAGE); return false; }
    world.htlc.solved = true; salons.frozen.coinIce.visible = false;
    fx.burst(COIN_AT.x, COIN_AT.y, COIN_AT.z, calm ? 8 : 26, iceShards(), 1.6);
    audio.cue("ice", COIN_AT.x, COIN_AT.z);
    htlcHud.openPay();
    return true;
  };
  const payHtlc = () => {
    if (!world.htlc.solved || bolt >= 0 || leaving || salon !== 1 || !pilot.player) return false;
    htlcHud.hold(); pilot.controls.reset(); pilot.setActive(false); hud.tooltip.hide();
    for (let i = 0; i < STREAKS; i++) { const a = Math.random() * Math.PI * 2; STREAK[i * 4] = Math.cos(a); STREAK[i * 4 + 1] = Math.sin(a); STREAK[i * 4 + 2] = 0.9 + Math.random() * 0.9; STREAK[i * 4 + 3] = Math.random(); }
    bolt = 0; factoryReady.commit();
    audio.cue("bolt", COIN_AT.x, COIN_AT.z);
    return true;
  };
  const boltFailed = () => {
    bolt = -1; salons.frozen.coin.glow = 1;
    if (!BL.deferred.stale) hud.toast("The Lightning Factory could not be opened · try again");
    // The card again, which holds the keys until it closes and hands the Ooga back (`htlcClosed`), or pays again.
    htlcHud.openPay();
  };
  const stepBolt = dt => {
    const f = salons.frozen, G = BL.factoryWindow.GLIDE;
    bolt += dt;
    const k = Math.min(1, bolt / BOLT_TIME);
    f.coin.glow = 1 + 2.4 * k * k; f.bolts.visible = true; f.bolts.glow = calm ? 1.4 : 1 + k + 5 * BL.blaze.flare(bolt, 0.6);
    if (leaving) return;
    // The Ooga was taken from the visitor mid-bolt (`accountChanged`) and its way out fell through: nobody to carry.
    if (!pilot.player) { bolt = -1; f.coin.glow = 1; return; }
    factoryReady.step(G.hurry);
    if (factoryReady.failed || bolt > G.wait) boltFailed();
    else if (bolt >= BOLT_TIME && factoryReady.ready) {
      world.pilot = pilot.player.traits.name;
      if (go("factory", "conduit", true)) { leaving = true; departing = "bolt"; } else { world.pilot = null; boltFailed(); }
    }
  };
  // The channel lines: each streak runs in along its own heading to the coin on the overlay, faster as the glow rises.
  const drawStreaks = (c, project) => {
    const s = project(COIN_AT.x, COIN_AT.y, COIN_AT.z);
    if (!s) return;
    const x = s.x, y = s.y, k = Math.min(1, bolt / BOLT_TIME), reach = Math.hypot(innerWidth, innerHeight) * 0.6, len = 30 + 120 * k;
    c.lineWidth = 2 + 2 * k; c.lineCap = "round";
    for (let i = 0; i < STREAKS; i++) {
      const o = i * 4, t = (bolt * STREAK[o + 2] * (1 + k) + STREAK[o + 3]) % 1, r = reach * (1 - t) + 18;
      c.globalAlpha = Math.min(1, 3 * t) * (0.35 + 0.65 * k); c.strokeStyle = i & 1 ? STREAK_ICE : STREAK_GOLD;
      c.beginPath(); c.moveTo(x + STREAK[o] * (r + len), y + STREAK[o + 1] * (r + len)); c.lineTo(x + STREAK[o] * r, y + STREAK[o + 1] * r); c.stroke();
    }
    c.globalAlpha = 1;
  };
  const roofLevel = () => salon===2;
  const highTerrace = (x,y,z) => salon<0 && x>=BL.pokerVault.WALL_X && Math.abs(z)<=BL.pokerTerrace.halfSpan && y>=BL.pokerVault.FOOT-.02;
  const roofApproach = () => avatar && highTerrace(avatar.root.position.x,avatar.root.position.y-avatar.baseY,avatar.root.position.z);
  const roofHeight = (x,z) => BL.pokerSalons.roofHeight(x,z,renderer.kind==="canvas2d");
  const onTerrace = (x, z) => salon < 0 && BL.pokerTerrace.contains(x, z);
  const terracePackAllowed = cave => cave === avatar && pilot.player === cave && !seated && !cave.camp.seat && !panel.focused && !leaving &&
    carry.phase === IDLE && !liftRide && !loungeChair && !bridgeTime && (roofLevel() || roofApproach() || salon === 0 || outdoors() && !belowTerrace());
  const packState = { owned: false, equipped: false, fuel: 0, blocked: false };
  const jetpackStatus = cave => {
    packState.owned = !!cave?.jetpackOwned;
    packState.equipped = !!cave?.jet;
    packState.fuel = cave?.jetFuel ?? 0;
    return packState;
  };
  const updateTerracePack = () => {
    const allowed = terracePackAllowed(avatar);
    if (avatar.jetpackOwned !== allowed) people.setJetpackOwnership(avatar, allowed);
    if (allowed && wantTerracePack && !avatar.jet) people.wearJetpack(avatar, BL.hubModels.jetpack(), BL.hubModels.jetFlame());
  };
  const toggleTerracePack = () => {
    if (!avatar || !terracePackAllowed(avatar)) return false;
    wantTerracePack = !avatar.jet;
    if (wantTerracePack) updateTerracePack();
    else people.removeJetpack(avatar);
    return true;
  };
  const nearbyTable = () => {
    if (pilot.player !== avatar || panel.focused || seated || salon >= 0 || leaving || carry.phase !== IDLE || photo.active || telescope.active) return -1;
    const p = avatar.root.position, models = BL.pokerModels;
    if (Math.abs(p.y - avatar.baseY) > .18) return -1;
    // Allow half a metre of open floor between the walker's body and a chair's collision shell.
    const gap = avatar.bodyRadius + .55, reach = models.CHAIR_RADIUS + gap;
    for (let i = 0; i < models.TABLES.length; i++) {
      const t = models.TABLES[i], dx = p.x - t.x, dz = p.z - t.z;
      if ((seatTable >= 0 && i !== seatTable) || Math.abs(dx) > models.TABLE_HX + gap || Math.abs(dz) > models.TABLE_HZ + gap) continue;
      for (const chair of models.SEATS) if ((dx - chair.x) ** 2 + (dz - chair.z) ** 2 <= reach * reach) return i;
    }
    return -1;
  };
  // The empty chair at the table stood at that the visitor faces, as `table * 9 + seat`, else -1: within the same reach
  // as the table's prompt, the chair within FACE_COS of straight ahead, no player (nor a live guest's figure) in it, and the visitor holding no seat anywhere; or, stood up during a hand they were dealt into, their own chair there.
  // The one faced best wins; one only to the side still counts, so Y beside an open seat sits in it.
  // An NPC's chair counts only faced squarely (NPC_COS): sat down in once the NPC is out of the hand (it walks off); while it
  // plays one, claimed at a live table (`claimSeat`), the NPC picked up out of it at a practice table.
  const FACE_COS = 0.2, NPC_COS = 0.8;
  const leavingSeat = () => seatTable >= 0 && pendingStand && !ghostSeat && !!session.live && !!session.live.serverDeals;
  const facedChair = () => {
    const i = nearbyTable();
    const own = leavingSeat() && seatTable === i;
    if (i < 0 || (seatTable >= 0 || pendingStand) && !own || !snapshots[i]) return -1;
    const models = BL.pokerModels, T = models.TABLES[i], p = avatar.root.position, ry = avatar.root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
    const reach = models.CHAIR_RADIUS + avatar.bodyRadius + .55, seats = snapshots[i].seats;
    let best = -1, top = FACE_COS;
    for (let j = 0; j < models.SEATS.length; j++) {
      const npc = !own && npcAt(i, j);
      if (own ? !seats[j] || seats[j].id !== HERO : npc ? !seats[j] || seats[j].claimed : seats[j]) continue;
      const dx = T.x + models.SEATS[j].x - p.x, dz = T.z + models.SEATS[j].z - p.z, d = Math.hypot(dx, dz);
      if (d > reach) continue;
      const facing = d < 1e-6 ? 1 : (dx * fx + dz * fz) / d;
      if (facing >= top && (!npc || facing >= NPC_COS)) { top = facing; best = j; }
    }
    return best < 0 ? -1 : i * 9 + best;
  };
  // The prompt at a table (`index`, -1 at none): the empty chair faced, if any, and watching its game (`watch`).
  // (`offeredAt`: when the button last changed between sitting down and picking up at the same chair; a press within
  // FLIP_MS of that was meant for what it said before, and does nothing)
  const FLIP_MS = 600;
  let offeredChair = -1, offeredTable = -1, offeredPick = false, offeredAt = -Infinity;
  const showTablePrompt = index => {
    const chair = index >= 0 ? facedChair() : -1, table = index >= 0 && seatTable < 0 && !(watching && selected === index) ? index : -1;
    const pick = chair >= 0 && npcPlays(index, chair % 9);
    if (chair === offeredChair && table === offeredTable && pick === offeredPick) return;
    if (chair === offeredChair && pick !== offeredPick) offeredAt = performance.now();
    tableSit.firstChild.data = !pick ? "Sit down" : served(index) ? "Claim seat" : "Pick up"; offeredPick = pick;
    offeredChair = chair; offeredTable = table; tablePrompt.hidden = chair < 0 && table < 0;
    tableSit.hidden = chair < 0; tableWatch.hidden = table < 0;
    if (index >= 0) tableQuestion.textContent = `Table ${index + 1} · ${BL.pokerEraTables.names[index]}` + (chair < 0 ? "" : `, seat ${chair % 9 + 1}`);
  };
  // A table's game followed from anywhere in the room (poker-seated.js `watch`): the one selected, while `watching`.
  let watching = false;
  // (an empty chair first, else one whose NPC is out of the hand, else at a live table one to claim)
  const openChair = i => {
    if (!snapshots[i]) return -1;
    const k = snapshots[i].seats.findIndex((p, k) => !p && !npcAt(i, k));
    if (k >= 0) return k;
    const out = snapshots[i].seats.findIndex((p, k) => !!p && p.bot && !p.claimed && !npcPlays(i, k));
    return out >= 0 || !served(i) ? out : snapshots[i].seats.findIndex(p => !!p && p.bot && !p.claimed);
  };
  const watch = i => {
    if (i >= 0 && (seated || seatTable >= 0)) { hud.toast(leavingSeat() ? "You're still leaving your last seat. Try again after this hand." : "Stand up first to watch another table."); return; }
    if (i >= 0 && session.live && i !== selected) { try { session.live.action("watch", i); } catch (e) { hud.toast(e.message); return; } }
    watching = i >= 0;
    if (watching) { if (quickWait !== i) quickWait = -1; selected = i; } else seatedUi.watch(null);
    updatePanel();
  };
  const pickFloorTable = index => {
    if (!pilot.player) { select(index); return; }
    // Seated, a click on a table is play, not a request for a seat: nothing to say.
    if (!seated && nearbyTable() !== index) hud.toast("Walk up to this table to sit down or watch.");
  };
  const nearScope = () => {
    const mount=salon===2?salons.roofScope:terraceScope, p=avatar.root.position;
    return !liftRide && Math.abs(p.y-avatar.baseY-(mount.station.y-1.62))<.4 && (salon===-1 || salon===2) && Math.hypot(p.x-mount.station.x,p.z-mount.station.z)<=2.65;
  };
  const useScope = () => {
    if (!pilot.player || seated || carry.phase !== IDLE || panel.focused || seatTable >= 0 || !nearScope()) {
      hud.toast("Walk up to the brass telescope on the terrace."); return;
    }
    telescope.open(salon===2?salons.roofScope:terraceScope);
  };
  const nearPhoto = () => {
    const at=BL.pokerClub.booth,p=avatar.root.position;
    return salon<0 && p.y-avatar.baseY<.4 && Math.hypot(p.x-at.x,p.z-at.z-3.52)<=2.9;
  };
  const usePhoto = () => {
    if(pilot.player && !seated && carry.phase===IDLE && !panel.focused && seatTable<0 && nearPhoto())photo.open();
    else hud.toast("Walk up to the brass portrait camera.");
  };
  const eastLimit = (p, inside) => Math.abs(p.z) < BL.pokerGlazing.OPEN || p.x > 25 && (Math.abs(p.z) <= BL.pokerTerrace.halfSpan || pilot?.player?.root.position.x > 25)
    ? BL.pokerTerrace.outer(p.z) - 0.2 : inside;
  const currentSalon = () => salon < 0 ? null : BL.pokerSalons.ROOMS[salon];
  // Treads overlap vertically. During a hop, query under the walker using the support
  // height from just before the crew step changes the hop and then the root position.
  let supportBeforeStep=0, startedInAir=false;
  const stairFeet=y=>avatar && (startedInAir || avatar.hop>0 || avatar.hopV>0) ? supportBeforeStep : y;
  // The walkway's gap at the bridge head: the strip within the deck's width between the walkway's own walk and the
  // balustrade's line, which the walkway's rule leaves out because the rail stands there either side of the gap.
  const headGap = (x,z,r) => { const C=BL.pokerCrossing; return z>C.HEAD_Z && z<C.HEAD_Z+1 && Math.abs(x-C.X)<=C.HALF-r; };
  // Overlap the hall walk limit and the outside edge of the coping. Restrict this
  // short connection to the clear aisle beside the bar and below the faceted crown.
  const barThreshold=(x,z)=>{
    const G=BL.pokerGlazing;
    return z<=G.barGlass.z && z>=-G.SILL.endOuter-.8 && Math.abs(x-G.barDoor.x)<G.barDoor.cut;
  };
  const barPassage = (ax,az,bx,bz,r,top) => {
    const G=BL.pokerGlazing;
    if(Math.min(az,bz)<-G.SILL.endOuter-r-.35 || Math.max(az,bz)>-35.5+r+.35)return false;
    return top<=Math.min(G.barHeadroom(Math.min(ax,bx)-r),G.barHeadroom(Math.max(ax,bx)+r));
  };
  const floorWalk = (ax,az,bx,bz,y,h,actor) => {
    if(actor===avatar){
      if(liftRide)return false;
      // A flyer can follow the walkway round the hall just as a walker can. The open terrace
      // still leads up onto the roof and its ground-level opening still leads into the casino.
      if(y>.18 && onTerrace(ax,az) && !onTerrace(bx,bz) && BL.pokerTerrace.promenadeClear(ax,az,bx,bz,actor.bodyRadius))return true;
      if(roofLevel() || highTerrace(ax,y,az)){
        const V=BL.pokerVault,R=BL.pokerSalons,c=R.ROOMS[2],r=actor.bodyRadius,shaft=V.LIFT;
        const deck=R.onDeck(bx,bz),bridge=R.onBridge(bx,bz);
        if(deck || bridge){
          if(y<c.y-.24)return false;
          if(y<c.y+1.05){
            if(!R.onDeck(ax,az) && !R.onBridge(ax,az))return false;
            if(bridge && Math.abs(bx-shaft.x)>2.15-r)return false;
            if(deck && (Math.abs(bx-c.x)>c.w/2-r-.18 || bz< -69.32+r ||
              bz> -37.18-r && Math.abs(bx-shaft.x)>2.15-r))return false;
          }
          return y>c.y+2 || R.clear(salons.solids[2],c,ax,az,bx,bz,r,false);
        }
        if(Math.abs(bz)>V.WALL_Z-r || bx < -V.WALL_X-BL.pokerFloor.WEST_EXTENSION+r)return false;
        if(bx>V.WALL_X && (Math.abs(bz)>BL.pokerTerrace.halfSpan-r || bx>BL.pokerTerrace.outer(bz)-r))return false;
        if(bx>=BL.pokerTerrace.inner)return true;
        if(Math.abs(bx-shaft.x)<shaft.half+r && Math.abs(bz-shaft.z)<shaft.half+r && y<c.y+4.2)return false;
        if(roofHeight(bx,bz)>y+.24)return false;
        return y>c.y+1.05 || !R.onDeck(ax,az) && !R.onBridge(ax,az);
      }
      if(salon<0){
        const stairs=BL.pokerVaultStairs,r=actor.bodyRadius, treadFeet=stairFeet(y);
        if((BL.pokerBasement.floorAt(ax,az,y)!==-Infinity || BL.pokerBasement.floorAt(bx,bz,y)!==-Infinity)){
          if(suiteVisit && !suiteVisit.clear(ax,bx,y,bz))return false;
          if(BL.pokerBasement.clear(ax,az,bx,bz,y,r))return true;
          // The rear landing overlaps the doorway. It still supports lateral travel outside the wall.
          if(Math.max(az,bz)>-34-r)return false;
        }
        if(stairs.heightAt(ax,az,treadFeet)!==-Infinity || stairs.heightAt(bx,bz,treadFeet)!==-Infinity){
          if(stairs.clear(ax,az,bx,bz,treadFeet,r))return true;
          if(y<-.06 || stairs.cutout(bx,bz,r))return false;
          // A level top landing opens to the terrace on its hall and forward sides.
          if(stairs.inMouth(ax,az,r) && bz>=-27.5 && (stairs.inMouth(bx,bz,0) ||
            BL.pokerTerrace.promenadeClear(bx,bz,bx,bz,r)))return true;
        }
        if(y<-.06 || stairs.cutout(bx,bz,r))return false;
      }
      if(salon<0 && y>=-.06 && y<BL.pokerTreasury.bounds.ceiling){
        const v=BL.pokerTreasury;
        if(barPassage(ax,az,bx,bz,actor.bodyRadius,y+h))return true;
        if(v.inside(ax,az) || v.inside(bx,bz) || v.throat(ax,az) || v.throat(bx,bz))
          return v.clear(ax,az,bx,bz,actor.bodyRadius);
      }
      if(y>.18 && onTerrace(ax,az) && !onTerrace(bx,bz))return false;
      if(salon<0 && terraceScope && !terraceScope.guestsClear(ax,az,bx,bz,actor.bodyRadius))return false;
      if(salon<=0){
        // Out on the crossing the bridge and the island are the crossing's to judge, the chapel the lounge's; the
        // walkway's gap at the bridge head lets a body through only within the deck's width.
        const C=BL.pokerCrossing,r=actor.bodyRadius,za=C.zoneAt(ax,az),zb=C.zoneAt(bx,bz);
        if(y+h>chapelCeiling(bx,bz,r))return false;
        if(za===C.ZONE.CHAPEL && zb===C.ZONE.CHAPEL)return BL.pokerSalons.loungeWalk(salons,ax,az,bx,bz,r);
        const walk=BL.pokerPromenade;
        // Through the side opening the new deck overlaps the original bridge's body-radius inset.
        if((za===C.ZONE.BRIDGE || zb===C.ZONE.BRIDGE) && Math.min(ax,bx)<=walk.joinX+r &&
          Math.max(ax,bx)<=C.X && Math.min(ax,bx)>=walk.joinX-2 &&
          Math.max(Math.abs(az-walk.joinZ),Math.abs(bz-walk.joinZ))<=walk.half-.10-r)
          return walk.railsClear(ax,az,bx,bz,r);
        if(za!==C.ZONE.HALL || zb!==C.ZONE.HALL){
          if(BL.offlineLoungePack && Math.min(az,bz)<C.LAND_Z+1)return false;
          return C.clear(ax,az,bx,bz,r) && BL.pokerSalons.loungeWalk(salons,ax,az,bx,bz,r);
        }
        const gapA=headGap(ax,az,r),gapB=headGap(bx,bz,r);
        if(gapA || gapB)return false;
      }
      if(salon<0 && barPassage(ax,az,bx,bz,actor.bodyRadius,y+h))return true;
      if(salon<0 && (promenade || onTerrace(ax,az))){
        if(BL.pokerTerrace.promenadeClear(ax,az,bx,bz,actor.bodyRadius))return true;
        if(promenade && !onTerrace(ax,az))return false;
      }
      if(salon>0) return BL.pokerSalons.clear(salons.solids[salon],currentSalon(),ax,az,bx,bz,actor.bodyRadius);
    }
    return BL.pokerModels.walkable(ax,az,bx,bz,y,h,actor);
  };
  const sectionalReach=1.9,seatedReach=1.55;
  let loungeChair=null,bridgeTime=0,bridgeHeight=0;
  // The stained glass room names what Action will do on the act button, never over the cursor: the same order as
  // `useNear` tries it. Null hands the button back to the pilot's own label.
  // The act button shows only with touch sticks, so a desktop visitor reads the same action as a line: "Space: sit",
  // or "<heirloom> · Space: look". Written on a change only; `actTitle` names the heirloom the label is about.
  let actPrompt=false,actShown="",actTitle="";
  const ACT_WORDS={"OPEN":"open","LIFT":"use the elevator","SIT":"sit","LIE DOWN":"lie down","STAND UP!":"stand up","TAKE PASS":"take the founder’s pass","LOOK":"look",
    "BUILD":"build","TAKE APART":"take apart","WET THE STONES":"wet the stones","CHOOSE ART":"choose the art","OPEN DOORS":"open the doors","TO THE BAR":"back to the bar",
    "TOP UP":"top up your chips for free","CHIPS":"ask about your chips","REPLAY":"replay","INSPECT":"inspect","UNLOCK":"try the padlock","PAY":"pay the pretend sat"};
  const showLoungeAct=act=>{
    const key=act?act+actTitle:"";
    if(key===actShown)return;
    actShown=key;
    const coarse=matchMedia("(pointer: coarse)").matches;
    if(!act){actPrompt=false;pilot.showAct();if(!coarse)hud.hideHint();return;}
    actPrompt=true;hud.setAct(act);
    if(!coarse)hud.hint(actTitle?`${actTitle} · Space: ${ACT_WORDS[act]}`:`Space: ${ACT_WORDS[act]}`,600000);
  };
  const boothReach=1.85;
  const canSitOutside=()=>salon<0 && pilot.player===avatar && !seated && !panel.focused && !liftRide &&
    carry.phase===IDLE && !scripted() && !telescope.active && !photo.active && !avatar.camp.seat &&
    onTerrace(avatar.root.position.x,avatar.root.position.z) && Math.abs(avatar.root.position.y-avatar.baseY)<.16;
  const boothSeatAt=(x,z,reach)=>{
    let nearest=null,distance=reach**2;
    for(const {seat} of terraceScope.seatNodes){
      const d=(x-seat.x)**2+(z-seat.z)**2;
      if(d<=distance){nearest=seat;distance=d;}
    }
    return nearest;
  };
  const nearbyBoothSeat=()=>canSitOutside()?boothSeatAt(avatar.root.position.x,avatar.root.position.z,boothReach):null;
  const sitAtBooth=seat=>{
    if(avatar.camp.seat?.kind==="booth")return people.standPlayer(avatar);
    const p=avatar.root.position;
    if(!canSitOutside() || Math.hypot(p.x-seat.x,p.z-seat.z)>boothReach)return false;
    const seatedHere=people.sitPlayer({kind:"booth",x:seat.x,y:.61,z:seat.z,ry:seat.ry,
      floor:0,walkAt:{x:p.x,z:p.z}});
    if(seatedHere){
      pilot.controls.reset();
      pilot.turnToward(seat.pit.x,.67,seat.pit.z);
    }
    return seatedHere;
  };
  // Spectator furniture is independent of poker table seats. Its world coordinates include the roof deck's height.
  const visitorSeatReach = 1.75;
  const visitorSeatAt = (seats, x, z, reach, node = null, free = false) => {
    let best = null, limit = reach * reach;
    for (const seat of seats) {
      if (node && seat.node !== node) continue;
      const d = (x - seat.x) ** 2 + (z - seat.z) ** 2;
      if (d > limit) continue;
      if (free && visitorSeatTaken(seat)) continue;
      best = seat; limit = d;
    }
    return best;
  };
  const visitorSeatTaken = seat => {
    const bodies = remotes.actors();
    for (const other of bodies) {
      if (Math.abs(other.y - seat.floor) < 1 && (other.x - seat.x) ** 2 + (other.z - seat.z) ** 2 < .45 ** 2) return true;
    }
    return false;
  };
  const nearbyVisitorSeat = (node = null) => {
    if (pilot.player !== avatar || blackjack?.active || seated || avatar.camp.seat || panel.focused || leaving || seatTable >= 0 || claim >= 0 ||
        carry.phase !== IDLE || liftRide || promenade || photo.active || telescope.active || (salon !== -1 && salon !== 2)) return null;
    const p = avatar.root.position, roof = roofLevel();
    if (Math.abs(p.y - avatar.baseY - (roof ? currentSalon().y : 0)) > .10 || roof && !BL.pokerSalons.onDeck(p.x, p.z)) return null;
    return visitorSeatAt(roof ? salons.roofSeats : room.wallSeats, p.x, p.z, visitorSeatReach, node, true);
  };
  const sitOnFurniture = seat => {
    const p = avatar.root.position;
    if (!people.sitPlayer({ kind: "spectator", place: seat, hipLift: BL.pokerModels.SIT_HIP,
        poseLegs: BL.pokerModels.spectatorLegs, x: seat.x, y: seat.floor + seat.top, z: seat.z, ry: seat.yaw,
        floor: seat.floor, walkAt: { x: p.x, z: p.z } })) return false;
    pilot.controls.reset();
    pilot.turnToward(seat.x + 4 * Math.sin(seat.yaw), seat.floor + 1, seat.z + 4 * Math.cos(seat.yaw));
    return true;
  };
  const tapFurniture = node => {
    if (avatar.camp.seat?.place?.node === node) { people.standPlayer(avatar); return; }
    const seat = nearbyVisitorSeat(node);
    if (seat) sitOnFurniture(seat);
    else hud.toast("Walk up to a free seat");
  };
  const loungeAct=()=>{
    actTitle="";
    if(!pilot.player || salons.heirlooms?.modal || carry.phase!==IDLE || scripted() || liftRide || avatar.jet && avatar.hop>.18)return null;
    if(salon!==0){
      if(roofLevel()){
        const q=BL.highRollers.near(avatar.root.position.x,avatar.root.position.z);
        if(q){actTitle=q.label;return "OPEN";}
      }
      const feet=avatar.root.position,suite=suiteVisit?.near(feet.x,feet.y-avatar.baseY,feet.z)??-1;
      if(suite>=0 && seatTable<0 && !seated){actTitle=BL.pokerBasement.suites[suite].label;return "OPEN";}
      if(avatar.camp.seat?.kind==="booth" || avatar.camp.seat?.kind==="spectator")return "STAND UP!";
      const seat = nearbyVisitorSeat();
      if (seat) { actTitle = seat.label; return "SIT"; }
      // The chair faced is sat in from its prompt's Sit down (Y from a keyboard), never the act button.
      if(nearbyBoothSeat()){actTitle="Terrace booth";return "SIT";}
      if(bolt<0 && nearCoin()){actTitle="Frozen coin";return world.htlc.solved?"PAY":"UNLOCK";}
      if(nearCashier()){actTitle="Cashier";return chipRest>=0 && chipRest<freeTotal()?"TOP UP":"CHIPS";}
      const station=nearbyStation();
      if(station>=0){actTitle=BL.pokerTreasury.stations[station][0];return "INSPECT";}
      const ice=nearIce();
      if(ice){actTitle=ice==="replay"?"Ice chain":ice==="signer"?"Offline signer":"Vault block record";return ice==="replay"?"REPLAY":"INSPECT";}
      const i=roofLevel()?5:2;
      if(!seated && !panel.focused && seatTable<0 && doorAvailable(i) && doorDistance(i,avatar.root.position)<=2.9){
        actTitle=doorHint(i);return "LIFT";
      }
      return null;
    }
    if(loungeChair)return loungeChair.node.chaiseExtension?"LIE DOWN":"STAND UP!";
    if(onChaise())return null;
    const p=avatar.root.position,pass=salons.targets[6];
    if(pass.visible && Math.abs(p.x-pass.position.x)<.62 && Math.abs(p.z-pass.position.z)<1.65)return "TAKE PASS";
    const prop=salons.heirlooms.near(p,1.80);
    if(prop){actTitle=prop.title;return prop.actLabel?.()||(prop.use?(prop.built()?"TAKE APART":"BUILD"):"LOOK");}
    const chair=chairNear();
    if(chair)return fromFoot(chair)?"LIE DOWN":"SIT";
    const door=nearDoor();
    if(door===3)return "TO THE BAR";
    if(door===6)return "TAKE PASS";
    return null;
  };
  const finishBridgePose=()=>{
    if(!bridgeTime)return;
    avatar.root.position.y=bridgeHeight;avatar.root.rotation.x=0;
    BL.pokerModels.standPose(avatar);bridgeTime=0;
  };
  const chaiseRotation=BL.math.quat.fromEuler(BL.math.quat.create(),-1.48,Math.PI,0);
  const chaiseRest=new Int16Array([0,2,255,0,0,0]),chaiseHead=new Float64Array(3);
  const onChaise=()=>avatar?.camp.seat?.kind==="chaise";
  const standLounge=()=>{
    if(onChaise()){people.standPlayer(avatar);return;}
    if(!loungeChair)return;
    const p=avatar.root.position;
    p.x=loungeChair.x;p.z=loungeChair.z;p.y=avatar.baseY;BL.pokerModels.standPose(avatar);loungeChair=null;
  };
  // In this room the foot of each chaise projects toward the hearth, along -z.
  const seatGap=(chair,p,r)=>Math.hypot(p.x-r.x-chair.position.x,
    Math.max(0,p.z-r.z-chair.position.z,r.z+chair.position.z-chair.chaiseExtension-p.z));
  const chairNear=()=>{
    if(salon!==0 || !pilot.player)return null;
    const r=currentSalon(),p=avatar.root.position;
    let best=null,d=sectionalReach;
    for(const n of salons.chairs){
      const gap=seatGap(n,p,r);
      if(gap<d){best=n;d=gap;}
    }
    return best;
  };
  const fromFoot=chair=>chair.chaiseExtension && currentSalon().z+chair.position.z-avatar.root.position.z>.80;
  const seatAction=chair=>{
    if(onChaise())return "Stand up";
    if(loungeChair)return chair===loungeChair.node && chair.chaiseExtension?"Lie down on the chaise":"Stand up";
    return fromFoot(chair)?"Lie down on the chaise":"Sit on the sectional";
  };
  const chaisePose=cave=>{
    cave.root.quaternion=chaiseRotation;
    BL.pokerModels.bendKnees(cave.parts,false);
    if(cave.sleepHead){
      const head=cave.parts.head.position,p=cave.root.position;
      BL.math.quat.rotateVec(chaiseHead,chaiseRotation,head.x,head.y+cave.traits.height*3.5/16,head.z);
      cave.sleepHead.x=p.x+chaiseHead[0];cave.sleepHead.y=p.y+chaiseHead[1];cave.sleepHead.z=p.z+chaiseHead[2];
    }
    cave.parts.legL.rotation.x=cave.parts.legR.rotation.x=-.09;
    cave.parts.armL.rotation.x=cave.parts.armR.rotation.x=-.15;
  };
  const heirloomInReach=prop=>{
    if(salon!==0 || !pilot.player)return false;
    if(prop.use && (loungeChair || onChaise()))return false;
    return salons.heirlooms.distance(avatar.root.position,prop)<=(prop.reach??(loungeChair || onChaise()?seatedReach:2.1));
  };
  const useHeirloom=prop=>{
    if(!pilot.player || salon!==0 || !prop)return;
    if(!heirloomInReach(prop)){hud.toast("Step closer to the "+prop.title.toLowerCase());return;}
    pilot.controls.reset();
    // A keepsake with its own action (`act`) says what happened; with nothing to do it is read instead.
    const said=prop.act?.();
    if(said){hud.toast(said);return;}
    if(prop.use){
      const r=currentSalon(),p=avatar.root.position,x=r.x+prop.node.position.x,z=r.z+prop.node.position.z;
      if(!prop.use(fitted=>{
        audio.cue("wood",x,z);hud.toast(fitted?"The lantern bridge fits together.":"The span is ready to build again.");
      }))return;
      finishBridgePose();bridgeHeight=p.y;bridgeTime=1.24;avatar.root.rotation.y=Math.atan2(x-p.x,z-p.z);return;
    }
    finishBridgePose();salons.heirlooms.open(prop,pilot);
  };
  const useLoungeItem=()=>{
    // The pass first: it goes once taken, and the wooden bridge reaches over its side of the table.
    const p=avatar.root.position,pass=salons.targets[6];
    if(pass.visible && Math.abs(p.x-pass.position.x)<.62 && Math.abs(p.z-pass.position.z)<1.65){useDoor(6);return true;}
    const prop=salons.heirlooms.near(p,1.80);
    if(prop){useHeirloom(prop);return true;}
    return false;
  };
  const sitLounge=chair=>{
    if(!chair || !pilot.player || salon!==0 || avatar.hop>.18)return;
    if(onChaise() || loungeChair && (chair!==loungeChair.node || !chair.chaiseExtension)){standLounge();return;}
    const r=currentSalon(),p=avatar.root.position,x=r.x+chair.position.x,z=r.z+chair.position.z;
    if(seatGap(chair,p,r)>sectionalReach){hud.toast("Step closer to the sectional");return;}
    if(chair.chaiseExtension && (loungeChair || fromFoot(chair))){
      // The shared lying-seat controller uses the posed head for first person
      // and restores the approach position on movement, action, or release.
      if(loungeChair)standLounge();
      const h=avatar.traits.height,seat={kind:"chaise",lying:true,keepEquipment:true,
        x,y:BL.pokerModels.SEAT_TOP+.13*h,z:z-.99*h,ry:chair.rotation.y,
        floor:r.y,walkAt:{x:p.x,z:p.z}};
      if(people.sitPlayer(seat)){
        pilot.controls.reset();chaisePose(avatar);
        hud.toast("Lying on the chaise · move or use Action to stand");
      }
      return;
    }
    loungeChair={x:p.x,z:p.z,node:chair};
    p.x=x;p.z=z;p.y=BL.pokerModels.sitY(avatar.traits.height);avatar.root.rotation.y=chair.rotation.y;
    pilot.controls.reset();BL.pokerModels.sitPose(avatar);
    const tabletop=salons.heirlooms.near(p,seatedReach);
    if(tabletop){
      const v=tabletop.anchor || tabletop.node.position;
      pilot.turnToward(r.x+v.x,r.y+v.y+.15,r.z+v.z);
    }else pilot.turnToward(r.x,1.4,r.z-r.d/2+1);
    hud.toast(chair.chaiseExtension?"Use Action again to lie down · move to stand":"Move or use the sectional to stand");
  };
  const ground = (x,z,from,to,actor) => {
    if(actor && actor!==avatar)return 0;
    if(liftRide || tubeRise>0)return avatar.root.position.y-avatar.baseY;
    if(roofLevel() || roofApproach())return x>=BL.pokerTerrace.inner?0:roofHeight(x,z);
    if(salon<0 && avatar){
      const feet=Number.isFinite(from)?from:avatar.root.position.y-avatar.baseY;
      const level=BL.pokerBasement.floorAt(x,z,feet);
      if(level!==-Infinity)return level;
      const stair=BL.pokerVaultStairs.heightAt(x,z,stairFeet(feet));
      if(stair!==-Infinity)return stair;
    }
    if(salon<0 && (BL.pokerTreasury.inside(x,z) || BL.pokerTreasury.throat(x,z)))return 0;
    if(salon<=0){
      // The deck stands level with the walkway, the island's top 4 cm under it.
      const C=BL.pokerCrossing,zone=C.zoneAt(x,z);
      if(zone===C.ZONE.BRIDGE)return C.DECK_Y;
      if(zone!==C.ZONE.HALL)return 0;
    }
    if(salon<0){
      const height=BL.pokerPromenade.heightAt(x,z);
      if(height!==-Infinity)return height;
    }
    if(promenade || salon<0 && barThreshold(x,z))return BL.pokerGlazing.TERRACE.top;
    return salon>=0?currentSalon().y:0;
  };
  // Match the flying body's headroom to the arched doorway and the stone vault above the nave.
  const chapelCeiling = (x,z,radius) => {
    const C=BL.pokerCrossing;
    if(z>C.FRONT_Z+C.SURROUND.out+radius || z<C.BACK_Z || Math.abs(x-C.X)>C.CHAPEL.w/2)return Infinity;
    if(z>=C.FRONT_Z-.42-radius && Math.abs(x-C.X)<=C.DOOR_HALF+radius)
      return BL.pokerLoungeDoor.crown(Math.abs(x-C.X)+radius);
    if(z>=C.FRONT_Z)return Infinity;
    const room=BL.pokerSalons.ROOMS[0];
    return room.y+BL.pokerLoungeStone.ceilingAt(room,x-room.x,z-room.z);
  };
  const salonClamp = (p, r, margin) => {
    p.x = clamp(p.x, r.x - r.w / 2 + margin, r.x + r.w / 2 - margin);
    p.z = clamp(p.z, r.z - r.d / 2 + margin, r.z + r.d / 2 - margin);
    let ceiling = r.h - 0.3;
    if(salon===0)ceiling=BL.pokerLoungeStone.ceilingAt(r,p.x-r.x,p.z-r.z)-.30;
    if (salon === 1) {
      // Keep the camera inside the inscribed arch, including the lower folds at its sides.
      const radius = r.w / 2 - 0.85;
      p.x = clamp(p.x, r.x - radius + margin, r.x + radius - margin);
      const dx = (p.x - r.x) / radius;
      ceiling = (r.h - 0.77) * Math.sqrt(1 - dx * dx) - 0.22;
      p.z = clamp(p.z, r.z - r.d / 2 + 0.4, r.z + r.d / 2 - 0.4);
    }
    p.y = clamp(p.y, r.y + 0.55, r.y + ceiling);
  };
  const doorAvailable = i => (!promenade || i===1 && inTreasury()) && !liftRide && salons.targets[i].visible && BL.pokerSalons.DOORS[i][0] === salon;
  const doorDistance=(i,p)=>{
    const t=salons.targets[i].position;
    if(Math.abs(p.y-avatar.baseY-(currentSalon()?.y || 0))>1)return Infinity;
    return Math.hypot(p.x-t.x,p.z-t.z);
  };
  const nearDoor = () => {
    if (seated || !avatar || !salons) return -1;
    const p = avatar.root.position;
    let best = -1, dist = 2.9;
    for (let i = 0; i < salons.targets.length; i++) {
      if (!doorAvailable(i)) continue;
      const d=doorDistance(i,p);
      if (d < dist) { best = i; dist = d; }
    }
    return best;
  };
  const doorHint = i => {
    const den = game.state.emberDen;
    if (i === 1 && !game.coldStorageOpen()) return "Cold Storage · find the founder’s pass or win a 100-chip pot or 100 chips at blackjack";
    if(i===2)return "High Rollers · 100,000 chips";
    if (i === 6) return den.pass ? "Founder’s pass · Cold Storage unlocked" : "Pick up the founder’s pass";
    return BL.pokerSalons.DOORS[i][6];
  };
  const useDoor = i => {
    if (!pilot.player || seated || carry.phase !== IDLE || panel.focused || seatTable >= 0) {
      hud.toast("Walk here with a free Ooga to use this door."); return;
    }
    const d = BL.pokerSalons.DOORS[i], p = avatar.root.position;
    if (!doorAvailable(i)) return;
    if (doorDistance(i,p) > 2.9) { hud.toast("Walk closer · " + doorHint(i)); return; }
    if (i === 6) { game.recordDen("pass"); showSalon(salon); hud.toast(doorHint(i)); return; }
    if(i===1 && !game.coldStorageOpen()){hud.toast(doorHint(i));return;}
    if(i===2 || i===5){
      if(BL.net.state.room!=="live"){hud.toast("Sign in to ride the High Rollers lift.");return;}
      BL.net.callLift(i===2?0:15.2);
      return;
    }
    arrive(i);
  };
  // Within reach of the offline edition's plaque by the bridge head, on the deck, while its art is still to choose.
  const nearPackControl = () => !!packControl && !!BL.offlineLoungePack && pilot.player === avatar && !seated &&
    Math.hypot(avatar.root.position.x - packControl.position.x, avatar.root.position.z - packControl.position.z) < 2.2;
  // The offline edition's lounge art: the visitor picks lounge.roompack while the pilot waits. The promise settles on
  // whether a pack loaded (false when the visit ended or the pick failed); null while a pick is already open.
  const chooseLoungePack = () => {
    if(BL.offlineLoungePack.choosing)return null;
    pilot.setActive(false);
    const activeVisit=visit;
    return BL.offlineLoungePack.choose().then(loaded=>{
      if(activeVisit!==visit)return false;
      pilot.setActive(true);
      if(loaded){packGate.visible=packControl.visible=false;hud.toast("The chapel's art is here · walk on over the bridge");}
      return loaded;
    }).catch(()=>{
      if(activeVisit===visit){pilot.setActive(true);hud.toast("Choose the lounge.roompack supplied with this offline edition.");}
      return false;
    });
  };
  const arrive = i => {
    const d=BL.pokerSalons.DOORS[i];
    salon = d[1]; showSalon(salon); const r = currentSalon();
    // The vault is sealed in opaque ice and the camera stays inside its arch.
    // Cull the exterior branches together while their tables and live events keep time.
    room.root.visible = terraceScope.root.visible = cosmos.root.visible = mirror.glass.parent.visible = salon !== 1;
    atClub=salon===2;
    const position = { x: d[4] + (r ? r.x : 0), y: r ? r.y : 0, z: d[5] + (r ? r.z : 0) };
    pilot.navigate({ position, yaw: salon < 0 || i === 2 ? Math.PI : 0, pitch: 0.2, dist: 3 });
    keepCameraInside(); hud.setAreaLabel(r ? r.name : "Ember Den"); hud.toast(r ? r.name : "Ember Den");
  };
  const motionPose={},carPose={};
  const applyMotion=(body,pose)=>{
    const p=body.root.position;
    p.x=pose.x;p.y=pose.y+body.baseY;p.z=pose.z;
    body.root.rotation.x=pose.tilt;
  };
  const receiveRollers=msg=>{
    if(msg?.error){hud.toast(msg.error);return;}
    if(msg && rollerState && msg.revision<=rollerState.revision)return;
    const previous=rollerState?.held;
    if(previous && previous.id!==msg?.held?.id){
      const body=remotes.body(previous.id);
      if(body)body.root.rotation.x=0;
    }
    rollerState=msg;
    if(!msg)return;
    const id=BL.net.state.selfId,passenger=msg.trip?.riders.find(r=>r.id===id);
    if(passenger)liftRide={trip:msg.trip,passenger};
    else if(msg.held?.id===id)liftRide={held:msg.held};
    else if(liftRide)finishRide();
  };
  const finishRide=()=>{
    const ride=liftRide;
    liftRide=null;avatar.root.rotation.x=0;
    const upper=ride.trip?.to===15.2;
    salon=upper?2:-1;atClub=upper;showSalon(salon);
    const x=ride.held?4.5:-16+ride.passenger.dx,z=ride.held?-26:upper?-38.5:-27.5;
    pilot.navigate({position:{x,y:upper?15.2:0,z},yaw:upper?0:Math.PI,pitch:.18,dist:3});
    hud.setAreaLabel(upper?"High Rollers":"Ember Den");
  };
  const stepLift=()=>{
    const now=BL.net.serverNow(),ride=liftRide,m=BL.rollerMotion;
    if(now>=(ride.held?.end ?? ride.trip.end)){finishRide();return;}
    if(ride.held)m.caught(ride.held,now,motionPose);
    else m.rider(ride.trip,ride.passenger,now,motionPose);
    avatar.hop=avatar.hopV=0;applyMotion(avatar,motionPose);
  };
  const showRollers=dt=>{
    const s=rollerState;
    if(!s)return;
    const now=BL.net.serverNow(),m=BL.rollerMotion;
    if(s.trip){
      m.cabin(s.trip,now,carPose);
      salons.liftPose(carPose.y,carPose.open,carPose.phase==="boarding" && s.trip.riders.length>0);
      for(const r of s.trip.riders){
        const body=remotes.body(r.id);
        if(body){m.rider(s.trip,r,now,motionPose);applyMotion(body,motionPose);}
      }
    }else salons.liftPose(s.floor,1);
    for(const n of room.vault.impact)n.visible=!s.pane.broken;
    for(let i=0;i<s.guards.length;i++){
      const g=s.guards[i],rig=salons.guards[i],p=rig.root.position;
      if(!rig.root.visible)continue;
      const held=s.held?.guard===i && now<s.held.release;
      if(held){
        m.caught(s.held,now,motionPose);
        p.x=motionPose.x-.5;p.z=motionPose.z;rig.root.rotation.y=Math.PI/2;
      }else{
        const z=m.patrol(g,i,now);
        if(p.x!==g.x || p.z!==z)rig.root.rotation.y=Math.atan2(g.x-p.x,z-p.z);
        p.x=g.x;p.z=z;
      }
      let speed=g.target ? 3.8 : g.patrol ? .37 : 0;
      if(held)speed=now-s.held.start>1150 && now<s.held.release-550 ? 4 : 0;
      rig.poseManaged(dt,p.x,m.height,p.z,rig.root.rotation.y,speed,false,true);
      if(held){
        const lift=clamp((now-s.held.start)/350,0,1),throwing=clamp((now-s.held.release+550)/550,0,1);
        rig.parts.armR.rotation.x=-.6-1.71*lift-.64*throwing;
        rig.parts.armL.rotation.x=-.6-1.71*lift-.64*throwing;
      }
    }
    if(s.held){
      const body=remotes.body(s.held.id);
      if(body){m.caught(s.held,now,motionPose);applyMotion(body,motionPose);}
    }
  };
  const upperView = () => liftRide || roofLevel() || roofApproach();
  const clampUpper = p => {
    if(!liftRide && p.x<=BL.pokerVault.WALL_X && Math.abs(p.z)<=BL.pokerVault.WALL_Z)
      p.y=Math.max(p.y,BL.pokerVault.surfaceAt(p.x,renderer.kind==="canvas2d")+.26);
  };
  // The walkway and the terrace are one outdoors to the camera: while the Ooga stands on either, only the floor holds the
  // camera and its target, so stepping from one to the other moves neither (a camera trailing over the walkway was pulled
  // inside the terrace's end in a frame).
  // The bridge and the island are outdoors too, and so is the forecourt to a view the Ooga has walked in ahead of.
  const onCrossing = () => { const Z = BL.pokerCrossing.ZONE; return crossing === Z.BRIDGE || crossing === Z.ISLAND; };
  const inTreasury=()=>salon<0 && avatar && avatar.root.position.y-avatar.baseY>=-.06 && BL.pokerTreasury.inside(avatar.root.position.x,avatar.root.position.z);
  const outdoors = () => inTreasury() || promenade || onCrossing() || !!avatar && (onTerrace(avatar.root.position.x, avatar.root.position.z) || salon<0 && barThreshold(avatar.root.position.x,avatar.root.position.z));
  const undergroundCeiling=(x,z,feet,actor)=>actor===avatar && salon<0 && feet<-.07?
    Math.min(BL.pokerBasement.ceilingAt(x,z,feet),BL.pokerVaultStairs.ceilingAt(x,z,feet)):Infinity;
  const belowTerrace=()=>salon<0 && avatar && avatar.root.position.y-avatar.baseY<-.07;
  const clampStairView=(p,margin)=>{
    const a=avatar.root.position,feet=a.y-avatar.baseY, s=BL.pokerVaultStairs;
    if(BL.pokerBasement.floorAt(a.x,a.z,feet)!==-Infinity){
      if(!BL.pokerBasement.clear(a.x,a.z,p.x,p.z,feet,margin)){
        // Stop the camera before the first obstruction. Snapping it onto the walker
        // can put the eye and look target at exactly the same point beside a table.
        const dx=p.x-a.x,dz=p.z-a.z;
        let near=0,far=1;
        for(let i=0;i<9;i++){
          const mid=(near+far)/2;
          if(BL.pokerBasement.clear(a.x,a.z,a.x+dx*mid,a.z+dz*mid,feet,margin))near=mid;
          else far=mid;
        }
        p.x=a.x+dx*near;p.z=a.z+dz*near;
      }
      const ceiling=Math.min(BL.pokerBasement.ceilingAt(a.x,a.z,feet),BL.pokerBasement.ceilingAt(p.x,p.z,feet));
      p.y=clamp(p.y,feet+margin,ceiling-margin);return;
    }
    const support=stairFeet(feet);
    if(s.heightAt(p.x,p.z,support)===-Infinity){
      const dx=p.x-a.x,dz=p.z-a.z;
      let near=0,far=1;
      for(let i=0;i<9;i++){
        const mid=(near+far)/2;
        if(s.heightAt(a.x+dx*mid,a.z+dz*mid,support)!==-Infinity)near=mid;
        else far=mid;
      }
      p.x=a.x+dx*near;p.z=a.z+dz*near;
    }
    p.y=clamp(p.y,feet+margin,Math.min(feet+2.7,s.ceilingAt(a.x,a.z,support),s.ceilingAt(p.x,p.z,support))-margin);
  };
  const clampTarget = p => { if(belowTerrace()){clampStairView(p,.40);return;} if(promenade){p.y=Math.max(.5,p.y);return;} if(upperView()){clampUpper(p);return;} if(outdoors() || salon===0 && p.z >= BL.pokerCrossing.FRONT_Z){p.y=Math.max(.5,p.y);return;} if (salon > 0 || salon===0) { salonClamp(p, currentSalon(), 0.6); return; } p.x = clamp(p.x, -22 - BL.pokerFloor.WEST_EXTENSION, eastLimit(p, 22)); p.z = clamp(p.z, -34, 34); p.y = clamp(p.y, 0.5, onTerrace(p.x,p.z)?Infinity:7); };
  // On the island the camera keeps the ray from the Ooga's head (or the target, with no Ooga driven) to itself clear of
  // what stands solid there in 3D (`pokerLoungeExterior.solids`): the chapel to its eaves and roof, the buttress piers to
  // their tops, the parapet round the rim and the newels at its gap, and the island under its top, so the rock only where
  // the ray would pass under the ground inside the rim (a camera swung out over the parapet, over the void, looking down
  // at the roots or back at the chapel, is wanted). Each is `ISLE_CLEAR` wider (the low ones
  // `ISLE_LOW`, but never more than half the head's distance from it), and one the head stands in is passed by. A blocked camera comes in along its ray, but never nearer than
  // `ISLE_NEAR`: there it holds that distance and rises (the look's pitch with it) to the lowest angle that clears, at
  // most `ISLE_CAP`. It is a continuous function of where things stand and of the view asked for, so nothing drifts.
  // `ISLE_CAP` is set by a walker pressed to the nave's wall (the piers stop a body short of themselves): a head r from
  // the wall keeps r / 2 from its grown face, so the camera must stand within that of straight over the head, acos(r / 7)
  // (1.524 for the widest Ooga, r 0.33). The cap clears any body radius over 0.11 m: its line stands 3.5 cos(cap), 5.5 cm, out from the
  // head, inside the pilot's own pitch limit (a hair under straight down).
  const ISLE_CLEAR = .3, ISLE_LOW = .15, ISLE_NEAR = 3.5, ISLE_CAP = 1.555, HEAD_UP = 1.2;
  // Canvas 2D sorts the bridge LITE_BIAS nearer than its centres (poker-crossing-models.js); the Ooga walking it sorts as
  // much nearer with it, or the slab under its feet paints over its legs. The renderer sorts each node by its own
  // depthBias, so every node under the walker carries it: the subtree is walked each frame (`biasWalker`, after the
  // crew's update), a node joining it is shifted, and one no longer under it
  // (dropped swag, a carried thing put down, the walker off the bridge) is shifted back. `deckBiased` holds the nodes so
  // shifted, each marked with the frame's `deckMark` while it stays under the walker.
  const deckBiased = [];
  let deckMark = 0, hallSide = null, hallHidden = false;
  const markDeck = (n, b) => {
    if (!n.deckBias) { n.depthBias = (n.depthBias || 0) - b; deckBiased.push(n); }
    n.deckBias = deckMark;
    const c = n.children;
    for (let i = 0; i < c.length; i++) markDeck(c[i], b);
  };
  const biasWalker = (off = false) => {
    const want = !off && renderer.kind === "canvas2d" && crossing === BL.pokerCrossing.ZONE.BRIDGE && pilot.player ? pilot.player.root : null;
    if (!want && !deckBiased.length) return;
    const b = BL.pokerCrossingModels.LITE_BIAS;
    deckMark = deckMark % 1e9 + 1;
    if (want) markDeck(want, b);
    for (let i = deckBiased.length - 1; i >= 0; i--) {
      const n = deckBiased[i];
      if (n.deckBias === deckMark) continue;
      n.depthBias += b; n.deckBias = 0;
      deckBiased[i] = deckBiased[deckBiased.length - 1]; deckBiased.pop();
    }
  };
  const islandView = () => crossing === BL.pokerCrossing.ZONE.ISLAND && salon < 0;
  // One plane a·q <= c of a convex solid narrowing `clip`'s entry and exit along a segment.
  const clip = { t0: 0, t1: 1, inside: true };
  const clipPlane = (ax, ay, az, c, hx, hy, hz, dx, dy, dz) => {
    const num = c - (ax * hx + ay * hy + az * hz), den = ax * dx + ay * dy + az * dz;
    if (num < 0) clip.inside = false;
    if (Math.abs(den) < 1e-12) { if (num < 0) clip.t1 = -1; return; }
    const t = num / den;
    if (den > 0) { if (t < clip.t1) clip.t1 = t; } else if (t > clip.t0) clip.t0 = t;
  };
  // The island's outline grown by g on each half-size, at t along the segment held in `edgeRay`, as
  // |x/(a+g)|^n + |z/(b+g)|^n about its middle: 1 or under inside. Along a line its n-th root is a norm, so convex, and the
  // inside is one stretch of t: `edgeSpan` finds it in lo..hi (into `span`, t0 > t1 when there is none) by a ternary
  // search for the least value and a bisection each way from it.
  const edgeRay = { I: null, hx: 0, hz: 0, dx: 0, dz: 0 }, span = { t0: 1, t1: 0 }, band = { t0: 1, t1: 0 };
  const edgeSum = (t, g) => {
    const r = edgeRay, I = r.I;
    return Math.pow(Math.abs(r.hx + r.dx * t - I.cx) / (I.a + g), I.n) + Math.pow(Math.abs(r.hz + r.dz * t - I.cz) / (I.b + g), I.n);
  };
  const edgeSpan = (g, lo, hi) => {
    span.t0 = 1; span.t1 = 0;
    if (lo > hi) return span;
    let a = lo, b = hi;
    for (let i = 0; i < 40; i++) { const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3; if (edgeSum(m1, g) < edgeSum(m2, g)) b = m2; else a = m1; }
    const m = (a + b) / 2;
    if (edgeSum(m, g) > 1) return span;
    let p = lo, q = m;
    if (edgeSum(lo, g) > 1) for (let i = 0; i < 30; i++) { const k = (p + q) / 2; if (edgeSum(k, g) > 1) p = k; else q = k; }
    else q = lo;
    span.t0 = q; p = m; q = hi;
    if (edgeSum(hi, g) > 1) for (let i = 0; i < 30; i++) { const k = (p + q) / 2; if (edgeSum(k, g) <= 1) p = k; else q = k; }
    else p = hi;
    span.t1 = p;
    return span;
  };
  // The stretch of t in 0..hi at which the segment's height lies between y0 and y1, into `band`.
  const yBand = (hy, dy, y0, y1, hi) => {
    if (Math.abs(dy) < 1e-9) { const on = hy > y0 && hy < y1; band.t0 = on ? 0 : 1; band.t1 = on ? hi : 0; return band; }
    let u = (y0 - hy) / dy, v = (y1 - hy) / dy;
    if (u > v) { const w = u; u = v; v = w; }
    band.t0 = Math.max(0, u); band.t1 = Math.min(hi, v);
    return band;
  };
  // The first t in p0..p1 (a stretch inside the parapet) that is out of its gap, or `hit` when none comes before it. The
  // gap is the column |x - gx| < gap - c on the north side; the parapet the head stands in (t 0) is passed by.
  const parapetFrom = (I, p0, p1, hit, c) => {
    if (p0 >= hit) return hit;
    const r = edgeRay, g = I.gap - c;
    let t = p0;
    if (g > 0) {
      let g0 = 1, g1 = 0;
      if (Math.abs(r.dx) < 1e-9) { if (Math.abs(r.hx - I.gx) < g) { g0 = -Infinity; g1 = Infinity; } }
      else { g0 = (I.gx - g - r.hx) / r.dx; g1 = (I.gx + g - r.hx) / r.dx; if (g0 > g1) { const w = g0; g0 = g1; g1 = w; } }
      if (t >= g0 && t < g1 && r.hz + r.dz * t > I.cz) t = g1;
    }
    return t > p1 || t <= 0 || t >= hit ? hit : t;
  };
  // The first t under `hit` at which the segment meets the island under its top or its parapet round the rim
  // (`pokerLoungeExterior.solids`'s `isle`), both low, so each `ISLE_LOW` wider; the gap and the void past the rim are clear.
  const isleEdge = (I, hx, hy, hz, dx, dy, dz, hit) => {
    const c = ISLE_LOW, r = edgeRay;
    r.I = I; r.hx = hx; r.hz = hz; r.dx = dx; r.dz = dz;
    yBand(hy, dy, I.bottom - c, I.top + c, hit);
    if (band.t0 <= band.t1) { edgeSpan(c, band.t0, band.t1); if (span.t0 <= span.t1 && span.t0 > 0 && span.t0 < hit) hit = span.t0; }
    yBand(hy, dy, I.foot - c, I.top + I.h + c, hit);
    if (band.t0 > band.t1) return hit;
    edgeSpan(c, band.t0, band.t1);
    const o0 = span.t0, o1 = span.t1;
    if (o0 > o1) return hit;
    // Inside the outer face grown by c and outside the inner face shrunk by it: before the inner face and after it.
    edgeSpan(-(I.t + c), o0, o1);
    const i0 = span.t0, i1 = span.t1;
    if (i0 > i1) return parapetFrom(I, o0, o1, hit, c);
    if (i0 > o0) hit = parapetFrom(I, o0, i0, hit, c);
    if (o1 > i1) hit = parapetFrom(I, i1, o1, hit, c);
    return hit;
  };
  // The first t in 0..1 at which the segment (hx, hy, hz) + t (dx, dy, dz) meets the island's solids; 1 when clear.
  const isleHit = (hx, hy, hz, dx, dy, dz) => {
    const S = BL.pokerLoungeExterior.solids(BL.pokerSalons.ROOMS[0]), B = S.boxes, n = S.nave;
    let best = 1;
    for (let i = 0; i < B.length; i += 6) {
      // A box the head is inside is passed by; one it stands nearer than the clearance keeps half the head's distance,
      // so the ray still meets it and the camera rises rather than looking through it.
      const ox = Math.max(B[i] - hx, 0, hx - B[i + 3]), oy = Math.max(B[i + 1] - hy, 0, hy - B[i + 4]), oz = Math.max(B[i + 2] - hz, 0, hz - B[i + 5]);
      const out = Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (out === 0) continue;
      const c = Math.min(B[i + 1] > n.y0 && B[i + 4] > 2 ? ISLE_CLEAR : ISLE_LOW, out / 2);
      const x0 = B[i] - c, y0 = B[i + 1] - c, z0 = B[i + 2] - c, x1 = B[i + 3] + c, y1 = B[i + 4] + c, z1 = B[i + 5] + c;
      let t0 = 0, t1 = best;
      if (Math.abs(dx) < 1e-9) { if (hx <= x0 || hx >= x1) continue; } else { let u = (x0 - hx) / dx, v = (x1 - hx) / dx; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
      if (Math.abs(dy) < 1e-9) { if (hy <= y0 || hy >= y1) continue; } else { let u = (y0 - hy) / dy, v = (y1 - hy) / dy; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
      if (Math.abs(dz) < 1e-9) { if (hz <= z0 || hz >= z1) continue; } else { let u = (z0 - hz) / dz, v = (z1 - hz) / dz; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
      if (t0 <= t1 && t0 < best) best = t0;
    }
    const e = isleEdge(S.isle, hx, hy, hz, dx, dy, dz, best);
    if (e < best) best = e;
    // The nave: walls and the two roof slopes, a convex prism clipped plane by plane (Cyrus-Beck), each plane moved out by
    // the clearance along its normal; as with a box, passed by with the head inside it and held to half the head's
    // distance from its nearest plane when nearer than the clearance.
    const half = (n.x1 - n.x0) / 2, k = (n.ridge - n.eave) / half, kl = Math.hypot(1, k);
    const away = Math.max(n.x0 - hx, hx - n.x1, n.z0 - hz, hz - n.z1, n.y0 - hy, (hy + k * (hx - n.cx) - n.ridge) / kl, (hy - k * (hx - n.cx) - n.ridge) / kl);
    if (away <= 0) return best;
    const cn = Math.min(ISLE_CLEAR, away / 2), kn = kl * cn;
    clip.t0 = 0; clip.t1 = best; clip.inside = true;
    clipPlane(-1, 0, 0, -(n.x0 - cn), hx, hy, hz, dx, dy, dz); clipPlane(1, 0, 0, n.x1 + cn, hx, hy, hz, dx, dy, dz);
    clipPlane(0, 0, -1, -(n.z0 - cn), hx, hy, hz, dx, dy, dz); clipPlane(0, 0, 1, n.z1 + cn, hx, hy, hz, dx, dy, dz);
    clipPlane(0, -1, 0, -n.y0, hx, hy, hz, dx, dy, dz);
    clipPlane(k, 1, 0, n.ridge + k * n.cx + kn, hx, hy, hz, dx, dy, dz); clipPlane(-k, 1, 0, n.ridge - k * n.cx + kn, hx, hy, hz, dx, dy, dz);
    if (clip.t0 <= clip.t1 && clip.t0 < best) best = clip.t0;
    return best;
  };
  const islandPull = (p, mix) => {
    const driven = !!(pilot && pilot.player && avatar), at = driven ? avatar.root.position : camera.target;
    const hx = at.x, hy = at.y + (driven ? HEAD_UP : 0), hz = at.z, dx = p.x - hx, dy = p.y - hy, dz = p.z - hz;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return false;
    const t = isleHit(hx, hy, hz, dx, dy, dz);
    if (t >= 1) return false;
    const near = Math.min(len, ISLE_NEAR), flat = Math.hypot(dx, dz);
    if (t * len >= near || flat < 1e-6) { const s = Math.max(0, t); p.x = hx + dx * s; p.y = hy + dy * s; p.z = hz + dz * s; return true; }
    // Too near: hold `near` and rise round the head to the lowest angle that clears.
    const ux = dx / flat, uz = dz / flat, e0 = Math.atan2(dy, flat);
    const cap = Math.max(e0, ISLE_CAP), cc = Math.cos(cap), cs = Math.sin(cap);
    const tc = isleHit(hx, hy, hz, ux * cc * near, cs * near, uz * cc * near);
    let e = cap, d = near;
    if (tc < 1) d = Math.max(0, tc) * near;
    else {
      let lo = e0, hi = cap;
      for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2, c = Math.cos(m); if (isleHit(hx, hy, hz, ux * c * near, Math.sin(m) * near, uz * c * near) < 1) lo = m; else hi = m; }
      e = hi;
    }
    const c = Math.cos(e);
    p.x = hx + ux * c * d; p.y = hy + Math.sin(e) * d; p.z = hz + uz * c * d;
    if (pilot && !(mix > 0)) pilot.orbit.pitch += e - e0;
    return true;
  };
  const clampCamera = (p, mix) => {
    const x = p.x, y = p.y, z = p.z;
    if(belowTerrace()){clampStairView(p,.22);return x!==p.x || y!==p.y || z!==p.z;}
    if(promenade){p.y=Math.max(.35,y);return p.y!==y;}
    if(upperView()){clampUpper(p);return p.y!==y;}
    if(outdoors() || salon===0 && z >= BL.pokerCrossing.FRONT_Z){p.y=Math.max(.35,y);if(islandView())islandPull(p,mix);return p.x!==x||p.y!==y||p.z!==z;}
    // Stay inside the wall finishes and columns, with clearance for the camera's near plane.
    if (salon >= 0) { salonClamp(p, currentSalon(), 0.24); return p.x !== x || p.y !== y || p.z !== z; }
    p.x = clamp(x, -23 - BL.pokerFloor.WEST_EXTENSION, eastLimit(p, 23)); const edge = p.x > 25 ? BL.pokerTerrace.halfSpan - .2 : 35.7;
    // Over the terrace, as the Ooga walks in through the bay, the camera keeps the terrace's floor.
    p.z = clamp(z, -edge, edge); p.y = onTerrace(p.x,p.z) ? Math.max(.35, y) : clamp(y, 0.8, 8.5);
    return p.x !== x || p.y !== y || p.z !== z;
  };
  const keepCameraInside = () => {
    const p = camera.position, x = p.x, y = p.y, z = p.z;
    if (!clampCamera(p) || islandView()) return;
    // Orbit/overhead views supply their own look direction; retain it when stopping at a wall.
    camera.target.x += p.x - x; camera.target.y += p.y - y; camera.target.z += p.z - z;
  };
  const activeTable = () => session.tables[selected];
  const leaveFloor = () => { if (leaving) return; if (session.live && seatTable >= 0) { panel.notice("Stand between hands before leaving. You can walk the floor while connected."); return; } if (go("bifrost", null, true)) { leaving = true; departing = "floor"; } };
  // ---- Seated in 3D (#959 parts 9 and 14) -----------------------------------------------------------------------
  // Sitting down plays from the Ooga's own view in the chair: first person (`seatYaw` and `seatPitch` the look from
  // the chair, `peekK` how far its hands have lifted its cards), or the 2D panel opened
  // from the 3D HUD (poker-seated.js), whichever the visitor last chose. A peek bends the near half of the pair up, the
  // faces under it shown on this page alone, and goes to the room as one bit of the pose (`PEEK_BIT` of the visual
  // flags), so other pages draw the reach and the bend with nothing printed under it.
  // Only tables near the view (`nearTable`) pose their tells, lift their cards and show their turn marker; a table
  // further off keeps the figures, cards and chips of its last snapshot, still, while its tells' state runs on.
  const PEEK_BIT = 64, NEAR_IN = 13, NEAR_OUT = 16;
  // The one-handed chip shuffle (poker-chip-shuffle.js), made in `enter`: the visitor's own wish (`shuffleMine`), set by
  // a right-click on the view or the emote row's chip button, whenever they like while seated (players shuffle all the
  // time, on their turn too), paused by a peek and let go on standing up; it goes to the room as its pose's BIT, as a peek does.
  let shuffle = null, shuffleMine = false, shuffleOn = false, shuffleClock = 0, shuffleAsked = -Infinity;
  // Who sat at each chair as the shuffles last saw it (the visitor's Ooga or a remote's record), made in `enter`: a
  // chair that changes hands drops its shuffle at once, so a new sitter never inherits the last one's chips.
  let shuffleBy = null;
  // Ten chips are what a shuffle takes. A stack left with fewer ends it; a peek keeps one from starting and pauses one
  // under way (its chips stay where they are, `pause`); an all in only holds it until the hand
  // is over and the chips are back.
  const tooShort = k => chips.tables[(k / 9) | 0].chipsOf(k % 9) < BL.pokerChips.LEND;
  const waiting = k => {
    const s = snapshots[(k / 9) | 0], p = s && s.seats[k % 9];
    return chips.tables[(k / 9) | 0].stagePending || !!p && p.inHand && !p.folded && p.stack === 0 && !s.result;
  };
  const shuffleOver = () => !seated || heroChair < 0 || pendingStand || tooShort(heroChair) && !waiting(heroChair);
  const shuffleBlocked = () => peekK > 0 || shuffleOver();
  // A press starts one at most once every HOLD seconds, so neither a held key nor a spammed button floods the room.
  const toggleShuffle = () => {
    if (!shuffle || !shuffleMine && (shuffleClock - shuffleAsked < BL.pokerChipShuffle.HOLD || shuffleBlocked())) return false;
    shuffleAsked = shuffleClock; shuffleMine = !shuffleMine;
    return true;
  };
  const onShufflePress = e => {
    if (e.button !== 2 || e.buttons & ~2 || e.pointerType !== "mouse" && e.pointerType !== "pen" || !seated || !seatedUi.shown) return;
    e.preventDefault(); toggleShuffle();
  };
  // Every chair's shuffle this frame: the visitor's own wish at their chair, a remote player's pose bit at the chair
  // they hold (but not over a peek), nothing elsewhere.
  const stepShuffle = dt => {
    shuffleClock += dt;
    if (shuffleMine && shuffleOver()) shuffleMine = false;
    // Shift held shuffles too.
    shuffleOn = shuffleMine || seatedUi.shown && seatedUi.shiftHeld && !(shuffleOn ? shuffleOver() : shuffleBlocked());
    for (let k = 0; k < CHAIRS; k++) {
      const mine = seated && k === heroChair, rec = mine ? null : owner[k];
      const by = mine ? avatar : rec, on = (mine ? shuffleOn : !!(rec && rec.visual && rec.visual[3] & BL.pokerChipShuffle.BIT)) && !tooShort(k);
      if (by !== shuffleBy[k]) {
        const old = shuffleBy[k], cave = old === avatar ? avatar : old ? remotes.body(old.id) : null;
        if (cave) shuffle.yield(cave, k);
        shuffle.drop(k); shuffleBy[k] = by;
      }
      shuffle.want(k, on, shuffleClock);
      shuffle.pause(k, mine ? peekK > 0 : !!(rec && rec.visual && rec.visual[3] & PEEK_BIT));
    }
    seatedUi.setShuffle(shuffleOn, shuffleOn || !shuffleBlocked());
    shuffleView.full = !calm; shuffleView.heroChair = seated ? heroChair : -1;
    shuffle.update(dt, shuffleView);
  };
  // Where the shuffles are drawn and heard: drawn at the near tables at every quality (Canvas 2D with its lite chips),
  // not under reduced motion; heard at the table the visitor sits at or looks at (the table sounds'), softer with distance
  // from the eye and panned to its side.
  const shuffleView = {
    full: false, heroChair: -1,
    drawn: i => !!nearTable[i],
    listen: (i, k) => {
      if (i !== soundTable) return 0;
      const T = BL.pokerModels.TABLES[i], j = k * 3, dx = T.x + shuffle.spot[j] - camera.position.x, dz = T.z + shuffle.spot[j + 1] - camera.position.z;
      return 1 / (1 + (dx * dx + dz * dz) / 4);
    },
    panOf: k => {
      const T = BL.pokerModels.TABLES[(k / 9) | 0], j = k * 3;
      const fx = camera.target.x - camera.position.x, fz = camera.target.z - camera.position.z, fl = Math.hypot(fx, fz) || 1;
      const dx = T.x + shuffle.spot[j] - camera.position.x, dz = T.z + shuffle.spot[j + 1] - camera.position.z, dl = Math.hypot(dx, dz) || 1;
      return BL.math.clamp((dx * -fz + dz * fx) / (fl * dl), -0.8, 0.8);
    }
  };
  let seatedUi = null, seatView = "first", lastThree = "first", seatYaw = 0, seatPitch = -0.32, peekK = 0, peekPosed = false;
  const heroBend = new Float32Array(2);
  // Each chair's two cards' last bends (`liftCards`), so they can be bent again after the dealer has put a pair back.
  let liftE = null;
  let nearTable = null, lifted = null, flatGeo = null, bentGeo = null, remotePeek = null, remoteHead = null, remotePosed = null, markers = null, markerGeo = null, backGeo = null;
  // The gold line's timer: a disc lying on the felt that wears the HUD's painted timer (poker-seated.js `paintTimer`),
  // drawn as any other thing on the table, so whatever stands in front of it (chips, a bent card, a hand) covers it.
  let lineTimer = null;
  const timerNode = canvas => {
    const r = BL.pokerSeated.TIMER_SIZE / 2;
    const geometry = { verts: [-r, -r, 0, r, -r, 0, r, r, 0, -r, r, 0], faces: [{ i: [0, 1, 2, 3], color: [255, 255, 255], emissive: 1 }], lines: [], castShadow: false };
    geometry.imageSurface = { canvas, version: 0, rect: [-r, -r, 2 * r, 2 * r], cutout: true, soft: true, blend: "alpha", bright: 0 };
    // (on Canvas 2D, which sorts by depth, a little nearer than the gold line's long faces it lies on)
    const node = S.createNode({ geometry, sightHidden: true, depthBias: -0.3 }); node.visible = false; node.rotation.x = -Math.PI / 2;
    return node;
  };
  const smooth = u => u * u * (3 - 2 * u);
  const SCR_A = { x: 0, y: 0, depth: 0 }, CARDS_QUAD = new Float32Array(8);
  // The seated HUD shows the room around it (1st Person), not the 2D table.
  const in3d = () => !!seatedUi && seatedUi.shown && seatView !== "2d";
  const atOwnTable = () => seated && (seatTable === selected || claim >= 0 && (claim / 9 | 0) === selected) && !pendingStand;
  // The turn marker over the acting head, one geometry a clock colour (poker-seated.js `CLOCK_COLOURS`), so it reads as
  // the clocks do: the visitor's own turn green to yellow to red, another seat's violet, the time bank blue.
  // A cut gem of clear coloured glass, point down: an eight-sided pavilion to a girdle, a crown up to its table, each
  // facet flat so it catches the light as it turns, every other facet paler so the turn reads. Drawn
  // as the room's glazing is (`glassOpacity`): see-through face on, brightening toward its edges and glinting in the
  // light, with a little glow of the clock's colour.
  const markGeometry = (stage = "other") => {
    const cache = markerGeo || (markerGeo = {});
    if (cache[stage]) return cache[stage];
    const geo = BL.models.lathe({ segments: 8, color: BL.pokerSeated.CLOCK_COLOURS[stage], emissive: 1, profile: [[0, 0], [0.1, 0.13], [0.1, 0.145], [0.058, 0.2], [0, 0.2]] });
    geo.faces.forEach((f, i) => { const w = i % 2 ? 0.08 : 0.38; f.color = f.color.map(v => Math.round(v + (255 - v) * w)); });
    return cache[stage] = Object.assign(geo, { glassOpacity: 0.55, glassGrazing: 1, castShadow: false });
  };
  // The top of a seated figure's head as last drawn, hair, hat and anything worn on it included: the highest corner of
  // every visible mesh under its head, in the world. -Infinity with none.
  const headTop = node => {
    if (!node.visible) return -Infinity;
    let top = -Infinity;
    if (node.geometry) {
      const b = S.boundsOf(node.geometry), m = node.world;
      for (let c = 0; c < 8; c++) top = Math.max(top, m[1] * (c & 1 ? b.max[0] : b.min[0]) + m[5] * (c & 2 ? b.max[1] : b.min[1]) + m[9] * (c & 4 ? b.max[2] : b.min[2]) + m[13]);
    }
    for (const child of node.children) top = Math.max(top, headTop(child));
    return top;
  };
  const MARK_GAP = 0.07;
  // The turn's seconds left on the snapshot's `clock`, in its time base (`clockNow`: the table's practice clock, `session.clocks[i]`,
  // which the rules are ticked with, or a hosted table's server clock); an external live table's snapshot carries none,
  // so it shows no countdown. Past `actEnd` the seconds are the time bank's (`clockBank`); `clockShare` is what is left
  // of the action clock (`span` its length, the table's own on a hosted one), or of the bank once in it.
  let clockBank = false, clockShare = 1;
  const clockNow = (i = selected) => session.live && !localTable(i) ? session.live.serverDeals ? session.live.now() : 0 : session.clocks[i];
  // Whether table i is played on this page (`session.clock`, the practice loop): every table in practice, and at the
  // live tables each one nobody sits at, whose NPCs the server leaves to the page (poker-live.js `local`).
  const localTable = i => !session.live || !!session.live.local && session.live.local(i);
  // Whether table i's dealer is dealing a street's cards with a player already on turn (the flop, turn or river; not the
  // hole cards, nor an all in's runout, which nobody acts in).
  const boardDeal = i => { const s = snapshots[i]; return !!s && s.phase !== "preflop" && s.turn >= 0 && !s.result; };
  const clockSeconds = s => {
    const c = s.clock; clockBank = false; clockShare = 1;
    if (!c || c.seat !== s.turn || session.live && !session.live.serverDeals && !localTable(selected)) return -1;
    const now = clockNow();
    if (now < c.actEnd) { clockShare = Math.min(1, (c.actEnd - now) / (c.span || BL.pokerRules.ACT_TIME)); return Math.ceil(c.actEnd - now); }
    clockBank = true;
    clockShare = c.bankEnd > c.actEnd ? Math.max(0, c.bankEnd - now) / (c.bankEnd - c.actEnd) : 0;
    return c.bankEnd > now ? Math.ceil(c.bankEnd - now) : 0;
  };
  // Table i's seat j's two cards as drawn: flat as the dealer lays and turns them (`e` 0; poker-deal.js), or, for a
  // peek, face down with their near half bent up by `e` (poker-cards.js `bent`, in BENDS steps). Only the visitor's own
  // carry their faces, under the bent half, where only the visitor sees them (`pokerSeated.faceCards`); anyone else's
  // are paper there. A bent card keeps what the dealer had drawn there (`flatGeo`, taken again if the dealer redraws
  // it meanwhile) and gives it back when it lies flat; the upper card (the first) slides clear of the lower one's bend.
  // Each card bends by its own share (`e1` the second's, else as the first): a card that lands during a peek eases up
  // into it (`heroBend`) while the other stays where it is.
  const liftCards = (i, j, e, e1 = e) => {
    const k = i * 9 + j, C = BL.pokerCards, group = room.tables[i].backs[j], s0 = Math.round(e * C.BENDS), s1 = Math.round(e1 * C.BENDS);
    liftE[k * 2] = e; liftE[k * 2 + 1] = e1;
    if (!s0 && !s1) {
      if (!lifted[k]) return;
      lifted[k] = 0;
      for (let c = 0; c < 2; c++) { const n = group.children[c], at = k * 2 + c; if (n.geometry === bentGeo[at]) n.geometry = flatGeo[at]; n.position.z = 0; flatGeo[at] = bentGeo[at] = null; }
      return;
    }
    lifted[k] = Math.max(s0, s1) / C.BENDS;
    // The visitor's own pair, as they see it from the chair, takes the earlier tight curl (poker-cards.js `tight`);
    // every other peek, theirs too on anyone else's page, the smooth roll. The upper card (the first) slides clear of
    // the lower one's bend.
    const mine = seated && k === heroChair, s = snapshots[i], own = mine && s ? BL.pokerSeated.faceCards(s, j, j, true) : null;
    const slide = s1 ? C.STACK * BL.pokerModels.CARD_K * Math.tan(C.bendAngle(s1, mine) / 2) : 0;
    for (let c = 0; c < 2; c++) {
      const n = group.children[c], at = k * 2 + c, step = c ? s1 : s0;
      if (!step) { if (n.geometry === bentGeo[at]) n.geometry = flatGeo[at]; flatGeo[at] = bentGeo[at] = null; n.position.z = 0; continue; }
      if (n.geometry !== bentGeo[at]) flatGeo[at] = n.geometry;
      n.geometry = bentGeo[at] = C.bent(own ? own[c] : null, step, mine); n.position.z = c ? 0 : slide;
    }
  };
  // A peek's reach for the figure at table i's seat j: a fist either side of its pair where it bends, resting on the
  // felt just behind the bent half, so the hands hold the pair down and screen it from the table without covering the
  // faces from their own player. Found in the figure's own frame from where it sits: REACH_BACK toward it from the
  // pair's middle (less than 0 is toward the table's), the fists' middles REACH_UP of its height over the felt and
  // REACH_SIDE of it outside the pair's edges. A computer opponent's or stand-in's figure hangs under its table's own
  // node, its place the table's (`atTable`); the visitor's and a signed-in player's stand in the room.
  // Anyone else's peek is seen from round the table, so their fists come in over the pair's long edges at its bent
  // near half (`REACH_SIDE_HIDE`, `REACH_BACK_HIDE`) leaning in, to screen its sides; the visitor's own stay out (REACH_SIDE), upright, so they see their faces.
  const REACH_BACK = -0.03, REACH_UP = 0.075, REACH_SIDE = 0.12, REACH_SIDE_HIDE = -0.005, REACH_BACK_HIDE = 0.06;
  // Anyone else's cards bend up only this share of the visitor's own, enough to show a peek without baring the pair.
  const OTHERS_BEND = 0.35;
  // The visitor's own head as they look from the chair (`seatYaw`, `seatPitch`), bowed toward the pair while they peek;
  // over any tell or fidget (which keep their arms), so the head the room shares is theirs. +x bows it, +y turns it to the figure's left.
  const SEAT_BOW = 0.6;
  // The frame's time, for the pool's `posed` hook to ease the others' heads by.
  let headDt = 0;
  // Under debug, a chair held peeking at full (`__ooga.poker.peekAt(chair)`, -1 none), for looking at a peek from round the table.
  let debugPeek = -1;
  const seatHead = cave => {
    const p = cave.parts.head; if (!p) return;
    const lean = smooth(peekK), x = BL.math.clamp(-seatPitch, -0.5, 0.9), y = BL.math.clamp(-seatYaw, -1, 1);
    p.rotation.x = x + (SEAT_BOW - x) * lean; p.rotation.y = y * (1 - lean);
  };
  const PEEK_AHEAD = 0.2, PEEK_EYE = 0.52, PEEK_AIM = 0.19, PEEK_AT = 0.07;
  const reachPair = (cave, i, j, e, atTable = false, side = REACH_SIDE) => {
    const T = BL.pokerModels.TABLES[i], z = BL.pokerModels.ZONES.seats[j].cards, r = cave.root, h = cave.traits.height;
    const c = Math.cos(r.rotation.y), sn = Math.sin(r.rotation.y), k = r.scale.y || 1;
    const back = side === REACH_SIDE ? REACH_BACK : REACH_BACK_HIDE;
    const x = (atTable ? 0 : T.x) + z.x - Math.sin(z.yaw) * back - r.position.x, wz = (atTable ? 0 : T.z) + z.z - Math.cos(z.yaw) * back - r.position.z;
    BL.pokerTells.peek(cave, e, (x * c - wz * sn) / k, (BL.pokerModels.FELT_Y + Math.max(REACH_UP * h, shuffle ? shuffle.under(i * 9 + j) + 0.07 : 0) - r.position.y) / k, (x * sn + wz * c) / k, (z.hw + side * h) / k, side === REACH_SIDE ? 0 : 1);
  };
  // A table leaving the view's reach: its figures sit plainly, its beads and props go, its tells' state runs on.
  const stillTable = i => {
    const view = room.tables[i];
    for (let j = 0; j < 9; j++) { const k = i * 9 + j; if (tells.posed[k]) { const f = figureAt(i, j); if (f) BL.pokerTells.settle(f); tells.posed[k] = 0; } view.setBeads(j, 0); }
    view.hideToss();
  };
  // Whether the visitor's table's dealer was still dealing when the HUD was last told (`refreshSeated`): the turn's
  // choices wait for the cards, and come the moment the deal is done.
  let seatDealing = false;
  const refreshSeated = () => {
    const shown = !!seatedUi && seatedUi.shown, s = presented(selected);
    const back3d = document.querySelector('.poker-table-tools [data-poker-action="seat-3d"]');
    if (back3d) back3d.hidden = !atOwnTable();
    if (!shown && watching && s) seatedUi.watch(s, selected, openChair(selected) >= 0);
    if (!shown || !s) return;
    const own = s.seats.findIndex(p => p?.id === HERO), me = s.seats[own];
    seatedUi.update(s, own, selected, { autoDeal: session.autoDeal[selected], live: !!session.live, labels: BL.pokerPrefs.state.names, held: !!session.paused || pendingStand,
      dealing: seatDealing = seatTable >= 0 && room.tables[seatTable].deal.dealing,
      pre: preAction && seatTable === selected ? preAction.kind : "", preAmount: preAction ? preAction.amount : 0,
      claim: claim < 0 || own >= 0 ? "" : !session.live?.connected ? "connect" : session.live.asked ? "wait" : "seat", looking: !!session.live?.looking && own >= 0,
      // The chips they may bring here, how many of those free, and the most this table seats with.
      purse: session.live?.serverDeals ? session.live.purse : -1, free: session.live?.free || 0, buying: !!session.live?.buying, stack: session.live?.setup?.stack || BL.pokerRules.BUY_IN,
      topTo: panel.topTo, autoTopUp: panel.autoTopUp, hostChooses: !!session.live?.host && !!session.live.setup?.awaiting,
      setup: session.live?.serverDeals && session.live.host ? session.live.setup : null,
      refillNext: !session.live && seatTable >= 0 && !!session.refillNext[seatTable],
      sitWish: session.live?.serverDeals ? session.live.sitWish : 0, releaseAt: session.live?.serverDeals ? session.live.releaseAt : 0, now: session.live?.serverDeals ? session.live.now : null });
  };
  // Escape with nothing else to let go of asks first, as the table's own leave dialog does: Stay (focused) or Leave.
  // Stay, Escape or a press outside keeps the visitor here; the HUD's Leave and the arrival mirror stay direct, and
  // leaveFloor's refusal (seated at a live table) comes before any asking. Open, it holds the pilot and takes the keys;
  // closed, focus goes back where it was.
  const askLeave = () => {
    if (leaving || roomLeave.open || bolt >= 0 || htlcHud.shown) return;
    if (session.live && seatTable >= 0) { leaveFloor(); return; }
    roomFocus = document.activeElement;
    pilot.controls.reset(); pilot.setMenuOpen(true, false);
    roomLeave.showModal(); roomLeave.querySelector('[data-poker="room-stay"]').focus();
  };
  const onRoomLeave = e => {
    const b = e.target.closest("button");
    if (!b) return;
    roomLeave.close();
    if (b.dataset.poker === "room-confirm") leaveFloor();
  };
  const roomLeaveClosed = () => {
    pilot.setMenuOpen(false, false);
    const back = roomFocus?.isConnected && roomFocus !== document.body ? roomFocus : roomCanvas;
    roomFocus = null; back.focus({ preventScroll: true });
  };
  // Seated, both views share one HUD (poker-seated.js): the side panel, the timer and hand at the bottom left and the
  // emotes and betting at the bottom right; Table puts the 2D table in the middle (the panel, without its own buttons
  // and betting, `panel.setSeatedHud`) where 1st Person has the room.
  const setView = focused => {
    const own = focused && atOwnTable(), three = own && seatView !== "2d", was3d = in3d();
    pilot.controls.reset(); pilot.setActive(!focused);
    panel.setFocused(focused && !three); panel.setSeatedHud(own && !three);
    if (seatedUi) {
      if (three && !was3d) { seatYaw = 0; seatPitch = seatView === "first" ? -0.32 : 0; }
      seatedUi.show(own); if (own) seatedUi.setMode(seatView);
      refreshSeated();
    }
    // (switching views mid-hand brings the sheet back, or puts it away, at once rather than on the table's next change)
    hidePanels();
    tableVoice(); audio.setSeated(focused);
  };
  // Whose voices the visitor hears, every frame (so a zone change or a dropped link never leaves it behind): seated, their
  // table's; on their feet, the floor's and those of the players at the tables in reach (`HEAR_IN` of a table's middle,
  // kept until `HEAR_OUT`, the nearest HEAR_MAX), each played at its share by distance (`tableShare`): full within
  // FADE_FULL of its middle, its whole ring of chairs, silent by FADE_GONE, on an equal-power curve. A table connects
  // before it is heard and a spectator hovering at a line does not churn connections. A table followed (watched, or the
  // panel's) is heard at full wherever the visitor stands.
  const HEAR_IN = 9, HEAR_OUT = 11, HEAR_MAX = 3, FADE_FULL = 4.5, FADE_GONE = 10.5;
  const heardNear = [], nearDist = new Float64Array(15), nearPick = [];
  let followedTable = -1;
  // Hoisted, so the per-frame sorts allocate nothing: nearest first, then the list sent in ascending order.
  const byDistance = (a, b) => nearDist[a] - nearDist[b], ascending = (a, b) => a - b;
  const tableCentre = i => i < TABLE_N ? BL.pokerModels.TABLES[i] : BL.pokerModels.BLACKJACK[i - TABLE_N];
  const tableShare = i => {
    if (i === followedTable) return 1;
    if (!avatar) return 0;
    const p = avatar.root.position, t = tableCentre(i);
    if (!t) return 0;
    const k = (Math.hypot(t.x - p.x, t.z - p.z) - FADE_FULL) / (FADE_GONE - FADE_FULL);
    return k <= 0 ? 1 : k >= 1 ? 0 : Math.cos(k * Math.PI / 2);
  };
  // Whether anyone's own Ooga plays live at table i, counted as voice counts them: the poker tables, then the blackjack ones.
  const peopleAt = i => i < TABLE_N ? !!session.live?.serverDeals && humanAt[i] === 1 : !!blackjack?.people(i - TABLE_N);
  const tableVoice = () => {
    const at = blackjack?.active ? TABLE_N + blackjack.table : selected;
    if (seated || blackjack?.seat >= 0) {
      heardNear.length = 0; followedTable = -1; BL.net.setPokerVoice(at);
      BL.voice.overhearTable(peopleAt(at)); if (seated) seatedUi.setListening(session.live ? BL.net.state.tableListeners : 0);
      return;
    }
    const followed = watching || !!blackjack?.active, on = followed || panel.focused;
    followedTable = on ? at : -1;
    nearPick.length = 0;
    if (avatar && !leaving && salon < 0 && !liftRide && !outdoors() && Math.abs(avatar.root.position.y - avatar.baseY) < 1) {
      const p = avatar.root.position, n = TABLE_N + BL.pokerModels.BLACKJACK.length;
      for (let i = 0; i < n && i < 15; i++) {
        const t = tableCentre(i), d = Math.hypot(t.x - p.x, t.z - p.z);
        nearDist[i] = d;
        if (i !== followedTable && d < (heardNear.includes(i) ? HEAR_OUT : HEAR_IN)) nearPick.push(i);
      }
      nearPick.sort(byDistance);
    }
    if (followedTable >= 0) nearPick.unshift(followedTable);
    if (nearPick.length > HEAR_MAX) nearPick.length = HEAR_MAX;
    heardNear.length = 0;
    let people = false;
    for (let k = 0; k < nearPick.length; k++) { const i = nearPick[k]; heardNear.push(i); if (peopleAt(i)) people = true; }
    heardNear.sort(ascending);
    BL.net.setPokerVoice(null, heardNear.length ? heardNear : null);
    BL.voice.overhearTable(people, followed, tableShare, followedTable);
  };
  // The table played for real this frame (`playedTable`), or -1: the floor's tables cost little to play, but every
  // hand event a table syncs (its dealer, chips and figures) is a stall on a slow computer, so only one plays at a time.
  // The visitor's own table, or the one a seat is asked for, saved or a guest is walked to, or the one the panel shows,
  // else the one nearest the visitor's Ooga on the floor, kept until another is PLAY_SWITCH metres nearer. Out on the
  // terrace or the promenade, in a side room or looking at the building from outside, none plays. A table out of play
  // stands as it was, its hand out (`warmTableHand`) and its dealer looking round the players (`lookRound`), its clock
  // stopped, so it takes up where it stood when it comes back into play.
  const PLAY_SWITCH = 2;
  const forgetPlans = k => { if (k >= 0) { botFor[k] = -1; botPot[k] = -1; botPlan[k] = null; } };
  let played = -1, nearPlayed = -1, lastPlayed = -1;
  const playedTable = () => {
    if (seatTable >= 0) return seatTable;
    if (claim >= 0) return (claim / 9) | 0;
    if (quickWait >= 0) return quickWait;
    if (carry.phase !== IDLE && carry.table >= 0) return carry.table;
    if (panel.focused || watching) return selected;
    if (!avatar || salon >= 0 || liftRide || outdoors()) return nearPlayed = -1;
    const x = avatar.root.position.x, z = avatar.root.position.z, T = BL.pokerModels.TABLES;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < TABLE_N; i++) { const d = Math.hypot(T[i].x - x, T[i].z - z); if (d < bestD) { bestD = d; best = i; } }
    if (nearPlayed >= 0 && best !== nearPlayed && Math.hypot(T[nearPlayed].x - x, T[nearPlayed].z - z) < bestD + PLAY_SWITCH) best = nearPlayed;
    return nearPlayed = best;
  };
  // A practice table of computer opponents alone, between hands, given a hand part played (a few of its bots' moves made
  // at once), so a table out of play stands as a game under way rather than an idle one.
  const warmTableHand = i => {
    const t = session.tables[i];
    if (t.playing || t.snapshot().seats.some(p => p && !p.bot)) return;
    try {
      BL.pokerCarry.refillBots(t);
      t.start();
      for (let n = (Math.random() * 5) | 0; n > 0 && t.playing; n--) { const v = t.snapshot(), p = v.seats[v.turn]; if (!p || !p.bot) break; BL.pokerRules.botAction(t, p.id); }
      if (!t.playing) t.start();
    } catch { /* too few funded to deal: it stands empty-handed */ }
  };
  // Where a table out of play has its dealer look: round the players still in its hand, one every LOOK_ROUND seconds.
  const LOOK_ROUND = 3.2;
  let lookSeat = null, lookUntil = null;
  const lookRound = (i, now) => {
    const s = snapshots[i];
    if (!s || s.turn < 0) return s ? s.turn : -1;
    if (now < lookUntil[i] && lookSeat[i] >= 0 && s.seats[lookSeat[i]] && s.seats[lookSeat[i]].inHand) return lookSeat[i];
    lookUntil[i] = now + LOOK_ROUND * (0.7 + Math.random() * 0.6);
    for (let n = 1; n <= 9; n++) { const j = (Math.max(lookSeat[i], s.turn) + n) % 9, p = s.seats[j]; if (p && p.inHand && !p.folded) return lookSeat[i] = j; }
    return lookSeat[i] = s.turn;
  };
  // The visitor picks a view from the 3D HUD or the panel's Back to 3D: remembered for their next sit.
  // Whether table i, still waiting for its first hand, deals itself: a table nobody plays at, or the visitor's own, in
  // either view (both show the seated HUD, which has no Deal button before a first result).
  const dealsWaiting = i => !humanAt[i] || i === seatTable;
  // Whether table i is waiting for its next hand with players to deal to (the dealer shuffles on through the wait,
  // poker-deal.js): between hands or before the first, two or more seated, not paused, and motion not reduced. A
  // practice table about to deal itself stops being one AWAIT_LEAD before, so the deck is back in the dealer's hand as
  // the countdown ends.
  const AWAIT_LEAD = 0.9;
  // Whether table i waits for its game with the visitor seated at it: no hand in play, and its rules still to choose or
  // fewer than two players with chips (a table of only the visitor, waiting for another person to sit down).
  const spreadAt = i => {
    const s = snapshots[i];
    if (i !== seatTable || pendingStand || !s || !(s.phase === "waiting" || s.result)) return false;
    // (a practice table refills its computer opponents before each deal, so a busted one still plays)
    let funded = 0; for (const p of s.seats) if (p && (p.stack > 0 || p.bot && localTable(i)) && p.state !== "sittingOut") funded++;
    return awaitingAt(i) || funded < 2;
  };
  const awaitsDeal = i => {
    const s = snapshots[i];
    if (calm || !s || !(s.result || s.phase === "waiting") || !session.live && (session.paused || session.autoDeal[i] && nextHand[i] <= AWAIT_LEAD)) return false;
    let n = 0;
    for (let j = 0; j < s.seats.length; j++) if (s.seats[j]) n++;
    return n >= 2;
  };
  const setSeatView = mode => {
    if (!atOwnTable() || !BL.pokerSeated.VIEWS.includes(mode)) return;
    if (mode !== "2d") lastThree = mode;
    if (mode !== seatView && mode !== "2d" && seatView !== "2d") { seatYaw = 0; seatPitch = mode === "first" ? -0.32 : 0; }
    seatView = mode; BL.pokerSeated.saveView(mode); den.showSettings();
    setView(true);
  };
  // The view they sit down in, read by the Ember Den tab's settings, or chosen there: at once when seated, else for the next seat.
  const seatedView = mode => {
    if (mode && atOwnTable()) setSeatView(mode); else if (mode) BL.pokerSeated.saveView(mode);
    return BL.pokerSeated.savedView();
  };
  // Which way the visitor's seated Ooga faces: square to its chair, which stands square to the rail where it meets the
  // table, following the table's curve rather than turning to its middle, in every view, as every other seated figure sits.
  const seatFacing = () => BL.pokerModels.SEATS[heroChair % 9].yaw;
  // The view from the chair, after the pilot: first person at the Ooga's eyes, or third over its shoulder framing its
  // cards, the board and the dealer, kept inside the room.
  const poseSeat = () => {
    const p = avatar.root.position, facing = avatar.root.rotation.y, h = avatar.traits.height;
    camera.up = null; camera.orthoMix = 0;
    if (seatView === "first") {
      // A peek ducks the eye in over the rail toward the pair between the Ooga's hands, as a player leans in to look
      // under a bent card: PEEK_AHEAD of the hip and PEEK_EYE over the felt, the view turned to the bent half (PEEK_AT
      // toward the chair from the pair's middle, PEEK_AIM up it), where the faces are.
      const lean = smooth(peekK), ahead = 0.24 + (PEEK_AHEAD - 0.24) * lean, eye = p.y + 0.85 * h;
      const T = BL.pokerModels.TABLES[(heroChair / 9) | 0], z = BL.pokerModels.ZONES.seats[heroChair % 9].cards;
      const sf = Math.sin(facing), cf = Math.cos(facing);
      camera.position.x = p.x + ahead * sf; camera.position.z = p.z + ahead * cf;
      camera.position.y = eye + (Math.min(eye, BL.pokerModels.FELT_Y + PEEK_EYE) - eye) * lean;
      // Peeking, the view turns square onto the pair's middle, so the cards stand in the middle of the screen across.
      const px = T.x + z.x - Math.sin(z.yaw) * PEEK_AT - camera.position.x, pz = T.z + z.z - Math.cos(z.yaw) * PEEK_AT - camera.position.z;
      const down = Math.atan2(BL.pokerModels.FELT_Y + PEEK_AIM - camera.position.y, Math.hypot(px, pz));
      const look = facing - seatYaw, turn = Math.atan2(Math.sin(Math.atan2(px, pz) - look), Math.cos(Math.atan2(px, pz) - look));
      const aim = look + turn * lean, pitch = seatPitch + (down - seatPitch) * lean;
      camera.target.x = camera.position.x + Math.sin(aim); camera.target.z = camera.position.z + Math.cos(aim);
      camera.target.y = camera.position.y + Math.tan(pitch);
      camera.fov = Math.max(1.08, pilot.eyeFov());
    } else {
      const T = BL.pokerModels.TABLES[(heroChair / 9) | 0], yaw = facing + BL.math.clamp(seatYaw, -0.9, 0.9);
      camera.position.x = p.x - 1.25 * Math.sin(yaw) + 0.3 * Math.cos(yaw); camera.position.z = p.z - 1.25 * Math.cos(yaw) - 0.3 * Math.sin(yaw);
      camera.position.y = p.y + 1.1 * h + 0.2 + 0.5 * seatPitch;
      camera.target.x = T.x + (p.x - T.x) * 0.3; camera.target.z = T.z + (p.z - T.z) * 0.3;
      camera.target.y = BL.pokerModels.FELT_Y + 0.05 + 0.5 * seatPitch;
      camera.fov = 0.96;
      keepCameraInside();
    }
  };
  // Each frame: the peek eased in and out, the near tables (with a margin so one at the edge does not flicker), their
  // cards bent by whoever peeks (the visitor, a remote player by their pose's flag, a chair's own look on its turn), the turn markers
  // over the acting heads of the near tables, and the HUD's countdown and press area. Allocates nothing.
  const stepSeated = (dt, elapsed) => {
    if (seatedUi && seatTable >= 0 && room.tables[seatTable].deal.dealing !== seatDealing) refreshSeated();
    // There is a peek only while the visitor holds cards: dealt in, not folded, the hand not over, and a card landed in
    // front of them (the first may be looked at before the second comes). Without them the HUD offers none and one that
    // was held lets go.
    const mine = seated && heroChair >= 0 ? snapshots[seatTable] : null, me = mine ? mine.seats[heroChair % 9] : null, pair = me ? room.tables[seatTable].backs[heroChair % 9] : null;
    // (a card lying there for the draw for the button is no hole card: nothing to peek at yet)
    const drawCard = !!pair && room.tables[seatTable].deal.drawn(heroChair % 9);
    const holding = !!me && me.inHand && !me.folded && !mine.result && pair.visible && !drawCard && (pair.children[0].visible || pair.children[1].visible);
    // Which of the visitor's two cards lie in front of them now (bit k for card k), for the inset to show as they land.
    const landed = pair && pair.visible && !drawCard ? (pair.children[0].visible ? 1 : 0) | (pair.children[1].visible ? 2 : 0) : 0;
    const want = in3d() && seatedUi.peeking && holding ? 1 : 0;
    peekK = want ? Math.min(1, peekK + dt / 0.22) : Math.max(0, peekK - dt / 0.18);
    let focusTable = atOwnTable() ? seatTable : panel.focused ? selected : -1, best = Infinity;
    for (let i = 0; i < TABLE_N; i++) {
      const T = BL.pokerModels.TABLES[i], d = Math.hypot(T.x - camera.position.x, T.z - camera.position.z);
      const near = i === seatTable || panel.focused && i === selected || d < (nearTable[i] ? NEAR_OUT : NEAR_IN);
      if (!near && nearTable[i]) {
        // Leaving the view's reach: its figures settle and its cards lie flat, its marker goes.
        nearTable[i] = 0; if (tells) stillTable(i);
        for (let j = 0; j < 9; j++) liftCards(i, j, 0);
        markers[i].visible = false;
      }
      if (!near) continue;
      nearTable[i] = 1;
      if (focusTable < 0 && d < best) { best = d; if (d < NEAR_IN) focusTable = -2 - i; }
      const s = snapshots[i];
      if (!s) continue;
      for (let j = 0; j < 9; j++) {
        const k = i * 9 + j, rec = owner[k], mine = seated && k === heroChair, p = s.seats[j];
        // Whoever peeks there: the visitor, a signed-in player by their pose's flag (eased here, as the visitor's own
        // is), else the chair's own look, which the tells never start at a chair someone drives.
        if (tells) tells.driven[k] = mine || rec ? 1 : 0;
        if (rec && !mine) remotePeek[k] = rec.visual && rec.visual[3] & PEEK_BIT ? Math.min(1, remotePeek[k] + dt / 0.22) : Math.max(0, remotePeek[k] - dt / 0.18);
        else remotePeek[k] = 0;
        const e = mine ? smooth(peekK) : rec ? smooth(remotePeek[k]) : k === debugPeek ? 1 : tells ? BL.pokerTells.peekLift(tells, k) : 0;
        const live = p && p.inHand && !p.folded && !s.result;
        if (mine) {
          // The visitor's own: each card follows the peek once it lies in front of them, one landing mid-peek rising into
          // it at the peek's own pace.
          const pair = room.tables[i].backs[j];
          for (let c = 0; c < 2; c++) heroBend[c] = live && pair.visible && pair.children[c].visible ? Math.min(e, heroBend[c] + dt / 0.22) : 0;
          liftCards(i, j, heroBend[0], heroBend[1]);
        } else liftCards(i, j, live ? e * OTHERS_BEND : 0);
      }
      const m = markers[i], turn = s.turn;
      m.visible = turn >= 0 && !s.result;
      if (m.visible) {
        const T = BL.pokerModels.TABLES[i], seat = BL.pokerModels.SEATS[turn], f = figureAt(i, turn), h = f ? f.traits.height : 1;
        // Over the figure's own head (hair and hats too), else where a head of its height would be; coloured as the clock.
        const top = f && f.parts && f.parts.head ? headTop(f.parts.head) : -Infinity;
        m.position.x = T.x + seat.hipX; m.position.z = T.z + seat.hipZ;
        m.position.y = (top > -Infinity ? top + MARK_GAP : BL.pokerModels.sitY(h) + 1.12 * h) + (calm ? 0 : 0.03 * Math.sin(elapsed * 1.8));
        const sec = clockSeconds(s), own = seated && i === seatTable && heroChair === i * 9 + turn;
        const g = markGeometry(BL.pokerSeated.clockStage(own, sec >= 0 && clockBank, clockShare));
        if (m.geometry !== g) m.geometry = g;
        // Turning slowly and bobbing lightly over the head (still, with reduced motion).
        m.rotation.y = calm ? 0 : elapsed * 0.9;
      }
    }
    if (focusTable < -1) focusTable = -2 - focusTable;
    // The countdown over the focused table's marker, and where the visitor's own cards are on screen.
    let seconds = -1, on = false, mx = 0, my = 0, mz = 0;
    if (focusTable >= 0 && markers[focusTable].visible) { const m = markers[focusTable]; on = true; mx = m.position.x; my = m.position.y; mz = m.position.z; seconds = clockSeconds(snapshots[focusTable]);
      // While the dealer deals, no clock runs: the hole cards are counted down as a deal, and while the flop, turn or
      // river comes the first player's clock stands set up, full, until the cards are down (`boardDeal`).
      if (room.tables[focusTable].deal.stage === 2 || room.tables[focusTable].deal.dealing) { if (boardDeal(focusTable)) { const c = snapshots[focusTable].clock; seconds = Math.ceil(c && c.span || BL.pokerRules.ACT_TIME); clockBank = false; clockShare = 1; } else seconds = -1; } }
    // The pair's own footprint on the felt (`ZONES.seats[].cards`, both cards and nothing round them), projected corner
    // by corner, so a press peeks only on the cards themselves.
    let quad = null;
    if (in3d() && heroChair >= 0 && holding) {
      const T = BL.pokerModels.TABLES[seatTable], z = BL.pokerModels.ZONES.seats[heroChair % 9].cards, c = Math.cos(z.yaw), sn = Math.sin(z.yaw);
      quad = CARDS_QUAD;
      for (let k = 0; k < 4 && quad; k++) {
        const a = k === 0 || k === 3 ? -1 : 1, b = k < 2 ? -1 : 1;
        const at = renderer.project(T.x + z.x + c * a * z.hw + sn * b * z.hd, BL.pokerModels.FELT_Y + BL.pokerModels.CARD_LIFT, T.z + z.z - sn * a * z.hw + c * b * z.hd, SCR_A);
        if (at) { quad[2 * k] = at.x; quad[2 * k + 1] = at.y; } else quad = null;
      }
    }
    seatedUi.frame(on, mx, my, mz, seconds, clockBank, quad, holding, landed, clockShare);
    if (watching && snapshots[selected]) { const d = room.tables[selected].deal, left = d.stage === 2 || d.dealing ? -1 : clockSeconds(snapshots[selected]); seatedUi.clock(left, clockBank, clockShare); }
    const tm = seatedUi.paintTimer();
    lineTimer.visible = tm.on;
    if (tm.on) { lineTimer.position.x = tm.x; lineTimer.position.y = tm.y; lineTimer.position.z = tm.z; lineTimer.rotation.y = tm.yaw; lineTimer.geometry.imageSurface.version = tm.version; }
    // Between hands the HUD's result card: up once the dealer shows the result, with the practice table's seconds to
    // its next deal where it deals itself, or its Deal next hand button where auto deal is off.
    if (seatedUi.shown && seatTable >= 0) {
      const s = snapshots[seatTable];
      // What the dealer is at, with its seconds: shuffling between hands (in the result card), dealing the hole cards (over
      // the visitor's own numbers).
      const dl = room.tables[seatTable].deal, stage = dl.stage, left = stage ? Math.ceil(dl.stageLeft()) : -1;
      // (and before a practice table's first hand, with Auto deal off and two players funded, its Deal button: nothing
      // else deals it, in either view)
      let funded = 0;
      if (s && !s.result && s.phase === "waiting") for (let j = 0; j < s.seats.length; j++) { const p = s.seats[j]; if (p && p.stack > 0 && p.state !== "sittingOut") funded++; }
      const firstDeal = funded >= 2 && !session.live && !session.autoDeal[seatTable] && !session.paused;
      // The draw for the button, said over the table while it runs: what it is as its cards go out, then who drew highest.
      let drawTitle = "", drawSub = "", drawCard = -1;
      if (dl.drawing && s && s.draw) {
        let w = -1; for (let k = 0; k + 2 < s.sequence.length; k += 3) if (s.sequence[k] === BL.pokerRules.PLAY.DRAWN) { w = s.sequence[k + 1]; break; }
        if (w >= 0 && dl.drawDealt) {
          const p = s.seats[w], c = s.draw[w];
          drawTitle = (p && p.id === HERO ? "You take" : (p ? p.name : "Seat " + (w + 1)) + " takes") + " the button";
          drawCard = c;
        } else { drawTitle = "Drawing for the button"; drawSub = "One card each, face up · high card deals"; }
      }
      seatedUi.announce(drawTitle, drawSub, drawCard);
      // And the rail shows the draw while any of it is still to play: each seat's card as it lies face up, the winner once named.
      let drawBits = -1, drawWin = -1;
      if (dl.drawAhead && s && s.draw) {
        drawBits = 0; for (let j = 0; j < 9; j++) if (dl.drawLanded(j)) drawBits |= 1 << j;
        if (dl.drawDealt) for (let k = 0; k + 2 < s.sequence.length; k += 3) if (s.sequence[k] === BL.pokerRules.PLAY.DRAWN) { drawWin = s.sequence[k + 1]; break; }
      }
      seatedUi.setDraw(drawBits, drawWin);
      const nextIn = nextDealIn(s), over = !!s && !!s.result && !dl.beforeResult;
      seatedUi.between(over || firstDeal, nextIn >= 0 ? Math.ceil(nextIn) : -1, dealWords(over), stage === 1 && left >= nextIn ? left : -1, !!session.live?.hurried);
      // With nobody's clock running and the dealer at rest, the next deal's countdown takes the clock's place (a practice
      // table that deals itself), so a timer always shows.
      // Between hands one countdown runs to the next deal (the auto deal's seconds or the shuffle's, whichever is longer),
      // saying Shuffling while the dealer does, so the bar never starts over as the shuffle begins or ends.
      if (dl.drawing) seatedUi.dealing(dl.restTime(), "Drawing", dt);
      else if (stage === 2 && !boardDeal(seatTable)) seatedUi.dealing(dl.stageLeft(), "Dealing", dt);
      else if (stage === 2) seatedUi.dealing(-1);
      else { const left = Math.max(nextIn, stage === 1 ? dl.stageLeft() : -1); seatedUi.dealing(left, stage === 1 ? "Shuffling" : "Next hand", dt, "between"); }
    }
    // The board cards the dealer has turned up on the table the visitor sits at or watches, for the HUD's 2D strip: a card only once it
    // lies there face up, never ahead of the deal.
    const railed = seatedUi.shown ? seatTable : watching ? selected : -1;
    if (railed >= 0) {
      const s = snapshots[railed], board = room.tables[railed].board, backs = room.tables[railed].backs;
      // And each seat's two cards as they lie in front of it (two bits a seat), for the rail beside the view.
      let down = 0;
      // (a seat's draw for the button is no hole card: it counts as neither landed nor turned up)
      const dl = room.tables[railed].deal;
      for (let j = 0; j < 9; j++) { const pair = backs[j]; if (pair.visible && !dl.drawn(j)) down |= ((pair.children[0].visible ? 1 : 0) | (pair.children[1].visible ? 2 : 0)) << 2 * j; }
      seatedUi.setLanded(down);
      // And each hand the dealer has turned face up at the showdown, as it turns it (the rail shows it then, not once the
      // dealer is done presenting the hand).
      for (let j = 0; j < 9; j++) { const drawn = dl.drawn(j); seatedUi.setFaced(j, drawn ? -1 : dl.faceAt(j, 0), drawn ? -1 : dl.faceAt(j, 1)); }
      for (let n = 0; n < 5; n++) {
        const c = s && board[n].visible ? s.board[n] : -1;
        seatedUi.setBoard(n, Number.isInteger(c) && c >= 0 && board[n].geometry === BL.pokerModels.card(c) ? c : -1);
      }
    }
  };
  // The seconds to the next hand at the visitor's table (-1 unknown or in a hand), and the words on its Deal button: a
  // practice table's own, or Deal now over the wait, with how many of the players have asked and how many it takes.
  const nextDealIn = s => {
    if (!s || !s.result && s.phase !== "waiting") return -1;
    const live = session.live;
    if (live) return live.nextAt ? Math.max(0, live.nextAt - live.now()) : -1;
    return session.autoDeal[seatTable] && !session.paused ? Math.max(0, nextHand[seatTable]) : -1;
  };
  let hurryKey = -1, hurryText = "";
  const dealWords = over => {
    const live = session.live;
    if (!live) return session.paused ? "" : session.autoDeal[seatTable] ? over ? "Deal now (D)" : "" : "Deal next hand (D)";
    const h = live.hurry;
    if (!over || !h || live.looking || live.departing || live.setup?.awaiting) return "";
    const key = h.votes * 32 + h.need;
    if (key !== hurryKey) { hurryKey = key; hurryText = h.need < 2 ? "Deal now (D)" : "Deal now (D) \u00b7 " + h.votes + " of " + h.need; }
    return hurryText;
  };
  const modeAction = name => !liftRide && !leaving && !panel.focused && (seatTable < 0 || pendingStand) && pilot.modeAction(name);
  // A signed-out visitor's chips are one total kept in this browser: what they hold at a practice table (stack and rack)
  // between hands and as they stand, brought whole to their next seat (racked, then up to the table's starting stack on the
  // felt). Free ones only ever bring it up to a buy-in. Signed-in players' are the server's (worker/src/games/poker-bank.js).
  const CHIPS_KEY = "ooga-poker-total", CHIPS_MAX = 1000000000;
  const savedChips = () => {
    let n = session.chips;
    if (n === undefined) { try { n = Number(localStorage.getItem(CHIPS_KEY)); } catch { /* storage refused: the total lasts the page */ } }
    return Number.isSafeInteger(n) && n > 0 ? Math.min(n, CHIPS_MAX) : 0;
  };
  const setChips = n => {
    session.chips = Math.min(n, CHIPS_MAX);
    try { localStorage.setItem(CHIPS_KEY, String(session.chips)); } catch { /* storage refused: the total lasts the page */ }
  };
  const keepChips = t => {
    const me = t.playing ? null : t.snapshot(HERO).seats.find(p => p?.id === HERO);
    // (a table carried on from a live one as its player signed out: those chips are their account's)
    if (!me || session.lent === t) return;
    setChips(me.stack + (me.rack || 0));
  };
  const topUp = (t, r) => {
    const me = t.snapshot(HERO).seats.find(p => p?.id === HERO), R = BL.pokerRules;
    t.topUp(HERO, Math.max(0, R.BUY_IN - me.stack - me.rack), r ? r.stack : R.BUY_IN);
    keepChips(t);
  };
  const cashOut = t => {
    keepChips(t);
    if (session.lent === t) session.lent = null;
    t.leave(HERO);
    // The visitor gone, the table is its computer opponents' again, playing on as they stand.
    const i = session.tables.indexOf(t);
    if (i >= 0 && session.rules && session.rules[i]) { session.rules[i] = null; session.autoDeal[i] = true; session.bustStop[i] = 0; nextHand[i] = 5; panel.closeRules(); }
  };
  // Sitting down at a practice table, as at a hosted one: the computer opponents' hand is called off (every chip back
  // where it was), the visitor sits down and chooses the table's rules (the dialog a hosted table's host
  // gets), and nothing is dealt until they do (`setupPractice`), when every seat starts on the stack chosen.
  const hostPractice = (i, chair) => {
    const t = session.tables[i];
    if (t.playing) { try { t.abort(); } catch { while (t.playing) { const v = t.snapshot(), p = v.seats[v.turn]; BL.pokerRules.botAction(t, p.id); } } }
    if (chair >= 0 && BL.pokerCarry.isBot(t, chair)) { getUp(i, chair); BL.pokerCarry.freeSeat(t, chair); }
    const index = t.join(HERO, "You", false, chair, panel.chipStyle, 0, seatPlan(), savedChips());
    topUp(t, null);
    seatTable = selected = i; pendingStand = false; quickWait = -1;
    const R = BL.pokerRules, blinds = t.snapshot().blinds, last = session.lastRules;
    session.rules[i] = { blinds: last ? last.blinds : Math.max(0, R.BLINDS.findIndex(b => b[0] === blinds[0] && b[1] === blinds[1])), act: last ? last.act : R.ACT_TIME,
      bots: BL.pokerCarry.botCounter(t.snapshot().seats, false).count, stack: last ? last.stack : R.BUY_IN, pace: last ? last.pace || 0 : 0, awaiting: true, chips: Math.max(savedChips(), R.BUY_IN) };
    session.autoDeal[i] = false; session.bustStop[i] = 0;
    sit(index); setView(true);
    panel.setPracticeRules(session.rules[i]); panel.openRules(session.rules[i], true, 1);
  };
  // The practice table's rules applied: the felt's limit and the action clock at once, the blinds and opponents between
  // hands (`dirty` until then); `level` (the first hand) puts every opponent on exactly the starting stack, every cut
  // before every top-up, and the visitor on as much of it as they have. Only rules entered are applied, so an opponent who sat down otherwise is never sent away for the count.
  const applyPractice = (i, level) => {
    const r = session.rules[i], t = session.tables[i], C = BL.pokerCarry;
    if (!r) return;
    t.setStack(r.stack); t.setActTime(r.act);
    if (t.playing) { r.dirty = true; return; }
    r.dirty = false;
    const b = BL.pokerRules.BLINDS[r.blinds]; t.setBlinds(b[0], b[1]);
    for (let n = C.botCounter(t.snapshot().seats, false).count; n > r.bots; n--) if (!C.removeBot(t, i)) break;
    const have = C.botCounter(t.snapshot().seats, false).count;
    if (have < r.bots) C.addBots(t, i, r.bots - have, r.stack);
    if (level) {
      // (a game starting on the host's rules: its first hand draws for the button)
      t.newGame();
      const seated = t.snapshot().seats.filter(x => x && x.bot);
      for (const x of seated) if (x.stack > r.stack) t.rebuy(x.id, r.stack);
      for (const x of seated) if (x.stack < r.stack) t.rebuy(x.id, r.stack);
      topUp(t, r);
    }
    for (const p of t.snapshot().seats) if (p && p.bot && p.stack === 0) t.refill(p.id, r.stack);
  };
  const setupPractice = (i, value) => {
    const r = session.rules[i], t = session.tables[i];
    if (!r || seatTable !== i) return;
    r.blinds = value.blinds; r.act = value.act; r.bots = value.bots; r.stack = value.stack; r.pace = value.pace || 0;
    session.lastRules = { blinds: r.blinds, act: r.act, stack: r.stack, pace: r.pace };
    const first = r.awaiting;
    r.awaiting = false; panel.closeRules();
    applyPractice(i, first);
    if (!first) return;
    // (dealing by itself unless this device last turned Auto deal off)
    { const auto = autoDealSaved(); session.autoDeal[i] = auto === null ? true : auto; }
    if (t.snapshot().seats.filter(p => p && p.stack > 0).length < 2) { panel.notice("Add a computer opponent to deal: Table rules, or the + under the table."); return; }
    t.start();
  };
  const placeInAisle = () => {
    if (!avatar) return;
    // A tell cut short by standing settles before the standing pose takes the arms back, and the chair forgets it.
    if (seated && heroChair >= 0 && tells) { BL.pokerTells.settle(avatar); resetChair(heroChair); }
    BL.pokerModels.standPose(avatar);
    // Up from a chair: right behind it, CHAIR_BACK out along the rail's normal there and facing the table, or the open
    // floor nearest that. Otherwise today's spot in the aisle beside the table (the fountain fills the middle).
    let p, yaw = Math.PI;
    if (seated && heroChair >= 0) {
      const i = (heroChair / 9) | 0, T = BL.pokerModels.TABLES[i], c = BL.pokerModels.SEATS[heroChair - i * 9];
      p = BL.pokerModels.nearestClear(T.x + c.x + c.nx * CHAIR_BACK, T.z + c.z + c.nz * CHAIR_BACK, avatar, CLEAR); yaw = c.yaw;
    } else p = BL.pokerModels.nearestClear(0, BL.pokerModels.TABLES[selected].z, avatar, CLEAR);
    avatar.root.position.x = p.x; avatar.root.position.y = avatar.baseY; avatar.root.position.z = p.z;
    avatar.root.rotation.y = yaw; avatar.root.visible = true;
    pilot.setActive(true); pilot.controls.reset();
    if (seated && heroChair >= 0 && lifted) { const i = (heroChair / 9) | 0; seated = false; liftCards(i, heroChair - i * 9, 0); }
    seated = false; peekK = 0; peekPosed = false; if (seatedUi) { seatedUi.setPeek(false); seatedUi.show(false); }
    document.body.removeAttribute("data-poker-seated");
    if (claim >= 0) {
      // (a chair the server has them in meanwhile, not the one claimed, is stood up from too)
      if (seatTable >= 0 && session.live?.connected) { ghostSeat = pendingStand = true; try { session.live.action("depart"); } catch { /* the link dropped: the seat waits for the visitor */ } }
      // (the claim let go at once, for the next player; a seat given meanwhile is stood up from as it arrives)
      else if (claimSent) { unclaim = true; if (session.live?.connected) { try { session.live.action("depart"); } catch { /* the link dropped: the claim goes with it */ } } }
      const t = (claim / 9) | 0;
      claim = -1; claimSent = false;
      if (room && snapshots[t]) seatFigures(t, true);
    }
  };
  // The statues' placards: a tap, or the act button within 2 m of a plinth off the tables, opens the one board at that
  // figure's page, and its arrows page through all eight.
  const openPlacard = i => { const board = BL.pokerStatues.board(); board.go(i); hud.openBoard(board); };
  const nearPlacard = () => {
    if (seated || !avatar) return -1;
    const p = avatar.root.position, half = BL.pokerStatues.PLINTH.w / 2;
    let best = -1, bestD = 2;
    BL.pokerStatues.SLOTS.forEach((s, i) => { const d = Math.hypot(Math.max(0, Math.abs(p.x - s.x) - half), Math.max(0, Math.abs(p.z - s.z) - half)); if (d <= bestD) { bestD = d; best = i; } });
    return best;
  };
  // A seated Ooga's hip on its chair as the chair stands (poker-models.js `chairHip`), written into HIP.
  const HIP = { x: 0, z: 0 };
  // Into chair `index` of the selected table, in `view` (the visitor's choice of 3D or 2D, kept from their last seat).
  const sit = (index, view = BL.pokerSeated.savedView()) => {
    if (avatar.camp.seat?.kind === "spectator") people.standPlayer(avatar);
    const p = BL.pokerModels.TABLES[selected], s = BL.pokerModels.SEATS[index], hip = BL.pokerModels.chairHip(index, room.tables[selected].chairAt[index], BL.pokerModels.seatFwd(avatar), HIP);
    avatar.root.position.x = p.x + hip.x; avatar.root.position.z = p.z + hip.z;
    avatar.root.position.y = BL.pokerModels.sitY(avatar.traits.height); avatar.root.rotation.y = s.yaw;
    pilot.controls.reset(); pilot.setActive(false); seated = true; watching = false; heroChair = index >= 0 ? selected * 9 + index : -1;
    document.body.dataset.pokerSeated = "true";
    seatView = view; if (seatView !== "2d") lastThree = seatView;
    // (a practice table the visitor sits at deals by itself as this device last chose)
    if (!session.live) { const auto = autoDealSaved(); if (auto !== null) session.autoDeal[selected] = auto; }
  };
  // The dealer buttons on their way to a new seat (`btnSlide`, seven floats a table: from x, z, yaw, to x, z, yaw, and
  // how far along, 1 at rest), BUTTON_SLIDE s round the table's middle, easing in and out. Allocates nothing.
  const BUTTON_SLIDE = 0.7;
  // Each chair's ALL IN marker (`allInT`, -1 off the felt, 0 to 1 on its way from the dealer, 1 down in front of the
  // player): thrown in by the dealer as its player goes all in, ALLIN_FLY s along an arc ALLIN_ARC high, spinning, to the
  // player's marker spot (`markSpot`); gone with the hand's result. Allocates nothing.
  // Where seat j's markers lie at table i, into MARK: the dealer button (`which` 0) and the ALL IN or MISSED BLIND one (1).
  // With a bet in front of the seat each stands beside it (pokerModels' zones); with none, one alone lies centred on the
  // cards and two side by side, centred together. A bet pushed in moves them aside at once, one swept away only
  // after BET_GONE s, as its chips leave. They slide (MARK_EASE) rather than jump.
  const MARK = { x: 0, z: 0, yaw: 0 }, MARK_APART = 0.085, BET_GONE = 0.35, MARK_EASE = 9;
  let betIdle = null;
  const markSpot = (i, j, which, button, other) => {
    const z = BL.pokerModels.ZONES.seats[j], q = betIdle[i * 9 + j] < BET_GONE ? which ? z.allIn[button ? 1 : 0] : z.button : z.bet;
    MARK.x = q.x; MARK.z = q.z; MARK.yaw = q.yaw;
    if (q === z.bet && button && other) {
      // The button keeps to the side it stands on beside a bet.
      const c = Math.cos(q.yaw), sn = Math.sin(q.yaw), left = (z.button.x - q.x) * c - (z.button.z - q.z) * sn > 0, off = left === !which ? MARK_APART : -MARK_APART;
      MARK.x += c * off; MARK.z -= sn * off;
    }
    return MARK;
  };
  const slideMark = (n, at, dt) => {
    const k = calm ? 1 : 1 - Math.exp(-MARK_EASE * dt);
    n.position.x += (at.x - n.position.x) * k; n.position.z += (at.z - n.position.z) * k; n.rotation.y = at.yaw;
  };
  const otherMark = (i, j) => room.tables[i].missed[j].visible || allInT[i * 9 + j] >= 0;
  const ALLIN_FLY = 0.55, ALLIN_ARC = 0.32, ALLIN_SPIN = 3 * Math.PI;
  let allInT = null;
  const stepAllIns = dt => {
    const M = BL.pokerModels, deck = M.ZONES.deck;
    for (let i = 0; i < TABLE_N; i++) {
      const s = presented(i), view = room.tables[i], markers = view.allIns;
      for (let j = 0; j < 9; j++) {
        // A seat that owes a missed blind (the rules' `owe`) has the MISSED BLIND button lying where the button would.
        const p = s && s.seats[j], k = i * 9 + j, n = markers[j], miss = view.missed[j], owes = !!p && !!p.owe && !p.inHand;
        betIdle[k] = chips.tables[i].value(BL.pokerChips.BET + j) ? 0 : betIdle[k] + dt;
        const fresh = owes && !miss.visible;
        if (miss.visible !== owes) miss.visible = owes;
        if (owes) { const z = markSpot(i, j, 1, btnSeat[i] === j, true); if (fresh) { miss.position.x = z.x; miss.position.z = z.z; } miss.position.y = M.FELT_Y + 0.004; slideMark(miss, z, dt); }
        const on = !!p && p.inHand && !p.folded && p.stack === 0 && !s.result && s.phase !== "waiting";
        if (!on) { if (allInT[k] >= 0) { allInT[k] = -1; n.visible = false; } continue; }
        const z = markSpot(i, j, 1, btnSeat[i] === j, true);
        if (allInT[k] < 0) {
          allInT[k] = calm ? 1 : 0; n.visible = true;
          // The dealer's free hand reaches out after it, when it has nothing else to do.
          if (!calm && !view.deal.stage && !view.deal.dealing) view.deal.gesture("push", z.x, z.z, ALLIN_FLY);
        } else if (allInT[k] >= 1) { slideMark(n, z, dt); continue; }
        const u = allInT[k] = Math.min(1, allInT[k] + dt / ALLIN_FLY), e = smooth(u);
        n.position.x = deck.x + (z.x - deck.x) * e; n.position.z = deck.z + (z.z - deck.z) * e;
        n.position.y = M.FELT_Y + 0.01 + ALLIN_ARC * Math.sin(Math.PI * u);
        n.rotation.y = z.yaw + ALLIN_SPIN * (1 - e);
        if (u >= 1 && i === soundTable) panel.tableSound("chip", 2);
      }
    }
  };
  // The visitor's own plaques, polished: the sheet lies on the top one once the pile is at rest.
  let plaqueShine = null;
  const stepPlaques = () => {
    if (!plaqueShine) return;
    const C = BL.pokerChips, tb = seated && heroChair >= 0 ? chips.tables[(heroChair / 9) | 0] : null, n = tb ? tb.plaques(heroChair % 9) : 0;
    plaqueShine.visible = n > 0;
    if (!n) return;
    const T = BL.pokerModels.TABLES[(heroChair / 9) | 0], q = tb.plaqueZone(heroChair % 9), p = plaqueShine.position;
    p.x = T.x + q.x; p.z = T.z + q.z; p.y = C.FELT + n * C.STEP + 0.0012; plaqueShine.rotation.y = q.yaw + Math.PI;
  };
  const stepButtons = dt => {
    // (a button that waited out a draw for the button goes to the seat that drew highest once the draw is done)
    for (let i = 0; i < TABLE_N; i++) { const s = snapshots[i]; if (s && s.dealer >= 0 && btnSeat[i] !== (room.tables[i].deal.drawAhead && !room.tables[i].deal.drawDealt ? BUTTON_HOME : s.dealer)) placeButton(i, s, true); }
    for (let i = 0; i < TABLE_N; i++) {
      const k = i * 7;
      if (btnSlide[k + 6] >= 1) { const j = btnSeat[i]; if (j >= 0) slideMark(room.tables[i].button, markSpot(i, j, 0, true, otherMark(i, j)), dt); continue; }
      const u = btnSlide[k + 6] = Math.min(1, btnSlide[k + 6] + dt / BUTTON_SLIDE), e = smooth(u), n = room.tables[i].button;
      const x0 = btnSlide[k], z0 = btnSlide[k + 1], x1 = btnSlide[k + 3], z1 = btnSlide[k + 4];
      const a0 = Math.atan2(x0, z0), a1 = Math.atan2(x1, z1), r0 = Math.hypot(x0, z0), r1 = Math.hypot(x1, z1);
      const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), dy = Math.atan2(Math.sin(btnSlide[k + 5] - btnSlide[k + 2]), Math.cos(btnSlide[k + 5] - btnSlide[k + 2]));
      const a = a0 + da * e, r = r0 + (r1 - r0) * e;
      // (to or from the dealer's home spot it goes straight across the felt, as the dealer slides it over)
      if (btnStraight[i]) { n.position.x = x0 + (x1 - x0) * e; n.position.z = z0 + (z1 - z0) * e; }
      else { n.position.x = Math.sin(a) * r; n.position.z = Math.cos(a) * r; }
      n.rotation.y = btnSlide[k + 2] + dy * e;
    }
  };
  // What a dealer takes to collect the cards and shuffle, once the result has been shown.
  const GATHER_S = 6.6;
  const syncTable = i => {
    const t = session.tables[i], view = room.tables[i], s = t.snapshot(i === seatTable && !pendingStand ? HERO : null), was = snapshots[i];
    if (panel && i === selected && was) {
      // Sample the previous live deadline before replacing it with the next actor's clock.
      if (session.live?.connection === "live" && was.hand === s.hand && (panel.focused || seatTable === selected)) panel.clock(was.clock, clockNow(), seatTable === selected && !pendingStand, false);
      if (panel.focused || seatTable === selected) panel.actions(i, s, was);
    }
    snapshots[i] = s; view.version = t.version;
    // What the presented hand keeps from before its result (`presented`): the log as it stood while the hand was open
    // (the log is a rolling dozen lines, so its length would not do), and who sat where as the result came in, since on
    // a hosted table a chair can change hands while the dealer still presents it. There every other player's id is
    // its chair's, so a newcomer is told from the winner by not being in the hand.
    if (!s.result) histWas[i] = s.history;
    else if (!was || !was.result || was.hand !== s.hand) resultIds[i] = s.seats.map(p => p ? p.id : null);
    // How long what this table shows has still to play (`end`, for the hand and as far into its sequence as was last
    // seen) outlives the visit and a switch to the live tables, so a first look takes it up where it stands.
    const show = session.show || (session.show = { hand: new Int32Array(TABLE_N).fill(-1), seen: new Int32Array(TABLE_N), end: new Float64Array(TABLE_N) });
    const seen = s.sequence ? s.sequence.length : 0, at = performance.now() / 1000;
    const left = show.hand[i] === s.hand && show.seen[i] === seen ? Math.max(0, show.end[i] - at) : -1;
    // The dealer plays the snapshot's deals, burns, folds and result back from its deck (poker-deal.js), with reduced
    // motion too: a card dealt or a hand folded is the game, not a flourish (a first look puts everything in place).
    // (a hand wanted at once: the last one's collect and shuffle are cut short)
    if (s.cut && was && s.hand !== was.hand) view.deal.hurry();
    view.deal.sync(s, was, !was, left);
    show.hand[i] = s.hand; show.seen[i] = seen; show.end[i] = at + view.deal.restTime();
    let human = 0;
    for (let j = 0; j < s.seats.length; j++) if (s.seats[j] && !s.seats[j].bot) human = 1;
    humanAt[i] = human;
    BL.pokerTells.view(s, tellViews[i]); tellFresh[i] = 1;
    if (s.result && completed[i] !== s.hand) {
      if (!session.live && i === seatTable) keepChips(t);
      if(was && !was.result && was.hand===s.hand){
        // Awards include uncalled bets returned to their owner. Rank only play chips won.
        const won=s.result.awards.map((_,j)=>BL.pokerRules.won(s.result,j));
        won.forEach((amount,j)=>{
          const seat=was.seats[j];
          if(amount<100 || !seat || seat.bot)return;
          const name=s.result.names?.[j] || seat.name;
          game.recordDenWin(seat?.id===HERO ? avatar?.traits.display || name : name,amount,i);
          if(i===seatTable || panel.focused && i===selected)room.hall.halving.award(i);
        });
      }
      // A table of computer opponents more than FAR_DEAL metres from the view deals its next hand later.
      const p = BL.pokerModels.TABLES[i], far = !human && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) > FAR_DEAL;
      if (was && !was.result && was.hand === s.hand && seatTable === i && !game.state.emberDen.bigWin) {
        const chair = was.seats.findIndex(seat => seat && seat.id === HERO);
        if (chair >= 0 && s.result.pots.some(pot => !pot.refund && pot.amount >= 100 && pot.winners.includes(chair))) {
          game.recordDen("bigWin"); hud.toast("Cold Storage is open to you.");
        }
      }
      // (and never before the dealer has collected the cards and shuffled: the countdown waits it out)
      const rest = view.deal.restTime(), R = BL.pokerRules, mine = !session.live && session.rules && session.rules[i];
      completed[i] = s.hand; nextHand[i] = Math.max(far ? NEXT_FAR : 5, rest);
      if (mine) nextHand[i] = Math.max(nextHand[i], rest - GATHER_S - (s.result.revealed ? R.DEAL.SHOW : R.DEAL.FOLD_WIN) + R.PACES[mine.pace || 0]);
      // A hand ending at the table the visitor sits at or watches, won or lost, dips the music, only when this visit saw it played.
      if (cheers && was && (!was.result || was.hand !== s.hand) && (i === seatTable || panel.focused && i === selected)) audio.win();
    }
    chips.sync(i, s, was, calm);
    seatFigures(i, !was || calm);
    placeButton(i, s, !!was);
  };
  // Table i's button for its snapshot `s` (`seen`: not a first look). A new button seat: the button slides there round
  // the felt (`stepButtons`), as a dealer slides it, from where it lies; on a first look, or under reduced motion, it is
  // set down in place. While a draw for the button still has cards to deal (`deal.drawAhead`, `drawDealt`) it waits where
  // it lay (hidden at a table that never had one), so the draw is not given away; `stepButtons` slides it to the seat that
  // drew highest as that is named.
  // The button's home while a draw for the button plays: on the felt in front of the dealer, beside the deck (`btnSeat`
  // BUTTON_HOME there), from where the dealer moves it to the seat that drew highest.
  // (`btnStraight`: a table's button slides straight across, not round the felt: to or from that home)
  let btnStraight = null;
  const BUTTON_HOME = -2;
  // (made the first time it is wanted: the scene's file reads no model at load, so its deferred chunk loads alone)
  let homeSpot = null;
  const HOME_SPOT = () => homeSpot || (homeSpot = Object.freeze({ x: 0.72, z: BL.pokerModels.ZONES.deck.z + 0.04, yaw: 0 }));
  const placeButton = (i, s, seen) => {
    const view = room.tables[i], waits = view.deal.drawAhead && !view.deal.drawDealt;
    view.button.visible = s.dealer >= 0;
    if (s.dealer < 0) { btnSeat[i] = -1; return; }
    const to = waits ? BUTTON_HOME : s.dealer;
    if (to === btnSeat[i]) return;
    const b = waits ? HOME_SPOT() : markSpot(i, s.dealer, 0, true, otherMark(i, s.dealer)), n = view.button, k = i * 7, slide = btnSeat[i] !== -1 && seen && !calm;
    btnStraight[i] = btnSeat[i] === BUTTON_HOME || to === BUTTON_HOME ? 1 : 0;
    btnSeat[i] = to; n.position.y = BL.pokerModels.FELT_Y + 0.02;
    btnSlide[k] = n.position.x; btnSlide[k + 1] = n.position.z; btnSlide[k + 2] = n.rotation.y;
    btnSlide[k + 3] = b.x; btnSlide[k + 4] = b.z; btnSlide[k + 5] = b.yaw; btnSlide[k + 6] = slide ? 0 : 1;
    if (!slide) { n.position.x = b.x; n.position.z = b.z; n.rotation.y = b.yaw; }
  };
  // Table i's seated figures, chips and chairs from its last snapshot (its cards are the dealer's), run on a table event and when a
  // chair's remote changes (a live seat taken by its player's own Ooga keeps no stand-in). A chair follows its seat,
  // taken or empty (`snap`: at once, on the visit's first look or with reduced motion).
  // Others see a player sit down as one thing: a chair a person has just taken stays without a stand-in (`arriving`, until
  // when) while their own Ooga's pose comes, and the NPC who sat there gets up and walks out (`getUp`).
  const ARRIVE_S = 1;
  let sat = null, arriving = null;
  // A player whose own Ooga is not in their chair: on the floor (`onFloor`, its body), it is nobody's stand-in; not in the
  // room (joining, gone, or playing on in a hidden tab), their character sits there meanwhile (`traitsOf`). `noteText`, over
  // the chair, says when they are joining (JOIN_S at most, from `joinAt`), leaving or reconnecting.
  const JOIN_S = 15;
  let joinAt = null, floorAt = null, noteCode = null, noteText = null, claimedBy = null, seek = "", found = null;
  const playerTraits = new Map();
  const seekBody = rec => { if (rec.login === seek) { const b = remotes.body(rec.id); if (b && b.root.visible) found = b; } };
  const onFloor = login => { seek = login; found = null; BL.net.remotes.forEach(seekBody); return found; };
  const traitsOf = login => {
    let t = playerTraits.get(login);
    if (!t) { const c = BL.net.characterOf(login); playerTraits.set(login, t = BL.contributors.traitsFor(c ? c.handle : login)); }
    return t;
  };
  const NOTES = ["", " is joining\u2026", " is leaving\u2026", " is reconnecting\u2026"];
  // Each frame: what the chair k says of its player; true when its figure is to be made again.
  const noteSeat = k => {
    const p = snapshots[(k / 9) | 0].seats[k % 9];
    // An NPC's chair, claimed by a player: whose it is next (the visitor's own says so in their seat view).
    const next = p && p.bot && session.live && claim !== k && p.claimed || "";
    if (next !== claimedBy[k]) { claimedBy[k] = next; noteCode[k] = 0; noteText[k] = next ? `Claimed by ${next}` : ""; }
    if (next) return false;
    const who = p && !p.bot && p.login && p.id !== HERO && !!session.live;
    const now = performance.now() / 1000;
    if (!who) joinAt[k] = 0;
    else if (owner[k]) joinAt[k] = -Infinity;
    else if (!joinAt[k]) joinAt[k] = now;
    const away = who && !owner[k] && !arriving[k], floor = away && onFloor(p.login) ? 1 : 0;
    const code = !away ? 0 : p.leaving ? 2 : p.gone ? 3 : !floor && now - joinAt[k] > 1.5 * ARRIVE_S && now - joinAt[k] < JOIN_S ? 1 : 0;
    if (code !== noteCode[k]) { noteCode[k] = code; noteText[k] = code ? p.name + NOTES[code] : ""; }
    if (floor === floorAt[k]) return false;
    floorAt[k] = floor;
    return true;
  };
  const NOTE_Y = 1.75;
  const drawNotes = (c, project) => {
    if (salon >= 0 || !session.live) return;
    const i = session.live.table, T = BL.pokerModels.TABLES[i];
    for (let j = 0; j < 9; j++) {
      const text = noteText[i * 9 + j];
      if (!text) continue;
      const s = BL.pokerModels.SEATS[j], at = project(T.x + s.x, NOTE_Y, T.z + s.z);
      if (!at) continue;
      c.save();
      c.font = STARTING_FONT; c.textAlign = "center"; c.textBaseline = "middle";
      const w = c.measureText(text).width + 16, x = Math.round(at.x), y = Math.round(at.y);
      c.fillStyle = "rgba(20,40,32,0.86)"; c.fillRect(x - w / 2, y - 12, w, 24);
      c.fillStyle = "#f4dda2"; c.fillText(text, x, y);
      c.restore();
    }
  };
  const seatFigures = (i, snap = false) => {
    const s = snapshots[i], view = room.tables[i];
    for (let j = 0; j < BL.pokerModels.SEATS.length; j++) {
      const p = s.seats[j], slot = BL.pokerModels.SEATS[j];

      // On a live table a seat no human holds may keep a seated guest (`liveFigure`): a figure only, no rule seat,
      // gone the moment a player sits there.
      const k9 = i * 9 + j;
      // (nor one whose chair the visitor has sat down in, `claimSeat`)
      const bot = !!p && p.bot && claim !== k9 && !owner[k9], figure = !p && liveFigure(i, j) && !owner[k9];
      // A remote honoured at this chair (`owner`, `pokerPresence.resolve`) holds it too, where this page has the seat empty.
      BL.pokerModels.seatChair(view, j, !!p || figure || !!owner[i * 9 + j], snap);
      const person = !!session.live && !!p && !p.bot && p.id !== HERO ? 1 : 0;
      if (person && !sat[k9] && !owner[k9]) arriving[k9] = performance.now() / 1000 + ARRIVE_S;
      sat[k9] = person;
      const visibleActor = bot || figure || person && !owner[k9] && !arriving[k9] && !(p.login && onFloor(p.login));
      // A computer opponent sits as its seat's cast member, a live player as the hashed stand-in, never a real
      // contributor; when the seat changes hands, empties or is the visitor's, the old figure leaves the table.
      const traits = visibleActor ? person && p.login ? traitsOf(p.login) : BL.pokerCrowdModels.seatFigure(i, j, bot || figure) : null;
      // A figure leaving is never written again and one arriving starts in the plain sitting pose, so the chair's tell restarts.
      if (view.actors[j] && view.actors[j].traits !== traits) {
        const left = view.actors[j];
        if (left.npc && !calm && crowd) getUp(i, j); else { S.removeChild(view.root, left.root); view.actors[j] = null; resetChair(k9); }
      }
      if (visibleActor && !view.actors[j]) {
        resetChair(i * 9 + j);
        const actor = BL.models.caveman(traits);
        actor.npc = bot;
        if (person && p.login) { BL.crew.preparePresentation(actor); for (const part of ["snack", "jetpack", "jetFlame", "dog"]) if (actor.parts[part]) actor.parts[part].visible = false; }
        // At the game's scale 1, as every Ooga, its hip over the seat as the visitor's sits, on its chair where it stands.
        BL.pokerModels.sitPose(actor);
        const hip = BL.pokerModels.chairHip(j, view.chairAt[j], BL.pokerModels.seatFwd(actor), HIP);
        actor.root.position.x = hip.x; actor.root.position.z = hip.z; actor.root.position.y = BL.pokerModels.sitY(traits.height);
        actor.root.rotation.y = slot.yaw;
        // A cast member's item stays in hand (its dress hides the club when it carries none).
        if (actor.parts.club && !bot && !figure) actor.parts.club.visible = false;
        // Held a little up in the hand, clear of the seat it would rest in.
        else if (actor.parts.club?.visible) actor.parts.club.position.y += 0.11;
        if (actor.parts.gun) actor.parts.gun.visible = false;
        view.actors[j] = actor; S.addChild(view.root, actor.root);
      }
    }
  };
  // The seated figures this page poses ride their chairs as they slide (bit j of `moving` for chair j): a computer
  // opponent's or stand-in's. The visitor's own is `seatHero`'s, a remote player's the pool's `posed`.
  const followChairs = (i, moving) => {
    const view = room.tables[i];
    for (let j = 0; j < 9; j++) {
      if (!(moving & (1 << j))) continue;
      const a = view.actors[j], d = view.chairAt[j];
      if (a) { const hip = BL.pokerModels.chairHip(j, d, BL.pokerModels.seatFwd(a), HIP); a.root.position.x = hip.x; a.root.position.z = hip.z; }
    }
  };
  // The visitor's own Ooga on its chair, every frame while seated: a chair put in place at once (a first look at the
  // table, reduced motion) never counts as moving, and an Ooga left where an empty chair stood sits 0.3 m into the rail.
  const seatHero = () => {
    const i = (heroChair / 9) | 0, j = heroChair - i * 9, t = BL.pokerModels.TABLES[i];
    const hip = BL.pokerModels.chairHip(j, room.tables[i].chairAt[j], BL.pokerModels.seatFwd(avatar), HIP);
    avatar.root.position.x = t.x + hip.x; avatar.root.position.z = t.z + hip.z;
  };
  // The panel's face at each seat of the selected table, from one record a seat reused every update: the visitor's
  // own Ooga, else a live player's own Ooga when they sit there as themselves, else the figure seated there (a bot's
  // cast member, a live player's stand-in). The key changes only when the character does, so the panel paints only then.
  const faces = [];
  const faceFor = (i, p) => {
    if (!p) return null;
    const mine = p.id === HERO, rec = !mine && !p.bot ? owner[selected * 9 + i] : null, body = rec ? remotes.body(rec.id) : null;
    if (body) {
      const f = faces[i];
      if (f.cave !== body || f.tag !== rec) { f.cave = body; f.tag = rec; f.key = "remote:" + rec.id + ":" + rec.body; }
      return f;
    }
    const cave = mine ? avatar : room.tables[selected].actors[i] || (p.login && onFloor(p.login));
    if (!cave) return null;
    const f = faces[i], tag = mine ? HERO : p.bot ? "" : p.id;
    if (f.cave !== cave || f.tag !== tag) { f.cave = cave; f.tag = tag; f.key = mine ? "me:" + cave.traits.name : p.bot ? "bot:" + cave.traits.name : "live:" + p.id; }
    return f;
  };
  // Whose own Ooga sits at seat j of the selected table, for the rail's voice marks: their id in the room, 0 the visitor,
  // -1 nobody's (an empty chair, a computer opponent or a stand-in).
  const personAt = j => { const k = selected * 9 + j; return seated && k === heroChair ? 0 : owner[k] ? owner[k].id : -1; };
  // What a table shows of its hand while its dealer has not yet got to the result (`deal.beforeResult`): the rules settle
  // an all in at once, board, showdown and pot together, and the dealer then runs the streets out at its own pace, so
  // until it shows the result the 2D panel and the seated HUD are given the hand as it stands on the felt: the board's
  // cards dealt so far, the pot still in the middle, every stack as it was before the award, nobody's hand shown but the
  // visitor's own, nobody to act and no result. Made again only when another board card lands or the table changes (`stagedKey`); everything
  // that plays the game (the bots, the pre-action, the next deal) reads the real snapshot.
  const STREET = ["preflop", "preflop", "preflop", "flop", "turn", "river"];
  let staged = null, stagedKey = null, shownList = null, histWas = null, resultIds = null, shownStage = 0;
  const boardShown = i => { let n = 0; const b = room.tables[i].board; for (let k = 0; k < 5; k++) if (b[k].visible) n++; return n; };
  const stageOf = i => { const s = snapshots[i]; return room && s && s.result && room.tables[i].deal.beforeResult ? 1 + Math.min(boardShown(i), s.board.length) : 0; };
  const presented = i => {
    const s = snapshots[i], stage = stageOf(i);
    if (!stage) return s;
    // (by the table's version too: a seat sitting out or a chair taken while the dealer still presents must show at once)
    const n = stage - 1, key = s.version * 16 + n;
    if (stagedKey[i] !== key) {
      stagedKey[i] = key;
      staged[i] = { ...s, phase: STREET[n], board: s.board.slice(0, n), result: null, turn: -1, legal: null, clock: null, pot: s.lastPot, history: histWas[i] || [],
        seats: s.seats.map((p, j) => p && { ...p, stack: p.stack - (p.inHand && resultIds[i] && resultIds[i][j] === p.id ? s.result.awards[j] || 0 : 0), cards: p.id === HERO ? p.cards : p.cards.map(() => null) }) };
    }
    return staged[i];
  };
  // The table panel (2D) keeps the sheet out of the way while a hand plays; seated in 3D it stays, as it was left.
  const hidePanels = () => hud.setPanelsHidden(seatTable >= 0 && session.tables[seatTable].playing && !in3d());
  // The visitor's chips, all of them, in the banner beside their Ooga: their seat's as the table shows it (a hand's pot only
  // once the dealer has given it) and the rest of their total, the server's for a signed-in player.
  // Chips at another table (another tab or device) are as last counted, and said to be.
  let chipRest = -1, chipSeat = 0, chipOut = 0, chipGiven = -1, chipShown = "";
  const chipTotal = () => {
    if (blackjack?.seat >= 0) {
      chipSeat = blackjack.inPlay(); chipRest = blackjack.rest; chipOut = blackjack.afar; chipGiven = blackjack.given; return;
    }
    const live = session.live, i = seatTable;
    // (a hand over but still playing out has its bets in the pot: the total stands until the dealer gives it)
    if (live && i >= 0 && chipSeat > 0 && chipRest >= 0 && stageOf(i)) return;
    const s = i >= 0 ? presented(i) : null, me = s && s.seats.find(p => p?.id === HERO);
    chipSeat = me ? me.stack + me.totalBet + (me.rack || 0) : 0;
    if (!live) { chipOut = 0; chipGiven = -1; chipRest = me ? 0 : BL.pokerLive.hosted() ? -1 : savedChips(); return; }
    if (!live.serverDeals) chipRest = chipGiven = -1;
    else if (live.rest >= 0) { chipRest = live.rest; chipOut = live.afar; chipGiven = live.given; }
  };
  // Written out under a million (345,675); from a million up, in millions (or billions) to two decimals, cut rather than
  // rounded so it never says more than there is (1.23M).
  const shortChips = n => {
    if (n < 1e6) return n.toLocaleString("en-US");
    const [unit, size] = n < 1e9 ? ["M", 1e6] : ["B", 1e9];
    return (Math.floor(n * 100 / size) / 100).toFixed(2) + unit;
  };
  // The total the visitor is topped up to for free: a buy-in, or what a signed-in player's server says once they have had
  // 10,000 chips, told to them the moment it rises (`fullWas`, 0 until the first reading).
  let fullWas = 0;
  const freeTotal = () => session.live?.full || BL.pokerRules.BUY_IN;
  // The visitor's balance on the leaderboard (null unknown, or with chips at another table, whose count may be behind the
  // server's), and when a result at their own seat last changed it: theirs to show before the server's list for SAVING_FOR ms.
  const SAVING_FOR = 30000;
  let netWas = null, netAt = -Infinity;
  const countNet = () => {
    const net = chipRest >= 0 && chipGiven > 0 && !chipOut ? chipRest + chipSeat - chipGiven : null;
    if (net === netWas) return;
    if (net !== null && netWas !== null && (seatTable >= 0 || blackjack?.seat >= 0)) netAt = performance.now();
    netWas = net;
  };
  const showChipTotal = () => {
    chipTotal(); countNet();
    const full = session.live?.full || 0;
    if (full) { if (fullWas && full > fullWas) hud.toast(`You've had ${full.toLocaleString("en-US")} chips! From now on you can top up to ${full.toLocaleString("en-US")} for free.`); fullWas = full; }
    const n = chipRest < 0 ? -1 : chipRest + chipSeat;
    const key = n + ":" + chipOut;
    if (key === chipShown) return;
    chipShown = key;
    const b = document.getElementById("chips-hud"), words = n.toLocaleString("en-US") + " chips" + (chipOut ? ", " + chipOut.toLocaleString("en-US") + " of them at another table as last counted" : "");
    b.hidden = n < 0; document.getElementById("chips-tip").textContent = words; b.setAttribute("aria-label", "Your chips: " + words);
    document.getElementById("chips-count").textContent = shortChips(n);
    chipsBoard?.changed();
  };
  const ownChips = () => {
    const n = chipRest + chipSeat, full = freeTotal();
    return [n, chipOut ? `${chipOut.toLocaleString("en-US")} at another table, as last counted` : !chipSeat && n < full ? `The cashier tops you up to ${full.toLocaleString("en-US")} for free` : "",
      netWas !== null && performance.now() - netAt < SAVING_FOR ? { balance: netWas, at: netAt } : null];
  };
  const tellChips = () => chipsBoard.open(ownChips);
  const updatePanel = () => {
    showChipTotal();
    for (let i = 0; i < TABLE_N; i++) shownList[i] = presented(i);
    shownStage = stageOf(selected);
    hidePanels();
    panel.setPracticeRules(!session.live && seatTable >= 0 && seatTable === selected ? session.rules[seatTable] : null);
    panel.setLive(session.live ? { ...(session.live.fairness || { phase: "connecting" }), connection: session.live.connection, busy: session.live.busy,
      serverDeals: !!session.live.serverDeals, host: !!session.live.host, setup: session.live.setup, chips: session.live.purse } : null);
    panel.update(selected, shownList, seatTable >= 0 && (!pendingStand || session.live) ? HERO : null, pendingStand, session.paused, session.autoDeal[selected]);
    panel.setPre(preAction && seatTable === selected ? preAction.kind : "");
    shownCountdown = null;
    refreshSeated();
    den?.update({ seat: pendingStand ? -1 : seatTable, me: HERO, ooga: avatar ? avatar.traits.name : "", live: !!session.live, watching: watching ? selected : -1 });
  };
  const refresh = (force = false) => {
    for (let i = 0; i < TABLE_N; i++) if (force || !snapshots[i] || room.tables[i].version !== session.tables[i].version) syncTable(i);
    updatePanel();
  };
  const select = i => {
    if (blackjack?.active || liftRide || salon >= 0 || !Number.isInteger(i) || i < 0 || i >= TABLE_N) return;
    if (seatTable >= 0 && i !== seatTable) { panel.notice("Stand from your current table before switching tables."); return; }
    if (session.live && i !== selected) { try { session.live.action("watch", i); } catch (e) { panel.notice(e.message); return; } }
    // A table view while carrying puts the guest down; a walk to a chair stops; a seat saved elsewhere is let go.
    if (carry.npc && carry.phase >= LIFT && carry.phase <= WIND) putDown();
    else if (carry.phase === WALK) dropRequest();
    if (quickWait >= 0 && quickWait !== i) quickWait = -1;
    selected = i;
    if (seatTable >= 0 && !pendingStand) sit(session.tables[i].snapshot().seats.findIndex(s => s?.id === HERO));
    updatePanel(); setView(true);
  };
  // Y at an empty chair of a hosted table: the visitor sits down in it at once, in their seat view, and the seat is
  // asked for as soon as that table's link is live (`sendClaim`, from the link's every change), rather than waiting at
  // the table panel for the link to come up. Taken meanwhile, or never answered, the claim stands them back up.
  const CLAIM_WAIT = 12;
  // Whether the live table i is waiting on its host to choose the settings for its first hand (poker.js `setup.awaiting`).
  // How a seat is asked for at a live table: at the hosted ones the chair alone (poker-seated.js then offers the chips).
  const joinPlan = live => live.serverDeals ? "look" : seatPlan();
  const awaitingAt = i => {
    if (!session.live && !pendingLive) return !!session.rules && !!session.rules[i] && session.rules[i].awaiting;
    const l = session.live || pendingLive; return !!l && l.table === i && !!l.setup && !!l.setup.awaiting;
  };
  // (`claimTold`: the visitor has been told that theirs waits on an NPC's hand)
  let claimTold = false;
  const claimSeat = k => {
    const i = (k / 9) | 0, live = session.live || pendingLive;
    if (carry.npc) putDown(); else dropRequest();
    quickWait = -1; unclaim = false;
    if (session.live && session.live.connection === "failed") connectLive(true).catch(error => panel?.notice(error.message));
    else if (live && live.table !== i) live.action("watch", i);
    selected = i; claim = k; claimSent = false; claimAt = performance.now() / 1000;
    claimTold = false;
    // (an NPC still playing its hand plays on, unseen from its own chair; to everyone else it sits there and the visitor is
    // not seen, poker-presence.js, until the server gives them the seat)
    if (snapshots[i].seats[k % 9]?.bot) { if (npcPlays(i, k % 9) && served(i)) hideFigure(i, k % 9); else getUp(i, k % 9); }
    BL.net.poseNow();
    sit(k % 9); setView(true); refreshSeated();
    if (!live) ensureLive();
    else sendClaim(live);
  };
  // The chair the server has the visitor in, as `table * 9 + seat`; and whether it is one they can leave for their claim.
  const heldSeat = live => seatTable * 9 + live.tables[seatTable].snapshot().seats.findIndex(s => s?.id === HERO);
  const elsewhere = live => {
    const k = heldSeat(live), s = live.tables[seatTable].snapshot();
    return live.serverDeals && k !== claim && !(live.tables[seatTable].playing && s.seats[k % 9].inHand);
  };
  const sendClaim = live => {
    if (claim < 0 || session.live !== live || !live.connected || live.table !== ((claim / 9) | 0)) return;
    const there = live.tables[live.table].snapshot().seats[claim % 9];
    // (an NPC's chair, asked for, comes free as the hand ends: the visitor waits in it)
    if (claimSent && live.asked) {
      if (!claimTold && there && there.bot) { claimTold = true; hud.toast(`Seat claimed. It's yours when ${there.name} finishes this hand.`); }
      claimAt = performance.now() / 1000; return;
    }
    if (there && (!there.bot && there.id !== HERO || claimSent && there.claimed)) { placeInAisle(); setView(false); hud.toast("Someone took that seat first."); return; }
    const nickname = document.querySelector('[data-poker="nickname"]').value.trim() || "Ooga";
    if (claimSent) return;
    try { live.action("seat", { name: nickname, seat: claim % 9, style: panel.chipStyle, plan: joinPlan(live) }); claimSent = true; claimAt = performance.now() / 1000; }
    catch (e) { panel.notice(e.message); }
  };
  // While walking the floor, the live link follows the table the visitor is nearest (within WARM_REACH of its edge), so
  // its chips, cards and turn have filled in by the time they reach it. Tables stand 8.5 m apart edge to edge, so from
  // that far one may be in reach from the aisle between two: the one followed stays until another is WARM_KEEP nearer,
  // so walking down the middle of an aisle does not switch the link back and forth.
  const WARM_REACH = 6, WARM_KEEP = 1;
  const warmTable = () => {
    const live = session.live;
    if (!live || blackjack?.active || seated || watching || seatTable >= 0 || carry.phase === QUEUED || carry.phase === WALK || claim >= 0 || panel.focused || !avatar || pilot.player !== avatar || salon >= 0) return;
    const p = avatar.root.position, models = BL.pokerModels;
    let best = -1, bestD = 1e9;
    for (let i = 0; i < models.TABLES.length; i++) {
      const t = models.TABLES[i], dx = Math.max(0, Math.abs(p.x - t.x) - models.TABLE_HX), dz = Math.max(0, Math.abs(p.z - t.z) - models.TABLE_HZ), d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0 || best === selected || bestD > WARM_REACH * WARM_REACH) return;
    const cur = models.TABLES[selected];
    if (cur) {
      const dx = Math.max(0, Math.abs(p.x - cur.x) - models.TABLE_HX), dz = Math.max(0, Math.abs(p.z - cur.z) - models.TABLE_HZ);
      if (Math.sqrt(dx * dx + dz * dz) < Math.sqrt(bestD) + WARM_KEEP) return;
    }
    try { live.action("watch", best); } catch { return; }
    if (quickWait >= 0 && quickWait !== best) quickWait = -1;
    selected = best;
  };
  const connectLive = async (retry = false) => {
    if (connecting || session.live && !retry) return;
    if (!session.live && seatTable >= 0) throw new Error("Leave your practice seat before connecting");
    if (retry && session.live?.connection !== "failed") return;
    if (retry) session.live.dispose();
    const visitId = visit;
    connecting = true;
    panel.setConnecting(true); updatePanel();
    let restoring = true, hosting = false;
    const live = BL.pokerLive.create(() => {
      if (!panel || session?.live !== live) return;
      HERO = live.identity || "connecting";
      if (restoring && live.connected) { selected = live.table; restoring = false; }
      const previous = seatTable;
      seatTable = live.tables.findIndex(t => t.snapshot().seats.some(s => s?.id === HERO));
      // A seat sent for and let go before the server gave it (`unclaim`) is stood up from as it arrives.
      if (seatTable >= 0 && previous < 0 && unclaim) { unclaim = false; ghostSeat = true; pendingStand = true; try { live.action("depart"); } catch { /* the link dropped: the seat waits for the visitor */ } }
      // The server has them in another chair than the one they are sitting down in: one it held from before, or one asked
      // for and let go as it was given. They move to the chair chosen, unless the hand under way has them in the other.
      else if (seatTable >= 0 && claim >= 0 && elsewhere(live)) sendClaim(live);
      else if (seatTable >= 0 && (previous < 0 || claim >= 0)) {
        if (claim >= 0 && claim !== heldSeat(live)) hud.toast("You're still in the hand at this seat.");
        claim = -1; claimSent = false; quitColdStorage(); selected = seatTable; pendingStand = false;
        if (blackjack?.active) blackjack.close();
        sit(live.tables[seatTable].snapshot().seats.findIndex(s => s?.id === HERO)); setView(true);
      }
      else if (claim >= 0) sendClaim(live);
      // Back in a chair stood up from during the hand, its leaving taken back (`sit-chair`).
      if (retake && !live.departing) { retake = false; if (seatTable >= 0 && pendingStand) { pendingStand = false; selected = seatTable; sit(live.tables[seatTable].snapshot().seats.findIndex(s => s?.id === HERO)); setView(true); } }
      if (live.departing && seatTable >= 0 && !pendingStand) { pendingStand = true; placeInAisle(); setView(false); }
      if (previous >= 0 && seatTable < 0) { pendingStand = false; if (ghostSeat) ghostSeat = false; else { placeInAisle(); if (panel.focused) setView(false); } }
      // The visitor sat down first at a hosted table: its rules are theirs to set, once as they become its host.
      const host = !!live.host && seatTable >= 0 && !!live.setup;
      // (a table handed to them with its game under way is told, never a menu over the hand they are playing)
      if (host && !hosting) { if (live.setup.awaiting) panel.openRules(live.setup, true); else if (previous >= 0) hud.toast("You host this table now."); }
      // The table handed on, or the visitor stood, with its rules still open.
      if (!host && hosting) { panel.closeRules(); if (seatTable >= 0 && live.setup?.awaiting) hud.toast("Setting up this table has passed to the next player."); }
      hosting = host;
      refresh(true);
    }, message => { if (panel && session?.live === live) panel.notice(message); }, world.poker.tables, i => {
      // Table i changed hands between this page's NPC game and the server's table: what was shown is let go and the
      // other is taken as it stands (a first look), so the NPCs' hand stops the moment someone sits there.
      if (!panel || session?.live !== live) return;
      forgetTable(i); snapshots[i] = null; holeDealing[i] = 0; nextHand[i] = 5; completed[i] = 0;
      if (live.local(i)) warmTableHand(i);
    });
    pendingLive = live;
    try {
      await live.connect(selected);
      if (visitId !== visit || !panel || leaving) { live.dispose(); return; }
      if (seatTable >= 0) placeInAisle();
      for (let i = 0; i < TABLE_N; i++) forgetTable(i);
      // (the tables nobody sits at play on with the practice tables' clock, dealing and bust state)
      const P = world.poker;
      session = { tables: live.tables, live, selected, paused: false, pendingStand: false, clock: P.clock, clocks: P.clocks, rules: P.rules, autoDeal: P.autoDeal, bustStop: P.bustStop, refillNext: P.refillNext };
      HERO = live.identity || "connecting"; seatTable = refilledFor = -1; fullWas = 0; pendingStand = false; snapshots.fill(null); refresh(true);
      if (scene.debug) scene.debug.poker.session = session;
    } catch (error) { live.dispose(); if (visitId === visit) throw error; }
    finally { if (visitId === visit) { pendingLive = null; connecting = false; if (panel) { panel.setConnecting(false); updatePanel(); } } }
  };
  const action = (name, value, expectedVersion) => {
    if (blackjack?.active) { if (name === "den-sit" || name === "watch") hud.toast("Leave the blackjack table first."); return; }
    if(liftRide)return;
    if (name === "watch-close") { watch(-1); return; }
    if (salon >= 0) { hud.toast("Return to the gaming floor to use a table."); return; }
    if (name === "redraw") { updatePanel(); return; }
    if (name === "watch") { watch(value); return; }
    if (name === "watch-near") { if (offeredTable >= 0) watch(offeredTable); return; }
    if (name === "watch-sit") { action("den-sit", selected); return; }
    // From the Ember Den tab or the watched table's panel: a table's first open chair.
    if (name === "den-sit") {
      const j = openChair(value);
      if (j < 0) { hud.toast("No open seat there right now."); return; }
      if (leavingSeat()) { hud.toast("You're still leaving your last seat. Try again after this hand."); return; }
      if (BL.pokerLive.hosted() && seatTable < 0) { claimSeat(value * 9 + j); return; }
      select(value);
      if (selected === value) action("seat", j);
      return;
    }
    // Y at an empty chair the visitor faces: that table, that chair.
    if (name === "sit-chair") {
      // (the chair the prompt offered, never the one beside it if it has just been taken)
      const k = offeredChair, held = k >= 0 && snapshots[(k / 9) | 0]?.seats[k % 9];
      const i = (k / 9) | 0;
      if (k < 0 || held && held.id !== HERO && !held.bot || !held && npcAt(i, k % 9)) { hud.toast("Someone took that seat first."); return; }
      const pick = npcPlays(i, k % 9);
      if (pick !== offeredPick || performance.now() - offeredAt < FLIP_MS) return;
      // An NPC still playing its hand at a practice table: the visitor's Ooga picks it up.
      if (pick && !served(i)) { selected = i; ask(k % 9); return; }
      // Their own chair, stood up from during the hand under way: the leaving is taken back, and they sit as it is.
      if (leavingSeat()) { try { session.live.action("seat", { seat: k % 9, style: panel.chipStyle, plan: joinPlan(session.live) }); retake = true; } catch (e) { hud.toast(e.message); } return; }
      showTablePrompt(-1);
      if (BL.pokerLive.hosted() && seatTable < 0) { claimSeat(k); return; }
      select(i);
      if (selected === i) action("seat", k % 9);
      return;
    }
    let table = activeTable();
    try {
      if (name === "ask") { ask(value); return; }
      if (name === "throw") { throwNow(); return; }
      if (name === "put-down") { putDown(); return; }
      if (name === "credits") { openCredits(); return; }
      // Taking a seat or switching between practice and live puts a carried guest down and drops a waiting request.
      if (name === "quick" || name === "join" || name === "seat" || name === "practice" || name === "connect") { if (carry.npc) putDown(); else dropRequest(); }
      // A seat saved by Quick seat is let go by any other way to a seat, by standing and by a mode switch.
      if (name === "join" || name === "seat" || name === "stand" || name === "practice" || name === "connect") quickWait = -1;
      if (!session.live && BL.pokerLive.hosted() && PRACTICE_ONLY.has(name)) { ensureLive(); throw new Error("Signed-in players play the live tables. Connecting…"); }
      if (name === "connect") { connectLive().catch(error => panel?.notice(error.message)); return; }
      if (name === "reconnect") { connectLive(true).catch(error => panel?.notice(error.message)); return; }
      if (name === "return") { select(seatTable >= 0 ? seatTable : selected); return; }
      if (name === "seat-3d") { setSeatView(lastThree); return; }
      if (name === "seat-2d") { setSeatView("2d"); return; }
      if (name === "sitout") {
        // Sitting out, or back from it, by the seat's own state (#959 part 10); a live table's host keeps it (a wish for
        // the next deal pressed again is taken back there).
        if (seatTable < 0) return;
        const me = table.snapshot(HERO).seats.find(p => p?.id === HERO);
        if (session.live) { if (session.live.serverDeals) session.live.action(me?.state === "sittingOut" ? "back" : "sitout"); return; }
        if (me?.state === "sittingOut") table.back(HERO); else table.sitOut(HERO, true);
        refresh(); return;
      }
      if (name === "depart") {
        if (seatTable < 0 || !(panel.focused || seatedUi.shown) || seatTable !== selected) return;
        quickWait = -1;
        if (session.live) { session.live.action("depart"); return; }
        // Resolve this practice hand through its ordinary betting and side-pot rules before releasing the chair.
        while (table.playing) {
          const s = table.snapshot(), p = s.seats[s.turn];
          if (p.id === HERO) table.act(HERO, "fold");
          else BL.pokerRules.botAction(table, p.id);
        }
        syncTable(selected); cashOut(table); seatTable = -1; pendingStand = false;
        placeInAisle(); setView(false); refresh(true); return;
      }
      if (name === "walk") {
        // (a seat the server is keeping for them, asked for by Quick seat, is let go with the table)
        if (seatTable < 0 && claim < 0 && session.live?.connected && session.live.asked) { unclaim = true; session.live.action("depart"); }
        quickWait = -1; if (seatTable >= 0 || claim >= 0) placeInAisle(); setView(false); return;
      }
      // A pre-action, ticked again to clear it, kept with the bet it was ticked against.
      if (name === "pre") {
        // A raise chosen ahead carries its amount (the third argument); the same raise chosen again at another amount
        // replaces it.
        const s = snapshots[selected], amount = value === "raise" ? expectedVersion : 0;
        preAction = !value || seatTable !== selected || preAction?.kind === value && preAction.amount === amount ? null : { kind: value, hand: s.hand, phase: s.phase, bet: s.currentBet, amount };
        updatePanel(); return;
      }
      if (name === "post" || name === "wait") {
        rememberPlan(name);
        if (!session.live && seatTable >= 0) { table.choose(HERO, name); refresh(); }
        else if (session.live && session.live.plans) { try { session.live.action(name, value); } catch (e) { panel.notice(e.message); } }
        return;
      }
      // Showing a hand that ended with the visitor's cards face down (poker-rules.js `show`).
      if (name === "show") {
        if (seatTable < 0) return;
        if (!session.live) { if (table.show(HERO)) refresh(); }
        else if (session.live.serverDeals) session.live.action("show");
        return;
      }
      if (name === "back") {
        if (!session.live && seatTable >= 0) { table.back(HERO); refresh(); }
        else if (session.live?.serverDeals && seatTable >= 0) session.live.action("back");
        return;
      }
      // The visitor's stacking style: at once at a practice seat; a live seat takes it with the next join.
      if (name === "chips") {
        if (!session.live) for (const t of session.tables) t.restyle(HERO, value);
        else if (session.live.serverDeals && seatTable >= 0) session.live.action("chips", value);
        return;
      }
      if (name === "rules-open") {
        if (session.live?.host && session.live.setup) panel.openRules(session.live.setup, false);
        else if (!session.live && seatTable >= 0 && session.rules[seatTable]) panel.openRules(session.rules[seatTable], session.rules[seatTable].awaiting, 1);
        return;
      }
      if (name === "setup" && !session.live) { setupPractice(seatTable, value); timer = 0; refresh(); return; }
      if (session.live) {
        // The host's NPC counter at a hosted table: their rules with one more or one fewer, from the next hand.
        if (name === "bot-add" || name === "bot-remove") {
          const r = session.live.host && session.live.setup;
          if (r) session.live.action("setup", { blinds: r.blinds, act: r.act, stack: r.stack, pace: r.pace, bots: Math.max(0, Math.min(BL.pokerCarry.NPC_MAX, r.bots + (name === "bot-add" ? 1 : -1))) });
          return;
        }
        if (name === "start" && session.live.serverDeals) { session.live.action("deal-now"); return; }
        if (name === "practice") {
          if (BL.pokerLive.hosted()) throw new Error("Signed-in players play the live tables");
          if (seatTable >= 0) throw new Error("Stand before returning to practice");
          toPractice(); return;
        }
        if (name === "exit") { leaveFloor(); return; }
        if (name === "verify" || name === "export" || name === "verify-file") { session.live.action(name === "verify-file" ? "verify" : name, name === "verify-file" ? value : null); return; }
        // An NPC's seat from its card: sat down in and claimed as at its chair.
        if (name === "seat" && BL.pokerLive.hosted() && seatTable < 0 && snapshots[selected].seats[value]?.bot) { claimSeat(selected * 9 + value); return; }
        const nickname = document.querySelector('[data-poker="nickname"]').value.trim() || "Ooga";
        // A seat asked for afresh is meant: an earlier claim let go no longer stands it up.
        if (name === "seat" || name === "join" || name === "quick") unclaim = false;
        session.live.action(name, name === "seat" ? { name: nickname, seat: value, style: panel.chipStyle, plan: joinPlan(session.live) } : name === "join" || name === "quick" && session.live.serverDeals ? { name: nickname, style: panel.chipStyle, plan: joinPlan(session.live) } : value, expectedVersion); return;
      }
      if (name === "fold" || name === "call" || name === "raise") {
        if (session.paused || pendingStand) throw new Error("Resume your game before acting");
        if (expectedVersion !== undefined && expectedVersion !== table.version) { refresh(); throw new Error("The table changed. Please choose your action again."); }
      }
      if (name === "quick") {
        if (pendingStand) throw new Error("Your previous seat releases after the hand");
        session.paused = false;
        if (seatTable < 0) {
          // The table shown, else the first with an open chair; the computer opponents' hand there is called off.
          const open = t => t.snapshot().seats.some(s => !s);
          if (!open(table)) selected = session.tables.findIndex(open);
          if (selected < 0) throw new Error("Every table is full.");
          hostPractice(selected, -1);
        } else { sit(table.snapshot().seats.findIndex(p => p?.id === HERO)); setView(true); }
      } else if (name === "join" || name === "seat") {
        if (seatTable >= 0) throw new Error("You already have a seat");
        hostPractice(selected, name === "seat" ? value : -1);
      } else if (name === "bots") {
        const added = BL.pokerCarry.addBots(table, selected, 3);
        if (seatTable === selected && session.rules[selected]) session.rules[selected].bots = BL.pokerCarry.botCounter(table.snapshot().seats, false).count;
        if (!added && !table.playing) throw new Error(BL.pokerCarry.NPC_MAX + " computer opponents is the most a table seats, so one seat stays open for a player.");
      } else if (name === "bot-add" || name === "bot-remove" || name === "bot-leave") {
        // The bot counter's + and −, and a bot seat's Remove bot: between hands only.
        if (table.playing) throw new Error("Change bots between hands");
        // (at the limit, or with no open seat, + is shut with its reason under it, so a press past it does nothing)
        if (name === "bot-add" && !BL.pokerCarry.addBots(table, selected, 1)) return;
        // A walk over to ask a bot at this table to move is let go: the bot it was for may be the one going.
        if (name !== "bot-add" && carry.table === selected && !carry.npc) dropRequest();
        if (name === "bot-remove") BL.pokerCarry.removeBot(table, selected);
        if (name === "bot-leave") BL.pokerCarry.freeSeat(table, value);
        // (the visitor's own table keeps its rules' count of opponents to the table as they leave it)
        if (seatTable === selected && session.rules[selected]) session.rules[selected].bots = BL.pokerCarry.botCounter(table.snapshot().seats, false).count;
      }
      else if (name === "start") {
        const r = seatTable === selected ? session.rules[selected] : null;
        // (Deal while the rules wait: the table as it stands now is the visitor's choice)
        if (r && r.awaiting) setupPractice(selected, { blinds: r.blinds, act: r.act, bots: BL.pokerCarry.botCounter(table.snapshot().seats, false).count, stack: r.stack, pace: r.pace });
        else {
          // (Deal now, over a wait that would have dealt by itself: the dealer's shuffle is cut short)
          if (session.autoDeal[selected] && seatTable === selected && !table.playing && !stageOf(selected)) room.tables[selected].deal.hurry();
          if (r && r.dirty) applyPractice(selected, false);
          else if (r) { for (const p of table.snapshot().seats) if (p && p.bot && p.stack === 0) table.refill(p.id, r.stack); }
          else BL.pokerCarry.refillBots(table);
          table.start();
        }
      }
      else if (name === "refill") {
        const r = session.rules[selected];
        // Out of chips while the computer opponents play a hand on without them, the refill comes before the next deal.
        if (table.playing) { session.refillNext[selected] = 1; refresh(); return; }
        topUp(table, r);
        // Dealing that stopped only because the visitor was out of chips goes on, the next hand a short count away.
        if (session.bustStop[selected]) { session.bustStop[selected] = 0; session.autoDeal[selected] = true; nextHand[selected] = 3; }
      }
      else if (name === "stand") {
        if (seatTable >= 0 && !pendingStand) {
          // A seat not dealt into the hand in play stands at once; one in it leaves when the hand ends.
          if (table.playing && table.snapshot().seats.find(p => p?.id === HERO)?.inHand) pendingStand = true;
          else { cashOut(table); seatTable = -1; }
          placeInAisle();
        }
        setView(false);
      } else if (name === "call") { const l = table.snapshot(HERO).legal; table.act(HERO, l?.check ? "check" : "call"); }
      else if (name === "fold" || name === "raise") table.act(HERO, name, value);
      else if (name === "auto") { session.autoDeal[selected] = !!value; if (value) nextHand[selected] = 5; }
      else if (name === "pause") session.paused = !session.paused;
      else if (name === "exit") { leaveFloor(); return; }
      timer = 0; refresh(name === "stand" || name === "walk");
    } catch (error) { panel.notice(error.message); }
  };
  // ---- Ask Ooga To Move --------------------------------------------------------------------------------------------
  // A computer opponent's seat (or, on a live table, a seated guest's figure) offers Ask Ooga To Move in the table view.
  // Pressed during a hand it waits for the hand to end (the rules empty no seat mid-hand). Then the visitor's Ooga walks
  // to that chair, lifts the guest overhead (a practice bot's rule seat freed with the rules' own `leave` at that
  // moment; on a live table only the figure moves), and the visitor walks on carrying it, aiming with the camera at a
  // pane of the glass: the act button (or Throw) throws it through, the pane shatters where it crosses and heals, and the
  // guest tumbles away into space; Put down (or Escape) sets it on its feet to walk out through the mirror. Either way
  // a guest strolls back in through the mirror RETURN_AFTER seconds later. Everything here is this page's own: nothing
  // goes to the room but the carrier's own pose. One state, pose, spot, flight and aim a visit (made in `enter`), so
  // no frame allocates.
  const IDLE = 0, QUEUED = 1, WALK = 2, LIFT = 3, HOLD = 4, WIND = 5, RELEASE = 6;
  const WALK_SPEED = 2.4, OUT_SPEED = 1.3, CHAIR_BACK = 1.15, RETURN_AFTER = 60, RETURN_SLOTS = 4;
  const AIM_HINTS = { glass: "Ready: throw it through the window", frame: "Aim at a window", sill: "Aim at a window", vault: "Aim at a window", column: "Aim at a window",
    blocked: "Aim at a window", none: "Aim at a window", far: "Too far: walk closer to the glass", speed: "Too far: walk closer to the glass",
    near: "Too close: step back from the glass", low: "Aim higher", high: "Aim lower" };
  let carry = null, flyer = null, walker = null, returns = null, cleared = null, blockers = null, reticle = null, musicPlaque = null;
  let shownTrack = null, nowTime = 0;
  const NOW_SHOWN = 6;
  const DIR = { x: 0, y: 0, z: 0 }, CROSS = { x: 0, y: 0, z: 0 }, SPOT = { x: 0, z: 0 };
  // The reticle's two looks (a pane a throw would go through, and one it would not) and the twinkle's, made once a page.
  let markGeo = null;
  const marks = () => markGeo || (markGeo = {
    ok: BL.models.box({ w: 1, h: 1, d: 1, color: "#ffd65a", emissive: 1 }),
    no: BL.models.box({ w: 1, h: 1, d: 1, color: "#a9c2d6", emissive: 0.8 })
  });
  // Whether table t is played by the server (worker/src/games/poker.js), its NPCs rule seats of its own.
  const served = t => !!session.live && !!session.live.serverDeals && !localTable(t);
  // A seated guest's figure on a live table that seats no NPCs of its own (the external service's): one of the table's
  // pattern seats the visitor has not cleared this visit.
  const guests = () => !!session.live && !session.live.serverDeals;
  const liveFigure = (t, j) => guests() && !cleared[t * 9 + j] && BL.pokerCarry.npcSeats[t].includes(j);
  // 1 where the seat holds a computer opponent (practice) or a guest's figure (live), 2 when that one is asked to move
  // after this hand, else 0. Reads only who sits where, never a seat's private hand.
  const npcAt = (t, j) => {
    const s = snapshots[t];
    if (!s || !carry) return 0;
    const p = s.seats[j], npc = guests() ? !p && liveFigure(t, j) && !!room.tables[t].actors[j] : !!p && p.bot;
    if (!npc) return 0;
    return carry.table === t && carry.seat === j && carry.phase === QUEUED ? 2 : 1;
  };
  // Whether the NPC at a seat is playing the hand under way, as the table shows it: only then is it picked up. A hand among
  // NPCs alone is nobody's to wait for: whoever sits down there ends it and hosts.
  const npcPlays = (t, j) => {
    const s = snapshots[t], p = s && s.seats[j];
    return !!p && p.bot && humanAt[t] === 1 && p.inHand && !p.folded && (s.phase !== "waiting" && s.phase !== "showdown" || stageOf(t) > 0);
  };
  // What a seat's card in the table view offers (`npcAt`): an NPC out of the hand is not picked up, its seat is taken.
  // At a live table its chair is claimed instead, whatever it is doing.
  const npcAsk = (t, j) => { const n = npcAt(t, j); return n !== 1 || guests() ? n : served(t) || !npcPlays(t, j) ? 0 : busy(t) ? 3 : 1; };
  // Whether a guest at table t has to stay: an NPC may go mid-hand, so only while the visitor plays a hand there.
  const busy = t => {
    if (!guests() && !snapshots[t].seats.some(p => p && p.id === HERO && p.inHand && !p.folded)) return false;
    if (!session.live) return session.tables[t].playing; const ph = snapshots[t].phase; return ph !== "waiting" && ph !== "showdown";
  };
  const scripted = () => !!carry && (carry.phase === WALK || carry.phase === LIFT || carry.phase === WIND || carry.phase === RELEASE);
  const legs = (cave, phase, swing) => {
    const p = cave.parts, k = Math.sin(phase) * swing;
    p.legL.rotation.x = k; p.legR.rotation.x = -k; p.armL.rotation.x = -0.2 - k * 0.5; p.armR.rotation.x = -0.2 + k * 0.5;
  };
  const scheduleReturn = () => { for (let k = 0; k < RETURN_SLOTS; k++) if (returns[k] === Infinity) { returns[k] = carry.elapsed + RETURN_AFTER; return; } };
  const dropNode = n => { if (n.root.parent) S.removeChild(n.root.parent, n.root); };
  const finishFlyer = () => { if (!flyer.npc) return; dropNode(flyer.npc); flyer.npc = null; scheduleReturn(); };
  // (one who gave up its chair to a player has left for good; one put down or thrown comes back)
  const finishWalker = () => { if (!walker.npc) return; dropNode(walker.npc); walker.npc = null; if (walker.back) scheduleReturn(); };
  const hideReticle = () => { for (const n of reticle) n.visible = false; };
  const standUp = cave => { BL.pokerCarry.settle(cave); BL.pokerModels.standPose(cave); cave.root.rotation.x = 0; };
  const ask = seat => {
    const t = selected;
    if (!npcAt(t, seat)) return;
    if (carry.phase >= LIFT) throw new Error("Your Ooga's hands are full. Throw or put down first.");
    if (guests() && seatTable >= 0) throw new Error("Leave your live seat between hands first, then ask.");
    if (!guests() && busy(t)) { panel.notice("Finish your hand first."); return; }
    if (carry.phase === WALK) BL.pokerModels.standPose(avatar);
    carry.table = t; carry.seat = seat; carry.phase = QUEUED;
    if (busy(t)) panel.notice("Ooga moves when this hand ends: a seat cannot empty during a hand.");
    updatePanel();
  };
  // Drops a request not yet acted on (waiting for the hand or walking to the chair).
  const dropRequest = () => {
    if (carry.phase === WALK) BL.pokerModels.standPose(avatar);
    if (carry.phase === QUEUED || carry.phase === WALK) { carry.phase = IDLE; carry.table = carry.seat = -1; updatePanel(); }
  };
  // Between hands: the visitor stands (a practice seat given up, as Leave seat does between hands, so the next hand
  // cannot deal them in while they carry) and walks to just behind the chair.
  const begin = () => {
    const t = carry.table, T = BL.pokerModels.TABLES[t], chair = BL.pokerModels.SEATS[carry.seat];
    if (!session.live && seatTable >= 0) {
      if (session.tables[seatTable].playing) pendingStand = true;
      else { cashOut(session.tables[seatTable]); seatTable = -1; pendingStand = false; }
    }
    const up = seated;
    if (up) placeInAisle();
    if (panel.focused || up) setView(false);
    if (pilot.player !== avatar) pilot.possess(avatar);
    const len = Math.hypot(chair.x, chair.z), p = BL.pokerModels.nearestClear(T.x + chair.x * (1 + CHAIR_BACK / len), T.z + chair.z * (1 + CHAIR_BACK / len), avatar, SPOT);
    const a = avatar.root.position;
    carry.n = crowd.find(a.x, a.z, p.x, p.z, carry.route); carry.i = 0;
    // No route: straight there only when that line is clear, else the request ends with a word.
    if (!carry.n) {
      if (!BL.pokerModels.walkable(a.x, a.z, p.x, p.z, 0, 2, avatar)) { dropRequest(); hud.toast("Your Ooga cannot reach that chair from here. Walk closer and ask again."); return; }
      carry.route[0] = p.x; carry.route[1] = p.z; carry.n = 1;
    }
    carry.phase = WALK; carry.walk = 0;
    refresh(true);
  };
  // At the chair: the guest's figure leaves the table for the room's root, its seat freed, and the lift begins.
  const startLift = () => {
    const t = carry.table, view = room.tables[t], actor = view.actors[carry.seat], T = BL.pokerModels.TABLES[t], chair = BL.pokerModels.SEATS[carry.seat];
    if (!actor) { dropRequest(); return; }
    if (guests() ? !!snapshots[t].seats[carry.seat] : !BL.pokerCarry.isBot(session.tables[t], carry.seat)) { dropRequest(); return; }
    avatar.root.rotation.y = Math.atan2(T.x + chair.x - avatar.root.position.x, T.z + chair.z - avatar.root.position.z);
    // The carry owns the guest's limbs from here: a tell or fidget it was in settles, and the freed chair forgets it,
    // its bead and any toss or push it showed hidden with it.
    const k = t * 9 + carry.seat;
    if (tells.posed[k]) BL.pokerTells.settle(actor);
    view.actors[carry.seat] = null; S.removeChild(view.root, actor.root); resetChair(k);
    actor.root.position.x += T.x; actor.root.position.z += T.z; S.addChild(root, actor.root);
    cleared[t * 9 + carry.seat] = 1;
    if (!session.live || localTable(t)) {
      const table = session.tables[t];
      if (table.playing) { forgetPlans(t); table.quit(table.snapshot().seats[carry.seat].id); } else BL.pokerCarry.freeSeat(table, carry.seat);
    }
    // (one fewer at a practice table too, so its rules bring nobody back)
    if (!session.live && session.rules && session.rules[t]) session.rules[t].bots = BL.pokerCarry.botCounter(session.tables[t].snapshot().seats, false).count;
    const q = carry.qSeat, yaw = chair.yaw;
    q[0] = 0; q[1] = Math.sin(yaw / 2); q[2] = 0; q[3] = Math.cos(yaw / 2);
    carry.seatX = actor.root.position.x; carry.seatY = actor.root.position.y; carry.seatZ = actor.root.position.z;
    actor.root.quaternion = carry.q;
    carry.npc = actor; carry.npcH = actor.traits.height; carry.seed = BL.math.fnv1a(actor.traits.name) % 9973;
    carry.phase = LIFT; carry.t = 0;
    refresh(true);
  };
  // The carried guest across the raised hands (`carriedAt`), its orientation the spot's.
  const follow = () => {
    const npc = carry.npc, spot = carry.spot;
    BL.pokerCarry.carriedAt(avatar, spot, carry.npcH);
    npc.root.position.x = spot.x; npc.root.position.y = spot.y; npc.root.position.z = spot.z;
    const q = carry.q; q[0] = spot.q[0]; q[1] = spot.q[1]; q[2] = spot.q[2]; q[3] = spot.q[3];
  };
  const applyPose = () => { avatar.root.position.y = avatar.baseY + carry.pose.dy; avatar.root.rotation.x = carry.pose.pitch; };
  // A guest on its feet at (x, z) walks out through the mirror; `rise` seconds first to get there from where it sat.
  const RISE = 0.35;
  const walkOut = (npc, x, z, rise = 0) => {
    const r = npc.root.position;
    finishWalker();
    standUp(npc); npc.root.quaternion = null;
    walker.fromX = r.x; walker.fromY = r.y; walker.fromZ = r.z; walker.toX = x; walker.toY = BL.pokerCarry.LEG_SHARE * npc.traits.height; walker.toZ = z;
    walker.rise = rise; walker.back = !rise;
    if (!rise) { r.x = x; r.y = walker.toY; r.z = z; }
    walker.npc = npc; walker.phase = 0;
    walker.n = crowd.find(x, z, 0, BL.pokerModels.EXIT_Z - 2.2, walker.route); walker.i = 0;
    if (!walker.n) finishWalker();
    // And on through the glass.
    else if (walker.n * 2 + 1 < walker.route.length) { walker.route[walker.n * 2] = 0; walker.route[walker.n * 2 + 1] = BL.pokerModels.EXIT_Z + 0.7; walker.n++; }
  };
  const hideFigure = (t, j) => {
    const view = room.tables[t], actor = view.actors[j];
    if (!actor) return;
    if (tells.posed[t * 9 + j]) BL.pokerTells.settle(actor);
    view.actors[j] = null; S.removeChild(view.root, actor.root); resetChair(t * 9 + j);
  };
  // The NPC in a chair somebody sits down in gets up and leaves.
  const getUp = (t, j) => {
    const view = room.tables[t], actor = view.actors[j], k = t * 9 + j;
    if (!actor) return;
    if (tells.posed[k]) BL.pokerTells.settle(actor);
    view.actors[j] = null; S.removeChild(view.root, actor.root); resetChair(k);
    if (calm || !avatar) return;
    S.addChild(root, actor.root);
    actor.root.position.x += BL.pokerModels.TABLES[t].x; actor.root.position.z += BL.pokerModels.TABLES[t].z;
    const T = BL.pokerModels.TABLES[t], c = BL.pokerModels.SEATS[j], p = BL.pokerModels.nearestClear(T.x + c.x + c.nx * CHAIR_BACK, T.z + c.z + c.nz * CHAIR_BACK, avatar, SPOT);
    walkOut(actor, p.x, p.z, RISE);
  };
  // Put down: the guest stands in front of the carrier and walks out through the mirror (the walker); the carrier stands.
  const putDown = () => {
    if (carry.phase < LIFT || !carry.npc) { dropRequest(); return; }
    const npc = carry.npc, a = avatar.root;
    carry.npc = null;
    const p = BL.pokerModels.nearestClear(a.position.x + Math.sin(a.rotation.y) * 0.9, a.position.z + Math.cos(a.rotation.y) * 0.9, avatar, SPOT);
    walkOut(npc, p.x, p.z);
    standUp(avatar); a.position.y = avatar.baseY;
    carry.phase = IDLE; carry.table = carry.seat = -1; hideReticle(); panel.carry(null);
    updatePanel();
  };
  const throwNow = () => {
    if (carry.phase !== HOLD) return;
    // The aim planned again now, so the throw goes with what the view shows at the press.
    aimStep();
    if (!carry.ready || !carry.aim.ok) { hud.toast(carry.hint); return; }
    const a = carry.aim;
    carry.point.x = a.x; carry.point.y = a.y; carry.point.z = a.z; carry.pane = a.pane; carry.paneId = a.id;
    carry.phase = WIND; carry.t = 0; hideReticle(); panel.carry(null);
  };
  // The guest leaves the hands: the arc planned again from where they are now (else the one aimed), and it flies.
  const launch = () => {
    const C = BL.pokerCarry, rel = carry.rel, src = C.arcTo(carry.spot, carry.point, rel, carry.pane) ? rel : carry.aim;
    // Neither arc holds (the aim was refused after all): the guest is set down rather than dropped out of the hands.
    if (!src.ok) { carry.phase = HOLD; putDown(); return; }
    finishFlyer();
    DIR.x = src.dx; DIR.y = src.dy; DIR.z = src.dz;
    C.throwInit(flyer.flight, carry.spot, DIR, src.charge, carry.pane, carry.seed, BL.pokerGlazing.supportAt, carry.npc.traits.height);
    flyer.npc = carry.npc; flyer.id = carry.paneId; flyer.seed = carry.seed; flyer.shattered = false;
    flyer.npc.root.quaternion = flyer.flight.q;
    carry.npc = null;
  };
  // Every frame: the request, the walk, the lift, the carry, the throw, the flyer and the walker; the glass heals.
  const stepCarry = dt => {
    const C = BL.pokerCarry, pose = carry.pose, a = avatar.root.position;
    if (carry.phase === QUEUED && !leaving && !busy(carry.table)) begin();
    else if (carry.phase === WALK) {
      if (busy(carry.table)) { if (guests()) { BL.pokerModels.standPose(avatar); carry.phase = QUEUED; updatePanel(); } else dropRequest(); }
      else {
        const tx = carry.route[carry.i * 2], tz = carry.route[carry.i * 2 + 1], dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), step = WALK_SPEED * dt;
        if (d > 1e-4) avatar.root.rotation.y = Math.atan2(dx, dz);
        if (d <= step) { a.x = tx; a.z = tz; if (++carry.i >= carry.n) startLift(); }
        else { a.x += dx / d * step; a.z += dz / d * step; }
        a.y = avatar.baseY; carry.walk += dt * 9;
        if (carry.phase === WALK) legs(avatar, carry.walk, 0.55);
      }
    } else if (carry.phase === LIFT) {
      carry.t += dt;
      const k = Math.min(1, carry.t / C.LIFT_TIME), npc = carry.npc;
      C.lift(avatar, k, pose); applyPose();
      const c = pose.carry;
      C.rise(npc, c);
      C.carriedAt(avatar, carry.spot, carry.npcH);
      const sp = carry.spot, r = npc.root.position;
      r.x = carry.seatX + (sp.x - carry.seatX) * c; r.y = carry.seatY + (sp.y - carry.seatY) * c; r.z = carry.seatZ + (sp.z - carry.seatZ) * c;
      // The seat's yaw turned toward the spot's orientation, along the shorter way, kept unit.
      const q = carry.q, qs = carry.qSeat, sq = sp.q, sign = qs[0] * sq[0] + qs[1] * sq[1] + qs[2] * sq[2] + qs[3] * sq[3] < 0 ? -1 : 1;
      let n = 0;
      for (let k2 = 0; k2 < 4; k2++) { q[k2] = qs[k2] + (sign * sq[k2] - qs[k2]) * c; n += q[k2] * q[k2]; }
      n = Math.sqrt(n); for (let k2 = 0; k2 < 4; k2++) q[k2] /= n;
      if (k >= 1) { carry.phase = HOLD; carry.time = 0; avatar.root.rotation.x = 0; }
    } else if (carry.phase === HOLD) {
      // The crew walked the Ooga at its own speed: the carry keeps CARRY_SPEED_SHARE of the step.
      a.x = carry.fromX + (a.x - carry.fromX) * C.CARRY_SPEED_SHARE; a.z = carry.fromZ + (a.z - carry.fromZ) * C.CARRY_SPEED_SHARE;
      C.hold(avatar, avatar.act ? avatar.act.phase : 0, pose); a.y += pose.dy; avatar.root.rotation.x = pose.pitch;
      carry.time += dt; C.squirm(carry.npc, carry.time, carry.seed); follow();
    } else if (carry.phase === WIND || carry.phase === RELEASE) {
      carry.t += dt;
      const wind = carry.phase === WIND, k = Math.min(1, carry.t / (wind ? C.WIND_TIME : C.RELEASE_TIME));
      if (wind) C.wind(avatar, k, pose); else C.release(avatar, k, pose);
      applyPose();
      if (carry.npc) {
        carry.time += dt; C.squirm(carry.npc, carry.time, carry.seed); follow();
        if (!wind && k >= C.RELEASE_AT) launch();
      }
      if (k >= 1) {
        if (wind) { carry.phase = RELEASE; carry.t = 0; }
        else { standUp(avatar); a.y = avatar.baseY; carry.phase = IDLE; carry.table = carry.seat = -1; updatePanel(); }
      }
    }
    if (flyer.npc) {
      const f = flyer.flight, npc = flyer.npc;
      C.throwRun(f, dt);
      npc.root.position.x = f.x; npc.root.position.y = f.y; npc.root.position.z = f.z;
      C.flail(npc, f.time, flyer.seed, f);
      if (f.crossed && !flyer.shattered) {
        flyer.shattered = true;
        CROSS.x = f.cx; CROSS.y = f.cy; CROSS.z = f.cz; DIR.x = f.vx; DIR.y = f.vy; DIR.z = f.vz;
        room.glazing.shatter(flyer.id, CROSS, DIR, flyer.seed);
        audio.cue("glass", f.cx, f.cz);
      }
      if (f.done) finishFlyer();
    }
    if (walker.npc && walker.rise > 0) {
      const r = walker.npc.root.position, e = smooth(1 - (walker.rise = Math.max(0, walker.rise - dt)) / RISE);
      r.x = walker.fromX + (walker.toX - walker.fromX) * e; r.y = walker.fromY + (walker.toY - walker.fromY) * e; r.z = walker.fromZ + (walker.toZ - walker.fromZ) * e;
    } else if (walker.npc) {
      const r = walker.npc.root.position, tx = walker.route[walker.i * 2], tz = walker.route[walker.i * 2 + 1], dx = tx - r.x, dz = tz - r.z, d = Math.hypot(dx, dz), step = OUT_SPEED * dt;
      if (d > 1e-4) walker.npc.root.rotation.y = Math.atan2(dx, dz);
      if (d <= step) { r.x = tx; r.z = tz; if (++walker.i >= walker.n) finishWalker(); }
      else { r.x += dx / d * step; r.z += dz / d * step; }
      if (walker.npc) { walker.phase += dt * 7; legs(walker.npc, walker.phase, 0.5); }
    }
    room.glazing.update(dt);
  };
  // While carrying, after the camera's frame: where a throw would go, shown on the pane, with the bar's hint.
  const aimStep = () => {
    const C = BL.pokerCarry, cp = camera.position, ct = camera.target, aim = carry.aim;
    let dx = ct.x - cp.x, dy = ct.y - cp.y, dz = ct.z - cp.z;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    DIR.x = dx / l; DIR.y = dy / l; DIR.z = dz / l;
    carry.ready = C.plan(room.glazing.panes(), cp, DIR, carry.spot, aim, blockers);
    carry.hint = AIM_HINTS[aim.reason] || AIM_HINTS.none;
    const pane = aim.pane, shown = !!pane && aim.reason !== "far" && aim.reason !== "blocked";
    if (shown) {
      const g = carry.ready ? marks().ok : marks().no, inX = -pane.nx * 0.08, inZ = -pane.nz * 0.08, T = 0.07, yaw = Math.atan2(-pane.uz, pane.ux);
      for (let k = 0; k < 4; k++) {
        const n = reticle[k], side = k < 2, sgn = k % 2 ? 1 : -1;
        n.visible = true; n.geometry = g; n.rotation.y = yaw;
        n.position.x = pane.cx + inX + (side ? 0 : pane.ux * pane.halfW * sgn); n.position.z = pane.cz + inZ + (side ? 0 : pane.uz * pane.halfW * sgn);
        n.position.y = pane.cy + (side ? pane.halfH * sgn : 0);
        n.scale.x = side ? 2 * pane.halfW : T; n.scale.y = side ? T : 2 * pane.halfH; n.scale.z = T;
      }
      const dot = reticle[4];
      dot.visible = true; dot.geometry = g; dot.rotation.y = yaw;
      dot.position.x = aim.x + inX; dot.position.y = aim.y; dot.position.z = aim.z + inZ;
      dot.scale.x = dot.scale.y = 0.22; dot.scale.z = 0.05;
    } else hideReticle();
    panel.carry(carry.hint, carry.keys, carry.ready);
  };
  // Leaving the room, or anything else that ends the visit mid-carry: nothing left posed, parented, flying or broken.
  const abortCarry = () => {
    if (carry.npc) { carry.npc.root.quaternion = null; dropNode(carry.npc); carry.npc = null; }
    if (scripted() || carry.phase === HOLD) standUp(avatar);
    carry.phase = IDLE; carry.table = carry.seat = -1;
    if (flyer.npc) { flyer.npc.root.quaternion = null; dropNode(flyer.npc); flyer.npc = null; }
    if (walker.npc) { dropNode(walker.npc); walker.npc = null; }
    room.glazing.reset();
  };
  // The lounge music's credits board, on the playing track's page.
  const openCredits = () => {
    const board = BL.pokerHud.creditsBoard(audio.credits), np = audio.nowPlaying, k = np ? BL.pokerAudio.TRACKS.findIndex(t => t.key === np.key) : 0;
    board.go(Math.max(0, k)); hud.openBoard(board);
  };
  // Whether the visitor's Ooga stands within 1.2 m of a gaming table's edge (they are for watching; the act button there
  // only says so).
  // The cashier (poker-cashier.js): whoever comes to the window with under their free total (`freeTotal`) is topped up to it. A
  // signed-in player's total is the server's to change (`refill`, on their feet); what its answer gave is paid out.
  const CASH_WAIT = 6;
  // (`cashTops`: the server's answers as they asked, so the next is theirs)
  let cashAsked = 0, cashTops = 0;
  const nearCashier = () => !seated && !!avatar && pilot.player === avatar && salon < 0 && !roofLevel() && room.cashier.near(avatar.root.position.x, avatar.root.position.z);
  const cashierSays = line => { const m = room.cashier.mouth; fx.sayAt(m.x, m.y, m.z, line, 5); };
  const payOut = got => { const full = freeTotal(); room.cashier.pay(got); cashierSays(`Here's ${got.toLocaleString("en-US")}: you're ${got < full ? "back " : ""}up to ${full.toLocaleString("en-US")} chips. Good luck!`); };
  // Why the cashier gives them nothing, said; false when nothing stands in the way.
  const cashierRefuses = () => {
    const say = n => n.toLocaleString("en-US"), full = freeTotal();
    showChipTotal();
    if (seatTable >= 0 || chipOut) cashierSays("You still have chips at a table. Come back when you've left it.");
    else if (chipRest < 0) cashierSays("One moment, I'm counting your chips.");
    else if (chipRest >= full) cashierSays(`You have ${say(chipRest)} chips. I top players up to ${say(full)} when they drop below it.`);
    else return false;
    return true;
  };
  const useCashier = () => {
    const full = freeTotal(), live = session.live;
    if (cashAsked || room.cashier.paying || !nearCashier()) return;
    if (live ? !live.serverDeals : BL.pokerLive.hosted()) { cashierSays("One moment, I'm still opening the vault."); return; }
    if (cashierRefuses()) return;
    if (!live) { const got = full - chipRest; setChips(full); showChipTotal(); payOut(got); return; }
    try { cashTops = live.tops; live.action("refill"); cashAsked = performance.now() / 1000; }
    catch { cashierSays("I can't reach the vault. Try again in a moment."); }
  };
  const stepCashier = () => {
    const live = session.live, told = !!live && live.tops !== cashTops;
    if (!told && performance.now() / 1000 - cashAsked <= CASH_WAIT) return;
    cashAsked = 0;
    if (told && live.topped) payOut(live.topped);
    else if (!cashierRefuses()) cashierSays("I can't reach the vault. Try again in a moment.");
  };
  const nearbyStation=()=>{
    if(!avatar || salon>=0 || seated || panel.focused || seatTable>=0 || carry.phase!==IDLE)return -1;
    const p=avatar.root.position;
    return Math.abs(p.y-avatar.baseY)<.36 && BL.pokerTreasury.inside(p.x,p.z)?BL.pokerTreasury.near(p.x,p.z):-1;
  };
  const useStation=()=>{
    const i=nearbyStation();
    if(i<0)return false;
    const now=BL.net.serverNow(),duration=BL.pokerTreasuryLayout.duration;
    if(now<treasury.promptAfter || treasury.started[i]+duration>now)return true;
    treasury.promptAfter=now+duration;
    if(BL.net.state.room==="live")BL.net.useExhibit(i);
    else {treasury.started[i]=now;stationActive=i;}
    const s=BL.pokerTreasury.stations[i];
    hud.toast(i===2?(chipRest>=0?"Your available balance is "+chipRest+" chips.":"Your balance is unavailable."):s[6]);
    return true;
  };
  const nearGame = () => {
    if (seated || !avatar) return false;
    const p = avatar.root.position;
    for (const f of BL.pokerModels.FURNITURE) if (f.kind === "game" && Math.hypot(Math.max(0, Math.abs(p.x - f.x) - f.hx), Math.max(0, Math.abs(p.z - f.z) - f.hz)) <= 1.2) return true;
    return false;
  };
  const nearMusic = () => {
    if (seated || !avatar || !musicPlaque) return false;
    const p = avatar.root.position, m = musicPlaque.position;
    return Math.hypot(p.x - m.x, p.z - m.z) <= 2.2;
  };
  const buildSteps=function* (ctx){
    BL.pokerModels.setLite(ctx.renderer.kind === "canvas2d");
    preparedBasement=yield* BL.pokerBasement.buildSteps(ctx.renderer);
    preparedTreasury=yield* BL.pokerTreasury.buildSteps(ctx.renderer);
  };
  const enter = ctx => {
    // The table views wait for the deferred models; nearly overhead, the dealer's side at the bottom, the eye below
    // the ceiling.
    if (!presets["table-1"]) for (let i = 0; i < BL.pokerModels.TABLES.length; i++) {
      const table = BL.pokerModels.TABLES[i], name = `table-${i + 1}`;
      // The view's distance comes in with the table's plan (7.1 m over the full-size table), so the felt fills it as before.
      presets[name] = { yaw: Math.PI, pitch: 1.48, dist: 7.1 * BL.pokerModels.TABLE_K, target: { x: table.x, y: BL.pokerModels.FELT_Y + 0.03, z: table.z } };
      VIEW_NAMES[name] = `Table ${i + 1}`;
    }
    visit++; if (btnSeat) btnSeat.fill(-1); if (btnSlide) for (let k = 6; k < btnSlide.length; k += 7) btnSlide[k] = 1;
    claim = -1; claimSent = false; unclaim = false; ghostSeat = false; retake = false; seated = false; salon = -1; liftRide=null; atClub=false; promenade=false; tubeRise=0; tubeFx=false; crossing=0; doorSlide=0;
    tableView = false; botsHeld = false;
    if (!snapshots) {
      TABLE_N = BL.pokerRules.TABLES; CHAIRS = TABLE_N * BL.pokerRules.SEATS; snapshots = new Array(TABLE_N);
      lookSeat = new Int8Array(TABLE_N).fill(-1); lookUntil = new Float64Array(TABLE_N); played = nearPlayed = lastPlayed = -1;
      holeDealing = new Uint8Array(TABLE_N); botUntil = new Float64Array(TABLE_N); botFor = new Float64Array(TABLE_N); botPot = new Float64Array(TABLE_N); botPlan = new Array(TABLE_N).fill(null);
      nextHand = new Float64Array(TABLE_N); completed = new Int32Array(TABLE_N); humanAt = new Uint8Array(TABLE_N);
      btnSlide = new Float32Array(TABLE_N * 7); btnSeat = new Int8Array(TABLE_N); btnStraight = new Uint8Array(TABLE_N);
      staged = new Array(TABLE_N).fill(null); stagedKey = new Float64Array(TABLE_N).fill(-1); shownList = new Array(TABLE_N).fill(null); histWas = new Array(TABLE_N).fill(null); resultIds = new Array(TABLE_N).fill(null); shownStage = 0;
    }
    owner = new Array(CHAIRS).fill(null); lastOwner = new Array(CHAIRS).fill(null); lastBody = new Array(CHAIRS).fill(null);
    presenceInput = { tables: BL.pokerModels.TABLES, seats: BL.pokerModels.SEATS, remotes: BL.net.remotes, zone: null, live: false, heroId: null, followed: -1, seatOf, npcIdle: (t, j) => !guests() && !npcPlays(t, j) };
    sat = new Uint8Array(CHAIRS); arriving = new Float64Array(CHAIRS);
    joinAt = new Float64Array(CHAIRS); floorAt = new Uint8Array(CHAIRS); noteCode = new Uint8Array(CHAIRS); noteText = new Array(CHAIRS).fill(""); claimedBy = new Array(CHAIRS).fill(""); playerTraits.clear();
    emoteBy = new Array(CHAIRS).fill(null); emoteEmoji = new Array(CHAIRS).fill(""); emoteTime = new Float32Array(CHAIRS); emoteCount = new Int32Array(CHAIRS);
    gestureKind = new Uint8Array(CHAIRS); gestureT = new Float32Array(CHAIRS); shownChair = new Int16Array(9).fill(-1); shownCount = new Int32Array(9); heroChair = -1;
    nearTable = new Uint8Array(TABLE_N); lifted = new Float32Array(CHAIRS); liftE = new Float32Array(CHAIRS * 2); flatGeo = new Array(CHAIRS * 2).fill(null); bentGeo = new Array(CHAIRS * 2).fill(null);
    allInT = new Float32Array(CHAIRS).fill(-1); betIdle = new Float32Array(CHAIRS).fill(BET_GONE); remotePeek = new Float32Array(CHAIRS); remotePosed = new Uint8Array(CHAIRS); remoteHead = new Float32Array(CHAIRS * 2); peekK = 0; peekPosed = false;
    const chairs = BL.pokerModels.SEATS;
    tells = BL.pokerTells.create(BL.pokerModels.TABLES, chairs); tellViews = BL.pokerModels.TABLES.map(() => BL.pokerTells.makeView(chairs));
    tellFresh = new Uint8Array(BL.pokerModels.TABLES.length); tellsOn = true; botUntil.fill(0); botFor.fill(-1); botPot.fill(-1); botPlan.fill(null); preAction = null;
    motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
    motionChanged(); motionPreference.addEventListener("change",motionChanged);
    dealerLag = new Float64Array(BL.pokerRules.TABLES + BL.blackjackRules.TABLES);
    compactFloor = matchMedia("(max-width: 720px), (pointer: coarse)"); coarsePointer = matchMedia("(pointer: coarse)");
    for (let j = 0; j < 9; j++) for (let s = 0; s < 9; s++) { const a = Math.atan2(chairs[s].x - chairs[j].x, chairs[s].z - chairs[j].z) - chairs[j].yaw; LOOK_YAW[j * 9 + s] = Math.atan2(Math.sin(a), Math.cos(a)); }
    game = ctx.game; world = ctx.world; go = ctx.go; renderer = ctx.renderer; crowdTimer = 0; leaving = false; timer = 0; HERO = "local-player"; connecting = false;
    // The secret way's tube comes up in Cold Storage only while its lock is open; otherwise the visitor walks in as ever.
    const tubeStart = ctx.place === "cold-storage" && game.coldStorageOpen();
    const loungeStart = ctx.from === null && new URLSearchParams(location.search).get("room") === "lounge";
    session = world.poker || (world.poker = { tables: Array.from({ length: TABLE_N }, () => BL.pokerRules.create({ racks: true, draw: true })), selected: 0, pendingStand: false });
    if (!session.autoDeal) session.autoDeal = new Array(TABLE_N).fill(true);
    // The practice tables whose dealing stopped because the visitor ran out of chips: a refill there deals on.
    if (!session.bustStop) session.bustStop = new Uint8Array(TABLE_N);
    // A refill asked for while a practice table plays a hand on without the visitor, for its next deal.
    if (!session.refillNext) session.refillNext = new Uint8Array(TABLE_N);
    // The practice tables' clock (poker-rules.js `tick`), seconds that stand still while practice is paused or away.
    if (!(session.clock >= 0)) session.clock = 0;
    // Each practice table's own clock (`tick`), which runs only while it is the table in play (`playedTable`), so a hand
    // left standing at a table out of play takes up where it stood, nobody's turn run out meanwhile.
    if (!session.clocks) session.clocks = new Float64Array(TABLE_N).fill(session.clock);
    // The rules the visitor chose for the practice table they sit at (`hostPractice`), as a hosted table's host does:
    // null at a table of computer opponents alone.
    if (!session.rules) session.rules = new Array(TABLE_N).fill(null);
    session.paused = !!session.paused; soundTable = refilledFor = -1; nextHand.fill(5); completed.fill(0); shownCountdown = null; humanAt.fill(0); quickWait = -1;
    // Every table nobody plays at is pre-seated with its computer opponents, between hands (a paused practice is left
    // as it was), and deals itself, the first deals a second and a half apart.
    if (!session.paused) for (let i = 0; i < TABLE_N; i++) {
      const t = session.tables[i];
      if (t.playing || t.snapshot().seats.some(p => p && !p.bot)) continue;
      BL.pokerCarry.preseat(t, i); session.autoDeal[i] = true; nextHand[i] = 5 + 1.5 * i;
      warmTableHand(i);
    }
    const C = BL.pokerCarry;
    carry = { phase: IDLE, table: -1, seat: -1, npc: null, npcH: 0, seed: 0, t: 0, time: 0, walk: 0, elapsed: 0,
      route: new Float32Array(48), n: 0, i: 0, seatX: 0, seatY: 0, seatZ: 0, fromX: 0, fromZ: 0, qSeat: BL.math.quat.create(), q: BL.math.quat.create(),
      pose: C.createPose(), spot: C.createCarried(), aim: C.createAim(), rel: C.createAim(), point: { x: 0, y: 0, z: 0 }, pane: null, paneId: -1,
      ready: false, hint: "", keys: matchMedia("(pointer: coarse)").matches ? "Aim with the right stick. Throw, or Put down to let go." : "Aim with the camera · Space or Throw throws · Esc puts down" };
    flyer = { npc: null, flight: C.createFlight(), id: -1, seed: 0, shattered: false };
    walker = { npc: null, route: new Float32Array(48), n: 0, i: 0, phase: 0, rise: 0, back: false, fromX: 0, fromY: 0, fromZ: 0, toX: 0, toY: 0, toZ: 0 };
    returns = new Float64Array(RETURN_SLOTS).fill(Infinity); cleared = new Uint8Array(CHAIRS); shownTrack = null; nowTime = 0;
    selected = session.selected; pendingStand = session.pendingStand;
    seatTable = session.tables.findIndex(t => t.snapshot().seats.some(s => s?.id === HERO));
    if (seatTable >= 0) selected = seatTable;
    // A seat kept at a table wins over the tube, as the arrival below has it: only an Ooga coming up the tube skips both.
    const tubeArrival = tubeStart && seatTable < 0;
    if (!tubeArrival && (ctx.from === "bifrost" || !game.state.emberDen.visits)) game.recordDen("visit");
    root = S.createNode(); camera = S.createCamera({ fov: 55, near: 0.2, far: FAR });
    // (the Ember Den tab stands open from the door, so Escape is the room's unless the visitor is in the panel)
    hud = BL.hud.create({ signal: ctx.signal, roster: BL.contributors.activeRoster, escapeHeld: () => BL.sheet.visible(document.getElementById("poker-panel")) });
    tablePrompt=document.querySelector('[data-poker="approach"]');tablePrompt.hidden=true;
    tableQuestion=document.getElementById("poker-approach-title");offeredChair=offeredTable=-1;watching=false;
    tableSit=tablePrompt.querySelector('[data-poker-action="sit-chair"]');tableWatch=tablePrompt.querySelector('[data-poker-action="watch-near"]');wantTerracePack=true;
    const hooks = {};
    input = BL.interact.create({ canvas: ctx.canvas, renderer: ctx.renderer, camera, hooks });
    pilot = BL.pilot.create({ renderer: ctx.renderer, canvas: ctx.canvas, camera, hud, presets, landing: "entrance", pitch: [-0.1, 1.3], dist: [3, 32],
      follow: { y: 0.9, min: 3, max: 7, pitch: [0.25, 0.8] },
      clampTarget, clampCamera, observeOrbit: keepCameraInside, jetpackStatus, ceilingAt: (x,z,feet,cave) => Math.min(undergroundCeiling(x,z,feet,cave),salon===0 ? chapelCeiling(x,z,0) : promenade || upperView() || onTerrace(x,z) || salon < 0 && crossing !== BL.pokerCrossing.ZONE.HALL ? Infinity : salon < 0 ? 8.5 : currentSalon().y + currentSalon().h - 0.2), coarse: matchMedia("(pointer: coarse)").matches, mayPossess,
      close: { eyeHeight: 1.1, eyeRatio: 0.95, eyeForward: 0.16, pitch: [-1.35, 1.35], trailingDist: 4, orbitDist: 5, maxStep: 0.6, groundAt: ground } });
    Object.assign(hooks, pilot.hooks, {
      onOrbit:(dx,dy)=>{
        if (blackjack?.active) { blackjack.orbit(dx,dy); return; }
        // Seated in 3D a drag looks round from the chair (never an action). In first person the view goes the way of
        // the drag (left looks left, up looks up); in third person the drag turns the camera round the chair, as an orbit does.
        if(in3d()){const way=seatView==="first"?-1:1;seatYaw=clamp(seatYaw-way*dx*.004,-2.4,2.4);seatPitch=clamp(seatPitch+way*dy*.004,-.95,.52);return;}
        pilot.hooks.onOrbit(dx,dy);
      },
      onHover: (hit, p) => { if(blackjack?.active)return;
        if(hit?.owner.kind==="vaultIce"){hud.tooltip.show(hit.owner.action==="replay"?"Replay block "+room.hall.iceChain.headers[0].height:hit.owner.action==="signer"?"Inspect offline signer":"Read block record",p.x,p.y);return;} if (salon < 0 && hit?.owner.kind === "blackjack") { hud.tooltip.show("Blackjack " + (hit.owner.index + 1), p.x, p.y); return; } if(salon===0){hud.tooltip.hide();return;} if(hit?.owner.kind==="spectatorSeat") { if(avatar.camp.seat?.place?.node===hit.node)hud.tooltip.show("Stand up",p.x,p.y); else if(nearbyVisitorSeat(hit.node))hud.tooltip.show("Sit · "+hit.owner.label,p.x,p.y); else hud.tooltip.hide(); } else if(hit?.owner.kind==="htlc" && bolt<0)hud.tooltip.show(world.htlc.solved?"Frozen coin · pay the pretend sat":"Frosted padlock · walk up and try it",p.x,p.y); else if(hit?.owner.kind==="booth" && salon<0)hud.tooltip.show(avatar.camp.seat?.kind==="booth"?"Stand up":"Sit in the booth",p.x,p.y); else if (hit?.owner.kind === "portrait") hud.tooltip.show("Take a moon portrait",p.x,p.y); else if (hit?.owner.kind === "telescope") hud.tooltip.show("Look through the telescope", p.x, p.y); else if (hit?.owner.kind === "salon" && doorAvailable(hit.owner.index)) hud.tooltip.show(doorHint(hit.owner.index), p.x, p.y); else if (salon >= 0) hud.tooltip.hide(); else if (hit?.owner.kind === "poker" && seated) hud.tooltip.hide(); else if (hit?.owner.kind === "poker") hud.tooltip.show(`Table ${hit.owner.index + 1} · ${pilot.player ? "walk up to a chair" : "select to watch"}`, p.x, p.y); else if (hit?.owner.kind === "placard") hud.tooltip.show(BL.pokerStatues.tip(hit.owner.index), p.x, p.y); else if (hit?.owner.kind === "music") hud.tooltip.show("Lounge music · select for credits", p.x, p.y); else if (hit?.owner.kind === "game") hud.tooltip.show(BL.pokerGames.TOOLTIP[BL.pokerModels.GAMES[hit.owner.index].kind], p.x, p.y); else hud.tooltip.hide(); },
      onTap: hit => { if (blackjack?.active) return; if (hit?.owner.kind === "blackjack") { blackjack.open(hit.owner.index, hit.owner.seat ?? -1); return; } if(liftRide || bolt>=0)return; if(hit?.owner.kind==="loungePack"){if(BL.offlineLoungePack)chooseLoungePack();return;} if(hit?.owner.kind==="chapelDoor"){hud.toast("The cathedral doors · walk up to them to go back out to the bridge");return;} if(hit?.owner.kind==="vaultIce"){useIce(hit.owner.action);return;} if(hit?.owner.kind==="spectatorSeat")tapFurniture(hit.node); else if(hit?.owner.kind==="htlc")openHtlc(); else if(hit?.owner.kind==="booth" && salon<0)sitAtBooth(hit.owner.seat); else if(hit?.owner.kind==="landscape" && salon===0) salons.heirlooms.open(hit.owner.prop,pilot); else if(hit?.owner.kind==="heirloom") useHeirloom(hit.owner.prop); else if(hit?.owner.kind==="loungeChair") sitLounge(hit.owner.chair); else if(hit?.owner.kind === "portrait") usePhoto(); else if (hit?.owner.kind === "telescope") useScope(); else if (hit?.owner.kind === "salon") useDoor(hit.owner.index); else if (salon >= 0) return; else if (hit?.owner.kind === "poker") pickFloorTable(hit.owner.index); else if (hit?.owner.kind === "placard") openPlacard(hit.owner.index); else if (hit?.owner.kind === "music") openCredits(); else if (hit?.owner.kind === "poker-exit") leaveFloor(); else if (hit?.owner.kind === "game") hud.toast(BL.pokerGames.WATCH_ONLY); else if (hit?.owner.kind === "cashier") { if (nearCashier()) useCashier(); else hud.toast("Cashier · walk up to the window."); } }
    });
    hud.setDestinations(Object.keys(VIEW_NAMES), VIEW_NAMES);
    basementArea="";hud.setAreaLabel("Ember Den");
    hud.el.modeDestination.title = "Ember Den · choose a table";
    hud.el.modeDestinationLabel.textContent = "Ember Den views. Open Map to choose a table";
    const presetView = name => {
      if (liftRide || salon >= 0 || leaving || panel.focused || seatTable >= 0 && !pendingStand || !VIEW_NAMES[name]) return false;
      tableView = name !== "entrance";
      pilot.goPreset(name); hud.setDetachedView(name, true);
      return true;
    };
    hud.onPreset(presetView);
    hud.onAction((a, v) => { if (blackjack?.active) return; if(liftRide || tubeRise>0 || bolt>=0 || htlcHud.shown)return; if (a === "jetpack-toggle") toggleTerracePack(); else if (a === "chips-total") tellChips(); else if (a === "leave") leaveFloor(); else if (a === "reset-view") pilot.resetCamera(); else if (a === "act") { if (carry.phase === HOLD) throwNow(); else if (blackjack?.approach(true)) return; else if (facedChair() >= 0) action("sit-chair"); else if (!scripted()) pilot.action(); } else if (a === "mode-preset") return presetView(v); else if (a.startsWith("mode-")) modeAction(a); });
    fx = BL.fx.create({ root, input, hooks, hud, game: ctx.game, world, renderer: ctx.renderer, camera, overlay: ctx.overlay, tickerAt: { x: 0, y: 5, z: -34 } });
    // Canvas 2D paints every face on the CPU, so it gets a lighter set of the same fittings.
    BL.pokerModels.setLite(ctx.renderer.kind === "canvas2d");
    room = BL.pokerModels.build(); S.addChild(root, room.root);
    // The hall's side outside the hall's own root (the terrace and its telescope, the weather, the mirror arch, the
    // plaques, markers and gloss) hangs under one node as it is built, hidden with the hall once the fog has
    // closed behind the walker. Only the scene's own decor goes there: what shared systems hang on the root (the crew's
    // pets, sleep weapons, breath and bullets, the fx pools, other players) and the sky stay on the root.
    hallSide = S.createNode(); hallHidden = false; S.addChild(root, hallSide);
    // The card backs' geometry, which a face shown for a peek or a showdown gives back; one turn marker a table.
    backGeo = room.tables[0].backs[0].children[0].geometry;
    markers = BL.pokerModels.TABLES.map(() => { const n = S.createNode({ geometry: markGeometry("other"), sightHidden: true }); n.visible = false; S.addChild(hallSide, n); return n; });

    chips = BL.pokerChips.create(room.tables, ctx.renderer.kind === "canvas2d"); sortPosed = new Uint8Array(CHAIRS);
    shuffle = BL.pokerChipShuffle.create({ chips: chips.tables, sound: (kind, level, pan) => panel.tableSound(kind, 1, level, pan) });
    shuffleMine = shuffleOn = false; shuffleClock = 0; shuffleAsked = -Infinity; shuffleBy = new Array(CHAIRS).fill(null); ctx.canvas.addEventListener("pointerdown", onShufflePress);
    for (const t of room.tables) t.deal.register();
    const registerLounge=(heirlooms,landscapes,chairs,entry)=>{
      // Tabletop objects within reach take precedence over the player’s body pick spheres (priority 1).
      heirlooms.items.forEach(prop=>{
        const owner={kind:"heirloom",prop,get priority(){return heirloomInReach(prop)?2:0;}};
        input.add(prop.node,owner);targets.push(prop.node);
        if(prop.extraTarget){input.add(prop.extraTarget,owner);targets.push(prop.extraTarget);}
      });
      for(const prop of landscapes){
        // An upward ray from the chaise starts inside its broad pick sphere.
        input.add(prop.node,{kind:"landscape",prop,priority:1.5,pickRay:ray=>salon===0?prop.pickRay(ray):Infinity});targets.push(prop.node);
      }
      chairs.forEach(chair=>{input.add(chair,{kind:"loungeChair",chair});targets.push(chair);});
      // The doors open to a walker; a tap on them from inside says so.
      input.add(entry.target,{kind:"chapelDoor",pickRay:ray=>salon===0?entry.pickRay(ray):Infinity});targets.push(entry.target);
    };
    treasury=preparedTreasury;preparedTreasury=null;
    salons = BL.pokerSalons.build(ctx.renderer.kind === "canvas2d", treasury.storageDoor, game.state.emberDen,registerLounge,ctx.renderer.prepareGeometry); S.addChild(root, salons.root);
    // The bridge from the bar end's walkway out to the chapel's island, and the fog bank over its far part: on the scene's
    // root, out of the hall's room, so they stand while the fog hides the hall.
    crossingBridge = BL.pokerCrossingModels.bridge(ctx.renderer.kind === "canvas2d"); S.addChild(root, crossingBridge.root);
    // The cradle roots grip the far deck from below, so they hang under it and show with it (from ENTER), not with the
    // island at SWAP, when the walker stands over them.
    { const h = BL.pokerRoots.build(ctx.renderer.kind === "canvas2d"); crossingBridge.cradle = S.createNode(); S.addChild(crossingBridge.far, crossingBridge.cradle);
      for (const g of [h.cradle, h.cradleNodules]) S.addChild(crossingBridge.cradle, S.createNode({ geometry: g })); }
    bankTier = ""; buildBank();
    { const g = BL.pokerCrossingModels.FOG_RGB; bankFog[0] = g[0] / 255; bankFog[1] = g[1] / 255; bankFog[2] = g[2] / 255; }
    // The offline edition opens the chapel only once its art is chosen: until then a rope closes the landing, and a
    // plaque on the bridge head's kerb, tapped or used with Action, asks for lounge.roompack.
    packGate = packControl = null;
    if (BL.offlineLoungePack) {
      const C = BL.pokerCrossing, M = BL.models;
      packGate = S.createNode({ geometry: M.merge(M.box({ w: 2 * C.HALF, h: .07, d: .07, color: "#7a1f1c", offset: { x: 0, y: .9, z: 0 } }),
        ...[-1, 1].map(s => M.box({ w: .1, h: .95, d: .1, color: "#c8a45f", offset: { x: s * (C.HALF - .05), y: .475, z: 0 } }))),
        position: { x: C.X, y: C.DECK_Y, z: C.LAND_Z + 1 } });
      packControl = S.createNode({ geometry: BL.pokerStatues.wordPlate("Chapel art"), position: { x: C.X + C.HALF + .12, y: C.DECK_Y + .9, z: C.HEAD_Z - 1 }, rotation: { x: 0, y: -Math.PI / 2, z: 0 } });
      S.addChild(crossingBridge.far, packGate); S.addChild(crossingBridge.root, packControl); input.add(packControl, { kind: "loungePack" }); targets.push(packControl);
    }
    const seatNodes = new Set();
    for (const seat of [...room.wallSeats, ...salons.roofSeats]) {
      if (seatNodes.has(seat.node)) continue;
      seatNodes.add(seat.node);
      input.add(seat.node, { kind: "spectatorSeat", label: seat.label }); targets.push(seat.node);
    }
    blockLight = BL.pokerBlockLight.create(room);
    for(const [n,action] of [[room.hall.iceChain.links[0].node,"replay"],[room.hall.iceChain.socket,"replay"],
      [salons.iceExhibit.specimen,"record"],[salons.iceExhibit.signer,"signer"]]){
      input.add(n,{kind:"vaultIce",action,priority:action==="signer"?1:0});targets.push(n);
    }
    salons.targets.forEach((n, index) => { input.add(n, { kind: "salon", index }); targets.push(n); });
    // The frozen coin: where it hangs in the world, the ice gone for the page once opened, the padlock and coin to tap.
    { const r = BL.pokerSalons.ROOMS[1], c = BL.pokerSalons.ALCOVES.coin, C = BL.pokerIce.COIN;
      COIN_AT.x = r.x + c.x + C.z * Math.sin(c.yaw); COIN_AT.y = r.y + C.y; COIN_AT.z = r.z + c.z + C.z * Math.cos(c.yaw); }
    if (!world.htlc) world.htlc = { solved: false };
    salons.frozen.coinIce.visible = !world.htlc.solved; bolt = -1; iceShards();
    for (const n of [salons.frozen.padlock, salons.frozen.coin]) { input.add(n, { kind: "htlc" }); targets.push(n); }
    htlcHud = BL.pokerHud.htlc(hud, BL.pokerIce.HTLC.hash, { check: submitHtlc, pay: payHtlc, closed: htlcClosed });
    factoryReady = BL.doorReady.create({ code: "factory-scene", scope: "factory" });
    cosmos = Themes.hang({ canvas: ctx.renderer.kind === "canvas2d", sparse: ctx.renderer.kind === "canvas2d" || ctx.renderer.quality === "low" });
    const terrace = BL.pokerTerrace.build(ctx.renderer.kind === "canvas2d");
    // The basin (poker-aquarium.js) is the only water, under the near bridge; it stays on the root, out of the hall's side.
    basement=preparedBasement; preparedBasement=null;
    suiteVisit=BL.pokerSuites.create(basement,hud);
    unlistenRollers=BL.net.subscribeRollers(receiveRollers);
    S.addChild(terrace.root,treasury.root);
    terraceScope=terrace; basement.visible=false; S.addChild(terrace.root,basement); S.addChild(hallSide, terrace.root); S.addChild(root, room.hall.aquarium.root);
    for(const {node,seat} of terrace.seatNodes){input.add(node,{kind:"booth",seat});targets.push(node);}
    weather=BL.pokerClub.weather(hallSide,ctx.renderer.kind==="canvas2d");
    const portrait=BL.pokerClub.portraitCourt(terrace.root,ctx.renderer.kind==="canvas2d");
    input.add(portrait,{kind:"portrait"});targets.push(portrait);
    input.add(salons.roofScope.target,{kind:"telescope"});targets.push(salons.roofScope.target);
    photo=BL.pokerPhoto.create(camera,pilot,document.getElementById("scene"),portrait);
    updateWall=BL.pokerClub.fameWall(terrace.root);shownWins=null;nextMorningCheck=0;
    input.add(terrace.target, { kind: "telescope" }); targets.push(terrace.target);
    telescope = BL.pokerTelescope.create(camera, pilot, terrace, cosmos.parts.planets.find(p => p.key === "giant").node, cosmos.parts.blackHole);
    for (let i = 0; i < TABLE_N; i++) { input.add(room.tables[i].top, { kind: "poker", index: i }); targets.push(room.tables[i].top); }
    for (const p of room.statues.plaques) { input.add(p.node, { kind: "placard", index: p.index }); targets.push(p.node); }
    room.blackjack.forEach((t, index) => {
      input.add(t.body, { kind: "blackjack", index }); targets.push(t.body);
      t.chairs.forEach((n, seat) => { input.add(n, { kind: "blackjack", index, seat }); targets.push(n); });
    });
    for (const t of room.games.tables) { input.add(t.body, { kind: "game", index: t.index }); targets.push(t.body); }
    { const face = room.cashier.agent.visualHead && room.cashier.agent.visualHead.geometry ? room.cashier.agent.visualHead : room.cashier.agent.parts.torso; input.add(face, { kind: "cashier" }); targets.push(face); }
    // What a throw's line must clear besides the glass's own columns, mirror and sign: the bar's two wings and the cage.
    blockers = [...room.glazing.blockers(), ...BL.pokerModels.FURNITURE.filter(f => f.kind === "bar" || f.kind === "cage").map(f => Object.freeze(BL.pokerCarry.box(f.x - f.hx, f.x + f.hx, 0, 3.2, f.z - f.hz, f.z + f.hz)))];
    reticle = Array.from({ length: 5 }, () => { const n = S.createNode({ geometry: marks().ok, sightHidden: true }); n.visible = false; S.addChild(hallSide, n); return n; });
    // The lounge music's brass plate on the front of the east bar, by its inner end: a tap, or the act button
    // beside it, opens the credits. It stands inside the bar's walk block, so it blocks nobody.
    const bar = BL.pokerModels.FURNITURE.find(f => f.kind === "bar" && f.x > 0);
    musicPlaque = S.createNode({ geometry: BL.pokerStatues.wordPlate("Music"), position: { x: bar.x - bar.hx + 1.2, y: 0.62, z: bar.z + bar.hz + 0.02 } });
    S.addChild(hallSide, musicPlaque); input.add(musicPlaque, { kind: "music" }); targets.push(musicPlaque);
    // The return mirror is set into the far wall, facing down the central aisle.
    const BM = BL.bifrostModels, face = BM.mirror(4), portalZ = BL.pokerModels.PORTAL_Z;
    const frame = S.createNode({ position: { x: 0, y: 0, z: portalZ }, rotation: { x: 0, y: Math.PI, z: 0 } });
    const stone = S.createNode({ geometry: BM.archStone() });
    const glass = S.createNode({ geometry: face.glass, position: { x: 0, y: 0, z: -BM.MIRROR_Z }, sightHidden: true, rippleTint: [0.3, 0.62, 1] });
    const label = BL.factoryModels.label("BIFROST", "", { height: 1.1 });
    const board = S.createNode({ position: { x: 0, y: BM.WINDOW_TOP + BM.FRAME.band + 1.15, z: portalZ - BL.pokerModels.REAR_WALL_Z + 0.07 } });
    S.addChild(board, S.createNode({ geometry: label.back }), S.createNode({ geometry: label.face }));
    S.addChild(frame, stone, S.createNode({ geometry: BM.archGlow(), sightHidden: true }), S.createNode({ geometry: face.backing }), glass, board);
    S.addChild(hallSide, frame);
    const opening = { minX: -BM.WINDOW.halfW, maxX: BM.WINDOW.halfW, floorY: 0, ceilingY: BM.WINDOW_TOP };
    const phase = BL.labPhase.create(frame, { x: 0, z: portalZ, ry: Math.PI, floorY: 0, room: { w: 2 * BM.WINDOW.halfW, h: BM.WINDOW_TOP, from: 0, to: 1 } }, opening, -BM.MIRROR_Z, [0.3, 0.62, 1]);
    phase.node.visible = false;
    glass.mirrorRipples = phase.ripples;
    mirror = { phase, glass, body: BL.mirrorBody.create(glass, new Map()) };
    input.add(stone, { kind: "poker-exit" }); targets.push(stone);
    const requested = new URLSearchParams(location.search).get("character");
    // The Ooga walked in with or asked for, else the visitor's own or assigned one (`preferredCharacter`).
    const name = [world.pilot, requested, BL.net.preferredCharacter()?.handle].find(n => BL.contributors.activeRoster.some(c => c.name === n && mayPick(c))) || (BL.contributors.activeRoster.find(mayPick) || BL.contributors.activeRoster[0]).name;
    world.pilot = null;
    const playerWorld = { level: 0, weapons: new Map(), magazine: { owned: false, count: 0, ammo: 0, carrier: null } };
    const shared = { root, input, hud, game: ctx.game, world: playerWorld, playerName: name, weaponsEnabled: false, fx, viewYaw: 0, outsideActors: () => remotes ? remotes.actors() : NO_ACTORS, outsideActorHeight: BL.remotePlayers.BODY_HEIGHT, groundAt: ground, walkable: floorWalk, ceilingAt: (x,z,feet,cave) => Math.min(undergroundCeiling(x,z,feet,cave), cave===avatar && salon<=0 ? chapelCeiling(x,z,cave.bodyRadius) : Infinity), jetpackAllowed:terracePackAllowed, useNear: () => { if(blackjack?.active || blackjack?.approach(true) || liftRide || tubeRise>0 || bolt>=0 || htlcHud.shown)return true; if (carry.phase === HOLD) { throwNow(); return true; } if (scripted()) return true; if(salons.heirlooms?.modal)return true; if(loungeChair){sitLounge(loungeChair.node);return true;} if (avatar.hop > .18 && (salon===0 || avatar.jet)) return false; if(salon===0 && useLoungeItem() || useStation())return true; const feet=avatar.root.position; if(roofLevel() && suiteVisit.openDeck(BL.highRollers.near(feet.x,feet.z),rollerState?.admitted))return true; if(salon<0 && !seated && seatTable<0 && suiteVisit.use(feet.x,feet.y-avatar.baseY,feet.z))return true; const chair=chairNear(); if(chair){sitLounge(chair);return true;} const spectatorSeat=nearbyVisitorSeat(); if(spectatorSeat && sitOnFurniture(spectatorSeat))return true; const boothSeat=nearbyBoothSeat(); if(boothSeat && sitAtBooth(boothSeat))return true; if (nearPhoto()) { usePhoto(); return true; } if (nearScope()) { useScope(); return true; } if (nearCoin()) { openHtlc(); return true; } if (nearCashier()) { useCashier(); return true; } const ice=nearIce(); if(ice){useIce(ice);return true;} const door = nearDoor(); if (door >= 0) { useDoor(door); return true; } if (nearPackControl()) { chooseLoungePack(); return true; } if (roofLevel() || salon===0 && avatar.jet) return false; if (salon >= 0) return true; const i = nearPlacard(); if (i >= 0) openPlacard(i); else if (nearMusic()) openCredits(); else if (nearGame()) hud.toast(BL.pokerGames.WATCH_ONLY); else return false; return true; }, residentPose: cave => {
      // Walking to a chair, lifting, winding up and throwing, the scene poses the visitor's Ooga itself.
      if(cave===avatar && blackjack?.pose())return true;
      if(cave===avatar && (liftRide || tubeRise>0))return true;
      if(cave===avatar && bridgeTime){
        const u=Math.min(1,(1.24-bridgeTime)/.30,bridgeTime/.28);
        const p=cave.parts;
        BL.pokerModels.bendKnees(p,u>.25);
        cave.root.position.y=bridgeHeight-.22*cave.traits.height*u;
        cave.root.rotation.x=.24*u;p.legL.rotation.x=-1.08*u;p.legR.rotation.x=-.33*u;
        p.armL.rotation.x=-.57*u;p.armR.rotation.x=-.96*u;return true;
      }
      if(cave===avatar && onChaise()){chaisePose(cave);return true;}
      if(cave===avatar && loungeChair){BL.pokerModels.sitPose(avatar);return true;}
      if (cave === avatar && scripted()) return true;
      if (!seated || cave !== avatar) return false;
      BL.pokerModels.sitPose(avatar);
      if (heroChair >= 0) { seatPose(avatar, heroChair, avatar); avatar.root.rotation.y = seatFacing(); }
      // A peek's reach over the sitting pose, settled once it lets go, before the shuffle's fist takes the arm back.
      if (!(peekK > 0 && heroChair >= 0) && peekPosed) { peekPosed = false; BL.pokerTells.settle(avatar); }
      if (heroChair >= 0) { if (!gestureKind[heroChair] && !tells.kind[heroChair]) shuffle.pose(avatar, heroChair, false); else shuffle.yield(avatar, heroChair); }
      if (peekK > 0 && heroChair >= 0) { shuffle.leaveFor(avatar, heroChair, true); reachPair(avatar, (heroChair / 9) | 0, heroChair % 9, smooth(peekK)); shuffle.leaveFor(avatar, heroChair, false); peekPosed = true; }
      if (heroChair < 0 || !gestureKind[heroChair]) seatHead(avatar);
      return true;
    } };
    people = shared.crew = BL.crew.create(shared);
    for (const cave of people.cavemen.values()) {
      cave.weapon.primaryOwned = cave.weapon.secondaryOwned = false;
      people.selectWeapon(0, cave);
      cave.parts.club.visible = cave.parts.gun.visible = false;
    }
    pilot.bind(shared); avatar = people.cavemen.get(name);
    room.statues.mirror.reflectedActor = avatar.root;
    avatar.root.position.x = 0; avatar.root.position.y = avatar.baseY; avatar.root.position.z = 29;
    avatar.root.rotation.y = Math.PI; pilot.possess(avatar);
    // A reload of this tab stands where the Ooga stood on the floor (visit-spot.js), while it can walk on from there.
    const stood = ctx.from === null ? BL.visitSpot.take("poker", "") : null;
    const lowerSpot=stood && (Math.abs(BL.pokerVaultStairs.heightAt(stood.x,stood.z,stood.y)-stood.y)<.005 ||
      Math.abs(BL.pokerBasement.floorAt(stood.x,stood.z,stood.y)-stood.y)<.005);
    const westWalk=stood && Math.abs(BL.pokerPromenade.heightAt(stood.x,stood.z)-stood.y)<.005;
    promenade=!!stood && !loungeStart && (lowerSpot || (westWalk || Math.abs(stood.y-BL.pokerGlazing.TERRACE.top)<.005) &&
      !onTerrace(stood.x,stood.z) && BL.pokerTerrace.promenadeClear(stood.x,stood.z,stood.x,stood.z,avatar.bodyRadius));
    entranceView = false;
    if (tubeArrival) {
      // As `arrive(1)` does, without the door's toast: the Ooga comes up out of the tube facing the carving.
      salon = 1; showSalon(salon); const r = currentSalon(), t = BL.pokerSalons.TUBE;
      room.root.visible = terraceScope.root.visible = cosmos.root.visible = mirror.glass.parent.visible = false;
      // Straight behind it the arch's low side fold pins the camera at the Ooga's back, over the carving; swung 0.8 rad
      // toward the front wall, over its right shoulder, the camera clears the fold and sees the carving past it. The boom
      // is the close camera's trailing length, so the pitch holds instead of flattening to level. `tubeHold` turns the
      // Ooga, which `navigate` faced along the view, back to the carving.
      pilot.navigate({ position: { x: r.x + t.x, y: r.y, z: r.z + t.z }, yaw: Math.atan2(t.x, t.z) + 0.8, pitch: 0.12, dist: 4 });
      hud.setAreaLabel(r.name);
      // A painter's sort cannot hide an Ooga under the floor, so Canvas 2D, like reduced motion, skips the rise.
      tubeRise = calm || renderer.kind === "canvas2d" ? 0 : TUBE_RISE; tubeFx = true;
      tubeHold(tubeRise ? TUBE_DEPTH : 0);
    } else if (BL.offlineLoungePack && (loungeStart || stood && stood.z < BL.pokerCrossing.LAND_Z + 1)) {
      const C=BL.pokerCrossing;
      pilot.navigate({position:{x:C.X,y:C.DECK_Y,z:C.HEAD_Z-2},yaw:0,pitch:.18,dist:3});
      hud.toast("Use the Chapel art plaque by the bridge head and choose lounge.roompack to cross.");
    } else if (loungeStart) {
      salon = 0; showSalon(salon);
      const r = currentSalon();
      pilot.navigate({ position: { x: r.x, y: r.y, z: r.z + 4.9 }, yaw: 0, pitch: .18, dist: 3 });
      hud.setAreaLabel(r.name);
    } else if (stood && (lowerSpot || westWalk || Math.abs(stood.y) < 0.05 || stood.z < BL.pokerCrossing.HEAD_Z && Math.abs(stood.y - BL.pokerCrossing.DECK_Y) < 0.05) && BL.visitSpot.holds(stood, floorWalk, avatar)) {
      // A spot out on the crossing builds the chapel at once, as a lounge spawn does.
      if (stood.z < BL.pokerCrossing.HEAD_Z) salons.finish();
      if (BL.pokerCrossing.zoneAt(stood.x,stood.z)===BL.pokerCrossing.ZONE.CHAPEL){
        salon=0;showSalon(0);hud.setAreaLabel(currentSalon().name);
      }
      pilot.navigate({ position: stood, yaw: stood.yaw - Math.PI, pitch: 0.18, dist: 4 });
    }
    else {
      entranceView = true;
      pilot.navigate({ position: { x: 3.8, y: 0, z: 31.9 }, yaw: -.16, pitch: .09, dist: 4.5, framed: true });
    }
    keepCameraInside();
    // Where the visit begins on the crossing, and its fog, before the first frame paints.
    { const C = BL.pokerCrossing, p = avatar.root.position; crossing = salon > 0 ? C.ZONE.HALL : C.zoneAt(p.x, p.z); }
    stepVeil(0); fogFill(0);
    unlistenExhibits=BL.net.subscribeExhibits((index,at,on)=>{
      if(index<0 || index>=treasury.started.length)return;
      if(on && at>=treasury.started[index])treasury.started[index]=at;
      else if(!on && at===treasury.started[index])treasury.started[index]=0;
    });
    unsubscribeAccount = BL.net.subscribe(accountChanged);
    // Other signed-in players on the floor, as the Oogas they drive: one at a chair it is honoured for sits there, one
    // at a chair someone else holds is hidden, one at no chair stands as the pool posed it.
    // A player and their nameplate show only on the same side of the fog bank's edge as the local view: someone out of
    // the bank does not see players inside it, nor the reverse.
    remotes = BL.remotePlayers.create({ root, crew: people, fx, visible: rec => BL.remotePlayers.sameZone(rec) && BL.pokerCrossing.inBank(rec.x, rec.z) === chapelShown, posed: (cave, feetY, rec) => {
      cave.parts.club.visible = cave.parts.gun.visible = false;
      if(rec.rest?.[1]===2 && rec.z<BL.pokerCrossing.FRONT_Z){
        chaisePose(cave);return;
      }
      if(cave.root.quaternion===chaiseRotation)cave.root.quaternion=null;
      // Recognize the exact cushion in the existing room pose, even when the observer is on the other floor.
      const visitorSeats = rec.y > BL.pokerVault.FOOT ? salons.roofSeats : room.wallSeats;
      const seat = visitorSeatAt(visitorSeats, rec.x, rec.z, .08);
      // Recognize the previous hip height as well when a visitor still has the older page open.
      const cushionY = seat && seat.floor + seat.top - cave.baseY;
      if (seat && (Math.abs(rec.y - cushionY - BL.pokerModels.SIT_HIP * cave.traits.height) < .07 ||
          Math.abs(rec.y - cushionY - .08 * cave.traits.height) < .07)) {
        BL.pokerModels.sitPose(cave);
        // Two people can press Sit before either pose arrives. Both pages give the cushion to the same person.
        if (avatar.camp.seat?.place === seat && rec.id < BL.net.state.selfId) people.standPlayer(avatar);
        return;
      }
      // A booth sitter shares the cushion position and hip height in the ordinary body pose.
      if(BL.pokerTerrace.contains(rec.x,rec.z) && Math.abs(rec.y-(.61+.08*cave.traits.height-cave.baseY))<.07 &&
        boothSeatAt(rec.x,rec.z,.10)){
        BL.pokerModels.sitPose(cave);return;
      }
      if (rec.x < -20 && Math.abs(rec.y - (BL.pokerModels.sitY(cave.traits.height) - cave.baseY)) < .035 && rec.y >= .02 &&
          blackjack?.remotePose(cave,rec)) return;
      if (cave.blackjackSign) { BL.pokerTells.settle(cave); cave.blackjackSign = false; }
      const state = BL.pokerPresence.stateOf(BL.pokerModels.TABLES, BL.pokerModels.SEATS, owner, rec);
      if (state === 1) {
        BL.pokerModels.sitPose(cave);
        const k = BL.pokerPresence.seatAt(BL.pokerModels.TABLES, BL.pokerModels.SEATS, rec.x, rec.y, rec.z);
        if (k >= 0) {
          const t=Math.floor(k/9), table=BL.pokerModels.TABLES[t], hip=BL.pokerModels.chairHip(k%9,room.tables[t].chairAt[k%9],BL.pokerModels.seatFwd(cave),HIP);
          // Square to its chair, whatever yaw its pose carried (a pose sent mid-walk to the chair faces the way it walked).
          cave.root.position.x=table.x+hip.x; cave.root.position.z=table.z+hip.z; cave.root.rotation.y=BL.pokerModels.SEATS[k%9].yaw;
          seatPose(cave,k,rec);
          // Their peek rides their pose as a flag, eased by the near-table pass, which bends their cards (paper side
          // toward everyone else); the reach is drawn here, settled once it lets go, before the shuffle's fist.
          if (!(remotePeek[k] > 0) && remotePosed[k]) { remotePosed[k] = 0; BL.pokerTells.settle(cave); }
          // A chosen emote and a running tell keep their arms; the shuffle's fist replaces a fidget's (the riffle's wobble).
          if (!gestureKind[k] && !tells.kind[k]) shuffle.pose(cave, k, false); else shuffle.yield(cave, k);
          if (remotePeek[k] > 0) { shuffle.leaveFor(cave, k, true); reachPair(cave, t, k % 9, smooth(remotePeek[k]), false, REACH_SIDE_HIDE); shuffle.leaveFor(cave, k, false); remotePosed[k] = 1; }
          // Their head as they turn it (their pose's head pitch and, seated, its turn: `seatHead`), over any tell, fidget
          // or peek (not an emote they chose, which plays out), eased from where it was drawn last.
          const v = rec.visual, e = 1 - Math.exp(-10 * headDt), hx = v ? v[0] / 100 : 0, hy = v ? v[2] / 100 : 0;
          remoteHead[k * 2] += (hx - remoteHead[k * 2]) * e; remoteHead[k * 2 + 1] += (hy - remoteHead[k * 2 + 1]) * e;
          if (cave.parts.head && !gestureKind[k]) { cave.parts.head.rotation.x = remoteHead[k * 2]; cave.parts.head.rotation.y = remoteHead[k * 2 + 1]; }
        }
      } else {
        BL.pokerModels.bendKnees(cave.parts,false); BL.pokerTells.unreach(cave);
        if(state===2) cave.root.visible=false;
      }
    } });
    unsubscribeReactions = BL.net.subscribeReactions(onReaction);
    // The driven Ooga's own footsteps, heard by this page alone (footsteps.js).
    footsteps = BL.footsteps.create();
    engineBlockAge = Infinity; blockLightStart = -Infinity;
    audio = BL.pokerAudio.create(terrace.engines); cheers = false;
    sunrise=0;
    market=BL.pokerMarket.create(()=>{
      sunrise=14;audio.fanfare();hud.toast("A new BTC/USD high on Kraken.");
    });
    unlistenBlock = BL.mempool.subscribe(e => {
      if(e.type==="stats" && e.recent && !document.hidden)room.hall.observe(e.recent);
      if (e.type === "block" && !document.hidden) {
        room.hall.clock.block(e.height, onDenBlock);
      }
    });
    mirror.body.track(avatar.root, avatar.traits.height * 2, Math.max(avatar.headOpen.verts.length, avatar.headClosed.verts.length));
    if (seatTable >= 0 && !pendingStand) sit(session.tables[seatTable].snapshot().seats.findIndex(s => s?.id === HERO));
    while (faces.length < BL.pokerRules.SEATS) { const f = { key: "", cave: null, tag: null, paint: canvas => BL.hud.renderFaceIcon(canvas, f.cave, null, 96) }; faces.push(f); }
    panel = BL.pokerHud.create(action, faceFor, emote, hud, npcAsk); panel.setDealer(room.tables[0].agent);
    seatedUi = BL.pokerSeated.create({ act: action, emote, shuffle: toggleShuffle, setView: setSeatView, seat: on => den?.seated(on), peek: () => {}, stand: () => panel.requestWalk(), tools: (host, kind) => host ? panel.dockTools(host, kind) : panel.undockTools(), canvas: ctx.canvas, hud, faceFor, personAt });
    lineTimer = timerNode(seatedUi.paintTimer().canvas); S.addChild(hallSide, lineTimer);
    roomLeave = document.querySelector('[data-poker="room-leave"]'); roomCanvas = ctx.canvas;
    roomLeave.addEventListener("click", onRoomLeave); roomLeave.addEventListener("close", roomLeaveClosed);
    hud.dismissOutside(roomLeave, () => roomLeave.close());
    chipsBoard = BL.pokerChipsBoard.create(hud, () => session.live?.refreshBank?.());
    den = BL.pokerDen.create({ action, hud, room: presented, resize: k => seatedUi.size(k), view: seatedView, recolor: geometry => renderer.releaseGeometry(geometry) });
    den.seated(seatedUi.shown);
    blackjack = BL.blackjackTable.create({ takeInvite: ctx.takeChairInvite, dealerStep, tableAudio:panel, models: room.blackjack, avatar, pilot, hud, camera, saved: savedChips, save: setChips,
      won: (i, name, amount, own) => {
        if (own) audio.win();
        if (amount < 100) return;
        game.recordDenWin(own ? avatar.traits.display || name : name, amount, i, "blackjack");
        room.hall.halving.award(i, BL.pokerModels.BLACKJACK);
        if (own && !game.state.emberDen.bigWin) {
          game.recordDen("bigWin"); hud.toast("Cold Storage is open to you.");
        }
      },
      balanceChanged: showChipTotal, cashReturned: () => session.live?.refreshBank?.(),
      sound: kind => panel.tableSound(kind, 1), seatedAudio: on => audio.setSeated(on), calm: () => calm,
      allowed: (quiet = false) => {
        if (seatTable >= 0 || claim >= 0 || quickWait >= 0 || pendingStand || panel.focused || watching) { if (!quiet) hud.toast("Walk away from your poker table first."); return false; }
        if (salon >= 0 || promenade || onCrossing() || leaving || liftRide || upperView() || carry.phase !== IDLE || photo.active || telescope.active || avatar.camp.seat) { if (!quiet) hud.toast("Return to the gaming floor to play blackjack."); return false; }
        return true;
      } });
    Themes.light(renderOpts, renderer.kind); Themes.light(hallFill, renderer.kind); fillShown = 0; chapelLit = false;
    installHallLamps();
    // The polished floor mirrors the room on WebGL: its gloss sheet stands on the scene's root, off the room's. The night
    // stands over the vault beside the room.
    if (room.floor.gloss && renderer.kind === "webgl2") S.addChild(hallSide, room.floor.gloss);
    plaqueShine = null;
    if (renderer.kind === "webgl2") {
      plaqueShine = S.createNode({ sightHidden: true }); plaqueShine.visible = false;
      S.addChild(plaqueShine, S.createNode({ geometry: BL.pokerChips.gloss(), rotation: { x: -Math.PI / 2, y: 0, z: 0 }, sightHidden: true })); S.addChild(hallSide, plaqueShine);
    }
    // The sky stays clear over the island, so it stands on the root, out of the hall's side; `stepVeil` hides it while
    // the fog's veil holds the whole sky. The hall's side goes last.
    S.addChild(root, cosmos.root);
    snow = BL.pokerModels.holidays().length ? BL.pokerHoliday.snow(renderer) : null;
    if (snow) S.addChild(root, snow.node);
    S.removeChild(root, hallSide); S.addChild(root, hallSide);
    refresh(); cheers = true; setView(seatTable >= 0 && !pendingStand);
    // What the gaming tables reach in the room: the crowd for their guests' cues, the room's sound for theirs.
    gameCtx = { crowd: null, cue: (name, x, z) => { if (audio) audio.cue(name, x, z); } };
    crowd = BL.pokerCrowd.create({ root: room.root, fx, walkable: BL.pokerModels.walkable, spots: BL.pokerModels.spots(), publicState,
      others: () => crowdBodies, visitor: () => crowdBodies[0] === ownBody ? ownBody : null,
      day: Math.floor(Date.now() / 86400000), arrival: entranceView && seatTable<0, cap: crowdCap(), onStep, lite: renderer.kind === "canvas2d" });
    crowd.makeRoom(playersHere(), camera);
    gameCtx.crowd = crowd;
    seatSmokes = Array.from({ length: SEAT_SMOKES }, (_, i) => BL.pokerCrowd.smoke({ root: room.root, lite: renderer.kind === "canvas2d", seed: 7919 * (i + 1) }));
    scene.root = root; scene.camera = camera; scene.input = input;
    scene.debug = { camera, pilot, hud, crew: people, cavemen: people.cavemen, controls: pilot.controls, poker: { receiveRollers, useCashier, session, room, salons, terrace, blackjack, accountChanged, get completed() { return completed; }, get played() { return played; }, get salon() { return salon; }, get tubeRise() { return tubeRise; },
      // Where the visitor's Ooga stands on the crossing: its zone (poker-crossing.js `ZONE`) and how far along the bridge.
      get crossing() { return { zone: crossing, t: BL.pokerCrossing.progress(avatar.root.position.z) }; },
      // The crossing's fog this frame (`pokerCrossing.veil`'s fields), the bank and the bridge, and whether the chapel is
      // drawn; `forceChapel(true or false)` draws or hides it whatever the veil says, for comparing sightlines, null hands it back.
      veil, get fogBank() { return fogBank; }, get crossingBridge() { return crossingBridge; }, get chapelShown() { return chapelShown; }, forceChapel: on => { chapelForced = on; },
      // The island camera's head, HEAD_UP over the driven Ooga's root, and the nearest it comes to it, ISLE_NEAR.
      island: { HEAD_UP, ISLE_NEAR },
      // The frozen coin's controls, the same paths as Action, Unlock and Pay: `open()` within reach, `submit(text)` a promise.
      htlc: { open: openHtlc, submit: submitHtlc, pay: payHtlc, get solved() { return !!world?.htlc?.solved; } }, action, select, snapshots, renderOpts, crowd, audio, cosmos, games: room.games, react: onReaction, get selected() { return selected; }, get carry() { return carry; }, get flyer() { return flyer; }, get walker() { return walker; }, get returns() { return returns; }, get reticle() { return reticle; }, get musicPlaque() { return musicPlaque; }, openCredits, npcAt,
      // A hosted table's rules dialog as its host sees it (`setup` as the server sends it), for a look without a live table.
      openRules: (setup, first = true) => panel.openRules(setup, first),
      // The tells' state by chair and their public views by table, read only; `calm` stands in for the reduced-motion wish.
      peekAt(k) { debugPeek = k; }, noteAt: k => noteText[k], get botsHeld() { return botsHeld; }, set botsHeld(on) { botsHeld = !!on; }, get tells() { return tells; }, get tellViews() { return tellViews; }, get chips() { return chips; }, get shuffle() { return shuffle; }, get shuffleMine() { return shuffleMine; }, toggleShuffle, get calm() { return calm; }, set calm(on) { calm = !!on; },
      // Seated in 3D (#959): the HUD, the view, the peek, the near tables, each chair's lift and the turn markers.
      seated: { get ui() { return seatedUi; }, get view() { return seatView; }, setView: setSeatView, get yaw() { return seatYaw; }, get pitch() { return seatPitch; }, get peek() { return peekK; },
        get near() { return nearTable; }, get lifted() { return lifted; }, get markers() { return markers; }, get heroChair() { return heroChair; } } } };
    if (new URLSearchParams(location.search).get("pokerLive") === "1") action("connect");
    else ensureLive();
  };
  // The veil for where the visitor's Ooga stands (the camera's target, low over the crossing, when none is driven),
  // and what it shows: the hall's room, the chapel's outside, its nave and the bridge's far part. Run on `enter` too,
  // so a visit that arrives in the fog paints fog from its first frame.
  // A salon's own door logic shows the rooftop again; while the fog hides the hall's side it stays hidden, whenever in
  // the frame (or between frames) the salon changes.
  const showSalon = id => { salons.show(id); if (hallHidden) salons.roofShown(false); };
  const stepVeil = elapsed => {
    const C = BL.pokerCrossing, driven = !!pilot.player, at = driven ? avatar.root.position : camera.target;
    const zone = driven ? crossing : at.y < C.DECK_Y + 4 ? C.zoneAt(at.x, at.z) : C.ZONE.HALL;
    veilT = zone === C.ZONE.HALL ? 0 : C.progress(at.z);
    C.veil(veilT, salons.facadeReady, hallHaze, veil);
    chapelShown = chapelForced ?? veil.chapel;
    if (salon <= 0) room.root.visible = veil.hallShown;
    const hide = !veil.hallShown && salon <= 0;
    // (`showSalon` keeps the rooftop hidden across a salon change while this holds.)
    if (hide !== hallHidden) { hallHidden = hide; hallSide.visible = !hide; salons.roofShown(!hide && salon !== 1); }
    salons.nave(chapelShown && (salon === 0 || doorSlide > 0));
    if (salons.exterior) salons.exterior.visible = chapelShown;
    crossingBridge.cradle.visible = !veil.hallShown || chapelShown;
    const polish = crossingBridge.polish;
    if (polish) {
      // Fade up near the glazing. From deep on the gaming floor a second floor capture
      // would mostly redraw the hall for a strip hidden behind the sill.
      const g = BL.pokerGlazing, p = camera.position;
      const inset = Math.min(g.SIDE_X - p.x, p.x - g.WEST_X, g.END_Z - Math.abs(p.z));
      // The arrival portal and the indoor floor already use both reflection captures.
      // The north bridge is behind a visitor looking south at the portal.
      const portalView=p.z>0 && p.z<g.END_Z && camera.target.z>p.z && Math.abs(p.x)<12;
      const clear = portalView?0:veil.sheets * clamp((15 - inset) / 9, 0, 1);
      polish.visible = clear > .01;
      if (polish.visible) polish.geometry.gloss = BL.pokerFloor.GLOSS * clear * clear;
    }
    // The sky's bodies stand while any sky does: once the veil has the whole sky they go with it (their pictures and
    // Canvas 2D's lighter rig would otherwise show through the fog), and come back as it opens over the island.
    cosmos.root.visible = salon !== 1 && veil.sky < 1;
    crossingBridge.root.visible = fogBank.root.visible = salon !== 1;
    if (fogBank.root.visible) fogBank.update(elapsed, camera.position, veil.sheets, veil.beams, calm, 1 - veil.sheets, veil.sky);
  };
  // The bank for the renderer's tier (fewer sheets on a lower one); the quality only steps down, so this rebuilds at most twice.
  const buildBank = () => {
    const clock = fogBank?.clock || 0;
    if (fogBank) fogBank.dispose();
    bankTier = renderer.quality;
    fogBank = BL.pokerCrossingModels.bank(bankTier, renderer.kind === "canvas2d", clock); S.addChild(root, fogBank.root);
  };
  // The fog itself, measured past the Ooga: the curve's near and far plus the camera's distance to it, so the walker and
  // the deck under it stay clear at any zoom. Canvas 2D has no haze in the hall, so there it stands only out on the
  // crossing. `inside` is how far the chapel's own fill has come in (0 outside, 1 past the sill).
  const fogFill = inside => {
    const o = renderOpts, at = pilot.player ? avatar.root.position : camera.target, p = camera.position;
    if (renderer.kind === "canvas2d" && veilT === 0) {
      if (o.fog) { delete o.fog; delete o.fogNear; delete o.fogFar; delete o.fogVeil; delete o.pictureFog; }
      return;
    }
    const d = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z);
    mix3(crossFog, theme.fog, bankFog, veil.mix);
    if (inside > 0) mix3(crossFog, crossFog, loungeFill.fog, inside);
    o.fog = crossFog; o.fogNear = veil.near + d; o.fogFar = veil.far + d; o.fogVeil = veil.sky;
    // The glass and the other pictures take the fog too while the walker is out on the crossing, so the chapel's windows
    // come out of it; never inside the nave or a salon, whose pictures stay as they were.
    o.pictureFog = veilT > 0 && salon < 0;
  };
  const update = (dt, elapsed) => {
    const now=Date.now();
    weather(elapsed,calm,salon,pilot.player);market.update(now);
    sunrise=Math.max(0,sunrise-dt);
    const dawn=Math.sin(Math.PI*sunrise/14);
    const base=renderer.kind==="canvas2d"?theme.canvas:theme;
    renderOpts.ambientFloor=base.ambient+.12*dawn;
    renderOpts.directStrength=base.directStrength+.67*dawn;
    if(elapsed>=nextMorningCheck){game.expireDenWins();nextMorningCheck=elapsed+1;}
    if(shownWins!==game.state.emberDen.wins){shownWins=game.state.emberDen.wins;updateWall(shownWins);}
    salons.approach(avatar.root.position,salon);
    {
      // The chapel's inner leaves open to an Ooga on the island or inside, by its distance to the door.
      const C=BL.pokerCrossing,p=avatar.root.position;
      doorSlide=salons.facadeReady && (crossing===C.ZONE.ISLAND || crossing===C.ZONE.CHAPEL) ? clamp((8-Math.hypot(p.x-C.X,p.z-C.FRONT_Z))/5,0,1) : 0;
    }
    salons.entry?.slide(doorSlide);
    const hearthPulse=salons.hearth?.(elapsed,calm) ?? 0;
    renderOpts.windTime=calm && (salon===0 || crossing===BL.pokerCrossing.ZONE.ISLAND || doorSlide>0)?0:undefined;
    if(chapelShown && salon<0 && salons.gardenLife){
      const wind=calm?0:performance.now()*.001%3600;
      renderOpts.windTime=wind;
      salons.gardenLife(dt,calm,wind);
    }
    if(salon===0 || doorSlide>0)salons.wind(elapsed,calm,renderer.quality);
    if(salon===0)salons.heirlooms.update(dt,calm,renderer.quality,avatar.root.position,audio);
    pilot.readInput(dt);
    carry.elapsed = elapsed;
    if (carry.phase === HOLD) { carry.fromX = avatar.root.position.x; carry.fromZ = avatar.root.position.z; }
    if((loungeChair || onChaise()) && (!pilot.player || pilot.controls.axes.x || pilot.controls.axes.y)) standLounge();
    if(bridgeTime){
      if(bridgeTime<=dt || !pilot.player || pilot.controls.axes.x || pilot.controls.axes.y || loungeChair || onChaise())finishBridgePose();
      else bridgeTime-=dt;
    }
    const riding=!!liftRide, tookOffOutside=roofApproach();
    const feet=avatar.root.position, fromTerrace=onTerrace(feet.x,feet.z), fromBridge=crossing===BL.pokerCrossing.ZONE.BRIDGE;
    supportBeforeStep=feet.y-avatar.baseY-avatar.hop;
    startedInAir=avatar.hop>0;
    people.update(dt, elapsed);
    startedInAir=false;
    if(tubeRise>0)tubeHold(0);
    const pos=avatar.root.position, C=BL.pokerCrossing;
    // The walkway is the promenade up to the balustrade's line, its gap at the bridge head included; past it is the deck.
    const stair=salon<0 && BL.pokerVaultStairs.heightAt(pos.x,pos.z,stairFeet(pos.y-avatar.baseY))!==-Infinity;
    const privateFloor=salon<0 && BL.pokerBasement.floorAt(pos.x,pos.z,pos.y-avatar.baseY)!==-Infinity;
    promenade=privateFloor || stair || !riding && salon<0 && (promenade || fromTerrace || fromBridge || inTreasury() || barThreshold(pos.x,pos.z)) && !onTerrace(pos.x,pos.z) &&
      (BL.pokerTerrace.promenadeClear(pos.x,pos.z,pos.x,pos.z,avatar.bodyRadius) || headGap(pos.x,pos.z,avatar.bodyRadius));
    if(riding || salon>0)crossing=C.ZONE.HALL;
    else crossing=inTreasury()?C.ZONE.HALL:C.zoneAt(pos.x,pos.z);
    if(riding)stepLift();
    else if(pilot.player && (salon<0 || roofLevel())){
      const p=avatar.root.position, feet=p.y-avatar.baseY;
      const upper=p.x<BL.pokerTerrace.inner && feet>=BL.pokerVault.FOOT-.24 && (roofLevel() || tookOffOutside);
      if(upper!==roofLevel()){
        salon=upper?2:-1;showSalon(salon);atClub=false;hud.setAreaLabel(upper?"Casino rooftop":"Ember Den");
      }
      const insideClub=upper && BL.pokerSalons.onDeck(p.x,p.z);
      if(upper && atClub!==insideClub){
        atClub=insideClub;hud.setAreaLabel(atClub?"High Rollers":"Casino rooftop");
      }
    }
    const area=inTreasury()?"Genesis Treasury":privateFloor?BL.pokerBasement.areaAt(pos.x,pos.z,pos.y-avatar.baseY):
      stair && pos.y-avatar.baseY<-.28?(pos.z<=-37?"Under-Vault Gallery":"Vault Stairs"):"";
    if(area!==basementArea){
      basementArea=area;
      if(area || salon<0)hud.setAreaLabel(area || "Ember Den");
    }
    // Through the chapel's door the lounge begins: its sill (FRONT_Z) is the line, crossed only within the doorway.
    if(!riding && salon<=0 && !roofLevel()){
      const next=crossing===C.ZONE.CHAPEL?0:-1;
      if(next!==salon){
        salon=next;showSalon(next);
        if(next===0){
          const first=!game.state.emberDen.lounge;
          game.recordDen("lounge");hud.setAreaLabel(currentSalon().name);
          if(first)hud.toast("The cathedral doors open");
        } else {salons.heirlooms.away();hud.setAreaLabel("Ember Den");}
      }
    }
    stepCarry(dt);
    updateTerracePack();
    // On the bridge the orbit's asked distance comes no further out than ZOOM_MAX, so no view looks over the fog; the
    // pilot's own damping brings the distance in to it, with no jump on stepping onto the bridge zoomed out.
    if (crossing === C.ZONE.BRIDGE && pilot.orbit.tDist > C.ZOOM_MAX) pilot.orbit.tDist = C.ZOOM_MAX;
    pilot.update(dt);
    // The view was framed on the Ooga at the floor; only then does it drop back to where the rise has it.
    if(tubeRise>0){tubeRise=Math.max(0,tubeRise-dt);const k=1-tubeRise/TUBE_RISE;tubeHold(TUBE_DEPTH*(1-k*k*(3-2*k)));}
    if (pilot.player) tableView = false;
    // Widen the table framing instead of backing the camera through the room's ceiling.
    if (tableView && !panel.focused) camera.fov = 2 * Math.atan(Math.tan(camera.fov / 2) * 1.4);
    // Clear the overhead sightline while keeping the tables illuminated.
    room.fixtures.visible = !tableView || panel.focused;
    // Restored views and possession blends can replace the ordinary solver's camera position.
    if(entranceView){
      const p=avatar.root.position, weight=1-Math.hypot(p.x-3.8,p.z-31.9)/7;
      if(weight<=0 || seated || panel.focused || !pilot.player)entranceView=false;
      else if(pilot.ownsCamera && pilot.view==="orbit" && !pilot.closeMix && !pilot.looking){
        const side=.96*weight, yaw=pilot.orbit.yaw;
        const dx=Math.cos(yaw)*side, dz=-Math.sin(yaw)*side;
        camera.position.x+=dx;camera.target.x+=dx;camera.position.z+=dz;camera.target.z+=dz;
        camera.target.y+=.48*weight;camera.position.y+=.32*weight;
      }
    }
    // Seated, the visitor's Ooga faces square to its chair every frame, whatever turned it on the way there, so the pose
    // the room shares never sits it turned away from the table.
    if (seated && heroChair >= 0) avatar.root.rotation.y = seatFacing();
    if (in3d() && atOwnTable()) poseSeat();
    else if (panel.chairView && seated && selected===seatTable) {
      const p=avatar.root.position, facing=avatar.root.rotation.y, aim=facing-panel.chairYaw;
      camera.position.x=p.x+.24*Math.sin(facing);camera.position.z=p.z+.24*Math.cos(facing);
      camera.position.y=p.y+.85*avatar.traits.height;
      camera.target.x=camera.position.x+Math.sin(aim);camera.target.z=camera.position.z+Math.cos(aim);
      camera.target.y=camera.position.y+Math.tan(panel.chairPitch);
      camera.up=null;camera.orthoMix=0;camera.fov=Math.max(1.08,pilot.eyeFov());
      const seat=heroChair%9, players=snapshots[selected].seats;
      let best=-1, closest=.19;
      for(let j=0;j<players.length;j++){
        if(j===seat || !players[j])continue;
        const angle=Math.abs(LOOK_YAW[seat*9+j]+panel.chairYaw);
        if(angle<closest){best=j;closest=angle;}
      }
      panel.showChairPlayer(best);
    } else if (photo.active) photo.pose(); else if (telescope.active) telescope.pose(); else keepCameraInside();
    stepSeated(dt, elapsed);
    blackjack.step(dt, seatTable < 0 && claim < 0 && !pendingStand && pilot.player === avatar && salon < 0 && !promenade &&
      !panel.focused && !watching && !leaving && carry.phase === IDLE && !liftRide && !photo.active && !telescope.active && Math.abs(avatar.root.position.y - avatar.baseY) < .18, elapsed, compactFloor.matches);
    if (blackjack.active) blackjack.view(dt);
    if (carry.phase === HOLD) aimStep();
    // A guest thrown out or walked out comes back in through the mirror a while later.
    for (let k = 0; k < RETURN_SLOTS; k++) if (elapsed >= returns[k]) { returns[k] = Infinity; crowd.returnGuest(0, BL.pokerModels.EXIT_Z - 1.8, Math.PI, camera.position); }
    // The Ooga driven here goes to the room with where it stands and its health; other players here are shown.
    const drivenHere = people.player;
    BL.net.setBody(drivenHere ? drivenHere.traits.name : null);
    if (drivenHere) {
      const p = drivenHere.root.position, visual = BL.crew.visualState(drivenHere);
      if (visual && drivenHere === avatar && seated && peekK > 0.5) visual[3] |= PEEK_BIT;
      if (visual && drivenHere === avatar && seated && shuffleOn) visual[3] |= BL.pokerChipShuffle.BIT;
      // Seated, the turn of the head goes where an aim's would (nothing aims at a table): `seatHead`'s, for the others' pages.
      if (visual && drivenHere === avatar && seated) visual[2] = Math.round(avatar.parts.head.rotation.y * 100);
      BL.net.sendPose(p.x, p.y - drivenHere.baseY, p.z, drivenHere.root.rotation.y, null, BL.crew.jetFlags(drivenHere), 0, visual, onChaise()?chaiseRest:0); BL.net.setHealth(drivenHere.health.value, drivenHere.health.stunned); }
    if (drivenHere && salon < 0 && !leaving && seatTable < 0 && !blackjack.active) BL.visitSpot.note("poker", "", drivenHere);
    // Which remote each chair is honoured for, before the pool poses them by it.
    presenceInput.zone = BL.net.state.zone; presenceInput.live = !!session.live; presenceInput.heroId = HERO; presenceInput.followed = session.live ? session.live.table : -1;
    BL.pokerPresence.resolve(presenceInput, owner);
    headDt = dt; remotes.update(dt); blackjack.figures();showRollers(dt);
    // A remote the pool draws no body for (its cap, the visitor's own Ooga, any other it hides) holds no chair: that
    // seat keeps its stand-in and face. `posed` never hides a chair's owner, so this settles the same way every frame.
    for (let k = 0; k < owner.length; k++) { const r = owner[k]; if (r) { const b = remotes.body(r.id); if (!b || !b.root.visible) owner[k] = null; } }
    // After the pool, so a newly seated remote's body is there for its face: a table whose chairs changed hands (or
    // whose seated remote changed Ooga) rebuilds its figures, and the panel follows once.
    let rehoused = false;
    for (let i = 0; i < TABLE_N; i++) {
      let changed = false;
      for (let k = i * 9; k < i * 9 + 9; k++) {
        const rec = owner[k], body = rec ? rec.body : null;
        // The chair's tell is dropped first, while `emoteBy` still names the remote leaving, so a turned arm is put back
        // before the rebuild below resets the chair.
        if (noteSeat(k)) changed = true;
        if (arriving[k] && (rec || performance.now() / 1000 > arriving[k])) { arriving[k] = 0; changed = true; }
        if (rec !== lastOwner[k] || body !== lastBody[k]) { changed = true; lastOwner[k] = rec; lastBody[k] = body; dropTell(k); }
      }
      if (changed) { seatFigures(i); rehoused = true; }
    }
    if (rehoused) updatePanel();
    // Emotes: a chair that changed hands or emptied (the visitor's own once they stand) drops its emote and gesture; the
    // rest count down, a gesture ending the frame after it was posed at its end. The selected table's seats show what is
    // left, at a seat the panel shows as occupied, written only when a seat's emote changes.
    for (let k = 0; k < CHAIRS; k++) {
      const by = seated && k === heroChair ? avatar : owner[k];
      if (emoteBy[k] !== by) { dropEmote(k); dropTell(k); emoteBy[k] = by; }
      if (emoteTime[k] > 0 && (emoteTime[k] -= dt) <= 0) { emoteTime[k] = 0; emoteEmoji[k] = ""; }
      if (gestureKind[k]) { if (gestureT[k] >= 1) gestureKind[k] = 0; else gestureT[k] += dt / BL.pokerEmotes.GESTURE_TIME; }
    }
    for (let i = 0; i < 9; i++) {
      const k = selected * 9 + i, want = emoteTime[k] > 0 && snapshots[selected]?.seats[i] ? k : -1, count = want < 0 ? 0 : emoteCount[k];
      if (want !== shownChair[i] || count !== shownCount[i]) { shownChair[i] = want; shownCount[i] = count; panel.showEmote(i, want < 0 ? "" : emoteEmoji[k]); }
    }
    panel.setEmoteAvailable(!!people.player);
    const atScope = !!drivenHere && nearScope();
    if (atScope && !byScope && !telescope.active) hud.toast("Telescope · tap the brass tube or use Act to look through it.");
    byScope = atScope;
    footsteps.update(drivenHere);
    // The room is heard from the Ooga driven here, else the visitor's own, facing the view's way on the floor; a view
    // straight down keeps the last facing.
    const heard = (drivenHere || avatar).root.position, lx = camera.target.x - camera.position.x, lz = camera.target.z - camera.position.z, fl = Math.hypot(lx, lz);
    EAR.x = heard.x; EAR.z = heard.z;
    if (fl > 1e-4) { EAR.fx = lx / fl; EAR.fz = lz / fl; }
    engineBlockAge += dt;
    room.hall.clock.update(dt, elapsed, BL.chain.snapshot, now, camera.position, onDenBlock);
    const blockAge = Math.max(0, now - blockLightStart);
    room.hall.blockRibbon(blockAge < RIBBON_MS ? blockAge / RIBBON_MS : -1, calm);
    // The chapel's sound comes up along the bridge (0.6 of it by the landing) and whole across the doorway; the hall's
    // reaches into the nave through the open door, by the distance from it.
    const heardZone=C.zoneAt(heard.x,heard.z), along=C.progress(heard.z);
    const chapel=heardZone===C.ZONE.CHAPEL ? .6+.4*clamp((C.FRONT_Z-heard.z)/2,0,1) :
      heardZone===C.ZONE.BRIDGE || heardZone===C.ZONE.ISLAND ? .6*along*along*(3-2*along) : 0;
    const doorPass = salon===0 ? .45*doorSlide*clamp(1-Math.hypot(heard.x-C.X,heard.z-C.FRONT_Z)/14,0,1) : 1;
    audio.update(dt, EAR, elapsed, engineBlockAge, chapel, doorPass);
    if(tubeFx){
      tubeFx=false;
      const r=BL.pokerSalons.ROOMS[1],t=BL.pokerSalons.TUBE,x=r.x+t.x,z=r.z+t.z;
      for(let i=0;i<10;i++){const a=i*Math.PI/5,c=Math.cos(a),s=Math.sin(a);fx.puff(x+.5*c,r.y+.08,z+.5*s,.9*c,.6,.9*s,.9);}
      audio.cue("tube",x,z);
    }
    audio.wingbeats(salon===0?salons.heirlooms.hummingbird:null,currentSalon(),heard.y+1.1);
    // A new track of the lounge playlist names itself for NOW_SHOWN seconds (the string built only on a change).
    const playing = audio.nowPlaying;
    if (playing !== shownTrack) { shownTrack = playing; if (playing) { panel.nowPlaying(`♪ "${playing.title}" · ${playing.by}`); nowTime = NOW_SHOWN; } }
    if (nowTime > 0 && (nowTime -= dt) <= 0) panel.nowPlaying(null);
    crowdBodies.length = 0;
    if (avatar.root.visible) { ownBody.x = avatar.root.position.x; ownBody.z = avatar.root.position.z; ownBody.radius = avatar.bodyRadius; crowdBodies.push(ownBody); }
    const remoteBodies = remotes.actors();
    for (let i = 0; i < remoteBodies.length; i++) crowdBodies.push(remoteBodies[i]);
    crowd.update(dt, elapsed, camera, compactFloor.matches);
    // The gaming tables after the crowd, so their cues reach guests already posed this frame and their staff and dice
    // are drawn where this frame leaves them.
    room.games.update(dt, camera, gameCtx);
    room.cashier.update(dt, avatar ? avatar.root.position.x : NaN, avatar ? avatar.root.position.z : NaN);
    if (cashAsked) stepCashier();
    if (room.root.visible) smokeSeats(elapsed);
    crowdTimer += dt;
    if (crowdTimer >= 1) { crowdTimer = 0; crowd.setCap(crowdCap()); crowd.makeRoom(playersHere(), camera); }
    mirror.phase.update(dt, elapsed); mirror.body.update(dt); mirror.body.time = mirror.phase.ripples.time;
    const inExit = !promenade && !liftRide && salon<0 && avatar.root.position.y-avatar.baseY<1 && pilot.player && (seatTable < 0 || pendingStand) && Math.abs(avatar.root.position.x) < BL.bifrostModels.WINDOW.halfW
      && avatar.root.position.z + avatar.bodyRadius > BL.pokerModels.EXIT_Z;
    if (!inExit) exitHeld = false; else if (!leaving && !exitHeld) leaveFloor();
    // Every table's light fits the lowest renderer tier; selected table goes first.
    const near = selected, lights = renderOpts.lights;
    if (room.root.visible) {
      terraceScope.updateService(elapsed,calm,salon<0?pilot.player:null,fx,engineBlockAge);
      room.updateInstruments(elapsed,calm,BL.chain.snapshot);
      room.statues.update(elapsed,calm);
    }
    const jubilee = room.hall.halving.update(dt,elapsed,calm,BL.chain.snapshot,now);
    blockLight.update(now, elapsed, calm, compactFloor.matches, salon, camera, panel.focused ? selected : -1);
    for (let slot = 0; slot < TABLE_N; slot++) {
      const i = (near + slot) % TABLE_N, p = BL.pokerModels.TABLES[i], o = slot * 8;
      const ease = blockLight.tables[i];
      lights[o] = p.x; lights[o + 1] = theme.tableY; lights[o + 2] = p.z; lights[o + 3] = theme.tableRange;
      lights[o + 4] = theme.tableLight[0] + 0.85 * ease + .61 * jubilee;
      lights[o + 5] = theme.tableLight[1] - 0.14 * ease + .27 * jubilee; lights[o + 6] = theme.tableLight[2] - 0.2 * ease;
      const v = room.tables[i];
      const moving = BL.pokerModels.stepChairs(v, dt);
      if (moving) followChairs(i, moving);
      // Far tables' cards stand taller, so their print layers keep apart in the depth buffer (poker-models.js).
      BL.pokerModels.riseCards(v, BL.pokerModels.cardRise(Math.hypot(p.x - camera.position.x, camera.position.y - BL.pokerModels.FELT_Y, p.z - camera.position.z), camera.near));
      // The table signs clear the overhead view with the fixtures.
      v.label.visible = room.fixtures.visible;
      // The dealer's deck, cards and hands; past FAR_DEAL its hands rest. It shuffles on while a hand is awaited and
      // looks at the seat whose turn it is.
      // Sat down at a table waiting for its game (its rules still to choose, or fewer than two players), the dealer spreads
      // the deck in its arch and the felt's chips are put away until the game starts.
      v.deal.spread(spreadAt(i)); if (chips) chips.tables[i].holder.visible = !v.deal.spreading;
      v.deal.expect(awaitsDeal(i)); v.deal.look(i === played || !localTable(i) ? snapshots[i] ? snapshots[i].turn : -1 : lookRound(i, elapsed));
      const distance2 = (p.x - camera.position.x) ** 2 + (p.z - camera.position.z) ** 2;
      const focused = seatTable === i || selected === i && (panel.focused || watching);
      const step = dealerStep(i, dt, elapsed, distance2, focused);
      if (step) v.deal.update(step, !focused && distance2 > FAR_DEAL * FAR_DEAL);
      // A card landing puts its seat's pair back as dealt (flat), after this frame's peeks were bent: bent again now, so
      // a card already lifted never shows flat for a frame as the other lands.
      for (let j = 0; j < 9; j++) { const k = i * 9 + j; if (lifted[k]) liftCards(i, j, liftE[k * 2], liftE[k * 2 + 1]); }
    }
    // On the waterfront, use the four far-side poker lamp slots for the blackjack pendants.
    if (camera.position.x < -21 && salon < 0) {
      const row = BL.pokerModels.BLACKJACK, count = TABLE_N / 2;
      const first = Math.max(0, Math.min(row.length - count, Math.round((row[0].z - camera.position.z) / (row[0].z - row[1].z) - (count - 1) / 2)));
      for (let slot = 0; slot < TABLE_N; slot++) {
        const i = (near + slot) % TABLE_N;
        if (i % 2) {
          const p = row[first + (i >> 1)], o = slot * 8;
          lights[o] = p.x; lights[o + 2] = p.z;
        }
      }
    }
    if (seated && heroChair >= 0) seatHero();
    for (let i = 0; i < 3; i++) {
      const o = (BL.pokerModels.CHANDELIER_SLOT + i) * 8, ease = blockLight.fixtures[i];
      lights[o] = 0; lights[o + 1] = BL.pokerModels.CHANDELIER_LIGHT_Y; lights[o + 2] = (i - 1) * 24; lights[o + 3] = theme.roomRange + 18 * ease;
      lights[o + 4] = theme.roomLight[0] + (3.8 - theme.roomLight[0]) * ease;
      lights[o + 5] = theme.roomLight[1] + (1.38 - theme.roomLight[1]) * ease;
      lights[o + 6] = theme.roomLight[2] + (0.18 - theme.roomLight[2]) * ease;
    }
    // Out on the crossing the fog decides what stands: the hall until the fog has closed, the chapel once it has (see
    // `stepVeil`). The walkway and the terrace stay out in the night with the bridge. A tier step-down rebuilds the bank
    // for the new tier.
    if (renderer.quality !== bankTier) buildBank();
    stepVeil(elapsed); salons.chapelView(camera.position); biasWalker();
    terraceScope.root.visible=salon!==1;
    const inLowerCore=salon<0 && avatar.root.position.y-avatar.baseY< -2.3;
    basement.visible=inLowerCore;
    if(inLowerCore)suiteVisit.update(avatar.root.position.x,avatar.root.position.y-avatar.baseY,avatar.root.position.z);
    treasury.root.visible=salon!==1 && (!inLowerCore || camera.position.z< -30);
    treasury.furnishings.visible=!inLowerCore && camera.position.z< -12 && camera.position.y<14.6;
    salons.showStaff(!hallHidden && !inLowerCore && salon!==1 &&
      (camera.position.z< -6 || !!rollerState?.trip));
    // The thick ice occludes deck furniture from the treasury. Moving bodies remain
    // separate, so a passing visitor can still be seen through the slab.
    const elevated=camera.position.y>14.55 || upperView();
    salons.roofShown(!hallHidden && salon!==1 && !inLowerCore && (elevated ||
      camera.position.z< -34 && !inTreasury()));
    for(const guard of salons.guards)guard.root.visible=salons.high.deck.visible || inTreasury() && !inLowerCore;
    if(stationActive>=0 && nearbyStation()!==stationActive){
      treasury.started[stationActive]=0;stationActive=-1;
    }
    const exhibitNow=BL.net.serverNow(),duration=BL.pokerTreasuryLayout.duration;
    for(let i=0;i<treasury.started.length;i++){
      const n=treasury.moving[i],start=treasury.started[i];
      if(!start && !n.rotation.z && !n.rotation.y)continue;
      const remaining=Math.max(0,Math.min(duration,start+duration-exhibitNow))/1000;
      if(!remaining)treasury.started[i]=0;
      if(i===4)n.rotation.y=-Math.sin(remaining*Math.PI/2)*.32;
      else n.rotation.z=.32*Math.sin(remaining*Math.PI*4);
    }
    if (room.floor.gloss) room.floor.gloss.visible = salon < 0 || salon === 2;
    // (and from the chapel while its doors stand open, out over the water)
    room.hall.aquarium.root.visible = salon < 0 || salon === 2 || salon === 0 && doorSlide > 0;
    // Sample the hall's moving shadows at 20 Hz on phones; the visible figures still move every frame.
    renderOpts.shadowSample = compactFloor.matches && salon < 0 && room.root.visible ? Math.floor(elapsed * 20) : undefined;
    room.hall.iceChain.update(dt,calm,sealNote);
    room.hall.update(dt, elapsed, calm, room.root.visible);
    salons.iceExhibit.update(room.hall.iceChain.headers[0]);
    cosmos.update(dt, elapsed, renderOpts);
    if (snow) { snow.node.visible = cosmos.root.visible; if (snow.node.visible) snow.update(elapsed); }
    hud.updateBoard(elapsed);
    renderOpts.lightCount = renderer.kind === "webgl2" && renderer.quality === "high" ? highLightCount : hallLightCount;
    if (salon >= 0) {
      const r = currentSalon(), ice = salon === 1;
      if (ice) salons.glyph.rotation.y = (salons.glyph.rotation.y + dt * 0.6) % (Math.PI * 2);
      // The coin's bolts flicker within reach; paying, the coin's glow rises and its bolts burn.
      if (bolt >= 0) stepBolt(dt);
      else { const f = salons.frozen, lit = ice && nearCoin(); f.bolts.visible = lit; if (lit) f.bolts.glow = calm ? 1 : Math.max(0, 0.7 + 6 * BL.blaze.flare(elapsed, 2.1)); }
      for (let k = 0; k < 2; k++) {
        const off = k * 8;
        lights[off] = r.x + (k ? 3 : -3); lights[off + 1] = r.y + 2.8; lights[off + 2] = r.z + (k ? 1 : -2);
        lights[off + 3] = 9; lights[off + 4] = ice ? 0.7 : 1.55; lights[off + 5] = ice ? 1.15 : 1.08; lights[off + 6] = ice ? 1.65 : 0.67;
      }
    }
    // The bar's opal counter lamp lights the jacket, shaker and garnish up close.
    if(salon<0 && Math.hypot(camera.position.x-BL.pokerTerrace.serviceX,camera.position.z+35)<8) {
      lights[0]=BL.pokerTerrace.serviceX-.6; lights[1]=2.45; lights[2]=-34.0; lights[3]=4.5;
      lights[4]=2.12; lights[5]=1.65; lights[6]=1.16;
    }
    if (photo.active) {
      const b=BL.pokerClub.booth;
      lights[0]=b.x-.9; lights[1]=2.55; lights[2]=b.z+2.65; lights[3]=5.6;
      lights[4]=2.7; lights[5]=2.18; lights[6]=1.68;
    }
    if (salon === 2) {
      for(let k=0;k<8;k++){
        const o=k*8,q=BL.highRollers.places[k];
        lights[o]=q.x;lights[o+1]=18.35;lights[o+2]=q.z;
        lights[o+3]=10;lights[o+4]=2.46;lights[o+5]=1.78;lights[o+6]=1.02;
      }
      renderOpts.ambientFloor=Math.max(renderOpts.ambientFloor,.47);
      renderOpts.lightCount=8;
    }
    if(inLowerCore && avatar.root.position.y-avatar.baseY< -5.3){
      const lamps=BL.pokerBasement.lighting(avatar.root.position.y-avatar.baseY);
      lights.set(lamps);renderOpts.lightCount=lamps.length/8;
      renderOpts.ambientFloor=Math.max(renderOpts.ambientFloor,.35);
    }
    renderOpts.characterProjection=salon===0?salons.projector:null;
    // The veil's light set: the hall's until the fog has closed, none in the thickest fog, then the chapel's, which holds
    // on the island and inside alike; the chapel's fill eases in over the last 2 m before the sill and the first 2 m inside.
    const at=avatar.root.position;
    const lit=veil.set===2;
    if(lit!==chapelLit){chapelLit=lit;if(!lit)installHallLamps();}
    const fillK=crossing===C.ZONE.CHAPEL ? .5+.5*clamp((C.FRONT_Z-at.z)/2,0,1) :
      crossing===C.ZONE.ISLAND ? .5*clamp(1-Math.hypot(at.x-C.X,at.z-C.FRONT_Z)/2,0,1) : 0;
    applyFill(fillK);
    fogFill(fillK);
    // The desert's bounced light comes up with the clearing mist and falls away at the chapel sill.
    if(chapelLit){
      const gardenLight=(1-veil.sky)*(1-fillK);
      renderOpts.ambientFloor+=(.78-renderOpts.ambientFloor)*gardenLight;
      renderOpts.directStrength+=(.48-renderOpts.directStrength)*gardenLight;
    }
    if(fillK>0){
      const ambient=renderer.kind==="canvas2d"?.28:.18;
      renderOpts.ambientFloor+=(ambient-renderOpts.ambientFloor)*fillK;renderOpts.directStrength+=(.07-renderOpts.directStrength)*fillK;
    }
    if (chapelLit) {
      hearthLight(lights,0,hearthPulse,1);
      lights.set(salons.windowLights,8);
      const off=8+salons.windowLights.length,r=BL.pokerSalons.ROOMS[0];
      lights[off]=r.x-.32;lights[off+1]=r.y+2*(BL.pokerHearth.emblemY-.36);lights[off+2]=r.z-r.d/2+3.28;
      lights[off+3]=5.2;lights[off+4]=.94+hearthPulse;lights[off+5]=.36+hearthPulse*.58;
      lights[off+6]=.10+hearthPulse*.18;lights[off+7]=0;
      // The white flame in the floor casts a small pool of light on passing feet.
      const flame=off+8;
      lights[flame]=r.x;lights[flame+1]=r.y+.22;lights[flame+2]=r.z;lights[flame+3]=2.6;
      lights[flame+4]=lights[flame+5]=lights[flame+6]=.32;lights[flame+7]=0;
      lights.set(salons.heirlooms.hollowLights,flame+8);
      renderOpts.lightCount=(flame+8+salons.heirlooms.hollowLights.length)/8;
    }
    if (veil.set === 1) renderOpts.lightCount = 0;
    if (salon < 0 && !inLowerCore && camera.position.x > 17 && Math.abs(camera.position.z) < 11) {
      // Borrow the two far-end table lamps for the brass lanterns while looking out from this bay.
      const fade = clamp((camera.position.x - 17) / 5, 0, 1) * clamp((11 - Math.abs(camera.position.z)) / 4, 0, 1);
      // The west bank's first and last tables, across the room from the bay.
      for (let slot = 0; slot < TABLE_N; slot++) {
        const i = (near + slot) % TABLE_N;
        if (i !== 0 && i !== TABLE_N - 2) continue;
        const off = slot * 8, s = i === 0 ? 1 : -1;
        lights[off] += (28 - lights[off]) * fade; lights[off+1] += (1.7 - lights[off+1]) * fade;
        lights[off+2] += (s * 4.9 - lights[off+2]) * fade; lights[off+3] += (7.4 - lights[off+3]) * fade;
        lights[off+4] += (1.85 - lights[off+4]) * fade; lights[off+5] += (1.12 - lights[off+5]) * fade;
        lights[off+6] += (.65 - lights[off+6]) * fade;
      }
    }
    // The colonnade's candles flicker, each on its own beat.
    for (let i = 0; i < room.glazing.flames.length; i++) room.glazing.flames[i].glow = 0.84 + BL.blaze.flare(elapsed, i * 2.3) * 1.3;
    if (!session.paused) {
      timer += dt;
      // A table of computer opponents alone counts down from waiting too; a table the visitor's Ooga is walking to for
      // Ask Ooga To Move holds its next hand until the guest is lifted.
      // So does the one the visitor sits at in 3D, whose HUD has no Deal button.
      // The next hand's countdown runs through the dealer's collect and shuffle, which it was set long enough for (a
      // hand ending sets it to at least `restTime`); the deal itself still waits for the dealer to be ready.
      // Only the table in play (`playedTable`) is played for real; the rest stand as they are, their hands out.
      played = playedTable();
      // A table coming into play, or going out of it, makes its bots' decisions afresh: its clock stood still meanwhile,
      // so a new turn can carry an old one's deadline (`botThink` knows a turn by it).
      if (played !== lastPlayed) { forgetPlans(played); forgetPlans(lastPlayed); lastPlayed = played; }
      for (let i = 0; i < TABLE_N; i++) if (i === played && localTable(i) && session.autoDeal[i] && (snapshots[i].result || dealsWaiting(i) && snapshots[i].phase === "waiting") && !(carry.phase === WALK && carry.table === i)) nextHand[i] = Math.max(0, nextHand[i] - dt);
      // The table clock: a turn past its time bank checks or folds; then each bot on turn thinks, then acts.
      session.clock += dt;
      if (played >= 0 && localTable(played)) session.clocks[played] += dt;
      // Hear the deadline before tick advances to the next player (including the seated 3D HUD).
      if ((panel.focused || seatTable === selected) && localTable(selected)) panel.clock(snapshots[selected].clock, clockNow(selected), seatTable === selected && !pendingStand, false);
      let moved = false;
      for (let i = 0; i < TABLE_N; i++) {
        if (i !== played || !localTable(i)) continue;
        const t = session.tables[i], clockNow = session.clocks[i];
        // The first turn's clock of each street starts once the dealer has its cards down (the hole cards, the flop, the
        // turn, the river), not as they are dealt: restamped when the deal ends with nobody yet acted on the street (the rules'
        // `restamp` refuses once anyone has).
        // (a game's draw for the button, its hold, collect and shuffle included, is dealing too: hole cards still to come)
        const dealing = room.tables[i].deal.stage === 2 || room.tables[i].deal.dealing, s = snapshots[i];
        if (holeDealing[i] && !dealing && s && s.turn >= 0 && t.restamp(clockNow)) { syncTable(i); moved = true; }
        holeDealing[i] = dealing ? 1 : 0;
        // (and no clock runs out while the dealer still deals: the turn is restamped once the cards are down)
        try { if (!dealing && t.tick(clockNow)) { syncTable(i); moved = true; } } catch (error) { session.autoDeal[i] = false; panel.notice(error.message); }
        if (botThink(i, clockNow)) moved = true;
      }
      if (moved) updatePanel();
    }
    // The visitor's pre-action: void it when the hand, the street or (for Check and Call Any) the bet moved on, else
    // take it the moment the turn comes.
    if (preAction) {
      const s = seatTable >= 0 && !pendingStand ? snapshots[seatTable] : null, take = s ? BL.pokerHud.preDecision(preAction, s) : "void";
      if (take === "void") { preAction = null; updatePanel(); }
      // (and only once the dealer has the cards down: a turn come during the deal waits for it)
      else if (take !== "keep" && !session.paused && !(session.live && session.live.busy) && !room.tables[seatTable].deal.dealing) { const amount = preAction.amount; preAction = null; action(take, take === "raise" ? amount : undefined, s.version); }
    }
    if (timer >= 0.8) {
      timer %= 0.8;
      let changed = false;
      for (let i = 0; i < TABLE_N; i++) {
        if (!localTable(i)) continue;
        // (a table out of play deals and acts on nothing, but is still drawn as it stands when something changes it)
        // One between hands, once its dealer has shown the last, is given a hand under way, so it still looks played.
        if (i !== played) {
          const t = session.tables[i];
          if (!t.playing && session.autoDeal[i] && dealReady(i) && !room.tables[i].deal.beforeResult) warmTableHand(i);
          if (t.version !== room.tables[i].version) { syncTable(i); changed = true; }
          continue;
        }
        const t = session.tables[i], s = snapshots[i], player = s.seats[s.turn];
        try {
          // (a hand is dealt only once the dealer has the whole deck back and shuffled)
          if ((s.result || dealsWaiting(i) && s.phase === "waiting") && session.autoDeal[i] && nextHand[i] === 0 && room.tables[i].deal.ready) {
            // (the visitor out of chips is dealt no cards until they refill: the computer opponents play on without them,
            // and a refill asked for meanwhile comes now, so the visitor is dealt in)
            if (session.rules[i] && session.rules[i].awaiting) nextHand[i] = 5;
            else {
              const r = session.rules[i];
              if (session.refillNext[i]) { session.refillNext[i] = 0; topUp(t, r); }
              if (r && r.dirty) applyPractice(i, false);
              else if (r) { for (const p of t.snapshot().seats) if (p && p.bot && p.stack === 0) t.refill(p.id, r.stack); }
              else BL.pokerCarry.refillBots(t);
              if (t.snapshot().seats.filter(p => p && p.stack > 0 && p.state !== "sittingOut").length >= 2) t.start();
              // Too few at a table of computer opponents (a guest asked to move): it waits for players, dealing on.
              else if (dealsWaiting(i)) nextHand[i] = 5;
              else session.autoDeal[i] = false;
            }
            changed = true;
          } else if (i === seatTable && pendingStand && player?.id === HERO) { const l = t.snapshot(HERO).legal; if (l) t.act(HERO, l.check ? "check" : "fold"); }
        } catch (error) { session.autoDeal[i] = false; panel.notice(error.message); }
        if (i === seatTable && pendingStand && !t.playing) { cashOut(t); seatTable = -1; pendingStand = false; }
        // A seat saved by Quick seat while every table was mid-hand: taken the moment this table's hand ends.
        if (i === quickWait && !t.playing && seatTable < 0) { quickWait = -1; selected = i; action("quick"); }
        if (t.version !== room.tables[i].version) { syncTable(i); changed = true; }
      }
      if (changed) updatePanel();
    }
    // Tells: a live table that went down forgets its own; a paused practice game holds every tell where it stands.
    if (session.live && session.live.connection !== "live") { if (tellsOn) { tellsOn = false; for (let i = 0; i < TABLE_N; i++) forgetTable(i); } }
    else if (session.live || !session.paused) { tellsOn = true; for (let i = 0; i < TABLE_N; i++) stepTells(i, dt); }
    chips.update(dt);
    for (let i = 0; i < TABLE_N; i++) poseSorters(i);
    stepShuffle(dt);
    stepButtons(dt); stepAllIns(dt); stepPlaques();
    const seconds = session.live && !localTable(selected) ? session.live.deadline === null ? -1 : Math.max(0, Math.ceil((session.live.deadline - BL.net.serverNow()) / 1000)) : Math.ceil(nextHand[selected]);
    // The hand as presented moves on with the dealer: another board card landed, or the result shown.
    if (stageOf(selected) !== shownStage) updatePanel();
    // The table sounds (poker-hud.js, while Table sounds is checked): what the dealer and the chips of the table the
    // visitor sits at or looks at did since the last frame. A table first heard is taken as it stands.
    const soundAt = panel.focused || seatedUi.shown ? selected : -1;
    if (soundAt >= 0) {
      const dl = room.tables[soundAt].deal, landed = chips.tables[soundAt].landed;
      if (soundAt !== soundTable) { soundTable = soundAt; soundRiffles = dl.riffles; soundCards = dl.cards; soundChips = landed; }
      if (dl.riffles !== soundRiffles) { panel.tableSound("riffle", dl.riffles - soundRiffles); soundRiffles = dl.riffles; }
      if (dl.cards !== soundCards) { panel.tableSound("card", dl.cards - soundCards); soundCards = dl.cards; }
      if (landed !== soundChips) { panel.tableSound("chip", landed - soundChips); soundChips = landed; }
    } else soundTable = -1;
    // Auto top up, and Auto refill once out of chips: as the hand's result shows (or between hands), once a hand.
    if ((panel.autoRefill || panel.autoTopUp && panel.topTo) && !session.live?.looking && seatTable >= 0 && seatTable === selected && !pendingStand && !session.paused && !(session.live && (session.live.busy || session.live.connection !== "live"))) {
      const s = presented(seatTable), me = s && s.seats.find(p => p?.id === HERO);
      if (me && (me.stack === 0 || panel.autoTopUp && panel.topTo) && (s.result || s.phase === "waiting") && refilledFor !== s.hand) {
        refilledFor = s.hand;
        action("refill");
      }
    }
    if (shownCountdown !== seconds) { shownCountdown = seconds; panel.countdown(seconds, session.autoDeal[selected]); }
    if ((panel.focused || seatTable === selected) && !localTable(selected)) panel.clock(snapshots[selected].clock, clockNow(), seatTable === selected && !pendingStand, false);
    else if (session.paused && !session.live && (panel.focused || seatTable === selected)) panel.clock(snapshots[selected].clock, clockNow(), seatTable === selected && !pendingStand, true);
    showTablePrompt(nearbyTable());
    warmTable();
    tableVoice();
    // (a chair the server has put them down for is waited for as long as the hand takes)
    if (claim >= 0 && claimSent && session.live?.connected && session.live.asked) claimAt = performance.now() / 1000;
    if (claim >= 0 && performance.now() / 1000 - claimAt > CLAIM_WAIT) { placeInAisle(); setView(false); hud.toast(session.live?.connected ? "The table didn't seat you. Try again." : "Couldn't reach the table. Try again."); }
    const act=loungeAct();
    if(act||actPrompt)showLoungeAct(act);
    S.stepTweens(dt); fx.update(dt, elapsed);
  };
  // The director abandoned a switch `go` had accepted (its scene could not be prepared) and has said so once: the
  // visitor stays here. The bolt puts the coin and card back as its own failure does, without a second toast, and lets
  // go of the Ooga it named for the Factory; a refused walk out through the mirror waits for the Ooga to step back.
  const stay = () => {
    const was = departing;
    departing = null; leaving = false;
    if (was === "bolt") { world.pilot = null; if (salon === 1) { bolt = -1; salons.frozen.coin.glow = 1; htlcHud.openPay(); } }
    else if (was === "floor") exitHeld = true;
  };
  // Over the middle of a live table waiting on its host's settings (`awaitingAt`): who the table waits on, or to the host
  // that it waits on them. The text and its width are made only when what it says changes.
  let startingKey = "", startingText = "", startingW = 0;
  const STARTING_FONT = "600 15px system-ui, sans-serif";
  const drawStarting = (c, project) => {
    const live = session.live;
    if (salon >= 0 || !awaitingAt(selected) || live && localTable(selected) || !snapshots[selected]) return;
    // (at a practice table the visitor is always its host)
    const host = !live || live.host, k = live ? live.setup.hostSeat : -1, p = Number.isInteger(k) && k >= 0 ? snapshots[selected].seats[k] : null;
    const key = host ? "\u0001" : p ? p.name : "";
    const T = BL.pokerModels.TABLES[selected], at = project(T.x, BL.pokerModels.FELT_Y + 0.6, T.z);
    if (!at) return;
    c.save();
    c.font = STARTING_FONT;
    if (key !== startingKey || !startingText) {
      startingKey = key;
      startingText = host ? "Choose the game settings to deal" : (p ? p.name : "The host") + " is starting a game";
      startingW = Math.ceil(c.measureText(startingText).width) + 28;
    }
    const x = Math.round(at.x - startingW / 2), y = Math.round(at.y - 17);
    c.fillStyle = "rgba(20,40,32,0.84)"; c.fillRect(x, y, startingW, 34);
    c.strokeStyle = "rgba(244,221,162,0.7)"; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, startingW - 1, 33);
    c.fillStyle = "#f4dda2"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(startingText, Math.round(at.x), y + 17);
    c.restore();
  };
  const extra = (c, project) => { remotes.drawNames(c, project); if (seatedUi) seatedUi.draw(c, project); drawStarting(c, project); drawNotes(c, project); if (bolt >= 0 && !calm) drawStreaks(c, project); };
  const onKey = e => {
    if (blackjack?.active) return blackjack.key(e);
    if (blackjack?.nearby >= 0 && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && ["y","v"].includes(e.key.toLowerCase())) {
      e.preventDefault(); return blackjack.approach(e.key.toLowerCase() === "y");
    }
    if (offeredChair >= 0 && e.key.toLowerCase() === "y" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); action("sit-chair"); return true; }
    if (offeredTable >= 0 && e.key.toLowerCase() === "v" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); watch(offeredTable); return true; }
    // Seated: Escape asks to stand (an open emote menu first), in 3D the arrows look round, and the HUD takes its keys.
    if (seatedUi && seatedUi.shown && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (BL.controls.matches(e, "escape")) { if (!seatedUi.closeEmotes()) panel.requestWalk(); return true; }
      const look = !in3d() ? 0 : e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? 2 : e.key === "ArrowUp" ? 3 : e.key === "ArrowDown" ? 4 : e.key === "Home" ? 5 : 0;
      if (look) { e.preventDefault(); if (look === 5) { seatYaw = 0; seatPitch = seatView === "first" ? -0.32 : 0; } else if (look < 3) seatYaw = clamp(seatYaw + (look === 1 ? -0.12 : 0.12), -2.4, 2.4); else seatPitch = clamp(seatPitch + (look === 3 ? 0.08 : -0.08), -0.95, 0.52); return true; }
      if (seatedUi.key(e)) { e.preventDefault(); return true; }
    }
    if(liftRide || tubeRise>0 || bolt>=0 || htlcHud.shown)return true; if(salons?.heirlooms?.modal)return true; if(photo.active){if(e.key==="Escape")photo.close();return true;} if (telescope.active) { if (e.key === "Escape") telescope.close(); return true; } if (BL.controls.matches(e,"jetpack") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && toggleTerracePack()) {e.preventDefault();return true;} if (BL.controls.matches(e, "view") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && modeAction("mode-toggle")) { e.preventDefault(); return true; } if (BL.controls.matches(e, "escape")) { if (panel.closeEmoteMenu()) return true; if (carry.phase >= LIFT) { if (carry.npc) putDown(); return true; } if (carry.phase === WALK) { dropRequest(); return true; } if (panel.focused) panel.requestWalk(); else if (seatTable >= 0 && !pendingStand) action("stand"); else if (!pilot.escape()) { e.preventDefault(); askLeave(); } return true; } if (BL.controls.matches(e, "resetView") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) return pilot.resetCamera(); return false; };
  const leave = () => {
    blackjack.dispose(); blackjack = null;
    for (const t of room.blackjack) t.agent.dispose();
    visit++; pendingLive?.dispose(); pendingLive = null;
    abortCarry(); panel.nowPlaying(null);
    document.getElementById("chips-hud").hidden = true; chipRest = -1; chipShown = "";
    session.selected = selected; session.pendingStand = pendingStand;
    if (session.live) session.live.dispose();
    BL.net.setPokerVoice(null); BL.voice.overhearTable(false);
    world.pilot = pilot.player ? pilot.player.traits.name : null;
    unsubscribeAccount(); unsubscribeAccount = null; unsubscribeReactions(); unsubscribeReactions = null; BL.net.setBody(null);
    for (const t of room.tables) { t.agent.dispose(); t.deal.dispose(); }
    chips.dispose(); chips = sortPosed = null;
    shuffle = shuffleBy = null; shuffleMine = shuffleOn = false; roomCanvas.removeEventListener("pointerdown", onShufflePress);
    room.games.dispose(); room.cashier.dispose(); cashAsked = 0; gameCtx.crowd = gameCtx.cue = null; gameCtx = null;
    market.dispose();market=null;weather=null;
    unlistenBlock(); unlistenBlock = null; blockLight = compactFloor = coarsePointer = null;
    motionPreference.removeEventListener("change",motionChanged);
    htlcHud.dispose(); htlcHud = null; factoryReady.reset(); factoryReady = null; bolt = -1; departing = null; exitHeld = false;
    finishBridgePose();salons.dispose();
    biasWalker(true);
    fogBank.dispose(); fogBank = crossingBridge = null; bankTier = ""; chapelForced = null; chapelShown = false; delete renderOpts.fogVeil; delete renderOpts.pictureFog;
    // The hall's own haze back (none on Canvas 2D), as the next visit's enter starts from it.
    Themes.light(renderOpts, renderer.kind);
    if(room.floor.gloss?.parent===hallSide)S.removeChild(hallSide,room.floor.gloss);
    hud.closeBoard(); room.hall.dispose(); room.statues.dispose(); room.floor.dispose(); cosmos.dispose();
    BL.pokerModels.setLite(false);
    remotes.dispose(); remotes = null; footsteps.dispose(); footsteps = null;
    crowd.dispose(); crowd = null; crowdBodies.length = 0; renderer = null;
    for (const r of seatSmokes) r.dispose(); seatSmokes = null; seatSmoked.fill(null);
    // After the crowd, so no footfall reaches a closed context.
    audio.dispose(); audio = null; cheers = false;
    unlistenRollers();unlistenRollers=null;rollerState=null;
    suiteVisit.dispose();suiteVisit=null;
    unlistenExhibits();unlistenExhibits=null;treasury=null;stationActive=-1;
    photo.dispose();photo=null;basement=terraceScope=updateWall=shownWins=null;
    telescope.dispose(); telescope = null; byScope = false;
    roomLeave.removeEventListener("close", roomLeaveClosed); roomLeave.removeEventListener("click", onRoomLeave);
    if (roomLeave.open) roomLeave.close();
    roomLeave = roomFocus = roomCanvas = null;
    chipsBoard.dispose(); den.dispose(); chipsBoard = den = null;
    people.dispose(); fx.dispose(); pilot.dispose();
    for (const n of targets) input.remove(n); targets.length = 0;
    mirror.phase.dispose(); mirror.body.dispose(); mirror.glass.mirrorRipples = null;
    seatedUi.dispose(); seatedUi = null; panel.dispose(); hud.dispose();
    while (root.children.length) S.removeChild(root, root.children[root.children.length - 1]);
    const count = input.targetCount; input.dispose();
    document.body.removeAttribute("data-poker-seated");
    document.body.removeAttribute("data-poker-table-view");
    scene.input = scene.debug = null;
    hallSide = null; hallHidden = false;
    hud = panel = pilot = fx = people = avatar = room = mirror = input = session = game = world = go = cosmos = snow = null;
    carry = flyer = walker = returns = cleared = blockers = reticle = musicPlaque = shownTrack = packGate = packControl = null; quickWait = -1;
    tablePrompt.hidden=true;tablePrompt=tableQuestion=tableSit=tableWatch=null;offeredChair=-1;preAction=null;
    salons = null; salon = -1; tubeRise = 0; tubeFx = false; loungeChair=null; actPrompt=false; actShown=""; actTitle="";
    snapshots.fill(null);
    owner = lastOwner = lastBody = presenceInput = null;
    emoteBy = emoteEmoji = emoteTime = emoteCount = gestureKind = gestureT = shownChair = shownCount = null; heroChair = -1;
    tells = tellViews = tellFresh = null; tellsOn = true; botUntil.fill(0); botFor.fill(-1); botPot.fill(-1); botPlan.fill(null);
    liftE = null;
    nearTable = lifted = plaqueShine = flatGeo = bentGeo = allInT = betIdle = remotePeek = remotePosed = remoteHead = markers = backGeo = lineTimer = null; peekK = 0; peekPosed = false;
    for (const f of faces) { f.cave = f.tag = null; f.key = ""; }
    return { targets: count };
  };
  const liveGeometry = set => { if (room) { for (const t of room.tables) t.agent.liveGeometry(set); for (const t of room.blackjack) t.agent.liveGeometry(set); room.games.liveGeometry(set); room.cashier.liveGeometry(set); } if (chips) chips.liveGeometry(set); if (avatar) set.add(avatar.headOpen).add(avatar.headClosed); if (remotes) remotes.liveGeometry(set); if (crowd) crowd.liveGeometry(set);
    // The night's ship, its puffs and the shooting stars hidden between their runs.
    if (cosmos) cosmos.liveGeometry(set); };
  const stats = () => { let allNodes = 0, visibleNodes = 0; const walk = n => { allNodes++; for (const c of n.children) walk(c); }; walk(root); S.traverseVisible(root, () => visibleNodes++); return { allNodes, visibleNodes, targets: input.targetCount, tweens: S.tweenCount(), ...fx.stats(), ...(remotes ? remotes.stats() : {}), ...(crowd ? crowd.stats() : {}) }; };
  // The menu's Leave (game-menu.js): back to the ₿IFRÖST chamber, as the HUD's own `leave` goes, and only when it would.
  const wayOut = () => leaving || blackjack?.active || liftRide || tubeRise > 0 || bolt >= 0 || htlcHud?.shown ? null : { label: "Back to the ₿IFRÖST chamber", take: leaveFloor };
  // The menu's own items (game-menu.js `menuItems`) over the 2D table: the header's buttons, which the new layout keeps
  // out of sight there (poker-panel.css) so only the bell and the menu stand at the top right. Seated, its Hand history,
  // Options and the 3D and 2D views side by side (`pair`); watching, its tools, Emote (where the status strip has none showing), Back to 3D and Walk the floor.
  const menuItems = () => {
    if (!panel || !panel.focused) return null;
    const el = document.getElementById("poker"), strip = el.querySelector('.poker-status-strip [data-poker="emote"]'), out = [];
    for (const b of el.querySelectorAll(el.hasAttribute("data-seated-hud") ? ".poker-head-seat > button:not(.poker-head-stand)" : ".poker-table-tools > button")) {
      if (b.hidden || b.dataset.poker === "emote" && strip && strip.getClientRects().length) continue;
      out.push({ label: b.dataset.menuLabel || b.getAttribute("aria-label") || b.textContent.trim(), pressed: b.getAttribute("aria-pressed") === "true", pair: b.dataset.menuPair || "", take: () => b.click() });
    }
    return out;
  };
  // Voice zone: the Ember Den, a portal of its own off the Bifrost chamber.
  const scene = BL.deferred.scene("poker", { id: "poker", padContext: "poker", voiceZone: "emberden", micKey: true, buildSteps, enter, update, stay, overlay: dt => { photo.afterDraw(); fx.drawOverlay(dt, extra); }, onKey, leave, liveGeometry, stats, renderOpts, wayOut, menuItems,
    onDonation(donation, counted = null) {
      game.recordDonation(donation, counted && counted.exact);
      world.level = Math.min(BL.pile.MAX_BANANAS, world.level + (counted ? counted.exact : BL.game.bananasFor(donation.sats)));
    }, root: null, camera: null, input: null, debug: null,
    agent: null, agentView: null, agentControls: null, agentHandoff: null, get inMotion() {
      if (!room) return false;
      if (leaving || entranceView || liftRide || tubeRise || bridgeTime || seated || watching || blackjack?.active || scripted() ||
          pilot?.controls.axes.x || pilot?.controls.axes.y || avatar?.hop) return true;
      for (let i = 0; i < TABLE_N; i++) {
        const hand = snapshots[i];
        if (hand && !hand.result && hand.phase !== "waiting" && ((i === played && !session.paused) || !localTable(i))) return true;
        if (room.tables[i].deal.animating) return true;
      }
      return false;
    },
    // A live table goes on in a hidden tab for someone playing at it, its dealer, chips, clock and sounds in step with
    // the server's hand.
    get runsHidden() { return !!panel && !!session?.live && !localTable(selected) && session.live.connection !== "failed" && seatTable >= 0 && !pendingStand && session.live.playing !== false; },
    // Time this page never played (a frozen tab, a sleeping computer): the live tables are taken as they stand now,
    // not played back from where they were.
    skipped() {
      blackjack?.skipped();
      if (!panel || !session?.live) return;
      for (let i = 0; i < TABLE_N; i++) if (!localTable(i)) { forgetTable(i); snapshots[i] = null; if (session.show) session.show.hand[i] = -1; }
      refresh();
    } });
  // The room's few tips, where the title card had them: sitting down or opening a table at a chair, and what is played
  // here. Seated in 3D the table's own keys instead.
  scene.controlsHelp = touch => {
    if (seatedUi && seatedUi.shown) return { title: "The Ember Den · Seated at the table", rows: BL.pokerSeated.help(BL.controlsHelp, touch) };
    const H = BL.controlsHelp, help = pilot.controlsHelp(touch,["jetpack"]);
    if (pilot.player) help.rows.push(H.row(touch ? [] : ["y"], "Sit down in the chair you face, or claim it while an NPC plays there", touch ? "Action button at a chair" : ""), H.row(touch ? [] : ["v"], "Watch the table you stand at", touch ? "Watch button at a table" : ""));
    help.rows.push(H.row([], "Hold’em: two private cards each and five community cards"),
      H.row([], "Free banana chips: no money, purchases or rake"),
      H.row([], "Practice against computer opponents, or play live when the poker service is connected"));
    help.title = "The Ember Den · " + help.title; return help;
  };
  scene.controlsHelpHold = on => { pilot.controls.reset(); pilot.setMenuOpen(on, false); };
})();
