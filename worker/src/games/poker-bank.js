// A signed-in player's poker chips, one total kept between sessions and across the Ember Den's tables (D1 `poker_chips`).
// A table draws chips out as a player sits down or tops up (`buy`) and pays back what they leave with (`cash`); nothing
// else changes a total, and no page ever names one. Between the two it says what each seat holds (`hold`). Only `buy`, and the cashier's `top` for a player at no table, make
// chips: free ones, up to FREE in all, and only for a player with no chips at another table, so nobody at FREE or over is
// given any.
//
// A wallet is `{ chips, play }`: the chips off the tables, and for each table (`venue`) the sitting that drew some, `{ sid,
// chips, op, got }`: the sitting's own id, what it held when it last drew, its last draw's number and what that gave. Each
// change can be asked for again safely (a table that restarts asks again): a draw already made answers what it gave, and
// a sitting already paid back is paid nothing more.
//
// `free` counts every free chip a player is given, for the leaderboard (poker-chips.js).
import "../../../src/js/poker-rules.js";

/** The total a player is topped up to for free. */
export const FREE = globalThis.BL.pokerRules.BUY_IN;
const MAX = 1000000000, TRIES = 8;
// The chips in play anywhere but this sitting, as last known.
const outside = (play, op) => Object.entries(play).reduce((n, [venue, at]) => venue === op.venue && at.sid === op.sid ? n : n + at.chips, 0);
const others = (play, venue) => Object.keys(play).some((v) => v !== venue);
/** The free chips a player could have now, holding `hold` at `venue` and `chips` off the tables. */
const freeFor = (w, venue, hold) => others(w.play, venue) ? 0 : Math.max(0, FREE - w.chips - hold);

/** One change to a wallet, in place: `{ got, chips, away, out }`: what the table is given, the chips left to draw,
 * whether the player holds any at another table, and how many are in play but for this sitting. */
export const apply = (w, op) => {
  const at = w.play[op.venue];
  let got = 0;
  if (op.t === "cash") {
    if (at && at.sid === op.sid) {
      // (a draw the table never heard of is still the player's: `op.op` is the last one it did)
      w.chips = Math.min(MAX, w.chips + op.stack + (at.op > op.op ? at.got : 0));
      delete w.play[op.venue];
    }
    return { got, chips: w.chips, away: others(w.play, op.venue), out: outside(w.play, op) };
  }
  // What a sitting holds after a hand, for the leaderboard: nothing is drawn or paid. (A draw the table has yet to hear of
  // is not in its count.)
  if (op.t === "hold") {
    if (at && at.sid === op.sid) at.chips = op.hold + (at.op > op.op ? at.got : 0);
    return { got, chips: w.chips, away: others(w.play, op.venue), out: outside(w.play, op) };
  }
  // Only looking: nothing moves.
  if (op.t === "read") return { got, chips: w.chips, away: others(w.play, op.venue), out: outside(w.play, op) };
  // The cashier's top-up: to FREE, for a player off the tables.
  if (op.t === "top") {
    if (!Object.keys(w.play).length && w.chips < FREE) { got = FREE - w.chips; w.chips = FREE; w.free += got; }
    return { got, chips: w.chips, away: others(w.play, op.venue), out: outside(w.play, op) };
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
  return { got, chips: w.chips, away: others(w.play, op.venue), out: outside(w.play, op) };
};

const blank = () => ({ chips: 0, play: {}, free: 0 });
/** Runs a table's change on the player's row; null for an account that is gone. Throws when the database does not answer. */
export const run = async (db, op) => {
  for (let i = 0; i < TRIES; i++) {
    const row = await db.prepare("SELECT chips, play, free, revision FROM poker_chips WHERE player_id = ?1").bind(op.id).first();
    const w = row ? { chips: row.chips, play: JSON.parse(row.play), free: row.free } : blank(), before = JSON.stringify(w);
    const result = apply(w, op);
    if (JSON.stringify(w) === before) return result;
    const play = JSON.stringify(w.play), now = Date.now();
    const done = row
      ? await db.prepare("UPDATE poker_chips SET chips = ?1, play = ?2, revision = revision + 1, updated_at = ?3, free = ?6 WHERE player_id = ?4 AND revision = ?5")
        .bind(w.chips, play, now, op.id, row.revision, w.free).run()
      : await db.prepare(`INSERT INTO poker_chips (player_id, chips, play, revision, updated_at, free)
          SELECT id, ?1, ?2, 1, ?3, ?5 FROM players WHERE id = ?4 ON CONFLICT(player_id) DO NOTHING`)
        .bind(w.chips, play, now, op.id, w.free).run();
    if (done.meta.changes) return result;
    if (!row && !await db.prepare("SELECT id FROM players WHERE id = ?1").bind(op.id).first()) return null;
  }
  throw new Error("The player's chips are busy");
};

/** A bank in memory, for the checks: `run(op)` at once. */
export const memoryBank = (wallets = new Map()) => ({ wallets, run: (op) => {
  if (!wallets.has(op.id)) wallets.set(op.id, blank());
  return apply(wallets.get(op.id), op);
} });
