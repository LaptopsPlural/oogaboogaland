// The Genesis Museum's shows, 1974 to 1991 (timechain-genesis-shows.js has the engine and the kit they are written
// with): packets, public keys, signatures, the Byzantine generals, blind signatures, elliptic curves, the Crypto
// Anarchist Manifesto, DigiCash, time-stamping and PGP. Each shows how its idea works, then where it stands in
// Bitcoin, in the words of its plaque (timechain-room-genesis.js): what is cited, what Satoshi named, what is
// context. People and companies are plain figures and plates; no mark of any company is drawn.
(() => {
  "use strict";
  const BL = window.BL;
  const { add, HUE } = BL.timechainGenesisShows;
  const TAU = Math.PI * 2;

  // Internetworking (Cerf and Kahn, May 1974): one message cut into four numbered packets, each finding its own way
  // through the gateways between networks, arriving out of order, one lost, unacknowledged and so sent again, then put
  // back in order. In Bitcoin: the open network its nodes gossip over, on TCP port 8333.
  add("tcpip", {
    title: "INTERNET · 1974",
    length: 64,
    captions: [
      [0, "Internetworking · Cerf and Kahn, May 1974"],
      [3, "One computer has a message for another, on a different network."],
      [8, "The message is cut into numbered packets."],
      [13.5, "Each packet finds its own way through the gateways between the networks."],
      [22, "They arrive out of order, and one is lost on the way."],
      [29, "No receipt comes back for it, so the sender sends it again: the end hosts, not the network, see every byte through."],
      [38, "Put back in order, the message is whole. This became TCP and IP, switched on across the ARPANET on 1 January 1983."],
      [46, "In Bitcoin: the open network it runs on. Anyone may run a node; each keeps TCP links to its peers, on port 8333…"],
      [54, "…and passes each new transaction and block on to them, until every node has it."]
    ],
    build(S) {
      const A = [-5, 1.9, 0], B = [5, 1.9, 0], tone = [HUE.blu, HUE.teal, HUE.amb, HUE.violet];
      const gw = [[-2.7, 3.3, -0.3], [-2.5, 0.8, 0.3], [0, 2.1, 0.5], [0.2, 3.8, -0.4], [0.3, 0.35, 0], [2.7, 3.2, 0.2], [2.6, 0.9, -0.3]];
      S.scene(0, 45.5, () => {
        S.card(A, 1.3, 0.8, HUE.blu, "SENDER", { at: 3, dy: -0.72 });
        S.card(B, 1.3, 0.8, HUE.blu, "RECEIVER", { at: 4, dy: -0.72 });
        gw.forEach((g, i) => S.act(S.orb(0.2, HUE.grey), g, { at: 5 + 0.15 * i }));
        for (const [a, b] of [[A, 0], [A, 1], [0, 2], [0, 3], [1, 2], [1, 4], [2, 5], [2, 6], [3, 5], [4, 6], [5, B], [6, B]]) S.line(Array.isArray(a) ? a : gw[a], Array.isArray(b) ? b : gw[b], HUE.grey, { at: 5.6, w: 0.022 });
        S.card([-4.6, 3.3, 0.2], 2.1, 0.5, HUE.pale, "HELLO, NETWORK", { at: 3.6, out: 8.6 });
        // Each packet's way, the seconds a leg takes it, and the place it takes at the receiver as it arrives.
        const ways = [[0, 3, 5], [1, 2, 5], [0, 2, 6], [1, 4, 6]], leg = [2, 1.2, 2.6, 1.6], rank = [1, 0, 3, 2];
        const slot = (j) => [3.9 + j * 0.55, 3.3, 0.2];
        for (let i = 0; i < 4; i++) {
          const home = [-5.4 + i * 0.55, 3.3, 0.2], t0 = 14 + 1.2 * i, lost = i === 2;
          const p = S.act(S.solid(0.44, 0.32, tone[i], 0.12), home, { at: 8.4 + 0.3 * i, out: lost ? t0 + 2 * leg[i] : 41.6 });
          S.text(p, 0, `${i + 1}`, "#ffffff");
          p.via(t0, leg[i], [...ways[i].map((g) => gw[g]), slot(rank[i])]).to(39, 1.2, slot(i));
          if (lost) p.look(t0 + leg[i] + 1, 99, S.solid(0.44, 0.32, HUE.red, 0.12));
        }
        S.text(gw[2], 0.45, "lost", HUE.red, { at: 20.6, out: 28 });
        // The receiver's receipts back for what arrived, none for the third packet, and the sender sending it again.
        const got = S.act(S.gem(0.14, HUE.green), [4.4, 2.6, 0.3], { at: 29, out: 32.4 }).to(29.6, 2.4, [-4.4, 2.6, 0.3], 0.5);
        S.text(got, 0.36, "receipts: 1, 2, 4", HUE.green);
        S.text([-4.3, 2.6, 0.3], 0, "no receipt for 3", HUE.red, { at: 31.8, out: 38 });
        const again = S.act(S.solid(0.44, 0.32, tone[2], 0.12), [-4.3, 3.3, 0.2], { at: 32.2, out: 41.6 }).via(32.8, 1.1, [gw[1], gw[2], gw[5], slot(3)]).to(39, 1.2, slot(2));
        S.text(again, 0, "3", "#ffffff");
        S.card([4.6, 3.3, 0.2], 2.1, 0.5, HUE.pale, "HELLO, NETWORK", { at: 41.4 }).beat(41.9);
      });
      S.scene(46, 99, () => {
        S.bitcoin(46);
        const net = S.net([0, 1.95, 0], 1.45, 9, HUE.btc, { size: 0.24 });
        S.text([0, 0.05, 0], 0, "anyone may run a node · each linked to a few peers · TCP port 8333", HUE.hot, { at: 48 });
        // A new block at one node, passed on from peer to peer round the net.
        S.card([net.pts[0][0] + 0.75, net.pts[0][1] + 0.5, 0.6], 0.6, 0.6, HUE.btc, "new block", { at: 53.5, dy: 0.55, d: 0.3 });
        net.nodes.forEach((n, i) => { const hop = Math.min(i, 9 - i); n.beat(54.5 + hop * 1.1).look(54.8 + hop * 1.1, 99, S.orb(0.24, HUE.hot)); });
        for (const dir of [1, -1]) S.act(S.gem(0.11, "#ffffff"), net.pts[0], { at: 54.4, out: 59.6 }).via(54.5, 1.1, [1, 2, 3, 4].map((h) => net.pts[(9 + dir * h) % 9]));
      });
    }
  });

  // Public keys (Diffie and Hellman, November 1976), told with colours for the paper's numbers: a colour agreed in
  // the open, a secret colour each, the mixtures sent across under Eve's eye, and the same colour on both sides.
  // In Bitcoin: nodes encrypt their links with the exchange (BIP324); ownership is a key pair, coins paid to an
  // address made from the public key.
  add("dh", {
    title: "PUBLIC KEYS · 1976",
    length: 68,
    captions: [
      [0, "Public keys · Diffie and Hellman, November 1976"],
      [3, "Alice and Bob have never met, and Eve hears every word on the line between them."],
      [9, "They agree on a starting colour in the open. Each also picks a secret colour and keeps it."],
      [16.5, "Each mixes their secret into the open colour. Mixing is easy; unmixing is not."],
      [23.5, "They send the mixtures across. Eve sees both, and neither secret."],
      [31, "Each adds their own secret to the other's mixture…"],
      [36, "…and both hold the same colour: a shared secret that never crossed the line."],
      [42, "The paper does it with numbers, not paint. Its larger idea: a key you can publish, paired with one you keep, and signatures."],
      [50, "In Bitcoin: nodes now use this exchange to encrypt their links. And ownership is such a pair."],
      [56, "Coins are paid to an address made from the public key. Only the private key, which never leaves its owner, can sign to spend them."]
    ],
    build(S) {
      const open = HUE.gold, mixed = [HUE.org, HUE.green], secret = [HUE.red, HUE.blu], r = 0.26;
      S.scene(0, 49.5, () => {
        S.person([-4.7, 0.75, 0], "Alice", HUE.pale, { at: 3 });
        S.person([4.7, 0.75, 0], "Bob", HUE.pale, { at: 3.4 });
        S.person([0, 0.6, 0.5], "Eve", HUE.red, { at: 4.4 });
        S.line([-4.1, 3.1, 0], [4.1, 3.1, 0], HUE.grey, { at: 5, w: 0.03, grow: 1.2 });
        S.text([0, 3.1, 0], 0.3, "the open line", HUE.grey, { at: 5.6, out: 22 });
        S.text([0, 3.95, 0], 0, "open colour", open, { at: 9.4, out: 16 });
        S.act(S.orb(r, open), [0, 3.55, 0], { at: 9.2, out: 16 });
        [-1, 1].forEach((side, i) => {
          const x = side * 4.7, mine = [x - side * 0.75, 2.05, 0], pot = [x, 3.1, 0], far = [-x + side * 0.9, 3.1, 0];
          S.text([x + side * 0.1, 2.05, 0], -0.5, "secret", secret[i], { at: 12.4, out: 36 });
          S.act(S.orb(r, secret[i]), [x + side * 0.1, 2.05, 0.3], { at: 12 });
          // The open colour's copy and the secret's go into the pot, and the mixture comes out of it.
          S.act(S.orb(r, open), [0, 3.55, 0], { at: 10.4, out: 18.6 }).to(10.6, 1.4, mine).to(17, 1.2, pot);
          S.act(S.orb(r, secret[i]), [x + side * 0.1, 2.05, 0.3], { at: 16.6, out: 18.6 }).to(17, 1.2, pot);
          const mix = S.act(S.orb(r * 1.15, mixed[i]), pot, { at: 18.4, out: 34.4 }).to(24, 3, far, 0.5).to(32, 1.4, [-x, 3.75, 0]);
          S.text(mix, 0.42, "mixture", mixed[i], { out: 31 });
          // Eve's copy of it.
          S.act(S.orb(r * 0.8, mixed[i]), [side * 0.5, 3.1, 0.2], { at: 25.6 }).to(25.8, 1.4, [side * 0.75, 1.5, 0.5]);
          // The other side's secret goes in, and the shared colour comes out.
          S.act(S.orb(r, secret[1 - i]), [-x - side * 0.1, 2.05, 0.3], { at: 31.6, out: 34.4 }).to(32, 1.6, [-x, 3.75, 0]);
          S.lit([-x, 3.75, 0], HUE.violet, { at: 34.2, r: 0.3 }).beat(36.2);
        });
        S.act(S.orb(r * 0.8, open), [0, 3.55, 0], { at: 25.6 }).to(25.8, 1.4, [0, 1.5, 0.5]);
        S.text([0, 1.5, 0.5], 0.45, "Eve has these three", HUE.red, { at: 27.4 }).say(36, "Eve cannot make the key");
        S.text([0, 3.75, 0], 0, "the same key on both sides", HUE.violet, { at: 36.4 });
      });
      S.scene(50, 99, () => {
        S.bitcoin(50);
        S.lit([-3.4, 2.2, 0], HUE.amb, { r: 0.3 }).beat(61);
        S.text([-3.4, 2.2, 0], -0.62, "private key · kept", HUE.amb);
        S.line([-3, 2.2, 0], [-0.4, 2.2, 0], HUE.teal, { at: 51, grow: 1 });
        S.lit([0, 2.2, 0], HUE.teal, { at: 51.8, r: 0.3 });
        S.text([0, 2.2, 0], -0.62, "public key · published", HUE.teal, { at: 52 });
        const coin = S.act(S.coin(0.3, HUE.btc), [4.8, 2.2, 0.3], { at: 56 }).to(56.6, 2, [0.75, 2.2, 0.3], 0.5).to(62.5, 2, [4.8, 2.2, 0.3], 0.5);
        S.text(coin, 0.5, "paid to the key's address", HUE.hot).say(62.5, "spent");
        S.text([0, 0.6, 0], 0, "peer links encrypted by this exchange · ECDH on secp256k1 (BIP324, 2024)", HUE.hot, { at: 50.6 });
        S.act(S.hoop(0.42, HUE.amb), [-3.4, 2.2, 0], { at: 60.4, out: 65 }).to(60.8, 1.6, [0.75, 2.2, 0.3]).to(62.5, 2, [4.8, 2.2, 0.3], 0.5);
        S.text([-1.6, 3.1, 0], 0, "signed with the private key", HUE.amb, { at: 60.6 });
      });
    }
  });

  // Signatures (Rivest, Shamir and Adleman, 1977–78) in toy numbers, worked truly: two primes, their product
  // published, a message signed with the private key and checked with the public one, and a changed message that
  // fails. In Bitcoin: every spend is a signature, on an elliptic curve rather than RSA's primes.
  const RSA = { p: 61, q: 53, e: 17, d: 2753, m: 65, forged: 66 };
  const power = (b, x, n) => { let r = 1n, a = BigInt(b) % BigInt(n), k = BigInt(x); const N = BigInt(n); while (k > 0n) { if (k & 1n) r = r * a % N; a = a * a % N; k >>= 1n; } return Number(r); };
  add("rsa", {
    title: "SIGNATURES · 1977–78",
    length: 68,
    captions: [
      [0, "Signatures · Rivest, Shamir and Adleman, 1977–78"],
      [3, "Pick two primes and keep them secret. Multiply them: that is easy."],
      [10, "Going back from the product to the primes is hard. So the product can be published."],
      [16.5, "From the primes come two keys: a public one for everyone, a private one for the owner alone."],
      [24, "To sign, the owner runs the message through the private key. Out comes a signature."],
      [32, "Anyone can run the signature through the public key. If the message comes back, the owner signed it."],
      [40, "Change one digit and the check fails. Nobody can alter a signed payment, or sign one without the private key."],
      [47, "These are toy numbers. Real keys run to hundreds of digits."],
      [52, "In Bitcoin: every spend is such a signature, checked by every node with the public key alone…"],
      [60, "…though made on an elliptic curve (ECDSA or Schnorr), not with RSA's large primes."]
    ],
    build(S) {
      const n = RSA.p * RSA.q, sig = power(RSA.m, RSA.d, n), back = power(sig, RSA.e, n);
      S.scene(0, 23.4, () => {
        S.lit([-3.6, 3.3, 0], HUE.amb, { at: 3, r: 0.3 }); S.text([-3.6, 3.3, 0], 0.62, `p = ${RSA.p}`, HUE.amb, { at: 3.2 });
        S.lit([-1.6, 3.3, 0], HUE.amb, { at: 3.6, r: 0.3 }); S.text([-1.6, 3.3, 0], 0.62, `q = ${RSA.q}`, HUE.amb, { at: 3.8 });
        S.text([-2.6, 3.3, 0], 0, "×   secret", HUE.amb, { at: 4.4 });
        S.line([-3.6, 2.9, 0], [-2.8, 2.1, 0], HUE.amb, { at: 6 }); S.line([-1.6, 2.9, 0], [-2.4, 2.1, 0], HUE.amb, { at: 6 });
        const prod = S.card([-2.6, 1.7, 0], 2.6, 0.7, HUE.teal, `n = ${RSA.p} × ${RSA.q} = ${n}`, { at: 6.8 }).to(11.5, 2, [2.6, 2.6, 0], 0.4);
        prod.label.say(13.5, `n = ${n} · public`);
        S.text([2.6, 1.85, 0], 0, `${n} = ? × ?   hard to undo`, HUE.grey, { at: 13.8 });
        S.lit([2.6, 3.7, 0], HUE.teal, { at: 17, r: 0.26 }); S.text([2.6, 3.7, 0], 0.55, `public key: n = ${n}, e = ${RSA.e}`, HUE.teal, { at: 17.2 });
        S.lit([-2.6, 0.75, 0], HUE.amb, { at: 19, r: 0.26 }); S.text([-2.6, 0.75, 0], -0.55, `private key: d = ${RSA.d}`, HUE.amb, { at: 19.2 });
      });
      S.scene(24, 51.4, () => {
        const y = 2.5, msg = S.card([-4.5, y, 0], 1.9, 0.75, HUE.pale, `message: ${RSA.m}`);
        msg.look(40.4, 99, S.slab(1.9, 0.75, HUE.red)); msg.label.say(40.4, `message: ${RSA.forged}`, "#ffffff"); msg.beat(40.4);
        S.lit([-2.5, y, 0], HUE.amb, { at: 25, r: 0.26 }); S.text([-2.5, y, 0], -0.55, "private key", HUE.amb, { at: 25 });
        S.line([-3.5, y, 0], [-2.85, y, 0], HUE.amb, { at: 25.6 }); S.line([-2.15, y, 0], [-1.45, y, 0], HUE.amb, { at: 26.6 });
        S.text([-2.5, y, 0], 0.62, `${RSA.m}^${RSA.d} mod ${n}`, HUE.grey, { at: 26.2 });
        S.card([-0.4, y, 0], 2, 0.75, HUE.gold, `signature: ${sig}`, { at: 27.4 }).beat(28);
        S.lit([1.7, y, 0], HUE.teal, { at: 32.4, r: 0.26 }); S.text([1.7, y, 0], -0.55, "public key", HUE.teal, { at: 32.4 });
        S.line([0.65, y, 0], [1.35, y, 0], HUE.teal, { at: 33 }); S.line([2.05, y, 0], [2.75, y, 0], HUE.teal, { at: 34 });
        S.text([1.7, y, 0], 0.62, `${sig}^${RSA.e} mod ${n}`, HUE.grey, { at: 33.6 });
        const got = S.card([3.9, y, 0], 2.1, 0.75, HUE.green, `comes back: ${back}`, { at: 34.8 });
        got.look(41.4, 99, S.slab(2.1, 0.75, HUE.red)); got.label.say(41.4, `${back} is not ${RSA.forged}`, "#ffffff");
        S.mark([3.9, y + 0.85, 0], true, { at: 36, out: 41 }); S.mark([3.9, y + 0.85, 0], false, { at: 41.6 });
        S.text([0, 0.7, 0], 0, "toy numbers: real keys run to hundreds of digits", HUE.grey, { at: 47 });
      });
      S.scene(52, 99, () => {
        S.bitcoin(52);
        S.card([0, 2.3, 0.3], 3.2, 0.8, HUE.btc, "Alice pays Bob 0.5 BTC");
        S.act(S.hoop(0.3, HUE.gold), [1.95, 2.3, 0.3], { at: 53 }); S.text([1.95, 2.3, 0.3], 0.5, "Alice's signature", HUE.gold, { at: 53.2 });
        for (let i = 0; i < 6; i++) { const a = TAU * i / 6 + 0.5, q = [4.4 * Math.cos(a), 2.2 + 1.5 * Math.sin(a), -0.2]; S.act(S.orb(0.22, HUE.btc), q, { at: 54 + 0.2 * i }); S.mark([q[0] + 0.45, q[1], q[2]], true, { at: 56 + 0.5 * i }); }
        S.text([0, 0.1, 0], 0, "every node checks it · ECDSA or Schnorr on an elliptic curve, not RSA", HUE.hot, { at: 60 });
      });
    }
  });

  // The Byzantine Generals (Lamport, Shostak and Pease, July 1982): seven generals round a city agreeing by
  // messenger, two of them traitors who tell their neighbours different things. In Bitcoin: Satoshi's letter of
  // 13 November 2008, the proof-of-work chain as the agreement.
  add("byzantine", {
    title: "BYZANTINE GENERALS · 1982",
    length: 70,
    captions: [
      [0, "The Byzantine Generals · Lamport, Shostak and Pease, July 1982"],
      [3, "Generals camped round a city must all attack or all hold back. Half an attack is a defeat."],
      [10, "They can only talk by messenger."],
      [13.5, "A loyal general passes on the order as he heard it."],
      [19, "But some are traitors, and tell one neighbour ATTACK and the other RETREAT."],
      [26, "Now loyal generals hold different orders, and none can tell who lied. How can they still agree on one plan?"],
      [34, "That is the problem. Agreeing among a known roll of generals was not enough for an open network."],
      [41, "On 13 November 2008 Satoshi wrote to the cryptography list that the proof-of-work chain is a solution to it."],
      [49, "In Bitcoin: a plan counts by the work done on it, and work is piled on work in a chain."],
      [57, "Everyone follows the chain with the most work. A liar would have to out-work all the honest ones together."]
    ],
    build(S) {
      const N = 7, bad = [2, 5], at = (i) => { const a = TAU * i / N + Math.PI / 2; return [4.3 * Math.cos(a), 1.7 + 1.4 * Math.sin(a), 0.5 * Math.sin(a)]; };
      const city = S.card([0, 1.7, 0], 1.2, 0.9, HUE.amb, "THE CITY", { at: 3, out: 48.6, d: 0.4 });
      S.text(city, 0.75, "?", HUE.red, { at: 27, out: 48.6, size: 2.2 });
      const said = [];
      for (let i = 0; i < N; i++) {
        const p = at(i), g = S.act(S.figure(HUE.blu), p, { at: 3.6 + 0.3 * i });
        if (bad.includes(i)) g.look(19.4, 99, S.figure(HUE.red));
        said.push(S.text(g, 0.75, "ATTACK", HUE.green, { at: 14.5 + 0.5 * ((i + 6) % N), size: 0.9 }));
        S.line(p, at((i + 1) % N), HUE.grey, { at: 10 + 0.15 * i, w: 0.02 });
        // The messengers: the order passed round, and from a traitor one true and one false.
        const liar = bad.includes(i);
        S.courier(S.gem(0.11, HUE.green), p, at((i + 1) % N), { at: 13.6 + 0.3 * i, out: 48, every: 2.6, dur: 1.5, arc: 0.25 });
        if (liar) S.courier(S.gem(0.13, HUE.red), p, at((i + N - 1) % N), { at: 19.6, out: 48, every: 2.6, dur: 1.5, arc: 0.25 });
      }
      for (const i of bad) { said[i].say(19.4, "TRAITOR", HUE.red); said[(i + N - 1) % N].say(21.5, "RETREAT?", HUE.red).say(57, "ATTACK", HUE.gold); said[(i + 1) % N].say(57, "ATTACK", HUE.gold); }
      for (let i = 0; i < N; i++) if (!bad.includes(i)) said[i].say(57.01, "ATTACK ✓", HUE.gold);
      S.text([0, 0.05, 0], 0, "13 NOV 2008 · Satoshi, cryptography list", HUE.hot, { at: 41.4, out: 48.6 });
      S.scene(49, 99, () => {
        S.bitcoin(49);
        S.blocks([-2.9, 2, 0.4], 6, { at: 50, step: 1.2 });
        S.text([0, 2.62, 0.4], 0, "the chain with the most work is the agreement", HUE.hot, { at: 56 });
        // A liar's own chain, falling behind.
        S.blocks([-0.6, 1, 0.6], 2, { at: 58.5, step: 2.4, color: HUE.red, pitch: 1 });
        S.line([-1.75, 1.65, 0.4], [-0.95, 1.2, 0.6], HUE.red, { at: 58.2, w: 0.03 });
      });
    }
  });

  // Blind signatures (David Chaum, August 1982), in his own picture: a note sealed in a carbon-lined envelope, the
  // bank's signature going through onto it unseen, and the bank later knowing its signature but not the note.
  // In Bitcoin: the bank is what was removed, and the blinding with it: payments are public.
  add("chaum", {
    title: "BLIND SIGNATURES · 1982",
    length: 66,
    captions: [
      [0, "Blind signatures · David Chaum, August 1982"],
      [3, "You write a note with a serial number only you know."],
      [8.5, "You seal it in an envelope lined with carbon paper and hand it to the bank."],
      [16, "The bank signs the outside and takes a coin's worth from your account. It never sees the number."],
      [24, "The signature went through the carbon onto the note inside. Take off the envelope: a signed note."],
      [32, "Spend it at a shop. The shop shows it to the bank."],
      [39, "Its signature is good and the number unspent, so the note is good. But it cannot tell whose note it was."],
      [47, "This is the root of private digital cash. But every such scheme still needed the bank."],
      [54, "In Bitcoin: no bank signs; every node checks every coin itself. The price: payments are public, not blinded."]
    ],
    build(S) {
      const you = [-4.7, 2.6, 0.2], desk = [0, 2.2, 0.2], shop = [4.7, 2.6, 0.2];
      S.scene(0, 53.5, () => {
        S.person([-4.7, 0.85, 0], "you", HUE.pale, { at: 3 });
        S.card([0, 3.6, 0], 2.2, 0.8, HUE.blu, "THE BANK", { at: 3.4, d: 0.3 });
        S.person([4.7, 0.85, 0], "a shop", HUE.pale, { at: 31 });
        const trip = (a) => a.to(12, 3, desk, 0.4).to(21, 3, you, 0.4).to(32.6, 3, shop, 0.6).to(36, 2.4, desk, 0.3);
        const note = trip(S.card(you, 1.5, 0.8, HUE.pale, "note #48c1", { at: 4 }));
        note.label.out = 10; S.text(note, 0, "note #48c1", HUE.pale, { at: 26.6 });
        const cover = S.act(S.slab(1.9, 1.1, "#39415a", 0.3, 0.9), [you[0], you[1], 0.45], { at: 9.4, out: 25.6 }).to(12, 3, [0, 2.2, 0.45], 0.4).to(21, 3, [you[0], you[1], 0.45], 0.4);
        S.text(cover, 0, "sealed envelope", HUE.pale, { out: 25 });
        // The bank's signature: pressed onto the envelope, and on the note from then on.
        const seal = S.act(S.hoop(0.36, HUE.gold, 0.04), [0, 3.4, 0.65], { at: 16.4 }).to(16.8, 1.2, [0.45, 2.2, 0.65]).to(21, 3, [you[0] + 0.45, you[1], 0.65], 0.4).to(32.6, 3, [shop[0] + 0.45, shop[1], 0.65], 0.6).to(36, 2.4, [0.45, 2.2, 0.65], 0.3);
        seal.beat(18);
        S.text([2.2, 3.6, 0], 0, "your account: −1 coin", HUE.amb, { at: 18.6, out: 31 });
        S.mark([1.5, 2.2, 0.2], true, { at: 39.4 });
        S.text([0, 1.35, 0.2], 0, "signature good · number unspent · whose note? no way to tell", HUE.green, { at: 40.6 });
        S.line([-1.1, 3.4, 0], [-2.9, 2.2, 0], HUE.red, { at: 42.5, w: 0.03, grow: 1.2 }); S.text([-3.1, 2.05, 0], 0, "?", HUE.red, { at: 43.6, size: 1.6 });
      });
      S.scene(54, 99, () => { S.bitcoin(54); S.peers(54, "no bank · every node checks the coin against one shared, public record"); });
    }
  });

  // Elliptic curves (Koblitz and Miller, independently, 1985) on the room's own curve, y² = x³ + 7 over the real
  // numbers for its shape: two points added by the line through them, then one point added to itself again and
  // again (worked truly: `plus`). In Bitcoin: secp256k1, the same equation over a prime field; ECDSA and Schnorr.
  const CURVE = { x0: 0.7, sx: 2, y0: 2.1, sy: 0.315, tip: -Math.cbrt(7), end: 3.3, G: -1.2 };
  const lift = (x) => Math.sqrt(Math.max(0, x * x * x + 7));
  const plus = (P, Q) => { const m = P === Q ? 3 * P[0] * P[0] / (2 * P[1]) : (Q[1] - P[1]) / (Q[0] - P[0]), x = m * m - P[0] - Q[0]; return [x, -(P[1] + m * (x - P[0]))]; };
  add("ecc", {
    title: "ELLIPTIC CURVES · 1985",
    length: 68,
    captions: [
      [0, "Elliptic curves · Koblitz and Miller, independently, 1985"],
      [3, "Take a curve like this one: y² = x³ + 7."],
      [8, "Its points can be added. Draw a line through P and Q: it strikes the curve at one more point."],
      [16, "Drop straight through to the other side. That point is P + Q."],
      [22, "Now add one point, G, to itself again and again: G, 2G, 3G… The point jumps about the curve."],
      [31, "Going forward is easy. Given only where it landed, finding how many jumps it took is hard."],
      [38, "So the count is a private key, and the landing point its public key. A 256-bit key matches a 3,072-bit RSA key."],
      [47, "In Bitcoin: this very equation, secp256k1, over a 256-bit prime field. Small keys keep every transaction short."],
      [55, "A private key is a number; the public key is that many additions of G. Every spend is signed with it: ECDSA, and Schnorr since Taproot in 2021."]
    ],
    build(S) {
      const { beam, merge, noShadow } = BL.models, at = (P, z = 0) => [(P[0] - CURVE.x0) * CURVE.sx, CURVE.y0 + P[1] * CURVE.sy, z];
      const xs = Array.from({ length: 31 }, (_, i) => CURVE.tip + (CURVE.end - CURVE.tip) * (i / 30) ** 2), bits = [];
      for (const side of [1, -1]) for (let i = 1; i < xs.length; i++) { const a = at([xs[i - 1], side * lift(xs[i - 1])]), b = at([xs[i], side * lift(xs[i])]); bits.push(beam(a[0], a[1], 0, b[0], b[1], 0, 0.05, HUE.teal, 0.9)); }
      S.act(S.geo(noShadow(merge(...bits))), [0, 0, 0], { at: 3 });
      S.text([-3.6, 3.9, 0], 0, "y² = x³ + 7", HUE.teal, { at: 4, size: 1.3 });
      const dot = (P, name, color, o, dy = 0.5) => { const a = S.lit(at(P, 0.15), color, { r: 0.17, ...o }); S.text(a, dy, name, color, { size: 1.2 }); return a; };
      S.scene(8, 21.6, () => {
        const P = [-1.8, lift(-1.8)], Q = [0, lift(0)], R = plus(P, Q), third = [R[0], -R[1]];
        dot(P, "P", HUE.amb, { at: 8.4 }); dot(Q, "Q", HUE.amb, { at: 9 });
        S.line(at(P, 0.15), at(third, 0.15), HUE.gold, { at: 10.4, grow: 2.4, w: 0.035 });
        dot(third, "a third point", HUE.grey, { at: 12.8 }, 0.45);
        S.line(at(third, 0.15), at(R, 0.15), HUE.org, { at: 16.4, grow: 1.6, w: 0.035 });
        dot(R, "P + Q", HUE.org, { at: 18 }, -0.5).beat(18.6);
      });
      // G and its multiples, as far as they stay on the page.
      const G = [CURVE.G, lift(CURVE.G)], mult = [G];
      for (let k = 2; k <= 4; k++) mult.push(plus(mult[k - 2], k === 2 ? mult[0] : G));
      dot(G, "G", HUE.gold, { at: 22.4 }, -0.5);
      S.scene(22, 46.4, () => {
        const hop = S.act(S.gem(0.13, "#ffffff"), at(G, 0.3), { at: 23.6, out: 31 });
        for (let k = 2; k <= 4; k++) { hop.to(22.4 + 1.8 * (k - 1), 1.4, at(mult[k - 1], 0.3), 0.3); dot(mult[k - 1], `${k}G`, HUE.amb, { at: 23.6 + 1.8 * (k - 1) }, k === 3 ? -0.5 : 0.5); }
        S.text([3.4, 2.1, 0], 0, "5G, 6G, 7G … on round the curve", HUE.amb, { at: 29.4, out: 37.6 });
        S.text([-3.2, 0.5, 0], 0, "forward: easy · back: hard", HUE.grey, { at: 31.4, out: 37.6 });
        S.text([-2.9, 0.75, 0], 0, "private key: the count k", HUE.amb, { at: 38.4 });
        S.text([-2.9, 0.3, 0], 0, "public key: the point k·G", HUE.teal, { at: 40 });
        S.text([3.4, 2.1, 0], 0, "256 bits here ≈ 3,072 bits of RSA", HUE.pale, { at: 42 });
      });
      S.scene(47, 99, () => {
        S.bitcoin(47);
        S.text([3, 3.55, 0], 0, "secp256k1 · y² = x³ + 7 over a 256-bit prime field", HUE.hot, { at: 48 });
        dot(mult[2], "public key = k·G", HUE.teal, { at: 55.6 }, -0.5).beat(56.4);
        S.text([-2.9, 0.75, 0], 0, "private key = k, a number", HUE.amb, { at: 55 });
        S.text([-2.9, 0.3, 0], 0, "signs every spend: ECDSA · Schnorr since Taproot (2021)", HUE.hot, { at: 59.5 });
      });
    }
  });

  // The Crypto Anarchist Manifesto (Timothy C. May, 1988): one leaflet copied from hand to hand, and its argument,
  // two people dealing through an anonymous network that a watcher cannot follow. In Bitcoin: context, the culture.
  add("may88", {
    title: "CRYPTO ANARCHY · 1988",
    length: 56,
    captions: [
      [0, "Crypto anarchy · Timothy C. May, 1988"],
      [3, "A short leaflet, the Crypto Anarchist Manifesto, handed round at the Crypto '88 conference."],
      [10, "Copied from hand to hand, May read it at the first cypherpunks meeting in 1992."],
      [16.5, "Its argument: with public-key cryptography and anonymous networks, people can deal with one another…"],
      [24, "…and no government is able to watch them, or to stop them."],
      [31, "It gave the idea that code, not law, could protect value. What it lacked was any working money to trade in."],
      [39, "In Bitcoin: no mechanism comes from the leaflet. It is context: the culture the later money ideas grew in."],
      [47, "Twenty years on, Bitcoin is a money whose rules are kept by code, on a network anyone may join."]
    ],
    build(S) {
      const leaf = [-4.5, 2.5, 0];
      S.act(S.slab(1.7, 2.2, HUE.pale, 0.1), leaf, { at: 3 });
      for (let i = 0; i < 7; i++) S.act(S.solid(i === 0 ? 0.9 : 1.2 - 0.25 * (i % 3), 0.07, i === 0 ? HUE.amb : HUE.pale), [leaf[0] - (i === 0 ? 0 : 0.125 * (i % 3)), leaf[1] + 0.8 - 0.25 * i, 0.12], { at: 3.4 + 0.12 * i });
      S.text(leaf, 1.4, "THE CRYPTO ANARCHIST MANIFESTO", HUE.amb, { at: 3.6 });
      S.text(leaf, -1.4, "Timothy C. May · 1988", HUE.pale, { at: 4.2 });
      S.scene(0, 38.5, () => {
        // The copies, out from the leaflet along the top.
        for (let i = 0; i < 7; i++) S.act(S.slab(0.5, 0.66, HUE.pale, 0.06), leaf, { at: 10 + 0.55 * i, s: 0.9 }).to(10.1 + 0.55 * i, 1.6, [-2.4 + 1.15 * i, 3.6 + 0.2 * Math.sin(i * 1.7), 0.3 * Math.cos(i)], 0.5);
        S.text([-1.2, 3.6, 0], -0.6, "Crypto '88", HUE.pale, { at: 10.6, out: 16.4 }); S.text([3.4, 3.6, 0], -0.6, "first cypherpunks meeting, 1992", HUE.pale, { at: 13.6, out: 16.4 });
        // Two people dealing through relays, and the watcher who cannot follow it.
        const a = [-2.2, 1.15, 0], b = [4.9, 1.15, 0], relay = [[-0.6, 2, 0.4], [1.3, 1.3, -0.3], [3.1, 2, 0.3]];
        S.person(a, "one", HUE.teal, { at: 17 }); S.person(b, "another", HUE.teal, { at: 17.4 });
        relay.forEach((q, i) => S.act(S.orb(0.19, HUE.grey), q, { at: 18 + 0.2 * i }));
        const stops = [[a[0], 1.6, 0], ...relay, [b[0], 1.6, 0]];
        S.text(relay[1], -0.45, "anonymous network", HUE.grey, { at: 18.8 });
        // A sealed message hopping one way, and its answer the other.
        for (let i = 0; i < 4; i++) {
          S.line(stops[i], stops[i + 1], HUE.grey, { at: 18.6, w: 0.022 });
          S.courier(S.gem(0.12, HUE.teal), stops[i], stops[i + 1], { at: 19.5 + 1.3 * i, every: 5.2, dur: 1.3 });
          S.courier(S.gem(0.12, HUE.gold), stops[4 - i], stops[3 - i], { at: 22.1 + 1.3 * i, every: 5.2, dur: 1.3 });
        }
        S.act(S.hoop(0.3, HUE.red, 0.035), [1.3, 2.75, 0.2], { at: 24.4 });
        S.text([1.3, 2.75, 0.2], 0, "watcher", HUE.red, { at: 24.6 }).say(27, "who deals with whom? no way to tell");
        S.line([1.3, 2.45, 0.2], [1.3, 1.75, -0.1], HUE.red, { at: 25.2, out: 28, w: 0.03, grow: 1 });
      });
      S.scene(39, 99, () => {
        S.bitcoin(39);
        S.blocks([-1.6, 2.5, 0.2], 5, { at: 40.5, step: 0.8 });
        S.text([0.7, 3.25, 0.2], 0, "1988: the aim, and no money", HUE.pale, { at: 40 });
        S.text([0.7, 1.75, 0.2], 0, "2009: a money whose rules are kept by code", HUE.hot, { at: 47.4 });
      });
    }
  });

  // DigiCash (David Chaum's company): ecash withdrawn blinded from the bank, kept on a PC, spent at a shop and
  // cleared by the bank, which cannot trace it; then the company gone in 1998 and its coins with it. In Bitcoin:
  // no issuer and no single server.
  add("digicash", {
    title: "DIGICASH · 1989",
    length: 64,
    captions: [
      [0, "DigiCash · David Chaum's company, Amsterdam, 1989"],
      [4, "It put his blind signatures to work as ecash: coins kept on your own PC."],
      [9.5, "Your wallet makes coins and blinds them in envelopes. The bank signs them unseen and takes the money."],
      [17, "Your wallet takes the envelope off. To spend, you hand the bare coin to a shop."],
      [24, "The shop passes it to the bank, which checks its own signature and that the coin was not spent before."],
      [31.5, "The bank cannot trace the coin back to you. Private digital cash, running: CyberBucks from 1994, real dollars at Mark Twain Bank from 1995."],
      [41, "But few merchants joined, and every coin went through one company. In November 1998 DigiCash went bankrupt."],
      [48, "Cash that depends on one issuer dies with it."],
      [53, "In Bitcoin: no company issues or clears coins. Every node keeps the record of spent coins, so there is no issuer to fail."]
    ],
    build(S) {
      const bank = [-4.3, 3.3, 0], pc = [0, 1.5, 0], shop = [4.3, 3.3, 0];
      S.scene(0, 52.5, () => {
        const b = S.card(bank, 2.4, 0.8, HUE.blu, "THE BANK · one server", { at: 4, d: 0.3 });
        b.look(44, 99, S.slab(2.4, 0.8, HUE.grey, 0.3)); b.label.say(44, "BANKRUPT · NOV 1998", HUE.red);
        S.card(pc, 2.2, 0.7, HUE.teal, "your PC · wallet", { at: 4.6, dy: -0.62 });
        S.card(shop, 1.6, 0.8, HUE.teal, "a shop", { at: 17.6, d: 0.3 });
        for (let i = 0; i < 3; i++) {
          const rest = [-0.7 + 0.7 * i, 1.6, 0.35], t = 10 + 1.3 * i, c = S.act(S.coin(0.26, HUE.gold), [bank[0] + 0.3 * i, 2.5, 0.35], { at: t }).to(t + 0.6, 2.4, rest, 0.6);
          S.act(S.slab(0.7, 0.7, "#39415a", 0.2, 0.9), [bank[0] + 0.3 * i, 2.5, 0.55], { at: t, out: 17.6 + 0.3 * i }).to(t + 0.6, 2.4, [rest[0], rest[1], 0.55], 0.6);
          if (i === 2) c.to(19.5, 2.6, [shop[0], 2.5, 0.35], 0.6).to(25, 3, [bank[0] + 1.9, 3.3, 0.35], 0.5).beat(28.2);
          else c.look(45, 99, S.coin(0.26, HUE.grey));
        }
        S.mark([bank[0] + 2.5, 3.3, 0.35], true, { at: 28.4, out: 43.6 });
        S.text([bank[0], 2.45, 0], 0, "my signature · not spent before", HUE.green, { at: 28.8, out: 43.6 });
        S.line([bank[0] + 1, 2.9, 0], [-1.5, 2.1, 0], HUE.red, { at: 32, out: 43.6, w: 0.03, grow: 1.2 });
        S.text([-1.5, 2.1, 0], -0.3, "whose coin? cannot trace it", HUE.red, { at: 33.2, out: 43.6 });
        S.text([2.6, 0.6, 0], 0, "CyberBucks trial 1994 · Mark Twain Bank 1995", HUE.pale, { at: 35, out: 43.6 });
        S.text([0, 0.55, 0], 0, "the coins die with their issuer", HUE.red, { at: 48 });
      });
      S.scene(53, 99, () => { S.bitcoin(53); S.peers(53, "no issuer · no single server · every node keeps the record of spent coins"); });
    }
  });

  // Time-stamping (Haber and Stornetta, August 1990): four certificates, each holding its document's hash, its time
  // and the hash of the certificate before (real SHA-256, six digits shown), one altered so that its hash no longer
  // matches the copy the next one holds (that one link breaks; hiding it would mean remaking every later one), and
  // the newest hash printed in the newspaper. In Bitcoin: the whitepaper's timestamp server, references 3, 4 and 5;
  // each block header's previous-block hash.
  add("timestamp", {
    title: "TIME-STAMPING · 1990",
    length: 68,
    captions: [
      [0, "Time-stamping · Haber and Stornetta, August 1990"],
      [3, "How do you prove a digital document existed at a certain time, and has not been changed since?"],
      [10, "Send its hash to a stamping service. The certificate holds that hash, the time, and the hash of the certificate before."],
      [19, "So every certificate is tied to the one before it: a chain."],
      [25, "Alter an old one and its hash changes: it no longer matches the hash the next one holds. To hide that, every later certificate must be remade."],
      [34, "And the newest hash was printed where nobody can change it: in the New York Times' classified ads, every week from 1995."],
      [42, "With Dave Bayer, in 1993, they batched documents under one Merkle root: as every Bitcoin block does."],
      [48, "In Bitcoin: the whitepaper's \"timestamp server\" is this idea; it cites them as [3], [4] and [5]."],
      [55, "Every block header holds the hash of the block before. They still had one stamping service to trust; in Bitcoin the nodes do the stamping, with proof of work."]
    ],
    build(S) {
      const H = BL.lifehash.hash, six = (h) => h.slice(0, 6), docs = ["a deed", "a lab notebook", "a photograph", "a contract"], N = docs.length;
      const chainOf = (list) => { const out = []; let prev = "000000"; for (let i = 0; i < N; i++) { const doc = six(H(list[i])), own = six(H(`${doc} 10:0${i} ${prev}`)); out.push({ doc, prev, own }); prev = own; } return out; };
      const good = chainOf(docs), bad = chainOf(docs.map((d, i) => (i === 1 ? "a lab notebook, altered" : d)));
      S.scene(0, 47.5, () => {
        for (let i = 0; i < N; i++) {
          const p = [-4.35 + 2.9 * i, 1.75, 0], t = 10.5 + 2.2 * i, c = S.act(S.slab(2.3, 1.7, HUE.blu, 0.16), p, { at: t });
          S.text(p, 1.05, docs[i], HUE.pale, { at: 4 + 0.6 * i });
          const doc = S.text(c, 0.52, `doc ${good[i].doc}`, HUE.pale), prev = S.text(c, -0.2, `prev ${good[i].prev}`, i ? HUE.gold : HUE.grey), own = S.text(c, -0.56, `hash ${good[i].own}`, HUE.gold);
          S.text(c, 0.16, `time 10:0${i}`, HUE.pale);
          const tie = i ? S.line([p[0] - 1.75, 1.2, 0.1], [p[0] - 1.15, 1.55, 0.1], HUE.gold, { at: t + 0.6, w: 0.045 }) : null;
          // The second certificate altered: its document's hash changes, and so its own. The third still holds the
          // old one, so the link between those two breaks, and only that one: the later certificates are as they were.
          if (i === 1) { c.look(25.5, 33, S.slab(2.3, 1.7, HUE.red, 0.16)); doc.say(25.5, `doc ${bad[1].doc}`, HUE.red).say(33, `doc ${good[1].doc}`, HUE.pale); own.say(27, `hash ${bad[1].own}`, HUE.red).say(33, `hash ${good[1].own}`, HUE.gold); }
          if (i === 2) { tie.look(28.5, 33, S.lineGeo([p[0] - 1.75, 1.2, 0.1], [p[0] - 1.15, 1.55, 0.1], HUE.red, 0.045)); prev.say(28.5, `prev ${good[2].prev} ✗`, HUE.red).say(33, `prev ${good[2].prev}`, HUE.gold); }
        }
        S.text([-1.45, 0.5, 0.1], 0, `${bad[1].own} is not ${good[1].own}: the link is broken`, HUE.red, { at: 28.8, out: 33 });
        S.text([2.9, 0.15, 0.1], 0, "to hide it: remake every later one", HUE.pale, { at: 30.6, out: 33 });
        S.card([3.6, 3.65, 0.2], 3.4, 0.7, HUE.pale, `NEWSPAPER · ${good[N - 1].own}`, { at: 34.5 });
        S.line([4.35, 2.65, 0.1], [4.1, 3.25, 0.2], HUE.gold, { at: 34.2, w: 0.035 });
        // The 1993 paper's tree: four documents under one hash.
        const leaves = [-5, -4.3, -3.6, -2.9].map((x) => [x, 3.25, 0.2]), mids = [[-4.65, 3.65, 0.2], [-3.25, 3.65, 0.2]], top = [-3.95, 4.05, 0.2];
        leaves.forEach((q, i) => { S.lit(q, HUE.teal, { at: 42.4 + 0.15 * i, r: 0.12 }); S.line(q, mids[i >> 1], HUE.teal, { at: 43, w: 0.03 }); });
        mids.forEach((q) => { S.lit(q, HUE.amb, { at: 43.6, r: 0.13 }); S.line(q, top, HUE.amb, { at: 44, w: 0.03 }); });
        S.lit(top, HUE.org, { at: 44.6, r: 0.16 });
      });
      S.scene(48, 99, () => {
        S.bitcoin(48);
        S.text([0, 3.5, 0], 0, "whitepaper §3 Timestamp Server · references [3] [4] [5]", HUE.gold, { at: 48.6 });
        const row = S.blocks([-3.45, 2.3, 0.2], 5, { at: 50, step: 0.9, pitch: 1.72, names: ["block", "block", "block", "block", "newest block"] });
        for (let i = 1; i < 5; i++) S.text([row[i].x - 0.86, 2.3, 0.2], 0.3, "prev hash", HUE.gold, { at: 55.4 + 0.3 * i, size: 0.85 });
        for (let i = 0; i < 5; i++) S.act(S.orb(0.17, HUE.btc), [-3 + 1.5 * i, 0.75, 0.3], { at: 59 + 0.2 * i }).beat(61 + 0.4 * i);
        S.text([0, 0.3, 0.3], 0, "no stamping service: the nodes stamp, by proof of work", HUE.hot, { at: 59.6 });
      });
    }
  });

  // PGP (Phil Zimmermann, June 1991): a message locked with the receiver's public key and signed with the sender's
  // private one, then the web of trust, six keys vouching for their neighbours. In Bitcoin: context, the habit of
  // holding your own keys.
  add("pgp", {
    title: "PGP · 1991",
    length: 66,
    captions: [
      [0, "PGP · Phil Zimmermann, June 1991"],
      [3, "Pretty Good Privacy put public-key cryptography on an ordinary PC, free."],
      [9, "Alice locks a message with Bob's public key. Only Bob's private key opens it."],
      [17.5, "She signs it with her own private key, so Bob knows it is from her, and unchanged."],
      [24, "But is that really Bob's key? People sign one another's keys to vouch for them: a web of trust, with no authority in the middle."],
      [33, "It spread by floppy disk and Usenet, beyond US borders. A three-year export investigation followed, dropped in 1996."],
      [41, "Key pairs, fingerprints and signed messages became everyday tools, for the people who would later argue about digital money."],
      [49, "In Bitcoin: PGP itself is not part of the protocol, but the habit is. You make your own key pair and keep the private half."],
      [57, "A spend is a message signed with it, and nobody is asked for permission to make a key."]
    ],
    build(S) {
      S.scene(0, 23.5, () => {
        S.person([-4.7, 0.95, 0], "Alice", HUE.pale, { at: 3 }); S.person([4.7, 0.95, 0], "Bob", HUE.pale, { at: 3.4 });
        S.lit([4.7, 2.35, 0], HUE.teal, { at: 9.2 }); S.text([4.7, 2.35, 0], 0.5, "Bob's public key", HUE.teal, { at: 9.4 });
        S.act(S.gem(0.18, HUE.teal), [4.7, 2.35, 0], { at: 9.8, out: 12.8 }).to(10, 2.2, [-3.3, 2.6, 0.3], 0.7);
        const msg = S.card([-3.3, 2.6, 0], 2.3, 0.75, HUE.pale, "meet me at noon", { at: 5 }).to(13.4, 2.6, [2.6, 2.6, 0], 0.5);
        msg.look(12.4, 16.6, S.slab(2.3, 0.75, "#39415a", 0.14, 0.9)); msg.label.say(12.4, "x9$kq#2f·7Tb!w", HUE.grey).say(16.6, "meet me at noon", "#ffffff");
        S.lit([4.7, 3.35, 0], HUE.amb, { at: 15.6 }).beat(16.4); S.text([4.7, 3.35, 0], 0.5, "Bob's private key", HUE.amb, { at: 15.8 });
        S.act(S.hoop(0.3, HUE.gold, 0.035), [-4.7, 2, 0.3], { at: 17.8 }).to(18.4, 2.2, [3.55, 2.6, 0.3], 0.6);
        S.text([-4.7, 2, 0.3], 0.45, "Alice's private key signs", HUE.gold, { at: 17.8 });
        S.mark([2.6, 3.3, 0], true, { at: 21 }); S.text([2.6, 1.85, 0], 0, "from Alice · unchanged", HUE.green, { at: 21.2 });
      });
      S.scene(24, 48.5, () => {
        const names = ["Alice", "Bob", "Carol", "Dan", "Erin", "Frank"], at = (i) => { const a = TAU * i / 6 + 0.5; return [3.5 * Math.cos(a), 2.2 + 1.45 * Math.sin(a), 0.5 * Math.sin(a)]; };
        names.forEach((n, i) => { S.lit(at(i), i % 2 ? HUE.teal : HUE.blu, { at: 24.3 + 0.2 * i, r: 0.24 }); S.text(at(i), -0.5, `${n}'s key`, HUE.pale, { at: 24.5 + 0.2 * i }); S.line(at(i), at((i + 1) % 6), HUE.gold, { at: 26 + 0.7 * i, w: 0.03 }); });
        S.line(at(0), at(3), HUE.gold, { at: 30.4, w: 0.02 }); S.line(at(1), at(4), HUE.gold, { at: 30.8, w: 0.02 });
        S.text([0, 2.2, 0], 0.45, "each signs its neighbours' keys", HUE.gold, { at: 27, out: 40.6 });
        for (let i = 0; i < 4; i++) { const a = TAU * i / 4 + 0.9; S.courier(S.solid(0.3, 0.3, HUE.pale, 0.05), [0, 2.2, 0.6], [5.6 * Math.cos(a), 2.2 + 2.1 * Math.sin(a), 0.6], { at: 33.2 + 0.5 * i, out: 40.6, every: 2.2, dur: 1.9 }); }
        S.text([0, 2.2, 0], -0.1, "floppies · Usenet", HUE.pale, { at: 33.4, out: 40.6 });
        S.text([0, 1.65, 0], 0, "US export case, 1993–96: dropped", HUE.pale, { at: 37, out: 40.6 });
      });
      S.scene(49, 99, () => {
        S.bitcoin(49);
        S.lit([-3.6, 2.4, 0], HUE.amb, { r: 0.3 }); S.text([-3.6, 2.4, 0], -0.62, "your private key · kept", HUE.amb);
        S.line([-3.2, 2.4, 0], [-1.2, 2.4, 0], HUE.teal, { at: 50, grow: 1 });
        S.lit([-0.8, 2.4, 0], HUE.teal, { at: 50.8, r: 0.3 }); S.text([-0.8, 2.4, 0], -0.62, "your public key", HUE.teal, { at: 51 });
        S.card([3.1, 2.4, 0.2], 2.9, 0.8, HUE.btc, "pay Bob 0.5 BTC", { at: 57 });
        S.act(S.hoop(0.3, HUE.gold, 0.035), [-3.6, 2.4, 0.3], { at: 57.6 }).to(58, 1.8, [4.85, 2.4, 0.3], 0.6);
        S.text([3.1, 3.2, 0.2], 0, "a spend: a signed message", HUE.hot, { at: 58.6 });
      });
    }
  });
})();
