// The board-key escrow for blind hands at the hosted tables (#974; docs/poker-blind-deal.md, "Departures"), on
// poker-crypto.js's P-256 group, shared by the page, the Worker and the tests. Experimental and unaudited.
//
// Each seat in a blind hand has two per-hand keys: its hand key x (X = xG), never escrowed, and a board key b (B = bG).
// At the deal each seat converts every board card from its hand key to its board key, publishing S = (x − b)·A with a
// proof against X − B (`convert`); a board card then opens with each seat's b·A alone. A person's b is split in two
// locks (`split`): the table's piece b₀ and a Feldman sharing of b − b₀ among the other people (degree t − 1, evaluated at
// seat + 1, never 0), each piece sealed to its holder's per-hand encryption key (`seal`, ECDH + HKDF + AES-GCM through
// Web Crypto), checked against the commitments (`pieceValid`) before any card is dealt. If a person vanishes, the table
// and any t of the other people each give a proved partial share of b·A (`partial`, checked against the piece's public
// point, `publicPiece`), combined into that person's b·A (`combine`). So the escrow can only ever open a board card, or
// an all-in player's own hand (converted with that action): never a live or folded hand, which stays under x.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const C = () => BL.pokerCrypto, M = () => BL.pokerCrypto.math;
  const hex = n => n.toString(16).padStart(64, "0");
  const big = s => { if (typeof s !== "string" || !/^[0-9a-f]{64}$/.test(s)) throw new Error("Invalid scalar"); const n = BigInt("0x" + s); if (n >= M().N) throw new Error("Scalar out of range"); return n; };
  const modN = x => { const N = M().N, r = x % N; return r < 0n ? r + N : r; };
  const randomScalar = () => {
    const b = new Uint8Array(32), N = M().N;
    let n;
    do { globalThis.crypto.getRandomValues(b); n = BigInt("0x" + Array.from(b, x => x.toString(16).padStart(2, "0")).join("")); } while (!n || n >= N);
    return n;
  };
  const invN = x => {
    const N = M().N;
    let a = modN(x), b = N, u = 1n, v = 0n;
    while (b) { const q = a / b; [a, b] = [b, a - q * b]; [u, v] = [v, u - q * v]; }
    return modN(u);
  };

  /** The escrow's threshold among the other people for `people` seated (#974's table): heads-up the one opponent, else
   * half the people seated, at least two. Always with the table's own piece. */
  const threshold = people => people <= 2 ? 1 : Math.max(2, Math.floor(people / 2));

  /** Splits board key `b` (hex) for holders at `seats` (other people) with threshold `t`: the table's piece, the
   * commitments to the people's polynomial (C₀ + table's piece·G = B) and each holder's piece, by seat. */
  const split = (b, seats, t) => {
    if (!Array.isArray(seats) || seats.length < t || t < 1) throw new Error("Not enough holders");
    const server = randomScalar(), rest = modN(big(b) - server);
    const coeff = [rest]; for (let k = 1; k < t; k++) coeff.push(randomScalar());
    const G = M().G, mul = M().mul, encode = M().encode;
    const commitments = coeff.map(a => encode(mul(G, a)));
    const pieces = new Map(seats.map(seat => {
      const x = BigInt(seat + 1);
      let y = 0n; for (let k = coeff.length - 1; k >= 0; k--) y = modN(y * x + coeff[k]);
      return [seat, hex(y)];
    }));
    return { server: hex(server), serverPublic: encode(mul(G, server)), commitments, pieces };
  };
  /** A holder's public piece, Σ C_k (seat + 1)^k, from the commitments alone. */
  const publicPiece = (commitments, seat) => {
    const { add, mul, decode, encode, O } = M(), x = BigInt(seat + 1);
    let p = O, pow = 1n;
    for (const c of commitments) { p = add(p, mul(decode(c, true), pow)); pow = modN(pow * x); }
    if (!p[2]) throw new Error("Identity piece");
    return encode(p);
  };
  /** Whether a piece matches its public point, and the commitments rebuild B with the table's piece. */
  const pieceValid = (commitments, seat, piece, B, serverPublic) => {
    try {
      const { add, mul, decode, same, G } = M();
      if (!same(add(decode(commitments[0]), decode(serverPublic, true)), decode(B, true))) return false;
      return same(mul(G, big(piece)), decode(publicPiece(commitments, seat), true));
    } catch { return false; }
  };
  /** Lagrange weights at 0 for the holders `seats` (evaluated at seat + 1). */
  const lagrange = seats => new Map(seats.map(j => {
    const xj = BigInt(j + 1);
    let num = 1n, den = 1n;
    for (const k of seats) if (k !== j) { const xk = BigInt(k + 1); num = modN(num * xk); den = modN(den * (xk - xj)); }
    return [j, modN(num * invN(den))];
  }));
  /** b·A from the table's partial (its piece times A) and t holders' partials, each [seat, D]. */
  const combine = (serverD, partials) => {
    const { add, mul, decode, encode } = M(), w = lagrange(partials.map(([seat]) => seat));
    let p = decode(serverD, true);
    for (const [seat, d] of partials) p = add(p, mul(decode(d, true), w.get(seat)));
    return encode(p);
  };

  /** A seat's two scalars as provers: its board key, and x − b for converting a card. */
  const keys = (xHex, bHex) => ({ board: C().player(bHex), convert: C().player(hex(modN(big(xHex) - big(bHex)))) });
  /** The public point x − b proves against: X − B. */
  const diff = (X, B) => M().encode(M().sub(M().decode(X, true), M().decode(B, true)));
  /** A board card after every seat's conversion: (A, B − Σ S), now under the board keys alone. */
  const converted = (card, conversions) => {
    const { sub, decode, encode } = M();
    let b = decode(card[1]);
    for (const s of conversions) b = sub(b, decode(s[0], true));
    return [card[0], encode(b)];
  };

  // Sealing a piece to its holder: ECDH between the dealer's and the holder's per-hand encryption keys (P-256 scalars of
  // their own, apart from the hand and board keys), the shared point's x through HKDF-SHA-256 into AES-GCM with a random
  // 96-bit IV, the whole binding (`info`: table, hand, dealer, holder and the commitments) as both HKDF info and AAD.
  // The holder can prove the shared point (`ecdhProof`, a Chaum-Pedersen proof that it is their key times the dealer's)
  // so a table settling a complaint opens the piece itself (`unsealWith`): nobody else ever sees it.
  const subtle = () => globalThis.crypto.subtle;
  const bytes = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16));
  const toHex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, "0")).join("");
  const encryptionKey = () => { const p = C().player(); return { secret: p.checkpoint(), public: p.publicKey, player: p }; };
  const shared = (secretHex, otherPublic) => M().encode(M().mul(M().decode(otherPublic, true), big(secretHex)));
  const aesFrom = async (point, info) => {
    if (typeof point !== "string" || !/^04[0-9a-f]{128}$/.test(point)) throw new Error("Invalid shared point");
    const hk = await subtle().importKey("raw", bytes(point.slice(2, 66)), "HKDF", false, ["deriveKey"]);
    return subtle().deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  };
  const infoOf = (binding) => new TextEncoder().encode(C().canonical(["ooga-poker-escrow-v1", binding]));
  const seal = async (enc, holderPublic, binding, pieceHex) => {
    const info = infoOf(binding), key = await aesFrom(shared(enc.secret, holderPublic), info), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: info }, key, bytes(pieceHex));
    return [toHex(iv), toHex(ct)];
  };
  const unsealWith = async (point, binding, sealed) => {
    if (!Array.isArray(sealed) || sealed.length !== 2 || !/^[0-9a-f]{24}$/.test(sealed[0]) || !/^[0-9a-f]{96}$/.test(sealed[1])) throw new Error("Invalid sealed piece");
    const info = infoOf(binding), key = await aesFrom(point, info);
    return toHex(await subtle().decrypt({ name: "AES-GCM", iv: bytes(sealed[0]), additionalData: info }, key, bytes(sealed[1])));
  };
  const unseal = (enc, dealerPublic, binding, sealed) => unsealWith(shared(enc.secret, dealerPublic), binding, sealed);
  /** The holder's proof of the point it shares with a dealer: D = e·E_dealer, proved against its own public key. */
  const ecdhProof = (enc, dealerPublic, context) => enc.player.share([dealerPublic, dealerPublic], context);
  const ecdhValid = (holderPublic, dealerPublic, context, proof) => C().shareValid(holderPublic, [dealerPublic, dealerPublic], context, proof);

  BL.pokerEscrow = Object.freeze({ threshold, split, publicPiece, pieceValid, lagrange, combine, keys, diff, converted, encryptionKey, seal, unseal, unsealWith, ecdhProof, ecdhValid,
    randomHex: () => hex(randomScalar()) });
})();
