// The Genesis Museum's shows, 1999 to 2009 (timechain-genesis-shows.js has the engine and the kit they are written
// with): the virtual specialist, the dot-com web points, game gold, BitTorrent, distributed hash tables, RPOW, bit
// gold, Liberty Reserve, and in the middle Satoshi Nakamoto, the whitepaper and the genesis block. Each shows how
// its idea works, then where it stands in Bitcoin, in the words of its plaque (timechain-room-genesis.js). Of
// Satoshi it shows what was published under the name and nothing else. People and companies are plain figures and
// plates; no mark of any company is drawn.
(() => {
  "use strict";
  const BL = window.BL;
  const { add, HUE } = BL.timechainGenesisShows;
  const TAU = Math.PI * 2;
  const round = (i, n, rx, ry, c, turn = Math.PI / 2) => { const a = TAU * i / n + turn; return [c[0] + rx * Math.cos(a), c[1] + ry * Math.sin(a), 0.5 * Math.sin(a)]; };

  // The virtual specialist (Keiser and Burns, US patent 5,950,176, 7 September 1999): a program standing in the gap
  // of a price ladder, bids climbing to it and offers stepping down, always quoting one price each way. In
  // Bitcoin: nothing; no source ties it to the design.
  add("keiser", {
    title: "VIRTUAL SPECIALIST · 1999",
    length: 60,
    captions: [
      [0, "Virtual specialist · Keiser and Burns, US patent 5,950,176, granted 7 September 1999"],
      [4.5, "On a trading floor a person, the specialist, stands between the buyers and the sellers. This patent gives that job to a program."],
      [13, "Bids to buy climb toward it from below. Offers to sell step down from above."],
      [20, "The program always shows one price to buy at and one to sell at, and fills the orders itself."],
      [28, "It ran the Hollywood Stock Exchange, a play-money market in film stocks."],
      [34, "A market made by a program rather than a floor."],
      [39, "In Bitcoin: nothing. We found no primary source tying this patent to Bitcoin's design."],
      [47, "It stands here as context, for its era of software markets: a market kept by one company's program, where Bitcoin's ledger has no keeper."]
    ],
    build(S) {
      const rung = (k) => 0.55 + 0.45 * k;
      for (let k = 0; k < 8; k++) { S.act(S.solid(1.5, 0.04, k < 4 ? HUE.blu : HUE.org), [0, rung(k) + (k < 4 ? 0 : 0.5), 0], { at: 4.6 + 0.1 * k }); S.text([1.25, rung(k) + (k < 4 ? 0 : 0.5), 0], 0, `${46 + k + (k < 4 ? 0 : 1)}`, k < 4 ? HUE.blu : HUE.org, { at: 5 + 0.1 * k, size: 0.9 }); }
      const prog = S.card([0, 2.38, 0.3], 3.4, 0.7, HUE.teal, "THE PROGRAM", { at: 6, d: 0.3 });
      prog.label.say(20.4, "buys at 49 · sells at 51").say(39.4, "one company's program");
      S.scene(0, 38.5, () => {
        S.text([-3.6, 0.9, 0], 0, "bids to buy", HUE.blu, { at: 13.4 }); S.text([3.6, 3.75, 0], 0, "offers to sell", HUE.org, { at: 15 });
        for (let i = 0; i < 4; i++) {
          S.courier(S.gem(0.13, HUE.blu), [-4.6 + 0.6 * i, 0.5 + 0.2 * i, 0.3], [-1, 2.1, 0.3], { at: 13.4 + 0.7 * i, every: 2.9, dur: 2, arc: 0.3 });
          S.courier(S.gem(0.13, HUE.org), [4.6 - 0.6 * i, 4.2 - 0.2 * i, 0.3], [1, 2.65, 0.3], { at: 15 + 0.7 * i, every: 2.9, dur: 2, arc: -0.3 });
        }
        S.mark([-2.2, 2.38, 0.3], true, { at: 21.4, size: 1.5 }); S.mark([2.2, 2.38, 0.3], true, { at: 22.4, size: 1.5 });
        S.text([-3.9, 2.38, 0.3], 0, "bid filled", HUE.blu, { at: 21.6 }); S.text([3.9, 2.38, 0.3], 0, "offer filled", HUE.org, { at: 22.6 });
        S.text([-3.4, 3.6, 0], 0, "Hollywood Stock Exchange · film stocks, for play money", HUE.pale, { at: 28.4 });
      });
      S.scene(39, 99, () => {
        S.bitcoin(39);
        S.text([-3.5, 3.4, 0], 0, "no documented link to Bitcoin's design", HUE.pale, { at: 39.6, size: 1.2 });
        S.text([3.6, 1, 0], 0, "context · the era of software markets", HUE.hot, { at: 47.4 });
      });
    }
  });

  // Web points (Beenz and Flooz, 1998 to 2001): two issuers, points and gift money earned or bought and spent at
  // partner stores, and both issuers gone in August 2001 with every balance. In Bitcoin: no issuer to disappear.
  add("dotcom", {
    title: "WEB POINTS · 1998–2001",
    length: 58,
    captions: [
      [0, "Web points · Beenz and Flooz, 1998 to 2001"],
      [3, "The web is booming, and it wants money of its own."],
      [8, "Beenz, from London: points you earn at websites. Flooz, from New York: gift money you buy."],
      [16.5, "Either way you spend them at partner stores, across the web."],
      [23, "Every point is a promise from the company that issued it."],
      [28.5, "In August 2001 both companies ran out of money and closed. The balances went with them."],
      [37, "They showed the demand: people wanted money native to the web. A company's promise was not enough."],
      [45, "In Bitcoin: no company issues the coins, so there is no issuer who can disappear. A balance is an entry in a ledger every node keeps."]
    ],
    build(S) {
      S.scene(0, 44.5, () => {
        [["BEENZ · London, 1998", HUE.teal, -3], ["FLOOZ · New York, 1999", HUE.amb, 3]].forEach(([name, tone, x], side) => {
          const issuer = S.card([x, 3.7, 0], 3.1, 0.6, tone, name, { at: 8.4 + 3.4 * side, d: 0.3 });
          issuer.look(29, 99, S.slab(3.1, 0.6, HUE.grey, 0.3)); issuer.label.say(29, "CLOSED · AUG 2001", HUE.red);
          S.person([x - 1.7, 1.05, 0], "a shopper", HUE.pale, { at: 4 + 0.3 * side });
          const store = S.card([x + 1.2, 1.3, 0], 1.6, 0.6, HUE.blu, "partner store", { at: 16.8 + 0.4 * side, size: 0.9 });
          // The points: out from the issuer to the shopper, a few on to the store, then all of them fallen grey.
          for (let i = 0; i < 7; i++) {
            const held = [x - 2.3 + 0.36 * (i % 4), 2.05 + 0.36 * (i >> 2), 0.4], t = 9.4 + 3.4 * side + 0.35 * i;
            const pt = S.act(S.coin(0.13, tone), [x, 3.3, 0.4], { at: t }).to(t + 0.1, 1.3, held, 0.3);
            if (i < 3) pt.to(17.6 + 0.8 * i + 0.4 * side, 1.4, [store.x - 0.4 + 0.4 * i, 1.9, 0.4], 0.4);
            pt.look(29.6, 99, S.coin(0.13, HUE.grey)).to(29.8 + 0.1 * i, 1.2, [x - 2.3 + 0.5 * i, 0.3, 0.4]);
          }
          S.line([x, 3.35, 0], [x, 2.6, 0], tone, { at: 23.4, out: 29, w: 0.03 });
        });
        S.text([0, 2.75, 0], 0, "a promise from its issuer", HUE.pale, { at: 23.6, out: 29 });
        S.text([0, 2.75, 0], 0, "the balances went with them", HUE.red, { at: 30.6 });
      });
      S.scene(45, 99, () => { S.bitcoin(45); S.peers(45, "no issuer to disappear · a balance is an entry every node keeps"); });
    }
  });

  // Game gold (virtual-world currencies, around 2001): gold earned inside a game world, sold for dollars outside
  // it, measured by an economist, and the company able to print or confiscate it. In Bitcoin: no company holds the
  // ledger.
  add("games", {
    title: "GAME GOLD · 2001",
    length: 59,
    captions: [
      [0, "Game gold · virtual-world currencies, around 2001"],
      [3, "Inside an online game the players earn gold: a number on the game company's server."],
      [10, "Players wanted it enough to pay for it. Game gold and items were sold for real dollars on auction sites."],
      [18.5, "In December 2001 the economist Edward Castronova worked out EverQuest's economy as if it were a country."],
      [27, "The tokens had value because the players agreed that they did."],
      [32, "But they belonged to the game's company, which could print more, or confiscate them, at will."],
      [40, "In Bitcoin: people still choose to value the token, but no company holds the ledger."],
      [47, "Nobody can print coins outside the rules, or take a balance away: every node checks every block against the same rules."]
    ],
    build(S) {
      const world = [-2.6, 2.2, 0], sale = [2.2, 2.2, 0.2], buyer = [5, 1.2, 0];
      S.scene(0, 39.5, () => {
        S.act(S.orb(1.7, HUE.blu, 0.22), world, { at: 3 });
        S.text([world[0], 0.3, 0], 0, "a game world", HUE.pale, { at: 3.4 });
        for (let i = 0; i < 3; i++) S.act(S.figure(HUE.teal), [world[0] - 0.9 + 0.9 * i, 1.7 + 0.2 * (i % 2), 0.4], { at: 3.8 + 0.2 * i, s: 0.6 });
        const gold = Array.from({ length: 6 }, (_, i) => S.act(S.coin(0.14, HUE.gold), [world[0] - 0.9 + 0.36 * i, 2.7 + 0.15 * (i % 2), 0.5], { at: 5 + 0.3 * i }));
        S.card(sale, 2, 0.6, HUE.amb, "auction site", { at: 10.4 }); S.person(buyer, "a buyer", HUE.pale, { at: 10.8 });
        gold[5].to(11.6, 2, [sale[0], 2.9, 0.5], 0.5).to(14.6, 1.6, [buyer[0], 2.3, 0.5], 0.3);
        const cash = S.act(S.solid(0.5, 0.28, HUE.green, 0.05), [buyer[0], 2.3, 0.5], { at: 12.4 }).to(13.4, 1.6, [sale[0], 1.5, 0.5], 0.3).to(15.4, 2, [world[0] + 0.9, 1.2, 0.6], 0.4);
        S.text(cash, -0.36, "dollars", HUE.green);
        S.card([2.2, 3.75, 0.2], 4.6, 0.6, HUE.blu, "Castronova · \"Virtual Worlds\" · Dec 2001", { at: 19, size: 0.95 });
        // The company: more gold printed into the world, and one player's taken away.
        const firm = S.card([world[0], 4.15, 0.2], 3, 0.5, HUE.red, "the game's company", { at: 32.4, size: 0.95 });
        for (let i = 0; i < 6; i++) S.act(S.coin(0.14, HUE.amb), [world[0], 3.9, 0.5], { at: 33.4 + 0.2 * i }).to(33.5 + 0.2 * i, 1, [world[0] - 1 + 0.4 * i, 3.1 + 0.12 * (i % 2), 0.5]);
        S.text([world[0] + 2.2, 3.35, 0.5], 0, "print more", HUE.amb, { at: 34 });
        for (let i = 0; i < 3; i++) gold[i].look(36.6, 99, S.coin(0.14, HUE.red)).to(36.8, 1.2, [firm.x - 0.4 + 0.4 * i, 3.9, 0.5]);
        S.text([world[0] - 2.4, 3.35, 0.5], 0, "confiscate", HUE.red, { at: 36.8 });
      });
      S.scene(40, 99, () => { S.bitcoin(40); S.peers(40, "no company holds the ledger · every node checks the same rules"); });
    }
  });

  // BitTorrent (Bram Cohen, 2 July 2001): a file in eight pieces, five peers each building their own copy from the
  // others and giving back, and one who only takes, choked off. In Bitcoin: incentive written into the protocol.
  add("bittorrent", {
    title: "BITTORRENT · 2001",
    length: 60,
    captions: [
      [0, "BitTorrent · Bram Cohen, 2 July 2001"],
      [3, "A big file, and many people who want it. One server could never feed them all."],
      [9, "So the file is cut into pieces."],
      [13, "Each peer in the swarm fetches pieces from the others, and uploads the pieces it already has."],
      [22, "Peers favour those who give back: tit for tat. Give, and pieces flow to you."],
      [29, "Take without giving, and the others choke you off."],
      [35, "It proved a peer-to-peer system could run on incentives written into the protocol itself."],
      [42, "In Bitcoin: the whitepaper has a section on incentive of its own. Nodes that spend work building blocks are paid by the protocol itself…"],
      [51, "…in new coins and fees. Playing by the rules pays better than breaking them."]
    ],
    build(S) {
      const tones = [HUE.blu, HUE.teal, HUE.green, HUE.gold, HUE.amb, HUE.org, HUE.red, HUE.violet], N = 5, taker = 3;
      const at = (i) => round(i, N, 4.3, 1.25, [0, 1.75, 0], Math.PI / 2 + 0.63);
      S.scene(0, 41.5, () => {
        S.text([0, 4.25, 0], 0, "the file", HUE.pale, { at: 3.4 });
        for (let j = 0; j < 8; j++) S.act(S.solid(0.42, 0.34, tones[j], 0.2), [-1.47 + 0.42 * j, 3.8, 0], { at: 3.2 }).to(9.4, 1, [-1.89 + 0.54 * j, 3.8, 0]);
        for (let i = 0; i < N; i++) {
          const p = at(i), slow = i === taker;
          S.act(S.figure(slow ? HUE.grey : HUE.pale), p, { at: 4 + 0.2 * i });
          if (slow) S.text([p[0], p[1] - 0.55, p[2]], 0, "takes, never gives", HUE.grey, { at: 22.4 }).say(29.4, "choked off", HUE.red);
          // Its copy filling piece by piece, in an order of its own; the taker's stops at two.
          for (let j = 0; j < 8; j++) { const order = (j * 3 + i * 5) % 8; if (slow && order > 1) continue; S.act(S.solid(0.2, 0.2, tones[j], 0.1), [p[0] - 0.77 + 0.22 * j, p[1] + 0.85, p[2]], { at: 14 + 1.9 * order + 0.3 * i }); }
          for (let k = 1; k < 3; k++) { const to = (i + k) % N; if (i === taker || (to === taker && k === 2)) continue; S.courier(S.gem(0.09, tones[(i * 3 + k) % 8]), [p[0], p[1] + 0.6, 0.4], [at(to)[0], at(to)[1] + 0.6, 0.4], { at: 13.6 + 0.5 * i + k, out: to === taker ? 29 : 41, every: 2.4, dur: 1.5, arc: 0.35 }); }
        }
        S.text([0, 1.75, 0.3], 0, "give a piece, get a piece", HUE.gold, { at: 22.4 });
      });
      S.scene(42, 99, () => {
        S.bitcoin(42);
        const row = S.blocks([-2.3, 2.6, 0.2], 5, { at: 43.4, step: 1.6 });
        S.person([0, 0.75, 0.3], "a node that builds blocks", HUE.pale, { at: 43 });
        row.forEach((b, i) => S.act(S.coin(0.16, HUE.gold), [b.x, 2.6, 0.5], { at: 44 + 1.6 * i }).to(44.3 + 1.6 * i, 1.2, [-0.9 + 0.45 * i, 1.55, 0.5], 0.3));
        S.text([3.9, 1.3, 0.3], 0, "paid by the protocol: new coins and fees", HUE.hot, { at: 51.4 });
      });
    }
  });

  // Distributed hash tables (Chord and its kin, 2001): sixteen peers on a ring, each knowing a few others ever
  // further round, and a lookup leaping to the peer that holds a key in ever shorter hops. In Bitcoin: gossip, not
  // lookup.
  add("dht", {
    title: "HASH TABLES · 2001",
    length: 58,
    captions: [
      [0, "Hash tables · Chord and its kin, 2001"],
      [3, "Thousands of peers, no server, and one question: who holds this key?"],
      [9, "Chord puts every peer on a ring, and every key too. A key is kept by the next peer round from its place."],
      [17, "Each peer knows only a few others: its neighbour, and peers ever further round the ring."],
      [25, "A lookup leaps as far as it can without passing the key, then again, in ever shorter hops. A few hops, among thousands."],
      [34.5, "CAN, Pastry and Tapestry did the same that year in other shapes. Kademlia followed in 2002."],
      [41, "In Bitcoin: no hash table. Bitcoin chose gossip over lookup…"],
      [47, "…every node passes every transaction and block on to its peers. Every node holds everything, so there is nothing to look up."]
    ],
    build(S) {
      const N = 16, at = (i, k = 1) => { const a = Math.PI / 2 - TAU * i / N; return [4.4 * k * Math.cos(a), 2.05 + 1.65 * k * Math.sin(a), 0.5 * Math.sin(a)]; }, owner = 11, hops = [0, 8, 10, 11];
      const peers = Array.from({ length: N }, (_, i) => S.act(S.orb(0.19, HUE.teal), at(i), { at: 3.2 + 0.1 * i }));
      for (let i = 0; i < N; i++) S.line(at(i), at(i + 1), HUE.grey, { at: 9.2 + 0.05 * i, w: 0.02 });
      peers.forEach((p, i) => { const d = Math.min(i, N - i); p.look(47.6 + 0.7 * d, 99, S.orb(0.19, HUE.btc)).beat(47.4 + 0.7 * d); });
      S.scene(0, 40.5, () => {
        S.lit(at(10.5, 0.86), HUE.gold, { at: 10.4, r: 0.17 }).beat(32.6);
        S.text(at(10.5, 0.66), 0, "a key", HUE.gold, { at: 10.6 });
        S.act(S.hoop(0.36, HUE.gold, 0.03), at(owner), { at: 13 });
        S.text(at(owner, 1.2), 0, "keeps the key", HUE.gold, { at: 13.2 });
        S.text(at(0, 1.17), 0, "asks", HUE.pale, { at: 17 });
        // What the asker knows: peers 1, 2, 4 and 8 round from it.
        [1, 2, 4, 8].forEach((k, j) => S.line(at(0), at(k), HUE.teal, { at: 17.6 + 0.6 * j, out: 25, w: 0.025 }));
        const leap = S.act(S.gem(0.14, "#ffffff"), at(0), { at: 25.4, out: 34 });
        hops.forEach((h, j) => { if (!j) return; leap.to(24.2 + 2.2 * j, 1.5, at(h), 0.3); S.line(at(hops[j - 1]), at(h), HUE.gold, { at: 24.2 + 2.2 * j, grow: 1.5, w: 0.04 }); S.text(at(h, 0.72), 0, `hop ${j}`, HUE.gold, { at: 25.6 + 2.2 * j }); });
        S.text([0, 2.05, 0], 0, "Chord · CAN · Pastry · Tapestry (2001) · Kademlia (2002)", HUE.pale, { at: 34.8, size: 0.95 });
      });
      S.scene(41, 99, () => {
        S.bitcoin(41);
        S.text([0, 2.3, 0], 0, "gossip, not lookup", HUE.hot, { at: 41.6, size: 1.3 });
        S.text([0, 1.75, 0], 0, "every node hears and keeps everything", HUE.hot, { at: 48 });
        for (const dir of [1, -1]) S.act(S.gem(0.12, "#ffffff"), at(0), { at: 47.4, out: 53.2 }).via(47.5, 0.7, [1, 2, 3, 4, 5, 6, 7, 8].map((h) => at(dir * h)));
      });
    }
  });

  // RPOW (Hal Finney, 15 August 2004): a proof-of-work token traded in at a server for a fresh one, passed on and
  // traded in again, the server sealed in a secure coprocessor whose code anyone could verify. In Bitcoin: no
  // server.
  add("rpow", {
    title: "RPOW · 2004",
    length: 64,
    captions: [
      [0, "RPOW · Hal Finney, 15 August 2004"],
      [3, "A Hashcash stamp proves that work was done. But it can be spent only once."],
      [9, "Finney's reusable proofs of work: send your token to a server…"],
      [14.5, "…and it hands back a fresh one of the same worth, marking the old one spent. One for one."],
      [21, "Now a token can be passed on. Give it to someone, and they trade it in for a fresh one of their own."],
      [29, "But why trust the server? It ran inside an IBM 4758 secure coprocessor, and anyone could verify remotely which code it was running."],
      [38.5, "Transferable proof of work, with a trusted machine in place of a trusted person. But still one server."],
      [46, "In Bitcoin: no server at all. Proof of work secures a ledger that every node keeps."],
      [53, "And Finney was among the first to run Bitcoin, and received the first payment, in block 170, on 12 January 2009."]
    ],
    build(S) {
      const a = [-4.7, 1.3, 0], b = [4.7, 1.3, 0], srv = [0, 2.5, 0], inn = [-0.8, 2.5, 0.4], out = [0.8, 2.5, 0.4], bin = [0, 0.8, 0.4];
      S.scene(0, 45.5, () => {
        S.person(a, "Ann", HUE.pale, { at: 3 }); S.person(b, "Ben", HUE.pale, { at: 20.6 });
        S.act(S.slab(2.6, 1.7, HUE.blu, 0.6, 0.3), srv, { at: 9 }); S.act(S.solid(0.8, 0.5, HUE.teal, 0.2), srv, { at: 9.4 }).beat(13).beat(26.6);
        S.text(srv, 1.1, "THE RPOW SERVER", HUE.pale, { at: 9.4 });
        // One trade-in: the token in, the same one out spent, and a fresh one back to whoever sent it.
        const trade = (from, t, first) => {
          const old = S.act(S.gem(0.2, first ? HUE.amb : HUE.gold), [from[0], 2.4, 0.4], { at: first ? 3.6 : t - 0.2, out: t + 6 }).to(t, 2.4, inn, 0.4).to(t + 3, 1.4, bin);
          old.look(t + 2.6, 99, S.gem(0.2, HUE.grey));
          S.text(old, 0.42, first ? "a token: work done" : "", HUE.amb).say(t + 2.8, "spent", HUE.grey);
          return S.act(S.gem(0.2, HUE.gold), out, { at: t + 3 }).to(t + 3.6, 2.2, [from[0], 2.4, 0.4], 0.4);
        };
        const fresh = trade(a, 10, true);
        S.text(fresh, 0.42, "fresh token", HUE.gold);
        fresh.to(21.6, 2.4, [b[0], 2.4, 0.4], 0.8); fresh.out = 24.4;
        S.text(trade(b, 24.2, false), 0.42, "Ben's fresh token", HUE.gold);
        // The lenses on it: anyone checking which code it runs.
        for (let i = 0; i < 3; i++) { const q = [-2.6 + 2.6 * i, 4, 0.3]; S.act(S.hoop(0.24, HUE.green, 0.03), q, { at: 29.6 + 0.5 * i }); S.line(q, [-0.6 + 0.6 * i, 3.35, 0.2], HUE.green, { at: 30.2 + 0.5 * i, w: 0.025 }); }
        S.text([3.4, 4, 0.3], 0, "anyone can verify its code", HUE.green, { at: 31.4 });
        S.text(srv, -1.1, "IBM 4758 secure coprocessor", HUE.pale, { at: 29.4 }).say(38.8, "still one server", HUE.red);
      });
      S.scene(46, 99, () => {
        S.bitcoin(46);
        const net = S.net([0, 2.2, 0], 1.2, 8, HUE.btc, { at: 46.4 });
        net.nodes.forEach((n, i) => n.beat(48 + 0.3 * i));
        S.text([0, 0.3, 0], 0, "no server · proof of work secures a ledger every node keeps", HUE.hot, { at: 47 });
        net.nodes[1].look(53.4, 99, S.orb(0.2, HUE.gold)).beat(53.6);
        S.text([net.pts[1][0] + 2.9, net.pts[1][1] + 0.35, 0], 0, "Finney: among the first to run a node", HUE.gold, { at: 53.6 });
        S.text([-3.6, 3.5, 0], 0, "block 170 · 12 Jan 2009 · the first payment, to Finney", HUE.gold, { at: 56.4 });
      });
    }
  });

  // Bit gold (Nick Szabo, posted December 2005): a challenge worked into a solution, the solution time-stamped and
  // entered in a title registry as its finder's, and the next challenge grown from it; each piece of its own cost
  // in work (drawn as its own size). In Bitcoin: named by Satoshi; the chain of work without the registry or the
  // uneven pieces, the difficulty adjusting.
  add("bitgold", {
    title: "BIT GOLD · 2005",
    length: 68,
    captions: [
      [0, "Bit gold · Nick Szabo, posted December 2005"],
      [3, "Szabo says he conceived it in 1998. It starts with a challenge: a string of bits."],
      [9.5, "Work on it until you find a solution: a proof of work, costly to make and easy to check."],
      [17, "Time-stamp the solution, and enter it in a distributed title registry as its finder's property."],
      [25, "The next challenge grows out of that solution. So the proofs form a chain that nobody can forge."],
      [33, "Each solved puzzle is a piece of bit gold: scarce, because it cost work."],
      [38.5, "But each piece cost a different amount of work, so pieces were not interchangeable. And the registry still needed trust."],
      [47, "In Bitcoin: Satoshi named Bitgold beside b-money in 2010. The chain of proofs of work is here: each block builds on the last."],
      [57, "But the work secures the ledger, not the coin. Difficulty adjusts to keep pace, every bitcoin is alike, and the chain is the registry."]
    ],
    build(S) {
      const size = [0.9, 1.5, 0.7, 1.2], owners = ["Ann", "Ben", "Cy"], at = (k) => [-4.4 + 2.5 * k, 1.1 + 0.42 * k, 0.2];
      S.scene(0, 46.5, () => {
        const reg = S.text([-3.6, 4, 0], 0, "TITLE REGISTRY", HUE.pale, { at: 17.4 });
        for (let k = 0; k < 4; k++) {
          const p = at(k), t = k === 0 ? 3.6 : 20 + 3.2 * k, done = k < 3;
          S.card([p[0], p[1] + 0.95, 0.2], 1.7, 0.45, HUE.blu, k ? "next challenge" : "challenge", { at: t, size: 0.9 });
          if (k) S.line([p[0] - 2.5 + 0.35, p[1] - 0.42 + 0.25, 0.2], [p[0] - 0.75, p[1] + 0.8, 0.2], HUE.gold, { at: t - 0.6, w: 0.035 });
          if (!done) { S.act(S.gem(0.3, HUE.pale, 0.3), p, { at: t + 0.6, s: size[k] }); S.text([p[0], p[1] - 0.6, 0.2], 0, "still being worked", HUE.pale, { at: t + 1 }); continue; }
          const tw = k === 0 ? 10 : t + 0.8;
          for (let j = 0; j < 4; j++) S.courier(S.gem(0.07, HUE.grey), p, [p[0] - 0.9 + 0.6 * j, p[1] - 0.9, 0.5], { at: tw + 0.2 * j, out: tw + (k ? 1.8 : 4.4), every: 0.9, dur: 0.8 });
          const nug = S.lit(p, HUE.gold, { at: tw + (k ? 1.8 : 4.4), r: 0.3, s: size[k] }).beat(39 + 0.6 * k);
          S.act(S.hoop(0.5, HUE.teal, 0.03), p, { at: k ? tw + 2.4 : 17.4, s: size[k] });
          S.text(nug, -0.5 - 0.22 * size[k], k ? `${owners[k]}'s` : "solution", HUE.gold).say(17.6, `time-stamped · ${owners[k]}'s`);
          S.text([-3.6, 3.62 - 0.36 * k, 0], 0, `piece ${k + 1}: ${owners[k]}`, HUE.teal, { at: k ? tw + 2.6 : 19 });
        }
        reg.say(38.8, "TITLE REGISTRY · must be trusted", HUE.red);
        S.text([1.2, 4.1, 0], 0, "pieces of different cost: not interchangeable", HUE.red, { at: 39.4 });
      });
      S.scene(47, 99, () => {
        S.bitcoin(47);
        S.blocks([-2.9, 2.5, 0.2], 6, { at: 48.4, step: 1 });
        S.text([0, 3.35, 0.2], 0, "each block builds on the last", HUE.hot, { at: 50 });
        for (let i = 0; i < 6; i++) S.act(S.coin(0.2, HUE.btc), [-2 + 0.8 * i, 1.2, 0.3], { at: 57.4 + 0.15 * i });
        S.text([0, 0.6, 0.3], 0, "difficulty adjusts · every coin like every other · the chain is the registry", HUE.hot, { at: 58.4 });
      });
    }
  });

  // Liberty Reserve (Costa Rica, 2006): every account hanging from one hub, its own units moving between them with
  // no questions asked, and the hub seized in May 2013 with every account under it. In Bitcoin: no hub.
  add("lr", {
    title: "LIBERTY RESERVE · 2006",
    length: 56,
    captions: [
      [0, "Liberty Reserve · Costa Rica, 2006"],
      [3, "One company, and every account hanging from it."],
      [8, "It issued its own units: LR dollars and LR euros."],
      [14, "They moved from account to account with little or no check on who anyone was."],
      [22, "In May 2013 the United States shut it down, and charged its founder with running a six-billion-dollar laundering operation."],
      [31, "The hub went dark, and every account under it. The founder was sentenced in 2016."],
      [38, "Satoshi wrote in 2009 that central control is what doomed the e-currencies before Bitcoin. Liberty Reserve proved it again."],
      [46, "In Bitcoin: there is no hub to seize and no issuer to charge. Take any node away, and the rest carry on."]
    ],
    build(S) {
      const hub = [0, 3.5, 0], N = 8, at = (i) => [-4.9 + 1.4 * i, 1.5 + 0.5 * Math.cos(i * 2.1), 0.4 * Math.sin(i * 1.3)];
      S.scene(0, 45.5, () => {
        const h = S.card(hub, 3.6, 0.8, HUE.blu, "LIBERTY RESERVE · the hub", { at: 3, d: 0.4 });
        h.look(22.4, 31, S.slab(3.6, 0.8, HUE.red, 0.4)).look(31, 99, S.slab(3.6, 0.8, HUE.grey, 0.4)); h.label.say(22.4, "SEIZED · MAY 2013", HUE.red);
        S.line([-2.2, 4.1, 0.4], [2.2, 2.9, 0.4], HUE.red, { at: 23, w: 0.06, grow: 0.8 }); S.line([-2.2, 2.9, 0.4], [2.2, 4.1, 0.4], HUE.red, { at: 23.6, w: 0.06, grow: 0.8 });
        for (let i = 0; i < N; i++) {
          const p = at(i);
          S.act(S.orb(0.24, HUE.teal), p, { at: 4 + 0.2 * i }).look(31 + 0.25 * i, 99, S.orb(0.24, HUE.grey));
          S.line([-1.6 + 0.45 * i, 3.1, 0], p, HUE.grey, { at: 4.6 + 0.2 * i, w: 0.022 });
          S.courier(S.gem(0.1, i % 2 ? HUE.gold : HUE.amb), p, [-1.6 + 0.45 * i, 3.1, 0], { at: 8.6 + 0.4 * i, out: 22.4, every: 3.2, dur: 1.4 });
          S.courier(S.gem(0.1, i % 2 ? HUE.gold : HUE.amb), [-1.6 + 0.45 * ((i + 3) % N), 3.1, 0], at((i + 3) % N), { at: 10 + 0.4 * i, out: 22.4, every: 3.2, dur: 1.4 });
        }
        S.text([-4, 2.75, 0], 0, "LR dollars · LR euros", HUE.gold, { at: 8.4, out: 22 });
        S.text([3.6, 2.75, 0], 0, "who is who? not asked", HUE.pale, { at: 14.4, out: 22 });
        S.text([0, 0.3, 0], 0, "every account dark with its hub", HUE.red, { at: 32, out: 38 });
        S.text([0, 0.3, 0], 0, "Satoshi, Feb 2009: their centrally controlled nature doomed them", HUE.hot, { at: 38.4 });
      });
      S.scene(46, 99, () => {
        S.bitcoin(46);
        const net = S.net([0, 2.2, 0], 1.25, 9, HUE.btc);
        net.nodes[2].out = 50; net.nodes[2].look(49, 99, S.orb(0.2, HUE.grey));
        net.nodes.forEach((n, i) => { if (i !== 2) n.beat(51 + 0.3 * i); });
        S.text([0, 0.3, 0], 0, "no hub · take a node away and the rest carry on", HUE.hot, { at: 47 });
      });
    }
  });

  // Satoshi Nakamoto: what was published under the name, in date order along one line, and nothing else. The name
  // stands on a plate with no figure and no face. In Bitcoin: the paper, the open code, the first block.
  add("satoshi", {
    title: "SATOSHI NAKAMOTO · 2008–2011",
    length: 78,
    captions: [
      [0, "Satoshi Nakamoto · 2008 to 2011"],
      [3, "A name, signed to the whitepaper and the first Bitcoin software. Who stood behind it, one person or several, is not known, and this room does not guess."],
      [12.5, "What is known is what was published under the name. 18 August 2008: the domain bitcoin.org is registered."],
      [20, "31 October 2008: the whitepaper goes to the cryptography mailing list."],
      [26, "3 January 2009: the genesis block, carrying that day's headline from The Times."],
      [33, "8 January 2009: Bitcoin 0.1 is announced to the same list. Block 1 follows the next day."],
      [40, "For two years Satoshi writes the code, and answers the list and the forum."],
      [46.5, "12 December 2010: the last forum post. The software passes to Gavin Andresen and the other developers."],
      [54.5, "Emails their recipients have since published run on to April 2011. Then, in effect, nothing more."],
      [62, "In Bitcoin: what the name left is all of it. The paper, the open code, the first block…"],
      [70, "…and a network that has run on without its author ever since."]
    ],
    build(S) {
      const y = 1.7, marks = [[-5, 13, "18 AUG 2008", "bitcoin.org registered"], [-3, 20.4, "31 OCT 2008", "the whitepaper"], [-1, 26.4, "3 JAN 2009", "the genesis block"], [1, 33.4, "8 JAN 2009", "Bitcoin 0.1 · block 1 next day"], [3.2, 47, "12 DEC 2010", "last forum post"], [5, 55, "APR 2011", "last known emails"]];
      S.card([0, 3.75, 0], 4.4, 0.8, HUE.amb, "SATOSHI NAKAMOTO", { at: 3, size: 1.4 });
      S.text([0, 3.05, 0], 0, "a pseudonym · identity unknown", HUE.pale, { at: 5 });
      S.scene(0, 61.5, () => {
        S.line([-5.4, y, 0], [5.4, y, 0], HUE.teal, { at: 12.6, grow: 42, w: 0.04 });
        marks.forEach(([x, t, date, what], i) => {
          const up = i % 2 ? -1 : 1;
          S.lit([x, y, 0.2], i === 2 ? HUE.btc : HUE.gold, { at: t, r: 0.2 }).beat(t + 0.6);
          S.text([x, y + up * 0.52, 0.2], 0, date, HUE.gold, { at: t + 0.2 }); S.text([x, y + up * 0.9, 0.2], 0, what, HUE.pale, { at: t + 0.5, size: 0.95 });
        });
        // The two years between: code, the list and the forum.
        for (let i = 0; i < 5; i++) S.courier(S.solid(0.26, 0.18, [HUE.teal, HUE.pale, HUE.blu][i % 3], 0.05), [1.3 + 0.35 * i, y, 0.3], [1.5 + 0.35 * i, y + 0.7 + 0.12 * (i % 2), 0.3], { at: 40.4 + 0.3 * i, out: 47, every: 1.6, dur: 1.3 });
        S.text([2.1, y - 0.5, 0.3], 0, "code · list · forum", HUE.teal, { at: 40.6, out: 46.6 });
        S.text([2.6, y - 1.35, 0], 0, "handed on to Gavin Andresen and the developers", HUE.pale, { at: 49, size: 0.95 });
      });
      S.scene(62, 99, () => {
        S.bitcoin(62);
        ["the paper", "the open code", "block 0"].forEach((words, i) => S.card([-4 + 2.4 * i, 1.9, 0.2], 2.1, 0.7, HUE.btc, words, { at: 62.6 + 0.8 * i }));
        const net = S.net([3.9, 1.9, 0], 0.85, 7, HUE.btc, { at: 70 });
        net.pts.forEach((q, i) => S.courier(S.gem(0.08, "#ffffff"), q, net.pts[(i + 1) % 7], { at: 71 + 0.2 * i, every: 1.4, dur: 1.1 }));
      });
    }
  });

  // The whitepaper (31 October 2008): nine pages that join the room's pieces: coins as chains of signatures, a
  // timestamp chain of proof of work to say which transfer came first, the longest chain (the one with the most work) as the record, and its
  // eight references. In Bitcoin: the design itself; the network nine weeks later.
  add("whitepaper", {
    title: "THE WHITEPAPER · 2008",
    length: 84,
    captions: [
      [0, "The whitepaper · Satoshi Nakamoto, 31 October 2008"],
      [3, "Nine pages, posted to the cryptography mailing list: \"a purely peer-to-peer version of electronic cash\"."],
      [11, "It joins pieces that already stood in this room. First, signatures: a coin is a chain of them, each owner signing it over to the next."],
      [21, "But a signature cannot stop the same coin being signed over twice. Something has to say which transfer came first."],
      [29, "So, second, a timestamp chain. Nodes gather transactions into a block and stamp it by proof of work, each block holding the hash of the one before."],
      [39.5, "Third, a rule: the longest chain, the one with the most work, is the record. To rewrite it, an attacker must redo the work and outrun everyone."],
      [48.5, "Honest nodes win for as long as they hold most of the CPU power."],
      [54, "Eight references stand at its foot: b-money, Massias and others, Haber and Stornetta three times, Hashcash, Merkle, and Feller on probability."],
      [64, "In Bitcoin: this is the design, whole. Signatures for ownership, a chain of proof of work for order, the chain with the most work for agreement."],
      [73.5, "What was missing was the network, nine weeks away: the genesis block is dated 3 January 2009."]
    ],
    build(S) {
      const page = [-4.6, 2.3, 0];
      for (let i = 2; i >= 0; i--) S.act(S.slab(1.7, 2.3, HUE.pale, 0.06, 0.3 + 0.15 * (2 - i)), [page[0] + 0.1 * i, page[1] + 0.07 * i, -0.15 * i], { at: 3 + 0.2 * i });
      for (let i = 0; i < 7; i++) S.act(S.solid(i ? 1.25 - 0.2 * (i % 3) : 1, 0.07, i ? HUE.pale : HUE.btc), [page[0] - (i ? 0.1 * (i % 3) : 0), page[1] + 0.85 - 0.26 * i, 0.1], { at: 3.6 + 0.1 * i });
      S.text(page, 1.45, "Bitcoin: A Peer-to-Peer", HUE.hot, { at: 4 }); S.text(page, -1.42, "9 pages · 31 Oct 2008", HUE.pale, { at: 4.6 });
      // First: a coin as a chain of signatures, and the same coin signed over twice.
      S.scene(11, 28.5, () => {
        ["owner 1", "owner 2", "owner 3"].forEach((who, i) => {
          const p = [-1.5 + 2.6 * i, 2.9, 0.2];
          S.card(p, 1.7, 0.7, HUE.teal, who, { at: 11.6 + 1.8 * i });
          if (i) { S.line([p[0] - 1.7, 2.9, 0.2], [p[0] - 0.9, 2.9, 0.2], HUE.gold, { at: 11.4 + 1.8 * i, w: 0.045 }); S.act(S.hoop(0.2, HUE.gold, 0.03), [p[0] - 1.3, 2.9, 0.35], { at: 12 + 1.8 * i }); }
        });
        S.text([1.1, 3.6, 0.2], 0, "each signs the coin over to the next", HUE.gold, { at: 15 });
        S.line([1.5, 2.5, 0.2], [2.8, 1.5, 0.2], HUE.red, { at: 21.6, w: 0.045 }); S.act(S.hoop(0.2, HUE.red, 0.03), [2.15, 2, 0.35], { at: 22.2 });
        S.card([3.7, 1.3, 0.2], 1.7, 0.7, HUE.red, "someone else", { at: 22.6 });
        S.text([1.1, 0.6, 0.2], 0, "the same coin, signed over twice: which came first?", HUE.red, { at: 23.4 });
      });
      // Second and third: the chain of blocks, and an attacker's shorter one falling behind.
      S.scene(29, 53.5, () => {
        const row = S.blocks([-2.1, 2.9, 0.2], 6, { at: 30, step: 2.4, pitch: 1.3 });
        row.forEach((b, i) => { for (let k = 0; k < 2; k++) S.act(S.gem(0.08, HUE.teal), [b.x - 0.3 + 0.6 * k, 4.1, 0.5], { at: 29.6 + 2.4 * i, out: 30.6 + 2.4 * i }).to(29.7 + 2.4 * i, 0.8, [b.x, 2.9, 0.5]); });
        S.text([1.1, 3.75, 0.2], 0, "transactions → a block → proof of work → the next block", HUE.hot, { at: 31, out: 39.4 }).say(39.6, "the chain with the most work is the record");
        S.text([1.1, 3.75, 0.2], 0, "the chain with the most work is the record", HUE.hot, { at: 39.8 });
        S.line([row[1].x + 0.3, 2.5, 0.2], [row[2].x - 0.2, 1.75, 0.3], HUE.red, { at: 40.4, w: 0.035 });
        S.blocks([row[2].x + 0.1, 1.5, 0.3], 2, { at: 41, step: 3.4, pitch: 1.3, color: HUE.red });
        S.text([row[3].x + 1.7, 0.75, 0.3], 0, "an attacker's chain: redoing the work, falling behind", HUE.red, { at: 42 });
      });
      // The eight references.
      S.scene(54, 63.5, () => {
        ["[1] b-money", "[2] Massias et al.", "[3] [4] [5] Haber & Stornetta", "[6] Hashcash", "[7] Merkle", "[8] Feller"].forEach((ref, i) => {
          const p = [-0.6 + 3.6 * (i % 2), 3.5 - 1.05 * (i >> 1), 0.2];
          S.card(p, 3.3, 0.6, i === 0 || i === 3 || i === 4 || i === 2 ? HUE.gold : HUE.blu, ref, { at: 54.4 + 0.8 * i, size: 0.95 });
        });
        S.text([1.2, 0.5, 0.2], 0, "in gold: the ones with plinths in this room", HUE.gold, { at: 59.4 });
      });
      S.scene(64, 99, () => {
        S.bitcoin(64);
        [["signatures", "ownership"], ["chain of proof of work", "order"], ["the chain with the most work", "agreement"]].forEach(([what, gives], i) => { S.card([-0.4, 3.45 - 0.75 * i, 0.2], 3.6, 0.6, HUE.btc, what, { at: 64.6 + 1.6 * i }); S.text([3.3, 3.45 - 0.75 * i, 0.2], 0, `→ ${gives}`, HUE.hot, { at: 65.2 + 1.6 * i, size: 1.2 }); });
        S.lit([1.2, 0.6, 0.3], HUE.btc, { at: 74, r: 0.24 }).beat(75);
        S.text([1.2, 0.6, 0.3], 0.5, "3 JAN 2009 · the genesis block", HUE.hot, { at: 74.2 });
      });
    }
  });

  // The genesis block (3 January 2009): its header's six fields, the hash they make, its one transaction and the
  // headline in it; every value the block's own, as its plaque has them. In Bitcoin: the first link.
  add("genesis", {
    title: "BLOCK 0 · 3 JAN 2009",
    length: 72,
    captions: [
      [0, "Block 0 · the genesis block, 3 January 2009"],
      [3, "A block's header has six fields. Here is the first block's."],
      [9.5, "Previous block: all zeros. There was none before it."],
      [15, "Time: 3 January 2009, 18:15:05 UTC. Bits: the target, at the easiest difficulty. Nonce: 2083236893, the number that made it work."],
      [24.5, "Hash the header twice, and out comes a hash below the target, starting with ten zero digits: the proof of work."],
      [33, "The block holds one transaction: fifty new bitcoin, paid to one address. The software never lets anyone spend them."],
      [42, "And in that transaction, a line of text: a headline from that morning's Times. It proves the block was not made earlier."],
      [51, "In Bitcoin: this is the first link of the chain. Block 1 followed six days later, on 9 January, holding this block's hash."],
      [61, "Every block since holds the hash of the one before it, all the way back to this one."]
    ],
    build(S) {
      const fields = [["version", "1", 3.6], ["previous block", "0000000000000000…0000", 9.8], ["merkle root", "4a5e1e4b… · its one transaction's ID", 5.4], ["time", "2009-01-03 18:15:05 UTC", 15.4], ["bits", "0x1d00ffff", 18.4], ["nonce", "2083236893", 21]];
      S.scene(0, 50.5, () => {
        S.act(S.slab(6.6, 2.95, HUE.btc, 0.2, 0.3), [-2.3, 2.5, 0], { at: 3 });
        S.text([-2.3, 4.2, 0], 0, "BLOCK 0 · HEADER", HUE.hot, { at: 3.2, size: 1.2 });
        fields.forEach(([name, value, t], i) => { const row = 3.62 - 0.45 * i; S.text([-4.55, row, 0.2], 0, name, HUE.pale, { at: 3.6 + 0.3 * i }); S.text([-1.2, row, 0.2], 0, value, HUE.gold, { at: t, size: 1.15 }); });
        S.line([1.05, 2.25, 0.2], [1.6, 2.25, 0.2], HUE.green, { at: 25, w: 0.05, grow: 1 });
        S.text([3.7, 2.65, 0.2], 0, "its hash (SHA-256, twice)", HUE.pale, { at: 26 });
        S.text([3.7, 2.25, 0.2], 0, "000000000019d668…60a8ce26f", HUE.green, { at: 26.2, size: 1.2 });
        S.text([3.7, 1.85, 0.2], 0, "below the target: the proof of work", HUE.green, { at: 28 });
        S.card([3.7, 3.85, 0.2], 4.2, 0.6, HUE.teal, "1 transaction · 50 BTC · unspendable", { at: 33.4, size: 0.95 });
        S.text([3.7, 3.35, 0.2], 0, "to 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", HUE.teal, { at: 35, size: 0.85 });
        S.text([0.6, 0.7, 0.4], 0, "The Times 03/Jan/2009 Chancellor on brink of second bailout for banks", HUE.ink, { at: 42.4, plate: true, size: 1.05 });
      });
      S.scene(51, 99, () => {
        S.bitcoin(51);
        const row = S.blocks([-4.2, 2.4, 0.2], 7, { at: 51.6, step: 1.3, pitch: 1.4, names: ["block 0", "block 1", "2", "3", "4", "…", "today"] });
        row[0].beat(52.4);
        S.text([row[0].x, 3.2, 0.2], 0, "3 Jan 2009", HUE.gold, { at: 52 }); S.text([row[1].x, 3.2, 0.2], 0, "9 Jan 2009", HUE.gold, { at: 53.4 });
        S.text([row[0].x + 0.7, 1.35, 0.2], 0, "↑ holds block 0's hash", HUE.hot, { at: 55, size: 0.95 });
        S.text([1.2, 0.6, 0.2], 0, "every block holds the hash of the one before", HUE.hot, { at: 61.4 });
      });
    }
  });
})();
