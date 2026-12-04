// A signed-in player's poker chips, one total kept between sessions and across the Ember Den's tables (D1 `poker_chips`).
// A table draws chips out as a player sits down or tops up (`buy`) and pays back what they leave with (`cash`); nothing
// else changes a total, and no page ever names one. Between the two it says what each seat holds (`hold`). Only `buy`, and the cashier's `top` for a player at no table, make
// chips: free ones, up to the player's `full` in all, and only for a player with no chips at another table, so nobody at it or
// over is given any. `full` is FREE until they have held BIG in all, on and off the tables, and BIG from then on (`unlocked`).
//
// A wallet is `{ chips, play }`: the chips off the tables, and for each table (`venue`) the sitting that drew some, `{ sid,
// chips, op, got }`: the sitting's own id, what it held when it last drew, its last draw's number and what that gave. Each
// change can be asked for again safely (a table that restarts asks again): a draw already made answers what it gave, and
// a sitting already paid back is paid nothing more.
//
// `free` counts every free chip a player is given, for the leaderboard (poker-chips.js).
import "../../../src/js/poker-rules.js";

/** The total a player is topped up to for free, and the one that, once reached, they are topped up to from then on. */
export const FREE = globalThis.BL.pokerRules.BUY_IN, BIG = 10000;
const MAX = 1000000000, TRIES = 8;
// The chips in play anywhere but this sitting, as last known.
const outside = (play, op) => Object.entries(play).reduce((n, [venue, at]) => venue === op.venue && at.sid === op.sid ? n : n + at.chips, 0);
const fullOf = (w) => w.unlocked ? BIG : FREE;
const others = (play, venue) => Object.keys(play).some((v) => v !== venue);
/** The free chips a player could have now, holding `hold` at `venue` and `chips` off the tables. */
const freeFor = (w, venue, hold) => others(w.play, venue) ? 0 : Math.max(0, fullOf(w) - w.chips - hold);

// Whether a player ever had BIG in all, off the tables and at every one. While they are seated, `line` keeps what each place
// held over time ("" off the tables), as points `[time, chips]`, or `[time, chips, 1]` for chips added. A table's come late
// when the database did not answer it, so each change brings every hand's end it has not heard of (`ends`), and a moment is
// judged only once every table the player sits at has been heard past it: the order the changes come in never matters. A
// silent seat is never taken for an idle one: a table tells of each hand, and every IDLE_MS of a seat with none.
// What is not yet judged is kept as it was, never thinned: joined or rounded it could count chips a player never had at once.
// LINE points a place (most of a day's hands without one word from another seat, or from the database) only keep a record
// within what storage takes; chips older than that count as none.
export const IDLE_MS = 300000, LINE = 4000;
const held = (points, time) => { let n = 0; for (const [at, chips, more] of points) { if (at > time) break; n = more ? n + chips : chips; } return n; };
const heardTo = (points) => points.reduce((n, [at, , more]) => more ? n : at, 0);
const judge = (w, op, was, now) => {
  const line = w.line ||= Object.fromEntries([["", was.chips], ...Object.entries(was.play).map(([venue, at]) => [venue, at.chips])].map(([place, n]) => [place, [[0, n]]]));
  // (the tables' clocks differ by a little: the row's own never runs back)
  now = Math.max(now, line[""].at(-1)[0]);
  const from = was.play[op.venue], to = w.play[op.venue], here = line[op.venue] ||= [[0, 0]], known = heardTo(here);
  if (op.ends && from && from.sid === op.sid) here.push(...op.ends.filter(([at]) => at > known));
  if (from?.sid !== to?.sid) here.push([now, 0]);
  if (to && (from?.sid !== to.sid || from.op !== to.op)) here.push([now, to.got, 1]);
  if (w.chips !== was.chips) line[""].push([now, w.chips]);
  here.sort((a, b) => a[0] - b[0]);
  const places = Object.values(line), heard = Math.min(now, ...Object.keys(w.play).map((venue) => heardTo(line[venue])));
  if (places.flat().some(([time]) => time <= heard && places.reduce((n, points) => n + held(points, time), 0) >= BIG)) w.unlocked = 1;
  if (w.unlocked || !Object.keys(w.play).length) { delete w.line; return; }
  // What every table is past is done with, but for how it stood.
  for (const [place, points] of Object.entries(line)) {
    const old = points.filter(([at]) => at <= heard);
    line[place] = [...(old.length ? [[old.at(-1)[0], held(old, heard)]] : []), ...points.slice(old.length)].slice(-LINE);
  }
};

/** One change to a wallet, in place: `{ got, chips, away, out, full, given }`: what the table is given, the chips left to draw,
 * whether the player holds any at another table, how many are in play but for this sitting, their `full`, and every free chip
 * they were ever given. */
export const apply = (w, op, now = Date.now()) => {
  const was = { chips: w.chips, play: JSON.parse(JSON.stringify(w.play)) }, got = change(w, op);
  if (!w.unlocked) judge(w, op, was, now);
  return { got, chips: w.chips, away: others(w.play, op.venue), out: outside(w.play, op), full: fullOf(w), given: w.free };
};
// The change itself, answering what the table is given.
const change = (w, op) => {
  const at = w.play[op.venue];
  let got = 0;
  if (op.t === "cash") {
    if (at && at.sid === op.sid) {
      // (a draw the table never heard of is still the player's: `op.op` is the last one it did)
      w.chips = Math.min(MAX, w.chips + op.stack + (at.op > op.op ? at.got : 0));
      delete w.play[op.venue];
    }
    return got;
  }
  // What a sitting holds after a hand, for the leaderboard: nothing is drawn or paid. (A draw the table has yet to hear of
  // is not in its count.)
  if (op.t === "hold") {
    if (at && at.sid === op.sid) at.chips = op.hold + (at.op > op.op ? at.got : 0);
    return got;
  }
  // Only looking: nothing moves.
  if (op.t === "read") return got;
  // The cashier's top-up: to their `full`, for a player off the tables.
  if (op.t === "top") {
    if (!Object.keys(w.play).length && w.chips < fullOf(w)) { got = fullOf(w) - w.chips; w.chips += got; w.free += got; }
    return got;
  }
  // A sitting here that was never paid back (its table's record lost): its chips as last known come home first.
  if (at && at.sid !== op.sid) { w.chips = Math.min(MAX, w.chips + at.chips); delete w.play[op.venue]; }
  if (at && at.sid === op.sid && at.op === op.op) got = at.got;
  else {
    const free = freeFor(w, op.venue, op.hold), own = Math.min(op.want, w.chips);
    got = own + Math.min(op.want - own, free);
    w.chips -= own;
    if (got > own) w.free += got - own;
    if (got) w.play[op.venue] = { sid: op.sid, chips: op.hold + got, op: op.op, got };
  }
  return got;
};

const blank = () => ({ chips: 0, play: {}, free: 0, unlocked: 0 });
/** Runs a table's change on the player's row; null for an account that is gone. Throws when the database does not answer. */
export const run = async (db, op, now = Date.now()) => {
  for (let i = 0; i < TRIES; i++) {
    const row = await db.prepare("SELECT chips, play, free, unlocked, line, revision FROM poker_chips WHERE player_id = ?1").bind(op.id).first();
    const w = row ? { chips: row.chips, play: JSON.parse(row.play), free: row.free, unlocked: row.unlocked, ...(row.line ? { line: JSON.parse(row.line) } : null) } : blank(), before = JSON.stringify(w);
    const result = apply(w, op, now);
    if (JSON.stringify(w) === before) return result;
    const play = JSON.stringify(w.play);
    const done = row
      ? await db.prepare("UPDATE poker_chips SET chips = ?1, play = ?2, revision = revision + 1, updated_at = ?3, free = ?6, unlocked = ?7, line = ?8 WHERE player_id = ?4 AND revision = ?5")
        .bind(w.chips, play, now, op.id, row.revision, w.free, w.unlocked, w.line ? JSON.stringify(w.line) : null).run()
      : await db.prepare(`INSERT INTO poker_chips (player_id, chips, play, revision, updated_at, free, unlocked, line)
          SELECT id, ?1, ?2, 1, ?3, ?5, ?6, ?7 FROM players WHERE id = ?4 ON CONFLICT(player_id) DO NOTHING`)
        .bind(w.chips, play, now, op.id, w.free, w.unlocked, w.line ? JSON.stringify(w.line) : null).run();
    if (done.meta.changes) return result;
    if (!row && !await db.prepare("SELECT id FROM players WHERE id = ?1").bind(op.id).first()) return null;
  }
  throw new Error("The player's chips are busy");
};

/** A bank in memory, for the checks: `run(op)` at once. */
export const memoryBank = (wallets = new Map()) => ({ wallets, run: (op, now) => {
  if (!wallets.has(op.id)) wallets.set(op.id, blank());
  return apply(wallets.get(op.id), op, now);
} });
