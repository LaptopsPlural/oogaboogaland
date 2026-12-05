// The same blackjack table in practice and on the game host. Only dump() includes the shoe and hole card.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window, BL = scope.BL;
  const TABLES = 7, SEATS = 7, BUY = BL.pokerRules.BUY_IN;
  // What a table's host chooses from, poker's own choices where the two games share one. Every minimum and maximum is
  // even, so a blackjack's 3:2 is always whole chips. `PACES`: seconds from a round's result to the next deal, at most.
  const MINS = Object.freeze([10, 20, 50, 100]), MAXS = Object.freeze([100, 500, 1000, 5000]), STACKS = BL.pokerRules.STACKS;
  const ACTS = Object.freeze([10, 15, 20, 30, 45]), PACES = Object.freeze([15, 20, 30]), BOTS_MAX = SEATS - 2;
  const DEFAULTS = Object.freeze({ min: 10, max: 1000, stack: BUY, act: 30, pace: 15 });
  const validSetup = r => !!r && MINS.includes(r.min) && MAXS.includes(r.max) && STACKS.includes(r.stack) &&
    ACTS.includes(r.act) && PACES.includes(r.pace) && Number.isInteger(r.bots) && r.bots >= 0 && r.bots <= BOTS_MAX;
  // Where computer players sit, in the order they arrive.
  const BOT_SEATS = Object.freeze([1, 5, 3, 0, 6, 2, 4]);
  // A round's result stands this long before betting opens; with every bet down the deal comes this soon after.
  const RESULT_MS = 5000, DEAL_MS = 4000;
  // Seat numbers run along an open semicircle. The two ends are separated by the dealer.
  const fits = (seats, j, friend = 0, pair = false) => {
    if (!Number.isInteger(j) || j < 0 || j >= seats.length || seats[j]) return false;
    const left = seats[j-1], right = seats[j+1];
    return (!friend || left?.person === friend || right?.person === friend) &&
      (!pair || j > 0 && !left || j+1 < seats.length && !right);
  };
  const SIGNAL_MS = 740;
  const value = card => card % 13 === 12 ? 11 : Math.min(10, card % 13 + 2);
  const score = cards => {
    let total = 0, aces = 0;
    for (const card of cards) { const n = value(card); total += n; if (n === 11) aces++; }
    while (total > 21 && aces) { total -= 10; aces--; }
    return total;
  };
  // A soft hand can count one ace as either 1 or 11 without busting.
  const totalLabel = cards => {
    const total = score(cards);
    const low = cards.reduce((sum, c) => sum + (value(c) === 11 ? 1 : value(c)), 0);
    return low < total && total < 21 ? low + " / " + total : String(total);
  };
  const shoe = () => {
    const cards = Array.from({ length: 312 }, (_, i) => i % 52);
    for (let i = cards.length - 1; i > 0; i--) {
      const j = BL.pokerRules.randomInt(i + 1);
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  };
  const hand = bet => ({ cards: [], bet, done: false, outcome: "", paid: 0 });
  const create = () => {
    let s = { seats: Array(SEATS).fill(null), dealer: [], deck: [], phase: "bets", round: 0, version: 0, turn: -1, part: 0, due: 0, called: false, rules: { ...DEFAULTS } };
    const touch = () => { s.version++; return true; };
    const join = (index, name, bot, stack) => {
      if (!Number.isInteger(index) || index < 0 || index >= SEATS || s.seats[index] || !Number.isSafeInteger(stack) || stack < 0) return false;
      s.seats[index] = { name, bot, stack, wager: 0, hands: [] };
      return touch();
    };
    const occupied = p => p && (p.wager || (s.phase === "players" || s.phase === "dealer") && p.hands.length);
    const leave = index => {
      if (!s.seats[index] || occupied(s.seats[index])) return false;
      s.seats[index] = null; return touch();
    };
    // The table's rules, changed only while nobody has chips down.
    const setRules = r => {
      if (s.phase !== "bets" || s.seats.some(p => p?.wager)) return false;
      const { min, max, stack, act, pace } = r;
      s.rules = { min, max, stack, act, pace };
      for (const p of s.seats) if (p?.bot) p.stack = stack;
      return touch();
    };
    // Computer players up to `n`, whoever is between hands making way; one chair stays open for a person.
    const setBots = (n, name) => {
      const bots = () => s.seats.filter(p => p?.bot).length;
      for (let k = SEATS - 1; k >= 0 && bots() > n; k--) if (s.seats[BOT_SEATS[k]]?.bot) leave(BOT_SEATS[k]);
      for (const i of BOT_SEATS) if (bots() < n && s.seats.filter(p => !p).length > 1) join(i, name(i), true, s.rules.stack);
      return bots();
    };
    const bet = (index, amount, now) => {
      const p = s.seats[index];
      if (!p || s.phase !== "bets" || !Number.isInteger(amount) || amount < s.rules.min || amount > s.rules.max || amount % 2 || p.stack + p.wager < amount) return false;
      if (!s.deck.length) s.deck = shoe();
      p.stack += p.wager - amount; p.wager = amount;
      // Everyone who can bet has: no reason to wait out the clock. A changed bet never puts the deal back.
      if (!s.called && s.seats.every(q => !q || q.bot || q.wager || q.stack < s.rules.min)) {
        s.called = true; s.due = Math.min(s.due || Infinity, now + DEAL_MS);
      } else if (!s.due) s.due = now + s.rules.pace * 1000;
      return touch();
    };
    const draw = cards => cards.push(s.deck.pop());
    const next = now => {
      for (let i = 0; i < SEATS; i++) {
        const p = s.seats[i];
        if (!p) continue;
        const k = p.hands.findIndex(h => !h.done);
        if (k >= 0) { s.turn = i; s.part = k; s.due = now + (p.bot ? 1050 : s.rules.act * 1000); return; }
      }
      s.phase = "dealer"; s.turn = -1; s.part = 0; s.due = now + 900;
    };
    const settle = now => {
      const dealer = score(s.dealer), dealerNatural = dealer === 21 && s.dealer.length === 2;
      for (const p of s.seats) if (p) for (const h of p.hands) {
        const n = score(h.cards), natural = p.hands.length === 1 && h.cards.length === 2 && n === 21;
        let pay = 0, outcome = "Lose";
        if (n > 21) outcome = "Bust";
        else if (natural && !dealerNatural) { pay = h.bet * 5 / 2; outcome = "Blackjack"; }
        else if (!dealerNatural && (dealer > 21 || n > dealer)) { pay = 2 * h.bet; outcome = "Win"; }
        else if (n === dealer && (!dealerNatural || natural)) { pay = h.bet; outcome = "Push"; }
        h.done = true; h.paid = pay; h.outcome = outcome; p.stack += pay;
      }
      s.phase = "result"; s.turn = -1; s.due = now + RESULT_MS;
    };
    const start = now => {
      // One shoe per round. Even seven split seats can never exhaust six decks in a round.
      s.dealer = []; s.signal = null; s.round++; s.phase = "players";
      for (const p of s.seats) if (p) { p.hands = p.wager ? [hand(p.wager)] : []; p.wager = 0; }
      for (let i = 0; i < 2; i++) {
        for (const p of s.seats) if (p && p.hands.length) draw(p.hands[0].cards);
        draw(s.dealer);
      }
      // Give the opening pitches and the last card's flight their time before the first decision clock.
      const timing = BL.pokerRules.DEAL, recipients = 1 + s.seats.filter(p => p?.hands.length).length;
      const landed = now + Math.ceil(1000 * (2 * recipients * (timing.TAKE + timing.BEAT_HOLE) + timing.FLY + 3 * timing.FLY_M));
      if (score(s.dealer) === 21) { settle(landed); return; }
      for (const p of s.seats) if (p && p.hands.length) p.hands[0].done = score(p.hands[0].cards) === 21;
      next(landed);
    };
    const legal = index => {
      if (s.phase !== "players" || s.turn !== index) return [];
      const p = s.seats[index], h = p.hands[s.part], actions = ["hit", "stand"];
      if (h.cards.length === 2 && p.stack >= h.bet) {
        actions.push("double");
        if (p.hands.length === 1 && value(h.cards[0]) === value(h.cards[1])) actions.push("split");
      }
      return actions;
    };
    const act = (index, action, now, signal = true) => {
      if (!legal(index).includes(action)) return false;
      const p = s.seats[index], h = p.hands[s.part];
      if (action === "split") {
        const second = hand(h.bet), aces = value(h.cards[0]) === 11;
        p.stack -= h.bet; second.cards.push(h.cards.pop()); p.hands.push(second);
        for (const branch of p.hands) { draw(branch.cards); branch.done = aces || score(branch.cards) >= 21; }
      } else if (action === "stand") h.done = true;
      else {
        if (action === "double") { p.stack -= h.bet; h.bet *= 2; }
        draw(h.cards); h.done = action === "double" || score(h.cards) >= 21;
      }
      if (signal && (action === "hit" || action === "stand")) {
        s.signal = { seq: s.version + 1, seat: index, action };
        now += SIGNAL_MS;
      }
      next(now); return touch();
    };
    const step = now => {
      if (!s.due || now < s.due) return false;
      if (s.phase === "bets") {
        // Betting closed with nothing down: the table waits for the next bet.
        if (!s.seats.some(p => p?.wager)) { s.due = 0; return touch(); }
        start(now);
      }
      else if (s.phase === "players") {
        const p = s.seats[s.turn], h = p.hands[s.part], n = score(h.cards);
        return act(s.turn, p.bot && n < 17 && (n < 12 || value(s.dealer[0]) >= 7) ? "hit" : "stand", now, p.bot);
      } else if (s.phase === "dealer") {
        const contests = s.seats.some(p => p && p.hands.some(h => score(h.cards) <= 21 && !(score(h.cards) === 21 && h.cards.length === 2 && p.hands.length === 1)));
        if (contests && score(s.dealer) < 17) { draw(s.dealer); s.due = now + 850; } else settle(now);
      } else {
        s.phase = "bets"; s.dealer = []; s.deck = []; s.called = false;
        s.due = s.seats.some(p => p && !p.bot) ? now + s.rules.pace * 1000 - RESULT_MS : 0;
        for (const p of s.seats) if (p) p.hands = [];
      }
      return touch();
    };
    const botsBet = now => {
      let changed = false;
      if (s.phase === "bets") s.seats.forEach((p, i) => {
        if (p && p.bot && !p.wager) { if (p.stack < s.rules.min) p.stack = s.rules.stack; changed = bet(i, s.rules.min, now) || changed; }
      });
      return changed;
    };
    const credit = (i, n) => {
      if (!s.seats[i] || !Number.isSafeInteger(n) || n < 0) return false;
      s.seats[i].stack += n; return touch();
    };
    const snapshot = () => ({ version: s.version, round: s.round, phase: s.phase, turn: s.turn, part: s.part, due: s.due, rules: { ...s.rules },
      signal: s.signal ? { ...s.signal } : null,
      dealer: s.phase === "players" ? [s.dealer[0], null] : s.dealer.slice(),
      seats: s.seats.map(p => p && { ...p, hands: p.hands.map(h => ({ ...h, cards: h.cards.slice() })) }),
      actions: s.turn < 0 ? [] : legal(s.turn) });
    return { join, leave, setRules, setBots, bet, act, step, botsBet, credit, snapshot, get state() { return s; },
      dump: () => structuredClone(s), restore: data => { s = { called: false, rules: { ...DEFAULTS }, ...structuredClone(data) }; } };
  };
  BL.blackjackRules = Object.freeze({ TABLES, SEATS, BUY, MINS, MAXS, STACKS, ACTS, PACES, BOTS_MAX, DEFAULTS, validSetup, SIGNAL_MS, fits, value, score, totalLabel, create });
})();
