// How the visitor likes the Ember Den to look, kept in this browser (localStorage KEY) and changed on the Ember Den tab's
// Settings page (poker-den.js): the names over players, bets in big blinds, a colour a suit, and the player list's size.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const KEY = "ooga-poker-prefs", BASE = { names: true, blinds: false, suits: false };
  const state = { ...BASE }, listeners = new Set();
  try { const saved = JSON.parse(localStorage.getItem(KEY)); for (const k in BASE) if (saved && typeof saved[k] === "boolean") state[k] = saved[k]; } catch { /* nothing saved, or storage refused */ }
  const set = (key, on) => {
    if (!(key in BASE)) throw new Error("No poker preference " + key);
    if (state[key] === !!on) return;
    state[key] = !!on;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage refused: the choice lasts the page */ }
    for (const fn of listeners) fn(key);
  };
  const number = new Intl.NumberFormat("en-US"), tenths = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  BL.pokerPrefs = {
    state, set,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // An amount as the visitor reads it at a table whose big blind is `big`: in chips, or in big blinds.
    amount: (n, big) => state.blinds ? tenths.format(n / big) + " BB" : number.format(n),
    // The same without its unit, for a field typed in, and what was typed there back in chips (NaN for no number).
    typed: (n, big) => state.blinds ? tenths.format(n / big) : number.format(n),
    read: (text, big) => { const t = text.replace(/[^\d.]/g, ""); return t ? state.blinds ? Math.round(Number(t) * big) : Number(t.replace(/\./g, "")) : NaN; }
  };
})();
