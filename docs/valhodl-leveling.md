# Valhodl leveling

What a player earns in Valhodl and what it opens. The rules live in `src/js/keep-progress.js` (pure, shared unchanged by the page and the Worker); the page keeps them in `src/js/scene-keep.js` (`progress`, `levelCard`, the shops), and a signed-in player's progress is saved in D1 through `worker/src/keep-progress.js`. **Keep this file current:** any change that adds a way to earn experience, a level gate, an unlock, a price or a kind of progress saved updates it in the same change.

## Player level (1 to 21)

Each level costs `100 × level^1.6` XP, rounded to 10; level 21 is reached at 98,960 XP in all.

| Source | XP |
|---|---|
| Enemy defeated, by its level 1 to 7 | 20, 40, 70, 110, 160, 220, 300 |
| Ship sunk: small raider, great raider, galleon or BIG BTC ship | 150, 400, 800 |
| Enemy tower brought down | 120 |
| Quest done, once each on any device | Eryk's Crystal 300, Cannon Basics 600, Red Sails 1,500, Bones of Shards 1,200, Clear the Lanes 800, Siege of Outpost 1,500, The Red Galleon 3,000, Break the Wall 4,000 |
| Battle survived on land | 30 × the highest enemy level fought |
| Battle survived at sea, by the largest raider fought | small 100, great 200, galleon 300 |

- **Weaker enemies pay less.** An enemy of level t counts as player level 3t: full XP up to 2 levels past that, then 25% less a level, nothing at 6 past. Ships count as 6 (small), 12 (great) and 18 (galleon).
- **Direct involvement only.** The player's own blows, spells and rams count, and only their own cannon balls (a cannon they man, the guns of a ship they sail). A raider pays only if they hit or rammed it before it sank. What the allied towers or the escorts destroy alone pays nobody.
- **A battle** runs from the first time an enemy engages the player until none has for 8 s (12 s at sea), and pays only if the player dealt damage and was not struck down or sunk.
- **ShipWars** (the faction sea battle run from the ShipWars dock, `src/js/keep-shipwars.js`): a match played to its end pays 300 XP for a win and 100 for a loss or a draw, with half as much ship XP (`SHIPWARS_XP`, `shipwars`), and a win pays 60 bananas (`SHIPWARS_BANANAS`). A player whose own hit sank an enemy match ship also gets that class's sinking XP. Match ships are issued by the match, so owned ships, upgrades, fireballs and ship abilities do not count in it. The leaderboard (wins and losses a faction, and each faction's top five winning captains) is the server's, in D1.

What a level gives:

| Level | Rank |
|---|---|
| 1 | Thrall |
| 4 | Karl |
| 8 | Huscarl |
| 12 | Hersir |
| 16 | Jarl |
| 21 | Konungr |

- **Health:** 10, plus 1 every two levels (20 at level 21), given at once on the level-up.
- **Weapons:** each has three levels (tiers). The sword is Eryk's Crystal's reward, given at level 1 whatever the player's level, and not sold; the others are bought at Aras-Son's stall in the keep's Armory (its second level). The player level each tier asks, tier 1 being the purchase:

| Weapon | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| Sword | 2 (the quest gives it) | 4 | 12 |
| Maul | 5 | 7 | 15 |
| Wand | 9 | 11 | 18 |
| Staff | 13 | 15 | 21 |

  Tiers 2 and 3 also need 100 and 1,200 mastery of that weapon (+1 a hit, +5 a kill with it in hand, only on enemies that still pay XP), besides their bananas. A blow does 1, 2 and 8 times the weapon's damage at levels 1 to 3; raising one costs its price (to level 2) and three times its price (to level 3). Every weapon swings three strikes at levels 1 and 2 and a fourth at level 3 (the sword raised to call lightning, the maul's slam, the wand's charged blast, the staff's charge and rune); the wand's and the staff's loadup, a held strike, comes at every level. From level 2 the wand's second strike throws three fireballs in a V, as the staff's does, and its third lobs one in an arc that bursts 10 m ahead, each throwing a fire swoosh larger than the level 3 sword's, as its slash and backhand do at level 1. Otherwise level 2 changes only damage and the look: the sword becomes the frost blade's shape in grey and black, sweeping fire with no flames or embers of its own; embers off the maul; a brighter gem on the wand and the staff. The maul's slam's pulse spreads half as far as the staff's. A save from before the dagger went is read with the sword in its place, its old level 4 as level 3 and its old level 3 as level 2.
- **Weapon gates are off for now** (`FREE_PLAY` in `scene-keep.js`): everyone keeps every weapon at its top tier while XP and mastery still build. `?debug=1&keepgates=1` turns them on for a try.

## Ship level (1 to 10)

Each ship level costs `200 × level^1.5` XP, rounded to 10; ship level 10 at 22,220 XP.

Ship XP: sailing a ship or rowing a boat (1 per 50 m, at most 300 an hour), ships sunk (as player XP), sea battles (100, 200, 300), enemy towers (120), and the sea quests (Cannon Basics 600, Red Sails 1,500, and Old Gunnar's four: 800, 1,500, 3,000 and 4,000).

| Ship level | Opens |
|---|---|
| 1 | The rowboat; the small longship comes with Cannon Basics |
| 2 | Full sail; hull and guns upgrades, rank 1 |
| 3 | Quick repair; sails upgrade, rank 1 |
| 4 | Smoke screen; **fireballs for a ship's guns** (at the shipwright) |
| 5 | The great longship for sale, 2,000 bananas; hull and guns rank 2 |
| 6 | Ram; sails rank 2 |
| 7 | **Thor's Light** for sale at the gun bench, 2,000 bananas |
| 8 | The galleon for sale, 10,000 bananas (and player level 16); hull and guns rank 3 |
| 9 | Sails rank 3 |

Each ship level has a rank at sea, as the player level has (`SHIP_RANKS`):

| Ship level | Ship rank |
|---|---|
| 1 | Oarsman |
| 2 | Deckhand |
| 4 | Steersman |
| 6 | Skipper |
| 8 | Sea Jarl |
| 10 | Admiral |

- The helm's five abilities are locked below their ship level for everyone (not held back by `FREE_PLAY`). The fifth, Thor's Light (key 5), must also be bought (`GEAR`, kept in the player's progress as `gear`): lightning strikes every enemy ship within 130 m three times, each bolt 10% of that ship's full hull (30% in all); then it is ready again 5 minutes later. With no enemy ship in range it is not spent.
- **Upgrades** apply to the small longship too, once Cannon Basics gives her (`nextUpgrade`'s `owned`).
- **Old Gunnar's Shipwright's Hall** (the south end of the shipyard's quay) sells the larger ships at its ship counter, and their upgrades, fireball shot and Thor's Light at its gun bench. Every row of his menu shows the level it asks, met or not. On a debug page (`debug=1`) every row may be bought, its levels waived and no bananas asked, and every class's upgrades are on offer whether sailed or not.
- **Upgrades** to each class owned, 3 ranks each, 200, 600 and 1,500 bananas (×2 for the great longship, ×4 for the galleon), fitted while its helm is held: hull +1 point, guns −15% reload, sails +5% speed.

## Cannon shot

Every cannon fires **iron balls** by default: half a fireball's harm (to a hull, a tower and among enemies as it bursts), a smaller burst, no light, no fire trail and no fire left burning.

| Guns | Shot |
|---|---|
| The ship the player sails | Iron, until they buy fireballs: ship level 4, 1,500 bananas, at Old Gunnar's gun bench |
| The cannons the player mans (turrets, tower galleries) | Iron, until they buy fireballs: player level 6, 1,000 bananas, at Old Gunnar's gun bench |
| Allied towers, the escort longships | Iron |
| Enemy ships | By their level: small raiders (3) iron; great raiders (5), galleons and BIG BTC ships (7) fireballs, from level 5 up |
| Enemy (BIG BTC) towers | Fireballs (tower level 6) |

The fireball upgrades are kept with the player's progress (`shot`).

## Old Gunnar's quests

Given at his desk in the Shipwright's Hall, one after another. Only the player's own guns count (a ship they sail, a cannon they man). Each pays player XP, the same ship XP, and bananas when handed in.

| Quest | Needs | Task | Pays |
|---|---|---|---|
| Clear the Lanes | Cannon Basics done, ship level 2 | Sink 5 raiders (any) | 800 XP, 800 ship XP, 300 bananas |
| Siege of Outpost | Clear the Lanes, ship level 4 | Sink BIG BTC's longships attacking Outpost Island (two waves, five and then three, small and great, no galleon) before all eight of its towers fall | 1,500 XP, 1,500 ship XP, 600 bananas |
| The Red Galleon | Siege of Outpost, ship level 6 | Sink a BIG BTC galleon | 3,000 XP, 3,000 ship XP, 1,500 bananas |
| Break the Wall | The Red Galleon, ship level 8 | Bring down 3 of BIG BTC's turrets | 4,000 XP, 4,000 ship XP, 2,000 bananas |

Siege of Outpost starts as the player comes within 260 m of Outpost Island. Each longship goes for the nearest tower still standing, but turns on the player when they sail within 130 m of it. They fire from range: none comes within 140 m of the island's middle. A tower takes 6 hits, then its spire catches fire and its cannon is wrecked; every tower is whole again once the siege ends, won or lost. If every tower falls, the player is told they failed and the siege restarts 8 s later while they are still near (on the next approach otherwise); if they leave the island's waters for 10 s, the quest goes back to its start, to try again on the next approach. Every longship that sinks counts toward the siege; the player's own sinkings also count for Clear the Lanes and their XP.

How far along each is stays in this browser (`ooga-keep-wright`); the quests' steps follow the account.

## What the player sees

- **Level card** in the bottom menu: the stone disc with the player's own face over it, the level in white over its top, the rank and an XP bar under it, and "+N XP" rising off it on each award; at a helm the ship level and ship rank in blue.
- **Player window**, opened by clicking the level card: the player's face and name, where their progress is saved (their account, with the server's own reading of their levels, or this browser), and rows for level and rank (XP to the next level and the next rank), ship level and ship rank (the same), health, each weapon's mastery, the ships they sail, what their guns fire, and the quests done.
- **A level gained:** gold beams up out of a rune under the player for about 3 s, a large "Level N · rank" banner, the quest chime and a line naming what it opened; other players in the land see the beams under them too.

## Saving

- Signed in, everything above (and the land's bananas, weapons and quest steps) is the account's: read on coming into Valhodl, written a few seconds after a change and on leaving (`GET`/`PUT /api/keep/progress`, D1 `keep_progress`, migration 0020, `KEEP_PROGRESS_LIMITER`).
- A write may gain no more than the record's credit: a pool of two minutes' steady play (`POOL`), refilled at that rate as time passes (`allowance`) and spent by each write's gains, so back-to-back writes earn nothing new. A quest done since the last write pays its own reward on top of the pool, once, and stays done: a write that leaves out a quest the account has done has it put back. Two copies written from different tabs (or a page that played on while the account could not be read) are merged, each keeping what it added since the copy both grew from (`merge`), rather than one taking the other's place, no count going past the most it holds. Each write carries an id (the page's own token and its count of writes); one whose answer was lost and is sent again is answered as already saved, never merged in a second time. The server keeps each page's newest write (32 pages, a week at most), and a page sends a write only once the last is answered, so it can say of a resent write that it was saved, or that it never was; it also keeps the highest revision of any entry it dropped, so a page with no entry left is still known as never saved unless something saved after the write was sent has been dropped. Only then is it unsure, and the stored copy decides: one lacking anything the write bought, finished or raised (`holds`; never a quest step, which play can move back) shows it was never saved, and it is merged in once; one holding all of it is taken as saved. The merge treats what is owned, done and raised as it treats counts (the stored copy plus what this page added since the copy it merges against), so a write taken as saved that never was is lost whole, its spend and what it bought or finished together, and nothing counts twice. The first write, this browser's brought in, may gain at most level 5 and 500 bananas.
- Every reply with a record carries the server's `summary`: level, rank, ship level and ship rank, worked out from the experience it stored (`keep-progress.js` `summary`), which the player window shows.
- Signed out, it stays in this browser. Deleting the account deletes the record.

## Not built yet

- New quests and enemies to fill the higher levels.
- The server deciding each kill itself. It already names whose blow brought down each shared land enemy (Cold Storj's, Shards' and the arena's) and whose guns sank each raider of no quest, and only that player is paid; the blows themselves are each page's word, bounded (at most 64 a blow), and a save is bounded by `allowance`.
- Runes and rested XP.
