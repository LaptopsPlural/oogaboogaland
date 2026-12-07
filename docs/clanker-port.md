# Porting the clankers to the new rig

The clanker gorillas are being rebuilt on a new rig, worked out in `untracked/clanker-collab` (its viewer, `viewer.html`, is the "clanker studio"). This document is the plan for replacing every current gorilla (`BL.agent`, `src/js/agent.js`) with it. It also catalogs what the current gorillas wear and do, all of which the new rig has to carry over.

## What is here so far

- `scripts/clanker/rig.mjs` writes `src/js/clanker-model.js` (`BL.clankerModel`: `sets`, `rig(set, form)`, `pose(r, t, gait, act)`). It began as the collab's `blocks/rig2.mjs` at its round b200 and has since taken this PR's own changes (the driver's moves, b201; the lying records; welds built in pauses; the code rain under a ghost; `ready` counting every weld), so it is now the rig's source and the collab's copy no longer matches. Its sources sit beside it:
  - the posed parts, `blocks/*.txt`, one character a block on the six-view sheet's grid;
  - `palette.mjs`, `finish.mjs` and `pec-map.json`.

  Every tuning value is a default that the environment can still override. Run `node scripts/clanker/rig.mjs` after changing any of them.
- `scripts/clanker/catalog/` renders each current outfit beside its new version:
  - `render.mjs` writes to the gitignored `untracked/clanker-outfits/`;
  - `outfits.mjs` is the catalog;
  - `dress.js` is the first pass at dressing the new body.
- The page loads `clanker-model.js`, `clanker-body.js` and `clanker-dress.js` right after `agent.js`, and every gorilla in the game is drawn as the new body (below).

## How the game shows it: the driver and the body

`src/js/clanker-body.js` (`BL.clankerBody`) puts the new rig on every gorilla without changing what the gorillas do:

- **The driver.** `BL.agent.create` still builds and runs the old rig, off the scene. Its behaviour, collision envelope, previews and compact profiles stay as they were, and so do the poses scenes write on `parts.*`. The hub's movement planning and the suite's checks keep their meaning.
- **The body.** The scene gets `root`, a node that shares the driver root's position, rotation and scale, holding the new rig scaled to the old height (0.956), its hips moved forward over the root as the driver's stand (the new rig's own stand 0.56 m back of it). A hook in `BL.scene.updateWorld` (`beforeWorld`) brings it up to date just before anything reads world matrices.
- **Native poses.** Standing up, walking, galloping, jumping, landing, climbing, sitting and lying come from the new rig's own `pose`:
  - its stance comes from the driver's chest pitch, and its gait phase and stride from the driver's;
  - `pose` is far too slow to run per gorilla per frame (250 to 350 µs, allocating), so poses are sampled once on a rig of their own, on a grid (stance in 20 steps, phase in 24, the rest in quarters);
  - each frame blends the samples either side, which allocates nothing.
- **Native moves.** The driver's own moves are the new rig's poses too (`act` fields in `pose`, b201 in rig.mjs, each unchanged at zero): the ground pound (`pound`: fists overhead; `slam`: struck down onto the ground ahead), the worker's shorter pound, the chest beat (`beat`), the drag and throw (`drag`, `throw`, a straight left arm where the driver holds the Ooga), the swim (`swim`, a dog paddle held at the stance's height), grooming (`groom`), seated rest fidgets (`rest`), eating (`eat`), the B.C.A. desk seat (`seat`, on the chair's seat over its swivel; `type`, `tap`, `abacus`), lab bench work (`reach`, `touch`, `carry`, the left arm at the driver's angle) and the roll (`roll`, tucked). The body reads the driver's state into a move, its hand or work, and an amount; periodic moves take the phase grid in place of the gait's. The amount is sampled on a grid of 12 and blended with stance and phase (8 samples while it is between steps), a change of move eases from the last pose shown over a fifth of a second, and the head takes the driver's own look while seated or at a desk. A smash runs one path through its amount: rising to a third, the strike to two thirds, the recovery to 1. The sample cache holds 1,600 poses a form and drops its older half when full; the hub with every Ooga working fills about 600.
- **Retargeted head and limbs.** When the driver leans back on its hands (the `lean-*` lounges), which the new rig still has no pose for, or a scene has turned its parts, the head and limbs take the driver's bones, eased over a fifth of a second. The torso stays native, with the stance from the pitch, so the welded belly and live sleeve stay whole. Leaning, the driver's hips are down on the ground while the new rig still stands at its walking height with its legs folded out in front, so the body is let down until the lowest drawn point of its trunk and legs rests on the ground (`lowestOf`), before the arms reach the driver's hands, and comes back up as the lean eases out. The body's easing follows the time the driver posed through (`notePosed(dt)`), not the wall clock.
- **Whole-body turns.** The driver's hips (rolling, the slope underfoot) tilt the whole body; lying and sitting are the new rig's own poses.
- **Sockets.** `agent.socket(name)` gives a node that follows a driver part, for what a scene hangs on the gorilla. Anything still hung on a driver part is moved onto its socket. `socket("handR")` and `socket("handL")` follow the drawn fists instead: the driver arm's frame carried so its hand (where the hub measured its grip, 8 cm over the arm's bottom) lands in the fist's middle, turning with the forearm. Held things hang there: the service bay's driver and, without the dresser, the lab item, the Arcade staff's props, the Ember Den crowd's drinks and the terrace server's shaker. With the dresser (clanker-dress.js) the lab item, the staff's props, the waiter's tray and drinks and the shaker are held on the new fists themselves, as the catalog fitted them.
- **Reading the drawn body.** `agent.drawn(name)` is the drawn part a driver part stands for and `agent.grip(side, out)` the drawn fist's middle in the world; the body gives its nodes by driver part (`body.region(name)`, `body.regionOf(node)`) and tells `body.onRig` of each rig it makes (the glyph form's comes later). The driven gorilla's eye, first-person head and shoulder height, the hub's grip and Block Frenzy's dragged Ooga, portraits and the hockey bot's nameplate read the drawn body.
- **Outlines.** The outline registry (`object-guides.js`) reads a geometry's `outline` stand-in where it has one: each new mesh's surface in 10 cm blocks, merged. The torso welds share one stand-in and the live sleeve has none.
- **Preparing a form.** Behind its loading curtain the hub builds both forms' parts and first torso weld and the veils' outfit pieces (`prepareHubSteps`, about 0.36 s). The rest of both forms' 41 welds build in idle time, only while a frame has 4 ms left, each weld pausing every millisecond or two. A weld a gorilla needs before then is built when it is needed (about 20 ms). A body declares every weld of its look as live only once its form has them all (`ready`), and `prepareNow()` makes them all at once for the suite.
- **Outfits.** `src/js/clanker-dress.js` (`BL.clankerDress`) dresses the body: see "In the game" under Outfits below.
- `?clanker=0` keeps the old body, for comparison.

## Status

Measured 2026-11-29 against `rock` at the same merge, on an M4 Max:

- **Every gorilla is drawn as the new body:** the hub's companions, the lab and B.C.A. veils, the Factory and Hangar crews, the Arcade staff, mechanic and hockey bot, the ghost hunt, Block Frenzy, Ember Den, and the glyph-form cameos in Orbit, Drop and Rally. `?clanker=0` draws the old one.
- **Boot:** the hub is ready in 3.1 s against 2.6 s; the body's preparation behind the curtain is 0.36 s of it. With every Ooga working (`status=clankin`) it is ready in 14.8 s against 11.3 s, nearly all of the difference in the outline system's check of what the camera can see (`cameraPropFaceBlocked`), which runs per mesh, and the new body has more meshes.
- **Frame rate** (`npm run test:perf`): walking holds 58.6 to 59.0 FPS with 95% of frames within 16.8 ms, as `rock` does. Behind the walls during a donation it holds 49.2 to 51.2 FPS against `rock`'s 52.2 to 52.4.
- **Memory:** a form's sample table holds at most 1,600 poses, about 17 MB full. The Factory lifecycle soak passes: heap within 10%, GPU records bounded, the workers' bodies counted as their own pool.
- **The island world** (on by default): each gorilla takes its cave from the world and walks there on the new body as on `rock` (all 63 working, no errors). The Worker's protocol, room and game host tests pass.
- **Lying:** on either side and on its back, from pose records. Both poses reach a little past the space the game checks before a gorilla lies down (0.12 m on the side, 0.29 m on the back), and neither has been looked at in a real bed.
- **Retargeted limbs:** each arm reaches the driver's hand: the elbow bends (in the rest bend's plane) until the fist is as far from the shoulder as the hand, then the arm swings onto it. The old arm reaches about 12 cm further than the new one straight, so a fully outstretched old arm leaves the fist that much short. The stance comes from the driver's chest as it stands, so a scene that leans the chest (the hangar's operators, the service bay mechanic) leans the drawn body. Legs and the head still take the driver's turns as they are.
- **Checks:** the hub's gorilla, bed, sleep, lab, traversal, nameplate and game-only combat checks, the Arcade's maintenance, Ember Den's floor, air hockey, the Factory lifecycle and the unit tier pass.

## The new rig, against the current one

- **Shape.** The body is a set of smooth lofted parts with a welded torso, not voxel boxes:
  - hips, belly, chest, head;
  - upper arms, forearms with their fists, thighs, shins, feet.

  The torso is one belly piece chosen from 41, one for each step between all fours and upright, plus a live sleeve that joins it to the chest. Joints turn by quaternions.
- **Forms.** It has the fur ("ape") and glyph ("code") forms. The glyph form has animated falling-code rain.
- **Poses.** One `pose(r, t, gait, act)` covers:
  - the stance, from all fours (`t` 0) to upright (1), and walking and running gaits;
  - the air (toes down), landing, climbing (with a lean into recessed rock), sitting and lying;
  - the haul over an edge (`act.mantleLeg`, `act.mantleKnee`).
- **Size.** Upright it stands 2.53 m. The current gorilla stands 2.42 m, so scaling the new one by 0.956 matches it. The catalog renders it at that scale.
- **Climbing.** In the viewer the climbing works as follows:
  - it only takes hold of large vertical walls;
  - it rises into the climb before reaching the wall and leans past a lip;
  - the haul over an edge is driven by W and S both ways, with its fists on the top;
  - walking off an edge climbs down, and running off jumps;
  - it grabs a wall from a jump or a fall.

  The driven gorilla now climbs by these rules in the game (`clankers.js`, the driven gorilla alone; see "Climbing in the game" below).

## Climbing in the game

The driven gorilla keeps the game's wall rectangles and every sweep they make (`climbClear`, `wallBodyClear`, `climbPoseClear`); the studio's rules choose when they start and which way they go:

- **Large walls only** (`largeWallAhead`, `WALL_*` in `clankers.js`):
  - from the ground it takes hold only of rock rising `WALL_RISE` (2.5 m) over its feet within `WALL_SPAN` (2 m) of where it first stands taller than a step, out of a jump's reach; a low ledge is jumped onto, and a hill it can walk it walks (it only ever takes hold where its walking step fails);
  - from the air, rock rising `WALL_AIR_RISE` (2 m) over its feet the same way;
  - walking off a top it climbs down only over a drop of 2.5 m within 2 m past the edge (`beginEdgeClimb`), and walks off any other.
  - The studio's measure is sheerer (the 2.5 m within 0.12 m of the first riser). On the hub's voxel cliffs that turns their stepped faces, about 50 degrees in half-metre terraces, into hills: the "gorilla wall handoff" check runs back at such a face (beside the c1 mouth, 4 m from the ground to the cave roof) and must take hold of it, so the span is 2 m.
- **Grabbing from the air:** a jump at a large wall takes hold of it, and so does a fall past one with the keys let go, unless the keys point away from it.
- **Running off an edge** jumps from it, the run carrying it out (`beginDrivenJump`); walking off a large wall climbs down.
- **The approach:** walking at a large wall it rises into the climb from 1.2 m out of its hold distance (`climbPresentation`'s `climbApproach`). It is shown only: the studio also slows the walk to 30% at the rock, but slowing the driver held a gorilla sliding along a cave wall to a crawl (the "gorilla stone core" check), so its pace is unchanged.
- **The haul over a top goes by W and S both ways:**
  - up the wall, W carries it over (the rectangle's crest handoff), S takes it back the way it came onto the wall, and no key holds it where it is;
  - walking off a top, the walk takes it down over the edge until it is let go; then S goes on down, W takes it back up to stand on the top, and no key holds it.
- **Shown only, on the new body** (`climbPresentation` writes `motion.climbApproach`, `climbLean`, `haul`, `haulTop`; `agent.js` keeps them, with `climbMove`, on its state; `clanker-body.js` poses them):
  - the lean into rock set back at the hands' height, as above a lip (at most 30 degrees), turned about the hips;
  - the hands working as hard as it moves (`climbMove`, eased from its travel on the rock);
  - the haul in the studio's three parts, every part a function of how far over it is (0 hanging to 1 standing): hanging on (to 0.4) the arms come down onto the top, over (to 0.78) it goes forward onto all fours with its legs swung back down the wall (35 degrees), up (to the end) its feet come over and it takes its walking stance;
  - and through the haul the body held with its higher fist on the top, the root never above it (eased in and out at the ends, at most 0.6 m).

NPC gorillas keep the old rules and their planned routes (bed paths, cliffs, the mirror cave's entry), since their routes are planned against them; they show the climbing as before but for the stance and the hands' stroke.

Not yet: the studio's fists pulled over the edge (the body brought forward so the further fist is 0.12 m past it), and its legs fitted to keep the feet on the wall while it comes over (a fixed swing stands in).

## Outfits (all made by `BL.agent.create`, agent.js:501)

| Outfit | Where | Built by | Kind | New version (catalog pass 1) |
|---|---|---|---|---|
| Fur form | everywhere | agent.js:410 | rig palette | the rig's own `ape` set |
| Glyph form | Orbit, Drop, Rally, ghost hunt (x1.25), rage, sleep beam | agent.js:411 | rig palette | the rig's own `code` set |
| Lab coat | EntropyLab (hub lab mouth) | `labTorsoVox` :323, `labArmVox` :338, `labCoatClip` :432 | recoloured voxels, clipped at the mouth | a clean-room outfit: the coat painted closed over chest and belly, sleeves to a cuff just before the thumb, white trousers; a white hood painted over the head, open at the face, with a curved clear visor in the game's glass (`visor`); wrapped on, a zipper down the middle of the front from the collar to the hem (`zipper`, following the body under the belly too) and an ID badge on the right of the chest (`labKit`, a rigid piece) |
| B.C.A. suits x3 | B.C.A. office | `SUITS` :346, `suitTorsoVox` :360, `suitArmVox` :371, `suitLegVox` :372, `suitSeatVox` :375, `suitClip` :455 | recoloured voxels, clipped at the veil; seated legs | painted: the jacket down over the hips (`HEM`), trousers, shoes, and the cuffs, ending just before the thumb; wrapped on, a sports jacket's front: the shirt's V to a point at the bottom of the chest, notched lapels faced a shade lighter crossing over the button (`front`), and a tie and knot ending in a point above the belly (`tie`). The belt (`belt`) is only for a suit with its jacket off (no seated legs yet) |
| Hard hat | Lightning Factory (x0.72) | factory-scene-models.js:2219, scene-factory.js:1647 | rigid, on the head | seated on the new head (`hat`) |
| Hard hat and hi-vis vest | Lightning Jet Hangar (x0.86) | hangar-models.js:2771, scene-hangar.js:1344 | rigid box vest | hat seated; the vest painted (navy, two yellow bands) |
| Staff hats x4, vests x5, props x5 | Ooga Arcade staff (x0.72), six roles (scene-arcade.js:1435) | arcade-scene-models.js `staffHat` :4603, `staffVest` :4709, `staffProp` :4762, `PROP_GRIP` scene-arcade.js:1473 | rigid, modelled to the old box torso | hats seated; the coat one piece all round the upper body, painted in the uniform's red, with short sleeves cut square across the upper arm at one of its rings with gold piping (`staff`), a gold band round its hem over the seat at the back (`belt`, no buckle), red trousers to match, the vests' own red back and side panels, shoulder yokes, back trim and collar left off, the token on the back and the tool belt kept, and what lay on the panels brought down onto the body (`drop`, `panels`); vests shrink-wrapped onto the new torso (`wrap`), aprons and tails hanging off the belly, and what came down on the upper arm left off but the gold shoulder boards and epaulettes; tools through the fist's hole, pointing ahead; the tray level between both fists, elbows bent |
| Rally repair mechanic | Arcade service bay (x0.65) | scene-arcade.js:399 | staff hat 2, vest 2, a held driver, a fixed pose | not yet (same pieces as the mechanic, plus its pose) |
| Ringmaster's hat | air hockey bot (x0.72) | hockey-players.js:138 | rigid | seated on the new head |
| Poker dealer jacket | Ember Den (x1.16) | poker-models.js:350 | rigid boxes | painted: jacket, shirt front, gold tie, sleeves, cuffs |
| Clank arm and red visor | Block Frenzy, Clanktown (x1.35) | block-models.js:1542 | rigid, hand-placed against the old voxels | refitted to the forearm and the head |
| Lab flask | EntropyLab hub workers | agent.js:385, `holdLabItem` :1350 | held in the left hand at the old fist; the hub's bench also has beakers and dice (hub-models.js `labBeaker`, `labDie`) | carried upright in the left fist with the elbow bent, so the fist's hole stands upright: the flask by its neck through it, the beaker by its rim; the die clasped under the hanging fist (`labCarry`, `labDie`) |
| Ghost brutes | ghost hunt arena (x1.25) | ghost-game.js:346 | glyph form, a hit target per part | glyph form |
| NPC ghost look, burn tints, breathing, highlight | hub | npc-ghosts.js, scene-hub.js:10383, clankers.js:6265, scene-hub.js:6419 | materials and scales on the parts | carry over to whatever parts the new rig has |

The new versions are fitted in `dress.js`:

- **Painted outfits** recolour copies of the body's own meshes by region rules (chest, belly, arm, forearm, leg, shin, foot), cached by geometry and outfit.
- **Hats** (`hat`) are fitted: each hat's lowest edge sits just above the brow (`BROW`), its crown is centred over the head there front to back, and it takes the smallest size that still encloses the head. A geometric check (`encloses`) makes sure no point of the head pokes through the hat's wall or crown, with 1 cm to spare.
- **Vests** modelled on the old box torso (`wrap`) are split finely and shrink-wrapped onto the new torso's surface, standing as far off it as they stood off the old one (a little over half), in the belly's frame. What lay over the old torso's top comes down onto the shoulders, and cloth below the old vest's hem (aprons, tails) hangs straight down off the widest of the body above it; above the hem it follows the body. What would come down on the upper arm is left off (the sleeve is painted there, and the arm swings apart from the belly), except gold. Two kinds of piece are handled apart. A rigid one (the round token on the back; the lab badge) is placed by its middle and scaled the same every way, so a circle stays a circle. One worn under the rest (the server's apron skirt) lies on the body with only its own layers' depths, so it comes out from under the vest's hem, curves round the belly and falls straight down.
- **The suit belt** (`belt`), for a suit with its jacket off (a buttoned jacket covers it), is a band of one height round the hips, tilted from under the belly in front (`WAIST`) to over the top of the seat behind (`WAIST_BACK`), following the body's and the thighs' outline, with a brass buckle.
- **Held things** follow the new fist: its middle is at y -0.66, z -0.03 in the forearm's frame, and its hole runs along x, which hanging points ahead on the right forearm and behind on the left. A tool's handle runs through the hole. The ticket roll sits in the grip, the flask hangs by its neck, and the tray is held level between both fists with the elbows bent (the game's carry pose will do this).
- **Other rigid pieces** keep their place on the matching new part, mapped from the old part's box to the new one.

Close-ups for checking them: `node scripts/clanker/catalog/hands.mjs [hand|head|torso] [names...]` writes `hands.png`, `heads.png` or `torsos.png`, old and new from the side and the front.

### In the game

`src/js/clanker-dress.js` moved pass 1 into the game, fitted to the new body when first asked for and cached; nothing allocates as a gorilla poses.

- **Looks.** A gorilla shows one rig a look, each made once (clanker-body.js `make`): the plain form, or the form painted in an outfit (`ape:lab`, `ape:suit1`, `ape:staff`). The outfit's own pieces go on with it. The glyph form is never painted.
- **The veils.** At the lab mouth (`state.coatSplit`) and the B.C.A. veil (`state.suitSplit`) two rigs show in the same pose: the plain one clipped to the island's side (`ape~coat-out`) and the outfit's to the cave's (`ape:lab~coat-in`). The clip planes are agent.js's (`labCoatClip`, `suitClip`, now returning `inside` and `outside`). Every mesh is clipped, the welds as they are made (`onWeld`) and the live sleeve in place. The second rig copies the first's nodes, chest mesh, weld and sleeve after each pose. Inside, the outfit rig alone shows. The pair shows only within 1.8 m of a veil's plane (`STRADDLE`, a running body's reach either side of its root, from agent.js's `coatAlong` and `suitAlong`); nearer than the old rig's 4 m but clear of the plane, the whole look of its side shows alone.
- **What scenes put on** goes through `agent.wear` (`outfit`, `hat`, `vest`, `hold`, `piece`, `bend`, `fitted`), which without the new body hangs it on the driver's parts as before:

  | Where | Worn |
  |---|---|
  | Ooga Arcade staff, Rally mechanic | `staff` outfit with its gold hem, hat seated, vest wrapped (back, panels and yokes dropped, token kept round, the apron under the rest), the gamemaster's and mechanic's wrench and the duster through the fist, the clerk's roll in the grip, the runner's tray level between the fists with both elbows bent (`bend`) |
  | Air hockey bot | the ringmaster's hat seated |
  | Lightning Factory crew | hard hat seated |
  | Lightning Jet Hangar crew | hard hat seated, `hivis` painted |
  | Ember Den | dealers and croupiers `poker`; crowd staff `pitBoss`, `security`, `waiter`, their sunglasses and earpiece moved from the old face to the new (`FACE`), the waiter's tray and drinks held level in the right fist; the terrace server `waiter` with its apron wrapped and the shaker in the fist |
  | Clanktown | the clank arm round the forearm above the fist, the visor across the brow |
  | EntropyLab | the flask carried by its neck and the beaker by its rim in the left fist, upright, the elbow bent; the die under the hanging fist (`labKind` on the hub bench's geometries) |

- **The lab item** is drawn on a holder on the new left fist whose transform takes the item's own (the driver's placing, which its collision envelope reads) to where the fist holds it.
- **Ember Den's jackets** (`JACKETS`: poker, pit boss, security, waiter) are B.C.A.'s tailored suit in their own colours: lapels and tie, belt, the jacket's skirt with its two buttons, straight trouser legs and sleeve ends. The waiter wears his waistcoat and shirt sleeves (no tie) with the suit's trousers, without the skirt or sleeve ends, since his apron goes over it.
- **Leaning.** A body leant over (a dealer over its rail, the cashier, a lab or arcade worker) shows a torso weld a share of the way to all fours, whose belly stands higher up the chest than it does standing. A suit's lapels, tie and jacket skirt are fitted again to the body at each of `LEANS` (stance 1 to 0.5 in tenths) when first needed (the skirt turned back toward the legs by the lean's own angle, `TUCK`, as the rail presses it, since hanging plumb would swing it into the rail; its buttoned front hugging the waist and nothing let into the body, so a dealer's jacket stays behind its rail's outer edge; the belt, which the jacket then hangs over, hidden), about 30 ms for a lean's first fit on a page: a dealer's while its room builds (`prepareLean` from poker-deal.js and blackjack-dealer.js, its pitch read through `clankerBody.stance`), any other in background build tasks, the fit shown meanwhile kept, so none runs inside a frame; and the dresser's `after` shows the fit nearest the weld on show through the body's `swap` (which keeps a ghost's look), changed only past `LEAN_SLACK`, so the cloth never sinks into the chest.
- **Cost.** A vest wraps at 10 cm edges (about 16,000 faces for the gamemaster's, against 100,000 at the catalog's 3.5 cm), the lab's and the suits' small pieces at 3.5 cm. The hats' fits are baked (`HATS` in clanker-dress.js, written by `scripts/clanker/hats.mjs`, keyed by the hat's and head's geometry print), so the Arcade's first entry spends about 0.33 s dressing its staff, against 0.46 s fitting the hats then. The veils' pieces are built behind the hub's loading curtain.

Still to do: the seated suit legs; splitting each wrapped vest between the chest and the belly, so it follows the chest's pose (the vests are wrapped on the standing torso; on all fours the chest moves on the belly); and every hat, prop and vest looked over in each pose its scene uses.

## Places (one `create` each; scale)

- **Hub:** one companion per Ooga (clankers.js:2126, managed, coat and suit clips), the driven body and remote players.
- **EntropyLab:** the lab scene's summoned Agent (scene-lab.js:207).
- **B.C.A.:** the hub's companions in their suits.
- **Factory** (scene-factory.js:1646, x0.72), **Hangar** (scene-hangar.js:1343, x0.86).
- **Arcade:**
  - staff (scene-arcade.js:1687, x0.72);
  - the Rally mechanic (:399, x0.65);
  - the air hockey bot (hockey-players.js:138, x0.72).
- **Ghost hunt** (ghost-game.js:346, x1.25), **Block Frenzy** (scene-block.js:2710, x1.35), **Ember Den** (poker-models.js:193, x1.16).
- **Orbit** (scene-orbit.js:1911), **Drop** (scene-drop.js:916), **Rally** (scene-race.js:790): the glyph form, unmanaged.

## Transitions to keep

- **EntropyLab lab coat:**
  - **Setup:** the coat is set by a plane at the lab mouth, 0.5 m in, the depth of the veil (`labCoatClip`).
  - **Crossing:** the plain torso and arms are clipped to the island's side and coat overlays to the cave's (`clipPlane`; the shader discards `dot(clip, world) > 0`). The coat appears exactly where the gorilla has crossed (`coatSplit`, agent.js:1219).
  - **Inside:** the full coat is swapped in and the gorilla goes upright (`state.lab`).
  - **New rig:** done (clanker-dress.js): a plain rig clipped to the island's side beside the lab outfit's clipped to the cave's, the welded belly pieces and live sleeve included.
- **B.C.A. suit:** the same at the office veil, over the legs too (done on the new rig as for the coat). It rises upright over 1.4 m past the veil (`officeRise`), with seated legs at a desk.
- **Sleep beam:**
  - **Look:** it flips to the glyph form and `matrixNative` for the beam, then back (`sleepBeamLook`, clankers.js:6560).
  - **Streams:** the glyph streams measure the posed body (sleep-beam.js).
- **Status beams** (npc-status-beams.js), **rage** (clanker-rage.js:688), **reveal** (the lab scene), **swim** (`motion.swim`, a dog paddle).

## Coverage: everything the current gorillas do

A survey of every `BL.agent` call site and every movement the old rig's `poseManaged` takes (`motion.*`), made before the port. It is kept as the record of what had to carry over; what is still open after this PR is gathered under "Still open" at the end.

### Grabbing, dragging and throwing an Ooga
- **The driven gorilla** (`clanker-play.js`: hold the grab key near an Ooga, drag it, release to drop, the throw meter; `grabOoga`, `releaseOoga`, `motion.dragging`, `motion.throwProgress`).
- **Block Frenzy's gorillas** drag an Ooga by the feet to the edge and throw it off (`block-sim.js`, `scene-block.js`). The dragged Ooga is posed from the gorilla's hand (scene-block.js:1899), so it must read the new fist.
- **Banana rage** grabs and throws (`clanker-rage.js`).
- **The new rig needs:**
  - a grip: ankles held in the fist, through its hole;
  - a drag gait: walking with the arm back and the Ooga trailing;
  - a throw: a wind-up and release that `throwProgress` drives.

### Actions and poses the new rig has no form for yet
- **Done natively** (see Native moves): the pound, charge and smash (`pound`, `poundCharge`, `smash`), the chest beat (`beat`, and the lab Agent's `poke`), eating (`feed`, without a jaw yet), grooming and seated rest (`groom`, `groomPhase`, `groomSide`, `sitLook`), the roll's tuck (`roll`; its spin is still the driver's whole-body turn), the swim, the B.C.A. desk seat, typing, the abacus and looking about (the head takes `officeLook`), and lab typing, touch and carry. Still to do: the triple-tap combo's own look, `sitShift`'s lean, the abacus hand following the beads (`officeHands`), the lab item and dragged Ooga in the new fist, and the `lean-*` lounges.
- **Jumping:** take-off and landing phases (`takeoff`, `landing`).
- **Lying:** done as pose records (either side, and on its back); not yet looked at in a real bed, and both reach a little past the space the sleep beam's landing check clears (see Status).
- **Lab work** still on the driver: squeeze, the die roll's own look, run-in (`labSqueeze`, `labRoll`, `labRunIn`, `labTouchArm`) and `workExit`.
- **Gaits:** the knuckle, upright and run gaits mapped onto `pose`'s gait (`walkGait`, `walkPhase`, `BL.agent.GAITS`), and `supportOffset`.

### Scenes that pose the old parts directly
These write rotations on `chest` and `parts.*` themselves. They now show on the drawn body by the retarget: the stance from the chest as the scene leans it, the head and legs from the driver, each arm reaching the driver's hand, and what they hold in the hand sockets. Compared in play against `?clanker=0` (the hidden driver drawn in the same frame): the Arcade staff and the service bay mechanic, the Factory and Hangar crews, the room-fire operator carrying the extinguisher, the Ember Den dealers, and the Orbit cameo. Hats, vests, sleeves and jackets still hang on the driver's head and torso sockets, so they sit off the drawn head and chest (for the outfit pass). The list as it was:
- **Ooga Arcade:**
  - the staff's job poses (sweep, stock, claw, scoop, hand, dust, fan, rail and others, scene-arcade.js);
  - the Rally repair mechanic;
  - the air hockey bot's mallet reach (hockey-players.js).
- **Lightning Jet Hangar:**
  - the room-fire operator with the extinguisher (hangar-room-fire.js);
  - the meltdown worker pounding the Jet and brawling (hangar-meltdown.js);
  - the crew seated at desks, and the loft-window figures clipped to their windows.
- **Ember Den, the poker room:**
  - the dealer dealing (poker-models.js);
  - the walking and seated crowd (poker-crowd.js, unmanaged, `update`);
  - the table players (poker-games.js) and the terrace server (poker-terrace.js).
- **The Agent:**
  - the EntropyLab scene's summoned Agent and its reveal (scene-lab.js);
  - Right Shift+A Agent play (director.js, `BL.agent.createPlay`, `agentView`, `agentControls`, `agentHandoff`).
- **Ghost hunt brutes:** the glyph form, the leap and slam, and a hit target per part (ghost-game.js).
- **Cameos:** the unmanaged glyph-form gorillas in Orbit, Drop and Rally.

### Other players and the network
- **Remote players:** other players see a driven gorilla from `pose.g = [flags, speed, stride, climb, side, swim]` (worker/src/protocol.js, room.js, remote-players.js).
  - The new climbing (grab, lean past a lip, the haul over a top) and dragging or throwing need fields there.
  - That is a protocol change, so the Worker has to deploy first, and the change must stay readable by older pages.
- **npc-sync:** the host's frames carry the gorillas' plan and hit events (`npc-sync.js`), and followers replay them on their own rigs.
- **Climbing and dragging on the wire (`pose.gx`):** a page drawing the new body sends, with `g`, five whole numbers: the rise into a climb walking up to a wall, the lean into the rock, the haul over a top and the top over its feet, and 1 plus the throw's wind-up while dragging an Ooga (`GORILLA_EXTRA` in `worker/src/protocol.js`; the contract is in `docs/auth-and-presence.md`). The room relays it in its own `gxs` runs, so `g` and `gs` are unchanged and either side may deploy first: an older room drops `gx`, an older page ignores `gxs`, and a gorilla without it is drawn from `g` as before. `remote-players.js` hands it to the remote rig's motion, and the new body poses it as it poses the visitor's own.
- **island-world:** the server's world (`worker/src/games/island.js`, `island-sim.js`) runs only the NPC Oogas today. It sends each working Ooga's gorilla the cave it goes ahead to (`clankers.plan`), and nothing else of the gorillas; each page walks, climbs and collides them itself, so nothing on the server depends on the old body. When it hosts gorillas it will need:
  - their bodies' sizes from the new body, not the old rig: `BL.agent.footprint`, `bodyRadius`, `bodyHeight`, `bodyMinY`, the walking and climbing envelopes (`WALK_RADIUS`, `CLIMB_RADIUS`, `CLIMB_HEIGHT` in `clankers.js`) measured on the new rig scaled by 0.956;
  - the climbing rules above (large walls, the haul both ways), and the sweeps they need on the server's own terrain;
  - its rows to carry what `gx` carries for a driven gorilla (the climb, the lean, the haul), so every page poses them alike.

### Looks and effects layered on the rig
- **Ghost look:** done for the welds and the sleeve: a twin carries `restyle`, so the body's weld and chest swaps take the twin of the next mesh, and a painted live sleeve copies its shape each pose. The glyph form's code rain too: a twin names the mesh it restyles (`restyled`), so the rain finds its cells under it and shows each frame restyled; the rain frames are a looping set (`cycles`), whose twins stay while anyone is a ghost.
- **Tints and highlight:** done. Burns are laid on the drawn region of each driver part (and on what hangs on its socket), with sparks off the drawn part; the hover highlight walks the drawn meshes (the glyph rig's are added as it is made); the driver's breathing scales the drawn chest.
- **Beams:** sleep and status beams already measure `root`, the drawn body (its posed locals as of the last pose); the rage and beam glyph looks set the form and `matrixNative` on the drawn root.
- **Reflections:** every mesh of both forms is `characterPart`, the welds and rain frames too, and so are the outfits' painted meshes and worn pieces; "mirror character ownership" checks every one of them against the reduced capture, all 780 rain frames included.
- **Visibility:** the outline through walls and the camera-cover outline of a hidden walker need the driven gorilla's meshes. In first person the head hides, with the near fade.
- **Picking and targets:** the hub's hover regions (the drawn head is `head`), the lab Agent's taps and the ghost brutes' targets are the drawn meshes. Hit sweeps for a gorilla's own blows (the pound's fists against the mirror and targets) and collision stay on the driver.
- **Companion styles:** the hub gives each Ooga's companion its style (remote-players.js:115, clankers.js:2152). Check what that sets on the old rig.
- **Sounds:** sounds timed to the old animation (the pound's impact and others) must follow the new rig's timings.

### Size, collision and behaviour
- **Sizes and envelopes:** `BL.agent.footprint` and its compact profiles, `bodyRadius`, `bodyHeight`, `bodyMinY`, `bodyHull`, `envelope`, `climbCenter`, `climbPoseClear`, `walkPoseClear`, `labPoseClear` and `walkSupportAt`, all from the new body.
- **Climbing rules change:** the old gorillas climb more than vertical walls. The new rules (large vertical walls only, the W and S haul, climbing down a walk-off, jumping a run-off) change the routes NPC gorillas plan: bed paths, cliffs, the mirror cave's entry (the "mirror clanker" check).
- **Outfits in motion:**
  - The wrapped vests, ties, badges and visor are fitted to the standing torso, but the chest moves on the belly. Each needs splitting between the chest and the belly, or following the weld.
  - The lab coat and suit clips at the veils must cover the welded torso, the live sleeve and the wrapped pieces.

### Performance
- **Pose:** still 250 to 350 µs a call and allocating, but only ever sampled: a form's table fills once and every frame blends samples, allocating nothing. A body nothing posed since its last sync, whose driver parts did not move, keeps its pose, so the hub's settled-pose rate (`animationInterval`) saves the body's work too.
- **Faces:** 8,848 visible faces a gorilla. Distance detail levels are needed for the hub's twenty or so, and the Canvas 2D fallback has to cope.
- **Glyph form:** the code rain's 60 frames a part are made once and kept; each sync only points each part at the frame lit now.
- **Build slices:** the welds pause every millisecond or two; each form's parts and first weld, single steps longer than a frame, are built behind the hub's curtain.

### Tests and docs
- **The suite:** the checks about behaviour still hold, since the driver keeps it; those about drawn meshes now read the new body ("gorilla lab stance", "mirror character ownership"), none loosened.
- **AGENTS.md:** the rows for agent.js (now the driver), clanker-model.js, clanker-body.js, clanker-dress.js and npc-ghosts.js are current, and the testing table names the clanker files; the behaviour rows (clankers.js, clanker-play.js, sleep-beam.js, npc-status-beams.js) still hold.

## The interface the rest of the game uses

These come from `BL.agent` and each rig: `root`, `parts.{head, torso, armR, armL, legR, legL}`, `hips`, `chest`, and these functions and fields:

- **Posing and moving:** `poseManaged`, `update`, `setForm`, `form`, `pace`, `walk`, `place`, `poke`, `jump`, `onIdle`, `heading`, `driven`.
- **Lab items:** `holdLabItem`, `releaseLabItem`, `labFlask`, `labPickupBench`.
- **Body sizes:** `bodyRadius`, `bodyHeight`, `bodyMinY`, `*Compact`, `torsoRadius`.
- **Clearance and climbing:** `bodyHull`, `climbCenter`, `climbPoseClear`, `walkPoseClear`, `walkSupportAt`, `labPoseClear`.
- **Mouth and targets:** `mouth`, `bodyTarget`, `envelope`.
- **Actions:** `feed`, `pound`, `beat`, `cancelSmash`.
- **Lifetime:** `liveGeometry`, `dispose`.
- **Statics:** `BL.agent.footprint`, `.torso`, `.labCoatClip`, `.suitClip` and the lab constants.

Consumers set some of these directly:

- **Part rotations:** scene-arcade.js, hangar-room-fire.js, hangar-meltdown.js, scene-poker.js and hockey-players.js write `chest` and `parts.*` rotations.
- **Breathing:** clankers.js scales `chest.scale.y`.
- **Hands, eyes and hits:** the hub reads head bounds as the eye, the left hand as a grip, and parts as hit targets.

The new rig has more parts (forearm, shin and foot apart from the upper arm and thigh). It needs either a `parts` view with the old names or updated consumers.

## Steps

1. **Load it:** done. Nothing is built at load (3 ms to evaluate); the forms prepare as under Preparing a form. Page weight: 251 KB of source, 72 KB gzipped, beside `agent.js`, which stays as the driver.
2. **A rig adapter:** done as the driver and the body: `agent.js` keeps the interface above and every caller, `clanker-body.js` draws.
3. **Outfits:** pass 1 is in the game, with the hats baked and Ember Den's jackets; see Still open.
4. **Transitions:** done: the veils' clipped pairs, the sleep and status beams, rage, the lab Agent's reveal and the swim.
5. **Climbing and movement:** done for the driven gorilla ("Climbing in the game"); NPC gorillas keep the old rules and their planned routes.
6. **Every place:** done (see Status).
7. **The old rig** stays as the driver; its drawn meshes are never put on the scene but with `?clanker=0`. AGENTS.md is updated.

## Still open

Follow-ups after this PR:

- **Outfits:** the seated suit legs; each wrapped vest split between the chest and the belly, so it follows the chest's pose on all fours; every hat, prop and vest looked over in each pose its scene uses; the Rally mechanic's own pose.
- **Lying:** both poses looked at in a real bed, and either brought inside the space the game checks or the check widened.
- **Climbing:** the studio's fists pulled over the edge in the haul and the legs kept on the wall; NPC gorillas on the new rules, which changes their planned routes.
- **Moves still on the driver** (shown by the retarget): the triple-tap combo's look, `sitShift`'s lean, the abacus hand following the beads, lab squeeze, the die roll and run-in, and the `lean-*` lounges.
- **Cost:** distance detail levels for the body (8,848 visible faces a gorilla); the busy boot's outline check (Status).
- **The island world hosting gorillas:** it would need the body's sizes and envelopes and the climbing rules on the server (see Other players and the network).
