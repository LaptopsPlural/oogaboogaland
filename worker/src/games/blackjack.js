// One waterfront table per GameHost, sharing the poker cashier. Persist each pending bank operation
// before sending it. A recovered buy or cash uses the same sitting id and draw number.
import "../../../src/js/poker-rules.js";
import "../../../src/js/blackjack-rules.js";
import { BIG, IDLE_MS, LINE, run } from "./poker-bank.js";

const R = globalThis.BL.blackjackRules;
const venues = Array.from({ length: R.TABLES }, (_, i) => `blackjack-${i + 1}`);
const moves = new Set(["hit", "stand", "double", "split"]);
const sittingToken = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const parse = m => {
  if (!m || typeof m.t !== "string") return false;
  if (m.t === "sit") {
    if (!Number.isInteger(m.seat) || m.seat < 0 || m.seat >= R.SEATS) return null;
    if (m.open === undefined) return { t: m.t, seat: m.seat };
    if (m.open !== true || m.friend !== 0 && (typeof m.friend !== "string" || !sittingToken.test(m.friend)) || typeof m.pair !== "boolean") return null;
    return { t: m.t, seat: m.seat, open: true, friend: m.friend, pair: m.pair };
  }
  if (m.t === "leave" || m.t === "refill") return { t: m.t };
  if (!Number.isSafeInteger(m.v) || m.v < 0) return null;
  if (m.t === "bet" && Number.isInteger(m.n) && m.n >= R.MIN && m.n <= R.MAX && !(m.n % 2)) {
    if (m.round !== undefined && (!Number.isSafeInteger(m.round) || m.round < 0)) return null;
    return { t: m.t, n: m.n, v: m.v, round: m.round };
  }
  return m.t === "act" && moves.has(m.a) ? { t: m.t, a: m.a, v: m.v } : null;
};

const create = (now, env, name) => {
  const venue = name, game = R.create(), people = new Map(), writes = new Map();
  const online = new Set(), queued = [];
  const seedBots = () => { for (const i of [1, 5]) game.join(i, "Ooga " + (i + 1), true, R.BUY); };
  seedBots();
  // Last settled stack also survives expiry of the hand. A stale hand is void and pays that stack back.
  const keep = q => writes.set(q.id, { sid: q.sid, op: q.op, done: q.done, stack: q.kept, ends: q.ends, job: q.job });
  // (`ends`: what the seat held as each round ended that the database has not heard of, poker-bank.js)
  const job = (q, t) => {
    const data = { t, id: q.id, venue, sid: q.sid, op: q.op, ...(q.ends.length ? { ends: q.ends } : null) };
    if (t === "buy") Object.assign(data, { hold: q.kept, want: R.BUY - q.kept });
    if (t === "cash") Object.assign(data, { stack: q.kept, op: q.done });
    q.job = data; keep(q); queued.push(data);
  };
  // What a seat holds between rounds: told as each ends, and every IDLE_MS with none, until the player has unlocked BIG.
  const tell = (q, at) => {
    q.kept = game.state.seats[q.seat].stack; q.ends = [...q.ends, [at, q.kept]].slice(-LINE); q.tell = q.big ? 0 : at + IDLE_MS; keep(q);
    queued.push({ t: "hold", venue, id: q.id, sid: q.sid, op: q.done, hold: q.kept, ends: q.ends });
  };
  const cash = q => {
    if (q.job) return;
    if (q.seat >= 0) {
      const stack = game.state.seats[q.seat].stack;
      if (!game.leave(q.seat)) return;
      q.kept = stack; q.seat = -1;
    }
    job(q, "cash");
  };
  const release = (q, at) => {
    q.leaving = true;
    if (game.state.turn === q.seat && q.seat >= 0) game.act(q.seat, "stand", at, false);
    cash(q);
  };
  const recover = (id, kept) => {
    if (!kept?.sid || people.has(id)) return false;
    const q = { id, sid: kept.sid, op: kept.op, done: kept.done, kept: kept.stack, ends: kept.ends || [], seat: -1, away: 0, leaving: true, job: null };
    people.set(id, q);
    // cash() includes an unacknowledged buy if D1 applied it before the object stopped.
    job(q, "cash"); return true;
  };
  const due = () => {
    let next = game.state.due || Infinity;
    for (const q of people.values()) if (q.away && !q.leaving) next = Math.min(next, q.away);
    return Number.isFinite(next) ? next : 0;
  };
  const changed = (before, at) => {
    const settled = before !== "result" && game.state.phase === "result";
    for (const q of people.values()) {
      if (q.seat < 0 || q.job) continue;
      if (settled) tell(q, at);
      if (q.leaving) {
        if (game.state.turn === q.seat) game.state.due = Math.min(game.state.due, at + 300);
        cash(q);
      }
    }
  };
  const publicView = () => {
    const state = game.snapshot();
    state.seats.forEach((p, i) => { if (p && !p.bot) p.name = "Player " + (i+1); });
    return state;
  };
  const namedView = () => {
    const state = game.snapshot();
    for (const q of people.values()) if (q.seat >= 0 && state.seats[q.seat]) {
      state.seats[q.seat].person = q.token;
      if (q.login) state.seats[q.seat].login = q.login;
    }
    return state;
  };
  return {
    join(p, at, kept) { online.add(p.id); recover(p.id, kept); const q = people.get(p.id); if (q) { q.away = 0; q.login = p.login; } },
    leave(p, at) { online.delete(p.id); const q = people.get(p.id); if (q) q.away = at + 30000; },
    message(p, m, at) {
      if (p.watcher) return false;
      const q = people.get(p.id), before = game.state.phase;
      if (m.t === "sit") {
        if (q) return true;
        if (m.open && !R.fits(namedView().seats, m.seat, m.friend, m.pair)) return true;
        const occupant = game.state.seats[m.seat];
        if (occupant && (!occupant.bot || !game.leave(m.seat))) return true;
        if (game.join(m.seat, String(p.display || p.login).slice(0, 32), false, 0)) {
          const seated = { id: p.id, login: p.login, seat: m.seat, token: crypto.randomUUID(), sid: crypto.randomUUID(), op: 1, done: 0, kept: 0, ends: [], rest: -1, afar: 0, given: -1, job: null, away: 0, leaving: false, big: false, tell: at + IDLE_MS };
          people.set(p.id, seated); job(seated, "buy");
        }
        return true;
      }
      if (!q || q.seat < 0) return false;
      if (m.t === "leave") { release(q, at); return true; }
      if (q.leaving || q.job) return true;
      if (m.t === "refill" && before === "bets" && !game.state.seats[q.seat].wager && q.kept < R.BUY) { q.op++; job(q, "buy"); }
      else if (m.t === "bet") {
        // Another seat can wager from the same snapshot. Only amendments need the latest revision.
        const first = !game.state.seats[q.seat].wager && m.round === game.state.round && m.v <= game.state.version;
        if ((first || m.v === game.state.version) && game.bet(q.seat, m.n, at)) game.botsBet(at);
      }
      else if (m.v === game.state.version && m.t === "act") game.act(q.seat, m.a, at);
      changed(before, at); return true;
    },
    step(at) {
      const before = game.state.phase;
      let moved = game.step(at);
      for (const q of people.values()) if (q.away && at >= q.away && !q.leaving) { release(q, at); moved = true; }
      for (const q of people.values()) if (q.tell && at >= q.tell) {
        const idle = q.seat >= 0 && !q.job && !q.leaving && game.state.phase === "bets" && !game.state.seats[q.seat].wager;
        if (idle) tell(q, at); else q.tell = q.seat >= 0 ? at + IDLE_MS : 0;
        moved = true;
      }
      if (moved) changed(before, at);
      return moved;
    },
    running: () => online.size > 0 && !!due(), 
    // (an idle seat is told of by the alarm, never a running table)
    wakeAt() { let next = due() || Infinity; for (const q of people.values()) if (q.tell) next = Math.min(next, q.tell); return next < Infinity ? next : 0; },
    motion: () => false,
    stateFor(p) {
      const q = people.get(p.id), state = p.watcher ? publicView() : namedView();
      return { game: state, seat: q?.seat ?? -1, rest: q?.rest ?? -1, afar: q?.afar || 0, given: q?.given ?? -1, pending: !!q?.job, leaving: !!q?.leaving };
    },
    summary: (_at, named) => named ? namedView() : publicView(),
    save: () => people.size ? { game: game.dump(), people: [...people.values()] } : null,
    restore(data, at) {
      game.restore(data.game);
      for (const q of data.people) { q.token ||= crypto.randomUUID(); q.ends ||= []; q.away ||= at + 30000; q.tell ??= at + IDLE_MS; people.set(q.id, q); if (q.job) queued.push(q.job); }
    },
    accountWrites() { const out = [...writes]; writes.clear(); return out; },
    jobs: () => queued.splice(0),
    ran(j, result, at) {
      const q = people.get(j.id);
      if (q && q.sid === j.sid && result && j.ends) { q.ends = q.ends.filter(([time]) => time > j.ends.at(-1)[0]); keep(q); }
      if (q && q.sid === j.sid && result && result.full >= BIG) { q.big = true; q.tell = 0; }
      if (j.t === "hold" || !q || q.sid !== j.sid || q.job?.t !== j.t || q.op !== j.op && j.t !== "cash") return false;
      q.job = null;
      if (j.t === "cash") { people.delete(q.id); writes.set(q.id, null); }
      else {
        q.done = j.op;
        if (result && q.seat >= 0) { q.rest = result.chips + result.out; q.afar = result.out; q.given = result.given; game.credit(q.seat, result.got); q.kept = game.state.seats[q.seat].stack; }
        keep(q); if (q.leaving) release(q, at);
      }
      return true;
    },
    owes: recover,
    forget(id, at) {
      const q = people.get(id);
      if (!q) return false;
      if (q.seat >= 0) {
        const p = game.state.seats[q.seat]; p.name = "Departed Ooga"; p.bot = true;
        if (!game.leave(q.seat) && game.state.turn === q.seat) game.act(q.seat, "stand", at, false);
      }
      people.delete(id); writes.set(id, null); return true;
    }
  };
};
export const blackjack = { id: "blackjack", version: 1, code: 5, venues, tickMs: 500, stateEvery: 40,
  watchers: true, accounts: true, lobby: true, durable: true, limits: { sockets: 48, watchers: 24, chars: 120 },
  buckets: { table: { rate: 4, burst: 8 } }, bucketOf: () => "table", parse, create,
  run: (env, job) => run(env.DB, job) };
