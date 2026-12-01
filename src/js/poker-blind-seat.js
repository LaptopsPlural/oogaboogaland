// A person's part in a blind hand at a hosted table (#974; worker/src/games/poker-blind.js, docs/poker-blind-deal.md):
// the page's side of the encrypted deck, loadable in Node for the Worker's tests. `create({ table, send })` gives one
// seat's client: `heard(msg)` takes the table's `blind` events, `act(view, seat)` answers what the table's state asks
// of this seat (its key, its shuffle, its checks and acknowledgment, its card shares), and `cards(seat)` opens this
// seat's own two cards once everyone else's shares for them are in. The hand key never leaves this client; it answers
// only what its own copy of the hand allows (the positions the table's view says it owes, never one it was not dealt to
// share), and it checks every shuffle in full before it acknowledges the deck.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const C = () => BL.pokerCrypto;

  const create = ({ table, send }) => {
    let h = null;
    const fresh = (n) => ({ n, context: null, keys: new Map(), shuffles: [], root: "", deck: null, agreed: null, shares: new Map(), player: null,
      sent: { key: false, shuffle: false, ack: false, owed: new Set() }, checking: false, cancelled: "" });
    const heard = (msg) => {
      if (!msg || msg.t !== "blind" || typeof msg.n !== "string" || !Array.isArray(msg.e)) return;
      if (!h || h.n !== msg.n) { if (h && h.player) h.player.dispose(); h = fresh(msg.n); }
      for (const e of msg.e) {
        if (e.k === "start") h.context = e.context;
        else if (e.k === "key") h.keys.set(e.seat, e.key);
        else if (e.k === "shuffle") h.shuffles[e.at] = e.gates;
        else if (e.k === "deck") h.root = e.root;
        else if (e.k === "agreed") h.agreed = e.deck;
        else if (e.k === "shares") { const m = h.shares.get(e.seat) || new Map(); for (const [i, proof] of e.shares) m.set(i, proof); h.shares.set(e.seat, m); }
        else if (e.k === "cancel") { h.cancelled = e.reason; if (h.player) h.player.dispose(); }
      }
    };
    const roster = () => h.context.roster.map(([seat]) => seat);
    const aggregate = () => C().aggregate(roster().map((seat) => h.keys.get(seat)));
    // Every shuffle checked in turn from the starting deck; the final deck, or the seat whose shuffle fails.
    const check = async () => {
      let deck = C().initialDeck(aggregate());
      const shufflers = h.context.roster.filter(([, person]) => person).map(([seat]) => seat);
      for (let k = 0; k < shufflers.length; k++) {
        if (!h.shuffles[k]) return { pending: true };
        try { deck = await C().verifyShuffle(deck, aggregate(), [h.context, "shuffle", k, await C().digest(deck)], { gates: h.shuffles[k] }); }
        catch { return { bad: shufflers[k] }; }
      }
      return { deck };
    };
    const deckSoFar = async (upto) => {
      let deck = C().initialDeck(aggregate());
      for (let k = 0; k < upto; k++) deck = await C().verifyShuffle(deck, aggregate(), [h.context, "shuffle", k, await C().digest(deck)], { gates: h.shuffles[k] });
      return deck;
    };
    /** Answers the table's view of this seat (`s.blind` in its state). Returns a promise for any work it started. */
    const act = async (view, seat) => {
      if (!view || !h || view.n !== h.n || !h.context || h.cancelled || h.checking) return;
      const n = h.n;
      if (view.phase === "keys" && !h.sent.key) {
        h.sent.key = true;
        h.player = C().player();
        send({ t: "bl-key", n, key: h.player.publicKey, proof: await h.player.sign("hand-key", [h.context, seat]) });
      } else if (view.phase === "shuffle" && view.shuffler === seat && !h.sent.shuffle) {
        h.sent.shuffle = true; h.checking = true;
        try {
          const shufflers = h.context.roster.filter(([, person]) => person).map(([s]) => s), k = shufflers.indexOf(seat);
          const deck = await deckSoFar(k);
          const out = await C().shuffle(deck, aggregate(), [h.context, "shuffle", k, await C().digest(deck)]);
          if (h && h.n === n) send({ t: "bl-shuffle", n, gates: out.gates });
        } finally { if (h && h.n === n) h.checking = false; }
      } else if (view.phase === "ack" && view.root && !h.sent.ack) {
        h.sent.ack = true; h.checking = true;
        try {
          const r = await check();
          if (!h || h.n !== n) return;
          if (r.bad !== undefined) send({ t: "bl-bad", n, seat: r.bad });
          else if (r.deck && await C().digest(r.deck) === view.root) { h.deck = r.deck; send({ t: "bl-ack", n, root: view.root }); }
          else h.sent.ack = false;
        } finally { if (h && h.n === n) h.checking = false; }
      } else if (view.phase === "play" && Array.isArray(view.owe) && view.owe.length) {
        const deck = h.deck || h.agreed;
        if (!deck || !h.player) return;
        const todo = view.owe.filter((i) => Number.isInteger(i) && i >= 0 && i < 52 && !h.sent.owed.has(i));
        if (!todo.length) return;
        for (const i of todo) h.sent.owed.add(i);
        const shares = [];
        for (const i of todo) shares.push([i, await h.player.share(deck[i], [h.context, "card", seat, i])]);
        if (h && h.n === n) send({ t: "bl-shares", n, shares });
      }
    };
    /** This seat's own cards, `positions` its two, once every other holder's share for each is in; else nulls. */
    const cards = (seat, positions) => {
      const deck = h && (h.deck || h.agreed);
      if (!deck || !h.player || !Array.isArray(positions)) return null;
      return positions.map((i) => {
        const others = roster().filter((s) => s !== seat).map((s) => h.shares.get(s)?.get(i));
        try { return others.every(Boolean) ? h.player.open(deck[i], others) : null; } catch { return null; }
      });
    };
    return { heard, act, cards, get hand() { return h; }, dispose() { if (h && h.player) h.player.dispose(); h = null; } };
  };
  BL.pokerBlindSeat = Object.freeze({ create });
})();
