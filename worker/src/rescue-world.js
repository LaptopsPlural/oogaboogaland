// Deterministic shared DSB strays and the existing 512-pile oldest-first ring.
// All mutation is in a host transaction; this module owns no timer or socket.
// Routes are trusted, pre-cleared DSB ground segments, never client coordinates.
import '../../src/js/rescue-shared.js';
const { LIMITS, integer, exact, point } = globalThis.BL.rescueShared;
export const RESCUE = Object.freeze({ ...LIMITS, checkpointBytes: 96 * 1024, respawnMs: 45000 });
const fail = why => { throw Error(`rescue: ${why}`); };
const nameOk = name => typeof name === 'string' && name.length >= 1 && name.length <= 16 && !/[\x00-\x1f\x7f<>]/.test(name);
const breedOk = n => integer(n) && n < 6;
// Dog rows: generation, rng, breed, available, from node, to node, activity,
// phase start, phase end, next poop, respawn. Logical milliseconds freeze empty.
const G = 0, RNG = 1, BREED = 2, AVAILABLE = 3, FROM = 4, TO = 5, ACT = 6, START = 7, END = 8, POOP = 9, RESPAWN = 10;
const ROAM = 0, SNIFF = 1, SIT = 2, SLEEP = 3, SQUAT = 4;
export function validateRoutes(routes) {
  if (!Array.isArray(routes) || routes.length !== RESCUE.dogs) fail('300 authoritative routes required');
  for (const route of routes) {
    if (!Array.isArray(route) || route.length < 1 || route.length > 8) fail('route size');
    for (const p of route) if (!Array.isArray(p) || p.length !== 3 || !p.every(point)
      || Math.hypot(p[0] - route[0][0], p[2] - route[0][2]) > 350) fail('route point');
  }
  return routes;
}
const random = d => { d[RNG] = (Math.imul(d[RNG], 1664525) + 1013904223) >>> 0; return d[RNG] / 4294967296; };
export function initialRescue(now, routes) {
  if (!integer(now)) fail('clock');
  validateRoutes(routes);
  return { v: 1, wallAt: now, clock: 0, active: false, nextPile: Math.max(1, now * 512), piles: [],
    dogs: routes.map((_, i) => {
      const d = [Math.max(1, now), (5281 + Math.imul(i + 1, 2654435761)) >>> 0, i % 6, 1, 0, 0, SIT, 0, 0, 0, 0];
      d[END] = 1000 + Math.floor(random(d) * 7000); d[POOP] = Math.floor(random(d) * 480000); return d;
    }) };
}
export function validateRescue(s, routes) {
  if (!exact(s, ['v', 'wallAt', 'clock', 'active', 'nextPile', 'piles', 'dogs']) || s.v !== 1
    || !integer(s.wallAt) || !integer(s.clock) || s.clock > s.wallAt || typeof s.active !== 'boolean'
    || !integer(s.nextPile) || s.nextPile < 1 || !Array.isArray(s.dogs) || s.dogs.length !== RESCUE.dogs
    || !Array.isArray(s.piles) || s.piles.length > RESCUE.piles) fail('checkpoint');
  for (let i = 0; i < s.dogs.length; i++) {
    const d = s.dogs[i];
    if (!Array.isArray(d) || d.length !== 11 || !d.every(integer) || d[G] < 1 || d[RNG] > 0xffffffff
      || !breedOk(d[BREED]) || d[AVAILABLE] > 1 || d[FROM] >= routes[i].length || d[TO] >= routes[i].length
      || d[ACT] > SQUAT || d[START] > s.clock || d[END] < d[START]) fail('dog checkpoint');
  }
  let previous = 0;
  for (const p of s.piles) {
    if (!Array.isArray(p) || p.length !== 4 || !integer(p[0]) || p[0] <= previous || p[0] >= s.nextPile
      || !p.slice(1).every(point)) fail('pile checkpoint');
    previous = p[0];
  }
  if (new TextEncoder().encode(JSON.stringify(s)).byteLength > RESCUE.checkpointBytes) fail('checkpoint size');
  return s;
}
function position(d, route, clock) {
  const a = route[d[FROM]], b = route[d[TO]], t = d[ACT] === ROAM ? Math.max(0, Math.min(1, (clock - d[START]) / Math.max(1, d[END] - d[START]))) : 0;
  return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
}
export function addPile(s, xyz) {
  if (!Array.isArray(xyz) || xyz.length !== 3 || !xyz.every(point) || !Number.isSafeInteger(s.nextPile + 1)) fail('pile');
  const p = [s.nextPile++, ...xyz];
  if (s.piles.length === RESCUE.piles) s.piles.shift();
  s.piles.push(p); return p[0];
}
function step(s, routes, night) {
  for (let i = 0; i < s.dogs.length; i++) {
    const d = s.dogs[i], route = routes[i];
    if (!d[AVAILABLE]) {
      if (s.clock < d[RESPAWN]) continue;
      if (!Number.isSafeInteger(d[G] + 1)) fail('dog generation exhausted');
      d[G]++; d[AVAILABLE] = 1; d[FROM] = d[TO] = 0; d[ACT] = SIT; d[START] = s.clock; d[END] = s.clock + 1000;
      d[POOP] = s.clock + 240000 + Math.floor(random(d) * 240000); d[RESPAWN] = 0;
    }
    if (s.clock >= d[END]) {
      d[FROM] = d[TO]; d[START] = s.clock;
      if (night) { d[ACT] = SLEEP; d[END] = s.clock + 1000; }
      else if (random(d) < .5 && route.length > 1) {
        d[TO] = (d[FROM] + 1) % route.length; d[ACT] = ROAM;
        const a = route[d[FROM]], b = route[d[TO]];
        d[END] = s.clock + Math.max(1000, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 220 * 1000));
      } else { d[ACT] = random(d) < .5 ? SNIFF : SIT; d[END] = s.clock + 2000 + Math.floor(random(d) * 6000); }
    }
    if (!night && d[ACT] !== ROAM && s.clock >= d[POOP]) {
      addPile(s, position(d, route, s.clock)); d[ACT] = SQUAT; d[START] = s.clock; d[END] = s.clock + 1400;
      d[POOP] = s.clock + 240000 + Math.floor(random(d) * 240000);
    }
  }
}
// No occupied DSB, no simulation and no repeated writes. Arrival preserves the
// last committed clock/RNG; an unknown outage >8 s also freezes rather than
// manufacturing an unbounded catch-up or hundreds of overdue piles.
export function advanceRescue(s, routes, now, occupied, night = false) {
  if (!integer(now) || now < s.wallAt || typeof occupied !== 'boolean' || typeof night !== 'boolean') fail('advance');
  if (!occupied) {
    if (!s.active) return false;
    s.active = false; s.wallAt = now; return true;
  }
  if (!s.active || now - s.wallAt > RESCUE.gapMs) { s.active = true; s.wallAt = now; return true; }
  const steps = Math.floor((now - s.wallAt) / RESCUE.stepMs);
  if (!steps) return false;
  for (let i = 0; i < steps; i++) { s.clock += RESCUE.stepMs; step(s, routes, night); }
  s.wallAt += steps * RESCUE.stepMs; return true;
}
// Only the account record carries ownership and the last command. The host commits
// it in the same write as the public world, including a failed contested action.
export function validAction(input) {
  if (!input || !integer(input.sequence) || !input.sequence) return false;
  if (input.t === 'release') return exact(input, ['t','sequence','dog']) && typeof input.dog === 'string' && input.dog.length <= 80;
  if (input.t === 'scoop') return exact(input, ['t','sequence','pile']) && integer(input.pile) && input.pile > 0;
  return (input.t === 'adopt' || input.t === 'import') && exact(input, ['t','sequence','name','breed','stray'])
    && nameOk(input.name) && breedOk(input.breed) && (input.stray === null || input.t === 'adopt' && Array.isArray(input.stray)
    && input.stray.length === 2 && input.stray.every(integer) && input.stray[0] < RESCUE.dogs && input.stray[1] > 0);
}
const result = (ok, reason, dog = null) => ({ ok, reason, dog });
export function rescueCommand(s, owner, input) {
  if (input.sequence !== owner.sequence + 1) return false;
  let out;
  if (input.t === 'adopt' || input.t === 'import') {
    const d = input.stray && s.dogs[input.stray[0]];
    if (input.t === 'import' && owner.migrated) out = result(false, 'already migrated');
    else if (owner.dog) out = result(false, 'already adopted');
    else if (d && (!d[AVAILABLE] || d[G] !== input.stray[1] || d[BREED] !== input.breed)) out = result(false, 'stray unavailable');
    else {
      const dog = { id: d ? `stray:${input.stray[0]}:${d[G]}` : `adopted:${crypto.randomUUID()}`, name: input.name, breed: input.breed };
      if (d) { d[AVAILABLE] = 0; d[RESPAWN] = s.clock + RESCUE.respawnMs; }
      owner.dog = dog; owner.migrated = true; out = result(true, 'adopted', dog);
    }
  } else if (input.t === 'release') {
    if (owner.dog?.id !== input.dog) out = result(false, 'companion unavailable');
    else { owner.dog = null; out = result(true, 'released'); }
  } else {
    const i = s.piles.findIndex(p => p[0] === input.pile);
    if (i < 0) out = result(false, 'pile unavailable');
    else { s.piles.splice(i, 1); owner.scooped++; out = result(true, 'scooped'); }
  }
  owner.sequence = input.sequence; owner.command = JSON.stringify(input); owner.result = out;
  return true;
}
export function projectRescue(s, routes, { world, epoch, revision, at }) {
  const dogs = [];
  for (let i = 0; i < s.dogs.length; i++) {
    const d = s.dogs[i]; if (!d[AVAILABLE]) continue;
    const a = routes[i][d[FROM]], b = routes[i][d[TO]];
    dogs.push([i, d[G], d[BREED], d[ACT], ...position(d, routes[i], s.clock), Math.round(Math.atan2(b[0] - a[0], b[2] - a[2]) * 1000)]);
  }
  const frame = { v: 1, world, epoch, revision, at, dogs, piles: s.piles.map(p => [...p]) };
  if (!globalThis.BL.rescueShared.validate(frame)) fail('public projection');
  return frame;
}
