// A person's part in a blind hand at a hosted table (#974; worker/src/games/poker-blind.js, docs/poker-blind-deal.md):
// the page's side of the encrypted deck, loadable in Node for the Worker's tests. `create({ table, send })` gives one
// seat's client: `heard(msg)` takes the table's `blind` events, `act(view, seat)` answers what the table's state asks
// of this seat (its key, its shuffle, its checks and acknowledgment, its card shares), and `cards(seat, game)` opens this
// seat's own two cards once everyone else's shares for them are in. The hand key never leaves this client, and it checks
// every shuffle in full before it acknowledges the deck. It shares a position only when its own reading of the public
// table allows it (`allowed`), whatever the table asks: another seat's hole card, a board card whose street has been
// dealt, and its own two cards only at a showdown it is still in. Never a burn, an undealt card, or its own cards before.
//
// The deal's positions, worked out from the public table as the rules deal them (poker-rules.js `start`): two rounds of
// hole cards from the first seat in the hand left of the button, then a burn before the flop's three cards, the turn and
// the river.
const layout = (game) => {
  const inHand = game.seats.map((s, i) => s && s.inHand ? i : -1).filter((i) => i >= 0), n = inHand.length;
  const order = [];
  for (let k = 1; k <= game.seats.length && order.length < n; k++) { const i = (game.dealer + k) % game.seats.length; if (game.seats[i] && game.seats[i].inHand) order.push(i); }
  const holes = new Map(order.map((seat) => [seat, []]));
  for (let r = 0; r < 2; r++) order.forEach((seat, k) => holes.get(seat).push(r * n + k));
  const b = 2 * n;
  return { holes, board: [b + 1, b + 2, b + 3, b + 5, b + 7] };
};
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const C = () => BL.pokerCrypto;

  // The positions this seat may share now, by its own reading of the public table (`game`, the state's rules snapshot).
  const allowed = (game, seat) => {
    const { holes, board } = layout(game), ok = new Set();
    for (const [s, list] of holes) if (s !== seat) for (const i of list) ok.add(i);
    for (let k = 0; k < Math.min(game.board.length, 5); k++) ok.add(board[k]);
    const own = game.seats[seat];
    if (game.phase === "reveal" && own && own.inHand && !own.folded) for (const i of holes.get(seat) || []) ok.add(i);
    return ok;
  };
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
    const act = async (view, seat, game) => {
      if (!view || !h || view.n !== h.n || !h.context || h.cancelled || h.checking || !game) return;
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
        const ok = allowed(game, seat);
        const todo = view.owe.filter((i) => Number.isInteger(i) && ok.has(i) && !h.sent.owed.has(i));
        if (!todo.length) return;
        for (const i of todo) h.sent.owed.add(i);
        const shares = [];
        for (const i of todo) shares.push([i, await h.player.share(deck[i], [h.context, "card", seat, i])]);
        if (h && h.n === n) send({ t: "bl-shares", n, shares });
      }
    };
    /** This seat's own cards, by its own reading of where the rules dealt them, once every other holder's share for
     * each is in; else null. */
    const cards = (seat, game) => {
      const deck = h && (h.deck || h.agreed), positions = game && layout(game).holes.get(seat);
      if (!deck || !h.player || !positions) return null;
      return positions.map((i) => {
        const others = roster().filter((s) => s !== seat).map((s) => h.shares.get(s)?.get(i));
        try { return others.every(Boolean) ? h.player.open(deck[i], others) : null; } catch { return null; }
      });
    };
    return { heard, act, cards, get hand() { return h; }, dispose() { if (h && h.player) h.player.dispose(); h = null; } };
  };
  BL.pokerBlindSeat = Object.freeze({ create, layout, allowed });
})();
