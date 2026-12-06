// How a Genesis Museum caption is said by the recorded voices (scripts/genesis-voice.mjs): the engine's own `said`
// clean-up first, then the spoken forms below, in order. Used for the recordings alone; the captions on screen are
// never changed. src/media/genesis-voice/README.md lists the same forms for a reader.
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ORDINAL = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth", "twenty-first", "twenty-second", "twenty-third", "twenty-fourth", "twenty-fifth", "twenty-sixth", "twenty-seventh", "twenty-eighth", "twenty-ninth", "thirtieth", "thirty-first"];
const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const two = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
export const cardinal = (n) => {
  if (n < 100) return two(n);
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${two(n % 100)}` : ""}`;
  if (n < 1e6) return `${cardinal(Math.floor(n / 1000))} thousand${n % 1000 ? `${n % 1000 < 100 ? " and" : ","} ${cardinal(n % 1000)}` : ""}`;
  return `${cardinal(Math.floor(n / 1e6))} million${n % 1e6 ? `, ${cardinal(n % 1e6)}` : ""}`;
};
export const year = (n) => {
  if (n === 2000) return "two thousand";
  if (n > 2000 && n < 2010) return `two thousand and ${ONES[n - 2000]}`;
  const tail = n % 100;
  return `${two(Math.floor(n / 100))} ${tail === 0 ? "hundred" : tail < 10 ? `oh ${ONES[tail]}` : two(tail)}`;
};
const digits = (s) => s.split("").map((d) => ONES[+d]).join(", ");
// In order: whole phrases first, then names, then dates, years and what numbers are left, then the punctuation.
export const SPOKEN = [
  // ---- signs and abbreviations ----
  [/\bSHA-256\b/g, "shah two fifty-six"],
  [/\bsecp256k1\b/g, "seck P two five six K one"],
  [/\b256-bit\b/g, "two fifty-six bit"],
  [/\b3,072-bit\b/g, "three thousand and seventy-two bit"],
  [/\bECDSA\b/g, "E.C.D.S.A."],
  [/\bFAQ\b/g, "F.A.Q."],
  [/\becash\b/g, "e-cash"],
  [/\bbitcoin\.org\b/g, "bitcoin dot org"],
  [/\bG, 2G, 3G,?\s*/g, "G, two G, three G, and on. "],
  [/\bport 8333\b/g, "port eighty-three thirty-three"],
  [/\bIBM 4758\b/g, "IBM forty-seven fifty-eight"],
  [/\bCrypto '88\b/g, "Crypto eighty-eight"],
  [/\b5,950,176\b/g, "five million, nine hundred and fifty thousand, one hundred and seventy-six"],
  [/\b18:15:05 UTC\b/g, "eighteen fifteen and five seconds, UTC"],
  [/\b2083236893\b/g, (m) => digits(m)],
  // ---- names the voice would misread ----
  [/\bSzabo/g, "Sabo"],
  [/\bWei Dai/g, "Way Dye"],
  [/\bDai's\b/g, "Dye's"],
  [/\bRivest\b/g, "Rivvest"],
  [/\bShamir\b/g, "Shameer"],
  [/\bAdleman\b/g, "Aidelman"],
  [/\bKademlia\b/g, "Kadem-lia"],
  [/\bMassias\b/g, "Massee-as"],
  [/\b([Nn])once\b/g, "$1onss"],
  [/\bReston\b/g, "Resston"],
  [/\bUsenet\b/g, "Yooz net"],
  [/\bDigiCash\b/g, "Didgy-cash"],
  [/\bCyberCash\b/g, "Cybercash"],
  [/\bCyberCoin\b/g, "Cybercoin"],
  [/\bCyberBucks\b/g, "Cyberbucks"],
  [/\bBitTorrent\b/g, "Bit Torrent"],
  // ---- dates, years, numbers ----
  [/\b(\d{4})–(\d{2})\b/g, (_, a, b) => `${year(+a)} to ${two(+b)}`],
  [new RegExp(`\\b(\\d{1,2}) (${MONTHS})\\b`, "g"), (_, d, m) => `the ${ORDINAL[+d]} of ${m}`],
  [/\b(\d+)\.(\d+)\b/g, (_, a, b) => `${cardinal(+a)} point ${b.split("").map((d) => ONES[+d]).join(" ")}`],
  [/\b(19|20)\d\d\b/g, (m) => year(+m)],
  [/\b\d+\b/g, (m) => cardinal(+m)],
  // ---- punctuation the clean-up leaves ----
  [/–/g, " to "],
  [/\s+,/g, ","],
  [/^[\s,]+|[\s,]+$/g, ""],
  [/\s{2,}/g, " "]
];
export const spoken = (text, said) => SPOKEN.reduce((out, [from, to]) => out.replace(from, to), said(text)).trim();
// The clip's name: FNV-1a (32 bits) of the caption as it is written, as timechain-genesis-shows.js names it.
export const hash = (text) => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, "0"); };
