# Games the Worker hosts

Some games run on the server rather than on one player's page: the Worker hosts each one in a Durable Object of its
own, and every page in it follows. The first is the arcade's ghost hunt (HALLOWEEN). The rest of the island stays on
the room (`docs/auth-and-presence.md`): presence, voice, chat, nameplate poses and the visual shot relay. None of a
hosted game's traffic passes through it.

## Why a game is hosted

The room used to elect one player's page to run the ghost hunt and relay its state to the others. That page was
trusted with everything. The others reported their own hits as a target and a number, which the host took as told. A
hunt also stalled when its host's tab hid, and was lost when the host left. Hosted on the server, the rules run in one
place no page controls, every hit is decided there, and a busy hunt costs the room nothing.

## Kinds, venues and instances

`worker/src/games.js` is the registry. A *kind* is one game's rules and limits; a *venue* is a place it is played.
Each kind and venue is one Durable Object, `GAMES.idFromName("<kind>:<venue>:v<version>")`.

- **Only listed names reach an object.** `/game/<kind>/<venue>` reaches an object only for a kind and venue the
  registry lists, so no page makes one.
- **Moving an instance takes a new version.** An object stays where it was first made, so bumping `version` is how
  an instance moves.
- **Where it is made.** `GAME_LOCATION_HINT` (a region such as `enam`) says where a new object is made. Without it,
  it is made near whoever connects first. Production sets `enam`; staging leaves it unset.

The ghost hunt is kind `ghost-hunt` at the venue `arena`: one arena, one hunt at a time, as the arcade has. More arenas
or private hunts would be more venues, or match tickets a matchmaker signs; neither exists yet.

The island's world is kind `island` at the venue `main` (`docs/island-world.md`). Every signed-in page on the island can follow it, it runs while one does, and it keeps no record: its `save` gives null, and the host writes nothing for a kind that has nothing stored.

A kind, in `games.js`:

| Member | What it is |
|---|---|
| `id`, `code`, `version`, `venues` | its name, its code in motion frames, its objects' version, where it is played |
| `tickMs`, `stateEvery` | how often it steps, and how many steps between whole states |
| `limits` | `sockets` an instance takes, `chars` a message may be |
| `buckets`, `bucketOf(t)` | each message type's token bucket (`rate` a second, `burst`) |
| `parse(message)` | a page's message as the kind reads it: false closes the socket, null ignores the message |
| `create(now, env, name)` | one instance's game (`env`, the Worker's bindings, for a kind that reads a feed; `name`, the object's, for a kind with several venues): `join`, `leave`, `message` (true when the state should go out now), `step(now)` (true on a change), `running`, `state`, `motion(frame, now)`, `save` (null once it has run down), `restore(data, now)`, and optionally `nextTickIn(now)` (ms to its next tick, in place of `tickMs`; at most two ticks), `stateFor(p, now)`, `accountWrites()`, `forget(id, now)`, `summary(now)`, `wakeAt(now)` (a moment the game must reach while nobody follows it, or 0; the host's alarm wakes it then to `step`) and `inspect()` (below) |
| `watchers` | optional: a page with no session may follow, as a watcher (below) |
| `accounts` | optional: the host keeps a record per account for the game (below) |
| `lobby` | optional: the Worker serves every venue's `summary` at `/api/games/<kind>` (below) |
| `durable` | optional: the host writes the game's record and the accounts' records together in one put, confirmed before the state that follows goes out (below) |

## The route

`handleGame` in `worker/src/index.js` handles `/game/<kind>/<venue>`. It is in `run_worker_first`.

- **Checks.** It requires a WebSocket upgrade from the site's own origin, a name the registry lists (404 otherwise,
  before any session lookup), and a session whose account owns an Ooga.
- **Limit.** `GAME_LIMITER` allows 20 connections a minute per account.
- **Identity.** It strips any `x-player-*` and `x-game-*` a client sent and sets its own, as the room's route does.
- **Watchers.** For a kind with `watchers`, a page with no session (or one whose account owns no Ooga) is passed on
  as a watcher (`asWatcher`: `x-game-watcher: 1` and the game's name, no identity at all), limited by
  `GAME_WATCH_LIMITER`, 60 connections a minute keyed by its address (`ip:<address>`), apart from `GAME_LIMITER`. Every other kind still answers 401.

`/api/me`'s `games` lists the kinds the Worker hosts when the `GAMES` binding exists. The page reads it into
`net.state.games` and follows only what is listed.

## The host

`worker/src/game-host.js`, class `GameHost`:

- **Sockets.** Hibernatable sockets keep `{ id, login, display, name }` in their attachment, so a woken object knows
  its game and players.
- **One per account.** A newer socket kicks the older with `replaced`; past `limits.sockets` a socket is kicked
  `full`.
- **Messages.** A page sends JSON text of at most `limits.chars`. Anything else, or anything `parse` refuses, closes
  the socket with 4400. Each message type spends its own bucket (protocol.js `takeToken`).
- **The tick.** A setTimeout chain runs only while the game says it runs, at most four of its fixed steps a call. An
  idle instance has no timer and hibernates, billed only while awake. It comes every `tickMs`, unless the game asks
  for its next one (`nextTickIn`): the island's world does, so each frame goes out just as its world finishes a step;
  the ghost hunt does not, and ticks as it always has.
- **Handing on.** A game's `message` may answer `{ relay }` instead of `true`: the host then sends
  `{ t: "r", id, m: relay }` to every other socket of the instance, nothing kept and no state sent. The page's link
  hands each to its `relay(id, m)` (`gameNet.open`'s option).
- **What goes out.** Every tick sends the motion frame. The whole state (`{ t: "state", now, s }`) goes every
  `stateEvery` ticks and at once on a change; a page joining gets `welcome { you, kind, now, tickMs }` and the state
  at once.
- **Saving.** While the game runs, its record is saved every 5 s and on each change. A restarted object (every deploy
  restarts every object and drops every socket) picks the game up if the record is under 10 minutes old (or the
  kind's own `keepMs`), and deletes it otherwise. A game that has run down deletes its record, and an alarm set with the first save deletes one left
  older than that.
- **Durable kinds.** For a kind with `durable` (the poker tables) the game's record goes in one storage put with the
  accounts' records the game hands over, without `allowUnconfirmed`, and before the state that follows is sent, so the
  output gate holds that state until storage has it; a write that fails resets the object to its last record. Such a
  kind saves on every change, every join and leave, and when a record is handed over.
- **Waking with nobody there.** A kind with `wakeAt` names a moment it must reach while no page follows it; the host
  sets the alarm for it as the last page leaves (and as a restarted object finds nobody), steps the game when it fires,
  writes its record and sets the next, until `wakeAt` gives 0. The ghost hunt and the island's world have none.
- **Private state.** A kind with `stateFor(p, now)` gives each socket its own state instead of one `state()` for
  every page, at the welcome, on a change and every `stateEvery` ticks alike.
- **Watchers.** A watcher's socket gets a negative id of its own (never an account's) and no replacing. Watchers have
  their own cap, `limits.watchers`, inside `limits.sockets`; the rest is kept for signed-in players, and a player who
  arrives at a full instance takes the oldest watcher's place (that watcher is kicked `full`), so watchers never lock
  a player out. The kind sees `p.watcher` and lets it only watch.
- **Accounts.** For a kind with `accounts`, each account's record lives at `account:<id>` in the object's storage,
  apart from the game's record and stamped (`at`) each time it is written and each time its account joins. It is read
  as the player's socket joins (`join(p, now, kept)`), written whenever the game hands records over
  (`accountWrites()`, after every join, leave, message and tick; null deletes), and deleted by
  `forgetAccount(name, id)`, which DELETE /api/me calls on every venue of every such kind (game-summaries.js
  `forgetGameAccounts`, which asks a venue that fails twice more): the account's socket is kicked `deleted`, the game
  lets go of it (`forget`), and its record goes. For kinds with the default account retention, the alarm also sweeps any record 30 days past its stamp
  (`ACCOUNT_KEEP_MS`), so a record a deletion never reached is gone within 30 days: nothing can refresh it once the
  account is gone.
- **Summaries.** `summary(name)` (an RPC) answers the game's `summary(now)`. It binds and wakes the object but starts
  nothing, since a kind runs only while a page follows it. The Worker serves every venue's at `/api/games/<kind>` for a
  kind with `lobby`, cached at the edge for 15 s (game-summaries.js).
- **Inspector.** A game's `inspect()`, if it has one, rides the host's state to the Inspector.
- **Debug.** `GAME_DEBUG_IDS` (account ids, comma-separated, for staging) marks accounts the kind may let pause a game
  or start it past its first round.

The page's side is `src/js/game-net.js`:

- **Opening.** `gameNet.open(kind, venue, { state, motion })` gives a link.
- **Staying connected.** The link reconnects with net.js's backoff, lets go after five minutes hidden (unless `keep()`
  says the player is in a live game, as one seated and playing at a poker table is), and comes back when the tab is shown.
- **Clock.** It keeps the server's clock from the fastest trip's stamp (`serverNow`, good once `synced`).
- **Sending and stopping.** It sends JSON text. A kick stops it for good and says why (`refused`).

## The motion frame

`src/js/game-wire.js` is shared unchanged by the page and the Worker. All values are little-endian.

| Part | Layout |
|---|---|
| Header | magic `OGM1` (u32), kind code (u8), format (u8), row count (u16), server time (f64, ms), game time (f64, ms), confirmation count (u16) |
| Each row | type (u8), slot (u8), id (u16, its low 16 bits), x, y and z (i16, in centimetres about the game's middle), heading (u8, of a whole turn), flags (u8) |
| Each confirmation | shooter (u32), round number (u16), target (u16), damage (u8), flags (u8) |

`decode` refuses anything that is not a whole frame of this format.

## The past: interpolation and rewind

`src/js/game-timeline.js`, also shared, keeps a game's last moments as whole tables of rows (`push(t, rows)`).

- **Row layout.** Each row's first number is the id of what stands in its slot, and its last is that thing's flags
  (0 for an empty slot).
- **Sampling.** `sample(t, out)` eases the positions between the two moments either side of `t` where the same id
  stands in the slot at both. Otherwise it takes the nearer moment's row, and it clamps to the moments kept.

The server keeps one to rewind a shot to the moment its shooter's page showed. A page keeps one to draw the game a
little behind the server's newest, smoothly between ticks.

## The ghost hunt

`worker/src/games/ghost-hunt.js` (HALLOWEEN) runs the page's own rules, `src/js/ghost-sim.js`, unchanged, on the
server's clock. They now include the arena (`ARENA`, which the suite checks against the arcade's) and what a shot
meets.

**Presence.**
- A page in the arena sends where its player stands: about the arena's middle, at most ten times a second, and once
  a second while still.
- Each tick presents every player whose pose is under 3 s old and inside the arena.
- A pose that jumps farther than an Ooga runs makes its player absent for half a second.
- Only a player standing in the arena may wake the herald or ready up.
- A page that drops and comes back keeps its place in the hunt.

**Shots.** A page sends each rifle round as `{ t: "shot", q, at, o, d, l, h }`: its number, the hunt time the page
showed, its origin and direction, how far it went, and the ids the page saw it and the two monkeys' rocks meet (-1
for none). A bash is `{ t: "bash", q, at, h }`. The server takes a round only when:

1. **The shooter may fire.** The shooter is in the hunt, standing, during a fight, and within the rate (12 a second,
   a burst of 6).
2. **The origin fits.** The round leaves from within 1.5 m of where the shooter's page last said they stand, plus as
   far as they could have run since.

It then decides the hit:

1. **Rewind.** It takes the target table back to `at`, at most 600 ms back, with its 16 ticks of history.
2. **Find the target.** The rules' own test (`resolveShot`) takes the page's target if the line passes within 0.3 m of
   its ball. Otherwise it takes the nearest ball the line enters within 0.15 m.
3. **Land it.** The hit lands with the rules' damage (`shotDamage`, halved while an hourglass stands). A page's own
   number never counts.
4. **Monkeys.** A hunter's monkeys fire from where the rules have them (`monkeyOrigin`, `monkeyAim`).
5. **Bash.** A bash meets what is just in front of its hunter (`resolveBash`), for 4.

Each landed round goes back in the next motion frame's confirmations.

**What pages show.**
- The whole state goes out four times a second, and every enemy's place every tick.
- A following page draws enemies 120 ms behind the server's newest motion, eased between ticks (ghost-game.js
  `smooth`), and shifts the hunt's own clock back by as much. What it shows is a moment the server can rewind a shot
  to.
- A page shows its predicted hits at once (the number, the sound and the flash), but kills and health come from the
  server's state.
- A page alone (signed out, or with no backend) runs the same rules itself.

**What stays the page's own.** The server checks movement only for plausibility, so a page could still lie about
where its player stands. The page also decides how far its round went before scenery stopped it: the server keeps
that length only for aiming the monkeys and tests the round's whole reach, through the totems too.

## Valhodl (the Byzantine Keep)

`worker/src/games/keep.js` hosts a land rather than a match: kind `keep` at the venue `keep`, one object
(`keep:keep:v1`) holding Valhodl's (the Byzantine Keep's) quest state. It runs `src/js/keep-rules.js` unchanged.

- **Messages.** `act { id, part }` works one part of a puzzle; `here` says a page is still in the land, once a minute.
- **What players do, handed on.** `ship { k, x, z, yaw, v, hp, max, sink, helm, use }` (a player's own ship or rowboat,
  `k` its kind, `small`, `large`, `galleon` or `row`; `{ k, off: 1 }` once she is gone), `gun { o, k, g }` (the gun
  `g` of player `o`'s ship of kind `k` they man, `{ off: 1 }` letting go), `mend { o, k, n }` (a crewmate's point of
  that ship's hull mended, taken on her row up to her `max` and by her owner's page), `shot { x, y, z, vx, vy, vz, f, g }` (a cannon
  ball fired, for the others to fly for the look alone), `arm { id, level }` (the weapon in hand) and `atk` (an attack:
  its move `k`, step, charge, held time, where the attacker stood and, for a cast, its direction), each checked and
  clamped, are handed on to the other pages (`{ relay }`). The state carries every ship (`ships`, a row each,
  `[owner, kind, x, z, yaw, v, hp, sink, helm, name, max]`, `max` her hull as fitted), every manned gun (`guns`, `[gunner, owner, kind, gun]`, one
  gunner a gun, the first claim keeping it) and each player's weapon (`arms`), so a page coming in sees them at once.
- **The ships kept.** One ship and one rowboat a player, at most 80 in all, kept by `owner:kind` past their owner's page
  closing, for `TTL` (an hour) from their owner's last `helm` or `use`, checked as the land ticks and as a player
  joins, never on a timer. They are saved with the record, and the kind's `keepMs` (an hour, in place of
  `RESUME_MS`) keeps that record and its sweep's alarm for as long; a restart picks the ships up within their hour,
  the quest's open passages only within 10 minutes of the last save (`RULES_MS`, `restore(data, now, at)`). Limits: 320
  characters a message; `ship` 24 a second, `gun` 2, `mend` 1, `shot` 12, `arm` 1, `atk` 10.
- **The enemy ships.** While anyone is in the land (`running`: every player who joined or has been heard from), it
  ticks every 100 ms and runs the raiders of no quest (`src/js/keep-sea-sim.js`, pure and seeded, imported
  unchanged), sending them in the state every other tick (`sea`: a row a raider, x, z, yaw, speed, hull, sinking and
  hunting, and the latest 16 events, each numbered: `fire` a ball's start and velocity, `sink` the raider and the
  player whose own gun sank her, `back` one returned). Their marks are the ships and rowboats somebody steers or rows
  (`helm`). A page's hit is `hit { r, n, mine }`. With nobody
  in the land it has no timer and sleeps; about 1% of a CPU while it runs.
- **The land enemies.** On the same tick it runs Cold Storj's, Shards' and the arena's enemies (`src/js/keep-foes-sim.js`,
  pure and seeded, imported unchanged: 49 in `posts()`'s order; the islet's skeletons, the dragon and the keep's halls
  stay each page's own), sending in the state those within 160 m of a player and the fallen (`land`: a row an enemy,
  f, x, z, y, yaw, speed, swing, cut, health, dead, whom it hunts and leaping or grabbing, and the latest 24 events:
  `leap` from and to, `grab` whom a wolf took, `shot` the point fired at, `die` whose blow brought it down, `home`).
  Their marks are the players on foot in the yard (`pos { x, y, z }` four times a second, `{ off: 1 }`, forgotten 3 s
  after the last). Each page works out what lands on its own visitor from what it shows (a swing coming down, a leap's
  landing, a shot's flight); a page's blow is `fhit { f, n, push, dx, dz, hold, ash, mine }`, at most 64 a blow,
  bounded rather than proven. Limits: `pos` 6 a second, `fhit` 20.
- **What is kept.** While anything has been touched, each change and each `here` saves the rules' snapshot, so the
  land keeps its open passages while anyone is there and for 10 minutes after the last has gone. `here` also sends
  the state round again, which puts a page right after the object restarted under it. With the ships, the record
  names their owners' accounts and display names, for an hour from each ship's last use.
- **ShipWars.** On the same tick it runs the faction sea battle of the ShipWars dock (`src/js/keep-shipwars.js`,
  pure and seeded, imported unchanged). Its lobby is whoever's `pos` stands in a zone on the dock; a page sends
  `swready { on }`, and in a match `swship { s, x, z, yaw, v }` (a captain's ship), `swhit { s, n }` (a ball that met
  an enemy ship, checked and taken off her hull here), `swmend { s, n }` and `swgun { s, g }` / `{ off }`. The state
  carries the match as `sw` (phase, clock, lobby, players, ship rows with hull and effects, score, storm, shards,
  events, result) and the leaderboard as `swb`. A match's result is written once to D1 through
  `worker/src/shipwars.js` (`shipwars_factions`, `shipwars_captains`, migration 0021), which also answers the public
  `GET /api/shipwars` (kept in the edge cache, `caches.default`, for 15 s). A hit counts from the ship whose gun the
  shooter mans (or let go of within a ball's flight, 8 s; else their own), a player may mend any ship of their faction a point no sooner than every 4.5 s, and a
  player gone in the countdown is out of the match. A `ship` may carry `sm`, the seconds its page's smoke screen still
  hides it, and the raiders do not fire on it meanwhile. While a match runs the raiders keep out of its arena. Nothing of a match is saved with the
  record: a restart mid-match ends it.
- **One link for the whole land.** The yard and the keep's halls share the page's link to the object
  (scene-keep.js `BL.keepLink`): it stays open across the switch between them and both send `here`, so what has
  been opened is kept however long a visitor stays inside.
- **What stays on the room.** Presence, poses and voice, as for every scene. The land is far bigger than the room's
  ±360 m bound on a position, so each pose is sent from the middle of the area it is in, under that area's zone
  (zone-map.js `FRAME_SETS`).

## Ember Den's tables (poker)

`worker/src/games/poker.js` (#962) hosts the Ember Den's live poker: kind `poker`, one venue a table (`table-1` on,
as many as `poker-carry.js` `npcSeats` lists, the practice tables' NPC seat patterns, one a table of
`pokerRules.TABLES`, eight), so each table is one object. It runs the page's own rules
(`src/js/poker-rules.js`) and seats the practice tables' NPCs where a practice table seats them.

**The server deals.** The rules shuffle with `crypto.getRandomValues` and deal in their own order (two rounds from the
dealer's left, a burn before the flop, the turn and the river); the deck is kept only in the table's own storage, for
recovery (below), and never sent to a page. The encrypted-deck protocol is not used here.

**Who sees what.** Every socket gets its own state (`stateFor`): `{ v, table, game, clock, play, nextHandAt, watching,
you }`, where `game` is the rules' snapshot as that socket's seat sees it. A player gets their own hole cards and
nobody else's; a watcher, or a signed-in page not seated, gets every hole card face down. Cards turn up only when the
rules make them public: the board as it is dealt, the contenders' hands at a showdown. `clock` names the open turn's
seat, when it opens, when its action clock runs out and when its time bank does; for an NPC only the action clock,
never when it will act, which would hint at what it decided. Nothing logs or reports a card: the Inspector gets the
hand number, the phase and who is seated and watching (`inspect`), the lobby the public summary.

**Names and ids.** The rules know a person only by their seat's label, "Player 3", and that is all a watcher and the
public lobby see. A signed-in page gets the players' display names laid over the labels (seats, history, result), as
the site shows names only to signed-in viewers, and each one's login, so it can show their own Ooga in the chair.
The login is held only while their page is connected, never in the table's record. No page gets another person's account id: a person's own seat carries
`u<id>`, every other person's `seat-<n>`.

**Messages.** All in one token bucket, `poker` (4 a second, a burst of 8), and only from a signed-in page:

| Message | What it does |
|---|---|
| `sit { seat, plan }` | takes the seat with no chips (`look`), or draws them at once (`post`, `wait`, an older page) (an NPC's chair is given up when asked for or when none is free); one still playing its hand is claimed for that player alone (`claimed` on the seat) and theirs as the NPC folds or its result has been seen; seated, it takes back a stand asked for in this hand |
| `stand` | stands at once between hands; during one, its remaining turns are checked or folded at once and it stands at the next hand's start |
| `plan { plan, chips }` | watching from the chair, draws that many chips and joins, posting the big blind or waiting for it |
| `refill` | up to the starting stack between hands, from the player's total; standing (the cashier), their total up to 1,000 (10,000 once they have had that many) if they have no chips at a table |
| `act { a, n, h, v }` | `fold`, `check`, `call`, or `raise` to `n`, for hand `h`, chosen at the table's version `v` (the snapshot's `version`); refused unless it is that seat's turn in that hand at that version, so a repeated tap or a late message never plays a later turn. Either way the page gets the state back with `you.ack` set to `v`; `createHosted` holds the buttons (`busy`) until the version moves or that ack comes |

**Presentation** (`worker/src/games/poker-play.js`, #955). `play` is the hand's public timeline: the rules' own
presentation `sequence` (the list every page's dealer plays), timed on the server's clock. An event is `[hand, n, kind,
a, b, at, until]`, its id the hand and its place `n` (its place in `sequence`), `kind, a, b` that entry's, its times the
server's. The kinds are hole cards, burns, board cards, folds, reveals and the result, then the dealer's collect and
shuffle after it, queued one behind another at the dealer's pace (`poker-rules.js` `DEAL`, which `poker-deal.js` plays
at too); none carries a card. A turn's clock opens (`clock.startAt`) when
the last card dealt lies on the felt, so it may be later than the state naming it; an NPC's think time counts from there
too. A move made sooner is taken. The timeline and the clocks are absolute and kept with the hand, so a page that joins,
reconnects or finds the table restarted gets the ones it would have had and starts at the event playing now. A hand dealt
while the last one's shuffle still plays queues behind it. No chip sweep or award has an event of its own yet: they
fall within the result's.

**Clocks** (#959 part 12). Every turn has a 15 s action clock and, behind it, a 30 s time bank that carries between
hands and gets 5 s back every five hands, drawn on only if the player's page is connected when the action clock runs
out (one that goes while drawing on it is played at once). A clock that runs out checks if it may, else folds. An
NPC decides at its turn's start with the rules' `botAction` (which reads only its own seat's view) and acts after a
think time drawn for the spot: 0.4 to 1.2 s for a fold or a check, 0.8 to 2 s for a call, 1.6 to 4 s for a raise, an all
in or a river call, now and then a tank of up to 5.8 s; never past its clock. Hands come 6 s apart, and after an all in
whose streets are run out in one go, longer by the dealer's waits between them (1.6 s before each street after the
first, 0.8 s after the last), which `poker-play.js` times as the page's dealer plays them.

**Running only while followed.** `running` is true while any page follows the table, seated or watching; the table then
plays on, NPC hands included. The tick is the host's own, asked for as each clock or the next deal comes due
(`nextTickIn`, at most a second apart). With nobody connected the host keeps no timer, and:

- **A hand only NPCs are dealt into** sleeps where it stood. No alarm, no record (a table with nobody seated keeps
  none), and when someone comes back its clocks carry on from where they stood.
- **A hand a person is dealt into** keeps its absolute deadlines. The host sets an alarm for the next one (`wakeAt`);
  at each wake the disconnected people's clocks check or fold for them (no time bank without a page), the NPCs act, the
  record is written and the alarm is set for the next, until the hand ends. No new hand is dealt with nobody there, so
  the wakes stop with the hand: a handful of wakes, never an idle timer. A page coming back finds the clocks where they
  would have been, not moved on by its absence, and the next deal `HAND_GAP_MS` after it returns.

**Chips.** Free, one total a player, in D1 (`poker_chips`, migration `0016_poker_chips.sql`; `poker-bank.js`). A seat
starts empty. The player asks for an amount (`plan { plan, chips }`), between the table's least (20 big blinds, at most
half the starting stack) and its starting stack, and the table draws it; standing pays back what the seat holds. A page
never names a total, and an amount it asks for is only ever a wish. Free chips bring a total up to 1,000 and no further,
or to 10,000 for a player who has ever held 10,000 in all (`unlocked`, migration `0018_poker_top_up.sql`; `you.full` tells the page; each change brings the hand ends the database has not heard of, `ends`),
counting what the player has at this table, and none are given to a player holding chips at another. Each change is a
compare-and-swap on the player's row, so two tables asking at once cannot spend the same chips, and each can be repeated
safely: a sitting (`sid`) numbers its draws (`op`), and is paid back once. The table keeps `account:<id>` (`{ sid, op,
stack, owed }`) while the seat or an earlier sitting (`owed`) owes chips, a restart pays every sitting in before anyone
draws anew, and the alarm pays in what is left behind. The changes are the game's `jobs`,
which the host runs in order (`game-host.js` `work`), trying again every 5 s while the database does not answer; a table
nobody follows stands its players after two minutes, so their chips are free for another. Records from before players had a
total are not carried over. The row also counts every free chip a player is given (`free`, migration
`0017_poker_free_chips.sql`), and the chips button in the banner opens the ten highest totals less that
count (`/api/poker-chips`, `poker-chips.js`). Each table says what
its seats hold (`hold`) once a hand's result has been seen, so the board follows play without showing it early. A page shows
a result just seen at its own seat at once (its chips less the free ones, `you.given`), marked as saving until the board has it, 30 s at most. A reload keeps the seat (the newer socket replaces the older); a player whose page
has been gone 30 s stands at the next hand's start, their stack kept, and an NPC with the table's starting stack takes the chair,
counting among a host's NPCs (one who asks to stand leaves it empty; the last person gone leaves the table to its
own NPCs). DELETE /api/me drops the account's seat and record at every table, an NPC
taking that chair too. A seated page that signs out plays on at a practice table built from the live one, every other
player an NPC holding their chips (scene-poker.js `toPractice`).

**Recovery and settlement.** While a person is seated the table keeps a game record (`save`): the rules' whole state
(`dump`: deck, position in it, board, bets, who has acted, the history), the people (seat, stack, time bank, standing,
pending sit, their last `ack`), the open turn's clock with an NPC's decision and think time, and the next deal. A
restarted object (every deploy) restores it (`restore`) and carries on the same hand: the clocks keep their deadlines,
an NPC acts as it had decided, and an act already taken moved the version on, so its message replayed is refused. The
kind is `durable`: the host writes the record and the accounts' records the game hands over in one storage put,
confirmed (no `allowUnconfirmed`), and before the state that follows goes out. A hand's settlement (the stacks at its
end) therefore lands whole with the table's record or not at all; the output gate holds the state until storage has it,
and a failed write resets the object to its last record (`ctx.abort`, with a line in the Inspector; the alarm fails so it is tried again, an account's deletion answers false so the Worker asks again), from which the hand plays to its end again and settles. Stacks
are absolute, so a settlement written twice is the same settlement. **Abort policy:** a record older than 10 minutes
(`RESUME_MS`) when the object starts is deleted rather than restored, and the hand it held is void: no chip moves, and
each player's account record holds their stack from before that hand. The wakes above end a hand well inside that. Watchers are at most 24 a table; a signed-in
player arriving at a full table takes a watcher's place.

**The lobby.** `/api/games/poker` gives every table's public summary (`{ table, hand, phase, pot, board, seats: [{ name,
bot, stack, inHand, folded }], people, free, watching, at }`), cached at the edge for 15 s.

**The page.** `src/js/poker-live.js` follows a hosted table (`createHosted`) for every signed-in visitor where the Worker
offers `poker`: the floor connects them as they arrive or sign in (a practice seat held first is settled and stood up),
and practice is shut while they are signed in. Signed out, or with no Worker offering it, the floor keeps its practice
tables and the external service as before. A remote player's own Ooga sits at their chair on every other page: at the
table a page follows by the name the server gave their seat, at the others (seen only through the lobby's labels) by
their seat alone (`poker-presence.js`). It holds one socket at a time, to the table the visitor watches or sits at (scene-poker.js's `watch`
moves it), and shows the others from the lobby's summaries, read every 20 s while the page shows. A table nobody sits at
deals nothing on the server: each page plays its computer opponents itself, at its own practice table (`local`, stepped
by scene-poker.js's practice loop on the practice clock), until the followed state or a summary says someone sits there,
when the server's table takes its place and the page's hand under way is called off (`abort`).

**A table's rules.** The first person to sit at a hosted table nobody sits at hosts it: their page opens Set up your
table (blinds from the rules' `BLINDS`, 5/10 to 50/100; a starting stack from `STACKS`, 1,000 to 10,000, which a
person with no chips kept there sits down with, everyone refills to and the host's opponents bring, the table's felt
limit `FELT_MAX`, 1,000,000, which poker-chips.js sizes its pool from; time to act
from `ACT_CHOICES`, 10 to 45 s; 0 to `NPC_MAX` computer opponents) and sends `setup { blinds, act, bots, stack }`, which
only the host may. Sitting down at a table only its computer opponents play seats the person there and then (a hand the
server still had under way, from before tables of NPCs alone stopped dealing there, ends at once, `abort`, every stack
refunded); nothing is dealt until the host sends their rules (`setup.awaiting`, with `setup.hostSeat` their chair), however
long that takes. Others may sit meanwhile, in first person, with the host's name over the middle of the table ("… is
starting a game"); a host gone `AWAY_MS` while choosing stands, their chair left empty, and the choice passes to the
person seated longest, or with nobody left the table is its NPCs' again. Whoever becomes host of a table nobody sat at chooses first however they came to the chair, including a seat asked for during a hand and given once everyone else has stood. Every seat starts that first hand on exactly the starting stack (`rebuy`: a person's chips past it go onto their
rack, still theirs). The page draws the server's turn clock (`clock`, converted by poker-live.js into the panel's form in
seconds on the server's clock, `now`) on the acting seat, over the visitor's cards and, on their own turn, across the
top of the betting buttons in first person. The blinds and opponents change
between hands, the clock from the next turn; the host can change them again from Table rules. With no opponents and
nobody else seated the dealer waits. A host who stands hands the table to the person seated longest, and the last to
stand returns it to its defaults and the practice tables' opponents. Every state carries `setup` and the host's `you.host`.
A person's chip stacking style (`style`, or `sit`'s `style`) is laid over their seat in every state and the lobby's
summary, never put in the rules, so it bumps no version and voids no move in flight. The server deals by itself, so the
page shows no Deal button at these tables.

**Not yet.** #962's verifiable dealing (the per-position commitments, player seeds, card openings and hand record);
the page playing `play` back (its dealer, #955); following the table the Ooga is near (with hysteresis) rather than the one selected; the HUD's
wording for a hosted table (it still speaks of checked shuffles); retiring the encrypted-deck code and the `/poker/*`
gateway once hosted tables are live.

## Cost

Measured in Node, a four-player hunt's rules take 0.03 ms a tick, about 0.5 ms of CPU a second. Durable Object CPU is
not billed. Messages a page sends are billed at 20 to 1 and those it receives are free; an object is billed only
while it is awake. A four-player hunt is about 12,000 billed requests an hour. The room's own load drops, since it no
longer relays the hunt.

## Privacy

The hosted DSB rescue keeps its world checkpoint indefinitely, including stray routes and generations, simulation time, and outstanding piles. It contains no account ownership. Its private `account:<id>` record keeps the adopted dog (id, name and breed), scoop count, migration status, last drop time, and the last command, sequence and result for reconnects. It has no inactivity expiry. Account deletion closes rescue admission, evicts the socket and erases the record. Same-zone peers receive the dog and its current pose under a session identifier. Companion poses live only in memory.

While a hunt runs, its object's storage holds the hunt as the rules snapshot it, which includes its players' numeric
account ids. The record is deleted when the hunt ends. An alarm set with its first save deletes one left 10 minutes
past its last save, even if nobody comes back to wake the object.

Each Ember Den table's object keeps, for every account that has sat there, one record: `account:<numeric id>` holding
`{ stack, at }`, a count of free, unredeemable chips and when it was last written or its account last joined. No login,
name or card is in it. DELETE /api/me asks every table to drop it (a table that fails is asked again), and the
table's own alarm deletes any record 30 days past its stamp, so one a deletion never reached goes within 30 days. While a
person is seated the table also keeps its game record: its seats and hand (cards included) and, for each signed-in
person there, their numeric account id and display name. It is deleted once nobody is seated, or by the alarm 10 minutes
after its last save. Watchers and the public lobby get seat labels, never a name or an account id.

## Waterfront blackjack

The seven `blackjack-1` through `blackjack-7` venues each run a server-owned game in
`worker/src/games/blackjack.js`. The host checks bets and moves against the shared blackjack rules.
Players buy in and cash out through poker’s D1 play-chip balance. Signed-out players can practice locally.

A seated player can invite an online Ooga from Options when either neighbouring chair is open. The room sends the invitation
to that player only. They can inspect the chair and current table minimum before sitting. The table checks the chair and
the inviter’s sitting ID again when they accept, so a later occupant cannot inherit the invitation.

The first person to sit hosts the table, as at a poker table. They choose the minimum and maximum bet, starting stack,
time to act, time between hands and computer players (`setup`, from the choices in `blackjack-rules.js`), and nothing is
bet and no chips drawn until they have. A host who keeps someone waiting a minute, or leaves, hands the table to whoever
has sat longest; with nobody left it goes back to its defaults. Rules changed later start with the next hand. A round is
dealt once everyone who can bet has, or when the time between hands is up. Someone who stands up mid-round and sits back
down keeps their seat.

Cards come from a shoe of six decks that carries over from hand to hand, its first card burned. Once the cut card (1.25 to
1.75 decks from the back) is out, the hand is finished and a new shoe shuffled; betting stays open meanwhile, but nothing is
dealt until the dealer's shuffle has played. Pages hear only the shoe's number, how many cards it holds and whether its cut
card is out. A shoe played to its last card finishes the hand from the cards already played.

Players can split pairs up to four hands and surrender their first two cards for half their bet. The dealer peeks under an ace or a ten before play, without offering insurance or even money. Two side bets, Perfect Pairs and 21+3, are each the table's minimum, settled with the round; a bet message's
`sides` gives them (`[0, 0]` when left out, so older pages still bet).

Voice works as at the poker tables: the room numbers the blackjack tables after them (8 to 14), so a seated player hears
their table and whoever stands near it, and someone beside or watching a table hears its players.

A player socket at `/game/blackjack/<venue>` receives the public cards, its own seat and balance,
and the other players’ display names and logins. A separate random token identifies each sitting.
An adjacent-seat request carries the neighbour’s token so the host can recheck the choice before buying in.
A restored sitting keeps its token. A new sitting gets a new token.

A rail preview connects with `?rail=1`. It uses a watcher slot even for a signed-in visitor and
receives anonymous seat labels. The public lobby at `/api/games/blackjack` uses those labels too.
The named directory at `/api/games/blackjack?seating=1` authenticates and rate-limits each account
before reading a separate 15-second edge entry. Named responses sent to the browser are private
and carry `no-store`. The host rechecks the seat against the current game even on a fresh directory read.
