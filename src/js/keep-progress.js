// Valhodl's progression as rules (scene-keep.js runs them for the page, worker/src/keep-progress.js for the
// account's saved copy): a player's level from experience, 1 to `CAP`, earned from enemies defeated, ships sunk,
// quests done and battles survived; what each level opens (weapons to buy and raise, health, a rank); a weapon's
// mastery, earned by using it; and a ship level, 1 to `SHIP_CAP`, from sailing and sea fights, which opens the helm's
// abilities, the larger ships to buy and their upgrades. Pure: no DOM, clock or randomness, loadable in Node and the
// Worker, as keep-rules.js is.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};

  const CAP = 21, SHIP_CAP = 10;
  const round10 = (n) => Math.round(n / 10) * 10;
  /** Experience from level `L` to the next. */
  const need = (L) => round10(100 * Math.pow(L, 1.6));
  const shipNeed = (L) => round10(200 * Math.pow(L, 1.5));
  const totals = (cap, each) => { const out = [0, 0]; for (let L = 1; L < cap; L++) out.push(out[L] + each(L)); return out; };
  // TOTAL[L]: the experience at which level L begins.
  const TOTAL = totals(CAP, need), SHIP_TOTAL = totals(SHIP_CAP, shipNeed);
  const MAX_XP = TOTAL[CAP], MAX_SHIP_XP = SHIP_TOTAL[SHIP_CAP];
  const levelIn = (table, cap, xp) => { let L = 1; while (L < cap && xp >= table[L + 1]) L++; return L; };
  const levelOf = (xp) => levelIn(TOTAL, CAP, xp), shipLevelOf = (xp) => levelIn(SHIP_TOTAL, SHIP_CAP, xp);
  /** How far through its level `xp` stands, 0 to 1 (1 at the cap). */
  const partIn = (table, cap, xp) => { const L = levelIn(table, cap, xp); return L >= cap ? 1 : (xp - table[L]) / (table[L + 1] - table[L]); };
  const part = (xp) => partIn(TOTAL, CAP, xp), shipPart = (xp) => partIn(SHIP_TOTAL, SHIP_CAP, xp);

  // What pays: an enemy by its level (scene-keep.js `FOE_LEVELS`), a ship sunk by its class, a quest by its id, a
  // battle survived by the hardest thing fought in it.
  const FOE_XP = [0, 20, 40, 70, 110, 160, 220, 300];
  const SHIP_CLASSES = ["small", "large", "galleon"];
  const SINK_XP = { small: 150, large: 400, galleon: 800 };
  const TOWER_XP = 120;
  const QUEST_XP = { crystal: 300, cannon: 600, sails: 1500, shards: 1200, lanes: 800, outpost: 1500, redgalleon: 3000, wall: 4000 };
  const SEA_QUESTS = ["cannon", "sails", "lanes", "outpost", "redgalleon", "wall"];
  // Old Gunnar's quests at the Shipwright's Hall, one after another: the ship level each asks before he gives it, and
  // the bananas it pays on top of its experience (the land's purse, paid by the scene when it is done).
  const QUEST_GATE = { lanes: 2, outpost: 4, redgalleon: 6, wall: 8 };
  // A ShipWars match: experience for a win and for a loss or a draw (half as much again to the ship), and the
  // bananas a win pays.
  const SHIPWARS_XP = { win: 300, loss: 100 }, SHIPWARS_BANANAS = 60;
  const QUEST_BANANAS = { lanes: 300, outpost: 600, redgalleon: 1500, wall: 2000 };
  /** Whether Gunnar may give quest `id` now: `{ ok, ship }`, `ship` the ship level it asks. */
  const canTakeQuest = (state, id) => { const ship = QUEST_GATE[id] || 0; return { ok: shipLevelOf(state.shipXp) >= ship, ship }; };
  const BATTLE_XP = 30, SEA_BATTLE_XP = { small: 100, large: 200, galleon: 300 };
  const SAIL_XP = { per: 50, hour: 300 };
  // An enemy far below the player pays less: an enemy of level t is worth player level `WORTH * t` (a ship its
  // class's), paying in full up to `FULL` levels past that, then `STEP` less a level.
  const WORTH = 3, SHIP_WORTH = { small: 6, large: 12, galleon: 18 }, FULL = 2, STEP = 0.25;
  const scaleAt = (level, worth) => Math.max(0, Math.min(1, 1 - (level - worth - FULL) * STEP));
  const scale = (level, foe) => scaleAt(level, WORTH * foe);
  const shipScale = (level, cls) => scaleAt(level, SHIP_WORTH[cls] || 6);

  const HEALTH = 10;
  const healthAt = (L) => HEALTH + Math.floor(L / 2);
  const RANKS = [[1, "Thrall"], [4, "Karl"], [8, "Huscarl"], [12, "Hersir"], [16, "Jarl"], [21, "Konungr"]];
  const rankOf = (L) => { let name = RANKS[0][1]; for (const [at, n] of RANKS) if (L >= at) name = n; return name; };
  // A ship level's rank at sea, as `RANKS` is the player level's.
  const SHIP_RANKS = [[1, "Oarsman"], [2, "Deckhand"], [4, "Steersman"], [6, "Skipper"], [8, "Sea Jarl"], [10, "Admiral"]];
  const shipRankOf = (L) => { let name = SHIP_RANKS[0][1]; for (const [at, n] of SHIP_RANKS) if (L >= at) name = n; return name; };
  /** What a state comes to, as the menu's player window and the Worker's replies show it. */
  const summary = (state) => { const level = levelOf(state.xp), ship = shipLevelOf(state.shipXp); return { level, rank: rankOf(level), shipLevel: ship, shipRank: shipRankOf(ship), xp: state.xp, shipXp: state.shipXp }; };

  // The player level each weapon's tiers ask (tier 1 is buying it; the sword's is Eryk's Crystal's reward, given
  // whatever the level), and the mastery tiers 2 and 3 ask.
  const WEAPON_GATES = { sword: [2, 4, 12], axe: [5, 7, 15], wand: [9, 11, 18], staff: [13, 15, 21] };
  const WEAPONS = Object.keys(WEAPON_GATES);
  const MASTERY = [0, 100, 1200], MASTERY_HIT = 1, MASTERY_KILL = 5, MAX_MASTERY = MASTERY[2];
  /** What stands between `state` and tier `tier` (1 to 3) of weapon `id`: `ok`, and the level and mastery it asks. */
  const gate = (state, id, tier) => {
    const G = WEAPON_GATES[id];
    if (!G) return { ok: true, level: 1, mastery: 0, have: 0 };
    const level = G[tier - 1], mastery = MASTERY[tier - 1], have = state.mastery[id] || 0;
    return { ok: levelOf(state.xp) >= level && have >= mastery, level, mastery, have };
  };
  const canBuy = (state, id) => gate(state, id, 1);
  const canRaise = (state, id, from) => gate(state, id, from + 1);

  // The ship level at which each of the helm's four abilities opens (scene-keep.js `SHIP_ACTS`), the larger ships'
  // prices and what buying one asks, and the upgrades to a class owned: `ranks` of each, each rank its ship level
  // and price (times the class's `COST`).
  const ACT_LEVEL = { sail: 2, mend: 3, smoke: 4, ram: 6, thor: 7 };
  const SHIP_BUY = { large: { price: 2000, ship: 5, level: 1 }, galleon: { price: 10000, ship: 8, level: 16 } };
  const UPGRADES = { hull: { ship: [2, 5, 8], add: 1 }, guns: { ship: [2, 5, 8], cut: 0.15 }, sails: { ship: [3, 6, 9], gain: 0.05 } };
  const UPGRADE_IDS = Object.keys(UPGRADES), UPGRADE_PRICE = [200, 600, 1500], COST = { small: 1, large: 2, galleon: 4 };
  const canBuyShip = (state, cls) => { const B = SHIP_BUY[cls]; return !B ? { ok: false, ship: 0, level: 0, price: 0 } : { ok: shipLevelOf(state.shipXp) >= B.ship && levelOf(state.xp) >= B.level, ship: B.ship, level: B.level, price: B.price }; };
  const rankOfUpgrade = (state, cls, id) => (state.upgrades[cls] && state.upgrades[cls][id]) || 0;
  /** The next rank of upgrade `id` to class `cls` (`owned`: whether the visitor sails one, the small longship's
   *  being Cannon Basics' to give rather than bought): null when there is none left, else its ship level, price and `ok`. */
  const nextUpgrade = (state, cls, id, owned = state.ships.includes(cls)) => {
    const U = UPGRADES[id], at = rankOfUpgrade(state, cls, id);
    if (!U || at >= U.ship.length) return null;
    return { rank: at + 1, ship: U.ship[at], price: UPGRADE_PRICE[at] * COST[cls], ok: owned && shipLevelOf(state.shipXp) >= U.ship[at] };
  };
  /** What a class's upgrades come to: hull points added, the share of a reload kept, the share of speed gained. */
  const fitted = (state, cls) => ({ hull: rankOfUpgrade(state, cls, "hull") * UPGRADES.hull.add, reload: 1 - rankOfUpgrade(state, cls, "guns") * UPGRADES.guns.cut, speed: 1 + rankOfUpgrade(state, cls, "sails") * UPGRADES.sails.gain });

  // What a cannon fires (`SHOT`): an iron ball by default, a fireball for whoever has bought it. An iron ball does
  // `iron` of a fireball's harm (to a hull, a tower, and among the enemy as it bursts) and leaves no fire. The
  // visitor's own guns fire iron until they buy fireballs (`FIRE_SHOT`): for a ship's guns at Old Gunnar the shipwright
  // from a ship level, for the cannons they man from a player level, each for bananas (`canFireShot`; kept in
  // `shot`). The land's other guns: allied ones (the towers that defend, the escorts) fire iron; an enemy fires
  // fireballs from level `enemyFire` up, its level by its class (`enemyLevel`) or the hostile towers' `towerLevel`.
  const SHOT = { iron: 0.5, enemyLevel: { small: 3, large: 5, galleon: 7 }, enemyFire: 5, towerLevel: 6 };
  const FIRE_SHOT = { ship: { ship: 4, level: 1, price: 1500 }, cannon: { ship: 1, level: 6, price: 1000 } };
  const SHOT_KINDS = Object.keys(FIRE_SHOT);
  const firesFire = (state, kind) => state.shot.includes(kind);
  const canFireShot = (state, kind) => { const F = FIRE_SHOT[kind]; return !F ? { ok: false, ship: 0, level: 0, price: 0 } : { ok: !state.shot.includes(kind) && shipLevelOf(state.shipXp) >= F.ship && levelOf(state.xp) >= F.level, ship: F.ship, level: F.level, price: F.price }; };
  // The helm's sailing weapons bought at Old Gunnar's gun bench (kept in `gear`): Thor's Light, lightning on every
  // enemy ship in range (scene-keep.js `SHIP_ACTS`' `thor`), from a ship level and player level, for bananas.
  const GEAR = { thor: { ship: 7, level: 1, price: 2000 } };
  const GEAR_IDS = Object.keys(GEAR);
  const canBuyGear = (state, id) => { const G = GEAR[id]; return !G ? { ok: false, ship: 0, level: 0, price: 0 } : { ok: !state.gear.includes(id) && shipLevelOf(state.shipXp) >= G.ship && levelOf(state.xp) >= G.level, ship: G.ship, level: G.level, price: G.price }; };
  const enemyFires = (cls) => (SHOT.enemyLevel[cls] || 0) >= SHOT.enemyFire;
  const fresh = () => ({ xp: 0, shipXp: 0, mastery: {}, ships: [], upgrades: {}, done: [], shot: [], gear: [] });
  const whole = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  /** `raw` as a checked state, or null for anything that is not one. */
  const load = (raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (!whole(raw.xp, MAX_XP) || !whole(raw.shipXp, MAX_SHIP_XP)) return null;
    const out = fresh();
    out.xp = raw.xp; out.shipXp = raw.shipXp;
    if (raw.mastery !== undefined) {
      if (!raw.mastery || typeof raw.mastery !== "object" || Array.isArray(raw.mastery)) return null;
      for (const id of Object.keys(raw.mastery)) { if (!WEAPONS.includes(id) || !whole(raw.mastery[id], MAX_MASTERY)) return null; if (raw.mastery[id]) out.mastery[id] = raw.mastery[id]; }
    }
    if (raw.ships !== undefined) {
      if (!Array.isArray(raw.ships) || raw.ships.length > SHIP_CLASSES.length) return null;
      for (const c of raw.ships) { if (!SHIP_CLASSES.includes(c) || out.ships.includes(c)) return null; out.ships.push(c); }
    }
    // The quests already paid for, so a quest pays once on every device.
    if (raw.done !== undefined) {
      if (!Array.isArray(raw.done) || raw.done.length > Object.keys(QUEST_XP).length) return null;
      for (const id of raw.done) { if (!Object.hasOwn(QUEST_XP, id) || out.done.includes(id)) return null; out.done.push(id); }
    }
    if (raw.shot !== undefined) {
      if (!Array.isArray(raw.shot) || raw.shot.length > SHOT_KINDS.length) return null;
      for (const k of raw.shot) { if (!SHOT_KINDS.includes(k) || out.shot.includes(k)) return null; out.shot.push(k); }
    }
    if (raw.gear !== undefined) {
      if (!Array.isArray(raw.gear) || raw.gear.length > GEAR_IDS.length) return null;
      for (const k of raw.gear) { if (!GEAR_IDS.includes(k) || out.gear.includes(k)) return null; out.gear.push(k); }
    }
    if (raw.upgrades !== undefined) {
      if (!raw.upgrades || typeof raw.upgrades !== "object" || Array.isArray(raw.upgrades)) return null;
      for (const c of Object.keys(raw.upgrades)) {
        const U = raw.upgrades[c];
        if (!SHIP_CLASSES.includes(c) || !U || typeof U !== "object" || Array.isArray(U)) return null;
        const row = {};
        for (const id of Object.keys(U)) { if (!UPGRADE_IDS.includes(id) || !whole(U[id], UPGRADES[id].ship.length)) return null; if (U[id]) row[id] = U[id]; }
        if (Object.keys(row).length) out.upgrades[c] = row;
      }
    }
    return out;
  };

  // Awards, each changing `state` in place and answering what it gave: `{ xp, shipXp, from, to, shipFrom, shipTo }`.
  const give = (state, xp, shipXp) => {
    const from = levelOf(state.xp), shipFrom = shipLevelOf(state.shipXp);
    const gave = Math.min(MAX_XP - state.xp, Math.max(0, Math.round(xp))), gaveShip = Math.min(MAX_SHIP_XP - state.shipXp, Math.max(0, Math.round(shipXp)));
    state.xp += gave; state.shipXp += gaveShip;
    return { xp: gave, shipXp: gaveShip, from, to: levelOf(state.xp), shipFrom, shipTo: shipLevelOf(state.shipXp) };
  };
  const kill = (state, foe) => give(state, (FOE_XP[foe] || 0) * scale(levelOf(state.xp), foe), 0);
  /** A hit (or with `killed` the kill) on an enemy of level `foe` with weapon `id` in hand: the mastery it added. */
  const practise = (state, id, foe, killed) => {
    if (!WEAPONS.includes(id) || scale(levelOf(state.xp), foe) <= 0) return 0;
    const had = state.mastery[id] || 0, now = Math.min(MAX_MASTERY, had + (killed ? MASTERY_KILL : MASTERY_HIT));
    if (now > had) state.mastery[id] = now;
    return now - had;
  };
  const sink = (state, cls) => { const xp = (SINK_XP[cls] || 0) * shipScale(levelOf(state.xp), cls); return give(state, xp, SINK_XP[cls] || 0); };
  const tower = (state) => give(state, TOWER_XP, TOWER_XP);
  /** A ShipWars match played to its end (src/js/keep-shipwars.js): `SHIPWARS_XP` for a win, a loss or a draw. */
  const shipwars = (state, won) => { const X = SHIPWARS_XP[won ? "win" : "loss"]; return give(state, X, X / 2); };
  const quest = (state, id) => {
    if (!Object.hasOwn(QUEST_XP, id) || state.done.includes(id)) return give(state, 0, 0);
    state.done.push(id);
    return give(state, QUEST_XP[id], SEA_QUESTS.includes(id) ? QUEST_XP[id] : 0);
  };
  /** A fight survived on land against enemies up to level `foe`, or at sea against ships up to class `cls`. */
  const battle = (state, foe, cls) => cls ? give(state, SEA_BATTLE_XP[cls] * shipScale(levelOf(state.xp), cls), SEA_BATTLE_XP[cls]) : give(state, BATTLE_XP * foe * scale(levelOf(state.xp), foe), 0);
  const sailed = (state, xp) => give(state, 0, xp);

  // What a saved copy may gain (the Worker's bound on a write): what steady, hard play earns over `seconds`
  // (`allowance`), credited to a pool that holds at most `RATE.slack` seconds' worth (`POOL`), so a burst (a quest's
  // reward) still fits, and each write spends what it gained from it; back-to-back writes earn nothing new.
  const RATE = { xp: 60, shipXp: 25, mastery: 6, bananas: 40, slack: 120 };
  const allowance = (seconds) => { const t = Math.max(0, seconds); return { xp: Math.ceil(t * RATE.xp), shipXp: Math.ceil(t * RATE.shipXp), mastery: Math.ceil(t * RATE.mastery), bananas: Math.ceil(t * RATE.bananas) }; };
  const POOL = Object.freeze({ xp: RATE.slack * RATE.xp, shipXp: RATE.slack * RATE.shipXp, mastery: RATE.slack * RATE.mastery, bananas: RATE.slack * RATE.bananas });

  // Two copies of one account's saved record that both grew from `base` (another tab wrote `stored` meanwhile, or this
  // page played on while the account could not be read): what each added kept, neither copy taking the other's place.
  // Counts gain what each side gained over `base` (bananas what each side earned or spent), lists and sets are joined,
  // levels and upgrades the higher, each quest the further step (`order(id, step)`, its index in the quest's steps),
  // and the weapon in hand and each weapon's chosen level `mine`'s where this page changed them. All three are whole
  // records `{ p, purse, quests }` and none is changed; the answer is a new one.
  const BANANAS_MAX = 1e9;
  const merge = (base, mine, stored, order) => {
    // Each count gains no further than the most it can hold, so the merge of two copies near it still loads. What is
    // owned, done or raised goes three ways as the counts do: the stored copy with what `mine` added since `base`, so a
    // write merged against a copy that already held it (one taken as saved) brings back neither its spend nor what it bought.
    const B = base || { p: fresh(), purse: { bananas: 0 }, quests: {} }, gain = (b, m, st, most) => Math.min(most, st + Math.max(0, m - b));
    const join = (st = [], m = [], b = []) => [...new Set([...st, ...m.filter((id) => !b.includes(id))])];
    // A rank `mine` raised past `base`'s: the higher of the two where the stored copy holds `base`'s, else only the
    // ranks raised since, on top of what is stored, as the price paid for them is the only one counted.
    // `floor`: what an absent rank stands at (a weapon's level 1, a ship's upgrade 0).
    const raised = (st = {}, m = {}, b = {}, floor = 0) => { const out = { ...st }; for (const k of Object.keys(m)) { const was = b[k] || floor, has = out[k] || floor; if (m[k] > was) out[k] = has >= was ? Math.max(has, m[k]) : has + m[k] - was; } return out; };
    const BU = B.p.upgrades || {}, BQ = B.quests || {};
    const p = { ...stored.p, xp: gain(B.p.xp, mine.p.xp, stored.p.xp, MAX_XP), shipXp: gain(B.p.shipXp, mine.p.shipXp, stored.p.shipXp, MAX_SHIP_XP),
      mastery: {}, ships: join(stored.p.ships, mine.p.ships, B.p.ships), done: join(stored.p.done, mine.p.done, B.p.done), shot: join(stored.p.shot, mine.p.shot, B.p.shot), gear: join(stored.p.gear, mine.p.gear, B.p.gear), upgrades: { ...(stored.p.upgrades || {}) } };
    for (const id of new Set([...Object.keys(stored.p.mastery || {}), ...Object.keys(mine.p.mastery || {})])) p.mastery[id] = gain((B.p.mastery || {})[id] || 0, (mine.p.mastery || {})[id] || 0, (stored.p.mastery || {})[id] || 0, MAX_MASTERY);
    for (const c of Object.keys(mine.p.upgrades || {})) p.upgrades[c] = raised((stored.p.upgrades || {})[c], mine.p.upgrades[c], BU[c]);
    const BP = B.purse || {}, MP = mine.purse, SP = stored.purse;
    const purse = { ...SP, bananas: Math.min(BANANAS_MAX, Math.max(0, SP.bananas + (MP.bananas - (BP.bananas || 0)))), owned: join(SP.owned, MP.owned, BP.owned), levels: raised(SP.levels, MP.levels, BP.levels, 1),
      active: MP.active !== BP.active ? MP.active : SP.active, use: { ...SP.use } };
    if (purse.active !== null && purse.active !== undefined && !purse.owned.includes(purse.active)) purse.active = SP.active;
    for (const id of Object.keys(MP.use || {})) if ((BP.use || {})[id] !== MP.use[id] && purse.owned.includes(id)) purse.use[id] = MP.use[id];
    for (const id of Object.keys(purse.levels)) if (!purse.owned.includes(id)) delete purse.levels[id];
    const quests = { ...stored.quests };
    for (const id of Object.keys(mine.quests || {})) { const a = mine.quests[id], b = quests[id]; if (a !== BQ[id] && (b === undefined || order(id, a) > order(id, b))) quests[id] = a; }
    return { p, purse, quests };
  };
  // Whether `stored` holds everything `sent` added since `base`: each thing owned, done, bought or fitted and each rank
  // raised. Nothing of those is ever taken away once saved, so a stored copy that lacks any shows `sent` was never saved
  // (a write the server could not vouch for, scene-keep.js `sync`). Quest steps are left out: play moves some back
  // (Cannon Basics `battle` to `tower`, Siege of Outpost `battle` to `sail`), and what a quest pays is in `done`.
  const holds = (stored, sent, base) => {
    const B = base || { p: fresh(), purse: {}, quests: {} };
    const all = (st = [], s = [], b = []) => s.every((id) => b.includes(id) || st.includes(id));
    const ranks = (st = {}, s = {}, b = {}, floor = 0) => Object.keys(s).every((k) => s[k] <= (b[k] || floor) || (st[k] || floor) >= s[k]);
    const SU = stored.p.upgrades || {}, BU = B.p.upgrades || {};
    return all(stored.p.ships, sent.p.ships, B.p.ships) && all(stored.p.done, sent.p.done, B.p.done) && all(stored.p.shot, sent.p.shot, B.p.shot) && all(stored.p.gear, sent.p.gear, B.p.gear)
      && all(stored.purse.owned, sent.purse.owned, (B.purse || {}).owned) && ranks(stored.purse.levels, sent.purse.levels, (B.purse || {}).levels, 1)
      && Object.keys(sent.p.upgrades || {}).every((c) => ranks(SU[c], sent.p.upgrades[c], BU[c]));
  };

  BL.keepProgress = { CAP, SHIP_CAP, TOTAL, SHIP_TOTAL, MAX_XP, MAX_SHIP_XP, need, shipNeed, levelOf, shipLevelOf, part, shipPart, FOE_XP, SINK_XP, QUEST_XP, BATTLE_XP, SEA_BATTLE_XP, SAIL_XP, TOWER_XP, SHIP_CLASSES,
    scale, shipScale, HEALTH, healthAt, RANKS, rankOf, WEAPON_GATES, WEAPONS, MASTERY, MAX_MASTERY, gate, canBuy, canRaise, ACT_LEVEL, SHIP_BUY, UPGRADES, UPGRADE_IDS, UPGRADE_PRICE, COST, canBuyShip, rankOfUpgrade, nextUpgrade, fitted,
    SHOT, FIRE_SHOT, SHOT_KINDS, firesFire, canFireShot, enemyFires, GEAR, GEAR_IDS, canBuyGear,
    QUEST_GATE, QUEST_BANANAS, SEA_QUESTS, SHIPWARS_XP, SHIPWARS_BANANAS, shipwars, canTakeQuest, SHIP_RANKS, shipRankOf, summary,
    fresh, load, kill, practise, sink, tower, quest, battle, sailed, allowance, POOL, merge, holds };
})();
