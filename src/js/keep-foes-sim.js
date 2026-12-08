// Valhodl's land enemies as the server runs them (worker/src/games/keep.js), so every player in the land sees the same
// ones: Cold Storj's red trolls and wolves (spread over its land, `storjPosts`) and frost skeletons
// (patrolling its mountains' paths, `patrolPosts`), Shards' skeletons, trolls, blue and green skeletons and its two
// roaming goblin sorcerers, the arena's ember and ice wraiths and the ember wraiths on its bridge, in `posts()`'s order, each one's index there the `f` every
// message names (the islet's skeletons and the keep's halls stay each page's own). Pure and loadable in Node
// (keep-layout.js's queries), seeded (`mulberry32`) and stepped in fixed `STEP`s.
//
// `AI` is how each kind moves and fights, scene-keep.js's specs' numbers (the page checks its own against these at
// load and throws on a difference); the page keeps how each looks. Each enemy comes after the nearest player its rules
// allow (`chase`: Cold Storj's land near it, Shards' near it, the arena's rock), walking or running, turns to them,
// and within reach swings, chains its cuts, leaps (an ogre), takes them in its jaws (a wolf) or fires (a troll, a
// goblin); what lands on a player is each page's to work out from what it shows (a blow as the swing comes down, a
// leap's landing, a shot's flight), but for a wolf's grab, which names whom it took (`grab`). A shot is an event
// (`shot`: the point it is aimed at), an ogre's leap too (`leap`: from and to). A page's hit comes back as `hit`
// (`hurt(f, n, by, push, dx, dz, hold, ash)`), and the one that brings it down names whose blow it was (`die`'s `by`,
// 0 for none), for that page's experience and bananas; `home` once it stands at its post again.
//
// `create({ seed })`, then `step(dt, players)` (players: `{ id, x, y, z }`, y the feet, for every player on foot in the
// land's yard), `hurt`, `rows()` (a row an enemy near anyone: f, x, z, y, yaw, v, swing, cut, hp, dead, whom it
// hunts, flags: 1 leaping, 2 grabbing), `events` (each `[seq, kind, ...]`) and `since(seq)`.
(() => {
  "use strict";
  const scope = typeof window !== "undefined" ? window : globalThis;
  const BL = scope.BL = scope.BL || {};
  const L = BL.keepLayout;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mulberry32 = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const STEP = 0.1, EVENTS = 64;
  // How far a player may be from an enemy for it to be worked (beyond, it stands as it is) and to be sent.
  const AWAKE = 160;
  // As scene-keep.js has them: Cold Storj's and Shards' chase, the knock-back's reel, the walk's step.
  const STORJ_CHASE = { aggro: 16, leash: 45 }, SHARDS_CHASE = { aggro: 12, leash: 26 }, REEL = 0.4, STEP_UP = L.STEP;
  const LEVELS = [null, { hp: 3, blow: 1 }, { hp: 6, blow: 1 }, { hp: 10, blow: 2 }, { hp: 16, blow: 3 }, { hp: 24, blow: 3 }, { hp: 32, blow: 4 }, { hp: 42, blow: 4 }];
  const at = (level, spec) => ({ ...spec, level, ...LEVELS[level] });
  const SKEL = at(1, { respawn: 20, sprint: true, walk: 2.3, run: 5.6, near: 1.7, far: 6, accel: 9, turn: 6, r: 0.38, swing: 0.9, every: [0.7, 1.3], reach: 2.3, arc: 0.9, at: 0.5, grace: 5, tall: 2 });
  const OGRE = at(4, { respawn: 60, walk: 2.2, run: 5.2, near: 3.1, far: 10, accel: 6, turn: 3.6, r: 1.1, swing: 1.3, every: [0.9, 1.7], reach: 4.6, arc: 0.8, at: 0.5, grace: 6, tall: 4,
    leap: { from: 10, least: 4, tall: 9, wind: 0.3, time: 0.8, rise: 4.2, hit: 3, stun: 1, every: [4.5, 7] } });
  // The green skeleton is the white one half again as large (keep-models.js `GREEN_SCALE`).
  const G = 1.5;
  /** Each shared kind's rules, by the name `posts()` gives it. */
  const AI = {
    skeleton: SKEL,
    blue: at(2, { ...SKEL }),
    green: at(3, { ...SKEL, near: SKEL.near * G, far: SKEL.far * G, r: SKEL.r * G, reach: SKEL.reach * G, tall: SKEL.tall * G, run: SKEL.run * 1.1 }),
    // The frost skeleton: the green one's size and pace at level 6, patrolling Cold Storj's mountain paths.
    frost: at(6, { ...SKEL, near: SKEL.near * G, far: SKEL.far * G, r: SKEL.r * G, reach: SKEL.reach * G, tall: SKEL.tall * G, run: SKEL.run * 1.1 }),
    ogre: OGRE,
    // pilot.js `WALK.speed`, a player's walk.
    yellow: at(3, { ...OGRE, respawn: 30, walk: 2.4, run: 7.75, near: 2.6, far: 6, accel: 12, turn: 5, r: OGRE.r / 2, swing: 1.7, every: [1, 1.8], reach: 3.6, at: 0.56, tall: OGRE.tall / 2, sprint: true, leap: null }),
    troll: at(4, { ...OGRE, respawn: 60, hp: 8, walk: 2, run: 4.2, near: 7.5, far: 10, turn: 2.6, swing: 1.5, every: [1.7, 3], reach: 10.3, arc: 0.3, at: 0.44, leap: null, shot: { range: 60, close: 4 }, muzzle: 3.4 }),
    wolf: at(3, { respawn: 45, sprint: true, walk: 2.2, run: 9.6, near: 2.6, far: 7, accel: 14, turn: 5, r: 1, swing: 0.6, every: [1.6, 2.6], reach: 3.9, arc: 0.75, at: 0.45, grace: 4, tall: 3,
      grab: { reach: 3.6, arc: 0.6, wait: 1, time: 2 }, prowl: { roam: 10, pause: [1.6, 4.6], aggro: 24, leash: 60, sleep: 110 } }),
    goblin: at(4, { respawn: 40, walk: 2.2, run: 5.2, near: 10, far: 16, accel: 8, turn: 4.2, r: 0.84, swing: 1.15, every: [1.4, 2.6], reach: 18, arc: 0.35, at: 0.5, grace: 4, tall: 3.2, shot: { range: 50, close: 5 }, muzzle: 3.1 }),
    // The ember wraith: level 4 with a level 2 sword, a level 2 enemy's blow; its pause between chains short.
    wraith: { ...at(4, { respawn: 60, sprint: true, walk: 2.4, run: 5.8, near: 2, far: 7, accel: 10, turn: 6.5, r: 0.5, swing: 0.55, every: [0.5, 1], reach: 3.1, arc: 0.9, at: 0.5, grace: 4, tall: 2.4,
      combo: { cuts: [{ swing: 0.6, at: 0.5 }, { swing: 0.5, at: 0.5, arc: 1.5 }, { swing: 0.9, at: 0.5, all: true }] } }), blow: LEVELS[2].blow }
  };
  // The ice wraith: the ember wraith in light blue and white at level 3, with a level 3 sword, its own level's blow.
  AI.icewraith = at(3, { ...AI.wraith });
  // Places spread over each of Cold Storj's two strips (either side of its channel), `perStrip` a strip, each
  // `[ x, z, y, yaw, strip ]`: over its open ground on a grid `STORJ_STEP` apart (kept `STORJ_EDGE` in from its cliffs,
  // off its mountains, its docks' terraces, the ways up from them, its houses, towers and stone knights, and `clear`
  // from each of `avoid`), the first the one farthest from its dock, then each next the one farthest from those
  // chosen, so they stand spread over the whole strip, each facing toward its dock. Its enemies' posts
  // (`storjPosts`), and the page's orange crystals (scene-keep.js `STORJ_GEMS`).
  const STORJ_STEP = 5, STORJ_EDGE = 10;
  const storjSpread = (perStrip, avoid = [], clear = 0) => {
    const S = L.STORJ, out = [];
    S.docks.forEach((d, strip) => {
      const free = [];
      for (let x = S.west + STORJ_EDGE; x < S.east - STORJ_EDGE; x += STORJ_STEP) for (let z = S.z - S.b; z < S.z + S.b; z += STORJ_STEP) {
        if ((z - d.bank) * d.face > 0 || !L.storjLand(x, z) || Math.min(L.storjCoast(x, z), L.storjInlet(x, z)) < STORJ_EDGE) continue;
        if (L.onTerrace(x, z) > 0.02 || L.onSpur(x, z).k > 0.02 || L.storjHouse(x, z, 4)) continue;
        if (S.mountains.some((m) => Math.hypot(x - m.x, z - m.z) < m.foot + 3)) continue;
        if (S.turrets.some((q) => Math.hypot(x - q.x, z - q.z) < 9) || S.statues.some((q) => Math.hypot(x - q.x, z - q.z) < 14)) continue;
        if (avoid.some((q) => Math.hypot(x - q.x, z - q.z) < clear)) continue;
        const h = L.storjHeight(x, z);
        if (h > 24 || h < L.SEA + 3) continue;
        free.push({ x, z, d: Infinity });
      }
      for (const q of free) q.d = 1e9 - Math.hypot(q.x - S.x, q.z - d.bank);
      for (let n = 0; n < perStrip && free.length; n++) {
        let best = 0;
        for (let j = 1; j < free.length; j++) if (free[j].d > free[best].d) best = j;
        const q = free[best], toward = d.bank - d.face * S.terrace.depth;
        out.push({ x: q.x, z: q.z, y: L.supportAt(q.x, q.z, 40, true, true), yaw: Math.atan2(S.x - q.x, toward - q.z), strip });
        free.splice(best, 1);
        for (const f of free) f.d = Math.min(f.d >= 1e8 ? Infinity : f.d, Math.hypot(f.x - q.x, f.z - q.z));
      }
    });
    return out;
  };
  // Cold Storj's enemies: `STORJ_KINDS` a strip, dealt round in turn (red troll, wolf) until each kind's count is
  // out, over `storjSpread`'s places. Its red trolls come after whoever comes within `STORJ_BIG.aggro` (a wolf's
  // own), until they are `leash` from their post, strike at once when they first do (`eager`), and fire on whoever
  // they may wherever they are over the land, in the air too (`air`). Each of these rides its post, so the server and
  // the page read the same.
  const STORJ_KINDS = { troll: 15, wolf: 15 }, STORJ_BIG = { aggro: 24, leash: 60 };
  const storjPosts = () => {
    const order = [], left = { ...STORJ_KINDS };
    while (Object.values(left).some((n) => n > 0)) for (const kind of Object.keys(left)) if (left[kind] > 0) { order.push(kind); left[kind]--; }
    const per = order.length, places = storjSpread(per);
    return places.map((q, i) => {
      const kind = order[i % per], big = kind === "troll";
      const post = { x: q.x, z: q.z, y: q.y, yaw: q.yaw };
      if (big) Object.assign(post, STORJ_BIG, { eager: true, air: kind === "troll" });
      return { kind, post };
    });
  };
  // Cold Storj's frost skeletons, `PATROLS` up each mountain's path: the path cut into that many stretches, one a
  // skeleton, each walked back and forth (its post's `patrol`: points along the path's line `PATROL_STEP` apart, its
  // post the stretch's middle).
  const PATROLS = 6, PATROL_STEP = 3;
  const patrolPosts = () => {
    const S = L.STORJ, P = S.path, out = [], at = {};
    for (const m of S.mountains) {
      const length = P.turns * Math.PI * 2 * (L.pathPoint(m, 0).d + L.pathPoint(m, 1).d) / 2, n = Math.max(2, Math.round(length / PATROLS / PATROL_STEP));
      for (let j = 0; j < PATROLS; j++) {
        const patrol = [];
        for (let k = 0; k <= n; k++) { L.pathPoint(m, (j + k / n) / PATROLS, at); patrol.push([at.x, at.z, at.y]); }
        const [x, z, y] = patrol[n >> 1], [nx, nz] = patrol[(n >> 1) + 1];
        out.push({ x, z, y, yaw: Math.atan2(nx - x, nz - z), patrol });
      }
    }
    return out;
  };
  let postList = null;
  /** The shared enemies, in order: `{ kind, chase, lazy, post }`, each `kind` a key of `AI`. Built once. */
  const posts = () => {
    if (postList) return postList;
    const out = [], put = (kind, chase, lazy, post) => { if (post) out.push({ kind, chase, lazy, post }); };
    // Cold Storj's: spread over both strips (`storjPosts`), each standing idle at its post while nobody is near.
    for (const q of storjPosts()) put(q.kind, "storj", true, q.post);
    // And its frost skeletons on its mountains' paths.
    for (const post of patrolPosts()) put("frost", "storj", false, post);
    // Shards': its skeletons, then its trolls, blue and green skeletons.
    L.SHARDS.skeletons.forEach((post) => put("skeleton", "shards", true, post));
    const F = L.SHARDS.foes;
    F.trolls.forEach((post) => put("troll", "shards", true, post)); F.blues.forEach((post) => put("blue", "shards", true, post)); F.greens.forEach((post) => put("green", "shards", true, post));
    // And its two goblin sorcerers, each roaming its half of the island's outside (its post's `patrol`).
    F.goblins.forEach((post) => put("goblin", "shards", false, post));
    // The arena's ember wraith and its five ice wraiths, and the five ember wraiths on the bridge to it.
    L.ARENA_FOES.wraiths.forEach((post) => put("wraith", "arena", true, post));
    L.ARENA_FOES.iceWraiths.forEach((post) => put("icewraith", "arena", true, post));
    L.ARENA_FOES.bridgeWraiths.forEach((post) => put("wraith", "bridge", true, post));
    postList = out;
    return out;
  };
  const walk = (ax, az, bx, bz, feet, r) => L.walkClear(ax, az, bx, bz, feet, r, true, true) && !L.lavaAt(bx, bz, feet);
  const ground = (x, z, feet) => L.supportAt(x, z, feet, true, true);

  const create = ({ seed = 1 } = {}) => {
    const rand = mulberry32(seed), events = [];
    let seq = 0, carry = 0;
    const say = (e) => { e.unshift(++seq); events.push(e); if (events.length > EVENTS) events.shift(); };
    const foes = posts().map((q, f) => {
      const S = { ...AI[q.kind], chase: q.chase, lazy: q.lazy, post: q.post };
      const k = { f, S, x: 0, z: 0, y: 0, yaw: 0, v: 0, swing: -1, cut: 0, next: 1, grace: 0, hp: S.hp, dead: -1, stagger: 0, stuck: 0, shove: 0, shoveX: 0, shoveZ: 0, held: 0,
        leapT: -1, leapNext: 2, lx0: 0, lz0: 0, ly0: 0, lx1: 0, lz1: 0, ly1: 0, grabT: -1, grabWait: 0, target: 0, hunting: false, blind: false, near: false,
        quad: S.prowl ? { pause: 1, goX: 0, goZ: 0, walkT: 0 } : null };
      home(k);
      return k;
    });
    function home(k) {
      const S = k.S;
      k.x = S.post.x; k.z = S.post.z; k.y = ground(k.x, k.z, S.post.y === undefined ? 4 : S.post.y + 0.5); k.yaw = S.post.yaw; k.v = 0; k.swing = -1; k.cut = 0; k.grace = S.grace; k.next = 1;
      k.hp = S.hp; k.dead = -1; k.stagger = 0; k.blind = false; k.leapT = -1; k.leapNext = 2; k.grabT = -1; k.target = 0; k.hunting = false; k.shove = 0; k.held = 0;
      if (k.quad) { k.quad.pause = 1; k.quad.goX = k.x; k.quad.goZ = k.z; }
      // One whose post says `eager` takes after whoever comes near at once, with no grace.
      if (S.post && S.post.eager) k.grace = 0;
      const R = S.post && S.post.patrol;
      if (R) { k.pat = k.pat || {}; k.pat.i = R.length >> 1; k.pat.dir = 1; k.pat.goX = k.x; k.pat.goZ = k.z; }
    }
    // A patroller left alone (its post's `patrol`): on to the next point of its stretch once at this one (or held up),
    // turning back at either end.
    const patrolStep = (k) => {
      const R = k.S.post.patrol, Q = k.pat;
      if (Math.hypot(k.x - Q.goX, k.z - Q.goZ) > 0.8 && k.stuck <= 0.8) return;
      Q.i += Q.dir;
      if (Q.i < 0 || Q.i >= R.length) { Q.dir = -Q.dir; Q.i += 2 * Q.dir; }
      Q.goX = R[Q.i][0]; Q.goZ = R[Q.i][1]; k.stuck = 0;
    };
    // Whether `k` comes after the player `p` (scene-keep.js's `chase` for these three).
    const chases = (k, p) => {
      const S = k.S, mine = k.hunting && k.target === p.id;
      // Cold Storj's own reach rides its post (`STORJ_BIG`), else `STORJ_CHASE`; one whose post says `air` follows
      // whoever is over the land, however high.
      if (S.chase === "storj") {
        const W = S.post;
        if (!L.storjLand(p.x, p.z) || (!W.air && Math.abs(p.y - k.y) > 5) || Math.hypot(p.x - W.x, p.z - W.z) > (W.leash || STORJ_CHASE.leash)) return false;
        return mine || Math.hypot(p.x - k.x, p.z - k.z) < (W.aggro || (S.prowl ? S.prowl.aggro : STORJ_CHASE.aggro));
      }
      // The arena bridge's: whoever walks its deck within its post's `aggro`, until they are `leash` from the post.
      if (S.chase === "bridge") {
        const W = S.post;
        if (!L.backAt(p.x, p.z, 1) || Math.abs(p.y - k.y) > 4 || Math.hypot(p.x - W.x, p.z - W.z) > W.leash) return false;
        return mine || Math.hypot(p.x - k.x, p.z - k.z) < W.aggro;
      }
      if (S.chase === "shards") {
        const W = S.post;
        if (L.shardsDist(p.x, p.z) < 0.5 || Math.abs(p.y - k.y) > 4 || Math.hypot(p.x - W.x, p.z - W.z) > (W.leash || SHARDS_CHASE.leash)) return false;
        return mine || Math.hypot(p.x - k.x, p.z - k.z) < (W.aggro || SHARDS_CHASE.aggro);
      }
      return L.arenaDist(p.x, p.z) > 1 && p.y > L.ARENA_ISLE.y - 2;
    };
    // Whom it follows: whoever it hunts while it still may, else the nearest it may.
    const pick = (k, players) => {
      let best = null, bd = Infinity;
      for (const p of players) {
        if (!chases(k, p)) continue;
        if (k.hunting && k.target === p.id) return p;
        const d = Math.hypot(p.x - k.x, p.z - k.z);
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    };
    // A straight line from its muzzle to their chest clear of the ground and of what stands in the air's way.
    const sighted = (k, p) => {
      const mx = k.x + Math.sin(k.yaw) * 0.8, my = k.y + k.S.muzzle, mz = k.z + Math.cos(k.yaw) * 0.8, ty = p.y + 0.9, dx = p.x - mx, dy = ty - my, dz = p.z - mz, n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.9));
      for (let i = 1; i < n; i++) {
        const x = mx + dx * i / n, y = my + dy * i / n, z = mz + dz * i / n;
        if (ground(x, z, y) > y || !L.flyClear(x, z, x, z, y, 0.1, true, true, true)) return false;
      }
      return true;
    };
    const prowl = (k, dt) => {
      const W = k.S.prowl, Q = k.quad;
      if (Q.pause > 0) {
        Q.pause -= dt;
        if (Q.pause > 0) return;
        const a = rand() * Math.PI * 2, r = W.roam * Math.sqrt(rand());
        Q.goX = k.S.post.x + Math.cos(a) * r; Q.goZ = k.S.post.z + Math.sin(a) * r; Q.walkT = 0;
      } else if ((Q.walkT += dt) > 14 || k.stuck > 0.8 || Math.hypot(k.x - Q.goX, k.z - Q.goZ) < 0.6) {
        Q.pause = W.pause[0] + rand() * (W.pause[1] - W.pause[0]); Q.goX = k.x; Q.goZ = k.z;
      }
    };
    const wait = (S) => S.every[0] + rand() * (S.every[1] - S.every[0]);
    const one = (k, dt, players) => {
      const S = k.S;
      if (k.dead >= 0) { k.dead += dt; if (k.dead > S.respawn) { home(k); say(["home", k.f]); } return; }
      if (k.shove > 0) {
        const step = Math.min(k.shove, (3 + 3 * k.shove) * dt), nx = k.x + k.shoveX * step, nz = k.z + k.shoveZ * step;
        if (walk(k.x, k.z, nx, nz, k.y, S.r)) { k.x = nx; k.z = nz; k.shove -= step; } else k.shove = 0;
      }
      if (k.held > 0) { k.held -= dt; k.v = 0; k.swing = -1; k.grabT = -1; return; }
      if (k.stagger > 0) { k.stagger -= dt; k.v = 0; }
      // A wolf with someone in its jaws stands until it lets go.
      if (k.grabT >= 0) {
        k.grabT += dt; k.v = 0;
        if (k.grabT >= S.grab.time) { k.grabT = -1; k.next = wait(S); k.grace = Math.max(k.grace, 1.2); }
        return;
      }
      k.grace = Math.max(0, k.grace - dt);
      const p = k.grace <= 0 ? pick(k, players) : null, here = !!p;
      // One whose post says `eager` strikes as soon as it comes within reach of whoever it has just taken after.
      if (here && !k.hunting && S.post && S.post.eager) { k.next = 0; k.leapNext = 0; }
      k.hunting = here; k.target = here ? p.id : 0;
      if (!here && S.lazy && k.v === 0 && k.swing < 0 && Math.hypot(k.x - S.post.x, k.z - S.post.z) < 0.6) return;
      if (!here && S.prowl) {
        let near = false;
        for (const q of players) if (Math.hypot(q.x - k.x, q.z - k.z) <= S.prowl.sleep) { near = true; break; }
        if (!near) { k.v = 0; return; }
        prowl(k, dt);
      }
      if (!here && k.pat) patrolStep(k);
      const homeTo = S.prowl ? k.quad : k.pat || null;
      const tx = here ? p.x : homeTo ? homeTo.goX : S.post.x, tz = here ? p.z : homeTo ? homeTo.goZ : S.post.z, dx = tx - k.x, dz = tz - k.z, d = Math.hypot(dx, dz);
      const J = S.leap;
      if (J && k.leapT < 0) {
        k.leapNext = Math.max(0, k.leapNext - dt);
        if (here && k.stagger <= 0 && k.swing < 0 && k.leapNext <= 0 && d < J.from && d > J.least && Math.abs(p.y - k.y) < J.tall) {
          k.leapT = 0; k.lx0 = k.x; k.lz0 = k.z; k.ly0 = k.y; k.lx1 = p.x; k.lz1 = p.z; k.ly1 = ground(p.x, p.z, p.y + 0.5); k.v = 0; k.yaw = Math.atan2(k.lx1 - k.x, k.lz1 - k.z);
          say(["leap", k.f, k.lx0, k.lz0, k.ly0, k.lx1, k.lz1, k.ly1]);
        }
      }
      if (k.leapT >= 0) {
        k.leapT += dt;
        const u = (k.leapT - J.wind) / J.time;
        if (u >= 1) { k.x = k.lx1; k.z = k.lz1; k.y = ground(k.x, k.z, k.ly1 + 0.5); k.leapT = -1; k.leapNext = J.every[0] + rand() * (J.every[1] - J.every[0]); k.next = 0.9; k.stagger = Math.max(k.stagger, 0.45); }
        else { if (u >= 0) { k.x = k.lx0 + (k.lx1 - k.lx0) * u; k.z = k.lz0 + (k.lz1 - k.lz0) * u; k.y = k.ly0 + (k.ly1 - k.ly0) * u + J.rise * 4 * u * (1 - u); } k.v = 0; return; }
      }
      const near = S.shot && k.blind ? S.shot.close : S.near;
      const want = k.stagger > 0 ? 0 : here && S.sprint ? (d > near ? (S.grab ? Math.min(S.run, (d - near) * 3 + 1.2) : S.run) : 0) : here ? (d > S.far ? S.run : d > near ? Math.min(S.walk, (d - near) * 3 + 0.9) : 0) : d > 0.5 ? S.walk : 0;
      k.v += clamp(want - k.v, -S.accel * dt, S.accel * dt);
      const aim = !here && d <= 0.5 ? (homeTo ? k.yaw : S.post.yaw) : Math.atan2(dx, dz);
      if (d > 0.3 || !here) { let gap = aim - k.yaw; gap = Math.atan2(Math.sin(gap), Math.cos(gap)); k.yaw += clamp(gap, -S.turn * dt, S.turn * dt); }
      if (k.v > 0.01) {
        const sx = Math.sin(k.yaw) * k.v * dt, sz = Math.cos(k.yaw) * k.v * dt, lift = k.stuck > 0.6 ? STEP_UP : 0;
        if (walk(k.x, k.z, k.x + sx, k.z + sz, k.y + lift, S.r)) { k.x += sx; k.z += sz; k.stuck = 0; }
        else if (walk(k.x, k.z, k.x + sx, k.z, k.y + lift, S.r)) { k.x += sx; k.stuck += dt * 0.5; }
        else if (walk(k.x, k.z, k.x, k.z + sz, k.y + lift, S.r)) { k.z += sz; k.stuck += dt * 0.5; }
        else { k.v = 0; k.stuck += dt; }
        k.y = ground(k.x, k.z, k.y + 0.3 + lift);
      } else k.stuck = 0;
      let off = Math.atan2(dx, dz) - k.yaw; off = Math.atan2(Math.sin(off), Math.cos(off));
      if (k.swing >= 0) {
        const was = k.swing, C = S.combo ? S.combo.cuts[k.cut] : null;
        k.swing += dt / (C ? C.swing : S.swing);
        if (S.shot && was < S.at && k.swing >= S.at && here) say(["shot", k.f, p.x, p.y + 0.9, p.z]);
        if (k.swing >= 1) {
          if (C && k.cut < S.combo.cuts.length - 1) { k.cut++; k.swing = 0; }
          else { k.swing = -1; k.next = wait(S); }
        }
      } else if (S.grab && (k.next > 0 || !(here && d < S.reach - 0.3))) { k.next = Math.max(0, k.next - dt); k.grabWait = 0; }
      else if (here && k.stagger <= 0 && d < S.reach - 0.3) {
        k.next -= dt;
        if (k.next <= 0) {
          if (S.grab) {
            if (d < S.grab.reach && Math.abs(off) < S.grab.arc) { if ((k.grabWait += dt) >= S.grab.wait) { k.grabT = 0; k.grabWait = 0; k.v = 0; k.swing = -1; say(["grab", k.f, p.id]); } } else k.grabWait = 0;
            k.next = 0;
          } else if (!S.shot) { k.swing = 0; k.cut = 0; }
          else if (Math.abs(off) < S.arc) { k.blind = !sighted(k, p); if (k.blind) k.next = 0.4; else k.swing = 0; }
        }
      } else if (S.shot) k.blind = false;
    };
    const step = (dt, players) => {
      carry = Math.min(carry + dt, 1);
      while (carry >= STEP) {
        carry -= STEP;
        for (const k of foes) {
          k.near = false;
          for (const p of players) if (Math.abs(p.x - k.x) < AWAKE && Math.abs(p.z - k.z) < AWAKE) { k.near = true; break; }
          if (k.near || k.dead >= 0) one(k, STEP, players);
        }
        // They keep apart, each shouldered out of another's way half the overlap, where it may step.
        for (let i = 0; i < foes.length; i++) for (let j = i + 1; j < foes.length; j++) {
          const a = foes[i], b = foes[j];
          if (a.dead >= 0 || b.dead >= 0 || !a.near) continue;
          const dx = b.x - a.x, dz = b.z - a.z;
          if (dx > 3 || dx < -3 || dz > 3 || dz < -3) continue;
          const d = Math.hypot(dx, dz), gap = a.S.r + b.S.r + 0.1 - d;
          if (gap <= 0 || d < 1e-4) continue;
          const ux = dx / d * gap / 2, uz = dz / d * gap / 2;
          if (walk(a.x, a.z, a.x - ux, a.z - uz, a.y, a.S.r)) { a.x -= ux; a.z -= uz; }
          if (walk(b.x, b.z, b.x + ux, b.z + uz, b.y, b.S.r)) { b.x += ux; b.z += uz; }
        }
      }
    };
    /** A page's blow on `f`: `n` hit points, `by` the player it is credited to (0 for none), pushed `push` m along
     *  (`dx`, `dz`), held `hold` s; brought down, it says so (`die`). */
    const hurt = (f, n, by, push = 0, dx = 0, dz = 0, hold = 0, ash = false) => {
      const k = foes[f];
      if (!k || k.dead >= 0) return false;
      if (hold > 0) { k.held = Math.max(k.held, hold); k.grabT = -1; k.leapT = -1; }
      if (!(n > 0)) return false;
      k.hp -= n; k.swing = -1; k.cut = 0; k.stagger = Math.max(k.stagger, REEL); k.v = 0;
      const d = Math.hypot(dx, dz);
      if (push > k.shove && d > 1e-3) { k.shove = push; k.shoveX = dx / d; k.shoveZ = dz / d; }
      if (k.hp > 0) return false;
      if (k.leapT >= 0) k.y = ground(k.x, k.z, k.y);
      k.hp = 0; k.dead = 0; k.grabT = -1; k.leapT = -1; k.hunting = false; k.target = 0;
      say(["die", f, by || 0, ash ? 1 : 0]);
      return true;
    };
    const r2 = (v) => Math.round(v * 100) / 100;
    const rows = () => {
      const out = [];
      for (const k of foes) if (k.near || k.dead >= 0) out.push([k.f, r2(k.x), r2(k.z), r2(k.y), r2(k.yaw), r2(k.v), r2(k.swing), k.cut, r2(k.hp), r2(k.dead), k.target, (k.leapT >= 0 ? 1 : 0) | (k.grabT >= 0 ? 2 : 0)]);
      return out;
    };
    return { foes, events, step, hurt, rows, get seq() { return seq; }, since: (after) => events.filter((e) => e[0] > after) };
  };
  BL.keepFoesSim = { create, posts, storjSpread, AI, STEP, AWAKE };
})();
