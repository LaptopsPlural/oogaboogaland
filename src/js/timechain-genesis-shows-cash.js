// The Genesis Museum's shows, 1992 to 1998 (timechain-genesis-shows.js has the engine and the kit they are written
// with): the cypherpunks' list, Hughes's manifesto, CyberCash, the Cyphernomicon, the NSA's survey of electronic
// cash, e-gold, Hashcash, Szabo's smart contracts and property titles, and b-money. Each shows how its idea works,
// then where it stands in Bitcoin, in the words of its plaque (timechain-room-genesis.js). People and companies are
// plain figures and plates; no mark of any company is drawn.
(() => {
  "use strict";
  const BL = window.BL;
  const { add, HUE } = BL.timechainGenesisShows;
  const TAU = Math.PI * 2;
  const round = (i, n, rx, ry, c, turn = Math.PI / 2) => { const a = TAU * i / n + turn; return [c[0] + rx * Math.cos(a), c[1] + ry * Math.sin(a), 0.5 * Math.sin(a)]; };

  // The cypherpunks' mailing list (from September 1992): the founders' first meeting, then voices posting to one
  // list, Hashcash and b-money among the posts. In Bitcoin: the whitepaper cites both, and Hal Finney of the list
  // received the first bitcoin sent.
  add("cypherpunks", {
    title: "CYPHERPUNKS · 1992",
    length: 56,
    captions: [
      [0, "Cypherpunks · the mailing list, from September 1992"],
      [3, "September 1992, the Bay Area: Eric Hughes, Timothy C. May and John Gilmore hold a first meeting. Jude Milhon names them cypherpunks."],
      [12, "A mailing list follows. Anyone on it can post; everyone reads, and replies."],
      [18, "Anonymous remailers and digital cash schemes are announced here, and picked apart."],
      [24.5, "In 1997 Adam Back posts Hashcash to the list. In 1998 comes Wei Dai's b-money."],
      [32, "The list was the room where the pieces were argued out. What it lacked was the design that joined them."],
      [39, "In Bitcoin: the whitepaper cites both: b-money as reference [1], Hashcash as reference [6]."],
      [47, "And Hal Finney, a cypherpunk since the early days, got the first bitcoin ever sent."]
    ],
    build(S) {
      const names = ["Hughes", "May", "Gilmore"], posts = ["anonymous remailers", "Re: anonymous remailers", "digital cash", "Re: digital cash"];
      S.scene(0, 38.5, () => {
        for (let i = 0; i < 7; i++) {
          const p = round(i, 7, 5, 1.35, [0, 1.6, 0], Math.PI / 2 + Math.PI / 7), v = S.act(S.figure(i < 3 ? HUE.amb : HUE.teal), p, { at: i < 3 ? 3.4 + 0.4 * i : 12.2 + 0.2 * i });
          if (i < 3) S.text(v, -0.55, names[i], HUE.amb);
          S.courier(S.gem(0.1, i < 3 ? HUE.amb : HUE.teal), [p[0], p[1] + 0.3, p[2]], [0, 2.2, 0.4], { at: 13 + 0.7 * i, every: 4.9, dur: 1.4, arc: 0.3 });
        }
        S.text([0, 3.9, 0], 0, "THE LIST", HUE.pale, { at: 12.4, size: 1.2 });
        posts.forEach((words, i) => S.card([0, 1 + 0.48 * i, 0.3], 3.2, 0.4, HUE.blu, words, { at: 14 + 1.6 * i, size: 0.95 }));
      });
      // The two posts the whitepaper would cite, kept when the rest have gone.
      const cited = [["Hashcash · Adam Back, 1997", "[6]", 24.8], ["b-money · Wei Dai, 1998", "[1]", 27.6]].map(([words, ref, t], i) => {
        const c = S.card([0, 2.92 + 0.48 * i, 0.3], 3.2, 0.4, HUE.gold, words, { at: t, size: 0.95 }).to(39.4, 1.6, [-2.9, 1.7 + 0.9 * i, 0.3]);
        c.beat(t + 0.6);
        S.line([-1.2, 1.7 + 0.9 * i, 0.3], [1.6, 2.15, 0.3], HUE.gold, { at: 41.2 + 0.6 * i, w: 0.035, grow: 1 });
        S.text([0.2, 1.75 + 0.8 * i, 0.3], 0.2, ref, HUE.gold, { at: 42 + 0.6 * i, size: 1.3 });
        return c;
      });
      S.scene(39, 99, () => {
        S.bitcoin(39);
        S.card([3.2, 2.15, 0.3], 2.9, 1.5, HUE.btc, "THE WHITEPAPER · 2008", { at: 40.4 });
        S.text([0, 0.9, 0], 0, "Hal Finney, cypherpunk · block 170, 12 Jan 2009: the first payment", HUE.gold, { at: 47.4 });
        S.text([0, 0.45, 0], 0, "Satoshi, on b-money: it appeared \"on Cypherpunks\"", HUE.hot, { at: 50.4 });
      });
      return cited;
    }
  });

  // A Cypherpunk's Manifesto (Eric Hughes, 9 March 1993): code written line by line and given away, and a wall of
  // glass bricks going up from it, course by course. In Bitcoin: the software released the same way, under a pen
  // name; its ledger public, its privacy in keys with no names.
  add("hughes93", {
    title: "THE MANIFESTO · 1993",
    length: 56,
    captions: [
      [0, "A Cypherpunk's Manifesto · Eric Hughes, 9 March 1993"],
      [3, "Privacy in an open society needs anonymous transaction systems, the manifesto says."],
      [10, "Nobody is going to hand them over. The people who want them have to write the software themselves…"],
      [18, "…and give it away. \"Cypherpunks write code.\""],
      [25, "Line by line and brick by brick, the tools go up: privacy is built, not asked for."],
      [32, "It set the rule that the tools must exist, in the open. What was still missing was a money they could carry."],
      [39, "In Bitcoin: in 2009 the software was released the same way, free and open, under a pen name never tied to a real person."],
      [47, "Its ledger, though, is public: the privacy comes from keys with no names on them."]
    ],
    build(S) {
      const screen = [-3.7, 2.2, 0];
      S.act(S.slab(2.9, 2.7, "#2b3350", 0.12, 0.8), screen, { at: 3 });
      const head = S.text(screen, 1.62, "anonymous transaction systems", HUE.pale, { at: 3.6 }).say(10.4, "write the software yourselves").say(39.4, "Bitcoin 0.1 · January 2009 · open source", HUE.hot);
      // The code, a line at a time, and for each line a brick of the wall.
      for (let i = 0; i < 9; i++) S.act(S.solid(0.9 + 0.55 * ((i * 5) % 4), 0.09, i % 4 === 0 ? HUE.amb : HUE.teal), [screen[0] - 1.15 + (0.45 + 0.275 * ((i * 5) % 4)) + 0.2 * (i % 2), screen[1] + 1.05 - 0.26 * i, 0.12], { at: 10.6 + 0.8 * i });
      S.scene(0, 38.5, () => {
        S.person([2.9, 1.15, -0.5], "you", HUE.pale, { at: 4.4 });
        for (let row = 0; row < 4; row++) for (let col = 0; col < 5; col++) {
          const n = row * 5 + col, p = [0.9 + 0.98 * col + (row % 2 ? 0.25 : -0.25), 0.75 + 0.5 * row, 0.3], t = 19 + 0.55 * n;
          S.act(S.slab(0.9, 0.44, n % 3 ? HUE.teal : HUE.blu, 0.3, 0.45), [p[0], 4.3, 0.3], { at: t }).to(t + 0.1, 0.8, p);
        }
        S.text([2.9, 3.35, 0.3], 0, "\"Cypherpunks write code.\"", HUE.gold, { at: 20, size: 1.3 });
        for (let i = 0; i < 4; i++) S.courier(S.solid(0.34, 0.26, HUE.teal, 0.05), [screen[0], 3.3, 0.3], [-5.6 + 3.4 * i, 4.4, 0.3], { at: 18.4 + 0.4 * i, out: 30, every: 2.6, dur: 1.8, arc: 0.3 });
      });
      S.scene(39, 99, () => {
        S.bitcoin(39);
        const net = S.net([2.7, 2.05, 0], 1.25, 7, HUE.btc, { at: 40 });
        net.pts.forEach((q, i) => S.courier(S.solid(0.3, 0.24, HUE.hot, 0.05), [screen[0] + 1.3, 2.2, 0.3], q, { at: 41 + 0.5 * i, every: 3.6, dur: 1.6, arc: 0.4 }));
        S.text([2.7, 3.65, 0], 0, "free for anyone to run · written under a pen name", HUE.hot, { at: 41.4 });
        S.text([2.7, 0.3, 0], 0, "a public ledger · privacy from keys with no names", HUE.hot, { at: 47.4 });
      });
      return head;
    }
  });

  // CyberCash (Reston, Virginia, August 1994): card details sealed in the buyer's wallet for the company's gateway
  // alone, sent to the shop, which passes them on unopened to the gateway and so to the banks (RFC 1898); then
  // CyberCoin's cents, then the gateway dark in 2001. In Bitcoin: no gateway.
  add("cybercash", {
    title: "CYBERCASH · 1994",
    length: 67,
    captions: [
      [0, "CyberCash · Reston, Virginia, founded August 1994"],
      [3, "The web is new, and card payments have to cross it safely."],
      [8.5, "CyberCash puts a wallet on the buyer's PC. It seals the card details so only its gateway can open them."],
      [17, "The shop passes them on unopened. The gateway checks with the banks and tells the shop the payment is good."],
      [25.5, "In 1996 came CyberCoin: micropayments, a few cents for a page."],
      [32, "It proved people would pay online. But every payment passed through one company's gateway."],
      [39, "CyberCash filed for bankruptcy in 2001."],
      [44, "In Bitcoin: no gateway and no card. The payer signs a transaction; nodes relay it, and miners write it into the ledger…"],
      [53, "…with no middleman who must approve it, or who can fail."],
      [58, "The whitepaper names the cost: middlemen make small, casual payments impractical."]
    ],
    build(S) {
      const pc = [-4.6, 2.1, 0], shop = [-0.3, 2.1, 0], gate = [4.3, 2.1, 0], banks = [4.3, 3.75, 0];
      S.scene(0, 43.5, () => {
        S.card(pc, 1.7, 0.8, HUE.teal, "buyer's PC · wallet", { at: 3, dy: -0.72 });
        S.card(shop, 1.5, 0.8, HUE.teal, "a shop", { at: 3.6, dy: -0.72 });
        const g = S.card(gate, 2.3, 1.1, HUE.amb, "THE GATEWAY", { at: 9, d: 0.4 });
        g.look(39.4, 99, S.slab(2.3, 1.1, HUE.grey, 0.4)); g.label.say(39.4, "BANKRUPT · 2001", HUE.red);
        S.card(banks, 2, 0.6, HUE.blu, "the banks", { at: 17, dy: 0.5 });
        const a = [pc[0] + 0.9, 2.1, 0], b = [shop[0] - 0.8, 2.1, 0], c = [shop[0] + 0.8, 2.1, 0], d = [gate[0] - 1.2, 2.1, 0];
        S.line(a, b, HUE.teal, { at: 9.6, w: 0.07, grow: 1 }); S.line(c, d, HUE.teal, { at: 9.8, w: 0.07, grow: 1 });
        S.line([gate[0], 2.7, 0], [gate[0], 3.4, 0], HUE.blu, { at: 17.2, w: 0.05 });
        // The sealed card details: from the wallet to the shop, which cannot open them, on to the gateway, and up to the banks and back.
        const card = S.act(S.solid(0.55, 0.34, HUE.gold, 0.06), [pc[0], 2.1, 0.4], { at: 10.4, out: 21.4 }).to(11.4, 3, [shop[0], 2.1, 0.5]).to(17.2, 2, [gate[0], 2.1, 0.5]).to(19.4, 0.8, [gate[0], 3, 0.5]).to(20.4, 0.8, [gate[0], 2.1, 0.5]);
        S.text(card, 0.42, "sealed card details", HUE.gold).say(14.6, "sealed: the shop cannot open it").say(17.2, "sealed card details").say(19.4, "checked with the banks");
        const ok = S.act(S.gem(0.16, HUE.green), [gate[0], 2.1, 0.5], { at: 21.2, out: 25.2 }).to(21.4, 1.6, [shop[0], 2.1, 0.5]);
        S.text(ok, 0.42, "payment good", HUE.green);
        const goods = S.act(S.slab(0.5, 0.5, HUE.amb, 0.4, 0.7), [shop[0], 2.9, 0.4], { at: 22.8, out: 25.3 }).to(23, 2, [pc[0], 2.9, 0.4], 1);
        S.text(goods, 0.5, "the goods", HUE.amb);
        // CyberCoin: cents by the same road, through the same gateway.
        for (let i = 0; i < 3; i++) { S.courier(S.coin(0.1, HUE.gold), [a[0], 2.1, 0.5], [b[0], 2.1, 0.5], { at: 26 + 0.5 * i, out: 38.8, every: 1.5, dur: 1.4 }); S.courier(S.coin(0.1, HUE.gold), [c[0], 2.1, 0.5], [d[0], 2.1, 0.5], { at: 27.2 + 0.5 * i, out: 38.8, every: 1.5, dur: 1.4 }); }
        S.text([0, 0.75, 0], 0, "CyberCoin, 1996 · a few cents a page", HUE.gold, { at: 26, out: 31.6 });
        S.text([0, 0.75, 0], 0, "every payment through one company", HUE.red, { at: 32.4 });
      });
      S.scene(44, 99, () => { S.bitcoin(44); S.peers(44, "no gateway · the payer signs, nodes relay, miners write it into the ledger"); });
    }
  });

  // The Cyphernomicon (Timothy C. May, September 1994): the list's FAQ as a book, its chapters laid out, and what
  // its digital cash (Chaum's) still leans on: a bank. In Bitcoin: cash with no bank.
  add("cyphernomicon", {
    title: "THE FAQ · 1994",
    length: 54,
    captions: [
      [0, "The Cyphernomicon · Timothy C. May, September 1994"],
      [3, "The cypherpunks' FAQ, posted as version 0.666 on 10 September 1994: a document the length of a book."],
      [10.5, "Chapter after chapter of what the list had worked out: anonymous remailers, digital cash, reputations, and the politics round them."],
      [20, "And what it had not. Every digital cash scheme in it still needs a bank to issue coins and catch cheats."],
      [28, "It is a record of what the list already knew it wanted, years before the answer."],
      [35, "In Bitcoin: the bank is gone. On 31 October 2008 the whitepaper set out electronic cash with no bank…"],
      [44, "…payments sent directly from one party to another, without going through a financial institution."]
    ],
    build(S) {
      const book = [-4.4, 2.3, 0], chapters = ["anonymous remailers", "digital cash", "reputations", "the politics round them"];
      S.act(S.slab(1.9, 2.6, HUE.blu, 0.3, 0.5), book, { at: 3 });
      S.text(book, 0.25, "THE", HUE.pale, { at: 3.4 }); S.text(book, -0.1, "CYPHERNOMICON", HUE.pale, { at: 3.4 });
      S.text(book, -1.6, "v0.666 · 10 Sep 1994", HUE.pale, { at: 4.4 });
      // The pages fanned out of it: the named chapters, the many between them, and what its cash still needs last.
      for (let i = 0; i < 12; i++) S.act(S.solid(0.05, 1.5 + 0.3 * Math.sin(i * 1.3), HUE.teal, 0.3), [book[0] + 1.25 + 0.16 * i, 2.3, 0], { at: 5 + 0.12 * i, out: 34.5 });
      chapters.forEach((words, i) => S.card([book[0] + 0.5, 2.3, 0.3], 3.3, 0.5, HUE.teal, words, { at: 11 + 1.9 * i, out: 34.5 }).to(11.1 + 1.9 * i, 1.2, [1 + 0.5 * i, 3.75 - 0.62 * i, 0.3], 0.3));
      const open = S.card([book[0] + 0.5, 2.3, 0.3], 3.6, 0.6, HUE.amb, "digital cash still needs a bank", { at: 20.4, size: 1.2 }).to(20.5, 1.4, [2.9, 1.1, 0.4], 0.3);
      open.beat(22).beat(28.5).look(35.4, 99, S.slab(3.6, 0.6, HUE.btc)); open.label.say(35.4, "cash with no bank: Bitcoin");
      S.scene(35, 99, () => {
        S.bitcoin(35);
        S.card([0.4, 2.9, 0.3], 3.2, 0.9, HUE.btc, "THE WHITEPAPER · 31 OCT 2008", { at: 36.4 });
        S.line([1.4, 2.4, 0.3], [2.4, 1.45, 0.4], HUE.hot, { at: 37.4, w: 0.035 });
        S.person([-1.6, 0.9, 0], "one party", HUE.pale, { at: 44 }); S.person([5.1, 2.6, 0], "another", HUE.pale, { at: 44.3 });
        S.act(S.coin(0.26, HUE.btc), [-1.6, 1.9, 0.5], { at: 45 }).to(46, 3, [5.1, 3.6, 0.5], 0.6);
      });
    }
  });

  // How to Make a Mint (Law, Sabett and Solinas of the NSA, 18 June 1996): electronic cash in its three steps, then
  // one coin copied and spent twice, caught only by the bank's list. In Bitcoin: the same problem solved with no
  // mint.
  add("mint", {
    title: "HOW TO MAKE A MINT · 1996",
    length: 64,
    captions: [
      [0, "How to Make a Mint · Law, Sabett and Solinas of the NSA, 18 June 1996"],
      [4, "Three NSA researchers write up Chaum-style electronic cash, clearly and in public."],
      [10, "Withdrawal: the bank signs a coin blind and gives it to you."],
      [16, "Payment: you hand the coin to a shop. Deposit: the shop returns it to the bank."],
      [23.5, "But a digital coin is only numbers, and numbers can be copied. Spend the copy at a second shop…"],
      [31, "…and the same coin comes back to the bank twice. This is the double-spending problem."],
      [38, "Only the bank, keeping a list of every coin already spent, can catch it. So every such scheme leans on its mint."],
      [46, "In Bitcoin: the whitepaper names this very trap, a mint checking every coin, and removes it."],
      [52, "Every transaction is announced to all the nodes, and the chain fixes which came first. A second spend of the same coin is refused by everyone."]
    ],
    build(S) {
      const bank = [0, 3.6, 0], you = [-4.6, 1.2, 0], a = [4.4, 2.7, 0], b = [4.4, 1, 0], hand = [-4.6, 2.3, 0.4], till = [1.6, 3.6, 0.4];
      S.scene(0, 45.5, () => {
        S.card(bank, 2.2, 0.8, HUE.blu, "THE BANK · the mint", { at: 4, d: 0.3 });
        S.person(you, "you", HUE.pale, { at: 4.6 });
        S.card(a, 1.5, 0.7, HUE.teal, "shop A", { at: 15 }); S.card(b, 1.5, 0.7, HUE.teal, "shop B", { at: 24 });
        const first = S.act(S.coin(0.27, HUE.gold), [0, 2.8, 0.4], { at: 10.4, out: 23 }).to(11.4, 2.6, hand, 0.5).to(16.4, 2.2, [a[0] - 1.2, a[1], 0.4], 0.4).to(19.4, 2.4, till, 0.4);
        S.text(first, 0.45, "withdrawal", HUE.gold).say(16.2, "payment").say(19.2, "deposit");
        S.mark([till[0] + 0.6, 3.6, 0.4], true, { at: 22, out: 23 });
        // The second coin and its copy: two shops, then the bank twice.
        const coin = S.act(S.coin(0.27, HUE.gold), hand, { at: 23.8 }).to(25.4, 2, [a[0] - 1.2, a[1], 0.4], 0.4).to(31.4, 2.4, till, 0.4);
        const copy = S.act(S.coin(0.27, HUE.amb), hand, { at: 24.6 }).to(24.7, 0.6, [hand[0] + 0.7, hand[1], 0.4]).to(27.6, 2, [b[0] - 1.2, b[1], 0.4], 0.4).to(33.6, 2.6, [till[0] + 1.6, 3.6, 0.4], 0.6);
        S.text(coin, 0.45, "coin #77", HUE.gold); S.text(copy, 0.45, "copy of #77", HUE.amb);
        S.mark([till[0], 2.95, 0.4], true, { at: 34.2 }); S.mark([till[0] + 1.6, 2.95, 0.4], false, { at: 36.4 });
        S.text([bank[0] - 3.5, 3.6, 0], 0, "spent list: #77", HUE.green, { at: 34.4 }).say(36.4, "spent list: #77 · already spent!", HUE.red);
      });
      S.scene(46, 99, () => {
        S.bitcoin(46);
        const row = S.blocks([-1.2, 2.5, 0.2], 4, { at: 47, step: 0.7 });
        const one = S.card([-4.4, 3.3, 0.3], 2.4, 0.5, HUE.gold, "coin #77 → shop A", { at: 52.4, size: 0.95 }).to(53.6, 2.2, [row[3].x, 3.3, 0.3], 0.3);
        const two = S.card([-4.4, 1.5, 0.3], 2.4, 0.5, HUE.amb, "coin #77 → shop B", { at: 53, size: 0.95 }).to(56.4, 1.6, [row[3].x - 1.2, 1.6, 0.3], 0.3).to(58.6, 1.4, [-4.4, 1.5, 0.3]);
        two.look(58.2, 99, S.slab(2.4, 0.5, HUE.red));
        S.mark([row[3].x + 1.5, 3.3, 0.3], true, { at: 56 }); S.mark([row[3].x + 0.3, 1.6, 0.3], false, { at: 58.2 });
        S.text([0.5, 0.5, 0], 0, "no mint · no blind signatures · every spend public", HUE.hot, { at: 47.4, out: 57.8 });
        S.text([0.5, 0.5, 0], 0, "first in the chain wins · every node refuses the second", HUE.hot, { at: 58.4 });
        return [one, two];
      });
    }
  });

  // e-gold (Douglas Jackson and Barry Downey, 1996): gold in one vault, accounts in grams, grams moved between
  // accounts while the gold stays where it is; then the indictment, the guilty pleas of 2008 and the transfers
  // stopped in 2009. In Bitcoin: no vault, no company, a fixed supply.
  add("egold", {
    title: "E-GOLD · 1996",
    length: 58,
    captions: [
      [0, "e-gold · Douglas Jackson and Barry Downey, 1996"],
      [3, "Gold bars lie in a vault. Each account is counted in grams of that gold."],
      [9.5, "To pay someone, you move grams from your account to theirs, over the web. The gold itself never moves."],
      [17.5, "By 2004 there were over a million accounts."],
      [23, "But there was one vault and one company. In 2007 the company and its founders were indicted for running an unlicensed money transmitter."],
      [32, "They pleaded guilty in 2008; by 2009 transfers had stopped. Value with a single operator ends when the operator does."],
      [41, "In Bitcoin: there is no vault and no company to seize. The coins are entries in the ledger itself…"],
      [49, "…kept by every node at once, with a fixed supply of just under 21 million instead of bars."]
    ],
    build(S) {
      const grams = [["12 g", "9 g"], ["40 g", "40 g"], ["7 g", "10 g"], ["25 g", "25 g"], ["3 g", "3 g"]];
      S.scene(0, 40.5, () => {
        const vault = S.card([0, 1.35, 0], 4, 1.5, HUE.blu, "THE VAULT · one company", { at: 3, d: 0.5, dy: -1 });
        vault.look(24, 32.4, S.slab(4, 1.5, HUE.red, 0.5)).look(32.4, 99, S.slab(4, 1.5, HUE.grey, 0.5));
        vault.label.say(24, "INDICTED · 2007", HUE.red).say(32.4, "GUILTY PLEAS 2008 · FROZEN 2009", HUE.red);
        for (let i = 0; i < 6; i++) S.act(S.solid(0.9, 0.3, HUE.gold, 0.3), [-1.05 + 1.05 * (i % 3), 1.1 + 0.4 * (i > 2), 0.1], { at: 3.6 + 0.2 * i });
        const pods = grams.map(([before, after], i) => {
          const p = [-4.4 + 2.2 * i, 3.45 + 0.3 * Math.cos(i * 1.9), 0.3 * Math.sin(i)], pod = S.act(S.orb(0.26, HUE.teal), p, { at: 6 + 0.3 * i });
          pod.look(33, 99, S.orb(0.26, HUE.grey));
          S.text(pod, -0.48, before, HUE.gold).say(13, after);
          return p;
        });
        const pay = S.act(S.gem(0.14, HUE.gold), pods[0], { at: 10.4, out: 13.4 }).to(10.6, 2.4, pods[2], 0.5);
        S.text(pay, 0.4, "3 grams", HUE.gold);
        for (let i = 0; i < 4; i++) S.courier(S.gem(0.1, HUE.gold), pods[(i * 2) % 5], pods[(i * 2 + 3) % 5], { at: 14 + 0.6 * i, out: 30, every: 2.3, dur: 1.5, arc: 0.4 });
        for (let i = 0; i < 14; i++) S.act(S.orb(0.1, HUE.teal), [-5.2 + 0.8 * i, 2.55 + 0.25 * Math.sin(i * 2.3), -0.4], { at: 17.8 + 0.15 * i }).look(33, 99, S.orb(0.1, HUE.grey));
        S.text([0, 2.45, 0.4], 0, "the gold never moves", HUE.gold, { at: 13.6, out: 23 });
      });
      S.scene(41, 99, () => { S.bitcoin(41); S.peers(41, "no vault · no company · under 21 million coins, on every node's ledger"); });
    }
  });

  // Hashcash (Adam Back, 28 March 1997): a stamp is a header whose hash starts with zeros, found only by trying
  // counter after counter and checked with one hash. The tries and their hashes are real (SHA-256, where Hashcash
  // itself used SHA-1), to three zero digits where Hashcash asked for twenty zero bits. In Bitcoin: reference 6.
  const STAMP = { head: "1:12:970328:bob@example.org::q8Zr:", zeros: "000", cap: 80000, shown: 7 };
  add("hashcash", {
    title: "HASHCASH · 1997",
    length: 74,
    captions: [
      [0, "Hashcash · Adam Back, 28 March 1997"],
      [3, "The problem: sending a million emails costs a spammer almost nothing."],
      [8.5, "Hashcash makes each one cost a little work. The sender must attach a stamp."],
      [14, "A stamp is a header ending in a counter. Hash it. Does the hash begin with enough zeros? Almost never."],
      [22, "So add one to the counter and try again. And again. There is no shortcut, only tries."],
      [31, "At last a hash comes out starting with zeros. Here it is three zero digits; Hashcash asked for twenty zero bits, about a million tries."],
      [41, "Checking the stamp takes the receiver a single hash. Costly to make, instant to check: proof of work."],
      [49, "But a stamp could not be passed on, or counted as money."],
      [54, "In Bitcoin: the whitepaper cites Hashcash as reference [6]. Mining is the same search, on double SHA-256…"],
      [62, "…a block header and a nonce, hashed until the hash is low enough. To change an old block, redo its work and all after."]
    ],
    build(S) {
      const H = BL.lifehash.hash;
      let win = 0;
      while (win < STAMP.cap && !H(STAMP.head + win).startsWith(STAMP.zeros)) win++;
      const row = (n) => `${STAMP.head}${n}`, short = (n) => `${H(STAMP.head + n).slice(0, 16)}…`;
      S.scene(0, 53.5, () => {
        S.card([-4.7, 1.1, 0], 1.6, 0.7, HUE.teal, "a sender", { at: 3 }); S.card([4.7, 1.1, 0], 1.6, 0.7, HUE.teal, "a receiver", { at: 3.3 });
        for (let i = 0; i < 6; i++) S.courier(S.solid(0.3, 0.2, HUE.grey, 0.05), [-3.8, 1.1, 0.3], [3.8, 1.1, 0.3], { at: 3.8 + 0.35 * i, out: 8.4, every: 2.1, dur: 1.6, arc: 0.5 });
        S.text([0, 1.75, 0.3], 0, "spam: free to send", HUE.red, { at: 4.4, out: 8.4 });
        S.act(S.slab(7.4, 0.6, HUE.blu, 0.14), [0, 3.5, 0], { at: 9 });
        const header = S.text([0, 3.5, 0], 0, row(0), "#ffffff", { at: 9.4, size: 1.2 }), hash = S.text([0, 2.75, 0], 0, short(0), HUE.red, { at: 15, size: 1.4 });
        const tries = S.text([0, 2.15, 0], 0, "try 1", HUE.pale, { at: 15 }), verdict = S.text([3.3, 2.75, 0], 0, "✗", HUE.red, { at: 16.4, size: 2 });
        S.text([0, 4.1, 0], 0, "the stamp's header · its counter last", HUE.pale, { at: 9.6, out: 30 });
        // The first tries one by one, the thousands between passed over, then the last few and the one that works.
        const first = Math.min(STAMP.shown, win), last = Math.max(first, win - 4);
        for (let n = 1; n < first; n++) { const t = 22 + 0.75 * (n - 1); header.say(t, row(n)); hash.say(t, short(n)); tries.say(t, `try ${n + 1}`); }
        tries.say(22 + 0.75 * (first - 1), "… try after try …");
        for (let n = last; n <= win; n++) { const t = 28.4 + 0.65 * (n - last); header.say(t, row(n)); hash.say(t, short(n), n === win ? HUE.green : HUE.red); tries.say(t, `try ${n + 1}`); if (n === win) verdict.say(t, "✓", HUE.green); }
        for (let i = 0; i < 5; i++) S.courier(S.gem(0.08, HUE.grey), [0, 2.75, 0.3], [-5 + 2.5 * i, 0.2, 0.6], { at: 17 + 0.3 * i, out: 31, every: 1.5, dur: 1.2, arc: 0.6 });
        S.text([0, 1.6, 0], 0, "shown with SHA-256 · Hashcash itself used SHA-1", HUE.grey, { at: 31.6, out: 41 });
        const mail = S.act(S.solid(0.5, 0.34, HUE.pale, 0.06), [-3.8, 1.1, 0.3], { at: 36 }).to(37, 3, [3.6, 1.6, 0.3], 0.8);
        S.act(S.hoop(0.2, HUE.green, 0.035), [-3.4, 1.1, 0.35], { at: 36 }).to(37, 3, [4, 1.6, 0.35], 0.8);
        S.text(mail, 0.45, "mail + stamp", HUE.green);
        S.mark([4.7, 2, 0.3], true, { at: 41.4 }); S.text([3.6, 2.45, 0.3], 0, "one hash to check", HUE.green, { at: 41.6 });
      });
      S.scene(54, 99, () => {
        S.bitcoin(54);
        S.text([0, 3.6, 0], 0, "whitepaper reference [6] · §4 Proof-of-Work", HUE.gold, { at: 54.6 });
        S.blocks([-3.2, 2.35, 0.2], 3, { at: 56, step: 2.4, pitch: 3.2, names: ["header + nonce → 0000…", "header + nonce → 0000…", "header + nonce → 0000…"] });
        for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) S.courier(S.gem(0.07, HUE.grey), [-3.2 + 3.2 * i, 2.35, 0.5], [-4.2 + 3.2 * i + k, 0.9, 0.6], { at: 55 + 2.4 * i + 0.3 * k, out: 56.2 + 2.4 * i, every: 0.8, dur: 0.7 });
        S.text([0, 0.75, 0], 0, "double SHA-256 · to change a block, redo its work and all after it", HUE.hot, { at: 62.4 });
      });
    }
  });

  // Smart contracts (Nick Szabo, First Monday, September 1997) by his own example, the vending machine: a coin in,
  // one rule tested, the goods out, with no clerk and no court. In Bitcoin: Script, the condition a spend must meet.
  add("szabo97", {
    title: "SMART CONTRACTS · 1997",
    length: 62,
    captions: [
      [0, "Smart contracts · Nick Szabo, First Monday, September 1997"],
      [3, "Szabo's humble example is the vending machine."],
      [8, "Put in the coin. The machine tests one rule: is it enough?"],
      [15, "If it is, the drink comes out. No clerk and no court: the contract is enforced by the mechanism itself."],
      [23.5, "If it is not, nothing comes out, whoever asks."],
      [29.5, "He asked how far protocols on public networks could take that: agreements enforced by code."],
      [36, "What was missing was a ledger to enforce them on."],
      [41, "In Bitcoin: every coin is locked by a small script, a condition a spend must meet. Most often: a signature for this key."],
      [50, "Meet it and the coin moves; fail, and every node refuses. Bitcoin's scripts are small and deliberately limited: a first answer."]
    ],
    build(S) {
      const slot = [0, 3.9, 0.3], gate = [0, 2.6, 0.3], tray = [0, 0.95, 0.3], hand = [-4.4, 2.3, 0.3];
      S.scene(0, 40.5, () => {
        S.act(S.slab(2.6, 3.7, HUE.blu, 0.5, 0.3), [0, 2.3, 0], { at: 3 });
        S.person([-4.4, 1.05, 0], "a customer", HUE.pale, { at: 3.6 });
        const rule = S.card(gate, 2.1, 0.6, HUE.amb, "paid ≥ price ?", { at: 8.6, d: 0.3 });
        rule.look(15, 23, S.slab(2.1, 0.6, HUE.green, 0.3)).look(26.4, 29.4, S.slab(2.1, 0.6, HUE.red, 0.3));
        rule.label.say(15, "paid ≥ price  ✓").say(23, "paid ≥ price ?").say(26.4, "paid ≥ price  ✗").say(29.4, "if paid ≥ price: release the goods");
        for (let i = 0; i < 4; i++) S.act(S.gem(0.17, HUE.teal), [-0.75 + 0.5 * i, 1.75, 0.2], { at: 4.4 + 0.15 * i, out: i === 0 ? 16 : undefined });
        S.act(S.coin(0.24, HUE.gold), hand, { at: 8.4, out: 16 }).to(9.4, 2.2, slot, 0.5).to(12, 1.6, [0, 3.15, 0.5]).beat(14.6);
        const drink = S.act(S.gem(0.2, HUE.teal), [-0.75, 1.75, 0.3], { at: 15.8, out: 28 }).to(16.2, 1.4, tray).to(18.6, 2.2, hand, 0.6);
        S.text(drink, 0.45, "the goods", HUE.teal);
        S.text([3.3, 2.6, 0.3], 0, "no clerk · no court", HUE.pale, { at: 18, out: 29 });
        const small = S.act(S.coin(0.15, HUE.grey), hand, { at: 23.8, out: 29.4 }).to(24.2, 1.8, slot, 0.5).to(25.8, 1, [0, 3.15, 0.5]);
        S.text(small, 0.38, "too little", HUE.grey);
      });
      S.scene(41, 99, () => {
        S.bitcoin(41);
        const coin = S.act(S.coin(0.34, HUE.btc), [-1.2, 2.4, 0.3], {}).to(52.6, 2.2, [4.6, 2.4, 0.3], 0.5);
        S.text(coin, 0.6, "a coin", HUE.hot).say(52.6, "moves to its new owner");
        S.card([-1.2, 1.45, 0.3], 3.6, 0.6, HUE.amb, "script: a signature for key K ?", { at: 42 }).label.say(51.4, "script: a signature for key K  ✓");
        const wrong = S.act(S.hoop(0.3, HUE.red, 0.035), [-4.9, 3.3, 0.3], { at: 45, out: 50 }).to(45.6, 1.6, [-2, 2.7, 0.3]).to(47.6, 1.2, [-4.9, 3.3, 0.3]);
        S.text(wrong, 0.45, "another key's signature ✗", HUE.red);
        const right = S.act(S.hoop(0.42, HUE.gold, 0.035), [-4.9, 1.5, 0.3], { at: 49 }).to(50, 1.4, [-1.2, 2.4, 0.3]).to(52.6, 2.2, [4.6, 2.4, 0.3], 0.5);
        S.text([-4.9, 1.5, 0.3], -0.5, "key K's signature", HUE.gold, { at: 49 });
        return right;
      });
    }
  });

  // Secure property titles (Nick Szabo, 1998): six servers each keeping a copy of one register, a title a chain of
  // transfers each signed by the owner before, a forged transfer that fails for want of that signature and is
  // outvoted, and, should cheats ever win the vote, the honest servers leaving with the true titles. In Bitcoin: context.
  add("titles", {
    title: "PROPERTY TITLES · 1998",
    length: 63,
    captions: [
      [0, "Secure property titles · Nick Szabo, 1998"],
      [3, "Who owns what? Usually one office keeps the register, and one clerk could forge it."],
      [10, "Szabo's proposal: a club of servers, each keeping a copy of the same register."],
      [17, "A title is a chain of transfers, each one signed by the owner before."],
      [25, "A forged transfer fails: it lacks the owner's signature, and the honest servers outvote a cheat…"],
      [31, "…and if cheats ever win the vote, the honest ones leave, carrying the true titles on."],
      [37, "An ownership ledger with no single keeper, and the registry half of bit gold. What it lacked was a cost to joining the club."],
      [46, "In Bitcoin: a coin is a chain of digital signatures, on every node's copy of one ledger…"],
      [54, "…and nobody is admitted by name. A say in which copy counts is earned by proof of work."]
    ],
    build(S) {
      const N = 6, forger = 5, owners = ["Ann → Ben", "Ben → Cy", "Cy → Dee"], at = (i) => round(i, N, 4.6, 1.5, [0, 2.1, 0], 0);
      // One server puts in a transfer its owner never signed: the five honest ones refuse it. Then the what-if: three
      // more turn cheat and win the vote, and the two honest ones left walk out with the true titles, and come back
      // as the show goes on.
      const turned = [2, 3, 4], WHATIF = [31.6, 36.6];
      for (let i = 0; i < N; i++) {
        const p = at(i), away = [p[0] + 0.7, p[1] + 0.4, p[2]], bad = i === forger, hub = [p[0] * 0.42, 2.1 + (p[1] - 2.1) * 0.42, 0];
        const s = S.card(p, 1.3, 0.6, HUE.teal, "copy", { at: 10.4 + 0.35 * i, d: 0.3 });
        if (bad) { s.look(25.4, 99, S.slab(1.3, 0.6, HUE.red, 0.3)); s.label.say(25.4, "forged: Cy → Mal", HUE.red).say(28.6, "refused", HUE.red); S.line(p, hub, HUE.teal, { at: 12.6, out: 28.6, w: 0.025 }); continue; }
        // (A label's later words are given in the order they are said.)
        s.beat(27.4 + 0.2 * i).look(46, 99, S.slab(1.3, 0.6, HUE.btc, 0.3)); s.label.say(27.4 + 0.2 * i, "copy ✓").say(31, "copy");
        if (turned.includes(i)) { s.look(WHATIF[0], WHATIF[1], S.slab(1.3, 0.6, HUE.red, 0.3)); s.label.say(WHATIF[0], "cheat", HUE.red); S.line(p, hub, HUE.teal, { at: 12.6, w: 0.025 }); }
        else { s.to(32.2, 1.4, away).to(36.8, 1, p); s.label.say(32.4, "true titles", HUE.gold); S.line(p, hub, HUE.teal, { at: 12.6, out: 32, w: 0.025 }); S.line(p, hub, HUE.teal, { at: 37.6, w: 0.025 }); }
        s.label.say(WHATIF[1], "copy", "#ffffff").say(46, "node");
      }
      S.text([0, 0.2, 0], 0, "not signed by Cy ✗ · outvoted, 5 to 1", HUE.red, { at: 26, out: 30.8 });
      S.text([0, 0.2, 0], 0, "if cheats win the vote: the honest carry the titles on", HUE.pale, { at: WHATIF[0], out: WHATIF[1] });
      // The title at the middle: three transfers, each sealed by the owner before.
      owners.forEach((words, i) => {
        const p = [-1.75 + 1.75 * i, 2.1, 0.3], c = S.card(p, 1.55, 0.6, HUE.gold, words, { at: 17.4 + 2 * i, size: 0.95 });
        c.look(46, 99, S.slab(1.55, 0.6, HUE.btc));
        S.act(S.hoop(0.16, HUE.hot, 0.03), [p[0] - 0.55, 1.62, 0.4], { at: 18.2 + 2 * i });
        if (i) S.line([p[0] - 0.97, 2.1, 0.3], [p[0] - 0.78, 2.1, 0.3], HUE.hot, { at: 17.4 + 2 * i, w: 0.05 });
      });
      S.text([0, 2.1, 0.3], -0.82, "each signed by the owner before", HUE.hot, { at: 22.4, out: 30 });
      S.text([0, 2.1, 0.3], -0.82, "a coin: a chain of digital signatures", HUE.hot, { at: 46.6 });
      S.scene(46, 99, () => {
        S.bitcoin(46);
        for (let i = 0; i < N; i++) if (i !== forger) { const p = at(i); S.courier(S.gem(0.08, HUE.hot), [p[0], p[1] + 0.4, 0.4], [p[0], p[1] + 1, 0.4], { at: 54.4 + 0.2 * i, every: 1.1, dur: 0.9 }); }
        S.text([0, 0.2, 0], 0, "no roll of members · a say is earned by proof of work", HUE.hot, { at: 54.6 });
      });
    }
  });

  // b-money (Wei Dai, November 1998): money made by solving a computational problem, every participant keeping
  // their own copy of the accounts, transfers signed and broadcast; and one coin spent twice, the two transfers heard
  // in different orders. In Bitcoin: reference 1, and the chain of work in place of Dai's broadcast channel.
  add("bmoney", {
    title: "B-MONEY · 1998",
    length: 68,
    captions: [
      [0, "b-money · Wei Dai, November 1998"],
      [3, "Money is created by anyone who solves a computational problem and publishes the answer."],
      [10, "Every participant keeps their own copy of the accounts: how much money belongs to whom."],
      [18, "To pay, you sign a transfer and broadcast it. Everyone who hears it updates their copy."],
      [26, "But what if Ben spends his one coin twice, and people hear the two in different orders? The copies disagree."],
      [34, "Dai's design assumed a broadcast that was instant and could not be jammed. How everyone agrees which copy is right was left open."],
      [43, "In Bitcoin: b-money is the whitepaper's first reference, [1]. In 2010 Satoshi wrote that Bitcoin is an implementation of Wei Dai's b-money proposal and Nick Szabo's Bitgold."],
      [54, "What replaced the assumption is the chain of work: blocks put every transfer in one order, the same for everyone."]
    ],
    build(S) {
      // Ann the solver, Ben whom she pays, and Ben's one coin sent twice: to Cy (teal) and to Dee (amber). Ann and
      // Cy hear the teal transfer first, Dee and Eve the amber one, and each keeps the one heard first.
      const N = 5, at = (i) => round(i, N, 4.5, 1.6, [0, 2, 0], Math.PI / 2 + Math.PI / 5), books = [], who = ["Ann", "Ben", "Cy", "Dee", "Eve"], BEN = 1, tealFirst = [0, 2];
      for (let i = 0; i < N; i++) {
        const p = at(i);
        S.person(p, who[i], HUE.teal, { at: 3.4 + 0.2 * i });
        const book = S.card([p[0], p[1] + 0.95, p[2]], 2, 0.5, HUE.blu, "Ann 0 · Ben 0", { at: 10.4 + 0.4 * i, size: 0.95 });
        book.label.say(11.6, "Ann 1 · Ben 0").say(20.6 + 0.25 * i, "Ann 0 · Ben 1");
        book.look(29, 43, S.slab(2, 0.5, HUE.red));
        book.label.say(29, i === BEN ? "Cy 1 and Dee 1 ?" : tealFirst.includes(i) ? "Ben 0 · Cy 1" : "Ben 0 · Dee 1", HUE.red);
        book.label.say(57 + 0.3 * i, "Ben 0 · Cy 1 ✓", HUE.gold);
        book.look(57 + 0.3 * i, 99, S.slab(2, 0.5, HUE.btc));
        books.push(book);
        // Ann's signed transfer broadcast to each, then Ben's two, of the same coin, reaching each in one order or the other.
        if (i) S.act(S.gem(0.11, HUE.gold), at(0), { at: 18.6, out: 21 }).to(18.8, 1.6, p, 0.3);
        if (i === BEN) continue;
        const first = tealFirst.includes(i), teal = S.act(S.gem(0.11, HUE.teal), at(BEN), { at: 26.4, out: 30 }).to(26.6, first ? 1.2 : 2.6, p, 0.3), amb = S.act(S.gem(0.11, HUE.amb), at(BEN), { at: 26.4, out: 30 }).to(26.6, first ? 2.6 : 1.2, p, -0.3);
        if (i === 3) S.text(teal, 0.36, "Ben → Cy", HUE.teal);
        if (i === 2) S.text(amb, -0.36, "Ben → Dee", HUE.amb);
      }
      S.scene(0, 42.5, () => {
        // The problem solved at the middle, and the coin it makes going to its solver.
        S.act(S.hoop(0.42, HUE.amb, 0.04), [0, 2, 0.3], { at: 3.4, out: 9.6 }).beat(4.4).beat(5.4).beat(6.4);
        S.text([0, 2, 0.3], -0.7, "a computational problem", HUE.amb, { at: 3.6, out: 6.6 }).say(6.6, "solved: one coin made");
        S.text([0, 2, 0.3], -0.7, "solved: a coin is made", HUE.gold, { at: 6.8, out: 9.6 });
        S.act(S.coin(0.26, HUE.gold), [0, 2, 0.4], { at: 6.8, out: 17.6 }).to(7.6, 1.6, [at(0)[0] + 0.7, at(0)[1], 0.4], 0.3);
        S.text([0, 2, 0.3], 0, "≠", HUE.red, { at: 29.4, size: 2.6 });
      });
      S.scene(43, 99, () => {
        S.bitcoin(43);
        S.text([0, 3.4, 0.3], 0, "whitepaper reference [1]", HUE.gold, { at: 43.6 });
        S.blocks([-1.15, 2.6, 0.3], 3, { at: 54.4, step: 0.9, names: ["Ben → Cy", "…", "…"] });
        S.text([0, 1.75, 0.3], 0, "Ben → Dee came second: refused, the coin is spent", HUE.red, { at: 57.6 });
      });
      return books;
    }
  });
})();
