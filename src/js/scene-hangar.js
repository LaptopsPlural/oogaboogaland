// The Lightning Jet Hangar, behind the Lightning Factory's door at the end of its left walkway (`hangar-models.js` has
// the hall): the landing inside the door, the runway down the middle and on through the launch tunnel's neon frames to
// the launch shield, sealed until Jet v2 flies, with space beyond it, the hall humming
// (`hangar-audio.js`); the Jet docked beside the runway
// (`jet-models.js`) with a stair tower up its flank; the crew's workstations, and the repository's two boards on the
// wall. The crew are the Factory's own, gorillas in hard hats, each pacing its post. The boards read the repository
// once a page life, on the first visit (`jet-feed.js`), and show the best reading there is meanwhile; a tap opens one
// in the board dialog.
//
// Whoever walked in stays themselves: the Ooga the hall handed over (`world.pilot`), or on a page that opens here,
// `character=`. It stands on the landing a step in from the door, looking down the runway. Walking back out through the
// door's shield, Escape and the Leave button all take it back to the hall, onto the walkway at the door. The hangar is a
// room of the Factory: its voice zone is in the Factory's group, so players here and in the hall hear each other.
//
// Past the launch shield is space, as ₿IFRÖST's dome shows its night: stars twinkling in their halos, the galaxy's
// band, a ringed giant and a red world turning with their moons, and shooting stars; the hall keeps its own warm
// light.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { math, models, contributors, hud: hudMod, interact: interactMod, pilot: pilotMod, fx: fxMod } = BL;
  const FM = BL.factoryModels, HM = BL.hangarModels, JM = BL.jetModels;
  const { clamp } = math;
  const { createNode, addChild, removeChild, createCamera, stepTweens, tweenCount, traverseVisible } = BL.scene;
  const { LAYOUT } = HM, { HALL } = LAYOUT, DOOR = LAYOUT.door, TUN = LAYOUT.tunnel, SHELL = LAYOUT.shell;

  const params = new URLSearchParams(location.search), DEBUG = params.has("debug");
  // The Jet's construction stage: the one it has reached, or under debug the one `jetstage=` asks for.
  const JET_STAGE = DEBUG && JM.STAGES[params.get("jetstage")] ? Number(params.get("jetstage")) : JM.STAGE;
  const COARSE = window.matchMedia("(pointer: coarse)").matches;
  const PITCH = [-0.2, 1.3], DIST = [3, 30];
  // How near the view comes to the walls' faces, m.
  const WALL_GAP = 0.6;
  // The Canvas 2D renderer paints faces far to near by their middles, and the shell's panels are big: one a few metres
  // nearer than a board's middle would paint over it, and a floor tile's over a crate standing on it. So there the shell,
  // its floor too, is sorted as if this much farther (`depthBias`, m), behind everything standing in the hall, the roof's
  // deck farther, behind the lattice under it, and its backing farther still, behind the shell from any end of it.
  const SHELL_BIAS = 8, DECK_BIAS = 12, BACKING_BIAS = 48;
  // And the lamps on its walls, sorted with the wall but this much nearer than its panels, so a panel never paints over
  // a lamp on it.
  const WALL_LAMP_BIAS = 6;
  const FOLLOW = { y: 0.9, min: 3, max: 7, pitch: [0.25, 0.8] };
  // The door's shield, as wide as its arch, in the hall's cyan; and the launch shield across the tunnel's end, in a
  // paler blue.
  const OPENING = { minX: -DOOR.half, maxX: DOOR.half, floorY: 0, ceilingY: DOOR.top }, TINT = BL.factoryWindow.TINT;
  const LAUNCH = { minX: -TUN.r + 0.6, maxX: TUN.r - 0.6, floorY: 0, ceilingY: TUN.y + TUN.r - 0.8 }, LAUNCH_TINT = HM.TINTS.launch;
  const view = (x, y, z, yaw, pitch, dist) => ({ yaw, pitch, dist, target: { x, y, z } });
  // `entrance` stands over the landing and looks down the runway to the tunnel's mouth, as the concept's entry view.
  const VIEW_NAMES = { entrance: "Hangar", jet: "Jet", boards: "Boards", runway: "Runway", door: "Door" };
  const PRESETS = {
    entrance: view(0, 3.5, 6, 0, 0.1, 20),
    runway: view(0, 4.5, -62, 0, 0.05, 18),
    // The Jet from behind its tail, the concept's own angle, the tunnel beyond its nose.
    jet: view(LAYOUT.jet.x - 2, 5, LAYOUT.jet.z, -0.5, 0.16, 27),
    boards: view(HALL.x0 + 5.5, 4.3, 7, Math.PI / 2 - 0.35, 0.05, 17),
    door: view(0, 3.2, DOOR.z - 4, Math.PI, 0.12, 11)
  };
  // In from the hall: at the landing's front edge, facing down the runway, the view behind it turned a little left, so a
  // wide screen takes in the timeline, the stats board's far end, the Jet and the launch shield; on a tall screen, where
  // the Jet and the shield cannot share the frame, the view turns to the Jet instead and flatter (`ARRIVAL_TALL`), the
  // Jet over the Ooga. `arrival()` is the one for the screen as it stands.
  const ARRIVAL = { position: { x: 0, y: DOOR.y, z: DOOR.z - 4.6 }, target: { x: 0, y: DOOR.y + 1, z: DOOR.z - 4.6 }, yaw: 0.12, pitch: 0.3, dist: 4.2 };
  const ARRIVAL_TALL = { ...ARRIVAL, yaw: -0.45, pitch: 0.04 };
  const arrival = () => renderer.size.width < renderer.size.height ? ARRIVAL_TALL : ARRIVAL;
  // Where a door keypad shows on screen as its panel opens (`hangar-keypad.js`'s `across`).
  const KEYPAD_AT = { x: 0, y: 0, depth: 0 };
  // The walk through the door's shield either way, as the Factory's gate walks it (`factoryWindow.GLIDE`): the door as
  // the walk takes it (its middle, the way out through it, its shield), how far in from it an arrival stands, how near
  // the door a step back from there may come before it walks out (OUT_SLACK), and the view's reach as an Ooga comes in
  // (IN_VIEW, IN_PITCH). The walk's phases: on in from the hall (WALK_ON) and out to it (WALK_OFF), handing over
  // `world.hangarCrossing`. `walk` is the Factory's: which way, how long, where the Ooga stood, whether it is through,
  // its beat in the shield, and the last frame of the place left over the first (`grab`, `still`, `hold`).
  const DOOR_WAY = { x: DOOR.x, z: DOOR.z, ox: -Math.sin(DOOR.turn), oz: -Math.cos(DOOR.turn), plane: DOOR.plane };
  const DOOR_IN = -((ARRIVAL.position.x - DOOR_WAY.x) * DOOR_WAY.ox + (ARRIVAL.position.z - DOOR_WAY.z) * DOOR_WAY.oz), OUT_SLACK = 1.2, IN_VIEW = 3.4, IN_PITCH = 0.45;
  const WALK_ON = 1, WALK_OFF = 2, ARRIVE = { x: 0, z: 0, yaw: 0 };
  const walk = { phase: 0, t: 0, x: 0, z: 0, through: false, beat: 0, grab: false, still: 0, hold: 0, settle: false };
  // The hall's own light, warm, and past the launch shield space, as ₿IFRÖST's night shows it: the sky pass paints its
  // deep gradient, its twinkling stars and a moon low in the tunnel's end; `sun` is the sun's colour, which the night
  // hides. A cool haze hangs in the hall, deepening down the runway, so the far end and the tunnel's frames sink back
  // and the Jet stands out in front of them.
  const RENDER_OPTS = {
    clear: [0.01, 0.012, 0.035], sky: [0.54, 0.38, 0.26], ground: [0.24, 0.16, 0.1],
    direct: [0.7, 0.52, 0.36], directStrength: 0.36, ambientFloor: 0.4, light: { x: 0.25, y: 0.9, z: 0.35 },
    horizon: [0.07, 0.06, 0.18], zenith: [0.006, 0.008, 0.03], sun: [0.05, 0.05, 0.08], stars: 1,
    moon: { x: 0.2, y: 0.13, z: -0.97 }, starMatrix: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    shadowCenter: { x: 2.5, y: 6, z: -2 }, shadowExtent: 42, spotLight: new Float32Array(24),
    fog: [0.045, 0.06, 0.095], fogNear: 14, fogFar: 120,
    lights: new Float32Array(BL.glRenderer.POINT_LIGHT_CAPACITY * 8), lightCount: 0, bloomStrength: 1
  };
  // The hall's own light at full, which an anomaly dims (its `ambient`), and its haze, which dims with it.
  // Where the Jet's nose gear stands along it, m from its middle, which the lowrider's bang comes from.
  const NOSE_GEAR = -9.3;
  const SKY = RENDER_OPTS.sky.slice(), GROUND = RENDER_OPTS.ground.slice(), DIRECT = RENDER_OPTS.directStrength, FLOOR = RENDER_OPTS.ambientFloor;
  const HAZE = RENDER_OPTS.fog.slice();
  // The Jet's key light, the scene's spot (`lightUp`, `HM.KEY`); an anomaly dims it with the hall's lights.
  const KEY = HM.KEY;
  // The space past the shield, from ₿IFRÖST's dome (`bifrostModels.sky`): its stars, the twinkling ones in their halos,
  // the galaxy's band and its shooting stars on a dome tipped so its zenith looks back down the tunnel and turned so
  // the band crosses the tunnel's end; and its ringed giant and its red world, turning with their moons going round,
  // hung past the tunnel's end and smaller, [x, y, z, scale] from it. Twinkling stars rest as bright as the rest and dip
  // by `TWINKLE_DIP` of their glow; a shooting star streaks for `METEOR_LIFE` seconds, one every `METEOR_GAP`.
  const SPACE = { tip: -Math.PI / 2, turn: -0.3, planets: [[-22, 18, -300, 0.55], [28, -2, -270, 0.8]] };
  const TWINKLE_DIP = 1.08, METEOR_LIFE = 0.8, METEOR_GAP = [3, 9];
  // The boards' Jets coming alive now and then (`boardJets`): the first wait and the waits after, s; each beat's length,
  // s: waking (its engines lighting), leaving, away, and coming back; how many specks of trail each board keeps, how
  // often one is let go and how long it lasts; and each board's way of going: the stats board's dashes off its right
  // edge in an orange streak and warps back, the timeline's lifts nose-up, rolls, rockets off its top in cyan and drops
  // back in.
  const JET_FLY = { first: [8, 14], every: [25, 45], wake: 1.1, go: 1.6, away: 5, back: 0.8, trail: 14, puff: 0.04, life: 0.6 };
  const JET_STYLE = { stats: { spot: 0, kind: "dash", ink: "#ffb02e" }, timeline: { spot: 0, kind: "loop", ink: "#5fe3ff" } };
  // The tunnel's neon burns steadily (`NEON_GLOW`), each frame's strip shimmering a little at its own pace, and every
  // `NEON_STUTTER` seconds one stutters, dipping twice as a tired tube does; the light at the tunnel's mouth follows
  // its first strip (`MOUTH_LIGHT`), at `MOUTH_LEVEL` of the tint.
  const NEON_GLOW = 0.8, NEON_STUTTER = [6, 14], MOUTH_LIGHT = HM.TINTS.mouth, MOUTH_LEVEL = 0.7, MOUTH_SLOT = 6;
  // The emergency lights while the hall's power seems out (`hangar-network.js`), in the fixed lights' slots of the work
  // lights at the booth and over the desks: [slot, r, g, b] each, at full.
  const EMERGENCY_LIGHTS = [8, 0.5, 0.07, 0.03, 9, 0.55, 0.2, 0.04];
  // The hall's own light while the network stands in the dark: its sky, ground and haze turned to the network's blue,
  // and lifted by `lift` of itself.
  const CAST = { sky: [0.3, 0.42, 0.85], ground: [0.1, 0.16, 0.38], fog: [0.03, 0.06, 0.16], lift: 0.7 };
  // The floor lamps breathe a little, each at its own pace, and every `LAMP_STUTTER` seconds one stutters, failing four
  // times in half a second (`LAMP_FAILS`, from and to, s, at `LAMP_DIM` of its light); and every `RABBIT` seconds a
  // pulse runs down the runway's marker lamps toward the launch tunnel at `RABBIT_SPEED` m/s, each brightening by up to
  // `RABBIT_GLOW` its own as it passes, within about `RABBIT_WIDTH` metres of it.
  // How the door back to the hall answers whoever comes near: from DOOR_FAR metres of its opening, growing faster the
  // nearer they come, and fully only at the doorway itself (DOOR_NEAR), easing at DOOR_EASE a second, its arch's glow
  // brightening by up to DOOR_BRIGHTEN, its light by up to DOOR_POWER (more floods whoever stands in the doorway) and
  // reaching DOOR_REACH metres farther; its light, the hangar's first fixed one, as `fixedLights` has it.
  const DOOR_NEAR = 0, DOOR_FAR = 12, DOOR_EASE = 5, DOOR_BRIGHTEN = 3.2, DOOR_POWER = 1.4, DOOR_REACH = 4, DOOR_LIGHT = HM.fixedLights()[0];
  const LAMP_STUTTER = [3, 9], LAMP_FAILS = [0, 0.05, 0.12, 0.2, 0.3, 0.34, 0.46, 0.5], LAMP_DIM = 0.15;
  const RABBIT = [8, 14], RABBIT_SPEED = 28, RABBIT_GLOW = 2.2, RABBIT_WIDTH = 2.5;
  // The lofts' windows high on the right wall come alive (`loftLife`): the one of the crew in each works at its window,
  // breathing, its head turned `look` toward its monitor, and every `work` seconds or so glances out over the hall for
  // `glance` seconds, moves to another spot within `spot` of the window's middle, or walks out past its frame (gone
  // where its window clips it) and comes back from either side `away` seconds later, walking at `walk` m/s turned
  // `stride` toward the way it goes, its body and head turning at most `turn` a second; its monitor flickers and every
  // `picture` seconds changes colour with a blink; and every `dark` seconds one loft's light goes out for `out` seconds
  // (to `dim` of itself) and stutters back on.
  const LOFT_LIFE = { work: [4, 10], glance: [1.2, 2.6], spot: 0.85, walk: 0.7, stride: 0.7, away: [4, 10], turn: 3, look: 0.9, picture: [8, 20], dark: [18, 40], out: [3, 7], dim: 0.12 };
  const between = (r) => r[0] + Math.random() * (r[1] - r[0]);
  const TIPS = {
    exit: ["Lightning Factory · the way back", "Back to the hall, onto the walkway to the balcony."],
    sign: ["Lightning Jet Hangar", "Where Lightning Jet v2 is being built, and where it will launch from."],
    mouth: ["Launch tunnel · sealed", "The runway opens when Jet v2 is ready to fly."],
    jet: ["Lightning Jet v2 · under construction", "The Jet is still being built. Its stair leads up to the cockpit."],
    stats: ["Repo stats · drneski/lightning-jet", ""],
    timeline: ["Lightning Jet timeline", ""],
    station: ["Crew workstations", "Where the crew follows the Jet's build."],
    forklift: ["Hangar forklift", COARSE ? "It moves the Jet's parts round the hangar. Walk up to its cab and tap GET IN." : "It moves the Jet's parts round the hangar. Walk up to its cab and press Space to get in."],
    forkliftButton: ["Big red button · DO NOT PRESS", "Get into the forklift to reach its button."],
    forkliftKey: ["Ignition key", "Get into the forklift to turn its key."],
    forkliftStick: ["Fork stick", "Get in and start the forklift to work its forks."],
    forkliftHorn: ["Steering wheel · horn", "Get in and start the forklift to sound its horn."],
    firetest: ["Engine static fire test · DO NOT PRESS", "Whatever you do, don't press the big red button."],
    sis: ["Kortik's Sis · Jet Hangar Chief Engineer", "Walk up to her and poke her. If you dare."],
    terminal: ["Hangar terminal", "Walk up to it and DISPLAY the Jet's history on the big screen."],
    projector: ["The projector · Lightning Jet Pictures", "An old film projector. Any terminal by the runway starts the show."],
    screen: ["The big screen", "Walk up to a terminal by the runway and DISPLAY the Jet's history here."],
    tess: [COARSE ? "Tess the guide · tap for a tour" : "Tess the guide · click for a tour", ""]
  };
  // The forklift's body as Kortik's Sis, the crew and its own drive meet it: two rows of circles along it (x either side
  // of its middle and z along it, metres in its frame), each `radius` round and `height` tall, the front row's edge at
  // the carriage's face; its forks stay out of them. (Oogas meet its own shape, `forkliftIn`.)
  const BLOCKS = { x: [-0.55, 0.55], z: [-1.3, -0.5, 0.5, 1.25], radius: 0.75, height: 3.2 };
  // How far past the forklift's side, beyond the Ooga's own body, its cab takes them in (`CAB_REACH`), along how much of
  // its length (`CAB_SPAN`, from and to in its frame, in metres), and how far out beside it, past their body, they
  // stand up again (`CAB_OUT`, from and to, the nearest walkable, a step at a time).
  const CAB_REACH = 0.6, CAB_SPAN = [-1.1, 1.0], CAB_OUT = [0.15, 1.2];
  // The view an Ooga got into the forklift with (`pilot.view`, null while nobody sits in it), put back as it gets out (the
  // pilot keeps its zoom and pitch across first person); it sits in first person meanwhile, looking ahead.
  const SEAT_VIEW = { mode: null };
  // The forklift's button pressed, from the seat or beside the cab: its cover flips up to `open` (radians about its
  // hinge) in `swing` seconds and falls shut after `hold`, the button dipping `dip` in between, while the buzz says it
  // does nothing; a press waits for the last to finish (`again`, s).
  const BUTTON_PRESS = { open: -1.1, swing: 0.12, hold: 0.9, dip: 0.012, again: 0.6 };
  // The forklift's power: how its lit parts glow off and on (`lit`); its beacon's dome off and running, and how bright
  // and how narrow its beam's flash is as it passes the view (`flash`, `sharp`); how fast the beacon turns (rad/s), the
  // key (`turn`, rad/s) and the charge needle (`needle`, rad/s, so it sweeps up as the drive spins up), and how fast the
  // speed needle follows the speed (`speedo`, a second); how long the key
  // holds at START while the drive spins up (`crank`, s) and when the dash lights at the chime (`ready`, s); and the
  // beacon's light: how far out its beam's spot falls (`reach`, m), how far it carries and its colour.
  // How high the forks lift over their rest (the forklift's units) and how fast (units a second), and how far the fork
  // stick leans as they move (radians, back as they rise) and how fast it follows (a second).
  const FORKS = { max: 2, rate: 0.5, lean: 0.3, ease: 10 };
  // Its steering: how far the rear wheels turn (radians), how fast they get there (a second), and how many times as far
  // the steering wheel turns.
  const STEER = { max: 0.62, rate: 2.4, wheel: 4 };
  // Its drive, metres a second: top speed forward and in reverse, and how fast it gathers speed, brakes against the
  // throttle and coasts to a stop (a second); and its fork tips as obstacles meet them, how far round (m).
  const DRIVE = { forward: 3.2, reverse: 1.6, accel: 2.2, brake: 5, coast: 1.8, tip: 0.25 };
  // Forklift power-up animation and control reach.
  const POWER = { lit: [0.12, 1], dome: [0.2, 0.7], flash: 2.6, sharp: 8, rate: 9, turn: 9, needle: 2.4, speedo: 8, crank: 0.75, ready: 0.9, reach: 1.1, radius: 7, color: [1.6, 0.95, 0.22] };
  // How many times the forklift's size the ceiling cranes' beacons are, and how much nearer the crane's spot sorts on
  // Canvas 2D (m), so the floor's big tiles nearer the view don't paint over it.
  const BEACON_SIZE = 1.8, SPOT_BIAS = -4;
  // The crane's safety spot as the renderer's second spot light (`spotLight` from 12): shining straight down from under
  // the hook, `y` up or, lower, just under the crate while it hangs on the hook (`gap` below), so its light falls on the
  // floor and on whatever stands there, never on the crate over it; its cone always full within `inner` and gone past `outer` m round
  // on the floor, reaching `range` times its height, so the ring is as big and as bright however low it shines from, in
  // `color` at full.
  const CRANE_BEAM = { y: 4.5, gap: 0.1, low: 0.25, inner: 1.25, outer: 1.5, range: 1.8, color: [2.2, 4.6, 11] };
  // How much nearer the fixtures' small parts (the desks' drawers, pulls, trims and what stands on them) sort on Canvas
  // 2D (m), so the big faces they sit on don't paint over them.
  const DETAIL_BIAS = -0.5;
  // And the crates' rivets, bolts and seams, only as much nearer as keeps those on a crate's back behind its lid.
  const CRATE_BIAS = -0.15;
  // How near the hold-short bar the launch shield answers whoever walks up to it, and how far back they must step before
  // it answers again; and how much of the hall's haze its shimmer cuts through.
  const SHIELD_NEAR = 0.6, SHIELD_REARM = 3, SHIELD_PIERCE = 0.7;

  let renderer, game, world, go, root, camera, hud, hooks, input, pilot, fx, agentPlay = null, ctx2canvas = null;
  let canvas = null, people = null, avatar = null, playerWorld = null, scene = null, leaving = false, dust = null, unsubscribeAccount = null, remotes = null, footsteps = null, node = null;
  let unsubscribeFeed = null, boardsDirty = false, audio = null, actPrompt = false, soundPanel = null;
  const NO_ACTORS = [];
  // What walks the hall besides the Oogas, for them to keep clear of: the other players' Oogas, Kortik's Sis and the
  // gorillas of the hangar's crew. (The forklift they meet by its own shape, `forkliftIn`.)
  const ACTORS = [];
  const outsideActors = () => {
    ACTORS.length = 0;
    const others = remotes ? remotes.actors() : NO_ACTORS;
    for (let i = 0; i < others.length; i++) ACTORS.push(others[i]);
    if (scene && scene.sis) ACTORS.push(scene.sis.actor);
    if (scene) for (let i = 0; i < scene.crewActors.length; i++) ACTORS.push(scene.crewActors[i]);
    return ACTORS;
  };
  // On the Worker's page the island's driving rules hold in here too, and the Ooga driven is reported to the room every
  // frame, so signed-in players in the hangar hear each other and those in the hall (voice needs a driven Ooga).
  const mayPossess = (cave) => BL.net.mayDrive(cave.traits.name);
  // Whether an Ooga stands on the Jet: the one driven here, or another player's.
  const jetRidden = () => {
    const a = scene.anomaly, d = people && people.player, others = remotes ? remotes.actors() : NO_ACTORS;
    if (d && a.standsOn(d.root.position.x, d.root.position.y - d.baseY, d.root.position.z)) return true;
    for (let i = 0; i < others.length; i++) if (a.standsOn(others[i].x, others[i].y, others[i].z)) return true;
    return false;
  };
  // Whether `test(x, z, feet, height, radius)` holds for anything that walks the hall: the Ooga driven here, the other
  // players' Oogas where they are shown and where the room last put them (a late update counts at once), Kortik's Sis,
  // the crew and the forklift. The room's records are walked with one callback made once, `nearTest` and `nearHit` its state.
  const BODY = { height: BL.remotePlayers.BODY_HEIGHT, radius: 0.4 };
  let nearTest = null, nearHit = false;
  const roomBody = (rec) => {
    if (!nearHit && rec.body && rec.zone === hangarScene.voiceZone && nearTest(rec.x, rec.z, rec.y, BODY.height, BODY.radius)) nearHit = true;
  };
  // Whether nothing that walks the hall (as `nearJet` counts them) stands within `r` of (x, z); `CLEAR` its question.
  const CLEAR = { x: 0, z: 0, r: 0 };
  const clearTest = (x, z) => Math.hypot(x - CLEAR.x, z - CLEAR.z) < CLEAR.r;
  const clearOf = (x, z, r) => {
    CLEAR.x = x; CLEAR.z = z; CLEAR.r = r;
    return !nearJet(clearTest);
  };
  const nearJet = (test) => {
    const d = people && people.player, others = remotes ? remotes.actors() : NO_ACTORS, sis = scene.sis.actor;
    if (d && test(d.root.position.x, d.root.position.z, d.root.position.y - d.baseY, BODY.height, d.bodyRadius || BODY.radius)) return true;
    for (let i = 0; i < others.length; i++) { const o = others[i]; if (test(o.x, o.z, o.y, o.height, o.radius)) return true; }
    if (test(sis.x, sis.z, sis.y, sis.height, sis.radius)) return true;
    for (let i = 0; i < scene.crewActors.length; i++) { const c = scene.crewActors[i]; if (test(c.x, c.z, c.y, c.height, c.radius)) return true; }
    for (let i = 0; i < scene.forklift.blocks.length; i++) { const b = scene.forklift.blocks[i]; if (test(b.x, b.z, 0, BLOCKS.height, b.radius)) return true; }
    nearTest = test; nearHit = false;
    BL.net.remotes.forEach(roomBody);
    nearTest = null;
    return nearHit;
  };
  // The command room's door: its two leaves swing open into the room while anything that walks the hall (as `nearJet`
  // counts them) stands within `COMMAND_DOOR.reach` of its middle on the floor, and shut again once nobody does, easing
  // at `ease` a second, a quarter turn open; shut for good while the room is locked (`COMMAND.locked`).
  const COMMAND_DOOR = { reach: 3.6, ease: 6, swing: Math.PI * 0.48 };
  const atCommandDoor = (x, z, feet) => feet < 1 && Math.hypot(x - HM.COMMAND.doorX, z - HM.COMMAND.front) < COMMAND_DOOR.reach;
  // The control room's warning beacon: dim at rest, flashing `rate` times a second while one of the crew is out of their
  // room (a worker's meltdown), and lit steady as an emergency light while the hall's power seems out (`emergency`).
  const BEACON = { idle: 0.12, rate: 2.2, emergency: 0.9 };
  const beaconLife = (s, elapsed) => {
    s.commandBeacon.glow = s.meltdown.active ? (Math.sin(elapsed * BEACON.rate * Math.PI * 2) > 0 ? 1.4 : 0.15) * s.anomaly.dim : Math.max(BEACON.idle, BEACON.emergency * s.network.env.emergency);
  };
  const commandDoorLife = (s, dt) => {
    const want = !HM.COMMAND.locked && nearJet(atCommandDoor) ? 1 : 0;
    s.commandOpen += (want - s.commandOpen) * Math.min(1, dt * COMMAND_DOOR.ease);
    const k = s.commandOpen * s.commandOpen * (3 - 2 * s.commandOpen), doors = HM.commandRoom().doors;
    for (let i = 0; i < 2; i++) s.commandDoors[i].rotation.y = doors[i].turn + doors[i].open * k * COMMAND_DOOR.swing;
  };
  // HANGAR CAMERAS live, on WebGL: while the screen stands within `near` of the eye and in front of it, every `every`
  // frames (a security feed's few frames a second, since each costs about a frame's own draw) the hall is drawn from the
  // next of the security cameras (`COMMAND.cameras.feeds`) before the frame's own draw, its middle copied into that
  // feed's quarter of the screen under the CCTV's blue tint and scanlines with its label, and the screen's picture
  // bumped. The runway's gloss is hidden for that draw, so it captures nothing; `half` is each feed's half-height as the
  // tangent of its angle.
  const FEED = { every: 20, near: 13, ahead: 0.35, half: Math.tan(26 * Math.PI / 180) };
  const feedLife = (s) => {
    const F = s.feeds, C = HM.COMMAND, A = C.cameras;
    if (!F) return;
    const p = camera.position, aim = camera.target, dx = C.x1 - 0.1 - p.x, dy = A.y - p.y, dz = A.z - p.z, d = Math.hypot(dx, dy, dz);
    const vx = aim.x - p.x, vy = aim.y - p.y, vz = aim.z - p.z, v = Math.hypot(vx, vy, vz) || 1;
    if (d > FEED.near || (dx * vx + dy * vy + dz * vz) / (d * v) < FEED.ahead) return;
    if (--F.wait > 0) return;
    F.wait = FEED.every;
    const i = F.next, f = A.feeds[i], c = F.cams[i], src = ctx2canvas, W = src.width, H = src.height, aspect = W / H;
    F.next = (i + 1) % F.cams.length;
    const cw = F.canvas.width, ch = F.canvas.height, rw = cw * A.feed[0], rh = ch * A.feed[1], rx = cw * f.at[0], ry = ch * f.at[1];
    const across = FEED.half * rw / rh, t = Math.max(FEED.half, across / aspect);
    c.fov = 2 * Math.atan(t);
    if (s.gloss) s.gloss.visible = false;
    const drawn = renderer.render(root, c, RENDER_OPTS);
    if (s.gloss) s.gloss.visible = true;
    if (!drawn) return;
    const sx = W / 2 * (1 - across / (t * aspect)), sy = H / 2 * (1 - FEED.half / t), g = F.g;
    g.drawImage(src, sx, sy, W - 2 * sx, H - 2 * sy, rx, ry, rw, rh);
    g.fillStyle = "rgba(20, 60, 140, 0.12)"; g.fillRect(rx, ry, rw, rh);
    g.fillStyle = "rgba(0, 0, 0, 0.2)";
    for (let y = ry + 1; y < ry + rh; y += 3) g.fillRect(rx, y, rw, 1);
    g.strokeStyle = "#3fa9ff"; g.lineWidth = 2; g.strokeRect(rx, ry, rw, rh);
    g.fillStyle = "#e8f4ff"; g.font = `bold ${Math.round(ch * 0.04)}px sans-serif`; g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.fillText(f.label, rx + rw * 0.03, ry + rh * 0.94);
    g.fillStyle = "#ff3b30"; g.beginPath(); g.arc(rx + rw * 0.95, ry + rh * 0.09, ch * 0.012, 0, Math.PI * 2); g.fill();
    F.surface.version++;
  };
  // Whether anything that walks the hall (as `nearJet` counts them) stands within `reach` of the line from (ax, az) to
  // (bx, bz) with its feet lower than `bottom`, for the crane, which holds its load while anyone is under it; `UNDER` is
  // the line, set a call at a time.
  const UNDER = { ax: 0, az: 0, dx: 0, dz: 0, reach: 0, bottom: 0 };
  const underLine = (x, z, feet, height, radius) => {
    const L = UNDER, len = L.dx * L.dx + L.dz * L.dz, k = len > 0 ? clamp(((x - L.ax) * L.dx + (z - L.az) * L.dz) / len, 0, 1) : 0;
    return feet < L.bottom && Math.hypot(x - L.ax - L.dx * k, z - L.az - L.dz * k) < L.reach + radius;
  };
  const underLoad = (ax, az, bx, bz, reach, bottom) => {
    UNDER.ax = ax; UNDER.az = az; UNDER.dx = bx - ax; UNDER.dz = bz - az; UNDER.reach = reach; UNDER.bottom = bottom;
    return nearJet(underLine);
  };
  const accountChanged = () => {
    if (!avatar) return;
    const released = BL.net.state.released;
    const denied = mayPossess(avatar) || (released && released.name === avatar.traits.name ? "That Ooga is no longer yours to drive" : null);
    BL.net.state.released = null;
    // Nobody walks the hangar without an Ooga: one no longer theirs goes back to the hall, which hands them their own.
    if (denied && people.player === avatar) {
      pilot.release(true);
      hud.toast(denied);
      leaveHangar();
    }
  };
  const targets = [];

  // Back to the hall as the same Ooga, onto the walkway at the door, nothing held or hovered here carried out.
  const leaveHangar = (instant = false) => {
    if (leaving) return;
    world.pilot = pilot.player ? pilot.player.traits.name : null;
    if (!go("factory", null, instant)) return;
    leaving = true;
    pilot.controls.reset(); input.reset(); pilot.setActive(false); hud.tooltip.hide();
  };
  // On foot on the landing, heading out into the door within the walk's reach of its shield (but not from a step back
  // from where an arrival stands), or just through it in a long frame.
  const walkingOut = (p, previousX, previousZ, dt) => {
    const G = BL.factoryWindow.GLIDE, d = DOOR_WAY, dx = p.x - d.x, dz = p.z - d.z, past = dx * d.ox + dz * d.oz + d.plane, side = dz * d.ox - dx * d.oz;
    const toward = ((p.x - previousX) * d.ox + (p.z - previousZ) * d.oz) / Math.max(dt, 1e-3);
    return Math.abs(p.y - avatar.baseY - DOOR.y) < 0.3 && Math.abs(side) < DOOR.half - 0.3 && past < 1
      && past > Math.max(-G.reach, d.plane - DOOR_IN + OUT_SLACK) && toward > G.moving;
  };
  // On in through the door's shield from the hall: as far to its side and as far past it as the Ooga went through the
  // hall's, keeping the doorway-relative view while walking on.
  const walkIn = (c) => {
    walk.view = c.doorView;
    const G = BL.factoryWindow.GLIDE, at = BL.factoryWindow.arrival(DOOR_WAY, clamp(c.side, -1.2, 1.2), clamp(c.past, 0, G.past), ARRIVE);
    if (walk.view) BL.factoryWindow.restoreDoorView(pilot, Math.atan2(-DOOR_WAY.ox, -DOOR_WAY.oz), walk.view, { x: at.x, y: DOOR.y, z: at.z });
    else pilot.navigate({ yaw: at.yaw, pitch: clamp(c.pitch, FOLLOW.pitch[0], IN_PITCH), dist: clamp(c.dist, FOLLOW.min, IN_VIEW), position: { x: at.x, y: DOOR.y, z: at.z }, framed: true });
    const p = avatar.root.position;
    Object.assign(walk, { phase: WALK_ON, t: 0, x: p.x, z: p.z, through: false });
    pilot.setExternalControl(true, null, true);
  };
  // The walk, a frame at a time, after the pilot has read the visitor's input and before the crew moves, as the
  // Factory's gate walks it: down the door's middle at an even pace with the camera following;
  // out through the shield it stands a beat, then the hall takes over without a fade.
  // Anything else moving the Ooga, or a walk that runs long, lets go; so does reaching where an arrival stands.
  const doorStep = (dt) => {
    const w = walk, G = BL.factoryWindow.GLIDE, d = DOOR_WAY, p = avatar.root.position, o = pilot.orbit, off = w.phase === WALK_OFF;
    const dx = p.x - d.x, dz = p.z - d.z, past = dx * d.ox + dz * d.oz + d.plane, side = dz * d.ox - dx * d.oz;
    w.t += dt;
    const moved = Math.hypot(p.x - w.x, p.z - w.z);
    if (people.player !== avatar || moved > 1.2 || w.t > G.limit || !off && d.plane - past >= DOOR_IN) {
      w.phase = 0;
      w.through = false;
      w.settle = false;
      people.steer(0, 0, 0, 0, 0);
      pilot.setExternalControl(false);
      if (people.player === avatar) {
        BL.factoryWindow.restoreDoorView(pilot, Math.atan2(off ? d.ox : -d.ox, off ? d.oz : -d.oz), w.view);
        pilot.controls.takeMovement();
      }
      w.view = null;
      return;
    }
    w.x = p.x; w.z = p.z;
    const k = off ? G.ahead : -G.ahead, wx = d.ox * k + d.oz * side * 0.6, wz = d.oz * k - d.ox * side * 0.6, l = Math.hypot(wx, wz);
    people.steer(wx / l, wz / l, 0, 1, 0, G.speed);
    if (!off) return;
    if (!w.through && past >= 0) {
      w.through = true;
      w.beat = G.beat;
      scene.gate.phase.ripples.pulse(side, p.y - avatar.baseY - DOOR.y + 1, 0);
    }
    if (!w.through || past < G.through / 2 && moved > 0.005) return;
    if (w.beat > 0) {
      w.beat -= dt;
      people.steer(0, 0, 0, 0, 0);
      return;
    }
    world.hangarCrossing = { ...BL.factoryWindow.crossing(d, p, o), doorView: w.view };
    w.phase = 0;
    w.grab = true;
    people.steer(0, 0, 0, 0, 0);
    leaveHangar(true);
    // A switch the director refuses (another under way) leaves the Ooga in the hangar.
    if (!leaving) { world.hangarCrossing = null; w.through = w.grab = false; pilot.setExternalControl(false); BL.factoryWindow.restoreDoorView(pilot, Math.atan2(d.ox, d.oz), w.view); pilot.controls.takeMovement(); w.view = null; }
  };
  // The network's life (`hangar-network.js`). It may play when the visitor's own Ooga walks up to the faint shape: on
  // foot, within 4.5 m, having come 3 m nearer since it formed, while it shows or in its afterimage's first 8 s, one
  // draw a showing; round the middle between the Ooga and the shape. Over a page life the draw comes up 60% of the
  // time at the first walk up, 85% at the next and then always, until it has played; the showing after it has played
  // never plays it, and later walks up only `NET_CHANCE.after` of the time. On a debug page `network=a` or `b` plays
  // it at every walk up, in that density. The shape steadies a moment as it never otherwise does, then breaks up as
  // the hall's power falters and goes (only clearing away, if it had already started to dissolve). While it plays and
  // `T.quiet` s after, the hall's other events wait, Kortik's Sis is hushed, and the next engine anomaly and meltdown
  // are put off `NET_DEFER` s more (drawn each time) past that, so none comes the moment it ends.
  const NET_EVERY = DEBUG && (params.get("network") === "a" || params.get("network") === "b");
  const NET_CHANCE = { first: [0.6, 0.85, 1], after: 0.3 };
  const netOdds = { misses: 0, played: false, skip: false };
  const netDraw = () => {
    if (NET_EVERY) return true;
    const p = netOdds.played ? NET_CHANCE.after : NET_CHANCE.first[Math.min(netOdds.misses, NET_CHANCE.first.length - 1)];
    if (Math.random() >= p) { netOdds.misses++; return false; }
    netOdds.played = netOdds.skip = true;
    return true;
  };
  const NT = BL.hangarNetwork.T, NET_DEFER = [10, 40];
  const playNetwork = (s, anywhere) => {
    const me = people && people.player, sh = s.shimmer;
    if (s.network.active) return;
    const at = me ? me.root.position : pilot.orbit.target;
    const x = sh.state === "show" && !anywhere ? (at.x + sh.at.x) / 2 : at.x, z = sh.state === "show" && !anywhere ? (at.z + sh.at.z) / 2 : at.z;
    if (sh.state === "show") sh.cohere(NT.cohere, NT.hold, NT.dissolve);
    s.network.play(x, z);
    if (audio) audio.outage(s.network.cues());
    s.netDefer = between(NET_DEFER);
  };
  const netLife = (s, dt, elapsed) => {
    const sh = s.shimmer, me = people && people.player, N = s.network;
    if (sh.state === "show" && sh.shows !== s.netShow) {
      s.netShow = sh.shows; s.netFrom = -1; s.netUsed = netOdds.skip && !NET_EVERY; netOdds.skip = false;
    }
    if (!s.netUsed && !N.active && sh.state === "show" && me && !me.camp.seat) {
      const p = me.root.position, d = Math.hypot(p.x - sh.at.x, p.z - sh.at.z);
      if (s.netFrom < 0) s.netFrom = d;
      if (d < 4.5 && s.netFrom - d >= 3 && sh.t < sh.at.gone + 8) { s.netUsed = true; if (netDraw()) playNetwork(s, false); }
    }
    N.update(dt, elapsed);
    if (N.quiet) { s.anomaly.defer(s.netDefer); s.meltdown.defer(s.netDefer); }
    if (audio) audio.strain(N.env.hum, N.env.sag);
  };
  const onKey = (e) => {
    if (scene && scene.keypad.onKey(e)) return true;
    // On a debug page, Shift+N plays the network round the visitor, Shift+Y swaps its density and Shift+U its haze.
    if (DEBUG && scene && e.shiftKey && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && (e.code === "KeyN" || e.code === "KeyY" || e.code === "KeyU")) {
      if (e.code === "KeyY") { scene.network.density = scene.network.density === "a" ? "b" : "a"; hud.toast(`Network · density ${scene.network.density === "a" ? "A" : "B (denser)"}`); }
      else if (e.code === "KeyU") { scene.network.fog = !scene.network.fog; hud.toast(`Network · haze ${scene.network.fog ? "pulled in" : "as the hall's"}`); }
      else playNetwork(scene, true);
      e.preventDefault();
      return true;
    }
    if (BL.controls.matches(e, "resetView") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !leaving) return pilot.resetCamera();
    if (BL.controls.matches(e, "horn") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && scene && honk(scene.forklift, people && people.player, false)) return true;
    if (BL.controls.matches(e, "view") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !leaving) {
      if (pilot.modeAction("mode-toggle")) { e.preventDefault(); return true; }
    }
    if (BL.controls.matches(e, "escape")) {
      if (scene && scene.guide.escape()) { e.preventDefault(); return true; }
      if (!pilot.escape()) leaveHangar();
      return true;
    }
    return false;
  };
  // In real mode `counted` is the API's `{ exact, rounded }`, which the tally counts (the pile itself follows the API's).
  const onDonation = (donation, counted = null) => {
    game.recordDonation(donation, counted && counted.exact);
    world.level = Math.min(BL.pile.MAX_BANANAS, world.level + (counted ? counted.exact : BL.game.bananasFor(donation.sats)));
  };

  // A label at (x, y, z) facing `turn`, its board behind its face.
  const sign = (parent, l, x, y, z, turn = 0) => {
    const n = createNode({ position: { x, y, z }, rotation: { x: 0, y: turn, z: 0 }, geometry: l.back });
    addChild(n, createNode({ geometry: l.face }));
    addChild(parent, n);
    return n;
  };

  // The Jet as far built as its stage: its cells, and its nozzles on a node of their own once its engines are fitted.
  const jetNode = (options) => {
    const [cells, ...rest] = JM.pieces(JET_STAGE), node = createNode({ ...options, geometry: cells });
    for (const geometry of rest) addChild(node, createNode({ geometry }));
    return node;
  };
  // The forklift parked at (x, z), its forks pointing `turn` (`forkliftModels`, built `SCALE` times its units): its voxel
  // body, mast, fittings and lamps, and each part that moves a node of its own, the wheels, the inner mast, the carriage
  // resting up the mast, the steering wheel on its column, the beacon's dome, the button and its cover on the cover's hinge, the back's
  // two doors on theirs; its decals as pictures, drawn before the faces they sit on on Canvas 2D, DO NOT PRESS on the
  // cover so it lifts with it; and its driver's seat for the crew's `sitPlayer`, in metres, facing the forks, stood up
  // from beside the cab (`walkAt`, set as an Ooga gets in, on its side).
  const forklift = ({ x, z, turn }) => {
    const FL = BL.forkliftModels, P = FL.PLACES, W = FL.wheel(), D = FL.doors(), decals = FL.decals();
    const at = (geometry, [px, py, pz], options = {}) => createNode({ position: { x: px, y: py, z: pz }, geometry, ...options });
    const root = createNode({ position: { x, y: 0, z }, rotation: { x: 0, y: turn, z: 0 }, scale: { x: FL.SCALE, y: FL.SCALE, z: FL.SCALE } }), body = createNode({ geometry: FL.body() });
    const wheels = [[-P.frontX, P.frontR, P.front, W.front], [P.frontX, P.frontR, P.front, W.front], [-P.rearX, P.rearR, P.rear, W.rear], [P.rearX, P.rearR, P.rear, W.rear]]
      .map(([wx, wy, wz, geometry]) => at(geometry, [wx, wy, wz]));
    // The steering wheel turns on its own axis (`helm`) inside its column's tilt (`steering`).
    const carriage = at(FL.carriage(), [0, P.lift, P.face]), steering = at(null, P.steering, { rotation: { x: P.steering[3], y: 0, z: 0 } }), helm = createNode({ geometry: FL.steering() });
    addChild(steering, helm);
    const beacon = at(FL.beacon(), P.beacon, { sightHidden: true }), button = at(FL.button(), P.button), cover = at(FL.cover(), P.hinge, { sightHidden: true });
    const doors = D.map((geometry, i) => at(geometry, [(i ? 1 : -1) * P.doorX, 0, P.back]));
    const picture = ([geometry, px, py, pz, rx, ry = 0]) => at(geometry, [px, py, pz], { rotation: { x: rx, y: ry, z: 0 }, sightHidden: true, depthBias: -0.15 });
    // Switched off: the key upright in its lock, the lit parts dim, the beacon dark and the screen blank.
    const key = at(FL.key(), FL.KEY.at, { rotation: { x: FL.KEY.tilt, y: 0, z: 0 } }), screen = picture(decals.screen), lit = createNode({ geometry: FL.lamps(), sightHidden: true });
    const stick = at(FL.stick(), [FL.STICK.x, FL.STICK.y, FL.STICK.z]);
    // The charge needle on its dial, at E while it is off (the dial's angle as painted, turned onto the face), drawn
    // after the dial's picture on Canvas 2D.
    const needle = at(FL.needle(), FL.CHARGE.at, { rotation: { x: FL.CHARGE.tilt, y: 0, z: -FL.CHARGE.from }, sightHidden: true, depthBias: -0.2 });
    // And the speed needle on its dial, at 0 while it stands.
    const speedo = at(FL.speedNeedle(), FL.SPEED.at, { rotation: { x: FL.SPEED.tilt, y: 0, z: -FL.SPEED.from }, sightHidden: true, depthBias: -0.2 });
    lit.glow = POWER.lit[0];
    beacon.glow = POWER.dome[0];
    screen.visible = false;
    addChild(cover, ...decals.cover.map(picture));
    const inner = createNode({ geometry: FL.innerMast() });
    // The chains' links, the one kind and then the other, laid along their runs as the carriage stands (`layChains`).
    const C = FL.CHAIN, ring = FL.chainLink(), count = Math.floor((C.sheave - C.anchor + Math.PI * C.r + C.sheave - C.carriage) / C.pitch), links = [];
    for (const side of [-1, 1]) for (let i = 0; i < count; i++) links.push(createNode({ geometry: i % 2 ? ring.b : ring.a, position: { x: side * C.x, y: 0, z: 0 }, sightHidden: true }));
    addChild(root, body, createNode({ geometry: FL.mast() }), inner, createNode({ geometry: FL.fittings() }), lit,
      ...wheels, carriage, ...links, steering, stick, needle, speedo, beacon, button, cover, key, screen, ...doors, ...decals.body.map(picture));
    const sn = Math.sin(turn), cs = Math.cos(turn), [, sy, sz] = P.seat.map((v) => v * FL.SCALE);
    const seat = { x: x + sz * sn, y: sy + FL.CUSHION * FL.SCALE, z: z + sz * cs, ry: turn + Math.PI, floor: 0, sitter: null, walkAt: { x: 0, z: 0 } };
    const f = { root, body, wheels, inner, carriage, links, lift: 0, liftTo: -1, lifting: false, stick, needle, speedo, steering, helm, steer: 0, speed: 0, side: 1, getInZ: 0, beacon, button, cover, doors, key, screen, lit, seat, x, z, sn, cs, buttonY: P.button[1], pressT: -1, on: false, startT: -1, keyTo: 0, sweep: 0 };
    // Space in the seat starts it; running, Space gets out (and switches it off) beside the cab wherever it stands.
    seat.act = () => {
      if (!f.on) { powerOn(f); return true; }
      if (seat.sitter) standSpot(f, seat.sitter);
      return false;
    };
    f.blocks = Array.from({ length: BLOCKS.x.length * BLOCKS.z.length }, () => ({ x: 0, y: 0, z: 0, radius: BLOCKS.radius, height: BLOCKS.height, forklift: true }));
    placeBlocks(f);
    layChains(f);
    return f;
  };
  // The forklift's circles where it stands now.
  const placeBlocks = (f) => {
    let i = 0;
    for (const bz of BLOCKS.z) for (const bx of BLOCKS.x) {
      const b = f.blocks[i++];
      b.x = f.x + bx * f.cs + bz * f.sn;
      b.z = f.z - bx * f.sn + bz * f.cs;
    }
  };
  // Each chain's links along its run as the carriage stands `lift` over its rest, the inner mast half that: up from its
  // anchor behind the sheave, over it, and down its front to the carriage's anchor; its length stays the same.
  const layChains = (f) => {
    const C = BL.forkliftModels.CHAIN, n = f.links.length / 2, top = C.sheave + f.lift / 2, back = top - C.anchor, arc = Math.PI * C.r;
    for (let i = 0; i < n; i++) {
      const d = (i + 0.5) * C.pitch, over = (d - back) / C.r;
      const y = d < back ? C.anchor + d : d < back + arc ? top + Math.sin(over) * C.r : top - (d - back - arc);
      const z = d < back ? C.z + C.r : d < back + arc ? C.z + Math.cos(over) * C.r : C.z - C.r;
      const a = d < back ? 0 : d < back + arc ? -over : -Math.PI;
      for (let k = i; k < f.links.length; k += n) { const link = f.links[k]; link.position.y = y; link.position.z = z; link.rotation.x = a; }
    }
  };
  // Where the driven Ooga stands in the forklift's frame (`CAB`, x across and z along), and whether that is beside its
  // cab, on the floor, near enough to get in.
  const CAB = { x: 0, z: 0 };
  const besideCab = (f, cave) => {
    const p = cave.root.position, dx = p.x - f.x, dz = p.z - f.z;
    CAB.x = dx * f.cs - dz * f.sn;
    CAB.z = dx * f.sn + dz * f.cs;
    return p.y - cave.baseY < HM.STEP && CAB.z > CAB_SPAN[0] && CAB.z < CAB_SPAN[1] && Math.abs(CAB.x) < BL.forkliftModels.FOOTPRINT.x + cave.bodyRadius + CAB_REACH;
  };
  // Where the Ooga stands up beside the cab (the seat's `walkAt`): on the side it got in from (`f.side`) at the nearest
  // spot out from the cab it fits, else the other side's; whether there is one.
  const standSpot = (f, cave) => {
    const out = BL.forkliftModels.FOOTPRINT.x + cave.bodyRadius, w = f.seat.walkAt;
    for (let k = 0; k < 2; k++) for (let d = CAB_OUT[0]; d <= CAB_OUT[1]; d += 0.15) {
      const lx = (k ? -f.side : f.side) * (out + d), lz = f.getInZ;
      w.x = f.x + lx * f.cs + lz * f.sn;
      w.z = f.z - lx * f.sn + lz * f.cs;
      if (HM.walkable(w.x, w.z, w.x, w.z, 0, cave.bodyRadius)) return true;
    }
    return false;
  };
  // Space beside the cab gets the driven Ooga in, in first person: it will stand up again where `standSpot` finds.
  const getIn = (f, cave) => {
    if (cave.camp.seat || f.seat.sitter || !besideCab(f, cave)) return false;
    f.side = Math.sign(CAB.x) || 1;
    f.getInZ = CAB.z * 0.3;
    if (!standSpot(f, cave)) return false;
    const w = f.seat.walkAt;
    SEAT_VIEW.mode = pilot.view;
    // The view turns down the forks from beside the cab at its own zoom and pitch, so first person enters looking where
    // the seat faces.
    pilot.navigate({ position: { x: w.x, y: 0, z: w.z }, yaw: f.seat.ry - Math.PI, pitch: pilot.orbit.tPitch, dist: pilot.orbit.tDist });
    if (!people.sitPlayer(f.seat)) { SEAT_VIEW.mode = null; return false; }
    pilot.enterClose();
    return true;
  };
  // A tap on the fork stick from the seat, running, sends the forks all the way up, or down from above halfway.
  const workStick = (f, cave) => {
    if (!cave || cave.camp.seat !== f.seat || !f.on || f.startT >= 0) { hud.toast(TIPS.forkliftStick[1]); return; }
    f.liftTo = f.lift < FORKS.max / 2 ? FORKS.max : 0;
  };
  // H in the seat, or a tap on the steering wheel from it, sounds the horn while it has power.
  const honk = (f, cave, tapped) => {
    if (!cave || cave.camp.seat !== f.seat || !f.on) { if (tapped) hud.toast(TIPS.forkliftHorn[1]); return false; }
    audio.horn();
    return true;
  };
  // A tap on the key from the seat turns it: on when off, off when on.
  const turnKey = (f, cave) => {
    if (!cave || cave.camp.seat !== f.seat) { hud.toast(TIPS.forkliftKey[1]); return; }
    if (f.on) powerOff(f);
    else powerOn(f);
  };
  const pressButton = (f, cave) => {
    if (!cave || cave.camp.seat !== f.seat && !besideCab(f, cave)) { hud.toast(TIPS.forkliftButton[1]); return; }
    if (f.pressT >= 0 && f.pressT < BUTTON_PRESS.again) return;
    f.pressT = 0;
    const m = f.button.world;
    audio.denied(m[12], m[13], m[14]);
  };
  // The key turned to START, the drive spinning up (`audio.forklift`); the dash lights and the beacon turns once it is
  // ready (`powerLife`). Off, the key goes back, the lights go dark and the beacon stops.
  const powerOn = (f) => {
    if (f.on) return;
    f.on = true;
    f.startT = 0;
    f.keyTo = BL.forkliftModels.KEY.start;
    audio.forklift(true);
  };
  const powerOff = (f) => {
    if (!f.on) return;
    f.on = false;
    f.speed = 0;
    if (f.seat.sitter) standSpot(f, f.seat.sitter);
    f.startT = -1;
    f.keyTo = 0;
    audio.forklift(false);
    f.lit.glow = POWER.lit[0];
    f.beacon.glow = POWER.dome[0];
    f.screen.visible = false;
  };
  // A frame of it: the key turning toward where it is going, held at START while the drive spins up and then back to
  // ON; and once it is ready, the beacon turning, its dome flashing as its beam passes the view.
  const powerLife = (f, dt) => {
    if (f.startT >= 0) {
      f.startT += dt;
      if (f.startT > POWER.crank) f.keyTo = BL.forkliftModels.KEY.on;
      if (f.startT > POWER.ready) { f.startT = -1; f.lit.glow = POWER.lit[1]; f.screen.visible = true; }
    }
    const k = f.key.rotation.z, step = POWER.turn * dt;
    f.key.rotation.z = k + clamp(f.keyTo - k, -step, step);
    // The charge needle: up to its charge as it starts, back to E as it stops.
    const C = BL.forkliftModels.CHARGE, n = f.needle.rotation.z, read = -(C.from + (f.on ? C.level * C.sweep : 0)), swing = POWER.needle * dt;
    f.needle.rotation.z = n + clamp(read - n, -swing, swing);
    // The speed needle follows how fast it goes, forward or back, in km/h on its dial.
    const S = BL.forkliftModels.SPEED, kmh = Math.abs(f.speed) * 3.6, aim = -(S.from + Math.min(1, kmh / S.top) * S.sweep);
    f.speedo.rotation.z += (aim - f.speedo.rotation.z) * Math.min(1, dt * POWER.speedo);
    if (!f.on || f.startT >= 0) return;
    f.sweep += POWER.rate * dt;
    f.beacon.rotation.y = f.sweep;
    const m = f.beacon.world, vx = camera.position.x - m[12], vz = camera.position.z - m[14];
    const facing = Math.abs((m[0] * vx + m[2] * vz) / ((Math.hypot(m[0], m[2]) * Math.hypot(vx, vz)) || 1));
    f.beacon.glow = POWER.dome[1] + POWER.flash * facing ** POWER.sharp;
  };
  // Running, R raises the forks and F lowers them (borrowed from the view's pitch while it runs), or a tap on the stick
  // sends them all the way up, or down from above halfway (`liftTo`): the stick leaning, the carriage up its mast, the
  // inner mast half as far, the chains running over their sheaves.
  const forkLife = (f, dt) => {
    const running = f.on && f.startT < 0 && people && people.player && people.player.camp.seat === f.seat;
    pilot.controls.borrowPitch(running);
    const keys = running ? pilot.controls.axes.keyPitch : 0;
    if (keys || !running) f.liftTo = -1;
    const dir = keys || (f.liftTo >= 0 ? Math.sign(f.liftTo - f.lift) : 0);
    f.stick.rotation.x += (dir * FORKS.lean - f.stick.rotation.x) * Math.min(1, dt * FORKS.ease);
    f.lifting = false;
    if (!dir) return;
    const lift = f.liftTo >= 0 && !keys ? f.lift + clamp(f.liftTo - f.lift, -FORKS.rate * dt, FORKS.rate * dt) : clamp(f.lift + dir * FORKS.rate * dt, 0, FORKS.max);
    if (lift === f.liftTo) f.liftTo = -1;
    if (lift === f.lift) return;
    f.lifting = true;
    f.lift = lift;
    f.carriage.position.y = BL.forkliftModels.PLACES.lift + lift;
    f.inner.position.y = lift / 2;
    layChains(f);
  };
  // Running, the seat holds the Ooga (`lockMovement`) and A and D steer: the steering wheel and the rear wheels, which
  // steer, turn toward where they are going (left, `steer` above 0, the rear wheels' fronts turned out to the right).
  const steerLife = (f, dt) => {
    const running = f.on && f.startT < 0 && people && people.player && people.player.camp.seat === f.seat;
    f.seat.lockMovement = running;
    const want = running ? -pilot.controls.axes.x * STEER.max : 0;
    f.steer += clamp(want - f.steer, -STEER.rate * dt, STEER.rate * dt);
    f.wheels[2].rotation.y = f.wheels[3].rotation.y = -f.steer;
    f.helm.rotation.y = f.steer * STEER.wheel;
  };
  // Whether the forklift at (x, z) turned `turn` stands clear: its body's circles of the hall (by `clearAt`, from where
  // each stands now) and of whoever walks it, and its fork tips at their height.
  const PROBE = { x: 0, z: 0 };
  const posedAt = (f, lx, lz, x, z, turn) => {
    const c = Math.cos(turn), sn = Math.sin(turn);
    PROBE.x = x + lx * c + lz * sn; PROBE.z = z - lx * sn + lz * c;
    return PROBE;
  };
  const clearFor = (f, x, z, turn) => {
    const S = BL.forkliftModels.SCALE, P = BL.forkliftModels.PLACES, walkers = outsideActors();
    for (const bz of BLOCKS.z) for (const bx of BLOCKS.x) {
      const from = posedAt(f, bx, bz, f.x, f.z, f.root.rotation.y), fx = from.x, fz = from.z, to = posedAt(f, bx, bz, x, z, turn);
      if (!HM.clearAt(to.x, to.z, 0, BLOCKS.radius, fx, fz)) return false;
      for (let i = 0; i < walkers.length; i++) {
        const w = walkers[i];
        if (w.forklift) continue;
        const r = BLOCKS.radius + (w.radius || 0.4), dn = Math.hypot(to.x - w.x, to.z - w.z);
        if (dn < r && dn < Math.hypot(fx - w.x, fz - w.z)) return false;
      }
    }
    for (let sx = -1; sx <= 1; sx += 2) {
      const from = posedAt(f, sx * 0.32 * S, (P.face - P.forks) * S, f.x, f.z, f.root.rotation.y), fx = from.x, fz = from.z;
      const to = posedAt(f, sx * 0.32 * S, (P.face - P.forks) * S, x, z, turn);
      if (!HM.clearAt(to.x, to.z, (P.lift + f.lift) * S, DRIVE.tip, fx, fz)) return false;
    }
    return true;
  };
  // Running, W and S drive it: its speed gathered toward the throttle's, braked against it or coasting to a stop; its
  // front axle on along its heading and the heading turned by the rear wheels' angle, as a forklift's that steers at the
  // back; stopped dead where it would not stand clear. The Ooga rides in its seat, the view turning with it, and the
  // wheels roll.
  const driveLife = (f, dt) => {
    const cave = people && people.player, running = f.on && f.startT < 0 && cave && cave.camp.seat === f.seat;
    const throttle = running ? pilot.controls.axes.y : 0, want = throttle * (throttle >= 0 ? DRIVE.forward : DRIVE.reverse);
    const rate = !throttle ? DRIVE.coast : want * f.speed < 0 || Math.abs(want) < Math.abs(f.speed) ? DRIVE.brake : DRIVE.accel;
    f.speed += clamp(want - f.speed, -rate * dt, rate * dt);
    if (Math.abs(f.speed) < 1e-3) { f.speed = 0; return; }
    const FL = BL.forkliftModels, S = FL.SCALE, P = FL.PLACES, front = P.front * S, base = (P.rear - P.front) * S;
    const t = f.root.rotation.y, d = f.speed * dt, nt = t + d * Math.tan(f.steer) / base;
    const ax = f.x + front * Math.sin(t) - Math.sin(t) * d, az = f.z + front * Math.cos(t) - Math.cos(t) * d;
    const nx = ax - front * Math.sin(nt), nz = az - front * Math.cos(nt);
    if (!clearFor(f, nx, nz, nt)) { f.speed = 0; return; }
    f.x = f.root.position.x = nx;
    f.z = f.root.position.z = nz;
    f.root.rotation.y = nt;
    f.sn = Math.sin(nt); f.cs = Math.cos(nt);
    pilot.orbit.yaw += nt - t;
    pilot.orbit.tYaw += nt - t;
    placeBlocks(f);
    // The seat with it, and the Ooga in it.
    const sz = P.seat[2] * S, seat = f.seat;
    seat.x = nx + sz * f.sn; seat.z = nz + sz * f.cs; seat.ry = nt + Math.PI;
    if (seat.sitter) { seat.sitter.root.position.x = seat.x; seat.sitter.root.position.z = seat.z; seat.sitter.root.rotation.y = seat.ry; }
    for (let i = 0; i < 4; i++) f.wheels[i].rotation.x -= d / ((i < 2 ? P.frontR : P.rearR) * S);
  };
  // The beacon's light while it turns, a spot out along its beam (its reflector's axis, the node's x), into `slot`; how
  // many it wrote.
  const beaconLight = (f, Lt, slot) => {
    if (!f.on || f.startT >= 0) return 0;
    const m = f.beacon.world, o = slot * 8, C = POWER.color, r = POWER.reach / (Math.hypot(m[0], m[2]) || 1);
    Lt[o] = m[12] + m[0] * r; Lt[o + 1] = m[13] + 0.2; Lt[o + 2] = m[14] + m[2] * r; Lt[o + 3] = POWER.radius;
    Lt[o + 4] = C[0]; Lt[o + 5] = C[1]; Lt[o + 6] = C[2]; Lt[o + 7] = 0;
    return 1;
  };
  // The press, a frame at a time: the cover up, the button down and back, the cover shut.
  const pressLife = (f, dt) => {
    if (f.pressT < 0) return;
    const B = BUTTON_PRESS, t = f.pressT += dt, shut = B.swing + B.hold;
    f.cover.rotation.x = B.open * (t < B.swing ? t / B.swing : t < shut ? 1 : Math.max(0, 1 - (t - shut) / (2 * B.swing)));
    f.button.position.y = f.buttonY - (t > B.swing && t < B.swing + 0.2 ? B.dip : 0);
    if (t > shut + 2 * B.swing) f.pressT = -1;
  };
  // Out of the forklift's seat, however it got out (Space, or walking off), the view it got in with comes back (first
  // person stays, the shoulder or the orbit returns) and it switches off.
  const seatViewBack = (cave) => {
    if (!SEAT_VIEW.mode || cave && cave.camp.seat === scene.forklift.seat) return;
    if (cave && SEAT_VIEW.mode !== "first-person") pilot.exitClose(SEAT_VIEW.mode === "shoulder");
    SEAT_VIEW.mode = null;
    powerOff(scene.forklift);
  };
  // The Jet in miniature on a board, climbing across its face, turned toward the eye and banked so its top shows,
  // round its fuselage's axis.
  const miniJet = ([x, y, z, scale, climb, yaw, roll]) => {
    const flight = createNode({ position: { x, y, z }, rotation: { x: 0, y: 0, z: climb } }), turn = createNode({ rotation: { x: 0, y: -Math.PI / 2 + yaw, z: 0 } }), axis = JM.AXIS * scale;
    const jet = jetNode({ position: { x: axis * Math.sin(roll), y: -axis * Math.cos(roll), z: 0 }, rotation: { x: 0, y: 0, z: roll }, scale: { x: scale, y: scale, z: scale } });
    addChild(turn, jet);
    addChild(flight, turn);
    flight.jet = jet;
    return flight;
  };
  // A board's Jet, ready to come alive: its plumes on its nozzles (the static fire's, in the Jet's own frame, hidden till
  // its engines light) and a pool of trail specks on the board, in the board's frame.
  const flyer = (board, flight, spot, style) => {
    const E = HM.exhaust(), flames = [];
    for (const e of JM.EXHAUST) for (const geometry of [E.envelope, E.core]) {
      const f = createNode({ position: { x: e.x, y: e.y, z: e.z }, geometry, visible: false, sightHidden: true });
      addChild(flight.jet, f);
      flames.push(f);
    }
    const speck = models.particleGeometry(style.ink, 0.07, 1), trail = [];
    for (let i = 0; i < JET_FLY.trail; i++) {
      const node = createNode({ geometry: speck, visible: false, sightHidden: true });
      addChild(board, node);
      trail.push({ node, life: 0 });
    }
    return { flight, spot, style, flames, trail, at: 0, phase: "rest", t: 0, wait: JET_FLY.first[0] + Math.random() * (JET_FLY.first[1] - JET_FLY.first[0]), puff: 0 };
  };

  // Space past the launch shield (`SPACE`), lighter on Canvas 2D: the dome tipped and turned with its stars, twinkling
  // groups, halos, band and shooting stars waiting their turn, and the planets on nodes of their own, a turning one
  // leaning on a node with its body and each band of its rings spinning at their own pace (`spins`), its day and night
  // over it, and its moons going round it (`moons`), as ₿IFRÖST hangs them.
  const buildSpace = (s) => {
    const BM = BL.bifrostModels, night = BM.sky(renderer.kind === "canvas2d" ? 1 : 0);
    const space = createNode({ position: { x: 0, y: TUN.y, z: TUN.z1 } }), turn = createNode({ rotation: { x: 0, y: SPACE.turn, z: 0 } }), dome = createNode({ rotation: { x: SPACE.tip, y: 0, z: 0 } });
    s.twinkleFull = 1 / BM.TWINKLE_EMISSIVE;
    s.twinkle = night.twinkle.map((geometry) => createNode({ geometry, sightHidden: true }));
    s.halos = night.halos.map((geometry) => createNode({ geometry, sightHidden: true }));
    addChild(dome, createNode({ geometry: night.stars, sightHidden: true }), ...s.twinkle, ...s.halos, createNode({ geometry: night.band, sightHidden: true }));
    s.meteors = night.meteors.map((m) => {
      const node = createNode({ geometry: m.geometry, visible: false, sightHidden: true });
      addChild(dome, node);
      return { node, dir: m.dir, len: m.len, t: 1 };
    });
    s.meteorWait = METEOR_GAP[0];
    addChild(turn, dome);
    addChild(space, turn);
    s.spins = [];
    s.moons = [];
    SPACE.planets.forEach(([x, y, z, k], i) => {
      const p = night.planets[i], planet = createNode({ position: { x, y, z }, scale: { x: k, y: k, z: k } });
      if (p.body) {
        const lean = createNode({ rotation: { x: 0, y: 0, z: p.tilt } });
        for (const [geometry, rate] of [[p.body, p.turn], ...p.rings.map((ring) => [ring.geometry, ring.rate])]) {
          const node = createNode({ geometry, sightHidden: true });
          addChild(lean, node);
          s.spins.push({ node, rate });
        }
        addChild(planet, lean);
        for (const geometry of p.shade) addChild(planet, createNode({ geometry, scale: { x: p.r, y: p.r, z: p.r }, sightHidden: true }));
      } else addChild(planet, createNode({ geometry: p.geometry, sightHidden: true }));
      for (const m of p.moons) {
        const node = createNode({ geometry: m.geometry, sightHidden: true });
        addChild(planet, node);
        s.moons.push({ node, a: m.a, rate: m.rate, phase: m.phase, u: m.u, v: m.v });
      }
      addChild(space, planet);
    });
    // Space lies past the hall's haze: its pieces, shared with ₿IFRÖST's chamber, which has none, take none of it.
    const clear = (node) => { if (node.geometry) node.geometry.fogPierce = 1; for (const child of node.children) clear(child); };
    clear(space);
    addChild(root, space);
  };
  // The neon's flicker, and the mouth's light with it, as dim as an anomaly has the hall's lights (`dim`).
  const neonLife = (s, dt, elapsed, dim) => {
    s.stutterWait -= dt;
    if (s.stutterWait <= 0) {
      s.stutterWait = NEON_STUTTER[0] + Math.random() * (NEON_STUTTER[1] - NEON_STUTTER[0]);
      s.stutter = Math.floor(Math.random() * s.neon.length);
      s.stutterAt = elapsed;
    }
    const since = elapsed - s.stutterAt;
    for (let i = 0; i < s.neon.length; i++) {
      let k = NEON_GLOW * (0.96 + 0.025 * Math.sin(elapsed * (7.3 + i * 1.7) + i * 2.3) + 0.015 * Math.sin(elapsed * (19.1 + i * 3.1) + i));
      if (i === s.stutter && (since < 0.06 || since > 0.14 && since < 0.21)) k *= 0.22;
      s.neon[i].glow = k * dim;
    }
    const f = MOUTH_LEVEL * s.neon[0].glow / NEON_GLOW, o = MOUTH_SLOT * 8, Lt = RENDER_OPTS.lights;
    Lt[o + 4] = MOUTH_LIGHT[0] * f; Lt[o + 5] = MOUTH_LIGHT[1] * f; Lt[o + 6] = MOUTH_LIGHT[2] * f;
  };
  // The boards' Jets: resting at their spots, then now and then waking (engines lit, a shudder), leaving their board each
  // in its own way with a trail of specks, away a while, and back. Everything is set from where each beat has got to.
  const boardJets = (s, dt) => {
    for (let n = 0; n < s.flyers.length; n++) {
      const F = s.flyers[n], node = F.flight, [x, y, z, scale, climb, , roll] = F.spot, jet = node.jet, axis = JM.AXIS * scale;
      F.t += dt;
      if (F.phase === "rest" && F.t >= F.wait) { F.phase = "wake"; F.t = 0; }
      else if (F.phase === "wake" && F.t >= JET_FLY.wake) { F.phase = "go"; F.t = 0; }
      else if (F.phase === "go" && F.t >= JET_FLY.go) { F.phase = "away"; F.t = 0; node.visible = false; }
      else if (F.phase === "away" && F.t >= JET_FLY.away) { F.phase = "back"; F.t = 0; node.visible = true; }
      else if (F.phase === "back" && F.t >= JET_FLY.back) { F.phase = "rest"; F.t = 0; F.wait = JET_FLY.every[0] + Math.random() * (JET_FLY.every[1] - JET_FLY.every[0]); }
      const loop = F.style.kind === "loop", u = F.t;
      let px = x, py = y, pitch = climb, bank = roll, size = 1, fire = 0;
      if (F.phase === "wake") {
        const k = Math.min(1, u / JET_FLY.wake);
        fire = k;
        if (loop) { py += 0.18 * k * k * (3 - 2 * k); pitch = climb + 1.2 * k * k * (3 - 2 * k); }
        else { px += (Math.random() - 0.5) * 0.024 * k; py += (Math.random() - 0.5) * 0.024 * k; pitch = climb + 0.1 * k; }
      } else if (F.phase === "go") {
        fire = 1;
        if (loop) {
          // A barrel roll round its fuselage, then straight up and off the top.
          const roll1 = Math.min(1, u / 0.8), up = Math.max(0, u - 0.6);
          bank = roll + Math.PI * 2 * roll1 * roll1 * (3 - 2 * roll1);
          pitch = climb + 1.2;
          py += 0.18 + 4 * up * up;
        } else {
          const d = 3 * u * u, a = climb + 0.1;
          px += Math.cos(a) * d; py += Math.sin(a) * d; pitch = a;
        }
        size = u > JET_FLY.go - 0.4 ? (JET_FLY.go - u) / 0.4 : 1;
      } else if (F.phase === "back") {
        const k = Math.min(1, u / JET_FLY.back);
        if (loop) { py += 2.6 * (1 - k) * (1 - k) - 0.06 * Math.sin(Math.PI * k); fire = 1 - k; }
        else size = k < 0.7 ? k / 0.7 * 1.15 : 1.15 - 0.15 * (k - 0.7) / 0.3;
      }
      node.position.x = px; node.position.y = py; node.position.z = z;
      node.rotation.z = pitch;
      node.scale.x = node.scale.y = node.scale.z = Math.max(0.001, size);
      jet.position.x = axis * Math.sin(bank); jet.position.y = -axis * Math.cos(bank); jet.rotation.z = bank;
      // The engines: the plumes lit and flickering while it flies.
      for (let i = 0; i < F.flames.length; i++) {
        const f = F.flames[i];
        f.visible = fire > 0.02;
        f.scale.x = f.scale.y = fire * (0.8 + Math.random() * 0.25);
        f.scale.z = fire * (0.6 + Math.random() * 0.5);
      }
      // The trail: a speck let go behind it every so often while it goes, each fading and shrinking; and a ring of them
      // as the stats board's Jet warps back.
      if (F.phase === "go" && (F.puff -= dt) <= 0) {
        F.puff = JET_FLY.puff;
        const tailX = px - Math.cos(pitch) * 13 * scale * size, tailY = py - Math.sin(pitch) * 13 * scale * size;
        const p = F.trail[F.at];
        F.at = (F.at + 1) % F.trail.length;
        p.life = JET_FLY.life;
        p.node.position.x = tailX + (Math.random() - 0.5) * 0.05; p.node.position.y = tailY + (Math.random() - 0.5) * 0.05; p.node.position.z = z;
        p.node.visible = true;
      }
      if (F.phase === "back" && !loop && u < dt) {
        for (let i = 0; i < 8; i++) {
          const p = F.trail[F.at], a = i / 8 * Math.PI * 2;
          F.at = (F.at + 1) % F.trail.length;
          p.life = JET_FLY.life;
          p.node.position.x = x + Math.cos(a) * 0.45; p.node.position.y = y + Math.sin(a) * 0.3; p.node.position.z = z;
          p.node.visible = true;
        }
      }
      for (let i = 0; i < F.trail.length; i++) {
        const p = F.trail[i];
        if (p.life <= 0) continue;
        p.life -= dt;
        const k = Math.max(0, p.life / JET_FLY.life);
        p.node.visible = k > 0;
        p.node.scale.x = p.node.scale.y = p.node.scale.z = 0.4 + k;
        p.node.glow = 0.5 + k;
      }
    }
  };
  // The lamps' life: the floor lamps breathing and one now and then stuttering; the runway's rabbit, or the one an
  // anomaly runs the wrong way (its `rabbit`, where its front is); the lamps as dim as the hall's lights (`dim`), the
  // markers as their own (`marks`), and steady, without the rabbit, by `steady` (0 to 1) as emergency lights.
  const lampLife = (s, dt, elapsed, dim, marks, steady) => {
    if ((s.lampWait -= dt) <= 0) {
      s.lampWait = LAMP_STUTTER[0] + Math.random() * (LAMP_STUTTER[1] - LAMP_STUTTER[0]);
      s.lampOut = Math.floor(Math.random() * s.lamps.length);
      s.lampAt = elapsed;
    }
    const since = elapsed - s.lampAt;
    let out = false;
    for (let i = 0; i < LAMP_FAILS.length; i += 2) if (since >= LAMP_FAILS[i] && since < LAMP_FAILS[i + 1]) out = true;
    for (let i = 0; i < s.lamps.length; i++) s.lamps[i].glow = (out && i === s.lampOut ? LAMP_DIM : 1 + 0.04 * Math.sin(elapsed * (2.1 + i * 0.37) + i * 1.9)) * dim;
    if ((s.rabbitWait -= dt) <= 0) {
      s.rabbitWait = RABBIT[0] + Math.random() * (RABBIT[1] - RABBIT[0]);
      s.rabbitAt = elapsed;
    }
    const back = s.anomaly.rabbit, front = back !== null ? back : LAYOUT.runway.z0 - (elapsed - s.rabbitAt) * RABBIT_SPEED;
    for (let i = 0; i < s.markers.length; i++) {
      const d = (s.markers[i].position.z - front) / RABBIT_WIDTH;
      s.markers[i].glow = (1 + RABBIT_GLOW * Math.exp(-d * d) * (1 - steady)) * marks;
    }
  };
  // The lofts' life (`LOFT_LIFE`): what each one's crew member does next, where it stands and which way it and its head
  // face, its monitor's flicker and colour, and its light.
  // The wall fan turns at its rate while the hall has power, running down when a blackout cuts it and back up after,
  // easing `FAN_EASE` a second.
  const FAN_EASE = 0.5;
  const fanLife = (s, dt) => {
    s.fanSpeed += ((s.anomaly.powered && !s.network.out ? HM.FAN.rate * Math.PI * 2 : 0) - s.fanSpeed) * Math.min(1, dt * FAN_EASE);
    s.fan.rotation.x = (s.fan.rotation.x + s.fanSpeed * dt) % (Math.PI * 2);
  };
  const loftLife = (s, dt, elapsed, dim) => {
    const F = LOFT_LIFE, far = HM.LOFT.w / 2 + 0.4, step = F.turn * dt;
    if ((s.loftDark -= dt) <= 0) {
      s.loftDark = between(F.dark);
      s.lofts[Math.floor(Math.random() * s.lofts.length)].out = between(F.out);
    }
    for (let i = 0; i < s.lofts.length; i++) {
      const l = s.lofts[i];
      if (l.mode === "walk") {
        const d = l.to - l.x, stride = F.walk * dt;
        if (Math.abs(d) > stride) l.x += Math.sign(d) * stride;
        else {
          l.x = l.to;
          l.mode = l.leave ? "away" : "work";
          l.wait = between(l.leave ? F.away : F.work);
          l.body.visible = !l.leave;
        }
      } else if ((l.wait -= dt) <= 0) {
        if (l.mode === "away") {
          l.x = (Math.random() < 0.5 ? -1 : 1) * far;
          l.to = (Math.random() * 2 - 1) * F.spot;
          l.mode = "walk"; l.leave = false; l.body.visible = true;
          l.heading = -Math.PI / 2 + Math.sign(l.to - l.x) * F.stride;
        } else if (l.mode === "glance") {
          l.mode = "work"; l.wait = between(F.work);
        } else {
          const r = Math.random();
          if (r < 0.3) { l.mode = "glance"; l.wait = between(F.glance); } else {
            l.mode = "walk"; l.leave = r > 0.78;
            l.to = l.leave ? (l.x < 0 ? -far : far) : clamp(l.x + (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.6), -F.spot, F.spot);
          }
        }
      }
      const walking = l.mode === "walk", face = walking ? -Math.PI / 2 + Math.sign(l.to - l.x) * F.stride : -Math.PI / 2;
      const gaze = l.mode === "work" ? (HM.LOFT.screen < l.x ? -F.look : F.look) : 0, p = l.body.position;
      l.heading += clamp(face - l.heading, -step, step);
      l.look += clamp(gaze - l.look, -step, step);
      p.z = l.z + l.x;
      p.y = l.y + (walking ? 0.025 * Math.abs(Math.sin(l.x * Math.PI / 0.32)) : 0.006 * Math.sin(elapsed * 1.7 + i * 2.3));
      l.body.rotation.y = l.heading;
      l.head.rotation.y = l.look;
      if ((l.change -= dt) <= 0) {
        l.change = between(F.picture);
        l.picture = (l.picture + 1) % s.loftScreens.length;
        l.screen.geometry = s.loftScreens[l.picture];
        l.blink = 0.15;
      }
      l.blink -= dt;
      l.screen.glow = (l.blink > 0 ? 0.25 : 0.9 + 0.1 * Math.sin(elapsed * 11 + i * 3.1) * Math.sin(elapsed * 2.9 + i)) * dim;
      l.out -= dt;
      l.back.glow = l.glass.glow = (l.out > 0.5 ? F.dim : l.out > 0 ? (Math.floor(l.out * 14) % 2 ? 1 : F.dim) : 1) * dim;
    }
  };
  // Space's life: stars twinkle a group at a time with their halos, the planets and their rings spin, moons go round
  // their planets, and now and then a shooting star streaks down its way and fades.
  const heavens = (s, dt, elapsed) => {
    for (let i = 0; i < s.twinkle.length; i++) {
      const u = Math.sin(elapsed * (1.1 + 0.29 * i) + i * 2.1) * Math.sin(elapsed * (0.37 + 0.07 * i) + i), d = u * u;
      s.twinkle[i].glow = s.halos[i].glow = s.twinkleFull - TWINKLE_DIP * d * d;
    }
    for (let i = 0; i < s.spins.length; i++) s.spins[i].node.rotation.y += dt * s.spins[i].rate;
    for (let i = 0; i < s.moons.length; i++) {
      const m = s.moons[i], t = elapsed * m.rate + m.phase, x = Math.cos(t) * m.a, y = Math.sin(t) * m.a, p = m.node.position;
      p.x = m.u[0] * x + m.v[0] * y; p.y = m.u[1] * x + m.v[1] * y; p.z = m.u[2] * x + m.v[2] * y;
    }
    s.meteorWait -= dt;
    if (s.meteorWait <= 0) {
      s.meteorWait = METEOR_GAP[0] + Math.random() * (METEOR_GAP[1] - METEOR_GAP[0]);
      const m = s.meteors[Math.floor(Math.random() * s.meteors.length)];
      if (m.t >= 1) { m.t = 0; m.node.visible = true; }
    }
    for (let i = 0; i < s.meteors.length; i++) {
      const m = s.meteors[i];
      if (m.t >= 1) continue;
      m.t = Math.min(1, m.t + dt / METEOR_LIFE);
      const k = m.t * m.len;
      m.node.position.x = m.dir[0] * k; m.node.position.y = m.dir[1] * k; m.node.position.z = m.dir[2] * k;
      m.node.glow = 1.4 * (1 - m.t);
      m.node.smokeOpacity = Math.min(1, 3 * (1 - m.t));
      m.node.visible = m.t < 1;
    }
  };

  // The hangar for a visit: the hall and everything standing in it from the cached builds, the signs, the boards, the
  // Jet at its dock, the door back to the hall with its shield, the launch shield and space past it.
  const build = () => {
    const L = LAYOUT, s = { crew: [], dimmed: 1, ambient: 1, emergency: 0, cast: 0 }, shell = HM.shell(), runway = HM.runway(), tunnel = HM.tunnel(), fixtures = HM.fixtures(), frames = HM.boardFrames();
    // The fixtures' glass and the vault's light slots, which an anomaly dims with the hall's lights.
    s.glass = [createNode({ geometry: fixtures.glow, sightHidden: true }), createNode({ geometry: fixtures.glass, sightHidden: true }), createNode({ geometry: shell.slots, sightHidden: true })];
    addChild(root, createNode({ geometry: shell.floor, depthBias: SHELL_BIAS }), createNode({ geometry: shell.walls, depthBias: SHELL_BIAS }), createNode({ geometry: shell.front, depthBias: SHELL_BIAS }),
      createNode({ geometry: shell.vault, depthBias: DECK_BIAS }), createNode({ geometry: shell.lattice, depthBias: SHELL_BIAS }), s.glass[2], createNode({ geometry: shell.backing, depthBias: BACKING_BIAS }),
      createNode({ geometry: HM.landing() }), createNode({ geometry: runway.flat }),
      createNode({ geometry: tunnel.stone }),
      createNode({ geometry: HM.catwalks() }), s.glass[0],
      createNode({ geometry: fixtures.frame }), s.glass[1], createNode({ geometry: HM.dock() }));
    s.mouth = createNode({ geometry: tunnel.iron });
    // The tunnel's neon, a strip on every frame, each flickering on its own (`neonLife`).
    s.neon = tunnel.neonZ.map((z) => createNode({ position: { x: 0, y: 0, z }, geometry: tunnel.neon, sightHidden: true }));
    addChild(root, ...s.neon);
    s.stutter = -1;
    s.stutterAt = 0;
    s.stutterWait = NEON_STUTTER[0];
    // The polished runway (`HM.glossRunway`), on WebGL a glossy reflector laid face up over it.
    if (renderer.kind === "webgl2") {
      const gloss = HM.glossRunway();
      s.gloss = createNode({ position: gloss.at, rotation: { x: -Math.PI / 2, y: 0, z: 0 }, geometry: gloss, sightHidden: true });
      addChild(root, s.gloss);
    }
    // The side walls' strip lamps and box lamps and the catwalks' amber and blue strips (`HM.wallLights`), their lenses
    // dimmed with the glass; on Canvas 2D the walls' sort with the wall, a little nearer than its panels.
    const wallLit = HM.wallLights();
    for (const [part, depthBias] of [[wallLit.wall, WALL_LAMP_BIAS], [wallLit.edge, 0]]) {
      const lenses = createNode({ geometry: part.glow, sightHidden: true, depthBias });
      addChild(root, createNode({ geometry: part.flat, depthBias }), lenses);
      s.glass.push(lenses);
    }
    // The control room set into the left wall on the catwalks' level (`HM.controlRoom`), its glow dimmed with the glass,
    // and its screens' painted faces, sorted a metre nearer on Canvas 2D so the wall they hang on never paints over them.
    const room = HM.controlRoom(), roomGlow = createNode({ geometry: room.glow, sightHidden: true });
    addChild(root, createNode({ geometry: room.flat }), roomGlow, createNode({ geometry: room.glass, sightHidden: true }));
    for (const p of room.pictures) addChild(root, createNode({ position: { x: p.x, y: p.y, z: p.z }, rotation: { x: 0, y: p.turn, z: 0 }, geometry: p.geometry, sightHidden: true, depthBias: -1 }));
    s.glass.push(roomGlow);
    // The command room set into the front wall left of the door (`HM.commandRoom`), as the control room: its small parts
    // sorted nearer on Canvas 2D and its facade's lamps and its board's frame nearer still, its glow, lamps and board
    // dimmed with the glass, its signs' and screens' faces nearer on Canvas 2D (a metre, or as each says; the board's
    // picture whole, or on Canvas 2D in its slices), and its
    // door's two leaves on nodes of their own on their hinges, which `commandDoorLife` swings open, each with its trim
    // sorted nearer.
    const command = HM.commandRoom(), commandGlow = createNode({ geometry: command.glow, sightHidden: true });
    addChild(root, createNode({ geometry: command.flat }), createNode({ geometry: command.detail, depthBias: DETAIL_BIAS }), commandGlow, createNode({ geometry: command.glass, sightHidden: true }));
    s.commandBeacon = createNode({ position: { x: command.beacon.x, y: command.beacon.y, z: command.beacon.z }, geometry: command.beacon.geometry, sightHidden: true, depthBias: DETAIL_BIAS - 0.2 });
    s.commandBeacon.glow = BEACON.idle;
    addChild(root, s.commandBeacon);
    const cam = command.cameraScreen;
    addChild(root, createNode({ position: { x: cam.x, y: cam.y, z: cam.z }, rotation: { x: 0, y: cam.turn, z: 0 }, geometry: cam.geometry, sightHidden: true, depthBias: -1 }));
    s.feeds = renderer.kind === "webgl2" ? {
      g: cam.canvas.getContext("2d"), canvas: cam.canvas, surface: cam.geometry.imageSurface, next: 0, wait: 0,
      cams: HM.COMMAND.cameras.feeds.map((f) => {
        const c = createCamera({ fov: 50, near: 0.3, far: 160 });
        Object.assign(c.position, { x: f.eye[0], y: f.eye[1], z: f.eye[2] });
        Object.assign(c.target, { x: f.look[0], y: f.look[1], z: f.look[2] });
        return c;
      })
    } : null;
    for (const p of [...command.pictures, ...command.boardFace[renderer.kind === "canvas2d" ? "slices" : "whole"]]) {
      addChild(root, createNode({ position: { x: p.x, y: p.y, z: p.z }, rotation: { x: p.tilt || 0, y: p.turn, z: 0 }, geometry: p.geometry, sightHidden: true, depthBias: p.bias ?? -1 }));
    }
    s.glass.push(commandGlow);
    const commandLit = createNode({ geometry: command.lit, sightHidden: true, depthBias: DETAIL_BIAS - 0.2 }), commandBoard = createNode({ geometry: command.board, sightHidden: true, depthBias: DETAIL_BIAS - 0.1 });
    addChild(root, commandLit, commandBoard);
    s.glass.push(commandLit, commandBoard);
    s.commandDoors = command.doors.map((d) => {
      const leaf = createNode({ position: { x: d.x, y: 0, z: d.z }, rotation: { x: 0, y: d.turn, z: 0 }, geometry: HM.commandDoor().leaf });
      const trim = createNode({ geometry: HM.commandDoor().trim, depthBias: DETAIL_BIAS });
      addChild(leaf, trim);
      addChild(root, leaf);
      s.glass.push(trim);
      return leaf;
    });
    s.commandOpen = 0;
    // The crew's rooms on the right wall, as the control room, each its door on a node of its own on its hinge, its amber
    // window dimmed with the glass.
    s.roomDoors = [];
    for (const r of HM.sideRooms()) {
      const lit = createNode({ geometry: r.glow, sightHidden: true }), door = createNode({ position: { x: r.door.x, y: r.door.y, z: r.door.z }, rotation: { x: 0, y: r.door.turn, z: 0 }, geometry: HM.roomDoor() });
      addChild(root, createNode({ geometry: r.flat }), lit, createNode({ geometry: r.glass, sightHidden: true }), door);
      s.glass.push(door);
      s.roomDoors.push(door);
      for (const p of r.pictures) addChild(root, createNode({ position: { x: p.x, y: p.y, z: p.z }, rotation: { x: 0, y: p.turn, z: 0 }, geometry: p.geometry, sightHidden: true, depthBias: -1 }));
      s.glass.push(lit);
    }
    // The lofts' small windows over them, their lamps dimmed with the glass, and in each its lit back, its monitor, its
    // glass and one of the crew, on nodes of their own for `loftLife`.
    const loft = HM.loftWindows(), loftGlow = createNode({ geometry: loft.glow, sightHidden: true });
    addChild(root, createNode({ geometry: loft.flat }), loftGlow);
    s.glass.push(loftGlow);
    s.loftScreens = loft.screens;
    s.loftDark = between(LOFT_LIFE.dark);
    s.lofts = loft.windows.map((w) => {
      const back = createNode({ position: { ...w.back }, geometry: loft.back, sightHidden: true, depthBias: 1 });
      const screen = createNode({ position: { ...w.screen }, geometry: loft.screens[0], sightHidden: true, depthBias: 0.5 });
      const head = createNode({ position: { x: 0, y: HM.LOFT.neck, z: 0 }, geometry: w.head, sightHidden: true });
      const body = createNode({ position: { ...w.crew }, rotation: { x: 0, y: -Math.PI / 2, z: 0 }, geometry: w.body, sightHidden: true });
      const glass = createNode({ geometry: w.glass, sightHidden: true });
      addChild(body, head);
      addChild(root, back, screen, body, glass);
      return {
        back, screen, glass, body, head, z: w.crew.z, y: w.crew.y, mode: "work", wait: between(LOFT_LIFE.work), x: (Math.random() * 2 - 1) * LOFT_LIFE.spot, to: 0, leave: false,
        heading: -Math.PI / 2, look: 0, picture: 0, change: between(LOFT_LIFE.picture), blink: 0, out: 0
      };
    });
    // The industrial fan high on the right wall, its lamps dimmed with the glass (and sorted nearer, so the Canvas 2D sort
    // never paints the housing over them) and its rotor turned by `fanLife`.
    const fan = HM.fan(), fanGlow = createNode({ geometry: fan.glow, sightHidden: true, depthBias: DETAIL_BIAS - 0.2 });
    s.fan = createNode({ position: { ...fan.at }, geometry: fan.rotor, sightHidden: true, depthBias: DETAIL_BIAS });
    s.fanSpeed = HM.FAN.rate * Math.PI * 2;
    addChild(root, createNode({ geometry: fan.flat }), fanGlow, s.fan);
    s.glass.push(fanGlow);
    s.fixtures = createNode({ geometry: fixtures.flat });
    addChild(s.fixtures, createNode({ geometry: fixtures.detail, depthBias: DETAIL_BIAS }), createNode({ geometry: fixtures.crateDetail, depthBias: CRATE_BIAS }));
    addChild(root, s.mouth, s.fixtures);
    // The runway's marker lamps and the floor lamps, each a node of its own, so they come alive one at a time
    // (`lampLife`).
    const M = runway.markers;
    s.markers = [];
    for (let i = 0; i < M.length; i += 2) s.markers.push(createNode({ position: { x: M[i], y: 0, z: M[i + 1] }, geometry: HM.marker(), sightHidden: true }));
    s.lamps = L.floorLamps.map(([x, z]) => createNode({ position: { x, y: 0, z }, geometry: HM.floorLamp(), sightHidden: true }));
    addChild(root, ...s.markers, ...s.lamps);
    s.lampWait = LAMP_STUTTER[0];
    s.lampOut = -1;
    s.lampAt = 0;
    s.rabbitWait = RABBIT[0];
    s.rabbitAt = -Infinity;
    // The Jet at its dock, nose to the tunnel, as far built as its stage.
    s.jet = jetNode({ position: { x: L.jet.x, y: 0, z: L.jet.z } });
    addChild(root, s.jet);
    // The ceiling cranes (`HM.CRANE`) on their runways, each a bridge, a trolley on it and, from a pivot under it the load
    // swings from, the ropes and the hook block, and the forklift's beacon on each end of the bridge, a node each: LJ-02
    // at work (`hangar-crane.js`), its crate, the laydown stands it moves it between and the safety spot it throws on the
    // floor, LJ-01 parked at the far end, its beacons dark; all but the beacons and the spot dims with the hall's glass.
    // LJ-02 stops while an anomaly has the hall's power off (`powered`), and holds its load while anything that walks the
    // hall stands under it (`underLoad`).
    {
      const C = HM.CRANE, g = HM.crane();
      const crane = (at, parts) => {
        const bridge = createNode({ position: { x: C.cx, y: C.railY, z: at.z }, geometry: g.bridge });
        const trolley = createNode({ position: { x: at.x - C.cx, y: 0, z: 0 }, geometry: parts.body });
        const pivot = createNode({ position: { x: 0, y: C.ropeTop, z: 0 } });
        const ropes = createNode({ scale: { x: 1, y: C.rope, z: 1 }, geometry: g.rope });
        const hook = createNode({ position: { x: 0, y: -C.rope, z: 0 }, geometry: g.hook });
        const lamps = createNode({ geometry: g.glow, sightHidden: true, depthBias: -0.25 }), bolts = createNode({ geometry: g.trolleyGlow, sightHidden: true });
        addChild(pivot, ropes, hook);
        addChild(trolley, createNode({ geometry: parts.trim, depthBias: -0.3 }), pivot, bolts);
        const beacons = g.beacons.map((b) => createNode({ position: { x: b.x, y: b.y, z: b.z }, scale: { x: BEACON_SIZE, y: BEACON_SIZE, z: BEACON_SIZE }, geometry: BL.forkliftModels.beacon(), sightHidden: true }));
        for (const b of beacons) b.glow = POWER.dome[0];
        addChild(bridge, lamps, trolley, ...beacons);
        addChild(root, bridge);
        s.glass.push(lamps, bolts, bridge, trolley, hook);
        return { bridge, trolley, pivot, ropes, hook, beacons };
      };
      addChild(root, createNode({ geometry: g.runways }), createNode({ geometry: HM.laydown() }));
      const work = crane(C.park, g.trolley);
      work.sling = createNode({ geometry: g.sling });
      work.crate = createNode({ geometry: g.load });
      const crateTrim = createNode({ geometry: g.loadTrim, depthBias: -0.5 });
      work.slack = createNode({ geometry: g.slack });
      // Its blue spot is the renderer's second spot light (`craneBeam`); Canvas 2D, which lights a face at a time, lays
      // the picture of it on the floor instead.
      if (renderer.kind === "canvas2d") work.spot = createNode({ rotation: { x: -Math.PI / 2, y: 0, z: 0 }, geometry: HM.craneSpot(), sightHidden: true, depthBias: SPOT_BIAS });
      addChild(work.crate, crateTrim, work.sling, work.slack);
      if (work.spot) addChild(root, work.spot);
      s.glass.push(work.crate, crateTrim);
      s.crane = BL.hangarCrane.create({ C, nodes: work, root, powered: () => s.anomaly.powered && !s.network.out, under: underLoad, cue: (name, x, y, z) => audio && audio.craneCue(name, x, y, z) });
      s.farCrane = crane(C.far, g.farTrolley);
    }
    // The forklift, parked on the runway by the steps.
    s.forklift = forklift(L.forklift);
    addChild(root, s.forklift.root);
    // The boards on the left wall: each a glass in its frame with its face built on it and the Jet flying across it,
    // its lettering painted over it from the reading (`paintBoards`); the stats board's fifth tile shows the stars, or
    // a flag while the repository has a milestone open. Their lit frames, faces and streaks dim with the glass. Each has
    // its picture for the board dialog too, with a link out to the repository.
    s.boards = {};
    s.flyers = [];
    s.boardText = {};
    s.boardViews = {};
    const faces = { stats: HM.statsFace(), timeline: HM.timelineFace() };
    for (const [key, b] of Object.entries(L.boards)) {
      const n = createNode({ position: { x: b.x, y: b.y, z: b.z }, rotation: { x: 0, y: b.turn, z: 0 }, scale: { x: b.scale, y: b.scale, z: b.scale }, geometry: frames[key].flat });
      const frameGlow = createNode({ geometry: frames[key].glow, sightHidden: true }), faceGlow = createNode({ geometry: faces[key].glow, sightHidden: true });
      addChild(n, frameGlow, createNode({ geometry: faces[key].flat }), faceGlow);
      s.glass.push(frameGlow, faceGlow);
      HM.JETS[key].forEach((spot, i) => {
        const flight = miniJet(spot);
        addChild(n, flight);
        if (i === 0) { const streak = createNode({ geometry: HM.jetStreaks()[key], sightHidden: true }); addChild(flight, streak); s.glass.push(streak); }
        if (JET_STYLE[key] && JET_STYLE[key].spot === i) s.flyers.push(flyer(n, flight, spot, JET_STYLE[key]));
      });
      addChild(root, n);
      s.boards[key] = n;
      s.boardViews[key] = { title: key === "stats" ? "Lightning Jet on GitHub" : "Lightning Jet Timeline", help: "", canvas: document.createElement("canvas"), count: 1, index: 0, version: 0,
        caption: key === "stats" ? "Repository stats" : "Dated from the repository", note: "", wide: true, go() {},
        links: [{ href: `https://github.com/${BL.jetFeed.REPO}`, label: `Open ${BL.jetFeed.REPO} on GitHub ↗` }, { href: `https://github.com/${BL.jetFeed.REPO}/tree/v2`, label: "Follow Jet 2.0 on its v2 branch ↗" }] };
    }
    s.statsStars = createNode({ geometry: faces.stats.stars, sightHidden: true });
    s.statsFlag = createNode({ geometry: faces.stats.flag, sightHidden: true, visible: false });
    addChild(s.boards.stats, s.statsStars, s.statsFlag);
    s.glass.push(s.statsStars, s.statsFlag);
    // The arch round the launch tunnel's mouth with the hangar's plaque across its top (`HM.arch`): its lights dimmed
    // with the glass, its small parts and the plaque's face sorted nearer on Canvas 2D.
    const archParts = HM.arch(), archGlow = createNode({ geometry: archParts.glow, sightHidden: true }), plaque = archParts.picture;
    s.sign = createNode({ position: { x: plaque.x, y: plaque.y, z: plaque.z }, geometry: plaque.geometry, sightHidden: true, depthBias: -1 });
    addChild(root, createNode({ geometry: archParts.flat }), createNode({ geometry: archParts.detail, depthBias: DETAIL_BIAS }), archGlow, s.sign);
    s.glass.push(archGlow);
    // The door, the Factory's own stone arch turned to face in and set in the hangar's steel bulkhead, with the hall's
    // warm dark through it and its sign the way back.
    const door = FM.hangarDoor(), D = FM.HANGAR_DOOR;
    s.door = createNode({ position: { x: DOOR.x, y: DOOR.y, z: DOOR.z }, rotation: { x: 0, y: DOOR.turn, z: 0 } });
    s.doorStone = createNode({ geometry: door.arch });
    s.doorGlow = createNode({ geometry: door.glow, sightHidden: true });
    addChild(s.door, s.doorStone, createNode({ geometry: HM.doorBulkhead() }), s.doorGlow, createNode({ geometry: HM.hallGlimpse(), sightHidden: true }));
    // Through the shield, the Factory's hall as it stands, from the hall's own stand-in (`hangar-window.js`; WebGL only,
    // the glimpse staying behind it and in its place on Canvas 2D).
    if (renderer.kind !== "canvas2d") {
      const hall = FM.hubWindow(), h = FM.LAYOUT.hangar;
      s.window = BL.hangarWindow.create({ group: s.door, pieces: [hall.hall, hall.chamber, hall.fire], beyond: BL.hangarWindow.across(h.x, h.y, h.z, h.turn, DOOR.plane), plane: DOOR.plane });
    }
    sign(s.door, FM.label("LIGHTNING\nFACTORY", "", { height: 1.3 }), D.sign[0], D.sign[1], D.sign[2]);
    addChild(root, s.door);
    s.gate = { hum: 0, near: 0, phase: BL.labPhase.create(s.door, { x: DOOR.x, z: DOOR.z, ry: DOOR.turn, floorY: DOOR.y, room: { w: 4.4, h: 5, from: 0, to: 3.3 } }, OPENING, DOOR.plane, TINT) };
    // The launch shield across the tunnel's end, humming; it lets nothing through until Jet v2 flies.
    const launch = createNode({ position: { x: 0, y: 0, z: TUN.z1 } });
    addChild(root, launch);
    s.launch = { hum: 0, armed: true, phase: BL.labPhase.create(launch, { x: 0, z: TUN.z1, ry: 0, floorY: 0, room: { w: 2 * TUN.r, h: LAUNCH.ceilingY, from: 0, to: 1 } }, LAUNCH, 0, LAUNCH_TINT) };
    // The haze deepens down the runway, but the shield's shimmer still reads at the tunnel's end (`SHIELD_PIERCE`).
    for (const node of launch.children) node.geometry.fogPierce = SHIELD_PIERCE;
    const target = (n, kind, preset, radius) => {
      input.add(n, { kind, preset }, { radius });
      targets.push(n);
    };
    target(s.doorStone, "exit", null, 3);
    target(s.sign, "sign", "runway", 5);
    target(s.mouth, "mouth", "runway", 6);
    target(s.jet, "jet", "jet", 6);
    target(s.boards.stats, "stats", "boards", 4.6);
    target(s.boards.timeline, "timeline", "boards", 5.2);
    target(s.fixtures, "station", null, 1.2);
    target(s.forklift.body, "forklift", null, 2.6);
    // The button under its cover, ahead of the forklift round it.
    input.add(s.forklift.button, { kind: "forkliftButton", preset: null, priority: 1 }, { radius: 0.18 });
    input.add(s.forklift.key, { kind: "forkliftKey", preset: null, priority: 1 }, { radius: 0.07 });
    input.add(s.forklift.stick, { kind: "forkliftStick", preset: null, priority: 1 }, { radius: 0.12 });
    input.add(s.forklift.helm, { kind: "forkliftHorn", preset: null, priority: 1 }, { radius: 0.2 });
    targets.push(s.forklift.button, s.forklift.key, s.forklift.stick, s.forklift.helm);
    return s;
  };

  // The crew, gorillas in hard hats as the Factory's and the hangar's hi-vis vests, each pacing its post on the floor,
  // on the Jet's gangway or on a catwalk, kept to where an Ooga could walk at its height and held off rails, desks and
  // the Jet by their own breadth (`CREW_BODY`, half a gorilla's shoulders), and off the Ooga the visitor drives, as the
  // Oogas keep off them (each gorilla's `actor`, `CREW_HEIGHT` tall). Each paces to the next spot round its post it can
  // walk to all the way, tried `PACE_TRIES` times, so none presses on toward one past a rail; with none, it stands a
  // while.
  const CREW_BODY = 0.5, CREW_HEIGHT = 1.9, PACE_TRIES = 12;
  // Whether a gorilla's step from (fx, fz) to (nx, nz) at height y keeps clear of the driven Ooga, or at least goes no
  // nearer it.
  const clearOfOoga = (fx, fz, nx, nz, y) => {
    // The forklift's body first: no step deeper into one of its circles.
    const blocks = scene ? scene.forklift.blocks : NO_ACTORS;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i], r = CREW_BODY + b.radius, dn = Math.hypot(nx - b.x, nz - b.z);
      if (dn < r && dn < Math.hypot(fx - b.x, fz - b.z)) return false;
    }
    const o = people && people.player;
    if (!o) return true;
    const p = o.root.position, r = CREW_BODY + (o.bodyRadius || 0.35), dn = Math.hypot(nx - p.x, nz - p.z);
    return dn >= r || Math.abs(p.y - o.baseY - y) > 1.5 || dn >= Math.hypot(fx - p.x, fz - p.z);
  };
  const hireCrew = (s) => {
    const hat = FM.hardHat(), vest = HM.vest();
    s.crewActors = [];
    for (const [x, y, z, radius, heading] of LAYOUT.crew) {
      const walkable = (fx, fz, nx, nz) => Math.hypot(nx - x, nz - z) < radius + 0.4 && HM.supportAt(nx, nz, y) === y && HM.clearAt(nx, nz, y, CREW_BODY, fx, fz)
        && clearOfOoga(fx, fz, nx, nz, y) && !(scene.anomaly.keepsOut(nx, nz, y, CREW_HEIGHT, CREW_BODY) && !scene.anomaly.keepsOut(fx, fz, y, CREW_HEIGHT, CREW_BODY));
      const agent = BL.agent.create({ groundAt: () => y, walkable, form: "ape", x, z, heading, scale: 0.86 });
      // (the new body's vest is painted on: navy with two yellow bands)
      agent.wear.hat(hat, { position: { x: 0, y: 0.6, z: 0.05 } });
      if (agent.wear.fitted) agent.wear.outfit("hivis"); else addChild(agent.parts.torso, createNode({ geometry: vest }));
      const at = agent.root.position, target = [{ x, z }];
      const reaches = (tx, tz) => {
        const n = Math.ceil(Math.hypot(tx - at.x, tz - at.z) / 0.25);
        for (let i = 1; i <= n; i++) {
          if (!walkable(at.x + (tx - at.x) * (i - 1) / n, at.z + (tz - at.z) * (i - 1) / n, at.x + (tx - at.x) * i / n, at.z + (tz - at.z) * i / n)) return false;
        }
        return true;
      };
      agent.onIdle = () => {
        for (let k = 0; k < PACE_TRIES; k++) {
          const a = Math.random() * Math.PI * 2, r = radius * Math.sqrt(Math.random()), tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
          if (!reaches(tx, tz)) continue;
          target[0].x = tx; target[0].z = tz;
          agent.walk(target, Math.hypot(tx - at.x, tz - at.z) > radius * 0.8);
          return;
        }
        target[0].x = at.x; target[0].z = at.z;
        agent.walk(target);
      };
      addChild(root, agent.root);
      s.crew.push(agent);
      s.crewActors.push({ x, y, z, radius: CREW_BODY, height: CREW_HEIGHT });
    }
  };

  // The boards' lettering and their dialog pictures from the best reading there is, painted again whenever the feed
  // says it changed; a picture replaced leaves the GPU at the next housekeeping pass.
  const paintBoards = (s) => {
    const r = BL.jetFeed.reading();
    for (const key of Object.keys(LAYOUT.boards)) {
      if (s.boardText[key]) removeChild(s.boards[key], s.boardText[key]);
      s.boardText[key] = createNode({ geometry: HM.boardText(key, r), sightHidden: true });
      addChild(s.boards[key], s.boardText[key]);
      const view = s.boardViews[key];
      HM.paintBoard(key, view.canvas, r);
      view.note = HM.boardNote(r);
      view.version++;
    }
    const milestone = !!(r && r.milestones.length);
    s.statsStars.visible = !milestone;
    s.statsFlag.visible = milestone;
  };

  // Point lights, most important first so the lowest tier keeps them: the door's cyan, the hall's cool fill, the Jet's
  // two rims, the boards' blue, the tunnel mouth's and the launch shield's, and warm pools at the booth and over the
  // crew's desks (`HM.fixedLights`); the lanterns on the crates share what is left, the nearest the view first, each
  // reaching as far as `hangar-models.js` says and flickering like a flame, as the Factory shares its own.
  const LANTERN_GLOW = HM.LANTERN_GLOW, FIXED = 10;
  // The pool: the crates' lanterns, which flicker, and after them the command room's steady lamps.
  const lanternPool = models.cached(() => new Float32Array([...HM.fixtures().lights, ...HM.commandRoom().lamps]));
  const lanternCount = models.cached(() => HM.fixtures().lights.length / 4);
  const lamp = (i, x, y, z, radius, r, g, b) => {
    const o = i * 8, l = RENDER_OPTS.lights;
    l[o] = x; l[o + 1] = y; l[o + 2] = z; l[o + 3] = radius; l[o + 4] = r; l[o + 5] = g; l[o + 6] = b; l[o + 7] = 0;
  };
  const lightUp = () => {
    HM.fixedLights().forEach((l, i) => lamp(i, ...l));
    const spot = RENDER_OPTS.spotLight, [x, y, z] = KEY.at, dx = KEY.aim[0] - x, dy = KEY.aim[1] - y, dz = KEY.aim[2] - z, d = Math.hypot(dx, dy, dz);
    spot[0] = x; spot[1] = y; spot[2] = z; spot[3] = KEY.reach; spot[4] = dx / d; spot[5] = dy / d; spot[6] = dz / d;
    spot[7] = Math.cos(KEY.outer); spot[8] = KEY.color[0]; spot[9] = KEY.color[1]; spot[10] = KEY.color[2]; spot[11] = Math.cos(KEY.inner);
    for (let i = 0; i < 3; i++) { RENDER_OPTS.sky[i] = SKY[i]; RENDER_OPTS.ground[i] = GROUND[i]; RENDER_OPTS.fog[i] = HAZE[i]; }
    RENDER_OPTS.directStrength = DIRECT; RENDER_OPTS.ambientFloor = FLOOR;
    RENDER_OPTS.lightCount = Math.min(BL.glRenderer.POINT_LIGHT_CAPACITY, FIXED + lanternPool().length / 4);
  };
  // The crane's spot into the second spot light, as bright as its `level`; off at 0.
  const craneBeam = (b) => {
    const s = RENDER_OPTS.spotLight, B = CRANE_BEAM, h = clamp(b.y - B.gap, B.low, B.y);
    s[12] = b.x; s[13] = h; s[14] = b.z; s[15] = b.level > 0 ? h * B.range : 0;
    s[16] = 0; s[17] = -1; s[18] = 0; s[19] = h / Math.hypot(h, B.outer);
    s[20] = B.color[0] * b.level; s[21] = B.color[1] * b.level; s[22] = B.color[2] * b.level; s[23] = h / Math.hypot(h, B.inner);
  };
  let poolScore = null;
  // The shared slots go to the lanterns nearest the view, nearest first, by repeated minimum: no sort, no list; as dim
  // as an anomaly has the hall's lights (`dim`), the lanterns flickering and the command room's lamps steady.
  const glowNear = (elapsed, from, dim) => {
    const P = lanternPool(), n = P.length / 4, t = pilot.orbit.target, Lt = RENDER_OPTS.lights;
    if (!poolScore) poolScore = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const dx = P[i * 4] - t.x, dy = P[i * 4 + 1] - t.y, dz = P[i * 4 + 2] - t.z;
      poolScore[i] = dx * dx + dy * dy * 2 + dz * dz;
    }
    for (let slot = from; slot < RENDER_OPTS.lightCount; slot++) {
      let best = 0, bestD = Infinity;
      for (let i = 0; i < n; i++) if (poolScore[i] < bestD) { bestD = poolScore[i]; best = i; }
      poolScore[best] = Infinity;
      const k = (best < lanternCount() ? 0.9 + Math.sin(elapsed * 9.3 + best * 1.7) * 0.06 + Math.sin(elapsed * 23.7 + best * 5.3) * 0.04 : 1) * dim, w = slot * 8;
      Lt[w] = P[best * 4]; Lt[w + 1] = P[best * 4 + 1]; Lt[w + 2] = P[best * 4 + 2]; Lt[w + 3] = P[best * 4 + 3];
      Lt[w + 4] = LANTERN_GLOW[0] * k; Lt[w + 5] = LANTERN_GLOW[1] * k; Lt[w + 6] = LANTERN_GLOW[2] * k; Lt[w + 7] = 0;
    }
  };

  // The forklift's forks as a deck where (x, z) lies over them (`FORK_DECK`), at their top as the carriage stands, else
  // -Infinity.
  const forkTop = (x, z) => {
    if (!scene) return -Infinity;
    const f = scene.forklift, FL = BL.forkliftModels, D = FL.FORK_DECK, S = FL.SCALE, dx = x - f.x, dz = z - f.z;
    const lx = (dx * f.cs - dz * f.sn) / S, lz = (dx * f.sn + dz * f.cs) / S - FL.PLACES.face;
    return Math.abs(lx) <= D.x && lz >= D.tip && lz <= D.heel ? (FL.PLACES.lift + f.lift + D.top) * S : -Infinity;
  };
  // The forklift's own shape where it stands (`forkliftModels.columns`, with its carriage as it stands): `FORK_LOCAL` is
  // a point in its frame and units; `forkliftIn` how many of its columns a body of `radius` with its feet at `feet`
  // stands among, those rising more than a step above the feet and coming down below its head (FORKLIFT_HEAD up), as
  // the Jet's are counted; `forkliftTop` the highest of its tops a body of `radius` at (x, z) reaches a foot's breadth
  // over (FORKLIFT_FOOT), within a step of the feet, or -Infinity, so a body comes to rest on its counterweight, its deck or its roof,
  // and on an edge of them, as on a crate's.
  const FORKLIFT_HEAD = 1.8, FORKLIFT_FOOT = 0.25, FORK_LOCAL = { x: 0, z: 0 };
  const forkliftLocal = (f, x, z) => {
    const S = BL.forkliftModels.SCALE, dx = x - f.x, dz = z - f.z;
    FORK_LOCAL.x = (dx * f.cs - dz * f.sn) / S;
    FORK_LOCAL.z = (dx * f.sn + dz * f.cs) / S;
    return FORK_LOCAL;
  };
  // How far a point lies from the box [x0, x1] by [z0, z1].
  const offBox = (x, z, x0, x1, z0, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  const forkliftIn = (x, z, feet, radius) => {
    if (!scene) return 0;
    const f = scene.forklift, FL = BL.forkliftModels, S = FL.SCALE, C = FL.columns(), P = FL.PLACES, L = forkliftLocal(f, x, z);
    const r = radius / S, reach = (feet + HM.STEP) / S, head = (feet + FORKLIFT_HEAD) / S, U = C.U;
    let n = 0;
    const i0 = Math.max(0, Math.floor((L.x - r) / U) - C.i0), i1 = Math.min(C.ni - 1, Math.floor((L.x + r) / U) - C.i0);
    const k0 = Math.max(0, Math.floor((L.z - r) / U) - C.k0), k1 = Math.min(C.nk - 1, Math.floor((L.z + r) / U) - C.k0);
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
      const c = i * C.nk + k, bottom = C.bottom[c];
      if (bottom < 0 || C.top[c] <= reach || bottom >= head) continue;
      const cx = (i + C.i0) * U, cz = (k + C.k0) * U;
      if (offBox(L.x, L.z, cx, cx + U, cz, cz + U) < r) n++;
    }
    const R = C.roof;
    if (R.top > reach && R.bottom < head && offBox(L.x, L.z, -R.x, R.x, R.z0, R.z1) < r) n++;
    const lift = P.lift + f.lift;
    if (lift + 1.45 > reach && lift + 0.17 < head && offBox(L.x, L.z, -0.67, 0.67, P.face - 0.08, P.face + 0.27) < r) n++;
    return n;
  };
  const forkliftTop = (x, z, feet, radius) => {
    if (!scene) return -Infinity;
    const f = scene.forklift, FL = BL.forkliftModels, S = FL.SCALE, C = FL.columns(), L = forkliftLocal(f, x, z);
    const r = Math.max(FORKLIFT_FOOT, radius - FORKLIFT_FOOT) / S, reach = (feet + HM.STEP) / S, U = C.U;
    let best = -Infinity;
    const i0 = Math.max(0, Math.floor((L.x - r) / U) - C.i0), i1 = Math.min(C.ni - 1, Math.floor((L.x + r) / U) - C.i0);
    const k0 = Math.max(0, Math.floor((L.z - r) / U) - C.k0), k1 = Math.min(C.nk - 1, Math.floor((L.z + r) / U) - C.k0);
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
      const top = C.top[i * C.nk + k], cx = (i + C.i0) * U, cz = (k + C.k0) * U;
      if (top > best && top <= reach && offBox(L.x, L.z, cx, cx + U, cz, cz + U) < r) best = top;
    }
    const R = C.roof;
    if (R.top > best && R.top <= reach && offBox(L.x, L.z, -R.x, R.x, R.z0, R.z1) < r) best = R.top;
    return best * S;
  };
  // Whether a step from (ax, az) to (bx, bz) with the feet at y keeps a body `radius` round out of the forklift, or
  // among no more of its columns than it was, so a body that ends up in it (a jump, the forklift driven up) walks out.
  const forkliftClear = (ax, az, bx, bz, y, radius) => {
    const now = forkliftIn(bx, bz, y, radius);
    if (now === 0) return true;
    const was = forkliftIn(ax, az, y, radius);
    return was > 0 && now <= was;
  };
  // The ground: the hall's (a crate's or a chest's top under whatever part of the body reaches over it), the forks'
  // within a step of the feet, or the forklift's own tops (`forkliftTop`). On foot the walker keeps out of the hall's
  // boxes and the forklift, and never drops more than a step, so the edges of the forks and the forklift's tops hold as
  // a deck's.
  const groundFor = (x, z, feet, high, actor) => {
    const radius = actor ? actor.bodyRadius || 0.35 : 0, ground = HM.supportAt(x, z, feet, radius), forks = forkTop(x, z), body = forkliftTop(x, z, feet, radius);
    return Math.max(ground, forks <= feet + HM.STEP ? forks : -Infinity, body);
  };
  const walkableFor = (ax, az, bx, bz, y, height, actor) => {
    const radius = actor.bodyRadius || 0.35, steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2));
    for (let i = 1; i <= steps; i++) {
      const x = ax + (bx - ax) * i / steps, z = az + (bz - az) * i / steps, px = ax + (bx - ax) * (i - 1) / steps, pz = az + (bz - az) * (i - 1) / steps;
      const floor = groundFor(x, z, y, 0, actor), feet = Math.max(y, floor);
      if (floor < y - HM.STEP || !HM.clearAt(x, z, feet, radius, px, pz) || !forkliftClear(px, pz, x, z, feet, radius)) return false;
    }
    return true;
  };
  // A reload of this tab stands where the Ooga stood (visit-spot.js), while the floor is still there to walk on from.
  const stoodAt = (ctx) => {
    const spot = ctx.from === null && !ctx.place ? BL.visitSpot.take("hangar", "") : null;
    return spot && Math.abs(groundFor(spot.x, spot.z, spot.y, spot.y, avatar) - spot.y) < 0.05 && BL.visitSpot.holds(spot, walkableFor, avatar) ? spot : null;
  };
  // In the air, the same clearance without the floor within a step, as the Factory keeps it, so a jump carries an Ooga
  // over a deck's rail and it drops to whatever is below; on foot the edges still hold. A crate or a chest blocks the
  // whole body in the air (a step's foot's breadth is for walking), and the forklift holds in the air as on foot, a
  // top within a step of the feet a ledge to land on.
  const flyableFor = (ax, az, bx, bz, y, height, actor) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2)), radius = actor.bodyRadius || 0.35;
    for (let i = 1; i <= steps; i++) {
      const x = ax + (bx - ax) * i / steps, z = az + (bz - az) * i / steps, px = ax + (bx - ax) * (i - 1) / steps, pz = az + (bz - az) * (i - 1) / steps;
      if (!HM.clearAt(x, z, y, radius, px, pz, false) || !forkliftClear(px, pz, x, z, y, radius)) return false;
    }
    return true;
  };
  // There is no banana pile in here. Space must jump even when the rifle needs ammunition.
  const reloadPolicy = { near: () => false, available: () => false };
  const clipProjectileTarget = (from, to) => {
    let clipped = scene.gate.phase.ripples.absorb(from.x, from.y, from.z, to);
    if (scene.launch.phase.ripples.absorb(from.x, from.y, from.z, to)) clipped = true;
    return clipped;
  };
  const absorbProjectile = (ax, ay, az, point, dt) => {
    const bx = point.x, by = point.y, bz = point.z;
    let hit = scene.gate.phase.ripples.absorb(ax, ay, az, point) ? scene.gate.phase.ripples : null;
    if (scene.launch.phase.ripples.absorb(ax, ay, az, point)) hit = scene.launch.phase.ripples;
    return !!hit && hit.cross(ax, ay, az, bx, by, bz, dt);
  };
  // The door's passage, where the view may stand behind whoever comes in; and the launch tunnel, where it may follow
  // whoever walks down it.
  const inDoorway = (p) => Math.abs(p.x - DOOR.x) < DOOR.half && p.z > HALL.front - 2.5 && p.y > DOOR.y && p.y < DOOR.y + DOOR.top;
  const inTunnel = (p) => p.z < HALL.back + 2;
  // Past the front wall's face into the command room, `gap` in from its ends, and no higher than a little over its
  // ceiling, so a view that rises there stays in the room while one over the left catwalk stays in the hall.
  const inCommand = (p, gap) => p.z > HM.COMMAND.front - gap && p.y < HM.COMMAND.top + 2 && p.x > HM.COMMAND.x0 + gap && p.x < HM.COMMAND.x1 - gap;
  // Whether the view's target stands in the command room, and whether the line from it to the eye passes through the
  // room's door while it stands open, so the view may only cross the room's front through the door.
  const inCommandRoom = (t) => t.z > HM.COMMAND.front && t.y < HM.COMMAND.top && t.x > HM.COMMAND.x0 && t.x < HM.COMMAND.x1;
  const throughCommandDoor = (t, p) => {
    const K = HM.COMMAND, dz = p.z - t.z;
    if (!scene || scene.commandOpen < 0.6 || Math.abs(dz) < 1e-3) return false;
    const k = (K.front + 0.1 - t.z) / dz;
    if (k < 0 || k > 1) return false;
    return Math.abs(t.x + (p.x - t.x) * k - K.doorX) < K.door / 2 - 0.2 && t.y + (p.y - t.y) * k < K.doorH - 0.2;
  };

  const enter = (ctx) => {
    ({ renderer, game, world, go, agentPlay } = ctx);
    ctx2canvas = ctx.canvas;
    camera = createCamera({ fov: 55, near: 0.3, far: 700 });
    root = createNode();
    hud = hudMod.create({ roster: contributors.activeRoster });
    hud.setAreaLabel("LF");
    hooks = {};
    input = interactMod.create({ canvas: ctx.canvas, renderer, camera, hooks });
    const clampTarget = (p) => {
      p.y = clamp(p.y, 0.5, HALL.h - 3);
      if (inDoorway(p)) { p.z = Math.min(p.z, DOOR.z + 2); return; }
      if (inTunnel(p)) {
        p.x = clamp(p.x, -TUN.r + 2, TUN.r - 2);
        p.y = Math.min(p.y, TUN.y + TUN.r - 2.5);
        p.z = Math.max(p.z, TUN.holdShort - 1);
        return;
      }
      if (inCommand(p, 0.6)) {
        p.x = clamp(p.x, HM.COMMAND.x0 + 0.6, HM.COMMAND.x1 - 0.6);
        p.y = Math.min(p.y, HM.COMMAND.top - 0.6);
        p.z = Math.min(p.z, HM.COMMAND.back - 0.6);
        return;
      }
      p.x = clamp(p.x, HALL.x0 + 3, HALL.x1 - 3);
      p.z = Math.min(p.z, HALL.front - 2);
    };
    // Inside the walls, clear of the ribs that stand out of the side walls (`WALL_GAP`); the door's passage lets the eye
    // nearer the front, the command room into itself, and the launch tunnel lets it on down the runway, inside its
    // frames and short of the shield.
    const clampCamera = (p) => {
      p.y = clamp(p.y, 0.6, HALL.h - 1.5);
      if (inDoorway(p)) { p.z = Math.min(p.z, DOOR.z + 3); return; }
      if (p.z < HALL.back + SHELL.face + WALL_GAP) {
        p.x = clamp(p.x, -TUN.r + 1.5, TUN.r - 1.5);
        p.y = Math.min(p.y, TUN.y + TUN.r - 1.8);
        p.z = Math.max(p.z, TUN.z1 + 1.5);
        return;
      }
      // With the target in the command room the eye stays in it, but where it looks back out through the open door;
      // with the target in the hall the eye stays in the hall, but where it looks in through the open door.
      const t = pilot && pilot.orbit.target;
      if (t && (inCommandRoom(t) ? !throughCommandDoor(t, p) : inCommand(p, WALL_GAP) && throughCommandDoor(t, p))) {
        p.x = clamp(p.x, HM.COMMAND.x0 + WALL_GAP, HM.COMMAND.x1 - WALL_GAP);
        p.y = Math.min(p.y, HM.COMMAND.top - 0.4);
        p.z = clamp(p.z, HM.COMMAND.front + WALL_GAP, HM.COMMAND.back - WALL_GAP);
        return;
      }
      p.x = clamp(p.x, HALL.x0 + SHELL.face + SHELL.rib + WALL_GAP, HALL.x1 - SHELL.face - SHELL.rib - WALL_GAP);
      p.z = Math.min(p.z, HALL.front - SHELL.face - WALL_GAP);
    };
    pilot = pilotMod.create({
      // The visitor's view, combat and weapon come in from the last scene and go on to the next (pilot.js `carried`).
      carry: true,
      renderer, canvas: ctx.canvas, camera, hud, presets: PRESETS, landing: "entrance", pitch: PITCH, dist: DIST,
      follow: FOLLOW, clampTarget, clampCamera, ceilingAt: () => HALL.h - 1.5, coarse: COARSE, mayPossess,
      close: { eyeHeight: 1.1, eyeRatio: 0.95, eyeForward: 0.16, pitch: [-1.35, 1.35], trailingDist: 4, orbitDist: 5, maxStep: 0.6, groundAt: (x, z) => HM.supportAt(x, z, feetOf()) }
    });
    const tipFor = (hit) => TIPS[hit.owner.kind] ? TIPS[hit.owner.kind][0] : "";
    Object.assign(hooks, {
      onHover: (hit, p) => {
        if (hit) hud.tooltip.show(tipFor(hit), p.x, p.y);
        else hud.tooltip.hide();
      },
      onHoverMove: (hit, p) => hud.tooltip.show(tipFor(hit), p.x, p.y),
      onTap: (hit) => {
        if (!hit) return;
        const o = hit.owner;
        // A tap on Tess while she watches the faint shape: she leaves it be and answers as she would at work.
        if (o.kind === "tess") { if (scene.tessFor === "shimmer") { scene.unsettled.reset(); scene.guide.lend(null); scene.tessFor = null; } return scene.guide.tap(); }
        if (scene.guide.holding) return;
        if (o.kind === "exit") return leaveHangar();
        if (o.kind === "stats" || o.kind === "timeline") return hud.openBoard(scene.boardViews[o.kind]);
        if (o.kind === "firetest" && scene.fire.near && scene.fire.press()) return;
        if (o.kind === "sis" && scene.sis.near && scene.sis.poke()) return;
        if (o.kind === "terminal" && scene.terminals.near && scene.terminals.press()) return;
        if (o.kind === "keypad" && scene.keypad.press()) return;
        if (o.kind === "monitor" && scene.terminals.tapMonitor(o.desk, o.monitor)) return;
        if (o.kind === "forkliftButton") return pressButton(scene.forklift, people && people.player);
        if (o.kind === "forkliftKey") return turnKey(scene.forklift, people && people.player);
        if (o.kind === "forkliftStick") return workStick(scene.forklift, people && people.player);
        if (o.kind === "forkliftHorn") return honk(scene.forklift, people && people.player, true);
        if (o.preset) pilot.goPreset(o.preset);
        if (TIPS[o.kind]) hud.toast(TIPS[o.kind][1]);
      },
      ...pilot.hooks
    });
    hud.setDestinations(Object.keys(VIEW_NAMES), VIEW_NAMES);
    hud.setAreaLabel("Lightning Jet Hangar");
    hud.el.modeDestination.title = "Lightning Jet Hangar · choose a viewpoint";
    hud.el.modeDestinationLabel.textContent = "Lightning Jet Hangar views. Open Map to choose a viewpoint";
    const presetView = (name) => {
      if (leaving || scene.guide.holding || !VIEW_NAMES[name]) return false;
      pilot.goPreset(name);
      hud.setDetachedView(name, true);
      return true;
    };
    hud.onPreset(presetView);
    hud.onAction((action, value) => {
      if (action === "leave") leaveHangar();
      else if (action === "reset-view") pilot.resetCamera();
      else if (action === "mode-preset") return presetView(value);
      else if (action === "act") pilot.action();
      else if (action === "hangar-mute") soundPanel.toggle();
      else if (!leaving && action.startsWith("mode-")) pilot.modeAction(action);
    });
    hud.setStats(game.state);
    fx = fxMod.create({ root, input, hooks, hud, game, world, renderer, camera, overlay: ctx.overlay, tickerAt: { x: 0, y: 10, z: 0 } });
    dust = BL.dressing.motes({ count: 220, span: 26, low: 0.5, high: 13 });
    addChild(root, dust.node);
    scene = build();
    buildSpace(scene);
    hireCrew(scene);
    const F = LAYOUT.fireTest, exits = JM.EXHAUST;
    audio = BL.hangarAudio.create({ door: { x: DOOR.x, y: DOOR.y + 2, z: DOOR.z }, launch: { x: 0, y: TUN.y, z: TUN.z1 }, tunnel: { y: TUN.y, z0: TUN.z0, z1: TUN.z1 },
      booth: { x: F.x, y: 2, z: F.z }, engines: { x: LAYOUT.jet.x, y: exits[0].y, z: LAYOUT.jet.z + exits[0].z + 2, gap: Math.abs(exits[0].x) }, gear: { x: LAYOUT.jet.x, y: 0.5, z: LAYOUT.jet.z + NOSE_GEAR }, projector: HM.projector().lens, screen: HM.filmScreen().picture,
      forklift: { x: LAYOUT.forklift.x, y: 1.6, z: LAYOUT.forklift.z } });
    audio.watchCrane(scene.crane.sound);
    // The engine static fire test's booth beside the runway (`hangar-fire.js`), and its settings: the Sound
    // button opens the hangar's sound panel, its level and the pad's vibration.
    scene.fire = BL.hangarFire.create({ root, jet: scene.jet, nozzles: scene.jet.children[0] || null, fx, audio, hold: (on) => {
      pilot.setActive(!on);
      pilot.setExternalControl(on);
    }, toast: hud.toast, busy: () => !!scene.anomaly && scene.anomaly.playing || !!scene.meltdown && scene.meltdown.active || !!scene.network && scene.network.active });
    input.add(scene.fire.body, { kind: "firetest", preset: null }, { radius: 1.6 });
    targets.push(scene.fire.body);
    soundPanel = openSoundPanel();
    // Kortik's Sis, the hangar's chief engineer (`sis.js`).
    scene.sis = BL.sis.create({ fx, audio, fire: scene.fire, jet: scene.jet, toast: hud.toast, blocks: () => scene.forklift.blocks,
      avoid: (x, z, feet, height, radius) => !!scene.anomaly && scene.anomaly.keepsOut(x, z, feet, height, radius), quieted: () => !!scene.network && scene.network.quiet });
    addChild(root, scene.sis.node, scene.sis.props);
    input.add(scene.sis.body, { kind: "sis", preset: null }, { radius: 1.2 });
    targets.push(scene.sis.body);
    // The Jet acting up on its own now and then (`hangar-anomaly.js`): not on a test page unless `anomaly=` asks, which
    // under debug also sets the wait between them, s. It asks whether any Ooga stands on the Jet (`jetRidden`), and
    // whether anything that walks the hall comes near it (`nearJet`).
    const every = DEBUG ? Number(params.get("anomaly")) : NaN;
    // A fire in one of the rooms on the catwalks' level and its operator putting it out (`hangar-room-fire.js`), which
    // the lightning lights now and then: the control room, whose operator is the crew's last post, and the crew's rooms
    // on the right wall, whose operators' posts come just before it.
    const side = HM.sideRooms(), first = LAYOUT.crew.length - 1 - side.length;
    scene.roomFire = BL.hangarRoomFire.create({ root, fx, audio, rooms: [{ spots: HM.controlRoom().spots, gorilla: scene.crew[LAYOUT.crew.length - 1] }, ...side.map((r, i) => ({ spots: r.spots, gorilla: scene.crew[first + i] }))] });
    scene.anomaly = BL.hangarAnomaly.create({ root, fire: scene.fire, sis: scene.sis, fx, audio, jet: scene.jet, stage: JET_STAGE, room: scene.roomFire, auto: !params.has("nosim") || every > 0, gap: every > 0 ? every : null, riders: () => jetRidden(), near: (test) => nearJet(test), busy: () => scene.meltdown.active || !!scene.shimmer && scene.shimmer.holding || !!scene.network && scene.network.quiet });
    // Now and then a worker in one of the crew's rooms has had enough, and runs down to pound on the Jet
    // (`hangar-meltdown.js`), with nothing else going on: not on a test page unless `meltdown=` asks, which under debug
    // also sets the wait between them, s.
    const fed = DEBUG ? Number(params.get("meltdown")) : NaN;
    scene.meltdown = BL.hangarMeltdown.create({ root, fx, audio, sis: scene.sis, rooms: side.map((r, i) => ({ spots: r.spots, gorilla: scene.crew[first + i], door: scene.roomDoors[i], shut: r.door.turn })),
      // Tess, to break up the fight, when nobody else has her.
      tess: { free: () => !scene.guide.lent && !scene.guide.holding, lend: (drive) => { scene.guide.lend(drive); scene.tessFor = drive ? "meltdown" : null; } },
      busy: () => leaving || scene.anomaly.playing || scene.fire.t >= 0 || scene.roomFire.burning || scene.sis.rampaging || scene.guide.lent || !!scene.shimmer && scene.shimmer.holding || !!scene.network && scene.network.quiet,
      blocker: () => people && people.player, auto: !params.has("nosim") || fed > 0, gap: fed > 0 ? fed : null });
    // The terminals by the runway and the film show they start (`hangar-terminals.js`), its mood page reading hers.
    scene.terminals = BL.hangarTerminals.create({ root, audio, mood: () => scene.sis.mood, toast: hud.toast });
    for (const n of scene.terminals.nodes) {
      input.add(n, { kind: "terminal", preset: null }, { radius: 0.8 });
      targets.push(n);
    }
    // The crew's desks' monitors, each turned on to its next picture by a tap from in front of its desk.
    scene.terminals.monitors.forEach((pair, desk) => pair.forEach((n, monitor) => {
      input.add(n, { kind: "monitor", preset: null, desk, monitor }, { radius: 0.35 });
      targets.push(n);
    }));
    // The rooms' door keypads (`hangar-keypad.js`), dimmed with the glass; the Ooga stands still while one is open, and
    // Tess, if she is coming over or offering, goes back to work.
    const pads = [{ ...HM.controlRoom().keypad, name: "Control room" }, ...HM.sideRooms().map((r, i) => ({ ...r.keypad, name: `Crew room ${i + 1}` })),
      { ...HM.commandRoom().keypad, name: "Command & Observation", bias: DETAIL_BIAS - 0.2 }];
    scene.keypad = BL.hangarKeypad.create({ audio, hud, pads, hold: (on) => {
      if (on) scene.guide.escape();
      pilot.setActive(!on);
    }, across: (x, y, z) => {
      const at = renderer.project(x, y, z, KEYPAD_AT);
      return at ? at.x / renderer.size.width : 0.5;
    } });
    for (const n of scene.keypad.nodes) {
      addChild(root, n);
      scene.glass.push(n);
      input.add(n, { kind: "keypad", preset: null }, { radius: 0.3 });
      targets.push(n);
    }
    input.add(scene.terminals.projector, { kind: "projector", preset: null }, { radius: 1.2 });
    input.add(scene.terminals.screen, { kind: "screen", preset: null }, { radius: 4.5 });
    targets.push(scene.terminals.projector, scene.terminals.screen);
    // Tess, the Factory's guide, helping out in here (`hangar-guide.js`): she greets whoever walks in once a page and
    // shows them round, answers questions about the Jet, and flies to distract Kortik's Sis while she smashes it. Her
    // beam finds Sis wherever she is (`sisHead`), and the projector and its screen.
    scene.sisHead = { x: 0, y: 0, z: 0 };
    scene.guide = BL.hangarGuide.create({
      parent: root, input, fx, camera, pilot, visitor: () => people && people.player, world, hud, coarse: COARSE, landing: true,
      quality: () => renderer.quality, busy: () => leaving || scene.fire.t >= 0 || scene.keypad.open >= 0,
      targets: { sis: [scene.sisHead], show: [HM.projector().lens, HM.filmScreen().picture] }
    });
    scene.distraction = BL.hangarGuide.distraction(scene.sis);
    // Now and then, a faint shape gathering and coming apart in the air where the visitor is looking
    // (`hangar-shimmer.js`), which the anomalies and a worker's meltdown wait on: not on a test page unless `shimmer=`
    // asks, which under debug also sets the wait before each, s.
    const glints = DEBUG ? Number(params.get("shimmer")) : NaN;
    scene.shimmer = BL.hangarShimmer.create({ root, audio, camera, renderer, coarse: COARSE, auto: !params.has("nosim") || glints > 0, gap: glints > 0 ? glints : null,
      busy: () => leaving || scene.anomaly.playing || scene.fire.t >= 0 || scene.meltdown.active || scene.roomFire.burning || scene.sis.rampaging || scene.sis.brawling
        || scene.tessFor !== "shimmer" && (scene.guide.lent || scene.guide.holding || scene.guide.state.phase !== "work") || scene.terminals.showing || scene.keypad.open >= 0 || !!scene.network && scene.network.quiet && !scene.network.active,
      ooga: () => people && people.player, guide: () => scene.guide.root.position, clear: clearOf });
    // The network, walked up to (`netLife`); on a debug page in density `b` with `network=b`, its haze pulled in with
    // `netfog=1`, or played with Shift+N.
    scene.network = BL.hangarNetwork.create({ root, renderer, camera, onStop: (early) => { if (audio) { audio.strain(1, 0); if (early) audio.outage(null); } } });
    scene.netDefer = 0;
    if (DEBUG && params.get("network") === "b") scene.network.density = "b";
    if (DEBUG && params.get("netfog") === "1") scene.network.fog = true;
    scene.netShow = -1; scene.netFrom = 0; scene.netUsed = true;
    // Tess notices the shape if she is near it and free when she would notice it, and glances at it, looks it over or is
    // puzzled by it.
    scene.unsettled = BL.hangarGuide.unsettled(scene.shimmer, camera);
    // The repository's reading: read from GitHub on the first visit a page life, unless the cache holds a fresh one.
    unsubscribeFeed = BL.jetFeed.subscribe(() => { boardsDirty = true; });
    if (!params.has("nosim") && params.get("jet") !== "0") BL.jetFeed.load();
    paintBoards(scene);
    boardsDirty = false;
    // The visitor's Ooga: `character=` on a page that opens here, else the one the hall handed over, else their own or
    // assigned one (`preferredCharacter`): there is no view without one.
    const asked = ctx.from === null ? new URLSearchParams(location.search).get("character")?.trim().toLowerCase() : null;
    // Walked in through the hall's side of the door, the hangar comes on under the hall's last frame, which dissolves away.
    const crossing = ctx.from === "factory" ? world.hangarCrossing : null;
    world.hangarCrossing = null;
    Object.assign(walk, { phase: 0, through: false, beat: 0, grab: false, still: crossing ? 1 : 0, hold: crossing ? BL.factoryWindow.GLIDE.still : 0, settle: false });
    canvas = ctx.canvas;
    const named = asked ? contributors.roster.find((c) => c.name.toLowerCase() === asked) : null;
    const assigned = BL.net.preferredCharacter();
    const picked = named || world.pilot && contributors.roster.find((c) => c.name === world.pilot)
      || assigned && contributors.roster.find((c) => c.name === assigned.handle) || null;
    const playerName = picked && !BL.net.mayDrive(picked.name) ? picked.name : null;
    world.pilot = null;
    if (playerName) {
      // Keep the visitor's weapons and magazines across the doorway, as the hall does.
      playerWorld = { level: 0, weapons: world.weapons, magazine: world.magazine };
      const shared = { root, input, hud, game, world: playerWorld, playerName, weaponsEnabled: true, fx, viewYaw: 0, outsideActors, outsideActorHeight: BL.remotePlayers.BODY_HEIGHT, groundAt: groundFor, walkable: walkableFor, flyable: flyableFor, clipProjectileTarget, absorbProjectile, reloadPolicy,
        useNear: (x, z, reach, feet) => scene.keypad.useNear() || scene.fire.useNear(x, z, reach, feet) || scene.terminals.useNear(x, z, reach, feet) || scene.sis.useNear() || getIn(scene.forklift, people.player) };
      shared.onModelChange = () => {
        if (!avatar) return;
        scene.gate.phase.body.refresh(avatar.root);
        scene.launch.phase.body.refresh(avatar.root);
      };
      people = shared.crew = BL.crew.create(shared);
      world.weapons = playerWorld.weapons;
      world.magazine = playerWorld.magazine;
      pilot.bind(shared);
      avatar = people.cavemen.get(playerName);
      // In as it left the last scene (pilot.js `arrive`); with nothing carried, armed for the next scene with weapons.
      // The hangar has none, so what it came in with waits parked until it leaves.
      if (!pilot.arrive(avatar)) people.selectWeapon(avatar.weapon.selectedSlot, avatar);
      people.parkWeapons(avatar);
      pilot.refreshCombat();
      if (crossing) walkIn(crossing);
      else {
        const stood = stoodAt(ctx), at = arrival();
        pilot.navigate(stood ? { yaw: stood.yaw - Math.PI, pitch: at.pitch, dist: at.dist, position: stood } : at);
      }
      const heads = Math.max(avatar.headOpen.verts.length, avatar.headClosed.verts.length);
      scene.gate.phase.body.track(avatar.root, avatar.traits.height * 2, heads);
      scene.launch.phase.body.track(avatar.root, avatar.traits.height * 2, heads);
    }
    unsubscribeAccount = BL.net.subscribe(accountChanged);
    // Other signed-in players in the hangar, as the Oogas they drive.
    remotes = BL.remotePlayers.create({ root, crew: people, fx, unarmed: true });
    // The driven Ooga's own footsteps, heard by this page alone (footsteps.js).
    footsteps = BL.footsteps.create();
    // The page's one factory node goes on with the hall's show while the visitor is in here.
    node = BL.factoryFeed.node(world);
    lightUp();
    leaving = actPrompt = false;

    hangarScene.root = root;
    hangarScene.camera = camera;
    hangarScene.input = input;
    hangarScene.debug = {
      hud, camera, controls: pilot.controls, pilot, crew: people, cavemen: people ? people.cavemen : null,
      hangar: { layout: LAYOUT, feed: BL.jetFeed, get scene() { return scene; }, get avatar() { return avatar; }, get audio() { return audio; }, get fire() { return scene && scene.fire; }, get sis() { return scene && scene.sis && scene.sis.debug; }, get anomaly() { return scene && scene.anomaly && scene.anomaly.debug; }, get roomFire() { return scene && scene.roomFire && scene.roomFire.debug; }, get meltdown() { return scene && scene.meltdown && scene.meltdown.debug; }, get shimmer() { return scene && scene.shimmer && scene.shimmer.debug; }, get network() { return scene && scene.network && scene.network.debug; }, get terminals() { return scene && scene.terminals && scene.terminals.debug; }, get keypad() { return scene && scene.keypad && scene.keypad.debug; }, get crane() { return scene && scene.crane && scene.crane.debug; }, get guide() { return scene && scene.guide; } }
    };
  };
  const feetOf = () => avatar ? avatar.root.position.y - avatar.baseY : 0;

  // The hangar's sound panel, from its Sound button: the sound on or off, its level, and how hard a pad vibrates in the
  // static fire test, each kept in this browser (`hangarAudio`'s and `gamepad`'s own keys). A press outside closes it;
  // the press on the Sound button that closed it does not open it again.
  const openSoundPanel = () => {
    const panel = document.getElementById("hangar-sound"), onOff = document.getElementById("hangar-sound-toggle");
    const volume = document.getElementById("hangar-volume"), vibration = document.getElementById("hangar-vibration");
    let closedAt = -Infinity;
    // How far along its track a slider's amber runs (the stylesheet's `--fill`).
    const fill = (range) => range.style.setProperty("--fill", `${range.value}%`);
    const show = () => {
      onOff.textContent = audio.muted ? "Sound off" : "Sound on";
      onOff.setAttribute("aria-pressed", String(!audio.muted));
      volume.value = String(Math.round(audio.volume * 100));
      vibration.value = String(Math.round(BL.gamepad.strength * 100));
      fill(volume); fill(vibration);
    };
    const onToggle = () => {
      audio.setMuted(!audio.muted);
      show();
      onOff.blur();
    };
    const onVolume = () => { audio.setVolume(Number(volume.value) / 100); fill(volume); };
    // A taste of the new strength, on a pad that has one.
    const onVibration = () => {
      BL.gamepad.setStrength(Number(vibration.value) / 100); fill(vibration);
      BL.gamepad.rumble(0.6, 0.6, 160);
    };
    const blur = (e) => e.target.blur();
    const close = () => {
      if (!panel.hidden) closedAt = performance.now();
      panel.hidden = true;
    };
    onOff.addEventListener("click", onToggle);
    volume.addEventListener("input", onVolume);
    vibration.addEventListener("input", onVibration);
    volume.addEventListener("change", blur);
    vibration.addEventListener("change", blur);
    hud.dismissOutside(panel, close);
    return {
      toggle: () => {
        if (!panel.hidden) return close();
        if (performance.now() - closedAt < 400) return;
        show();
        panel.hidden = false;
      },
      dispose: () => {
        panel.hidden = true;
        onOff.removeEventListener("click", onToggle);
        volume.removeEventListener("input", onVolume);
        vibration.removeEventListener("input", onVibration);
        volume.removeEventListener("change", blur);
        vibration.removeEventListener("change", blur);
      }
    };
  };

  // A phase plane's hum: its glow follows, and it ripples now and then across its opening.
  const hum = (g, opening, dt, elapsed, gap) => {
    g.phase.update(dt, elapsed);
    g.phase.body.update(dt);
    g.phase.body.time = g.phase.ripples.time;
    g.hum -= dt;
    if (g.hum <= 0) {
      g.hum = gap + Math.random() * gap * 2;
      g.phase.ripples.pulse(opening.minX + Math.random() * (opening.maxX - opening.minX), opening.floorY + Math.random() * (opening.ceilingY - opening.floorY), 0);
    }
  };
  const update = (dt, elapsed) => {
    const s = scene, drivenHere = people && people.player;
    const previousX = avatar ? avatar.root.position.x : 0, previousZ = avatar ? avatar.root.position.z : 0;
    // The hall's last frame dissolves away once the hangar has taken over.
    if (walk.still > 0 && (walk.hold -= dt) <= 0) walk.still = Math.max(0, walk.still - dt / BL.factoryWindow.GLIDE.dissolve);
    s.fire.unshake(camera);
    // A movement ends Tess's tour before the pilot reads it, so it moves the Ooga this frame (hub-guide.js).
    s.guide.yieldToMovement();
    pilot.readInput(dt);
    // The guide owns movement until it restores the doorway view and held keys.
    if (walk.phase) doorStep(dt);
    if (people) people.update(dt, elapsed);
    // The Ooga driven here never rests inside a crate or a chest (`hangarModels.pushOut`).
    if (drivenHere && !drivenHere.camp.seat) HM.pushOut(drivenHere.root.position, drivenHere.root.position.y - drivenHere.baseY, drivenHere.bodyRadius || 0.35);
    // The Jet acting up on its own, driving the engines before the static fire test burns them; then the test, after
    // the crew has moved, so a presser it knocks down lies where the crew left them.
    s.anomaly.update(dt);
    s.roomFire.update(dt);
    s.meltdown.update(dt);
    s.fire.update(dt, drivenHere);
    pressLife(s.forklift, dt);
    powerLife(s.forklift, dt);
    forkLife(s.forklift, dt);
    steerLife(s.forklift, dt);
    driveLife(s.forklift, dt);
    audio.forkliftWork(Math.abs(s.forklift.speed) / DRIVE.forward, s.forklift.lifting ? 1 : 0);
    s.sis.update(dt, drivenHere, camera.position);
    s.terminals.update(dt, drivenHere);
    s.keypad.update(dt, drivenHere);
    // Kortik's Sis smashing the Jet brings Tess over to distract her, whatever she was doing; it over, she goes back.
    // A worker's meltdown borrows her too, to break up its fight (`tessFor` says who has her).
    const sp = s.sis.node.position;
    s.sisHead.x = sp.x; s.sisHead.y = sp.y + 0.9; s.sisHead.z = sp.z;
    if (s.sis.rampaging && !s.guide.lent) { s.guide.lend(s.distraction.drive); s.tessFor = "sis"; s.sis.distract(s.guide.root.position); }
    else if (!s.sis.rampaging && s.tessFor === "sis") { s.distraction.done(); s.guide.lend(null); s.tessFor = null; s.sis.distract(null); }
    // The faint shape in the air catches her eye: lent to it while it shows, if it is near her, in her sight, and she is
    // free to notice it, back once she is done with it.
    if (!s.guide.lent && !s.guide.holding && s.guide.state.phase === "work" && s.unsettled.due(s.guide.root.position)) { s.guide.lend(s.unsettled.drive); s.tessFor = "shimmer"; }
    else if (s.tessFor === "shimmer" && s.unsettled.over) { s.unsettled.reset(); s.guide.lend(null); s.tessFor = null; }
    seatViewBack(drivenHere);
    pilot.update(dt);
    s.guide.update(dt, elapsed);
    s.fire.view(camera);
    if (s.window) s.window.update(camera);
    s.shimmer.update(dt, elapsed);
    netLife(s, dt, elapsed);
    // The hall's hum hears from the Ooga driven here, or from the view's target.
    const ear = people && people.player, at = ear ? ear.root.position : pilot.orbit.target;
    audio.listen(at.x, ear ? at.y - ear.baseY + 1.4 : at.y, at.z, camera.target.x - camera.position.x, camera.target.z - camera.position.z);
    audio.update(dt);
    // The Ooga driven here goes to the room with where it stands and its health; other players here are shown.
    BL.net.setBody(drivenHere ? drivenHere.traits.name : null);
    if (drivenHere) {
      const p = drivenHere.root.position;
      BL.net.sendPose(p.x, p.y - drivenHere.baseY, p.z, drivenHere.root.rotation.y, null, 0, BL.crew.weaponFlags(drivenHere), BL.crew.visualState(drivenHere));
      BL.net.setHealth(drivenHere.health.value, drivenHere.health.stunned);
      if (!walk.phase && !leaving) BL.visitSpot.note("hangar", "", drivenHere);
    }
    remotes.update(dt);
    footsteps.update(drivenHere);
    // The act button's START in the forklift (GET OUT while it runs), KEYPAD beside a room's door keypad, DON'T PRESS beside the static fire
    // test's button, DISPLAY (or STOP) beside a terminal, NEXT SCREEN at a crew desk, POKE beside Kortik's Sis, and GET IN beside the
    // forklift's cab.
    const actLabel = drivenHere && (drivenHere.camp.seat === s.forklift.seat ? (s.forklift.on ? "GET OUT" : "START") : s.keypad.actLabel() || s.fire.actLabel() || s.terminals.actLabel() || s.sis.actLabel()
      || (!s.forklift.seat.sitter && besideCab(s.forklift, drivenHere) ? "GET IN" : null));
    if (actLabel) { hud.setAct(actLabel); actPrompt = true; }
    else if (actPrompt) { actPrompt = false; pilot.showAct(); }
    node.tick(dt);
    commandDoorLife(s, dt);
    beaconLife(s, elapsed);
    // The door answers whoever comes near (the Ooga driven here, or with none the view), as ₿IFRÖST's windows do: its
    // arch's studs and neon brighten, its light swells and reaches farther, and its field hums faster.
    const who = drivenHere ? drivenHere.root.position : pilot.orbit.target;
    const want = clamp((DOOR_FAR - Math.max(0, Math.hypot(who.x - DOOR.x, who.y - DOOR.y - 1, who.z - DOOR.z) - 2)) / (DOOR_FAR - DOOR_NEAR), 0, 1);
    s.gate.near += (want * want - s.gate.near) * Math.min(1, dt * DOOR_EASE);
    const Lt = RENDER_OPTS.lights, dim = s.anomaly.dim * s.network.env.dim, amb = s.anomaly.ambient * s.network.env.ambient, power = (1 + DOOR_POWER * s.gate.near) * dim;
    s.doorGlow.glow = (1 + DOOR_BRIGHTEN * s.gate.near) * dim;
    Lt[3] = DOOR_LIGHT[3] + DOOR_REACH * s.gate.near; Lt[4] = DOOR_LIGHT[4] * power; Lt[5] = DOOR_LIGHT[5] * power; Lt[6] = DOOR_LIGHT[6] * power;
    // The hall's lights as dim as an anomaly and the network have them: the door's above, the other fixed ones (the
    // tunnel mouth's goes with the neon), the hall's own light as its `ambient` says, and the lanterns' and fixtures'
    // glass.
    const emergency = s.network.env.emergency, cast = s.network.env.cast;
    if (dim !== s.dimmed || amb !== s.ambient || emergency !== s.emergency || cast !== s.cast) {
      s.dimmed = dim; s.ambient = amb; s.emergency = emergency; s.cast = cast;
      const F = HM.fixedLights();
      for (let i = 1; i < FIXED; i++) if (i !== MOUTH_SLOT) { const l = F[i], o = i * 8; Lt[o + 4] = l[4] * dim; Lt[o + 5] = l[5] * dim; Lt[o + 6] = l[6] * dim; }
      // With the power out, the work lights' pools at the booth and the desks are the emergency lights', red and amber.
      for (let j = 0; j < EMERGENCY_LIGHTS.length; j += 4) { const o = EMERGENCY_LIGHTS[j] * 8; for (let c = 0; c < 3; c++) Lt[o + 4 + c] += EMERGENCY_LIGHTS[j + 1 + c] * emergency; }
      for (let i = 0; i < 3; i++) RENDER_OPTS.spotLight[8 + i] = KEY.color[i] * dim;
      // The hall's own light, taking the network's blue while it stands (`CAST`).
      const lift = 1 + CAST.lift * cast;
      for (let i = 0; i < 3; i++) {
        RENDER_OPTS.sky[i] = (SKY[i] + (CAST.sky[i] - SKY[i]) * cast) * amb * lift; RENDER_OPTS.ground[i] = (GROUND[i] + (CAST.ground[i] - GROUND[i]) * cast) * amb * lift;
        RENDER_OPTS.fog[i] = (HAZE[i] + (CAST.fog[i] - HAZE[i]) * cast) * amb * lift;
      }
      RENDER_OPTS.directStrength = DIRECT * amb; RENDER_OPTS.ambientFloor = FLOOR * amb;
      for (const g of s.glass) g.glow = dim;
    }
    // The network's haze, its dimming of the screens and boards' pictures, and its stronger bloom.
    RENDER_OPTS.fogNear = s.network.env.fogNear; RENDER_OPTS.fogFar = s.network.env.fogFar;
    RENDER_OPTS.pictureDim = s.network.env.screens; RENDER_OPTS.bloomStrength = s.network.env.bloom;
    hum(s.gate, OPENING, dt, elapsed, 0.12 * (1 - 0.65 * s.gate.near));
    hum(s.launch, LAUNCH, dt, elapsed, 0.18);
    // Walked up to the hold-short bar, the launch shield ripples where they stand and says, once an approach, that it is
    // sealed.
    if (drivenHere) {
      const z = drivenHere.root.position.z;
      if (s.launch.armed && z < TUN.holdShort + SHIELD_NEAR) {
        s.launch.armed = false;
        s.launch.phase.ripples.pulse(clamp(drivenHere.root.position.x, LAUNCH.minX, LAUNCH.maxX), 1.4, 0);
        hud.toast("Launch shield · sealed. The runway opens when Jet v2 is ready.");
      } else if (z > TUN.holdShort + SHIELD_REARM) s.launch.armed = true;
    }
    // The fire test's lights (the booth's as dim as an anomaly has the hall's), an anomaly's, the control room's fire's,
    // the film's, the forklift's beacon's and Tess's own, then the lanterns'.
    const fired = FIXED + s.fire.lights(RENDER_OPTS.lights, FIXED), odd = fired + s.anomaly.lights(RENDER_OPTS.lights, fired);
    for (let i = FIXED; i < fired; i++) { const o = i * 8; Lt[o + 4] *= dim; Lt[o + 5] *= dim; Lt[o + 6] *= dim; }
    const burnt = odd + s.roomFire.lights(RENDER_OPTS.lights, odd);
    const shown = burnt + s.terminals.lights(RENDER_OPTS.lights, burnt);
    const beamed = shown + beaconLight(s.forklift, RENDER_OPTS.lights, shown);
    s.guide.light(RENDER_OPTS.lights, beamed * 8);
    glowNear(elapsed, beamed + 1 + s.network.lights(RENDER_OPTS.lights, beamed + 1), dim);
    heavens(s, dt, elapsed);
    neonLife(s, dt, elapsed, dim);
    lampLife(s, dt, elapsed, dim, s.anomaly.dim * s.network.env.markers, s.network.env.emergency);
    loftLife(s, dt, elapsed, dim);
    fanLife(s, dt);
    boardJets(s, dt);
    feedLife(s);
    s.crane.update(dt, camera.position);
    craneBeam(s.crane.beam);
    dust.update(elapsed, pilot.orbit.target.x, pilot.orbit.target.z);
    for (let i = 0; i < s.crew.length; i++) {
      // The control room's fire holds its operator while it burns, and a worker who has had enough is held while he is out.
      if (s.roomFire.holding !== s.crew[i] && s.meltdown.holding !== s.crew[i]) s.crew[i].update(dt);
      const p = s.crew[i].root.position, a = s.crewActors[i];
      a.x = p.x; a.y = p.y; a.z = p.z;
    }
    if (boardsDirty) {
      boardsDirty = false;
      paintBoards(s);
    }
    hud.updateBoard(elapsed);
    // Back out through the door: walked past its shield.
    if (!leaving) {
      const through = (p, feet, margin) => Math.abs(p.x - DOOR.x) <= DOOR.half && DOOR.z - p.z <= DOOR.plane + margin && feet > DOOR.y - 0.3 && feet < DOOR.y + DOOR.top;
      if (pilot.player) {
        // On foot heading out over the landing's last stretch, the walk takes it through the door's shield; anything
        // else in the doorway (an Ooga in the air, say) goes out as it always has.
        const p = pilot.player.root.position;
        if (walk.phase) { /* walking itself */ }
        else if (pilot.player === avatar && walkingOut(p, previousX, previousZ, dt)) {
          walk.view = BL.factoryWindow.doorView(pilot, Math.atan2(DOOR_WAY.ox, DOOR_WAY.oz));
          Object.assign(walk, { phase: WALK_OFF, t: 0, x: p.x, z: p.z, through: false });
          pilot.setExternalControl(true, null, true);
          pilot.controls.reset(); input.reset(); hud.tooltip.hide();
        } else if (through(p, p.y - pilot.player.baseY, 0)) leaveHangar();
      }
    }
    stepTweens(dt);
    fx.update(dt, elapsed);
  };
  const drawExtra = (ctx2d, project) => {
    remotes.drawNames(ctx2d, project);
    scene.sis.overlay(ctx2d, project);
    scene.fire.overlay(ctx2d);
    // Over everything: the hall's last frame, dissolving off the hangar's first; and the hangar's own, taken once drawn
    // as the Ooga walks out.
    BL.factoryWindow.still(ctx2d, walk.still);
    if (walk.grab) { walk.grab = false; BL.factoryWindow.grab(canvas); }
  };
  const overlay = (dt) => fx.drawOverlay(dt, drawExtra);

  const leave = () => {
    pilot.setExternalControl(false); walk.view = null;
    pilot.controls.borrowPitch(false);
    SEAT_VIEW.mode = null;
    // Left by Back or Forward rather than by its door, the hangar hands the Ooga on, so the next scene plays the same
    // one; the door and Escape have handed theirs over already.
    if (!leaving) world.pilot = pilot.player ? pilot.player.traits.name : null;
    unsubscribeAccount();
    unsubscribeAccount = null;
    unsubscribeFeed();
    unsubscribeFeed = null;
    BL.net.setBody(null);
    scene.gate.phase.dispose();
    scene.launch.phase.dispose();
    if (scene.window) scene.window.dispose();
    scene.anomaly.dispose();
    scene.meltdown.dispose();
    scene.shimmer.dispose();
    scene.network.dispose();
    scene.roomFire.dispose();
    scene.fire.dispose();
    scene.keypad.dispose();
    scene.guide.dispose();
    soundPanel.dispose();
    soundPanel = null;
    for (const a of scene.crew) a.dispose();
    remotes.dispose();
    remotes = null;
    footsteps.dispose();
    footsteps = null;
    audio.dispose();
    audio = null;
    if (avatar) people.unparkWeapons(avatar);
    if (people) people.dispose();
    fx.dispose();
    pilot.dispose();
    for (const n of targets) input.remove(n);
    targets.length = 0;
    while (root.children.length) removeChild(root, root.children[root.children.length - 1]);
    const count = input.targetCount;
    input.dispose();
    hud.dispose();
    scene = hud = hooks = input = pilot = fx = agentPlay = dust = people = avatar = playerWorld = node = null;
    hangarScene.input = hangarScene.debug = null;
    return { targets: count };
  };
  const liveGeometry = (set) => {
    if (scene) {
      scene.gate.phase.liveGeometry(set); scene.launch.phase.liveGeometry(set);
      scene.sis.liveGeometry(set);
      scene.anomaly.liveGeometry(set);
      scene.shimmer.liveGeometry(set);
      scene.network.liveGeometry(set);
      scene.terminals.liveGeometry(set);
      scene.keypad.liveGeometry(set);
      scene.guide.liveGeometry(set);
      for (const a of scene.crew) a.liveGeometry(set);
      for (const g of scene.loftScreens) set.add(g);
    }
    if (avatar) set.add(avatar.headOpen).add(avatar.headClosed);
    if (remotes) remotes.liveGeometry(set);
  };
  const stats = () => {
    let nodes = 0;
    traverseVisible(root, () => nodes++);
    const all = (n) => 1 + n.children.reduce((sum, c) => sum + all(c), 0);
    return { visibleNodes: nodes, allNodes: all(root), tweens: tweenCount(), targets: input.targetCount, ...fx.stats(), ...(remotes ? remotes.stats() : {}) };
  };

  const hangarScene = BL.deferred.scene("hangar", {
    // Voice zone: the Factory's group, which the hall shares (`factory.hall`).
    voiceZone: "factory.hangar",
    micKey: true,
    controlsHelp: touch => {
      const H = BL.controlsHelp, f = scene.forklift;
      if (pilot.player?.camp.seat === f.seat) {
        const rows = [H.row([], "Turn forklift power on / off", touch ? "Tap ignition key" : "Click ignition key")];
        if (f.on && f.startT < 0) rows.push(touch ? H.row([], "Drive / steer", "Left stick") : H.movement("W/S drive · A/D steer"), H.row(touch ? [] : BL.controls.keysFor("pitchDown", "pitchUp"), "Raise / lower forks", touch ? "Tap fork stick" : ""));
        if (f.on) rows.push(H.row(touch ? [] : BL.controls.shortcutKeys("horn"), "Honk horn", touch ? "Tap steering wheel" : ""));
        rows.push(H.row(touch ? [] : [" "], "Get out", touch ? "Action button" : ""), H.row([], "Look around", touch ? "Drag / pinch" : "Drag / scroll"));
        if (!touch) rows.push(H.row(BL.controls.shortcutKeys("resetView"), "Reset camera"), H.row(BL.controls.shortcutKeys("escape"), "Release cursor · leave"));
        return { title: "Lightning Jet Hangar · Forklift", rows };
      }
      const help = pilot.controlsHelp(touch); help.title = "Lightning Jet Hangar · " + help.title; return help;
    },
    controlsHelpHold: on => { pilot.controls.reset(); pilot.setMenuOpen(on, false); },
    id: "hangar", enter, update, overlay, onDonation, onKey, renderOpts: RENDER_OPTS, leave, stats, liveGeometry,
    root: null, camera: null, input: null, debug: null, agent: null, agentView: null, agentControls: null, agentHandoff: null,
    get inMotion() {
      return !!scene && !!(walk.phase || leaving || scene.fire?.t >= 0 || scene.anomaly?.playing || scene.meltdown?.active || scene.network?.active || scene.shimmer?.holding || pilot?.controls.axes.x || pilot?.controls.axes.y || pilot?.player?.hop);
    }
  });
})();
