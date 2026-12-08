// Valhodl's enemy ships at sea as the server runs them (worker/src/games/keep.js), so every player in the land sees the
// same raiders: the raiders of keep-layout.js `SHIPS` that belong to no quest (`role: "raider"`, no `quest`), in that
// order, their index into that list the `r` every message names. Pure and loadable in Node (keep-layout.js's queries,
// keep-progress.js's `enemyFires`), seeded (`mulberry32`) and stepped in fixed `STEP`s.
//
// Each raider is as scene-keep.js's `raidStep` runs one on a page alone: moored ones wait at home, roamers sail their
// rounds, wanderers and BIG BTC's rovers make for points at random in their water; each comes for the nearest player who
// sails or rows within its `wake` of it (its mooring, or where a roamer is now), closes to `stand`, runs broadside on
// and fires the side they lie off a gun after another, loses them past `lose`, and keeps its distance from the others
// (`KEEP_OFF`). A broadside is an event (`fire`: each ball's place, velocity and whether it is a fireball), which every
// page flies and lands on its own boat or ship; a player's hit on a raider comes back as `hit`, and the sinking names
// the player whose own guns sank it (`sink`'s `by`, 0 for none), for their page's experience. Sunk, a raider is gone
// `sink` s later and back `respawn` s after that, a rover somewhere new.
//
// `create({ seed })`, then `step(dt, targets, shun)` (targets: `{ id, x, z, yaw, v, y }` for every player afloat;
// `shun`, a circle `{ x, z, r }` of water they keep out of, ShipWars' arena while a match runs),
// `hit(r, n, by)`, `rows()` (a row a raider: x, z, yaw, v, hp, sink, hunting), `events` (each `[seq, kind, ...]`) and
// `since(seq)` for the events after one a page last had.
(() => {
  "use strict";
  const scope = typeof window !== "undefined" ? window : globalThis;
  const BL = scope.BL = scope.BL || {};
  const L = BL.keepLayout, P = BL.keepProgress;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mulberry32 = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  // As scene-keep.js has them: the ships' handling by size, the raiders' rules, where rovers go and keep clear of, and
  // the guns' ball.
  const STEP = 0.1;
  const SAIL = { small: { speed: 8.8, accel: 2.8, turn: 0.72 }, large: { speed: 6.4, accel: 1.7, turn: 0.45 }, galleon: { speed: 12.15, accel: 2.4, turn: 0.3 } };
  const RAID = { roam: 0.55, wake: 150, lose: 240, near: 34, stand: 95, range: 115, abeam: 0.5, ripple: 0.35, spread: 5, sink: 3.2, respawn: 180,
    large: { ...SAIL.large, cool: 6.5 }, small: { ...SAIL.small, cool: 5 }, galleon: { ...SAIL.galleon, cool: 8 } };
  const ROVE = { tries: 60, away: 220, deep: 6, outpost: 280, step: 18 };
  const WANDER = { tries: 24, deep: 4, give: 75, clear: 40, roveTries: 60 };
  const AVOID = { pad: 50, push: 5, speed: 0.6 };
  const KEEP_OFF = { length: 1.1, margin: 14, push: 4, slow: 0.7, locked: 0.75, part: 4 };
  const CASTLE_WATERS = { half: 230, z0: -240, z1: 70 };
  const SHOT = 40, GRAVITY = 12, MUZZLE = 2.0, CIRCLES = [-0.8, -0.4, 0, 0.4, 0.8], EVENTS = 48;
  const classOf = (g) => g.kind === "galleon" ? "galleon" : g.scale < 0.2 ? "small" : "large";
  const inCastleWaters = (x, z, pad = 0) => Math.abs(x) < CASTLE_WATERS.half + pad && z > CASTLE_WATERS.z0 - pad && z < CASTLE_WATERS.z1 + pad;
  const lift = (flat, rise, speed, g) => { const v2 = speed * speed, root2 = v2 * v2 - g * (g * flat * flat + 2 * rise * v2); return root2 < 0 ? NaN : Math.atan2(v2 - Math.sqrt(root2), g * flat); };
  /** The raiders the server runs, in their order: `SHIPS`' raiders of no quest. */
  const SHARED = () => L.SHIPS.filter((s) => s.role === "raider" && !s.quest);

  const create = ({ seed = 1 } = {}) => {
    const rand = mulberry32(seed), events = [];
    let seq = 0, carry = 0;
    // A circle of water the raiders keep out of while it is set (`step`'s `avoid`: ShipWars' arena during a match).
    let avoid = null;
    const shunned = (x, z, pad = 0) => !!avoid && Math.hypot(x - avoid.x, z - avoid.z) < avoid.r + pad;
    const say = (e) => { e.unshift(++seq); events.push(e); if (events.length > EVENTS) events.shift(); };
    const ships = SHARED().map((at, r) => {
      const g = { ...at, home: { ...at.home }, x: at.home.x, z: at.home.z, yaw: at.home.yaw };
      return { r, g, C: RAID[classOf(at)], v: 0, hp: at.hull, sink: -1, hunting: false, target: 0, leg: 1, goal: null, goalFor: 0, rip: -1, ripSide: 0, ripT: 0, mine: new Set(),
        guns: at.guns.map(([a, c, y, size]) => ({ a, c, y, size, side: c > 0 ? 1 : -1, wait: rand() * 3 })) };
    });
    const roveOpen = (ax, az, bx, bz) => {
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / ROVE.step);
      for (let i = 1; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (L.heightAt(x, z) > L.SEA - WANDER.deep || !L.hullClear(x, z) || !roveClear(x, z)) return false; }
      return true;
    };
    const roveClear = (x, z) => Math.hypot(x - L.OUTPOST.x, z - L.OUTPOST.z) > ROVE.outpost;
    const roveSpot = (w, targets) => {
      const g = w.g, W = g.wander;
      for (let i = 0; i < ROVE.tries; i++) {
        const x = W.x0 + rand() * (W.x1 - W.x0), z = W.z0 + rand() * (W.z1 - W.z0);
        if (L.wanderOut(x, z) || inCastleWaters(x, z, 30) || !roveClear(x, z) || L.heightAt(x, z) > L.SEA - ROVE.deep || !L.hullClear(x, z) || shunned(x, z, 40)) continue;
        if (targets && targets.some((t) => Math.hypot(x - t.x, z - t.z) < ROVE.away)) continue;
        if (ships.some((o) => o !== w && o.g.z < 2000 && Math.hypot(o.g.x - x, o.g.z - z) < 2 * ((g.bow + o.g.bow) * KEEP_OFF.length + KEEP_OFF.margin))) continue;
        g.home.x = x; g.home.z = z; g.home.yaw = rand() * Math.PI * 2;
        return true;
      }
      return false;
    };
    const wanderTo = (w) => {
      const g = w.g, W = g.wander;
      w.goalFor = WANDER.give;
      for (let i = 0, n = g.rove ? WANDER.roveTries : WANDER.tries; i < n; i++) {
        const x = W.x0 + rand() * (W.x1 - W.x0), z = W.z0 + rand() * (W.z1 - W.z0);
        if (L.wanderOut(x, z) || L.heightAt(x, z) > L.SEA - WANDER.deep || !L.hullClear(x, z) || Math.hypot(x - g.x, z - g.z) < WANDER.clear || shunned(x, z, 40)) continue;
        if (g.rove && (inCastleWaters(x, z, 30) || !roveClear(x, z) || !roveOpen(g.x, g.z, x, z))) continue;
        w.goal = [x, z]; return;
      }
      w.goal = g.rove ? [g.x, g.z] : [g.roam[0][0], g.roam[0][1]];
      if (g.rove) w.goalFor = 6;
    };
    for (const w of ships) if (w.g.rove) { roveSpot(w, null); w.g.x = w.g.home.x; w.g.z = w.g.home.z; w.g.yaw = w.g.home.yaw; }
    // How far a hull at (x, z) turned `yaw` stands in what it may not: the ground under its circles, the other raiders'
    // circles and every player's boat or ship, and the land's built edges (`hullClear`).
    const foul = (w, x, z, yaw, targets) => {
      const g = w.g, sn = Math.sin(yaw), cs = Math.cos(yaw), r = g.beam * 1.05, low = L.SEA - g.keel - 0.4;
      let out = 0;
      for (let i = 0; i < CIRCLES.length; i++) {
        const a = CIRCLES[i] * g.bow, px = x + sn * a, pz = z + cs * a, ground = L.heightAt(px, pz);
        if (ground > low) out += 1 + ground - low;
        for (const t of targets) { if (Math.abs(t.x - px) > 40 || Math.abs(t.z - pz) > 40) continue; const d = Math.hypot(px - t.x, pz - t.z) - r - (t.r || 2.5); if (d < 0) out -= d; }
        for (const o of ships) {
          if (o === w || o.g.z > 4000 || Math.abs(o.g.x - x) > g.bow + o.g.bow + r + 8 || Math.abs(o.g.z - z) > g.bow + o.g.bow + r + 8) continue;
          const osn = Math.sin(o.g.yaw), ocs = Math.cos(o.g.yaw), or = o.g.beam * 1.05;
          for (let j = 0; j < CIRCLES.length; j++) { const b = CIRCLES[j] * o.g.bow, gap = Math.hypot(px - o.g.x - osn * b, pz - o.g.z - ocs * b) - r - or - 1; if (gap < 0) out -= gap; }
        }
      }
      for (let k = -5; k <= 5; k++) {
        const a = k / 5 * g.bow, half = L.shipHalf(g, a * 0.98), px = x + sn * a, pz = z + cs * a;
        if (!L.hullClear(px, pz)) out++;
        if (half > 0.3 && !L.hullClear(px + cs * half, pz - sn * half)) out++;
        if (half > 0.3 && !L.hullClear(px - cs * half, pz + sn * half)) out++;
      }
      return out;
    };
    const fire = (w, gun, T) => {
      const g = w.g, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), gx = g.x + sn * gun.a + cs * gun.c, gz = g.z + cs * gun.a - sn * gun.c, gy = L.SEA + gun.y;
      const d0 = Math.hypot(T.x - gx, T.z - gz), l0 = lift(d0, T.y - gy, SHOT, GRAVITY), time = Number.isNaN(l0) ? 0 : d0 / (SHOT * Math.cos(l0));
      const a = rand() * Math.PI * 2, m = Math.sqrt(rand()) * RAID.spread * d0 / 100;
      const tx = T.x + Math.sin(T.yaw) * T.v * time + Math.cos(a) * m, tz = T.z + Math.cos(T.yaw) * T.v * time + Math.sin(a) * m, flat = Math.hypot(tx - gx, tz - gz), up = lift(Math.max(4, flat), T.y + 0.4 - gy, SHOT, GRAVITY);
      if (Number.isNaN(up)) return;
      const dx = (tx - gx) / (flat || 1), dz = (tz - gz) / (flat || 1), ce = Math.cos(up), se = Math.sin(up), out = MUZZLE * gun.size;
      gun.wait = w.C.cool;
      const f = (n) => Math.round(n * 100) / 100;
      say(["fire", w.r, f(gx + dx * ce * out), f(gy + se * out), f(gz + dz * ce * out), f(dx * ce * SHOT), f(se * SHOT), f(dz * ce * SHOT), P.enemyFires(classOf(g)) ? 1 : 0]);
    };
    const raid = (w, dt, targets) => {
      const g = w.g, C = w.C, H = g.home;
      if (w.sink >= 0) {
        w.sink += dt;
        if (w.sink > RAID.sink && g.z < 4000) { g.x = H.x; g.z = 5000; }
        if (w.sink > RAID.sink + RAID.respawn) {
          if (g.rove) roveSpot(w, targets);
          w.goal = null; g.x = H.x; g.z = H.z; g.yaw = H.yaw; w.sink = -1; w.hp = g.hull; w.v = 0; w.hunting = false; w.leg = 1; w.mine.clear();
          say(["back", w.r]);
        }
        return;
      }
      for (const gun of w.guns) if (gun.wait > 0) gun.wait = Math.max(0, gun.wait - dt);
      // Its mark: the player it hunts while they stay within `lose`, else the nearest within its wake.
      const from = g.roam ? g : H;
      let T = w.hunting ? targets.find((t) => t.id === w.target && Math.hypot(t.x - from.x, t.z - from.z) < RAID.lose) : null;
      if (!T) {
        let best = g.wake || RAID.wake;
        for (const t of targets) { const d = Math.hypot(t.x - from.x, t.z - from.z); if (d < best) { best = d; T = t; } }
      }
      w.hunting = !!T; w.target = T ? T.id : 0;
      let wantYaw = H.yaw, speed = 0, d = 0, rel = 0;
      if (T) {
        const dx = T.x - g.x, dz = T.z - g.z, bearing = Math.atan2(dx, dz);
        d = Math.hypot(dx, dz); rel = bearing - g.yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
        wantYaw = d > RAID.stand ? bearing : bearing - (rel > 0 ? 1 : -1) * Math.PI / 2;
        speed = d > RAID.stand ? C.speed : C.speed * (d > RAID.near ? 0.45 : 0.6);
      } else if (g.wander) {
        if (!w.goal || (w.goalFor -= dt) <= 0 || Math.hypot(w.goal[0] - g.x, w.goal[1] - g.z) < 16 || shunned(w.goal[0], w.goal[1], 20)) wanderTo(w);
        wantYaw = Math.atan2(w.goal[0] - g.x, w.goal[1] - g.z); speed = C.speed * RAID.roam;
      } else if (g.roam) {
        const Pt = g.roam[w.leg % g.roam.length];
        if (Math.hypot(Pt[0] - g.x, Pt[1] - g.z) < 16 || shunned(Pt[0], Pt[1], 20)) w.leg = (w.leg + 1) % g.roam.length;
        wantYaw = Math.atan2(Pt[0] - g.x, Pt[1] - g.z); speed = C.speed * RAID.roam;
      } else {
        const hd = Math.hypot(H.x - g.x, H.z - g.z);
        if (hd > 4) { wantYaw = Math.atan2(H.x - g.x, H.z - g.z); speed = Math.min(C.speed * 0.7, hd * 0.4 + 0.6); }
      }
      // Keeping its distance from the other raiders.
      {
        let px = Math.sin(wantYaw), pz = Math.cos(wantYaw), near = 0;
        for (const o of ships) {
          if (o === w || o.sink >= 0) continue;
          const ox = g.x - o.g.x, oz = g.z - o.g.z, d2 = ox * ox + oz * oz, buf = (g.bow + o.g.bow) * KEEP_OFF.length + KEEP_OFF.margin;
          if (d2 >= buf * buf || d2 < 1e-6) continue;
          const dd = Math.sqrt(d2), k = (1 - dd / buf) * KEEP_OFF.push;
          px += ox / dd * k; pz += oz / dd * k;
          if (dd < (g.bow + o.g.bow) * KEEP_OFF.locked) {
            const step = KEEP_OFF.part * dt, nx = g.x + ox / dd * step, nz = g.z + oz / dd * step;
            if (L.hullClear(nx, nz) && L.heightAt(nx, nz) < L.SEA - g.keel - 0.4) { g.x = nx; g.z = nz; }
          }
          if ((-ox * Math.sin(g.yaw) - oz * Math.cos(g.yaw)) / dd > 0.5) near = Math.max(near, 1 - dd / buf);
        }
        if (px !== Math.sin(wantYaw) || pz !== Math.cos(wantYaw)) { wantYaw = Math.atan2(px, pz); if (speed === 0) speed = C.speed * 0.4; }
        speed *= 1 - near * KEEP_OFF.slow;
      }
      // Keeping out of the shunned water: steered out of it, harder the further in.
      if (avoid) {
        const ox = g.x - avoid.x, oz = g.z - avoid.z, dd = Math.hypot(ox, oz) || 1, k = clamp((avoid.r + AVOID.pad - dd) / AVOID.pad, 0, 2) * AVOID.push;
        if (k > 0) { wantYaw = Math.atan2(Math.sin(wantYaw) + ox / dd * k, Math.cos(wantYaw) + oz / dd * k); speed = Math.max(speed, C.speed * AVOID.speed); }
      }
      let gap = wantYaw - g.yaw; gap = Math.atan2(Math.sin(gap), Math.cos(gap));
      const goal = speed * Math.max(0.25, Math.cos(gap));
      w.v += clamp(goal - w.v, -C.accel * dt, C.accel * dt);
      const turn = clamp(gap * 1.5, -C.turn, C.turn) * (0.4 + 0.6 * Math.min(1, Math.abs(w.v) / C.speed));
      if (w.v !== 0 || turn !== 0) {
        const ny = g.yaw + turn * dt, nx = g.x + Math.sin(ny) * w.v * dt, nz = g.z + Math.cos(ny) * w.v * dt, was = foul(w, g.x, g.z, g.yaw, targets) + 1e-6;
        if (foul(w, nx, nz, ny, targets) <= was) { g.x = nx; g.z = nz; g.yaw = ny; }
        else if (foul(w, nx, nz, g.yaw, targets) <= was) { g.x = nx; g.z = nz; }
        else if (foul(w, g.x, g.z, ny, targets) <= was) { g.yaw = ny; w.v *= Math.max(0, 1 - 3 * dt); }
        else w.v *= Math.max(0, 1 - 3 * dt);
      }
      // A broadside from the side they lie off, one gun after another.
      // Not at one under a smoke screen (`smoke`): the enemy cannot see to fire.
      if (w.rip < 0 && T && !T.smoke && d < RAID.range && Math.abs(Math.abs(rel) - Math.PI / 2) < RAID.abeam) {
        const side = rel > 0 ? 1 : -1;
        for (const gun of w.guns) if (gun.side === side && gun.wait <= 0) { w.rip = 0; w.ripSide = side; w.ripT = 0; break; }
      }
      if (w.rip >= 0) {
        w.ripT -= dt;
        while (w.ripT <= 0 && w.rip < w.guns.length) {
          const gun = w.guns[w.rip++];
          if (gun.side !== w.ripSide || gun.wait > 0) continue;
          if (T && !T.smoke) fire(w, gun, T);
          w.ripT += RAID.ripple;
        }
        if (w.rip >= w.guns.length) w.rip = -1;
      }
    };
    return {
      ships, events,
      get seq() { return seq; },
      /** Runs the raiders `dt` s on, in fixed steps, every player afloat in `targets`, out of the circle `shun`. */
      step(dt, targets, shun = null) {
        avoid = shun;
        carry = Math.min(carry + dt, 1);
        while (carry >= STEP) { carry -= STEP; for (const w of ships) raid(w, STEP, targets); }
      },
      /** `n` points off raider `r`'s hull, from the player `by` (0 none): a player's own gun's hit counts them in the
       *  sinking; with none left she goes down, naming the player whose shot it was if theirs. */
      hit(r, n, by) {
        const w = ships[r];
        if (!w || w.sink >= 0 || !(n > 0)) return false;
        if (by) w.mine.add(by);
        w.hp = Math.max(0, w.hp - n);
        if (w.hp > 0.01) return true;
        w.sink = 0; w.v = 0; w.rip = -1; w.hunting = false;
        say(["sink", r, by && w.mine.has(by) ? by : 0]);
        return true;
      },
      /** A row a raider, as the state carries it: x and z to a tenth of a metre, yaw to a hundredth, speed, hull,
       *  how long she has been sinking (-1 afloat) and whether she hunts. */
      rows: () => ships.map((w) => [Math.round(w.g.x * 10) / 10, Math.round(w.g.z * 10) / 10, Math.round(w.g.yaw * 100) / 100, Math.round(w.v * 10) / 10, Math.round(w.hp * 10) / 10, w.sink < 0 ? -1 : Math.round(w.sink * 10) / 10, w.hunting ? 1 : 0]),
      /** The events after `after` (a page's last seen). */
      since: (after) => events.filter((e) => e[0] > after)
    };
  };

  BL.keepSeaSim = { create, SHARED, STEP, RAID, classOf };
})();
