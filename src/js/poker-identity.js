// Who is really at a blind table (#974; docs/poker-blind-deal.md, "Knowing who you play"). Every message reaches a page
// through the table, so the table could invent the other players' keys for one page and read its cards. Two things the
// table cannot fake stop that:
//   • A device identity per account: an ECDSA P-256 key made by this browser's Web Crypto, its private half never
//     extractable, kept in IndexedDB (`load`). It signs every per-hand key the page sends (`sign`), so a per-hand key is
//     only ever accepted with an identity's signature (`verify`). Each page pins the identities it has seen for each
//     login (`status`, `pin`; localStorage `ooga-poker-pins`) and says when one is new or has changed, as SSH and Signal do.
//   • A hand code (`code`): eight digits from the agreed deck and every player's identity as this page saw them. If the
//     table showed anyone a different player, their codes differ; players at the table can compare them by voice.
// Shared by the page, the Worker (which checks the signatures it relays) and the tests; in Node there is no IndexedDB,
// so an identity lasts the process. Experimental and unaudited.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const PINS = "ooga-poker-pins", DB = "ooga-poker-identity", STORE = "keys", MAX_PINNED = 4, MAX_LOGINS = 500;
  const ALG = { name: "ECDSA", namedCurve: "P-256" }, SIGN = { name: "ECDSA", hash: "SHA-256" };
  const subtle = () => globalThis.crypto.subtle;
  const bytes = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16));
  const toHex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, "0")).join("");
  const POINT = /^04[0-9a-f]{128}$/, SIG = /^[0-9a-f]{128}$/;
  const message = value => new TextEncoder().encode(BL.pokerCrypto.canonical(["ooga-poker-identity-v1", value]));

  const made = new Map();
  const make = async () => {
    const pair = await subtle().generateKey(ALG, false, ["sign", "verify"]);
    return { privateKey: pair.privateKey, public: toHex(await subtle().exportKey("raw", pair.publicKey)) };
  };
  // IndexedDB, where a browser has it: the key pair itself is stored (structured clone keeps it unextractable).
  const db = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const stored = (d, mode, fn) => new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
  /** This browser's identity for `login`, made the first time and kept. */
  const load = async (login) => {
    const key = String(login || "");
    if (made.has(key)) return made.get(key);
    let id = null;
    if (typeof indexedDB !== "undefined") {
      try {
        const d = await db();
        id = await stored(d, "readonly", s => s.get(key));
        if (!id || !id.privateKey || !POINT.test(id.public)) { id = await make(); await stored(d, "readwrite", s => s.put(id, key)); }
        d.close();
      } catch { id = null; }
    }
    if (!id) id = await make();
    made.set(key, id);
    return id;
  };
  const sign = async (id, value) => toHex(await subtle().sign(SIGN, id.privateKey, message(value)));
  const verify = async (publicHex, value, sigHex) => {
    try {
      if (!POINT.test(publicHex) || !SIG.test(sigHex)) return false;
      const key = await subtle().importKey("raw", bytes(publicHex), ALG, false, ["verify"]);
      return await subtle().verify(SIGN, key, bytes(sigHex), message(value));
    } catch { return false; }
  };

  // The identities this browser has seen for each login (a login may play from a few devices).
  let memory = {};
  const readPins = () => { try { const v = JSON.parse(localStorage.getItem(PINS)); return v && typeof v === "object" ? v : {}; } catch { return memory; } };
  const writePins = (v) => { memory = v; try { localStorage.setItem(PINS, JSON.stringify(v)); } catch { /* private mode: kept for the page */ } };
  const fingerprint = (publicHex) => BL.pokerProof.toHex(BL.pokerProof.sha256(bytes(publicHex))).slice(0, 32);
  /** "known" (pinned for this login), "new" (no identity pinned for it yet) or "changed" (another one is). */
  const status = (login, publicHex) => {
    const list = readPins()[login];
    if (!Array.isArray(list) || !list.length) return "new";
    return list.includes(fingerprint(publicHex)) ? "known" : "changed";
  };
  /** Pins an identity for a login (a new device the player has confirmed, or the first one seen). */
  const pin = (login, publicHex) => {
    const all = readPins(), list = (Array.isArray(all[login]) ? all[login] : []).filter(f => f !== fingerprint(publicHex));
    list.push(fingerprint(publicHex));
    all[login] = list.slice(-MAX_PINNED);
    const logins = Object.keys(all);
    if (logins.length > MAX_LOGINS) for (const old of logins.slice(0, logins.length - MAX_LOGINS)) delete all[old];
    writePins(all);
  };
  /** The hand's code: the agreed deck's digest and each person's seat, login and identity, as this page saw them. */
  const code = (root, people) => {
    const list = people.slice().sort((a, b) => a.seat - b.seat).map(p => [p.seat, p.login, p.id]);
    const h = BL.pokerProof.sha256(new TextEncoder().encode(BL.pokerCrypto.canonical(["ooga-poker-hand-code-v1", root, list])));
    const n = (((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0) % 100000000;
    const s = String(n).padStart(8, "0");
    return s.slice(0, 4) + " " + s.slice(4);
  };
  BL.pokerIdentity = Object.freeze({ load, sign, verify, status, pin, code, fingerprint });
})();
