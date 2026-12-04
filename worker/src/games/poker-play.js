// A hosted table's presentation on the server's clock (#955, #962): the rules' own presentation sequence (poker-rules.js
// `sequence`, the list every page's dealer plays), each event stamped with when it starts and ends, so a decision's
// clock opens only once its cards are down, every page agrees on the moment shown, and a page that comes late starts
// there. An event is `[hand, n, kind, a, b, at, until]`: its id is the hand and its place `n` in it, the same place it
// has in the snapshot's `sequence`, and `kind, a, b` are that entry's. The dealer's collect and the shuffle after a
// result follow it (COLLECT, SHUFFLE). No event carries a card: faces come from each page's own state.
import "../../../src/js/math.js";
import "../../../src/js/poker-rules.js";

export const PLAY = Object.freeze({ ...globalThis.BL.pokerRules.PLAY, COLLECT: 8, SHUFFLE: 9 });
// The dealer's pace, the page's own (poker-rules.js `DEAL`, which poker-deal.js plays at), in ms. No card flies past
// FLY_REACH metres, the felt's far edge from the deck.
const D = globalThis.BL.pokerRules.DEAL, ms = (s) => Math.round(s * 1000);
const TAKE = ms(D.TAKE), BEAT_HOLE = ms(D.BEAT_HOLE), BEAT_BURN = ms(D.BEAT_BURN), BEAT_BOARD = ms(D.BEAT_BOARD), FLY = ms(D.FLY), FLY_M = ms(D.FLY_M), FLY_REACH = 3.6;
const BEAT_FOLD = ms(D.BEAT_FOLD), BEAT_REVEAL = ms(D.BEAT_REVEAL), SHOW = ms(D.SHOW), FOLD_WIN = ms(D.FOLD_WIN), MUCK = ms(D.MUCK_SPREAD + D.MUCK_WASH + D.MUCK_SQUARE + D.MUCK_LIFT);
const SHUFFLE = ms(D.GATHER + 2 * (D.SPLIT + D.RIFFLE + D.BRIDGE + D.SQUARE) + D.CUT + D.HOME);
// An all in's runout, as the page's dealer plays it (poker-deal.js `PAUSE`): its streets come in one read, and the
// dealer waits RUNOUT before each street after the first of them and half of it after the last, before the hands are
// turned over or the result shown.
const RUNOUT = ms(D.RUNOUT);
// A game's draw for the button (DRAW, a card face up to each player, then DRAWN): dealt as hole cards are; DRAWN lasts
// the hold, the collect and the shuffle that follow it before the hand's own deal, as the page's dealer plays them (one
// event, so every id keeps its place in the sequence).
const DRAW_HOLD = ms(D.DRAW_HOLD) + MUCK + SHUFFLE;
// Before a game's draw: the spread arch gathered (GATHER_ARCH) and the deck shuffled, as the page's dealer plays them.
const ARCH_LEAD = ms(D.GATHER_ARCH) + SHUFFLE;
export const CARD_MS = Object.freeze({ [PLAY.HOLE]: TAKE + BEAT_HOLE, [PLAY.BURN]: TAKE + BEAT_BURN, [PLAY.BOARD]: TAKE + BEAT_BOARD, [PLAY.DRAW]: TAKE + ms(D.BEAT_DRAW) });
/** From a card event's start until its card lies on the felt, at most. */
export const LAND_MS = TAKE + FLY + FLY_M * FLY_REACH;

export const createPlay = () => {
  // `last`: the hand as last read ({ hand, read: how many of its sequence's numbers are timed, over }). `next`: when the
  // dealer is free for another event; `down`: when the last hole or board card lies on the felt.
  let events = [], next = 0, down = 0, n = 0, last = { hand: 0, read: 0, over: true }, paused = 0;
  const push = (hand, kind, a, b, ms, at) => {
    // As the page's dealer, a fold, a reveal and the collect wait for the cards before them to land.
    const card = kind <= PLAY.BOARD || kind === PLAY.DRAW;
    const from = Math.max(at, next, card ? 0 : down);
    next = from + ms;
    if (card) down = from + LAND_MS;
    events.push([hand, n++, kind, a, b, from, next]);
  };
  const lasts = (kind, a) => kind === PLAY.FOLD ? BEAT_FOLD : kind === PLAY.REVEAL ? BEAT_REVEAL : kind === PLAY.RESULT ? a ? SHOW : FOLD_WIN : kind === PLAY.DRAWN ? DRAW_HOLD : CARD_MS[kind] ?? 0;
  return {
    /** Times what the rules' public snapshot `s` added to its sequence since the last read, queued behind what still plays. */
    read(s, at) {
      if (s.hand !== last.hand) {
        // The last hand's events go once shown; those still playing (its collect and shuffle) stay until the next deal.
        events = events.filter((e) => e[6] > at);
        n = 0;
        last = { hand: s.hand, read: 0, over: false };
      }
      paused = 0;
      if (last.over) return;
      const seq = s.sequence;
      let street = false, ran = false;
      for (; last.read < seq.length; last.read += 3) {
        const kind = seq[last.read], a = seq[last.read + 1];
        let wait = 0;
        // A game's draw for the button comes after the deck its pages spread while the table waited is gathered and
        // shuffled (poker-deal.js `spread`): its clocks wait that out too.
        if (kind === PLAY.DRAW && last.read === 0) wait = ARCH_LEAD;
        else if (kind === PLAY.BURN && street) { wait = RUNOUT; ran = true; }
        else if (ran && (kind === PLAY.REVEAL || kind === PLAY.RESULT)) { wait = RUNOUT / 2; ran = false; }
        if (wait) { next = Math.max(at, next) + wait; if (kind !== PLAY.DRAW) paused += wait; }
        if (kind === PLAY.BOARD) street = true;
        push(s.hand, kind, a, seq[last.read + 2], lasts(kind, a), at);
        if (kind !== PLAY.RESULT) continue;
        last.over = true;
        // The board, its burns and every hand, back into the deck.
        const dealt = s.seats.filter((x) => x && x.inHand).length;
        const cards = 2 * dealt + s.board.length + Math.max(0, s.board.length - 2);
        push(s.hand, PLAY.COLLECT, 0, 0, cards ? MUCK : 0, at);
        push(s.hand, PLAY.SHUFFLE, 0, 0, SHUFFLE, at);
        return;
      }
    },
    /** When the last card dealt lies on the felt: a decision's clock opens no sooner. */
    get down() { return down; },
    get events() { return events; },
    /** The hand's end as shown: when its result comes up and when that has been seen (null with none). */
    get over() { const e = events.find((x) => x[0] === last.hand && x[2] === PLAY.RESULT); return e ? { at: e[5], seen: e[6] } : null; },
    /** What still plays let go (a collect and shuffle the players will not wait for): the next hand is dealt from `at`. */
    cut(at) { events = []; next = down = at; },
    /** How long the last read's runout waits added up to (0 for none): the next hand waits that much longer. */
    get paused() { return paused; },
    /** Moves everything on by d ms (a table that slept mid-hand). */
    shift(d) { next += d; down += d; for (const e of events) { e[5] += d; e[6] += d; } },
    dump: () => structuredClone({ events, next, down, n, last }),
    load(d) { ({ events, next, down, n, last } = structuredClone(d)); }
  };
};
