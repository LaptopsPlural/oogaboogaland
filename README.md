# Ooga Booga Land

A WebGL2 floating island whose cliff caves hold projects and an arcade of games. Voxel cavemen stand in for the contributors of [OogaBoogaX](https://github.com/OogaBoogaX); donated bananas feed them, the live Bitcoin mempool makes the weather, and the rim Oogatron shows the org's live stats. Plain JavaScript, no dependencies, read-only network connections only. Payments are a simulator for now; visitor state stays in the visitor's browser.

## Make your own Ooga

Ask an AI coding agent: **"Make me a character in Ooga Booga Land."** [docs/make-your-ooga.md](docs/make-your-ooga.md) is its script. It signs you in with GitHub, asks what you want (send it a picture), shows your Ooga on your own computer in the character studio while it builds it, keeps it in a repository of your own (`<you>/ooga-characters`), and sends one small pull request from your account that joins you to the cast. Once that is merged and the island has next deployed, the sign-in button at the top right of [oogabooga.land](https://oogabooga.land) signs you in with GitHub and hands you your Ooga to drive.

## Run it

Open `src/index.html` in a browser, or serve `src/` with any static server.

```sh
npm run serve   # build and stage the site, then serve it at http://127.0.0.1:8080/ (try /oogarally)
npm run watch   # the same, rebuilding on every change under src/
```

`PORT` picks another port and `HOST=0.0.0.0` opens the server to the network. Reload the tab after a rebuild.

## The island

The controller button beside the environment speaker opens a controls reference for the current place and game. It follows the last keyboard, mouse, touch or controller input, and with a controller lists its buttons by their own names. Press keys in the panel to light their keycaps; W sits above A/S/D. Local play waits while it is open, and Escape or the close button returns to play. Multiplayer connections remain live.

Oogas can swing, fire their AK-47s, reload and swap magazines in the HUB, with normal animations and ammunition use but no damage. DSB's seated venue interactions also allow harmless shots and tomato throws. Damage, regeneration, knockouts, dropped gear, gorilla rage and grabbing/throwing remain game-only. **X still switches between cursor look and click-and-drag look**, with the same first-person, shoulder and bird's-eye views. The camera modes called carry/combat below remain available independently of damage.

Click, shoot or club the restless ghost to open the ghost-hunt lobby. Its menu frees the cursor to choose Ready or Not this time. Closing it restores crosshair mouse-look if you are in combat mode; declining in carry mode keeps its free cursor. During the hunt, controlled characters stay in combat mode, including after switching characters: X and the portrait cannot switch to carry until the hunt ends. Scroll and right-click still change views, and Tab or Escape can still free the cursor.

- **Destinations:** open **Map** for a north-up view of the actual world. Choose a numbered zone or its list entry to preview, then confirm **View** or **Warp to**. The origin marker, selected zone and dotted line show your choice; the line is not a walking route. With an Ooga, the camera goes there for a look while your Ooga stays where it stands, still yours. Move or press Escape to return to your Ooga. A gorilla you drive travels with its camera, keeping its heading, framing and carry/combat mode; wake, stand or finish climbing/jumping first. A refused choice keeps Map open with the reason. **Mempool** is the underground room below the rainforest lake. In DSB rooms, Map offers **Return outside to CHORA**. Escape or Close closes Map. On a standard gamepad, Menu opens Map, the stick or D-pad moves focus, A previews a zone and activates the confirmation button, and B closes; release held controls before resuming. The optional movement and Map guide can be replayed from Controls.
- **Reset camera:** **0** restores framing at your current location in walking scenes. It keeps your actor, carry/combat mode and view type.
- **Looks:** **Map** and the camera viewpoint tabs (the place buttons and each interior's stations) take the camera to a place for a look while your Ooga stands where it is, still yours. Any movement, camera input, carry/combat toggle or **Escape** ends the look, restores your own camera exactly as it was, and the movement goes on to your Ooga. A movement likewise ends Tess's tour at once.
- **Always an Ooga:** every scene puts you in your Ooga, the one you brought from the last scene, else your own or assigned one. There is no free-roaming camera without a character. On a phone the left stick moves and the right stick looks.
- **Select:** double-click/tap an Ooga or gorilla you may drive to take it; switching smoothly moves the view to the new one. Selecting the current actor does nothing.
- **Play an Ooga:** hold **Left Shift** while moving to run. **Space** jumps (twice for a double jump) and uses whatever is beside you. Selecting a sleeping Ooga or gorilla leaves it sleeping; **Space** wakes it.
- **Arcade hammock:** a single Ooga can lie face-up between two palms in the same grass patch beside Ooga Arcade. Stand near either side or end, or on the hammock, and press **Space** (or tap **REST**) to ease into lying down; move or press **Space** to smoothly get back up, including during entry. The hammock stays occupied until the Ooga is standing beside it. First-person looking uses the bed's head-turn limits. **FULL** means it is occupied. Other players can rock it: walk or run into its side (an occupied hammock is a wall, and you put your hands out to push it) or shoot it with the AK-47, and everyone in the zone sees it rock, though not in step. Each push counts once until you step back, a slow walk or standing against it does nothing, and each burst of fire counts once however short. Every hit swings it higher, and the fourth within a minute of the last tips the Ooga lying in it out; a held trigger does it alone after about 20 bananas. They roll out away from the push or the gunfire, get up, and the hammock is free to take. **W**, **S**, **Space** or the stick forward or back get you up.
- **Factory ladders:** walk into a ladder to attach automatically. **W/S** climb up/down, **A/D** shift sideways, and **Space** jumps off. Walking outward onto a ladder from its upper landing starts a descent; release the movement key, then use **W/S** to change direction.
- **Play a gorilla:** double-click or double-tap one to take control. **W A S D** walks, hold **Left Shift** to run, and **Space** jumps with an optional second jump in the air. Controlled gorillas walk at 1.8 m/s and run at 5.4 m/s, twice the NPC pace, with the same animations.
- **Gorilla views:** **X** switches carry/combat. Carry scrolls between first person and the orbit, combat between first person, shoulder and bird's-eye where a game offers it, without changing mode; combat shows the same crosshair. In combat, **Right-click** returns to shoulder; from bird's-eye it aims at the ground 10 metres ahead. **Right Shift** swaps shoulders (**Right Shift + A/D** peeks), and **Q/E** rotate bird's-eye with **N** for north. **C** beats its chest.
- **Enter combat from orbit:** **X** or the mode portrait smoothly moves into shoulder view. Where a game offers bird's-eye (the ghost hunt, for its hunters), a camera more than 45° above the character's orbit focus enters bird's-eye instead. This uses the view currently on screen for both Oogas and gorillas, signed in or out; toggling from an existing shoulder or first-person view keeps that view.
- **Gorilla attacks (games only):** hold **Left mouse** to charge a smash; rapid hits are weaker until the power bar recovers. Hold **G** to grab an Ooga riding on you; release **G** to drop them. While holding **G**, hold **Left mouse** to charge a throw, then release the mouse. Carry mode and bird's-eye throw forward at 45° above horizontal; only combat first-person and shoulder views aim toward the crosshair. You can run and jump while carrying them.
- **Gorilla rage (games only):** while signed out, hitting an uncontrolled chilling gorilla with 42 distinct banana rounds within 60 seconds makes it chase the Oogas who agitated it, drag them past nearby Oogas and small props to an inland throwing position, and throw them over the hills toward the nearest usable coast. Raging gorillas show the Agent's original bright green pattern, and nearby NPC Oogas flee as they do from fire. Rage lasts at most 60 seconds; knocking it out ends it sooner. Signing in cancels rage. See [gorilla behavior and multiplayer handoff](docs/gorilla-behavior.md).
- **Views:** **X** switches carry and combat. Scroll and right-click keep that mode, signed in or out. Carry has first person and the orbit: scrolling in from the orbit carries straight on into your Ooga's eyes, and scrolling out of them comes back to an orbit about 3.6 m away, as far as combat's shoulder view. Combat has first-person and shoulder views; **X** out of combat at the shoulder lands in carry's orbit. Bird's-eye is a game's to offer, and only the ghost hunt does, for its hunters while it runs (scroll out from shoulder); anywhere else a saved bird's-eye view comes back as shoulder. In bird's-eye move the mouse up/down to aim along the centerline from the screen's center to its top, and sideways to turn the view. **Q E** also rotate and **N** turns north up. In combat, **Right-click** from bird's-eye returns to shoulder view, keeping the Ooga's aimed point. Scroll inward from shoulder to enter first person. Double-right-click from either close view returns to bird's-eye in combat where it is offered; anywhere else it does nothing. In shoulder view, **Right Shift + A/D** peeks; tap **Right Shift** to switch shoulders. In carry the right button changes no view; holding both mouse buttons walks and turns.
- **Cursor:** both Oogas and gorillas in carry mode use the native cursor: left-drag to look and scroll to zoom. Combat captures mouse look. In combat shoulder or first person, the first right-click after freeing the cursor only resumes mouse look; it neither attacks nor starts a double-click. Once focused, hold right-click for Ooga precision aiming. Sleeping actors ignore right-click view changes; Space wakes them. These controls are the same signed in or out.
- **Tab:** in combat, the first **Tab** or **Shift + Tab** frees captured mouse look and cancels held movement, aiming and actions, keeping the actor, mode and view. Release Tab, then press it again to navigate UI; holding it through the release does not advance focus. Carry, sleeping actors and focused UI controls use normal Tab/Shift + Tab navigation immediately. This is the same signed in or out; **T** remains the owned-pair switch.
- **Scroll stops:** in combat, zooming between first person and bird's-eye stops at shoulder view for the whole scroll gesture, including momentum; in carry, zooming out of first person stops at the near orbit the same way, while zooming in from the orbit goes straight on into the eyes. Pause and start a new scroll to continue past the stop. A pinch needs a new touch gesture. Zooming outward from shoulder begins nearby and eases into the wider view.
- **Island camera:** the hub has carry orbit, shoulder and first-person views, with no bird's-eye or island cutaway. Underground close cameras move inward when rock blocks their view. Games such as Ghost Hunt can offer their own bird's-eye view.
- **Hidden actors:** when scenery hides your Ooga or gorilla in carry/orbit or shoulder view, the same silhouette and nearby scenery outlines help you find them, signed in or out. First person and combat bird's-eye keep their existing visibility rules.
- **Switching views with actors:** switching directly between controlled actors keeps carry/combat and the view type.
- **Escape:** one step per press: close active UI, end a look, free captured mouse look, then leave an interior. Steps that do not apply are skipped. Escape never lets go of your Ooga or gorilla.
- **Switch your pair:** while signed in on the island, **T** switches between your own Ooga and gorilla, smoothly moving the camera between them at their current positions. Pressing T again during the move continues from the current view. **G** switches Ooga weapons; during games it also holds a gorilla's grab. Companion switching is available in the hub and its connected islands/caves; separate interior scenes and games have their own actors.
- **Weapons (HUB and games):** selected Oogas, including your own after sign-in, keep their rifle visible on their back while using melee, in both carry and combat mode. **G** switches, **1** club, **2** rifle. **Left mouse** fires or swings (hold to charge); the rifle button in the banner fires as it is pressed, and held it fires full auto, in carry mode along the way the Ooga faces. **F** strikes with the rifle in combat mode, **R** swaps magazines, **Space** at the pile reloads. HUB swings and shots do no damage to characters or the mirror. DSB Land, the ₿IFRÖST chamber, the Lightning Factory and its Jet Hangar, Ooga Arcade's hall and the Observatory have no weapons or weapon buttons; yours come back when you leave.
- **Mirror:** walk through the unbreakable glass into the Observatory, a black-walled room of live camera screens. Walk through the return mirror to reach the island. Move + Space jumps onto the central chair; Space nearby or on its cushion sits down, looking around or Q/E swivels it, and movement or Space stands up. Inside, weapons and jetpack are put away. While seated you hold a pen in your default fist, with an animated pen button and distinct down/up click sounds. On desktop, left-click a screen to enhance it across a 7×7 grid; click it again to restore the smaller feeds, or click another screen to move the enhancement. Right-click a screen to switch between area feeds and your face, clearing any enhancement. On touch, tap the view to switch between those views. Automatic switches happen only when you are not seated. Hits and shots still ripple the outside glass.
- **Reset:** **Right Shift + R** resets saved progress. **Left Shift + R** keeps running while swapping magazines.
- **Jetpack:** **J** puts it on; hold **Space** to climb. After a throw, steer back toward the island to brake and reverse the launch momentum while fuel remains.
- **Controllers:** Xbox, PlayStation, Switch, Stadia and most Bluetooth pads. Press any button once and the game names it ("DualSense ready"); the browser shows a pad to the page only after a button is pressed. With more than one connected, the one you last pressed a button on plays.
  - **On foot**, in every scene where you walk an Ooga: the left stick moves (click it to run until you let go), the right stick looks and aims, **A** is Space, **RT** fires (held for automatic in combat), **LT** aims down the sights, **X** swaps magazines, **Y** switches weapons, **B** strikes with the rifle in combat, **View** switches carry/combat, **LB** switches Ooga or gorilla, **RB** twirls, the **d-pad** is the jetpack (up), climbing down (down), the club (left) and the rifle (right), clicking the right stick resets the camera and **Menu** lets go or goes back.
  - **Games:** Ooga Rally steers on the left stick with **RT** to accelerate, **LT** to brake, **RB** or **A** to drift, **X** to throw and **Y** to look back; Ooga Drop jumps and flares on **A**; Ooga Orbit launches and stages on **A** with **RT**/**LT** for throttle, **Y** autopilot and **X** spacewalk; Ooga Mine acts on **A**, cracks on **B**, sells on **X**; the arcade games aim on the left stick or d-pad and play on **A**. **Menu** pauses, and losing the controller pauses too.
  - **Menus**, title cards, results and dialogs: the d-pad or left stick moves, **A** selects, **B** goes back, **LB**/**RB** change tabs or pages.
  - **Controller settings** (**View** and **Menu** together, or Controls ▸ Controller settings): remap any button per game by pressing it, with Undo; dead zone, look speed, invert look up/down and left/right separately, swap sticks, run and aim as hold or toggle, and vibration. Choices are kept per controller family on this browser. A controller the browser can't map gets a short guided setup the first time you press a button on it.

Ordinary Ooga and gorilla portraits and nameplates show no health bars; games keep their own health displays. In the HUB, hover over an Ooga or gorilla to see its name, including the character you control. Speech appears above the username. The hub has no loose boxes, barrels or breakable rocks, and donations and contributions no longer launch confetti or fireworks.

The Oogas/Bananas/Chat panel starts flush with the right edge from 1140px wide, and at the bottom below that. Grab the strip just inside its top edge to move it along the nearest left, right or bottom edge. Drag a side edge to change its width, a top or bottom edge to change its height, or any corner to resize both dimensions while keeping it docked. Drag an unselected tab to open it in a separate panel; each panel hides tabs owned by another panel. Drag a detached tab onto another panel to merge it there and select it; the receiving panel lights up before you release. Click a panel's selected tab to slide the panel and its tabs offscreen together, leaving the tabs at that edge at the same position along it. Clicking its tab again slides it back to its saved position and size, including after every panel has been closed. Tabs face inward: on the right of a left panel, on the left of a right panel, and across the top of a bottom panel. Open panels and their tabs stay inside the screen. Like Oogatron, localStorage remembers each open or closed panel, its tab, edge, position and size across sessions, including Chat while sign-in loads. The move strip, edges and corners also accept arrow keys (Shift for larger steps); double-click the main panel's top edge to restore its initial dock. Tabs stay visible when closed, slide out on hover or keyboard focus when open, and stay visible on touch screens. Feed the Oogas appears only in Bananas donated. Contributor sign-in, account and voice controls stay in Contributing Oogas, with sign-in and donation buttons sharing the same full-width size on desktop and mobile. The banner has a sign-in button of its own at the top right, left of the controls button: an arrow going in at a door, which turns into the sign-out arrow going out; a phone shows it on the island only. These actions stay with their panels when detached or merged. Online Oogas and Ooga Chat are hidden while signed out. Panels show no renderer quality or Reset demo footer. The ghost hunt and factory kiosk temporarily hide these panels and any open Oogatron windows, restoring their previous settings afterwards.

The HUB banner's text and buttons shrink smoothly as the window narrows. Visible buttons stay beside the title while they fit, using the AK's compact ammo number before moving below the title and wrapping if needed. The clock and block height stay right-aligned.

Roster colours show activity across every OogaBoogaX repo: yellow worked in the last hour, orange in the last day, gray asleep. The panel follows the minute-by-minute contribution feed in every scene, including the Sphere; activity ages keep updating while you stay there. Working Oogas load bananas at the pile and shoot them into their project's cave, where their gorilla companions build. HQ's ramps lead down to a basement of beds.

Around the rim: **EntropyLab** (11 o'clock), **B.C.A.** (10), Banana Certified Accounting, where suited gorillas count bananas on abacuses, the **Lightning Factory** (2), **Ooga Arcade** (3), where a cabinet opens each game and the back door opens Ooga Raid, the **Mempool island** (4) and the **Timechain Sphere** (southwest). Every game opens on a title card; **Enter** starts, **Escape** leaves.

## Playing together

On the Cloudflare Workers ([oogabooga.land](https://oogabooga.land), and [staging](https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev)), The sign-in button at the top right (or **Contributor sign-in** in the Contributing Oogas panel) uses GitHub to share the island. Sign-in requires your own Ooga: an existing character or a temporary one verified from Oogatron's contributor feed. Everyone else can explore signed out, and an account without an Ooga is sent back to the island with the **Add an Ooga** prompt open, which says how to get one. Signed-in players see each other as the Ooga or gorilla they drive, moving live with their name above them, while the rest of the crew keeps working around them. The panel shows how many are online. Opening the island in a second tab moves you there; the first tab offers **Play here** to move back.

First-time visitors start with a local default character named **Ooga**. After a successful GitHub login, the site remembers the username in a one-year `ooga-last-github` cookie and prefers that character on later visits, even after sign-out. This is a local character preference, not a session: shared presence, ownership and voice still require authenticated sign-in. Clearing the cookie restores the default Ooga.

The banner always includes an Ooga button. Its orange underline marks the character you are controlling. Unavailable jetpacks are hidden, and the Ember Den has no weapons or weapon buttons. The location label below the island button fades after three seconds and returns on hover or keyboard focus.

Signed-in players also share the crew: the island's world runs on the server, so each Ooga walks, works and sleeps in the same place on every screen. Signed-out visitors run the same routine on their own page. One signed-in page, the room's host, still keeps the loose props in step for everyone (and carries the crew for a page opened with `?islandworld=0`). If that player leaves, another page takes over by itself.

Who drives which Ooga:

- **Contributors drive their own.** If your GitHub login owns a bundled or verified temporary character, signing in hands you your own Ooga. Contributors drive only their own pair in multiplayer.
- **Sign-in always means an owned pair.** Signed-in players cannot borrow another contributor's Ooga or gorilla. A refused selection keeps the actor you currently control.
- **Signed-out visitors** control only their remembered Ooga, or the default **Ooga** on a first visit, and its companion. The same restriction applies to game pickers and static hosting. Their page does not join the room or publish control, and local control alone does not show a green signed-in marker.
- **Switch.** **T** switches your own Ooga and gorilla while signed in. If an account change means the Ooga you drive is no longer yours, the island hands you your own again, and an interior (the Factory, the hangar, ₿IFRÖST, the Arcade, the poker room) says so and sends you back toward the island.
- **A guest's Ooga is theirs alone.** A signed-out visitor's local likeness has no copy among the island's crew and leaves no ghost; a contributor's Ooga driven by anyone leaves its crew track behind as a cyan ghost.
- **Companions belong to the same owner.** Signed-in contributors can drive their own gorilla, including a server-verified temporary contributor's companion. Other companions cannot be borrowed. Signed-out companion play stays local.

Players driving an Ooga or gorilla can also talk: **Join voice** in Contributing Oogas asks for your microphone, then becomes **Mute**. Once you have joined, you come back in voice the next time you play in that browser, muted and with your microphone closed until you press **Unmute**; **Leave voice** ends that. You hear everyone driving an actor in the same place as you, all at the same volume: out on the island, in HQ, or inside the same cave. Step into a cave and you hear only who is in there with you. In a crowd, open **Advanced settings** in **Online Oogas** for **Hearing range** and **Read joins aloud**. The slider offers 1–60 metres in 1-metre steps, plus **No limit** (the default). Voices inside the range keep their full volume; voices at or beyond it are muted for you immediately when you change the range. Closing Advanced settings keeps your choices active. To stay in touch across zones, click the link on another player's row in **Online Oogas**: it pulses amber while you wait, and once they click yours too it turns green and you hear each other wherever you both are, until either of you clicks it again. **L** links you with everyone in the room who has already asked or, with nobody waiting, unlinks everyone. **H** raises or lowers your hand.

DSB Studio has a shared session panel: **Enable Studio sound** listens without microphone permission, while **Join conversation** explicitly requests your microphone when the host's mode permits it. Approved hosts control the reviewed video and presentation/discussion modes. Receive-only listeners keep a speaker's microphone live; your own mute still takes priority. The panel can unmute a publication muted through the global voice control. See [Studio video and voice](docs/dsb-studio-session.md) for setup, controls and the remaining live/device acceptance requirements.

**M** mutes and unmutes your microphone whenever voice is enabled or connecting, across every scene, panel and dialog. Input fields (including messages and names) and editable text keep M for typing. With voice off, **M** mutes and unmutes the game's sounds (everything but voices: music, effects and your footsteps). The speaker button beside the clock opens the sound levels: **Sound on/off** for those sounds, a slider for all of them, one for all online players' voices while you are signed in, and one for each sound where you are, all kept in this browser. You can also mute your microphone with your own speaker mark in the Oogas panel or its **Mute** button, and mute another player for yourself with their speaker mark. A note stays on screen while your microphone is muted. When nobody else in voice is in the same place as you, your microphone stays off (the note says "Alone · mic off") and turns back on by itself when someone joins; if you muted yourself, you stay muted. Walking your Ooga on the island, you hear your own footsteps; nobody else hears them.

Music and ambience keep playing when you switch tabs or use another window. **M**, or **Sound on/off** in the speaker button's panel, still mutes them. The game and rendering pause while the page is hidden.

Ownership goes by GitHub login, not by name. These rules apply on the signed-in site; the portable `oogaboogaland.html`, or any copy served without the Worker, has no accounts and every Ooga is free there. How it works: `docs/auth-and-presence.md`.

## Timechain Sphere

Eight rooms behind one door. Walk an Ooga over the bridge and press **Space** at the keypad beside the doors (or tap it): choose one room, **0**–**7**, with the number keys or the buttons, then **Enter**; **Back** or **Escape** lets go without going anywhere. From anywhere on the half of the bridge nearer the Sphere you can also click the keypad's buttons without walking up to it: click a room's number, then **Enter**, and the view moves into your Ooga's eyes where it stands and it walks in. The **DIRECTORY** button under the keypad lists every room, and a room picked there is picked on the keypad too; picking the chosen room again, in either place, clears the choice. Each number is a place of its own: **0** the Conference Room, **1** the Lecture Hall, **2** the Mining Museum, **3** Satoshi's Temple, **4** Proof of Work-out, **5** the Movie Theater, **6** the Block Party and **7** the Planetarium; **8** and **9** are empty for now, greyed out on the keypad and in the directory. Each is a sphere of its own size, from the Planetarium's 8 m radius to the Movie Theater's 20 m, with a dome that is all picture; the doorway, furniture and controls stay human sized. The doors part, your Ooga walks in and the view moves into its eyes: inside, scroll or pinch to switch between first person, over the shoulder and orbit. Once you are through the doors you are back in the view and mode (carry or combat) you walked up to the keypad in, and walking out puts you back on the bridge in the view and mode you left the room in. Press **X** or the Ooga mode button for combat-style mouse-look with a fixed center dot; press again to return to drag-to-look. **Space** facing a seat sits your Ooga in it; your Ooga steps up onto anything low and turns a shoulder to slip past the rest. Each room's door is its own, from the Temple's shōji to the Movie Theater's red velvet. In Satoshi's Temple, **Space** beside something (or a tap on it) rings the bell, strikes the gong, rings the singing bowl or the pagoda's wind bells (which ring for nothing else), each heard, feeds the koi (a tap on the water throws the food just there), shakes a tree, puts out or lights a lantern, or wafts the incense. In the Mining Museum, **Space** in front of an exhibit (or a tap on it) opens the machine up close in 3D beside all its stats: drag to turn it, scroll or pinch to zoom, the arrows for the next one. Its first exhibit is Satoshi's computer as Sergio Demian Lerner's Patoshi research reads it: one high-end 2009 desktop, its CPU sweeping five nonce ranges at once. Your Ooga leaves both weapons and its jetpack outside. **Space** at the Exit button beside the doors walks you back out onto the bridge.

Signed in, a room is shared with everyone who picks the same number (you see and hear each other there, and nobody else); signed out, it is a solo copy just for you. Only the Conference Room locks: inside it, signed in, the keypad beside the doors locks it with a 4-digit PIN, a padlock shows over its number outside, and only someone with the PIN can come in. Anyone inside can unlock it from that keypad, and it unlocks by itself when the last person leaves. The Conference Room also has the live block and mining charts round its dome, drawn from [mempool.space](https://mempool.space)'s public API (mempool and fees, difficulty, the last 144 blocks, miner dominance, block production, hashrate and difficulty), each naming its source, its window and how current it is, with the latest blocks round their foot and the next block at the crown. Reading ages and latest-block ages tick once a second; tap a chart for a close-up. Its holdings desk shows the [Timechain Index](https://timechainindex.com) readings (BTC distribution, address balances, UTXO sizes, ETF and exchange holdings, top holders); holdings are on-chain balances and API attributions, not proof of ownership. The other rooms bring the chain in their own way: the latest block in the Temple, whose bell rings once a block, and at the Block Party; the latest blocks and charts on the Lecture Hall's dome; the latest fifteen blocks in the Movie Theater's feature; and today's hashrate at the Mining Museum's crown. The Block Party plays [EDM Sessions](https://edmsessions.com), a commercial-free dance station, live; and its floor, dome, speakers, lasers and lights follow the music's beat as it plays, the DJ booth's screen and the LED wall all round the room showing its spectrum and wave, keeping a steady 124 BPM of their own until they find it (tap the booth or a speaker stack to see the tempo); muted (M, or Sound on/off in the speaker button's panel), the lights keep dancing. Each room has its own address, `/sphere-0` … `/sphere-7`. `timechain=0` turns the room feeds off.

## Games

Playing is free everywhere on the island; the only payments are ones you choose to make, a donation to feed the Oogas or a song request on DSB Land's radio. **Ooga Arcade** (3 o'clock) has a cabinet for each of Cloud Hopper, Ooga Drop, Ooga Orbit and Ooga Mine, carnival machines (Thro-ball, Hoop Shot, Coconut Toss, the Claw Machine, Air Hockey, Pool, Darts, Pinball and the Beast Ride) and eight retro cabinets on the mezzanine. Its games pay out tickets, which you spend at the prize counter or on the jackpot wheel.

- **The Ember Den:** walk through its window in ₿IFRÖST, beside DSB Land's, straight into a room of eight poker tables, nine seats each, suited gorilla dealers and a crowd in evening dress, computer opponents at every table and a lounge playlist (credits in [CREDITS.md](CREDITS.md)). Local practice plus an experimental encrypted-deck multiplayer service (`npm run poker:serve`), private dealing and downloadable hand verification. Free play chips, no payments or rake. See [status](docs/banana-poker.md) and [protocol and service instructions](docs/poker-protocol.md).
- **Cloud Hopper:** the front-left cabinet launches the Ooga onto a cloud above the arcade, then rides up to one of four courses. Race down to the banana pile; exiting returns to the arcade cabinet.
- **Ooga Rally:** temporarily out of order. Its open cabinet stands left of Invaders across the mezzanine fire bowl, with a Clanker repairing it; game code and saved scores are retained. When available: three laps on one of three tracks against fourteen rivals drawn from the roster, fresh each time you come back to the garage. **W** go, **S** brake, **A D** steer, hold **Space** to drift and release to boost, **E** throws your item. Win gold in the Cup to open Mirror.
- **Ooga Drop:** jump from the plane, fly through eight hoops (**W S** pitch, **A D** roll, **Q E** turn), **Space** pulls the chute, land on the pile.
- **Ooga Orbit:** build a rocket, launch, reach the Sky Top at 500 up, spacewalk to measure the space rock (**V**), then fall home shield first and chute onto the pad.
- **Ooga Mine:** a mining tycoon about margin. Place gear, watch power, heat and the halving, put out fires, and mine 21 coin within the hour. **W A S D** walk, **Space** works, **V** looks round, **P** pauses; the run saves as you go.
- **Ooga Raid:** through Ooga Arcade's back door, a side-on run and gun as your own Ooga against the Fiat Legion: eight stages with a boss each (the Jungle Shore, The Counting House, The Hashrate Tower, The Treasury Vaults, The Lightning Factory Floor, Mempool Lake, Bifrost Pass and The Reserve), then round again, harder. One hit and you are down: three lives, three continues, more lives from 20,000 points. **A D** run, **W S** aim (**S** on the ground lies prone, wading it ducks under), **Space** jumps (**S** with **Space** drops off a ledge), **J** or a click fires; alone, the arrow keys move too. In the bank rooms, hold **W** at the open bars to walk on. **1** or **2** on the title card picks the players; player 2 runs and aims with the arrows, **,** jumps and **.** fires. **P** pauses, **Escape** opens the pause card, **Enter** continues at game over, **M** mutes.
  - **Gamepads** (standard mapping): the stick or d-pad runs and aims, **A** jumps, **B** or **X** fires, **Start** pauses. Alone, every pad plays player 1; with two, the first pad is player 1 and the second player 2 (a lone pad is player 2, and player 1 keeps the keys).
  - **Touch:** the stick runs and aims, **Jump!** jumps and a held **Fire** fires; **Pause** is in the header. Player 2 needs a keyboard or a pad.
  - Your best score, the furthest stage and a finished loop are kept, and a run pays arcade tickets. On the signed-in site only signed-in players raid.
- **The Agent:** double-click it to play; **Left Shift** gallops, **Space** jumps, and a second press while airborne adds a double jump. Each jump is 50% higher than an Ooga's. **C** beats its chest. **Right Shift + A** summons or releases it in scenes with an Agent.

## Weather

The mempool is the Mempool island: transactions arriving make its weather (six steps, dry to downpour, and the wind), everything waiting fills its lake, which floods the shore and pours over the cliffs when the backlog is deep, and every block strikes lightning and drops a cube of the lake through the chamber underneath, where wall paintings read the chain out. Walk in through the hill by the bridge.

## Debug

Each game and cave has an address to share, with its own preview card: `/oogarally`, `/oogadrop`, `/oogaorbit`, `/oogamine`, `/oogaraid`, `/mempool`, `/dsb`, `/entropylab`, `/bca`, `/lightning` and `/sphere`. `/donate` opens the hub with its donation window. They work on the site and under `npm run serve`, and as `oogaboogaland.html#/oogarally` when the file is opened from disk; routes live in `src/js/routes.js`, and `npm run cards` recaptures the cards. `?scene=lab`, `race`, `drop`, `orbit`, `mine`, `raid` or `dsb` opens that scene; `?nosim=1` silences the simulator and every feed; `?canvas2d=1` forces the Canvas 2D fallback; `?debug=1` exposes `window.__ooga`. AGENTS.md lists every flag and fixture.

With `debug=1&totemglow=1`, keep all Merge Rock totems' animated glow patterns at full strength, including continuous pulses on the rings between heads and soft pulses across their painted details. This also works with `nosim=1`. Add `time=2200` to see them at night. The flag leaves repository timestamps and celebrations unchanged.

With `debug=1&poolfill=100`, pin the Mempool lake at half depth immediately. `poolfill` runs from 0 (empty bowl) to 200 (overflowing, with flooded shores and waterfalls), is clamped to that range, and ignores blank or invalid values. It controls depth from the bowl bottom through the full flood level, not volume or transaction backlog. Overflow starts around 176; 180 and 190 show partially filled trenches, and 200 fills the trenches completely. It leaves the live rain unchanged. Omit it for the live backlog level. In the debug console, `__ooga.poolIsland.preview.fill(150)` changes it without reloading; `fill(null)` restores the feed.

With `debug=1&poolblock=1`, trigger one block-cube drop from the bottom of the lake per island visit. It uses the normal gathering, hanging and falling animation without changing the backlog or rain. The rounded water cube floats freely for 4.5 seconds before dropping; hover over it to show its block height above it. Debug cubes capture the current known chain height (or show that it is unavailable). Add `view=mempool` to start in the underground chamber, then turn toward the central shaft to watch. While the flag is on, press **P** for another block animation (lightning and cube); it replaces the normal pile shortcut for that visit.

With `debug=1`, contributor states follow activity timestamps; debug mode alone does not reseed or override them. Pass `status=clankin`, `status=chillin` or `status=sleepin` to pin everyone to one state, or repeat `ooga=<handle>:<mode>[:<caves>]` to set individual owners to `clank`, `chill` or `sleep`. Once any `ooga` flag is present, unlisted owners and omitted/invalid modes sleep, including maintainers and Sani. This fixture overrides `status=` and live activity for the visit. GitHub logins also work. Repeating an owner replaces its earlier setting. The companion gorillas follow their owners' modes.

Clanking requires a comma-separated cave list: `lab` for EntropyLab, `bca` for B.C.A., `obl` for Ooga Booga Land, and `lf` for Lightning Factory. Cave IDs (`c11`, `c10`, `c1`, `c2`) and repository names (`oogaboogax/entropylab`, `oogaboogax/bananacertifiedaccounting`, `oogaboogax/oogaboogaland`, `oogaboogax/lightningfoundry`) also work. Historical Lightning Factory/Foundry names and `bananapayserver` resolve to LF. Unknown caves are ignored; a clank entry with no valid caves sleeps. Workers cycle through only their listed caves. `&ooga=` makes everyone sleep. In normal play, recent contributions to either `lightningfoundry` or `bananapayserver` send the Ooga and its Clanker to the Lightning Factory cave.

Example: five clanking owners, five chilling owners, and everyone else sleeping. w-s-bitcoin visits all three repositories, portlandhodl visits lab/OBL, DrNeski visits lab/LF, bc1gui visits the lab, and 2140data visits OBL. Append this query to the built page's address:

```text
?debug=1&nosim=1&ooga=w-s-bitcoin:clank:lab,obl,lf&ooga=portlandhodl:clank:lab,obl&ooga=DrNeski:clank:lab,lf&ooga=bc1gui:clank:lab&ooga=2140data:clank:obl&ooga=SaniExp:chill&ooga=MrHodlX:chill&ooga=Holo-Elfstone:chill&ooga=Tmmmemcee:chill&ooga=YellowBrokeIt:chill
```

B.C.A. seats two gorillas at its desks and stands a third at a wait spot until one frees. Three owners clanking only there show it:

```text
?debug=1&nosim=1&ooga=w-s-bitcoin:clank:bca&ooga=portlandhodl:clank:bca&ooga=DrNeski:clank:bca
```

In the hub, `?debug=1&character=gorilla-SaniExp` starts controlling SaniExp's gorilla. `clanker-SaniExp` is an equivalent selection, and both prefixes work with `solo=1`. A sleeping selected contributor is woken for this debug visit. Click the canvas to focus combat controls.

While controlling a gorilla, **Space** jumps immediately; press it again in the air for the optional second jump. Holding does not charge or repeat. Walk toward a nearby climbable wall or edge to mount it. On the wall, **W/S** climb up/down and **A/D** move sideways; combine them for diagonal climbing. Automatic mounting and dismounting preserve the camera's position; look and zoom remain available, and camera following resumes smoothly when you move again.

With `?debug=1&gorillamove=1` on a page that names no character (so no Ooga is driven), click a gorilla, then click its destination on the ground, a ledge or a wall. The selected gorilla stays highlighted and plans walking and climbing from its current position. Wall routes can move sideways or diagonally while keeping the gorilla facing the stone. Click another destination to redirect it; **Escape** deselects it. A marker and status show its progress, and a blocked climb stays in place for inspection. The former `climbers=1` flag is an alias for this mode.

With `?debug=1&nosim=1&status=chillin&gorillarage=1` and game combat enabled, click an awake gorilla (a page naming no character drives no Ooga) to start continuous rage. It targets eligible Oogas within 35 m without requiring banana hits, using the normal grab, drag, charge and throw sequence. Click another gorilla to switch; **Escape** stops it and releases any captive. Possession, health depletion, signing in or leaving the scene also stops it. This debug flag takes precedence over `gorillamove=1`; ordinary rage keeps its 60-second limit and only targets its agitators.

## Test

```sh
npm test
```

A headless Chrome suite over the DevTools protocol, a clean console required. Needs Node 22+ and Chrome (`CHROME` points at the binary off macOS). `npm run test:full` is the full gate.

## Build and deploy

```sh
npm run build
```

Writes `oogaboogaland.html`, one self-contained page with the content policy pinned to its hashes. After each merge to `rock`, CI publishes the newest one as [a download](https://github.com/OogaBoogaX/oogaboogaland/releases/download/built-page/oogaboogaland.html). The old GitHub Pages address, https://oogaboogax.github.io/oogaboogaland/, now redirects to https://oogabooga.land/.

For a smaller offline download, `npm run build:offline` also writes `untracked/offline/oogaboogaland-core.html` and `untracked/offline/lounge.roompack`. The core runs on its own. To visit the lounge across the bridge behind the casino bar, choose the matching pack at the plaque on the closed gate at the bridge head once per session. The regular `oogaboogaland.html` includes the same artwork and needs no pack.

Two Cloudflare Workers serve the same site with GitHub sign-in, the shared island and voice: https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev and https://oogabooga.land (production) deploy through GitHub Actions, staging on every merge to `rock` and production by hand; `docs/cloudflare-setup.md` covers the setup and local development with `wrangler dev`, and `docs/auth-and-presence.md` the sign-in flow.

### Deploying to Cloudflare

Deploy only through GitHub Actions, and keep Cloudflare's Git connection (Workers Builds) **off** on both Workers. Two deploy systems on the same push race each other. On 2026-10-03 the Git connection deployed a static-only build next to Actions and wiped staging's secrets, which took down sign-in and voice.

| Environment | URL | Deploys |
|---|---|---|
| Staging | https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev | on every merge to `rock`, then Ooga Chat's staging from the same commit; by hand on any branch: **Actions → Deploy OBL staging → Run workflow**, until the next merge replaces it |
| Production | https://oogabooga.land | by hand once staging looks right: **Actions → Deploy OBL production → Run workflow** on `rock` |

Each workflow builds the site (`npm run build:site`), runs the Worker's checks, applies D1 migrations and deploys with `wrangler.<env>.jsonc`. A deploy drops live connections for a moment, and players reconnect on their own.

Don't:
- connect a Git repository under a Worker's **Settings → Build**;
- use **Edit code**, quick edit or deploy buttons on these Workers in the dashboard;
- run a plain `wrangler deploy` without `--config wrangler.<env>.jsonc`.

After each deploy, from `worker/`:
1. `npx wrangler deployments list --config ../wrangler.<env>.jsonc` shows one new deploy for the push.
2. `npx wrangler secret list --config ../wrangler.<env>.jsonc` lists `GITHUB_CLIENT_SECRET` and `REALTIME_SECRET`.
3. `curl -s https://<host>/api/me` returns `{"player":null}`, not HTML.
4. Two players, one of them in a second browser or a private window, sign in with GitHub, see each other move, and hear each other after **Join voice**.

**Emergency deploy**, only when GitHub Actions is unavailable. Run it from an up-to-date checkout of `rock`, logged in with `npx wrangler login` as a member of the Cloudflare account:

```sh
cd worker
npm ci
npm run deploy:staging      # or: npm run deploy:production
```

The scripts build the site, apply D1 migrations and deploy with the right config. They ship whatever is checked out, so pull `rock` first, then run the checks above.

**If sign-in or voice breaks after a deploy**, `wrangler deployments list` shows what deployed. A deploy that didn't come from Actions means something else is deploying: disconnect it. Then set that environment's own secrets again from the shared password manager:

```sh
npx wrangler secret put GITHUB_CLIENT_SECRET --config ../wrangler.<env>.jsonc
npx wrangler secret put REALTIME_SECRET --config ../wrangler.<env>.jsonc
```

Secrets take effect at once, without a redeploy.
- **Lost secrets:** a lost OAuth secret is regenerated on its GitHub OAuth App. A lost Realtime App Secret means a new SFU app, whose App ID goes into `REALTIME_APP_ID`.
- **"GitHub did not answer"** means a missing or wrong `GITHUB_CLIENT_SECRET`.
- **"Voice unavailable"** means a missing `REALTIME_SECRET` or `REALTIME_APP_ID`.

Your Ooga lives in a public repository of your own, `<you>/ooga-characters`, which you change whenever you like; one small file in `src/characters/` named after your GitHub handle joins you to the cast. [docs/make-your-ooga.md](docs/make-your-ooga.md) is the guide for you and your coding agent: what to decide first, how to make the repository and the joining pull request, and how to see your Ooga before you send it (`npm run character:studio -- <handle>` opens it in your browser on a bare pad with a chair, a bed, a hammock and a fire, and reloads as you save; `npm run character:preview` draws a still; `npm run character:check` says what the intake will make of the file). Click **2140data** on the island for a prompt that starts your agent on it.

## Privacy

No analytics and no personal data. Read-only requests only, nothing about the visitor sent: mempool.space (falling back to Esplora), Coinbase and other public price feeds, the oogatron stats worker, Timechain Index and, in the Timechain Sphere's Block Party, EDM Sessions' radio stream. The donation handle and message stay in localStorage.

On the Cloudflare site, signing in with GitHub is optional. A signed-in player's GitHub id, login, avatar URL, display name and session records are kept in the site's database until they sign out, the session expires or they delete the account (`DELETE /api/me`). The GitHub token is used once and never stored. Nothing is kept for visitors who don't sign in, except a question typed to Tess that the page can't answer by itself: it is sent to Anthropic for Claude to answer, and kept for 90 days with her answer and nothing that says who asked.

DSB Land additionally contacts public Bitcoin feeds and radio/media services; payment is always an explicit action in the visitor's wallet. Zuzu uses local mock replies and deterministic fallback and sends no conversations to an AI provider. Its provider-neutral backend is prepared but not deployed.

## License

Public domain under [The Ooga Booga License](LICENSE), a caveman-speak dedication with the meaning of The Unlicense.

Third-party music and code keep their own licences: see [CREDITS.md](CREDITS.md).

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md): what the project is for, what needs no permission, what needs a maintainer's yes before you build it, and what is not wanted.

Then read [AGENTS.md](AGENTS.md): the module layout, the engine patterns, how to add things, and the checks every change must pass.

For a new project cave or independently hosted land, use the [connection contract](docs/cave-connections.md) and [submission template](docs/templates/cave-connection.md). Map in ₿IFRÖST (also at `/bifrost`) lists the other lands and the independent sites, and the island's Map links each project cave's repository. External sites open in the same tab without transferring OBL account, inventory or voice data; browser Back returns to OBL.

Open your PR as a **draft** as soon as the work has its first commit, and tell your
AI assistant to keep it draft while the work is in progress, committing and pushing
at each working checkpoint so the branch keeps up with the work. Finish and polish
the implementation and authorized local checks, then update the description with
the result, validation and any remaining acceptance work before selecting **Ready
for review**. That signals a finished change for maintainers to review. If
substantial new work is needed, return the PR to draft; small review fixes can stay
ready. Once it is ready, batch related fixes before pushing, and let
required CI pass before merging. Drafts can still run some CI; draft status keeps
unfinished work out of the review queue and character intake.

## DSB Land

Reached through **₿IFRÖST** beyond the north pass. Walk through the DSB window in its chamber. To come home, use the **DSB Dialer** beside the upright gate and walk back through it into ₿IFRÖST.

Inside: a river boat and the **Bitcoin coaster** (ride on the live price), the **Meme Shop** (demo tokens for snacks and tomatoes), and **NodeRunner TV**, whose radio takes song requests paid over Lightning from your own wallet. **Turtle view** shows the whole land. A direct visit is `?scene=dsb`.

In the Chora's lower row, **Free Puppies Rescue** (VAC 1) has six puppies waiting to be adopted by signed-in visitors for their own Ooga, one dog a login: **Space** at the dog houses or a tap on a puppy, or on any of the hundreds of strays roaming DSB Land, opens the adoption. The dog follows its Ooga everywhere, flies along on a jetpack of its own when its Ooga does, eats a banana from the pile when tapped hungry, and poop, its own or the strays', is scooped with a tap.

On the beach in the Chora's lower row, **Free Hardware Wallets** (VAC 2) gives away ClownCard, Rektdger, BrickBox02, Passpoor, Jaded and SeedSnitcher devices from its vending machine (**Space** at it, or a tap). Click or tap the ground to set a carried one down, **Y** or the **Throw** button to throw it.

### Zuzu

Zuzu is DSB Land's physical black cat. Approach her and choose **Talk to Zuzu** for a compact free-form conversation panel. Replies are currently clearly labelled local mocks, with deterministic fallback; no real AI provider is connected. Conversation history resets when leaving DSB. The provider-neutral backend foundation is documented in [server/zuzu/README.md](server/zuzu/README.md); it is not deployed or bundled into the game.
