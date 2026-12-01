// A person's part in a blind hand at a hosted table (#974; worker/src/games/poker-blind.js, docs/poker-blind-deal.md):
// the page's side of the encrypted deck and its board-key escrow (poker-escrow.js), loadable in Node for the Worker's
// tests. `create({ table, send, login })` gives one seat's client: `heard(msg)` takes the table's `blind` events,
// `act(view, seat, game)` answers what the table's state asks of this seat, and `cards(seat, game)` opens this seat's own
// two cards. Experimental and unaudited.
//
// It trusts the table for nothing it can check. Its keys never leave it. It checks every seat's key proofs before it
// builds on any key, every shuffle before it signs the deck, signs with the deal it works out itself from the public table
// (poker-rules.js `dealIn`), and sends its escrow and hole shares only once every other person has signed that same deck
// and deal. It checks every share and conversion it uses. After the deal it answers only what its own reading of the
// public table allows (`allowed`), whatever the table asks: another seat's hole card, a board card whose street is dealt
// (all five once it has folded), its own two only at a showdown it is in, its own two converted once it is all in, and
// an escrow partial only for a seat the table has said is gone, for a dealt board card or that seat's own cards at a
// showdown it reached all in. Never a burn or an undealt card. Whatever the table's view says it still owes after
// RESEND_MS it sends again, so one lost message never makes it look gone.
//
// Who it plays (poker-identity.js): its per-hand keys go out signed by this browser's identity for its login, and it
// accepts no other person's keys without their identity's signature. It pins each login's identity the first time and
// says when one is new or has changed (`identity()`), and gives the hand's code once the deck is agreed: the same code on
// every page means everyone saw the same players, which a table impersonating someone cannot arrange.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const C = () => BL.pokerCrypto, E = () => BL.pokerEscrow, R = () => BL.pokerRules, I = () => BL.pokerIdentity;
  const RESEND_MS = 5000;

  // The deal's positions from the public table after the deal: its button and who is in (poker-rules.js `dealPositions`).
  const layout = (game) => R().dealPositions(game.dealer, game.seats.map(s => !!(s && s.inHand)));
  // The positions this seat may share now with its hand key, by its own reading of the public table.
  const allowed = (game, seat) => {
    const { holes, board } = layout(game), ok = new Set();
    for (const [s, list] of holes) if (s !== seat) for (const i of list) ok.add(i);
    for (let k = 0; k < Math.min(game.board.length, 5); k++) ok.add(board[k]);
    const own = game.seats[seat];
    if (game.phase === "reveal" && own && own.inHand && !own.folded) for (const i of holes.get(seat) || []) ok.add(i);
    return ok;
  };

  const create = ({ table, send, login = "" }) => {
    let h = null;
    const fresh = (n) => ({ n, context: null, keys: new Map(), keysChecked: false, shuffles: [], root: "", deck: null, agreed: null, acks: new Map(), bundles: new Map(),
      bundlesChecked: false, escrows: new Map(), allins: new Map(), gone: new Set(), cancelled: "", x: null, b: null, enc: null, xHex: "", bHex: "", mine: null, split: null,
      pieces: new Map(), deal: null, out: new Map(), sent: { b: new Set(), partials: new Set() }, busy: false, broken: "", seen: new Map() });
    const heard = (msg) => {
      if (!msg || msg.t !== "blind" || typeof msg.n !== "string" || !Array.isArray(msg.e)) return;
      if (!h || h.n !== msg.n) { dispose(); h = fresh(msg.n); }
      for (const e of msg.e) {
        if (e.k === "start") h.context = e.context;
        else if (e.k === "key") { h.keys.set(e.seat, e); h.keysChecked = false; }
        else if (e.k === "shuffle") h.shuffles[e.at] = e.gates;
        else if (e.k === "deck") h.root = e.root;
        else if (e.k === "ack") h.acks.set(e.seat, e);
        else if (e.k === "agreed") h.agreed = e.deck;
        else if (e.k === "escrow") h.escrows.set(e.seat, { commitments: e.commitments, serverPublic: e.serverPublic, sealed: e.sealed });
        else if (e.k === "bundle") { h.bundles.set(e.seat, { holes: new Map(e.holes), conv: new Map(e.conv) }); h.bundlesChecked = false; }
        else if (e.k === "allin") { const m = h.allins.get(e.seat) || new Map(); for (const [p, s] of e.shares) m.set(p, s); h.allins.set(e.seat, m); }
        else if (e.k === "gone") h.gone.add(e.seat);
        else if (e.k === "cancel" || e.k === "restart") h.cancelled = e.k;
      }
    };
    const roster = () => h.context.roster.map(([seat]) => seat);
    const people = () => h.context.roster.filter(([, person]) => person).map(([seat]) => seat);
    // Every seat's keys proved over this hand and seat, none repeated: only then may the aggregate be built.
    const keysOk = async () => {
      if (h.keysChecked) return true;
      const seen = new Set();
      for (const seat of roster()) {
        const k = h.keys.get(seat);
        if (!k || seen.has(k.x) || seen.has(k.b)) return false;
        seen.add(k.x); seen.add(k.b);
        if (!await C().signatureValid(k.x, "hand-key", [h.context, seat, k.b, k.e || ""], k.px) || !await C().signatureValid(k.b, "board-key", [h.context, seat], k.pb)) { h.broken = "A key without its proof"; return false; }
        if (people().includes(seat)) {
          // A person's keys only with their identity's signature over them, under the login the table says they are.
          if (!k.e || typeof k.login !== "string" || !k.login || !await I().verify(k.id, [h.context, seat, k.login, k.x, k.b, k.e], k.ids)) { h.broken = "A player's keys without their identity"; return false; }
          if (!h.seen.has(seat)) {
            const status = I().status(k.login, k.id);
            if (status === "new") I().pin(k.login, k.id);
            h.seen.set(seat, { seat, login: k.login, id: k.id, status });
          }
        }
      }
      h.keysChecked = true;
      return true;
    };
    const aggregate = () => C().aggregate(roster().map(seat => h.keys.get(seat).x));
    // The deck after the first `upto` shuffles, each checked switch by switch; or the first that fails and where.
    const deckOf = async (upto) => {
      let deck = C().initialDeck(aggregate());
      for (let k = 0; k < upto; k++) {
        if (!h.shuffles[k]) return { pending: true };
        const context = [h.context, "shuffle", k, await C().digest(deck)], bad = await C().failingGate(deck, aggregate(), context, { gates: h.shuffles[k] });
        if (bad >= 0) return { bad: people()[k], gate: bad };
        deck = await C().applyShuffle(deck, { gates: h.shuffles[k] });
      }
      return { deck };
    };
    const deck = () => h.deck || h.agreed;
    const boardCard = (p) => { const convs = roster().map(s => h.bundles.get(s)?.conv.get(p)); return convs.every(Boolean) ? E().converted(deck()[p], convs) : null; };
    // A seat's hand-key share of position p: this page's own if it is this seat, else from that seat's bundle.
    const holeShare = (s, p, seat) => s === seat ? h.mine.get(p) : h.bundles.get(s)?.holes.get(p);
    // Every other seat's shares of this seat's cards and every conversion of a board card, checked before any is used.
    const bundlesOk = async (seat, game) => {
      if (h.bundlesChecked) return true;
      const pos = layout(game);
      for (const s of roster()) {
        if (s === seat) continue;
        const b = h.bundles.get(s), k = h.keys.get(s);
        if (!b) return false;
        for (const p of pos.holes.get(seat) || []) if (!await C().shareValid(k.x, deck()[p], [h.context, "card", s, p], b.holes.get(p))) { h.broken = "A share of your cards fails its proof"; return false; }
        const diff = E().diff(k.x, k.b);
        for (const p of pos.board) if (!await C().shareValid(diff, deck()[p], [h.context, "convert", s, p], b.conv.get(p))) { h.broken = "A board conversion fails its proof"; return false; }
      }
      h.bundlesChecked = true;
      return true;
    };
    // A message sent once, and again every RESEND_MS while the table's view says it is still owed.
    const resend = (key, still, make) => {
      const was = h.out.get(key), now = Date.now();
      if (was && (!still || now - was.at < RESEND_MS)) return was.msg;
      if (was && still) { send(was.msg); was.at = now; return was.msg; }
      return null;
    };
    const sendOnce = (key, msg) => { h.out.set(key, { msg, at: Date.now() }); send(msg); };

    const work = async (view, seat, game) => {
      const n = h.n, ctx = (...rest) => [h.context, ...rest], got = view.got || {};
      if (view.phase === "keys") {
        if (resend("key", !got.key)) return;
        h.x = C().player(); h.b = C().player(); h.xHex = h.x.checkpoint(); h.bHex = h.b.checkpoint(); h.enc = E().encryptionKey();
        const me = await I().load(login), keys = [h.x.publicKey, h.b.publicKey, h.enc.public];
        sendOnce("key", { t: "bl-key", n, x: keys[0], b: keys[1], e: keys[2], px: await h.x.sign("hand-key", [h.context, seat, keys[1], keys[2]]), pb: await h.b.sign("board-key", [h.context, seat]),
          id: me.public, ids: await I().sign(me, [h.context, seat, login, ...keys]) });
      } else if (view.phase === "shuffle" && view.shuffler === seat) {
        if (resend("shuffle", true) || !await keysOk()) return;
        const k = people().indexOf(seat), r = await deckOf(k);
        // A shuffle before this one fails its proof: name it, and the switch, rather than build on it.
        if (r.bad !== undefined) { sendOnce("shuffle", { t: "bl-bad", n, seat: r.bad, gate: r.gate }); return; }
        if (!r.deck) return;
        const out = await C().shuffle(r.deck, aggregate(), [h.context, "shuffle", k, await C().digest(r.deck)]);
        sendOnce("shuffle", { t: "bl-shuffle", n, gates: out.gates });
      } else if (view.phase === "ack" && view.root) {
        if (resend("ack", !got.ack) || !await keysOk()) return;
        const r = await deckOf(people().length);
        if (r.pending) return;
        if (r.bad !== undefined) { sendOnce("ack", { t: "bl-bad", n, seat: r.bad, gate: r.gate }); return; }
        if (await C().digest(r.deck) !== view.root) return;
        h.deck = r.deck;
        // The deal this page works out itself from the public table, signed with the deck.
        const d = R().dealIn(game.seats, game.dealer);
        h.deal = { dealer: d.dealer, inHand: d.inHand };
        sendOnce("ack", { t: "bl-ack", n, root: view.root, dealer: d.dealer, inHand: d.inHand, sig: await h.x.sign("ack", [h.context, view.root, d.dealer, d.inHand]) });
      } else if (view.phase === "escrow" && h.deal) {
        if (resend("escrow", !got.escrow)) return;
        // Only once every other person signed this same deck and deal.
        for (const s of people()) {
          if (s === seat) continue;
          const a = h.acks.get(s), k = h.keys.get(s);
          if (!a || a.root !== h.root || a.dealer !== h.deal.dealer || a.inHand.some((v, i) => v !== h.deal.inHand[i])) return;
          if (!await C().signatureValid(k.x, "ack", [h.context, a.root, a.dealer, a.inHand], a.sig)) return;
        }
        const others = people().filter(s => s !== seat), sp = h.split || E().split(h.bHex, others, E().threshold(people().length));
        h.split = sp;
        const sealed = [];
        for (const o of others) sealed.push([o, await E().seal(h.enc, h.keys.get(o).e, { table, n, dealer: seat, holder: o, commitments: sp.commitments }, sp.pieces.get(o))]);
        sendOnce("escrow", { t: "bl-escrow", n, commitments: sp.commitments, server: sp.server, serverPublic: sp.serverPublic, sealed });
      } else if (view.phase === "check") {
        if (resend("check", !got.check)) return;
        const bad = [];
        for (const d of people()) {
          if (d === seat) continue;
          const es = h.escrows.get(d);
          if (!es) return;
          let piece = null;
          try { piece = await E().unseal(h.enc, h.keys.get(d).e, { table, n, dealer: d, holder: seat, commitments: es.commitments }, new Map(es.sealed).get(seat)); } catch { piece = null; }
          if (piece && E().pieceValid(es.commitments, seat, piece, h.keys.get(d).b, es.serverPublic)) h.pieces.set(d, piece);
          // A piece that will not open: prove the secret this page shares with its dealer, so the table can open it.
          else bad.push([d, await E().ecdhProof(h.enc, h.keys.get(d).e, ctx("ecdh", d, seat))]);
        }
        sendOnce("check", { t: "bl-check", n, bad: bad.slice(0, 1) });
      } else if (view.phase === "bundle" && h.deal) {
        if (resend("bundle", !got.bundle)) return;
        const pos = R().dealPositions(h.deal.dealer, h.deal.inHand), holes = [], conv = [], converter = E().keys(h.xHex, h.bHex).convert;
        h.mine = new Map();
        for (const [owner, list] of pos.holes) if (owner !== seat) for (const p of list) { const s = await h.x.share(deck()[p], ctx("card", seat, p)); h.mine.set(p, s); holes.push([p, s]); }
        for (const p of pos.board) conv.push([p, await converter.share(deck()[p], ctx("convert", seat, p))]);
        sendOnce("bundle", { t: "bl-bundle", n, holes, conv });
      } else if (view.phase === "play") {
        if (!await bundlesOk(seat, game)) return;
        const pos = layout(game), own = game.seats[seat], owe = view.owe || { b: [], own: [] };
        // Board-key shares: the dealt board cards, or all five once this seat has folded.
        const dealt = own && own.folded ? pos.board : pos.board.slice(0, Math.min(game.board.length, 5));
        const fresh = dealt.filter(p => !h.sent.b.has(p) && boardCard(p));
        if (fresh.length) {
          const bs = [];
          for (const p of fresh) { h.sent.b.add(p); bs.push([p, await h.b.share(boardCard(p), ctx("board", seat, p))]); }
          sendOnce("b:" + fresh.join(","), { t: "bl-bshares", n, shares: bs });
        }
        for (const [key, was] of h.out) if (key.startsWith("b:")) resend(key, key.slice(2).split(",").some(p => owe.b.includes(Number(p))));
        // Its own two at a showdown it is in.
        if (game.phase === "reveal" && own && own.inHand && !own.folded) {
          if (!resend("own", owe.own.length > 0)) {
            const shares = [];
            for (const p of pos.holes.get(seat)) shares.push([p, await h.x.share(deck()[p], ctx("card", seat, p))]);
            sendOnce("own", { t: "bl-own", n, shares });
          }
        }
        // All in: its own two converted to its board key, so the escrow could show them if it goes.
        if (own && own.inHand && !own.folded && own.stack === 0 && !resend("allin", !got.allin)) {
          const converter = E().keys(h.xHex, h.bHex).convert, shares = [];
          for (const p of pos.holes.get(seat)) shares.push([p, await converter.share(deck()[p], ctx("convert", seat, p))]);
          sendOnce("allin", { t: "bl-allin", n, shares });
        }
        // Escrow partials, only for a seat the table said is gone, and only what the public table allows.
        const partials = [];
        for (const [d, p] of Array.isArray(view.escrow) ? view.escrow : []) {
          const key = `${d}:${p}`, piece = h.pieces.get(d);
          if (!piece || !h.gone.has(d) || !Array.isArray(view.gone) || !view.gone.includes(d)) continue;
          if (h.sent.partials.has(key)) { resend("p:" + key, true); continue; }
          let card = null;
          if (pos.board.slice(0, Math.min(game.board.length, 5)).includes(p)) card = boardCard(p);
          else {
            const ds = game.seats[d], conv = h.allins.get(d)?.get(p);
            if (game.phase === "reveal" && ds && ds.inHand && !ds.folded && ds.stack === 0 && (pos.holes.get(d) || []).includes(p) && conv
              && await C().shareValid(E().diff(h.keys.get(d).x, h.keys.get(d).b), deck()[p], ctx("convert", d, p), conv)) {
              const others = roster().filter(s => s !== d).map(s => holeShare(s, p, seat));
              if (others.every(Boolean)) card = E().converted(deck()[p], [...others, conv]);
            }
          }
          if (!card) continue;
          h.sent.partials.add(key);
          const one = [d, p, await C().player(piece).share(card, ctx("escrow", d, seat, p))];
          partials.push(one);
          h.out.set("p:" + key, { msg: { t: "bl-partials", n, partials: [one] }, at: Date.now() });
        }
        if (partials.length) send({ t: "bl-partials", n, partials });
      }
    };
    /** Answers the table's view of this seat (`s.blind` in its state). Returns a promise for any work it started. */
    const act = async (view, seat, game) => {
      if (!view || !h || view.n !== h.n || !h.context || h.cancelled || h.busy || !game) return;
      h.busy = true;
      const mine = h;
      try { await work(view, seat, game); } finally { mine.busy = false; }
      if (mine.broken) throw new Error(mine.broken);
    };
    /** This seat's own cards, by its own reading of where the rules dealt them, once every other seat's share of each is
     * in and checked; else null. */
    const cards = (seat, game) => {
      if (!h || !deck() || !h.x || !h.mine || !game || !h.bundlesChecked) return null;
      const positions = layout(game).holes.get(seat);
      if (!positions) return null;
      return positions.map(p => {
        const others = roster().filter(s => s !== seat).map(s => h.bundles.get(s)?.holes.get(p));
        try { return others.every(Boolean) ? h.x.open(deck()[p], others) : null; } catch { return null; }
      });
    };
    const dispose = () => { if (h) { if (h.x) h.x.dispose(); if (h.b) h.b.dispose(); if (h.enc) h.enc.player.dispose(); } h = null; };
    /** Who this page plays, as it checked them: each person's seat, login and whether their identity is known here, new
     * or changed; and, once the deck is agreed, the hand's code to compare by voice. Null before the keys are checked. */
    const identity = () => {
      if (!h || !h.keysChecked) return null;
      const people = [...h.seen.values()];
      return { people, changed: people.filter(p => p.status === "changed").map(p => p.login), code: h.root ? I().code(h.root, people) : "" };
    };
    /** The player at this table trusts a login's new identity (a device of theirs): pinned from now on. */
    const trust = (who) => { if (h) for (const p of h.seen.values()) if (p.login === who) { I().pin(p.login, p.id); p.status = "known"; } };
    return { heard, act, cards, identity, trust, dispose, get hand() { return h; } };
  };
  BL.pokerBlindSeat = Object.freeze({ create, layout, allowed });
})();
