// Reactions' contract, shared unchanged by the classic page (reactions.js) and the Worker (worker/src/protocol.js), as
// chat-policy.js is: an emoji a signed-in player shows over their Ooga for a moment, and the raised hand they keep up
// until they lower it. A reaction is one emoji from emoji-data.js, plain or in one of its five skin tones, never text.
// DEFAULTS are the reaction bar's ten until a visitor changes one; HAND is pinned beside them, and HANDS holds it in each
// tone, ready to draw. `toned(emoji, tone)` is an emoji in tone 0 (none, the yellow) to 5 (dark), itself where it takes
// none; `tone(value)` says whether a value is one of those; `valid` is the room's test for a reaction.
// Beside the Unicode set stand a few custom reactions (#730), each an approved id with original art: `CUSTOM` lists them
// in the picker's order, `custom(value)` says whether a value is one, `name(value)` is what a reader hears for any
// reaction, and `show(el, value)` writes one into an element (an emoji as text, a custom one as its picture) and
// `image(value)` gives a custom one's picture for a canvas. They take no skin tone. Only these ids are ever drawn: nothing
// here reads a picture from a client or the network.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const DEFAULTS = Object.freeze(["😂", "😲", "😢", "❤️", "💯", "👏", "✊", "👍", "👎", "👋"]);
  const HAND = "✋", LIGHT = "\u{1F3FB}", TONE = ["", LIGHT, "\u{1F3FC}", "\u{1F3FD}", "\u{1F3FE}", "\u{1F3FF}"];
  const HANDS = Object.freeze(TONE.map((t) => HAND + t));
  // The longest emoji in the data is well under this many UTF-16 units; anything longer is refused unread.
  const MAX = 32;
  // The orange ₿ is drawn from the Bitcoin logo, which its creator released into the public domain; the can is original.
  const ART = {
    "ooga:btc": ["Orange Bitcoin", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFA834"/><stop offset="1" stop-color="#EE8510"/></linearGradient></defs><g transform="translate(32 32) scale(1.32) translate(-34 -32)" fill="url(#o)" stroke="#B9620A" stroke-width="0.9" stroke-linejoin="round"><rect x="25" y="11" width="4" height="7" rx="1"/><rect x="32" y="11" width="4" height="7" rx="1"/><rect x="25" y="46" width="4" height="7" rx="1"/><rect x="32" y="46" width="4" height="7" rx="1"/><path fill-rule="evenodd" d="M20 16H36C43 16 46 19.5 46 24.5C46 28 44 30.5 41 31.5C45 32.5 48 35.5 48 40C48 45.5 44 48 37 48H20V43.5H23.5V20.5H20ZM29.5 21V29.5H35.5C38.5 29.5 40 28 40 25.2C40 22.4 38.5 21 35.5 21ZM29.5 34V43H36.5C40 43 41.8 41.5 41.8 38.5C41.8 35.5 40 34 36.5 34Z"/></g></svg>'],
    "ooga:trash": ["Trash can", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="c" x1="0" x2="1"><stop offset="0" stop-color="#8E959C"/><stop offset="0.35" stop-color="#E4E8EC"/><stop offset="0.55" stop-color="#C3C9CF"/><stop offset="1" stop-color="#7A8188"/></linearGradient><linearGradient id="l" x1="0" x2="1"><stop offset="0" stop-color="#9AA1A8"/><stop offset="0.4" stop-color="#F0F3F5"/><stop offset="1" stop-color="#868D94"/></linearGradient></defs><path d="M30 20C33 12 39 11 41 14C43 17 40 21 36 22Z" fill="#E9E2CF" stroke="#A89F86"/><path d="M38 22C44 16 50 17 50 21C50 24 45 25 40 24Z" fill="#F2D23B" stroke="#B3961A"/><path d="M22 21C20 15 25 12 28 15C30 17 28 21 25 22Z" fill="#7CB342" stroke="#4E7A23"/><path d="M15 24H49L45.5 57C45.3 58.8 44 60 42 60H22C20 60 18.7 58.8 18.5 57Z" fill="url(#c)" stroke="#5E656C" stroke-width="1.5"/><g stroke="#6F767D" stroke-width="1.6" opacity="0.7"><line x1="24" y1="28" x2="25.5" y2="56"/><line x1="32" y1="28" x2="32" y2="56"/><line x1="40" y1="28" x2="38.5" y2="56"/></g><rect x="13" y="22" width="38" height="4" rx="2" fill="#B4BAC0" stroke="#5E656C" stroke-width="1.2"/><g transform="rotate(-22 22 18)"><path d="M6 18C6 12 38 12 38 18Z" fill="url(#l)" stroke="#5E656C" stroke-width="1.4"/><rect x="5" y="17" width="34" height="3.5" rx="1.7" fill="#AEB4BA" stroke="#5E656C" stroke-width="1.2"/><rect x="18" y="8.5" width="8" height="3.5" rx="1.6" fill="#8C939A" stroke="#5E656C"/></g><path d="M46 56C50 50 56 51 57 54C55 53 52 54 50 57Z" fill="#F2D23B" stroke="#B3961A"/><circle cx="11" cy="56" r="4" fill="#ECE7DA" stroke="#A89F86"/><path d="M9 54L13 57M12 53L10 58" stroke="#A89F86" stroke-width="0.8"/></svg>'],
  };
  const CUSTOM = Object.freeze(Object.keys(ART));
  const custom = (value) => typeof value === "string" && Object.hasOwn(ART, value);
  const name = (value) => custom(value) ? ART[value][0] : value;
  const urls = new Map(), images = new Map();
  const url = (id) => {
    let u = urls.get(id);
    if (!u) urls.set(id, u = `data:image/svg+xml,${encodeURIComponent(ART[id][1])}`);
    return u;
  };
  // Writes only on a change: an emoji as the element's text, a custom reaction as one picture sized by the type around
  // it (style.css `.reaction-art`).
  const show = (el, value) => {
    const id = custom(value) ? value : "", was = el.dataset.custom || "";
    if (id ? was === id : !was && el.textContent === value) return;
    if (!id) { if (was) delete el.dataset.custom; el.textContent = value; return; }
    const img = el.ownerDocument.createElement("img");
    img.className = "reaction-art"; img.alt = ART[id][0]; img.draggable = false; img.decoding = "async"; img.src = url(id);
    el.dataset.custom = id;
    el.replaceChildren(img);
  };
  // A custom reaction's picture for a canvas: rasterised once, at 64 px, into a canvas of its own once its SVG has
  // loaded (null until then), so drawing it each frame never asks the browser to draw the SVG again. Kept for the page
  // life (two at most).
  const SIZE = 64;
  const image = (id) => {
    let entry = images.get(id);
    if (!entry) {
      const img = new Image();
      entry = { canvas: null };
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = SIZE;
        canvas.getContext("2d").drawImage(img, 0, 0, SIZE, SIZE);
        entry.canvas = canvas;
      };
      img.src = url(id);
      images.set(id, entry);
    }
    return entry.canvas;
  };
  let lights = null, accepted = null;
  // Built once, on the first question: every emoji's light-skin form by the emoji, and every form the room accepts. The
  // list is read then, not at load, so Ooga Chat can bring it in a chunk of its own (`DEFAULTS`, `HANDS` and the rest
  // need none of it).
  const index = () => {
    const DATA = BL.emojiData;
    lights = new Map();
    accepted = new Set();
    for (const group of DATA.groups) for (const [emoji, , light] of group.emoji) {
      accepted.add(emoji);
      if (!light) continue;
      lights.set(emoji, light);
      for (let t = 1; t < TONE.length; t++) accepted.add(light.replaceAll(LIGHT, TONE[t]));
    }
  };
  const toned = (emoji, tone) => {
    if (!lights) index();
    const light = tone > 0 && lights.get(emoji);
    return light ? light.replaceAll(LIGHT, TONE[tone]) : emoji;
  };
  const takesTone = (emoji) => {
    if (!lights) index();
    return lights.has(emoji);
  };
  const known = (emoji) => {
    if (!accepted) index();
    return accepted.has(emoji) || custom(emoji);
  };
  const tone = (value) => Number.isInteger(value) && value >= 0 && value < TONE.length;
  const valid = (value) => typeof value === "string" && value.length > 0 && value.length <= MAX && known(value);
  BL.reactionPolicy = Object.freeze({ DEFAULTS, HAND, HANDS, MAX, TONES: TONE.length, CUSTOM, toned, takesTone, known, tone, valid, custom, name, show, image });
})();
