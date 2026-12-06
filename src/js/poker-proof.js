// Verifiable dealing for the Ember Den's hosted tables (#962; the algorithms in docs/poker-verifiable-deal.md). Shared
// unchanged by the page, the Worker's poker kind (worker/src/games/poker.js) and anyone checking a hand record.
//
// Before a hand with two or more people dealt in, the table lays out 52 cards in positions 0 to 51 and publishes a
// fingerprint of each (`fingerprint`: the table, the hand's nonce, the position, the card and a salt of its own), and a
// hash of the list (`deckHash`). Each seated person's page then commits to a secret seed (`seedCommit`), and once every
// commitment is in, reveals it. The revealed seeds are hashed together (`mix`) and drive a Fisher-Yates shuffle
// (`permutation`) that maps the order the rules deal in onto the committed positions: dealt card k is the card at
// position π[k]. The server laid the cards out before it saw a seed and the players never see the layout, so nobody can
// steer a card to a seat while one person's seed is honest. A card is opened by publishing its position, card and salt,
// which anyone checks against its fingerprint (`opens`) without learning any other card.
//
// SHA-256 is computed here, synchronously, so the rules can deal without waiting and a record checks the same way
// everywhere (the suite holds it equal to Web Crypto's). Every value crossing a boundary is lowercase hex, checked by
// `fromHex`. Labels end in "-v1": a new algorithm is a new label.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const VERSION = 1, CARDS = 52, NONCE = 16, SALT = 32, SEED = 32, HASH = 32;
  const LABEL = Object.freeze({ card: "ooga-poker-card-v1", deck: "ooga-poker-deck-v1", seed: "ooga-poker-seed-v1", mix: "ooga-poker-mix-v1", perm: "ooga-poker-perm-v1" });
  const utf8 = new TextEncoder();
  // Each label as bytes with a 0 after it, so no label is a prefix of what follows it.
  const LABEL_BYTES = Object.fromEntries(Object.entries(LABEL).map(([k, v]) => { const b = utf8.encode(v), o = new Uint8Array(b.length + 1); o.set(b); return [k, o]; }));

  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const W = new Uint32Array(64);
  /** SHA-256 of `bytes` (a Uint8Array), as 32 bytes. */
  const sha256 = (bytes) => {
    const n = bytes.length, total = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(total);
    m.set(bytes); m[n] = 0x80;
    const bits = n * 8, dv = new DataView(m.buffer);
    dv.setUint32(total - 8, Math.floor(bits / 0x100000000)); dv.setUint32(total - 4, bits >>> 0);
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = W[i - 15], b = W[i - 2];
        const s0 = (a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ a >>> 3, s1 = (b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ b >>> 10;
        W[i] = W[i - 16] + s0 + W[i - 7] + s1;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = (e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7), ch = e & f ^ ~e & g;
        const t1 = h + S1 + ch + K[i] + W[i] | 0;
        const S0 = (a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10), maj = a & b ^ a & c ^ b & c;
        const t2 = S0 + maj | 0;
        h = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
      }
      h0 = h0 + a | 0; h1 = h1 + b | 0; h2 = h2 + c | 0; h3 = h3 + d | 0; h4 = h4 + e | 0; h5 = h5 + f | 0; h6 = h6 + g | 0; h7 = h7 + h | 0;
    }
    const out = new Uint8Array(HASH), ov = new DataView(out.buffer);
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => ov.setUint32(i * 4, v));
    return out;
  };
  const concat = (parts) => {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  };
  const byte = (v) => Uint8Array.of(v);
  const toHex = (bytes) => { let s = ""; for (const b of bytes) s += (b < 16 ? "0" : "") + b.toString(16); return s; };
  /** Lowercase hex of exactly `length` bytes, as bytes; throws on anything else. */
  const fromHex = (text, length) => {
    if (typeof text !== "string" || text.length !== length * 2 || !/^[0-9a-f]*$/.test(text)) throw new Error(`Expected ${length} bytes of lowercase hex`);
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) out[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
    return out;
  };
  const isHex = (text, length) => typeof text === "string" && text.length === length * 2 && /^[0-9a-f]*$/.test(text);
  const randomHex = (length) => {
    if (!globalThis.crypto?.getRandomValues) throw new Error("Secure random is unavailable");
    return toHex(globalThis.crypto.getRandomValues(new Uint8Array(length)));
  };
  const tableByte = (table) => { if (!Number.isInteger(table) || table < 0 || table > 255) throw new Error("Invalid table"); return byte(table); };
  const cardOk = (v) => Number.isInteger(v) && v >= 0 && v < CARDS;

  /** One layout position's fingerprint: SHA-256(label ‖ table ‖ nonce ‖ position ‖ card ‖ salt). */
  const fingerprint = (table, nonce, position, card, salt) => {
    if (!cardOk(position) || !cardOk(card)) throw new Error("Invalid position or card");
    return toHex(sha256(concat([LABEL_BYTES.card, tableByte(table), fromHex(nonce, NONCE), byte(position), byte(card), fromHex(salt, SALT)])));
  };
  /** The hash of the whole list of 52 fingerprints, in position order. */
  const deckHash = (table, nonce, fingerprints) => {
    if (!Array.isArray(fingerprints) || fingerprints.length !== CARDS) throw new Error("Expected 52 fingerprints");
    return toHex(sha256(concat([LABEL_BYTES.deck, tableByte(table), fromHex(nonce, NONCE), ...fingerprints.map((f) => fromHex(f, HASH))])));
  };
  /** A seat's commitment to its seed, tied to this table, hand and deck list, and to the seat. */
  const seedCommit = (table, nonce, deck, seat, seed) => {
    if (!Number.isInteger(seat) || seat < 0 || seat > 255) throw new Error("Invalid seat");
    return toHex(sha256(concat([LABEL_BYTES.seed, tableByte(table), fromHex(nonce, NONCE), fromHex(deck, HASH), byte(seat), fromHex(seed, SEED)])));
  };
  /** The revealed seeds hashed together, each with its seat, in seat order; null with none (a seedless deal). */
  const mix = (table, nonce, deck, seeds) => {
    const list = seeds.slice().sort((a, b) => a[0] - b[0]);
    if (!list.length) return null;
    for (let i = 1; i < list.length; i++) if (list[i][0] === list[i - 1][0]) throw new Error("A seat revealed twice");
    return toHex(sha256(concat([LABEL_BYTES.mix, tableByte(table), fromHex(nonce, NONCE), fromHex(deck, HASH), ...list.flatMap(([seat, seed]) => [byte(seat), fromHex(seed, SEED)])])));
  };
  /** The deal order: dealt card k is layout position π[k]. A Fisher-Yates shuffle on SHA-256 in counter mode over the
   * mix, each draw unbiased by rejection; the identity with no mix (a seedless deal deals the layout as it was laid). */
  const permutation = (mixed) => {
    const out = Array.from({ length: CARDS }, (_, i) => i);
    if (mixed === null) return out;
    const key = fromHex(mixed, HASH), block = new Uint8Array(LABEL_BYTES.perm.length + HASH + 4);
    block.set(LABEL_BYTES.perm); block.set(key, LABEL_BYTES.perm.length);
    const bv = new DataView(block.buffer);
    let counter = 0, words = null, used = 8;
    const nextWord = () => {
      if (used === 8) { bv.setUint32(block.length - 4, counter++); words = new DataView(sha256(block).buffer); used = 0; }
      return words.getUint32(4 * used++);
    };
    for (let i = CARDS - 1; i > 0; i--) {
      const bound = i + 1, limit = 0x100000000 - 0x100000000 % bound;
      let w;
      do w = nextWord(); while (w >= limit);
      const j = w % bound, t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  };
  /** Whether a published opening (position, card, salt) matches its fingerprint. */
  const opens = (table, nonce, fingerprints, position, card, salt) => {
    try { return cardOk(position) && cardOk(card) && isHex(salt, SALT) && fingerprint(table, nonce, position, card, salt) === fingerprints[position]; } catch { return false; }
  };

  /** A fresh layout for one hand (the table's side): the cards in positions 0 to 51, their salts, fingerprints and
   * the list's hash. Kept with the hand's private state; only `nonce`, `fingerprints` and `deck` are ever published. */
  const lay = (table) => {
    const cards = Array.from({ length: CARDS }, (_, i) => i), r = new Uint32Array(1);
    for (let i = CARDS - 1; i > 0; i--) {
      const bound = i + 1, limit = 0x100000000 - 0x100000000 % bound;
      do globalThis.crypto.getRandomValues(r); while (r[0] >= limit);
      const j = r[0] % bound, t = cards[i]; cards[i] = cards[j]; cards[j] = t;
    }
    const nonce = randomHex(NONCE), salts = cards.map(() => randomHex(SALT));
    const fingerprints = cards.map((card, position) => fingerprint(table, nonce, position, card, salts[position]));
    return { table, nonce, cards, salts, fingerprints, deck: deckHash(table, nonce, fingerprints) };
  };
  /** The cards in the order the rules deal them, from a layout and its permutation. */
  const dealOrder = (cards, perm) => perm.map((position) => cards[position]);

  /** A seat's side: a fresh seed and its commitment for a published deck. */
  const commit = (table, nonce, deck, seat) => { const seed = randomHex(SEED); return { seed, commitment: seedCommit(table, nonce, deck, seat, seed) }; };

  /**
   * Checks a hand record (docs/poker-verifiable-deal.md): the fingerprints against their hash, every revealed seed
   * against its commitment, the permutation from the seeds, and every opened card against its fingerprint at the
   * position the permutation puts its deal slot. Returns { ok, problems, opened, seeds }.
   */
  const verify = (record) => {
    const problems = [];
    let opened = 0;
    const fail = (text) => { problems.push(text); return { ok: false, problems, opened, seeds: 0 }; };
    if (!record || typeof record !== "object" || record.v !== VERSION) return fail("Not a version 1 hand record");
    const { table, nonce, fingerprints, deck } = record;
    if (!Number.isInteger(table) || table < 0 || table > 255 || !isHex(nonce, NONCE)) return fail("The record's table or nonce is unreadable");
    if (!Array.isArray(fingerprints) || fingerprints.length !== CARDS || !fingerprints.every((f) => isHex(f, HASH))) return fail("The record does not hold 52 fingerprints");
    if (deckHash(table, nonce, fingerprints) !== deck) return fail("The fingerprints do not match the deck's hash");
    const seeds = [], seats = new Set();
    if (!Array.isArray(record.seeds) || record.seeds.length > 9) return fail("The seed list is unreadable");
    for (const s of record.seeds) {
      if (!s || !Number.isInteger(s.seat) || s.seat < 0 || s.seat > 8 || seats.has(s.seat)) { problems.push("A seed seat is invalid or repeated"); continue; }
      seats.add(s.seat);
      if (["passed", "late", "paused", "away"].includes(s.state)) {
        if (s.commitment !== null || s.seed !== null) problems.push("An unused seed must have no commitment or reveal");
        continue;
      }
      if (s.state !== "revealed" || !isHex(s.commitment, HASH) || !isHex(s.seed, SEED) || seedCommit(table, nonce, deck, s.seat, s.seed) !== s.commitment) { problems.push(`Seat ${s.seat + 1}'s seed does not match its commitment`); continue; }
      seeds.push([s.seat, s.seed]);
    }
    let perm;
    try { perm = permutation(mix(table, nonce, deck, seeds)); } catch (e) { return fail(e.message); }
    if (record.mix !== (seeds.length ? mix(table, nonce, deck, seeds) : null)) problems.push("The record's mix is not the one its seeds make");
    const seen = new Set();
    for (const o of Array.isArray(record.openings) ? record.openings : []) {
      if (!o || !Number.isInteger(o.slot) || o.slot < 0 || o.slot >= CARDS) { problems.push("An opening is unreadable"); continue; }
      const position = perm[o.slot];
      if (o.position !== position) { problems.push(`Deal slot ${o.slot} should come from position ${position}, not ${o.position}`); continue; }
      if (!opens(table, nonce, fingerprints, position, o.card, o.salt)) { problems.push(`The card at position ${position} does not match its fingerprint`); continue; }
      if (seen.has(o.card)) { problems.push("A card was opened twice"); continue; }
      seen.add(o.card); opened++;
    }
    return { ok: problems.length === 0, problems, opened, seeds: seeds.length };
  };

  BL.pokerProof = Object.freeze({ VERSION, CARDS, NONCE, SALT, SEED, HASH, LABEL, sha256, toHex, fromHex, isHex, randomHex,
    fingerprint, deckHash, seedCommit, mix, permutation, opens, lay, dealOrder, commit, verify });
})();
