// A person's part in a blind hand at a hosted table (#974; worker/src/games/poker-blind.js, docs/poker-blind-deal.md):
// the page's side of the encrypted deck and its board-key escrow (poker-escrow.js), loadable in Node for the Worker's
// tests. `create({ table, send, login })` gives one seat's client: `heard(msg)` takes the table's `blind` events,
// `act(view, seat, game)` answers what the table's state asks of this seat, and `cards(seat, game)` opens this seat's own
// two cards. Experimental and unaudited.
//
// It checks keys, shuffles, the signed deck/deal, and every public opening before displaying it. Positions stay
// fixed to the agreed deal. Own-hole shares wait for five checked board cards; fold and all-in releases need local
// actions. Backward state and changed pinned keys stop the page. These are interim gates: forward progress and gone
// markers are still unsigned table reports, so a modified table can still induce disclosure. See the documented limit.
// Complaints reveal no ECDH point: the dealer answers with only the requested piece.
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
  const RESEND_MS = 5000, PHASES = ["preflop", "flop", "turn", "river", "reveal", "showdown"];

  // The deal's positions from the public table after the deal: its button and who is in (poker-rules.js `dealPositions`).
  const layout = (game) => R().dealPositions(game.dealer, game.seats.map(s => !!(s && s.inHand)));
  const create = ({ table, send, login = "" }) => {
    let h = null, offline = false;
    const deferred = [];
    const fresh = (n) => ({ n, context: null, keys: new Map(), keysChecked: false, shuffles: [], root: "", deck: null, agreed: null, acks: new Map(), bundles: new Map(),
      bundlesChecked: false, escrows: new Map(), allins: new Map(), gone: new Set(), cancelled: "", x: null, b: null, enc: null, xHex: "", bHex: "", mine: null, split: null,
      pieces: new Map(), deal: null, out: new Map(), sent: { b: new Set(), partials: new Set() }, busy: false, broken: "", seen: new Map(), bs: new Map(), owns: new Map(), partials: new Map(), opened: new Map(), claims: new Map(), complaints: new Map(), publicPieces: new Map(), observed: null, foldSent: false, allinSent: false });
    const put = (map, key, value) => {
      if (map.has(key) && C().canonical(map.get(key)) !== C().canonical(value)) { h.broken = "The table replaced a pinned proof"; return; }
      map.set(key, value);
    };
    const shares = (map, seat, list) => {
      if (!map.has(seat)) map.set(seat, new Map());
      for (const [p, proof] of list) put(map.get(seat), p, proof);
    };
    const positions = () => R().dealPositions(h.deal.dealer, h.deal.inHand);
    const heard = (msg) => {
      if (!msg || msg.t !== "blind" || typeof msg.n !== "string" || !Array.isArray(msg.e)) return;
      if (h && h.busy) { if (deferred.length < 128) deferred.push(msg); else h.broken = "Too many pending proof events"; return; }
      if (!h || h.n !== msg.n) { dispose(); h = fresh(msg.n); offline = false; }
      for (const e of msg.e) {
        if (e.k === "start") {
          const c = e.context, rows = c && c.roster;
          if (!c || c.table !== table || c.nonce !== msg.n || c.protocol !== "ooga-poker-hosted-blind-v5" || !Array.isArray(rows) || rows.length > 9 || rows.length < 2 ||
            rows.some(r => !Array.isArray(r) || r.length !== 2 || !Number.isInteger(r[0]) || r[0] < 0 || r[0] >= R().SEATS || typeof r[1] !== "boolean") || new Set(rows.map(r => r[0])).size !== rows.length) h.broken = "The hand context is invalid";
          else if (h.context && C().canonical(h.context) !== C().canonical(c)) h.broken = "The table changed the hand context";
          else h.context = c;
        }
        else if (e.k === "key") { put(h.keys, e.seat, e); h.keysChecked = false; }
        else if (e.k === "shuffle") h.shuffles[e.at] = e.gates;
        else if (e.k === "deck") { if (h.root && h.root !== e.root) h.broken = "The table changed the deck"; else h.root = e.root; }
        else if (e.k === "ack") put(h.acks, e.seat, e);
        else if (e.k === "agreed") { if (h.deck && C().canonical(h.deck) !== C().canonical(e.deck)) h.broken = "The table changed the agreed deck"; else h.agreed = e.deck; }
        else if (e.k === "escrow") put(h.escrows, e.seat, { commitments: e.commitments, serverPublic: e.serverPublic, sealed: e.sealed });
        else if (e.k === "bundle") {
          const old = h.bundles.get(e.seat);
          if (old && C().canonical([[...old.holes], [...old.conv]]) !== C().canonical([e.holes, e.conv])) h.broken = "The table replaced a card bundle";
          else h.bundles.set(e.seat, { holes: new Map(e.holes), conv: new Map(e.conv) });
          h.bundlesChecked = false;
        }
        else if (e.k === "allin") { const m = h.allins.get(e.seat) || new Map(); for (const [p, s] of e.shares) put(m, p, s); h.allins.set(e.seat, m); }
        else if (e.k === "bshares") shares(h.bs, e.seat, e.shares);
        else if (e.k === "own") shares(h.owns, e.seat, e.shares);
        else if (e.k === "partials") for (const [dealer, holder, p, proof] of e.partials) {
          const key = `${dealer}:${p}`;
          if (!h.partials.has(key)) h.partials.set(key, new Map());
          put(h.partials.get(key), holder, proof);
        }
        else if (e.k === "open") for (const [p, card] of e.cards) put(h.claims, p, card);
        else if (e.k === "complaint") h.complaints.set(e.holder, e.dealer);
        else if (e.k === "piece") { put(h.publicPieces, `${e.dealer}:${e.holder}`, e.piece); h.complaints.delete(e.holder); h.out.delete("check"); }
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
        if (!k) return false;
        const points = k.e ? [k.x, k.b, k.e] : [k.x, k.b];
        if (new Set(points).size !== points.length || points.some(p => seen.has(p))) { h.broken = "A repeated encryption or dealing key"; return false; }
        for (const p of points) seen.add(p);
        if (!await C().signatureValid(k.x, "hand-key", [h.context, seat, k.b, k.e || ""], k.px) || !await C().signatureValid(k.b, "board-key", [h.context, seat], k.pb)) { h.broken = "A key without its proof"; return false; }
        if (people().includes(seat)) {
          // A person's keys only with their identity's signature over them, under the login the table says they are.
          if (!k.e || !await C().signatureValid(k.e, "encryption-key", [h.context, seat], k.pe)) { h.broken = "An encryption key without its proof"; return false; }
          if (!offline && (typeof k.login !== "string" || !k.login || !await I().verify(k.id, [h.context, seat, k.login, k.x, k.b, k.e], k.ids))) { h.broken = "A player's keys without their identity"; return false; }
          if (!offline && !h.seen.has(seat)) {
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
      const pos = positions();
      for (const s of roster()) {
        const b = h.bundles.get(s), k = h.keys.get(s);
        if (!b) return false;
        for (const [owner, ps] of pos.holes) for (const p of owner === s ? [] : ps) if (!await C().shareValid(k.x, deck()[p], [h.context, "card", s, p], b.holes.get(p))) { h.broken = "A share of your cards fails its proof"; return false; }
        const diff = E().diff(k.x, k.b);
        for (const p of pos.board) if (!await C().shareValid(diff, deck()[p], [h.context, "convert", s, p], b.conv.get(p))) { h.broken = "A board conversion fails its proof"; return false; }
      }
      h.bundlesChecked = true;
      return true;
    };
    // Share at most one new street after the preceding street has actually opened here. This is interim
    // gating, not authenticated betting: a hostile table can still invent forward progress (see the protocol).
    const boardCount = game => {
      const b = positions().board;
      const limit = b.slice(0, 3).every(p => h.opened.has(p)) ? h.opened.has(b[3]) ? 5 : 4 : 3;
      return Math.min(game.board.length, limit);
    };
    const observe = game => {
      const old = h.observed;
      if (game.dealer !== h.deal.dealer || game.seats.some((s, i) => !!(s && s.inHand) !== h.deal.inHand[i]) || old &&
        (game.hand !== old.hand || PHASES.indexOf(game.phase) < PHASES.indexOf(old.phase) || game.board.length < old.board || old.folded.some((v, i) => v && !game.seats[i]?.folded))) {
        h.broken = "The table moved the deal or reversed the hand"; return false;
      }
      h.observed = { hand: game.hand, phase: game.phase, board: game.board.length, folded: game.seats.map(s => !!(s && s.folded)) };
      return true;
    };
    const action = (a, amount, seat, game) => {
      if (!h || !h.deal || h.broken || !game || game.turn !== seat) return;
      const own = game.seats[seat], l = game.legal;
      if (!own || !l) return;
      if (a === "fold") h.foldSent = true;
      if (a === "call" && l.call === own.stack || a === "raise" && amount === own.roundBet + own.stack) h.allinSent = true;
    };
    const valid = async (key, card, context, proof) => {
      if (!proof) return null;
      if (!await C().shareValid(key, card, context, proof)) throw new Error("A public card share fails its proof");
      return proof;
    };
    const boardShare = async (dealer, p, card) => {
      const direct = h.bs.get(dealer)?.get(p), ctx = (...v) => [h.context, ...v];
      if (direct) return valid(h.keys.get(dealer).b, card, ctx("board", dealer, p), direct);
      const es = h.escrows.get(dealer), parts = h.partials.get(`${dealer}:${p}`);
      if (!h.gone.has(dealer) || !es || !parts || !parts.has(-1)) return null;
      // Verify that the escrow commits to this dealer's board key before accepting any partial.
      const m = C().math;
      if (!m.same(m.add(m.decode(es.commitments[0], true), m.decode(es.serverPublic, true)), m.decode(h.keys.get(dealer).b, true))) throw new Error("An escrow does not match its board key");
      const server = await valid(es.serverPublic, card, ctx("escrow", dealer, -1, p), parts.get(-1)), from = [];
      for (const [holder, proof] of parts) if (holder >= 0) {
        if (holder === dealer || !people().includes(holder)) throw new Error("An escrow partial has no player holder");
        await valid(E().publicPiece(es.commitments, holder), card, ctx("escrow", dealer, holder, p), proof);
        from.push([holder, proof[0]]);
      }
      const t = E().threshold(people().length);
      return from.length >= t ? [E().combine(server[0], from.slice(0, t))] : null;
    };
    const publicCard = async p => {
      const pos = positions(), ctx = (...v) => [h.context, ...v];
      if (pos.board.includes(p)) {
        const card = boardCard(p);
        if (!card) return null;
        const bs = [];
        for (const s of roster()) { const b = await boardShare(s, p, card); if (!b) return null; bs.push(b); }
        return C().openPublic(card, bs);
      }
      const owner = [...pos.holes].find(([, ps]) => ps.includes(p));
      if (!owner) throw new Error("The table opened a burn or undealt card");
      const seat = owner[0], others = [];
      for (const s of roster()) if (s !== seat) {
        const share = h.bundles.get(s)?.holes.get(p);
        if (!share) return null;
        others.push(share); // bundlesOk checked all of these, not only this page's cards.
      }
      const own = h.owns.get(seat)?.get(p);
      if (own) {
        await valid(h.keys.get(seat).x, deck()[p], ctx("card", seat, p), own);
        return C().openPublic(deck()[p], [...others, own]);
      }
      const conv = h.allins.get(seat)?.get(p);
      if (!conv) return null;
      await valid(E().diff(h.keys.get(seat).x, h.keys.get(seat).b), deck()[p], ctx("convert", seat, p), conv);
      const card = E().converted(deck()[p], [...others, conv]), b = await boardShare(seat, p, card);
      return b ? C().openPublic(card, [b]) : null;
    };
    const checkPublic = async game => {
      const pos = positions(), claims = new Map(h.claims);
      const claim = (p, card) => {
        if (!Number.isInteger(card) || card < 0 || card > 51 || claims.has(p) && claims.get(p) !== card) throw new Error("The table changed an opened card");
        claims.set(p, card);
      };
      game.board.forEach((card, i) => { if (card !== null) claim(pos.board[i], card); });
      if (game.phase === "showdown") for (const [seat, ps] of pos.holes) {
        const s = game.seats[seat];
        if (s && !s.folded) s.cards.forEach((card, i) => { if (card !== null) claim(ps[i], card); });
      }
      for (const [p, card] of claims) {
        if (h.opened.has(p)) { if (h.opened.get(p) !== card) throw new Error("The table changed an opened card"); continue; }
        const got = await publicCard(p);
        if (got === null) continue; // The state can arrive before its proof events. Keep this card face down.
        if (got !== card) throw new Error("The table's opened card does not match the encrypted deck");
        put(h.opened, p, got);
      }
    };
    // Only locally checked board and showdown cards reach the renderer; missing proof is still face down.
    const visible = game => {
      if (!h || h.broken || !h.deal) return { ...game, board: game.board.map(() => null), seats: game.seats.map(s => s ? { ...s, cards: s.cards.map(() => null) } : null) };
      const pos = positions();
      return { ...game, board: game.board.map((_, i) => h.opened.get(pos.board[i]) ?? null), seats: game.seats.map((s, i) => s ?
        { ...s, cards: (pos.holes.get(i) || []).map(p => h.opened.get(p) ?? null) } : null) };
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
        sendOnce("key", { t: "bl-key", n, x: keys[0], b: keys[1], e: keys[2], px: await h.x.sign("hand-key", [h.context, seat, keys[1], keys[2]]), pb: await h.b.sign("board-key", [h.context, seat]), pe: await h.enc.player.sign("encryption-key", [h.context, seat]),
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
        for (const [holder, dealer] of h.complaints) if (dealer === seat && h.split) {
          const key = "piece:" + holder;
          if (!resend(key, true)) sendOnce(key, { t: "bl-piece", n, holder, piece: h.split.pieces.get(holder) });
        }
        if (resend("check", !got.check)) return;
        const bad = [];
        for (const d of people()) {
          if (d === seat) continue;
          const es = h.escrows.get(d);
          if (!es) return;
          let piece = h.publicPieces.get(`${d}:${seat}`) || null;
          try { if (!piece) piece = await E().unseal(h.enc, h.keys.get(d).e, { table, n, dealer: d, holder: seat, commitments: es.commitments }, new Map(es.sealed).get(seat)); } catch { piece = null; }
          if (piece && E().pieceValid(es.commitments, seat, piece, h.keys.get(d).b, es.serverPublic)) h.pieces.set(d, piece);
          // The dealer answers with this piece. No shared ECDH secret ever leaves the page.
          else bad.push(d);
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
        if (!h.deal || game.phase !== "showdown" && !observe(game) || !await bundlesOk(seat, game)) return;
        await checkPublic(game);
        if (h.broken) return;
        const pos = positions(), own = game.seats[seat], owe = view.owe || { b: [], own: [] };
        // Board-key shares: the dealt board cards, or all five once this seat has folded.
        const count = boardCount(game);
        const dealt = own && own.folded && h.foldSent ? pos.board : pos.board.slice(0, count);
        const fresh = dealt.filter(p => !h.sent.b.has(p) && boardCard(p));
        if (fresh.length) {
          const bs = [];
          for (const p of fresh) { h.sent.b.add(p); bs.push([p, await h.b.share(boardCard(p), ctx("board", seat, p))]); }
          sendOnce("b:" + fresh.join(","), { t: "bl-bshares", n, shares: bs });
        }
        for (const [key, was] of h.out) if (key.startsWith("b:")) resend(key, key.slice(2).split(",").some(p => owe.b.includes(Number(p))));
        // Its own two at a showdown it is in.
        if (game.phase === "reveal" && pos.board.every(p => h.opened.has(p)) && own && own.inHand && !own.folded) {
          if (!resend("own", owe.own.length > 0)) {
            const shares = [];
            for (const p of pos.holes.get(seat)) shares.push([p, await h.x.share(deck()[p], ctx("card", seat, p))]);
            sendOnce("own", { t: "bl-own", n, shares });
          }
        }
        // All in: its own two converted to its board key, so the escrow could show them if it goes.
        if (own && own.inHand && !own.folded && own.stack === 0 && h.allinSent && !resend("allin", !got.allin)) {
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
          if (pos.board.slice(0, count).includes(p)) card = boardCard(p);
          else {
            const ds = game.seats[d], conv = h.allins.get(d)?.get(p);
            if (game.phase === "reveal" && pos.board.every(p => h.opened.has(p)) && ds && ds.inHand && !ds.folded && ds.stack === 0 && (pos.holes.get(d) || []).includes(p) && conv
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
    const observePublic = async game => {
      offline = true; // Spectators get anonymous per-hand proofs, never account or device identities.
      if (!await keysOk() || !deck() || !h.root) return;
      if (!h.deal) {
        const first = h.acks.get(people()[0]);
        if (!first) return;
        if (await C().digest(deck()) !== h.root) throw new Error("The public deck does not match its commitment");
        for (const seat of people()) {
          const a = h.acks.get(seat);
          if (!a) return;
          if (a.root !== h.root || a.dealer !== first.dealer || a.inHand.length !== R().SEATS || a.inHand.some((v, i) => v !== first.inHand[i]) || !await C().signatureValid(h.keys.get(seat).x, "ack", [h.context, a.root, a.dealer, a.inHand], a.sig)) throw new Error("The public deal was not agreed by every player");
        }
        h.deal = { dealer: first.dealer, inHand: first.inHand };
      }
      if (game.phase !== "showdown" && !observe(game)) return;
      if (await bundlesOk(-1, game)) await checkPublic(game);
    };
    /** Answers the table's view of this seat (`s.blind` in its state). Returns a promise for any work it started. */
    const act = async (view, seat, game) => {
      if (!view || !h || view.n !== h.n || !h.context || h.cancelled || h.busy || !game) return;
      if (h.broken) throw new Error(h.broken);
      h.busy = true;
      const mine = h;
      try {
        if (seat < 0 || !people().includes(seat) || view.phase === "play" && !h.x) { if (view.phase === "play") await observePublic(game); }
        else await work(view, seat, game);
      } catch (e) { mine.broken = e.message; throw e; } finally { mine.busy = false; for (const msg of deferred.splice(0)) heard(msg); }
      if (mine.broken) throw new Error(mine.broken);
    };
    /** This seat's own cards, by its own reading of where the rules dealt them, once every other seat's share of each is
     * in and checked; else null. */
    const cards = (seat, game) => {
      if (!h || h.broken || !h.deal || !deck() || !h.x || !h.mine || !game || !h.bundlesChecked) return null;
      const holes = positions().holes.get(seat);
      if (!holes) return null;
      return holes.map(p => {
        const others = roster().filter(s => s !== seat).map(s => h.bundles.get(s)?.holes.get(p));
        try { return others.every(Boolean) ? h.x.open(deck()[p], others) : null; } catch { return null; }
      });
    };
    const dispose = () => { if (h) { if (h.x) h.x.dispose(); if (h.b) h.b.dispose(); if (h.enc) h.enc.player.dispose(); } h = null; };
    // A saved public transcript replays the card openings without any player's private key or identity.
    // It proves the agreed deck's openings, not the honesty of the table's unsigned betting or gone markers.
    const checkRecord = async record => {
      offline = true;
      try {
        if (!record || record.v !== 1 || record.kind !== "blind" || record.table !== table || record.context?.table !== table || record.context?.nonce !== record.nonce || !Array.isArray(record.events) || !record.deal || record.deal.inHand.length !== R().SEATS) throw new Error("Not a blind hand record");
        heard({ t: "blind", n: record.nonce, e: record.events });
        offline = true;
        h.deal = record.deal;
        if (h.broken || !h.context || C().canonical(h.context) !== C().canonical(record.context) || !await keysOk() || !deck() || await C().digest(deck()) !== record.root || h.root !== record.root) throw new Error(h.broken || "The recorded deck or keys do not check");
        for (const seat of people()) {
          const a = h.acks.get(seat);
          if (!a || a.root !== h.root || a.dealer !== h.deal.dealer || a.inHand.length !== R().SEATS || a.inHand.some((v, i) => v !== h.deal.inHand[i]) || !await C().signatureValid(h.keys.get(seat).x, "ack", [h.context, h.root, a.dealer, a.inHand], a.sig)) throw new Error("The recorded deal was not agreed by every player");
        }
        if (!await bundlesOk(-1, record.state)) throw new Error(h.broken || "The card bundles are missing");
        await checkPublic(record.state);
        const pos = positions(), required = new Set(h.claims.keys());
        record.state.board.forEach((card, i) => { if (card !== null) required.add(pos.board[i]); });
        if (record.state.phase === "showdown") record.state.seats.forEach((s, seat) => { if (s && !s.folded) s.cards.forEach((card, i) => { if (card !== null) required.add(pos.holes.get(seat)?.[i]); }); });
        if ([...required].some(p => !h.opened.has(p))) throw new Error("A public card is missing its opening proofs");
        return { ok: true, problems: [], opened: h.opened.size, kind: "blind" };
      } catch (e) { return { ok: false, problems: [e.message], opened: h ? h.opened.size : 0, kind: "blind" }; }
    };
    /** Who this page plays, as it checked them: each person's seat, login and whether their identity is known here, new
     * or changed; and, once the deck is agreed, the hand's code to compare by voice. Null before the keys are checked. */
    const identity = () => {
      if (!h || !h.keysChecked) return null;
      const people = [...h.seen.values()];
      return { people, changed: people.filter(p => p.status === "changed").map(p => p.login), code: h.root ? I().code(h.root, people) : "" };
    };
    /** The player at this table trusts a login's new identity (a device of theirs): pinned from now on. */
    const trust = (who) => { if (h) for (const p of h.seen.values()) if (p.login === who) { I().pin(p.login, p.id); p.status = "known"; } };
    return { heard, act, cards, action, visible, checkRecord, identity, trust, dispose, get hand() { return h; } };
  };
  const verify = async record => { const page = create({ table: record && record.table, send: () => {} }); try { return await page.checkRecord(record); } finally { page.dispose(); } };
  BL.pokerBlindSeat = Object.freeze({ create, layout, verify });
})();
