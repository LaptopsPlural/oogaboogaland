// Play-chip Hold'em. Local practice uses a private shuffled deck. The sealed
// variant deals public encrypted-deck positions and never receives a whole deck.
//
// Seats. Every seat in a snapshot carries `state`:
//   "playing"    dealt into the hand in play, or dealt into the next one;
//   "waiting"    sat down during a hand: not dealt in; when the hand ends it turns into "postBB" or "waitBB" by its plan;
//   "waitBB"     waiting for the big blind: dealt in, with no extra post, on the hand whose big blind falls to its seat;
//   "postBB"     posts a live big blind and plays the next hand, wherever it sits (a seat that would be a blind just
//                posts that blind);
//   "sittingOut" not dealt in until `back(id)` (two timeouts in a row sit a player out, as `sitOut(id)` does by choice).
//                A seat sitting out that the blinds pass over misses them: `owe`, bit 1 the small blind, bit 2 the big
//                (a seat between the button and the small blind owes the small, one between the blinds the big). Back,
//                it posts what it owes on the next hand it plays, wherever it sits ("postBB"): the big blind live and the
//                small one dead, into the pot, as the missed blind button on the felt says.
// and `plan` ("post" | "wait"), the choice a waiting seat takes when its hand ends (`choose(id, plan)` changes it).
// `join(id, name, bot, index, plan)` seats anyone at any time but a bot mid-hand; while the table has no button yet or
// fewer than two funded players are playing, a new seat plays the next hand with no post. Computer opponents always
// play. A seat not in the hand in play may stand at any time.
//
// The clock (practice tables; the sealed variant has none, its host keeps the time). `tick(now)` hands the rules the
// page's table clock, in seconds, never decreasing (the scene's `session.clock`, which stands still while practice is
// paused). The snapshot's `clock` is null while no one is to act, else `{ seat, actEnd, bankEnd, bankLeft }` in that
// time base: `actEnd` when the action clock (ACT_TIME) runs out, `bankEnd` when the time bank would run out if drawn
// (equal to `actEnd` with no bank left) and `bankLeft` the bank before this turn. A decision past `actEnd` draws the
// bank down by the overrun; at `bankEnd` the player checks if they can, else folds, and the bank is spent; two
// timeouts in a row sit the player out. The bank starts at BANK_MAX, carries between hands and refills BANK_REFILL
// seconds every REFILL_HANDS hands a seat is dealt, up to BANK_MAX.
(() => {
  "use strict";
  // Loadable as a classic script on the page and in Node, and as a module import in a Worker (no `window` there): a
  // host for the tables (worker/src/games/poker.js) imports this file and reads `BL.pokerRules.TABLES`.
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  // TABLES is the one count of the Ember Den's poker tables: the room lays out that many (poker-models.js), the live
  // floor keeps that many snapshots (poker-live.js) and every host serves that many (server/poker, poker-match.js).
  const TABLES = 8, SEATS = 9, BUY_IN = 1000, SMALL = 5, BIG = 10;
  // The blinds a hosted table's first player may choose (`setBlinds`, worker/src/games/poker.js); every other table
  // plays SMALL/BIG, the first of them.
  const BLINDS = Object.freeze([[5, 10], [10, 20], [25, 50], [50, 100]].map(b => Object.freeze(b)));
  // The starting stacks a hosted table's first player may choose: what a seat sits down with and refills to (10,000 is
  // 100 big blinds at the top blinds). A table playing one holds up to FELT_MAX where players bring their own chips, else nine seats of it (`setStack`).
  const STACKS = Object.freeze([1000, 2500, 5000, 10000]);
  // The times between hands a table's host may choose, seconds from a hand's end to the next deal: about what the dealer
  // takes to show the result, collect and shuffle, or longer.
  const PACES = Object.freeze([10, 15, 20]);
  // The chips a player may sit down with at a table of starting stack `stack` and big blind `big`, `[least, most]`: 20 big
  // blinds (never over half the stack) to the whole stack. Someone with fewer sits with what they have.
  const buyRange = (stack, big) => [Math.min(stack / 2, 20 * big), stack];
  // The step every bet and raise keeps to at a table (`unitOf` its small blind): round numbers past the lowest blinds,
  // 5 at 10/20 and 25/50 and 10 at 50/100, so no 1 chip is ever wanted there (poker-chips.js). An all in is whatever
  // the stack holds. `snapBet` puts a chosen amount on that step, inside a turn's `legal` range (`lo` to `hi`).
  const unitOf = small => small >= 50 ? 10 : small >= 10 ? 5 : 1;
  // The smallest chip in play at a table (`chipOf` its small blind): 1 at the lowest blinds, 5 past them, where no 1 is
  // used. A split pot's odd chips go out one of it at a time (`settle`'s `unit`), as a card room splits by its smallest chip.
  const chipOf = small => small >= 10 ? 5 : 1;
  const snapBet = (amount, lo, hi, step) => {
    if (!(amount < hi)) return hi;
    const v = Math.round(amount / step) * step;
    return v >= hi ? hi : v < lo ? lo : v;
  };
  const ACT_TIME = 15, BANK_MAX = 30, BANK_REFILL = 5, REFILL_HANDS = 10, TIMEOUTS_OUT = 2;
  const PLANS = ["post", "wait"];
  // The most chips one table holds, its seats' stacks and bets together (20 buy-ins). Winnings are never cut: only a
  // join or a refill adds chips to a table, and each gives no more than the room left under TABLE_MAX, so a table's
  // total never passes it (poker-chips.js sizes its pool from it). A checkpoint past it is refused. A practice table
  // makes that room first (`makeRoom`), so there a join or refill is always whole.
  const TABLE_MAX = 20 * BUY_IN;
  // The most any table holds once a hosted table's starting stack raises its own limit (`setStack`). poker-chips.js sizes
  // its pool from this.
  const FELT_MAX = 1000000;
  // A hand's public presentation sequence (#955): what the table shows, in the order the engine did it, as flat triples
  // `kind, a, b` in the snapshot's `sequence` (its index over three is the event's place in the hand, and with `hand`
  // its id). HOLE seat round, one card at a time from left of the button round twice; FOLD seat; BURN; BOARD slot (the
  // board's 0 to 4); REVEAL seat, each hand turned over at a contested showdown, from left of the button round; RESULT
  // revealed (1 at a contested showdown, 0 for a win by folds); CANCEL, a sealed hand refunded. No event carries a
  // card: a face comes from the snapshot's own public `board` and showdown `cards`, so every viewer gets the same list.
  // DRAW seat and DRAWN seat (10 and 11, past the server's own COLLECT and SHUFFLE, 8 and 9) come before the hole cards of
  // a game's first hand: each player dealt one card face up (`draw`, the snapshot's public cards for it), the highest
  // (`drawValue`) taking the button, then collected and shuffled before the deal.
  const PLAY = Object.freeze({ HOLE: 1, BURN: 2, BOARD: 3, FOLD: 4, REVEAL: 5, RESULT: 6, CANCEL: 7, DRAW: 10, DRAWN: 11 });
  // The dealer's pace, s: the page's dealer plays the sequence at these (poker-deal.js) and a hosted table's server times
  // its clocks by them (worker/src/games/poker-play.js), so the two never drift. The free hand's reach to the deck before a
  // card leaves it (TAKE), the beat from one card to the next after it leaves (BEAT_*), a flight's time (FLY + FLY_M a
  // metre), the fold's and a hand turned over's beats, the showdown's hold (SHOW, after a fold win FOLD_WIN), the
  // deck set down on the burn pile as the hold starts (DECK_DOWN), the collect's stages (every card on the felt and the
  // deck spread face down before the dealer, washed under both hands, squared into a deck and lifted: MUCK_*; PICK and
  // BACK are the collect's earlier beat and flight, kept for older pages), and the shuffle's stages, each its own time: gather into
  // both hands, then twice split, riffle, bridge and square, then a cut, then the deck back to the left hand. RUNOUT is
  // the wait before each street after the first when an all in's streets come in one go, and half of it the wait
  // after the last of them before the hands are turned over. BEAT_DRAW is the draw for the button's beat from one card to the next (slower than the deal, so each card is seen
  // landing face up) and DRAW_HOLD how long its cards then lie face up. GATHER_ARCH is the gathering of the deck spread in
  // its arch while a table waited for its game (poker-deal.js `spread`), which a shuffle follows before the draw.
  const DEAL = Object.freeze({ TAKE: 0.12, BEAT_HOLE: 0.12, BEAT_BURN: 0.22, BEAT_BOARD: 0.16, FLY: 0.2, FLY_M: 0.1, BEAT_FOLD: 0.12,
    BEAT_REVEAL: 0.22, SHOW: 2.2, FOLD_WIN: 1.1, BEAT_DRAW: 0.5, DRAW_HOLD: 3, GATHER_ARCH: 1.2, PICK: 0.045, BACK: 0.4, RUNOUT: 1.6, DECK_DOWN: 0.5,
    MUCK_SPREAD: 0.55, MUCK_WASH: 1.6, MUCK_SQUARE: 0.5, MUCK_LIFT: 0.35,
    GATHER: 0.35, SPLIT: 0.22, RIFFLE: 0.45, BRIDGE: 0.32, SQUARE: 0.2, CUT: 0.6, HOME: 0.3 });
  const LABELS = ["High card", "Pair", "Two pair", "3 of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];
  const word = new Uint32Array(1);
  // A seat's chip stacking style (poker-chips.js lays the stacks out by it), an index into STYLE_STACKS: how many stacks
  // the seat keeps its chips in. Five, two and one come first, as they were numbered before the rest, so a saved choice,
  // a checkpoint and an older page still mean the same. A seat
  // keeps the style it joined with; one given none, or one that is not a style, takes the style hashed from its id and
  // name, so a computer opponent's never changes. `chipStyle` is the check every boundary a seat crosses uses.
  const STYLE_STACKS = Object.freeze([5, 2, 1, 3, 4, 6]), STYLES = STYLE_STACKS.length;
  const chipStyle = (value, id, name) => {
    if (Number.isInteger(value) && value >= 0 && value < STYLES) return value;
    let h = 0x811c9dc5;
    const text = String(id) + "|" + String(name);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return (h >>> 0) % STYLES;
  };
  const randomInt = (bound) => {
    if (!Number.isInteger(bound) || bound < 1 || bound > 0x100000000) throw new RangeError("Invalid random bound");
    if (!globalThis.crypto?.getRandomValues) throw new Error("Secure random is unavailable. No hand was dealt.");
    const limit = 0x100000000 - 0x100000000 % bound;
    do { globalThis.crypto.getRandomValues(word); } while (word[0] >= limit);
    return word[0] % bound;
  };
  const shuffledDeck = () => {
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) { const j = randomInt(i + 1), c = deck[i]; deck[i] = deck[j]; deck[j] = c; }
    return deck;
  };
  const rank = c => c % 13 + 2;
  const suit = c => Math.floor(c / 13);
  const cardName = c => "23456789TJQKA"[c % 13] + "♣♦♥♠"[suit(c)];
  // A card in the draw for the button: by rank, then by suit, spades over hearts over diamonds over clubs, so no two tie.
  const drawValue = c => rank(c) * 4 + suit(c);
  const five = cards => {
    const rs = cards.map(rank).sort((a, b) => b - a), counts = new Map();
    for (const r of rs) counts.set(r, (counts.get(r) || 0) + 1);
    const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const flush = cards.every(c => suit(c) === suit(cards[0]));
    const unique = [...counts.keys()];
    const straight = unique.length === 5 && (rs[0] - rs[4] === 4 ? rs[0] : rs.join() === "14,5,4,3,2" ? 5 : 0);
    let category = 0, kickers = rs;
    if (straight && flush) { category = 8; kickers = [straight]; }
    else if (groups[0][1] === 4) { category = 7; kickers = groups.map(g => g[0]); }
    else if (groups[0][1] === 3 && groups[1][1] === 2) { category = 6; kickers = groups.map(g => g[0]); }
    else if (flush) category = 5;
    else if (straight) { category = 4; kickers = [straight]; }
    else if (groups[0][1] === 3) { category = 3; kickers = groups.map(g => g[0]); }
    else if (groups[0][1] === 2) { category = groups[1][1] === 2 ? 2 : 1; kickers = groups.map(g => g[0]); }
    let score = category;
    for (let i = 0; i < 5; i++) score = score * 15 + (kickers[i] || 0);
    return { score, category, name: LABELS[category] };
  };
  const evaluate = cards => {
    if (!Array.isArray(cards) || cards.length < 5 || cards.length > 7 || new Set(cards).size !== cards.length || cards.some(c => !Number.isInteger(c) || c < 0 || c > 51)) throw new Error("Expected five to seven distinct cards");
    let best = null;
    for (let a = 0; a < cards.length - 4; a++) for (let b = a + 1; b < cards.length - 3; b++)
      for (let c = b + 1; c < cards.length - 2; c++) for (let d = c + 1; d < cards.length - 1; d++)
        for (let e = d + 1; e < cards.length; e++) {
          const result = five([cards[a], cards[b], cards[c], cards[d], cards[e]]);
          if (!best || result.score > best.score) best = result;
        }
    return best;
  };
  // Pure settlement also permits independently specified fixtures. Folded chips stay in
  // their side pots; uncalled excess returns to its owner. Odd chips go left of the button, the table's smallest chip
  // (`unit`, `chipOf`) at a time. A missed small blind posted dead (`dead`, inside `totalBet`) is no bet anyone calls:
  // it goes to the main pot, the first with more than one contributor, and never back to its poster.
  const settle = (seats, board, dealer, unit = 1) => {
    const awards = new Array(SEATS).fill(0), pots = [], live = s => s.totalBet - (s.dead || 0);
    let dead = seats.reduce((n, s) => n + (s && s.dead || 0), 0);
    const levels = [...new Set(seats.filter(Boolean).map(live).filter(Boolean))].sort((a, b) => a - b);
    const scores = seats.map(s => s && s.inHand && !s.folded ? evaluate(s.cards.concat(board)).score : -1);
    let previous = 0;
    for (const level of levels) {
      const contributors = seats.map((s, i) => s && live(s) >= level ? i : -1).filter(i => i >= 0);
      let amount = (level - previous) * contributors.length;
      if (dead && (contributors.length > 1 || level === levels[levels.length - 1])) { amount += dead; dead = 0; }
      const eligible = contributors.filter(i => scores[i] >= 0);
      const best = Math.max(...eligible.map(i => scores[i]));
      // (a seat gone from the hand, `quit`, takes nothing back: what only it and folded hands put in goes with the pot below)
      const refund = contributors.length === 1 && !seats[contributors[0]].gone;
      const winners = refund ? contributors : eligible.filter(i => scores[i] === best);
      if (!winners.length && pots.length) winners.push(...pots[pots.length - 1].winners);
      if (!winners.length) throw new Error("Pot has no eligible player");
      winners.sort((a, b) => (a - dealer + SEATS - 1) % SEATS - (b - dealer + SEATS - 1) % SEATS);
      const share = Math.floor(amount / winners.length / unit) * unit;
      let left = amount - share * winners.length;
      winners.forEach(i => { const odd = Math.min(unit, left); left -= odd; awards[i] += share + odd; });
      pots.push({ amount, winners: winners.slice(), refund });
      previous = level;
    }
    return { awards, pots };
  };
  // What a seat won of a hand's pots: its award but for an uncalled bet returned to it.
  const won = (result, seat) => {
    let n = result.awards[seat];
    for (const pot of result.pots) if (pot.refund && pot.winners[0] === seat) n -= pot.amount;
    return n;
  };
  const create = (sealed = false, initial = null, racks = false, drawButton = false) => {
    const seats = new Array(SEATS).fill(null);
    let deck = [], cursor = 0, board = [], phase = "waiting", turn = -1, dealer = -1;
    let small = SMALL, big = BIG, limit = TABLE_MAX, actTime = ACT_TIME;
    let currentBet = 0, lastRaise = BIG, hand = 0, version = 0, lastPot = 0, result = null, history = [], smallBlind = -1, bigBlind = -1;
    // The hands were turned over as soon as betting was over (an all-in runout, `advance`), so the showdown turns none.
    let turnedEarly = false;
    // The bets of seats gone from the hand under way (`quit`): still in its pot, theirs no more.
    let gone = [];
    let known = new Map(), before = null, beforeDealer = -1, sequence = [];
    // This hand's draw for the button: each seat's card face up, -1 for none (null when the hand had none).
    let draw = null;
    // A new game asked for (`newGame`: a new host's game, every seat levelled): its first hand draws for the button too.
    let freshGame = false;
    const clockOn = !sealed;
    let now = 0, actEnd = 0, bankEnd = 0, bankLeft = 0;
    const seatOf = (id, name, bot, stack, state, plan) => ({ id, name, bot, style: 0, rack: 0, stack, cards: [], inHand: false, folded: false, roundBet: 0, totalBet: 0, acted: false, lastActedBet: 0, lastAction: "",
      state, plan, bank: BANK_MAX, timeouts: 0, hands: 0, owe: 0, dead: 0 });
    if (initial) {
      if (!sealed || !Array.isArray(initial.seats) || initial.seats.length !== SEATS || !Number.isInteger(initial.dealer) || initial.dealer < -1 || initial.dealer >= SEATS || !Number.isSafeInteger(initial.hand) || initial.hand < 0 || !Number.isSafeInteger(initial.version) || initial.version < 0) throw new Error("Invalid table checkpoint");
      const ids = new Set();
      initial.seats.forEach((s, i) => {
        if (!s) return;
        if (typeof s.id !== "string" || !s.id || ids.has(s.id) || typeof s.name !== "string" || s.name.length > 32 || !Number.isSafeInteger(s.stack) || s.stack < 0 || s.stack > TABLE_MAX) throw new Error("Invalid checkpoint seat");
        ids.add(s.id); seats[i] = seatOf(s.id, s.name, false, s.stack, "playing", "post"); seats[i].style = chipStyle(s.style, s.id, s.name);
      });
      if (seats.reduce((n, s) => n + (s ? s.stack : 0), 0) > TABLE_MAX) throw new Error("Invalid table checkpoint");
      dealer = initial.dealer; hand = initial.hand; version = initial.version;
    }
    const playing = () => phase !== "waiting" && phase !== "showdown";
    const log = text => { history.push(text); if (history.length > 12) history.shift(); version++; };
    const pot = () => seats.reduce((n, s) => n + (s ? s.totalBet : 0), gone.reduce((n, s) => n + s.totalBet, 0));
    const next = (from, predicate) => {
      for (let n = 1; n <= SEATS; n++) { const i = (from + n + SEATS) % SEATS; if (seats[i] && predicate(seats[i])) return i; }
      return -1;
    };
    const contenders = () => seats.filter(s => s && s.inHand && !s.folded);
    const planned = s => s.plan === "wait" ? "waitBB" : "postBB";
    const playingFunded = () => { let n = 0; for (const s of seats) if (s && s.state === "playing" && s.stack > 0) n++; return n; };
    // The turn's clock, stamped as the turn reaches a seat. A seat sitting out acts at once (its clock already out).
    const stamp = () => {
      if (!clockOn || turn < 0) return;
      const s = seats[turn];
      bankLeft = s.bank;
      if (s.state === "sittingOut") { actEnd = bankEnd = now; return; }
      actEnd = now + actTime; bankEnd = actEnd + bankLeft;
    };
    // Every live hand turned face up, from left of the button round.
    const turnOver = () => { for (let n = 1; n <= SEATS; n++) { const i = (dealer + n) % SEATS, s = seats[i]; if (s && s.inHand && !s.folded) sequence.push(PLAY.REVEAL, i, 0); } };
    const pay = (s, amount) => { const paid = Math.min(s.stack, amount); s.stack -= paid; s.roundBet += paid; s.totalBet += paid; };
    const finish = () => {
      if (sealed && contenders().length > 1 && (board.some(c => !known.has(c)) || contenders().some(s => s.cards.some(c => !known.has(c))))) { phase = "reveal"; turn = -1; version++; return; }
      lastPot = pot();
      if (contenders().length > 1 && !turnedEarly) turnOver();
      sequence.push(PLAY.RESULT, contenders().length > 1 ? 1 : 0, 0);
      if (contenders().length === 1) {
        const winner = seats.indexOf(contenders()[0]), awards = new Array(SEATS).fill(0); awards[winner] = lastPot;
        // What nobody else put in as much as is an uncalled bet, returned as `settle` returns one.
        const live = s => s.totalBet - (s.dead || 0), uncalled = Math.max(0, live(seats[winner]) - Math.max(0, ...seats.concat(gone).filter(s => s && s !== seats[winner]).map(live)));
        const pots = [{ amount: lastPot - uncalled, winners: [winner], refund: false }];
        if (uncalled) pots.push({ amount: uncalled, winners: [winner], refund: true });
        result = { awards, pots, revealed: false };
      } else result = { ...settle(sealed ? seats.map(s => s && ({ ...s, cards: s.cards.map(c => known.get(c)) })) : seats.concat(gone), sealed ? board.map(c => known.get(c)) : board, dealer, chipOf(small)), revealed: true };
      result.names = seats.map(s => s?.name || null);
      result.awards.forEach((amount, i) => { if (seats[i]) seats[i].stack += amount; });
      for (const s of seats) if (s) { s.roundBet = s.totalBet = s.dead = 0; if (s.state === "waiting") s.state = planned(s); }
      gone = []; phase = "showdown"; turn = -1;
      log(result.awards.map((_, i) => won(result, i) ? `${seats[i].name} +${won(result, i)}` : "").filter(Boolean).join(" · "));
    };
    const street = () => {
      if (phase === "river") { finish(); return; }
      cursor++; // Burn one card on every street, including an all-in runout.
      sequence.push(PLAY.BURN, 0, 0);
      const count = phase === "preflop" ? 3 : 1;
      for (let i = 0; i < count; i++) { sequence.push(PLAY.BOARD, board.length, 0); board.push(deck[cursor++]); }
      phase = phase === "preflop" ? "flop" : phase === "flop" ? "turn" : "river";
      currentBet = 0; lastRaise = big;
      for (const s of seats) if (s) { s.roundBet = 0; s.acted = false; s.lastActedBet = 0; if (!s.folded && s.stack > 0) s.lastAction = ""; }
      log(phase[0].toUpperCase() + phase.slice(1));
    };
    const advance = from => {
      if (contenders().length === 1) { finish(); return; }
      const funded = contenders().filter(s => s.stack > 0);
      // With only one player who can still bet, do not demand chips into a dry
      // side pot (notably when the big blind is all in for less than its blind).
      if (funded.length === 1) currentBet = Math.min(currentBet, Math.max(...contenders().filter(s => s !== funded[0]).map(s => s.roundBet)));
      if (!funded.length || funded.length === 1 && funded[0].roundBet >= currentBet) {
        // Betting is over with the board still to come: the hands are turned up now, before the runout, as a card room
        // does (a sealed table's hole cards open only at the showdown, so it turns them there).
        if (!sealed && !turnedEarly && phase !== "river") { turnOver(); turnedEarly = true; }
        while (playing() && phase !== "reveal") street();
        return;
      }
      turn = next(from, s => s.inHand && !s.folded && s.stack > 0 && (!s.acted || s.roundBet < currentBet));
      if (turn < 0) { street(); if (playing() && phase !== "reveal") advance(dealer); }
      else stamp();
    };
    // The chips a join or refill may add: the room left under TABLE_MAX.
    // A table made with `racks` (the practice ones, and the Worker's hosted ones) gives each player a rack: chips of their
    // own put by off the felt, outside the table's total. Any other (a sealed table) never moves a person's chips.
    const total = () => seats.reduce((n, s) => n + (s ? s.stack : 0), pot());
    const room = () => limit - total();
    // A table short of room for `need` chips (a buy-in, or the chips a hosted player brings) makes it, between hands: its
    // richest computer opponent cashes out down to a buy-in, until none holds more; then, with racks, its richest player
    // racks what is still short, never below a buy-in. A player's chips are never taken: stack and rack together stay
    // what they were.
    const makeRoom = need => {
      if (sealed) return;
      let short;
      while ((short = need - room()) > 0) {
        let rich = null;
        for (const s of seats) if (s && (s.bot || racks) && s.stack > BUY_IN && (!rich || s.bot && !rich.bot || s.bot === rich.bot && s.stack > rich.stack)) rich = s;
        if (!rich) return;
        if (rich.bot) { rich.stack = BUY_IN; log(`${rich.name} cashes out to ${BUY_IN}`); continue; }
        const put = Math.min(short, rich.stack - BUY_IN);
        rich.stack -= put; rich.rack += put; log(`${rich.name} racks ${put} · still theirs`);
      }
    };
    // `style` is the seat's chip style; `stack` seats a player with the chips their account kept at a hosted table
    // (worker/src/games/poker.js), null taking a buy-in as a practice seat does; `plan`, post or wait for the big blind, for
    // a person joining a table already dealing.
    // `racked` (a table with racks only) seats chips the player had racked elsewhere straight onto their rack, outside the
    // felt and its room (scene-poker.js carrying a live table into practice).
    // How a player coming into the game now plays their first hand.
    const entry = plan => playing() ? "waiting" : dealer < 0 || playingFunded() < 2 ? "playing" : planned({ plan });
    const join = (id, name, bot = false, index = -1, style, stack = null, plan = "post", racked = 0) => {
      if ((bot || sealed) && playing()) throw new Error("Take a seat between hands");
      if (!Number.isSafeInteger(racked) || racked < 0 || racked > 1000000000 || racked && !racks) throw new Error("Invalid rack");
      if (typeof id !== "string" || !id.length || seats.some(s => s && s.id === id)) throw new Error("Player already seated or invalid");
      if (!PLANS.includes(plan)) throw new Error("Choose to post or wait for the big blind");
      // (0 only at a table with racks: a seat carried over with nothing on the felt, its chips all racked or none left)
      if (stack !== null && (!Number.isSafeInteger(stack) || stack < (racks ? 0 : 1) || stack > 1000000000)) throw new Error("Invalid stack");
      if (index === -1) index = seats.indexOf(null);
      if (!Number.isInteger(index) || index < 0 || index >= SEATS || seats[index]) throw new Error("No free seat");
      // A sealed table's checkpoint keeps no seat states, so there everyone plays the next hand.
      const state = bot || sealed ? "playing" : entry(plan);
      // Chips a player brings (`stack`) are their own and never cut. A table with racks (practice, and the hosted ones)
      // makes room for at least a buy-in of them and puts what still does not fit on the player's own rack, off the felt;
      // any other makes room for them all, or refuses the join with the table unchanged but for computer opponents
      // cashed out. Room is made only between hands: a seat taken mid-hand moves no chip in play.
      const between = !playing();
      let felt, rack = 0;
      if (stack === null) { if (between) makeRoom(BUY_IN); felt = Math.min(BUY_IN, room()); }
      else if (racks) { if (between) makeRoom(Math.min(stack, BUY_IN)); felt = Math.min(stack, room()); rack = stack - felt; }
      else { if (between) makeRoom(stack); if (stack > room()) throw new Error("No room at this table for your chips"); felt = stack; }
      seats[index] = seatOf(id, String(name).slice(0, 32), !!bot, felt, state, plan);
      // (a hand called off gives this seat back its own chips, never the last player's here)
      if (before && playing()) before[index] = null;
      seats[index].rack = rack + racked; seats[index].style = chipStyle(style, id, seats[index].name);
      log(`${seats[index].name} takes seat ${index + 1}`); return index;
    };
    const leave = id => {
      const i = seats.findIndex(s => s && s.id === id);
      if (i < 0) return;
      if (playing() && seats[i].inHand) throw new Error("Stand between hands; your committed chips stay in this hand");
      log(`${seats[i].name} stands`); seats[i] = null;
    };
    // A player sitting out with nothing on the felt (a hosted table's newcomer, watching from their chair) gets `chips`, all
    // of them their own, and joins by `plan`, as one sitting down does: at any time, since it moves no chip in play.
    const buyIn = (id, chips, plan = "post") => {
      const i = seats.findIndex(s => s && s.id === id), s = seats[i];
      if (!s || !racks || s.state !== "sittingOut" || s.inHand && playing() || s.stack) throw new Error("No chips to bring");
      if (!PLANS.includes(plan)) throw new Error("Choose to post or wait for the big blind");
      if (!Number.isSafeInteger(chips) || chips < 1 || chips > 1000000000) throw new Error("Invalid stack");
      if (!playing()) makeRoom(Math.min(chips, BUY_IN));
      s.stack = Math.min(chips, room()); s.rack = chips - s.stack; s.plan = plan; s.owe = 0; s.timeouts = 0; s.sitNext = false;
      s.state = entry(plan);
      // (a hand called off after this gives the seat back what it has now, not what it had at the deal)
      if (before && playing()) before[i] = null;
      log(`${s.name} joins with ${s.stack}`);
    };
    // A waiting seat's choice: post the big blind and play the next hand, or wait for the big blind to reach it.
    const choose = (id, plan) => {
      const s = seats.find(s => s && s.id === id);
      if (!s) throw new Error("Take a seat first");
      if (!PLANS.includes(plan)) throw new Error("Choose to post or wait for the big blind");
      if (s.plan === plan) return;
      s.plan = plan;
      if (s.state === "postBB" || s.state === "waitBB") s.state = planned(s);
      version++;
    };
    // A hand over: a player who was still in it and whose cards stayed face down may show them (the snapshot then carries
    // them to everyone). Answers whether it did.
    const show = id => {
      const s = seats.find(s => s && s.id === id);
      if (!s || phase !== "showdown" || !result || !s.inHand || s.folded || s.shown || result.revealed) return false;
      s.shown = true; version++; log(`${s.name} shows`);
      return true;
    };
    // Back from sitting out: into the hand still in play if the seat is in it; owing a blind the blinds passed it by, to
    // post it; a seat that has played here and missed none (back before the blinds came round to it, as between hands)
    // straight back in, posting nothing; a seat yet to play a hand by its plan.
    const back = id => {
      const s = seats.find(s => s && s.id === id);
      if (!s || s.state !== "sittingOut") return;
      s.timeouts = 0; s.sitNext = false; s.state = playing() && s.inHand && !s.folded ? "playing" : s.owe ? "postBB" : s.hands ? "playing" : planned(s);
      log(`${s.name} is back`);
    };
    // Sitting out by choice: not dealt in from the next hand; a hand the seat is in plays on, its turns checked or folded
    // at once, as a seat sat out by its timeouts.
    // Sitting out: at once, or with `next` for a player still in the hand under way, from the next deal (asked again
    // before then, the wish is dropped), so the hand they are in plays on.
    const sitOut = (id, next = false) => {
      const s = seats.find(s => s && s.id === id);
      if (!s || s.bot || sealed || s.state === "sittingOut") return;
      // A wish to sit out next hand is dropped by asking again, whenever that comes (the hand over, or folded meanwhile).
      if (next && s.sitNext) { s.sitNext = false; version++; return; }
      if (next && playing() && s.inHand && !s.folded) { s.sitNext = true; version++; return; }
      s.state = "sittingOut"; log(`${s.name} sits out`);
      if (turn >= 0 && seats[turn] === s) stamp();
    };
    // A seated player's stacking style, changed at any time: it moves no chip the rules count.
    const restyle = (id, style) => {
      const s = seats.find(s => s && s.id === id);
      if (!s || !Number.isInteger(style) || style < 0 || style >= STYLES || s.style === style) return;
      s.style = style; version++;
    };
    // The blinds, one of BLINDS, changed between hands only, from the next hand on.
    const setBlinds = (sb, bb) => {
      if (playing()) throw new Error("Change the blinds between hands");
      if (!BLINDS.some(b => b[0] === sb && b[1] === bb)) throw new Error("Unknown blinds");
      if (small === sb && big === bb) return;
      small = sb; big = bb; log(`Blinds now ${small}/${big}`);
    };
    // A practice table's action clock, seconds (its host's choice, as a hosted table's); from the next turn.
    const setActTime = seconds => {
      if (!Number.isInteger(seconds) || seconds < 5 || seconds > 120) throw new Error("Unknown action clock");
      actTime = seconds;
    };
    // A hosted table's starting stack, one of STACKS: its limit becomes FELT_MAX where players bring their own chips, else
    // nine seats of it, never under TABLE_MAX nor what it holds now, so its players' starting chips fit on the felt.
    const setStack = stack => {
      if (!STACKS.includes(stack)) throw new Error("Unknown starting stack");
      limit = racks ? FELT_MAX : Math.max(TABLE_MAX, SEATS * stack, total());
    };
    // Up to `to` (BUY_IN, or a hosted table's starting stack, one of STACKS).
    const refill = (id, to = BUY_IN) => {
      if (playing()) throw new Error("Refill between hands");
      if (to !== BUY_IN && !STACKS.includes(to)) throw new Error("Unknown starting stack");
      const s = seats.find(s => s && s.id === id);
      if (!s || s.stack >= to) return;
      makeRoom(to - s.stack);
      const add = Math.min(to - s.stack, room());
      if (add <= 0) return;
      // Their own racked chips first (the sealed table has no racks), then free ones.
      const own = sealed ? 0 : Math.min(add, s.rack);
      if (own) s.rack -= own;
      s.stack += add; log(`${s.name} refills ${own === add ? "from their rack" : "free play chips"}`);
    };
    const start = () => {
      if (playing()) throw new Error("A hand is already running");
      for (const s of seats) if (s && s.sitNext) { s.sitNext = false; s.state = "sittingOut"; log(`${s.name} sits out`); }
      if (seats.filter(s => s && s.stack > 0 && s.state !== "sittingOut").length < 2) throw new Error("At least two funded players are needed");
      const fresh = sealed ? Array.from({ length: 52 }, (_, i) => i) : shuffledDeck(); // Fail before mutating any hand or balance.
      before = seats.map(s => s?.stack ?? null); beforeDealer = dealer; known = new Map();
      deck = fresh; cursor = 0; board = []; sequence = []; result = null; lastPot = 0; gone = []; hand++; phase = "preflop"; turnedEarly = false;
      currentBet = big; lastRaise = big;
      for (const s of seats) if (s) {
        s.cards = []; s.inHand = false; s.folded = false; s.shown = false; s.roundBet = s.totalBet = s.dead = 0; s.acted = false; s.lastActedBet = 0; s.lastAction = "";
        if (s.state === "waiting") s.state = planned(s);
      }
      // Fewer than two playing: the game is starting again, and everyone waiting plays with no post.
      // (a new game asked for starts level too: nobody owes a post, everyone waiting plays)
      const askedNew = freshGame; freshGame = false;
      const restart = playingFunded() < 2 || askedNew;
      if (restart) for (const s of seats) if (s && s.stack > 0 && (s.state === "postBB" || s.state === "waitBB")) { s.state = "playing"; s.owe = 0; }
      const regular = s => s.state === "playing" && s.stack > 0;
      draw = null;
      // At a table made with `draw` (the practice tables and the hosted ones), a game starting (its first hand, or again
      // after fewer than two played) draws for the button: a card face up to each player from a deck of its own, from
      // seat 0 round, and the highest takes it. Elsewhere (and at a sealed table, whose host deals blind) the button
      // moves on as ever.
      if (drawButton && !sealed && (dealer < 0 || restart)) {
        const cards = shuffledDeck();
        draw = new Array(SEATS).fill(-1);
        let best = -1;
        for (let i = 0, k = 0; i < SEATS; i++) if (seats[i] && regular(seats[i])) { draw[i] = cards[k++]; sequence.push(PLAY.DRAW, i, 0); if (best < 0 || drawValue(draw[i]) > drawValue(draw[best])) best = i; }
        sequence.push(PLAY.DRAWN, best, 0);
        log(`${seats[best].name} draws ${cardName(draw[best])} for the button`);
        dealer = (best + SEATS - 1) % SEATS;
      }
      dealer = next(dealer, regular);
      // A seat posting in plays this hand wherever it sits.
      for (const s of seats) if (s) s.inHand = regular(s) || s.state === "postBB" && s.stack > 0;
      let count = contenders().length;
      // Positions as at three or more; a seat waiting for the big blind is dealt in on the hand its seat is the big blind.
      let sb = next(dealer, s => s.inHand), bb = next(sb, s => s.inHand || s.state === "waitBB" && s.stack > 0);
      if (!seats[bb].inHand) { seats[bb].inHand = true; count++; }
      if (count === 2) { sb = dealer; bb = next(dealer, s => s.inHand); }
      // The blinds passing over a person sitting out: the small blind's if it sits before the small blind, the big's if
      // between the blinds.
      for (let i = (dealer + 1) % SEATS, owing = sb === dealer ? 2 : 1; i !== bb; i = (i + 1) % SEATS) {
        if (i === sb) { owing = 2; continue; }
        const s = seats[i];
        if (s && !s.bot && s.state === "sittingOut" && s.stack > 0 && !(s.owe & owing)) { s.owe |= owing; log(`${s.name} misses the ${owing === 1 ? "small" : "big"} blind`); }
      }
      let at = dealer;
      for (let round = 0; round < 2; round++) for (let n = 0; n < count; n++) { at = next(at, s => s.inHand); seats[at].cards.push(deck[cursor++]); sequence.push(PLAY.HOLE, at, round); }
      pay(seats[sb], small); pay(seats[bb], big);
      smallBlind = sb; bigBlind = bb; seats[sb].lastAction = "Small blind"; seats[bb].lastAction = "Big blind";
      log(`Hand ${hand} · blinds ${small}/${big}`);
      // A seat posting in out of the blinds posts a live big blind: it has the option when the action comes round.
      // One back from sitting out posts what it missed: the big blind live (unless it is a blind this hand), the small dead.
      seats.forEach((s, i) => {
        if (!s || !s.inHand || s.state !== "postBB") return;
        if (i !== sb && i !== bb && (!s.owe || s.owe & 2)) { pay(s, big); s.lastAction = "Big blind"; log(`${s.name} posts the big blind`); }
        // A stack no bigger than the small blind posts it live, all in: dead money alone could never win a pot.
        if (s.owe & 1 && i !== sb && !s.roundBet && s.stack <= small) { pay(s, s.stack); s.lastAction = "All in"; log(`${s.name} posts ${s.roundBet} all in for the missed small blind`); }
        else if (s.owe & 1 && i !== sb) {
          const dead = Math.min(s.stack, small); s.stack -= dead; s.totalBet += dead; s.dead = dead;
          if (i !== bb && !(s.owe & 2)) s.lastAction = "Missed blind";
          log(`${s.name} posts ${dead} dead for the missed small blind`);
        }
      });
      for (const s of seats) if (s && s.inHand) s.owe = 0;
      for (const s of seats) if (s && s.inHand) {
        s.state = "playing"; s.hands++;
        if (s.hands % REFILL_HANDS === 0) s.bank = Math.min(BANK_MAX, s.bank + BANK_REFILL);
      }
      advance(bb);
    };
    const legal = id => {
      const s = seats[turn];
      if (!playing() || !s || s.id !== id) return null;
      const call = Math.min(s.stack, Math.max(0, currentBet - s.roundBet)), max = s.roundBet + s.stack;
      const rights = !s.acted || currentBet - s.lastActedBet >= lastRaise;
      const canRaise = rights && max > currentBet && contenders().some(o => o !== s && o.stack > 0);
      const step = unitOf(small);
      return { call, check: call === 0, canRaise, min: Math.ceil((currentBet + lastRaise) / step) * step, max, step };
    };
    const play = (id, action, amount, timedOut) => {
      const l = legal(id); if (!l) throw new Error("Wait for your turn");
      const s = seats[turn], from = turn;
      if (action !== "fold" && action !== "check" && action !== "call" && action !== "raise") throw new Error("Unknown action");
      if (action === "check" && l.call) throw new Error("You must call or fold");
      if (action === "raise" && (!l.canRaise || !Number.isSafeInteger(amount) || amount <= currentBet || amount > l.max || amount < l.min && amount !== l.max || amount !== l.max && amount % l.step)) throw new Error("Invalid raise; use the minimum or your all-in amount");
      if (clockOn && !timedOut) { if (now > actEnd) s.bank = Math.max(0, bankLeft - (now - actEnd)); s.timeouts = 0; }
      if (action === "fold") { s.folded = true; s.lastAction = "Fold"; sequence.push(PLAY.FOLD, from, 0); log(`${s.name} folds`); }
      else if (action === "check" || action === "call") {
        pay(s, l.call); s.lastAction = s.stack === 0 ? "All in" : l.call ? "Call" : "Check"; log(`${s.name} ${l.call ? `calls ${l.call}` : "checks"}`);
      } else if (action === "raise") {
        const size = amount - currentBet, opening = currentBet === 0;
        pay(s, amount - s.roundBet); currentBet = amount;
        if (size >= lastRaise) lastRaise = size;
        s.lastAction = s.stack === 0 ? "All in" : opening ? "Bet" : "Raise";
        log(`${s.name} raises to ${amount}${s.stack === 0 ? " · all in" : ""}`);
      }
      s.acted = true; s.lastActedBet = currentBet; advance(from);
    };
    const act = (id, action, amount) => play(id, action, amount, false);
    // A seat up from the table mid-hand, its turn or not (a computer opponent picked up): its hand folds, its stack goes
    // with it and its chair is free at once, while its bets stay in the pot. The turn under way stays where it is, unless it
    // was that seat's or betting is now over. False between hands, when `leave` does it.
    const quit = id => {
      const i = seats.findIndex(s => s && s.id === id), s = seats[i];
      if (!playing() || sealed || !s) return false;
      const live = s.inHand && !s.folded;
      if (s.totalBet) gone.push({ totalBet: s.totalBet, dead: s.dead || 0, inHand: false, folded: true, gone: true, cards: [] });
      if (live) sequence.push(PLAY.FOLD, i, 0);
      seats[i] = null; log(live ? `${s.name} folds and leaves` : `${s.name} leaves`);
      if (live && (i === turn || contenders().filter(o => o.stack > 0).length < 2)) advance(i);
      return true;
    };
    // The table clock moves on to `t`; a turn past its time bank checks or folds. Returns whether the table changed.
    // The turn's clock stamped again from now: a practice table's first turn, once the dealer has the hole cards down,
    // so the first player's time starts when they can see their cards. False with no clock or no turn.
    // Only before anyone has acted on the street: a turn already begun keeps the time it was given.
    // (`t`, the table's time now: a deal that held the clock back, ticked by nobody, is not charged to the turn)
    const restamp = (t = now) => { if (typeof t === "number" && t > now) now = t; if (!clockOn || turn < 0 || !playing() || seats.some(s => s && s.inHand && s.acted)) return false; stamp(); version++; return true; };
    const tick = t => {
      if (typeof t !== "number" || !(t >= now)) throw new RangeError("Table time must be a number that never goes back");
      now = t;
      if (!clockOn || !playing() || turn < 0 || now < bankEnd) return false;
      const s = seats[turn], l = legal(s.id);
      if (s.state !== "sittingOut") {
        s.bank = 0; log(`${s.name}'s time runs out`);
        if (++s.timeouts >= TIMEOUTS_OUT) { s.state = "sittingOut"; log(`${s.name} sits out`); }
      }
      play(s.id, l.check ? "check" : "fold", undefined, true);
      return true;
    };
    const snapshot = (viewer = null) => ({
      phase, turn, dealer, smallBlind, bigBlind, blinds: [small, big], currentBet, hand, version, pot: pot(), lastPot, board: sealed ? board.map(c => known.get(c) ?? null) : board.slice(), history: history.slice(), sequence: sequence.slice(), draw: draw ? draw.slice() : null,
      result: result ? { revealed: result.revealed, names: result.names.slice(), awards: result.awards.slice(), pots: result.pots.map(p => ({ ...p, winners: p.winners.slice() })) } : null,
      clock: clockOn && playing() && turn >= 0 ? actTime === ACT_TIME ? { seat: turn, actEnd, bankEnd, bankLeft } : { seat: turn, actEnd, bankEnd, bankLeft, span: actTime } : null,
      seats: seats.map(s => s ? { id: s.id, name: s.name, bot: s.bot, style: s.style, stack: s.stack, inHand: s.inHand, folded: s.folded, roundBet: s.roundBet, totalBet: s.totalBet, dead: s.dead || 0, lastAction: s.lastAction, state: s.state, plan: s.plan, sitNext: !!s.sitNext, owe: s.owe || 0,
        ...(racks ? { rack: s.rack } : null), shown: !!s.shown, cards: s.id === viewer || phase === "showdown" && (result?.revealed && s.inHand && !s.folded || s.shown) ? s.cards.map(c => sealed ? known.get(c) ?? null : c) : s.cards.map(() => null) } : null),
      legal: legal(viewer)
    });
    // The hand under way called off: every stack as it was dealt, the button back where it was (a sealed table's dealer
    // refunds a hand it cannot finish; a hosted table ends its computer opponents' hand for the first person to sit).
    const abort = () => {
      if (!playing() || !before) throw new Error("No hand to refund");
      seats.forEach((s, i) => { if (s) { s.stack = before[i] ?? s.stack; s.roundBet = s.totalBet = s.dead = 0; s.cards = []; s.inHand = false; s.folded = false; s.lastAction = ""; if (s.state === "waiting") s.state = planned(s); } });
      gone = []; dealer = beforeDealer; phase = "waiting"; turn = -1; deck = []; sequence.push(PLAY.CANCEL, 0, 0); board = []; known.clear(); result = null; lastPot = 0; smallBlind = bigBlind = -1; log("Hand canceled · all play chips refunded");
    };
    // Between hands, a seat's felt set to exactly `to` (a hosted table's starting stack, so everyone starts level): a
    // computer opponent's chips are simply `to`; a person's past `to` go onto their own rack (never taken), and short of
    // it come from their rack first, then free, as a refill does.
    const rebuy = (id, to) => {
      if (playing()) throw new Error("Rebuy between hands");
      if (!Number.isSafeInteger(to) || to < 1) throw new Error("Invalid stack");
      const s = seats.find(x => x && x.id === id);
      if (!s || s.stack === to) return;
      if (s.bot) { s.stack = to; log(`${s.name} starts with ${to}`); return; }
      if (s.stack > to) { if (racks) s.rack += s.stack - to; s.stack = to; }
      else { makeRoom(to - s.stack); const add = Math.min(to - s.stack, room()), own = sealed ? 0 : Math.min(add, s.rack); s.rack -= own; s.stack += add; }
      log(`${s.name} starts with ${s.stack}`);
    };
    // Between hands, a seat given `chips` of its player's own and brought up toward `to` on the felt, from its rack; what is
    // over stays racked.
    const topUp = (id, chips, to) => {
      if (playing()) throw new Error("Top up between hands");
      const s = seats.find(x => x && x.id === id);
      if (!s || !racks || !Number.isSafeInteger(chips) || chips < 0) throw new Error("Invalid stack");
      s.rack += chips;
      if (s.stack >= to || !s.rack) return;
      makeRoom(Math.min(to - s.stack, s.rack));
      const add = Math.min(to - s.stack, s.rack, room());
      if (add <= 0) return;
      s.rack -= add; s.stack += add; log(`${s.name} tops up to ${s.stack}`);
    };
    const newGame = () => { freshGame = true; };
    const api = { join, leave, buyIn, topUp, choose, back, show, newGame, sitOut, refill, rebuy, abort, restyle, setBlinds, setStack, setActTime, start, act, quit, tick, restamp, snapshot, get version() { return version; }, get playing() { return playing(); } };
    // The whole table, deck and position in it included, for a hosted table's own storage (worker/src/games/poker.js), so
    // a restarted server object carries on with the same hand; `load` puts one back. Never sent to a page.
    if (!sealed) Object.assign(api, {
      dump: () => JSON.parse(JSON.stringify({ seats, deck, cursor, board, phase, turn, dealer, currentBet, lastRaise, hand, version, lastPot, result, history, smallBlind, bigBlind, sequence, draw, small, big, limit, gone })),
      load: d => {
        const c = JSON.parse(JSON.stringify(d));
        for (let i = 0; i < SEATS; i++) seats[i] = c.seats[i] || null;
        ({ deck, cursor, board, phase, turn, dealer, currentBet, lastRaise, hand, version, lastPot, result, history, smallBlind, bigBlind } = c);
        sequence = Array.isArray(c.sequence) ? c.sequence : [];
        gone = Array.isArray(c.gone) ? c.gone : [];
        draw = Array.isArray(c.draw) && c.draw.length === SEATS ? c.draw : null;
        // A record from before a table had its own blinds plays SMALL/BIG.
        const b = BLINDS.find(x => x[0] === c.small && x[1] === c.big) || BLINDS[0];
        small = b[0]; big = b[1];
        limit = Number.isSafeInteger(c.limit) && c.limit >= TABLE_MAX && c.limit <= FELT_MAX ? c.limit : TABLE_MAX;
      }
    });
    if (sealed) Object.assign(api, {
      checkpoint: () => ({ seats: seats.map(s => s && ({ id: s.id, name: s.name, style: s.style, stack: s.stack })), dealer, hand, version }),
      plan: () => ({ holes: seats.map(s => s?.inHand ? { id: s.id, positions: s.cards.slice(), folded: s.folded } : null), board: board.slice(), reveal: phase === "reveal" }),
      open: entries => {
        const allowed = new Set(board); if (phase === "reveal") for (const s of contenders()) for (const c of s.cards) allowed.add(c);
        const copy = new Map(known);
        for (const entry of entries) {
          if (!Array.isArray(entry) || entry.length !== 2) throw new Error("Invalid opening");
          const [position, card] = entry;
          if (!allowed.has(position) || !Number.isInteger(card) || card < 0 || card > 51 || copy.has(position) && copy.get(position) !== card) throw new Error("Unauthorized card opening");
          copy.set(position, card);
        }
        if (new Set(copy.values()).size !== copy.size) throw new Error("Duplicate card opening");
        known = copy; version++;
      },
      resolve: () => { if (phase !== "reveal") throw new Error("Not at showdown"); finish(); }
    });
    return api;
  };
  // Bot receives precisely the same filtered view as a human, never the table's deck. `botDecide` makes the decision
  // ({ action, amount }, or null off turn) without acting, so a page can take its time over it (nothing at the table
  // moves while it is the bot's turn); `botAction` decides and acts at once.
  //
  // Preflop a bot scores its two cards by the Chen formula and plays them by thresholds its position (players still to
  // act before the button) and the price of a call move. Postflop it estimates its equity against the live opponents by
  // ROLLOUTS random deals of their cards and the rest of the board, and compares it with the pot odds. Bets are half to
  // three quarters of the pot, never under the legal minimum. Each bot has a style hashed from its id (`styleOf`): how
  // loose it plays, how aggressive it is and how much it bluffs, so a table holds rocks, stations, maniacs and bluffers.
  // Bluffs (light three-bets, semi-bluffs with draws, bets and river raises with nothing) come less often the more
  // opponents are left to call them; a steal is an open from the last three seats alone, with only the blinds behind.
  // `randomInt` is the only source of chance: it seeds the rollouts' own generator once a decision.
  const ROLLOUTS = 300;
  const RC = new Uint8Array(15), SM = new Uint16Array(4), SC = new Uint8Array(4);
  const SEVEN = new Uint8Array(7), OTHER = new Uint8Array(7), LEFT = new Uint8Array(52), OPP = new Uint8Array(16), RUN = new Uint8Array(5);
  // The highest straight in a mask of ranks (bit r for rank r), 0 when none; the wheel is 5.
  const straightHigh = m => {
    for (let h = 14; h >= 5; h--) { const run = 0x1f << (h - 4); if ((m & run) === run) return h; }
    return (m & 0x403c) === 0x403c ? 5 : 0;
  };
  // The `take` highest ranks of `mask` as score digits after `score`, padded to `digits` more, so every hand has five.
  const kick = (score, mask, take, digits) => {
    for (let r = 14; r >= 2 && take; r--) if (mask & 1 << r) { score = score * 16 + r; take--; digits--; }
    for (; digits > 0; digits--) score *= 16;
    return score;
  };
  // The best five of five to seven cards as one comparable number, allocating nothing: the rollouts' evaluator. It
  // orders hands as `evaluate` does (category, then the deciding ranks), a unit check holds the two to each other.
  const strength = (cards, n = cards.length) => {
    RC.fill(0); SM.fill(0); SC.fill(0);
    let all = 0, flush = 0;
    for (let i = 0; i < n; i++) { const c = cards[i], r = c % 13 + 2, s = (c / 13) | 0; RC[r]++; SM[s] |= 1 << r; SC[s]++; all |= 1 << r; }
    for (let s = 0; s < 4; s++) if (SC[s] >= 5) { const sf = straightHigh(SM[s]); if (sf) return kick(8 * 16 + sf, 0, 0, 4); flush = SM[s]; }
    let quad = 0, trip = 0, p1 = 0, p2 = 0;
    for (let r = 14; r >= 2; r--) {
      const k = RC[r];
      if (k === 4) quad = r;
      else if (k === 3) { if (!trip) trip = r; else if (!p1) p1 = r; }
      else if (k === 2) { if (!p1) p1 = r; else if (!p2) p2 = r; }
    }
    if (quad) return kick(7 * 16 + quad, all & ~(1 << quad), 1, 4);
    if (trip && p1) return kick((6 * 16 + trip) * 16 + p1, 0, 0, 3);
    if (flush) return kick(5, flush, 5, 5);
    const st = straightHigh(all);
    if (st) return kick(4 * 16 + st, 0, 0, 4);
    if (trip) return kick(3 * 16 + trip, all & ~(1 << trip), 2, 4);
    if (p2) return kick((2 * 16 + p1) * 16 + p2, all & ~(1 << p1) & ~(1 << p2), 1, 3);
    if (p1) return kick(16 + p1, all & ~(1 << p1), 3, 4);
    return kick(0, all, 5, 5);
  };
  // The Chen formula's score for two hole cards, -1 (7-2 offsuit) to 20 (aces).
  const chen = (a, b) => {
    const hi = Math.max(rank(a), rank(b)), lo = Math.min(rank(a), rank(b)), gap = hi - lo - 1;
    const top = hi === 14 ? 10 : hi === 13 ? 8 : hi === 12 ? 7 : hi === 11 ? 6 : hi / 2;
    if (gap < 0) return Math.max(5, top * 2);
    let score = top + (suit(a) === suit(b) ? 2 : 0) - (gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5);
    if (gap <= 1 && hi < 12) score++;
    return Math.ceil(score);
  };
  // The share of the pot two hole cards win against `opponents` random hands, the board `board` dealt so far, by
  // `rollouts` deals (a win counts 1, a split its share). Cards are drawn by a xorshift seeded once from `randomInt`.
  // `beaten` keeps the last call's share of deals some opponent won outright.
  let beaten = 0;
  const equity = (hole, board, opponents, rollouts = ROLLOUTS) => {
    opponents = Math.max(1, Math.min(SEATS - 1, opponents));
    let left = 0;
    for (let c = 0; c < 52; c++) if (c !== hole[0] && c !== hole[1] && board.indexOf(c) < 0) LEFT[left++] = c;
    const known = board.length, need = 5 - known, draws = need + 2 * opponents;
    let x = randomInt(0x100000000) | 1, won = 0, lost = 0;
    SEVEN[0] = hole[0]; SEVEN[1] = hole[1];
    for (let i = 0; i < known; i++) SEVEN[2 + i] = OTHER[2 + i] = board[i];
    for (let n = 0; n < rollouts; n++) {
      for (let i = 0; i < draws; i++) {
        x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
        const j = i + (x >>> 0) % (left - i), c = LEFT[j]; LEFT[j] = LEFT[i]; LEFT[i] = c;
        if (i < need) RUN[i] = c; else OPP[i - need] = c;
      }
      for (let i = 0; i < need; i++) SEVEN[2 + known + i] = OTHER[2 + known + i] = RUN[i];
      const mine = strength(SEVEN, 7);
      let best = 0, ties = 0;
      for (let o = 0; o < opponents; o++) {
        OTHER[0] = OPP[2 * o]; OTHER[1] = OPP[2 * o + 1];
        const theirs = strength(OTHER, 7);
        if (theirs > best) { best = theirs; if (best > mine) break; ties = 0; }
        if (theirs === mine) ties++;
      }
      if (best < mine) won++; else if (best === mine) won += 1 / (ties + 1); else lost++;
    }
    beaten = lost / rollouts;
    return won / rollouts;
  };
  // A bot's style, each -1 to 1, hashed from its id: `loose` widens the hands it plays and calls with (-1 a rock that
  // plays a few premium hands, 1 a station that sees most flops), `aggr` raises more and bets thinner hands for value,
  // and `bluff` how often it bets and raises with a draw or nothing. The hash goes through a finalizer, so seats whose
  // ids differ only in their last character (`bot-<table>-<seat>`) still get unrelated styles.
  const styleOf = id => {
    let h = 0x811c9dc5;
    const text = String(id);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    h >>>= 0;
    return { loose: (h & 0xff) / 127.5 - 1, aggr: (h >>> 8 & 0xff) / 127.5 - 1, bluff: (h >>> 16 & 0xff) / 127.5 - 1 };
  };
  // A raise to `frac` of the pot over the call, rounded to the small blind and the table's step, inside the legal range; one that would leave
  // less than a third of the stack behind goes all in.
  const sized = (s, l, own, frac) => {
    const unit = s.blinds ? s.blinds[0] : SMALL, to = s.currentBet + Math.round(frac * (s.pot + l.call) / unit) * unit;
    // (on the table's step, as every raise must be: a bet to meet off it, from an odd all in, would leave one off it too)
    const step = l.step || 1, amount = Math.ceil(Math.max(l.min, to) / step) * step;
    if (amount >= l.max || l.max - amount < (l.max - own.roundBet) / 3) return { action: "raise", amount: l.max };
    return { action: "raise", amount };
  };
  const botDecide = (table, id) => {
    const s = table.snapshot(id), l = s.legal; if (!l) return null;
    const own = s.seats[s.turn], style = styleOf(id), roll = randomInt(1000) / 1000;
    const passive = { action: l.check ? "check" : "call", amount: undefined }, fold = { action: "fold", amount: undefined };
    const raise = l.canRaise;
    let live = 0, behind = 0;
    for (let k = 1; k < SEATS; k++) {
      const i = (s.turn + k) % SEATS, p = s.seats[i];
      if (!p || !p.inHand || p.folded) continue;
      live++;
      // Players still to act after this seat before the button, the button included.
      if (s.turn !== s.dealer && (i - s.turn + SEATS) % SEATS <= (s.dealer - s.turn + SEATS) % SEATS) behind++;
    }
    const price = l.call / (s.pot + l.call);
    // How readily it bluffs, 0 (an honest bot, `bluff` under -0.7) to 2.4, and less the more opponents are left to call.
    const nerve = Math.max(0, 1 + style.bluff * 1.4), fewer = live === 1 ? 1 : live === 2 ? 0.5 : 0.25;
    if (s.board.length < 3) {
      const score = chen(own.cards[0], own.cards[1]);
      // Opening needs 10 with five or more still to act, 6 on the button, three points either way by looseness;
      // calling a raise needs more as it grows.
      const open = 6 + Math.min(behind, 5) * 0.8 + (live > 4 ? 0.5 : 0) - style.loose * 3;
      const bb = s.blinds ? s.blinds[1] : BIG, raised = s.currentBet > bb;
      const need = raised ? 7 + Math.log2(1 + l.call / bb) - style.loose * 3 : open - 1.5;
      if (raise && score >= need + (raised ? 4 : 1) - style.aggr && roll > 0.1 - style.aggr * 0.08) return sized(s, l, own, raised ? 0.9 : 0.75);
      // A steal from late position, wider for a bluffer.
      if (raise && !raised && score >= open - 2 - style.bluff && behind <= 2 && roll < (0.15 + style.aggr * 0.1) * nerve) return sized(s, l, own, 0.75);
      // A light three-bet: a hand just short of calling (a suited ace, connectors) reraises now and then.
      if (raise && raised && score >= need - 4 && score < need && roll < 0.04 * nerve * fewer) return sized(s, l, own, 0.9);
      if (l.check || score >= need || price < 0.12 + style.loose * 0.06 && score >= need - 3) return passive;
      return fold;
    }
    // A bettor holds better than random cards, more so the bigger the bet: equity against random hands comes down by up
    // to a quarter for a pot-sized bet, less for a loose bot (it calls anyway) and more for a tight one. It never comes
    // down by more than the share of deals the bot lost, so a hand nothing beats (a royal flush on the board) still calls.
    const facing = l.call ? Math.min(1, l.call / Math.max(1, s.pot - l.call)) : 0;
    const raw = equity(own.cards, s.board, live), e = raw - Math.min(beaten, facing * 0.25 * (1 - style.loose * 0.5));
    const river = s.board.length === 5, bold = style.aggr * 0.08, light = style.loose * 0.06, sure = e > 0.85 ? 0.12 : 0;
    if (l.call) {
      if (raise && e > 0.72 - bold && roll < 0.65 + bold + sure) return sized(s, l, own, 0.75);
      // A hand nothing beat in the rollouts calls whenever its split pays the price, whatever the style's margin.
      if (e >= price + 0.03 - light || !beaten && raw >= price) return passive;
      // A semi-bluff raise with a draw, or a river raise with nothing from a real bluffer.
      if (raise && !river && e > 0.3 && roll < 0.1 * nerve * fewer) return sized(s, l, own, 0.6);
      if (raise && river && roll < 0.05 * Math.max(0, style.bluff) * fewer) return sized(s, l, own, 0.75);
      // A loose bot floats a bet it is not quite priced into, to take the pot away later.
      if (!river && e > price - 0.1 && roll < 0.15 * Math.max(0, style.loose)) return passive;
      return fold;
    }
    if (raise && e > 0.62 - bold && roll < 0.85 + bold + sure) return sized(s, l, own, e > 0.8 ? 0.75 : 0.5 + 0.25 * roll);
    if (raise && !river && e > 0.3 && e < 0.5 && roll < (0.2 + bold) * nerve * fewer) return sized(s, l, own, 0.5);
    // A pure bluff, bigger on the river to fold out the hands that beat it.
    if (raise && e < 0.3 && roll < (river ? 0.14 : 0.08) * nerve * fewer) return sized(s, l, own, river ? 0.75 : 0.5);
    return passive;
  };
  const botAction = (table, id) => { const d = botDecide(table, id); if (d) table.act(id, d.action, d.amount); };
  BL.pokerRules = { TABLES, SEATS, PLAY, DEAL, drawValue, BUY_IN, TABLE_MAX, FELT_MAX, SMALL, BIG, BLINDS, STACKS, PACES, buyRange, unitOf, chipOf, snapBet, STYLES, STYLE_STACKS, chipStyle, ACT_TIME, BANK_MAX, BANK_REFILL, REFILL_HANDS, TIMEOUTS_OUT, randomInt, shuffledDeck, evaluate, settle, won,
    create: ({ racks = false, draw = false } = {}) => create(false, null, racks, draw), createSealed: initial => create(true, initial), botDecide, botAction, botStyle: styleOf, cardName, chen, equity, strength };
})();
