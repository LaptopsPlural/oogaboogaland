// The approved CC0 recordings. Hosted pages fetch same-origin hashed MP3s; the portable page carries the same bytes.
// Gain/pan voices are fixed at creation. Web Audio's one-shot sources alone are replaced on playback, bounded by
// the voice count and disconnected on end. Late loads never replay missed events, and disposal aborts every fetch.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  // A sound with more than one take plays them in turn (`VARIANTS`), so a run of chips or bets never repeats one hit.
  const VARIANTS = { chip: ["chip", "chipb"], bet: ["bet", "betb", "betc"] };
  const TABLE = ["riffle", "card", "chip", "chipb", "bet", "betb", "betc", "check", "fold", "turn", "alert", "bank", "expired", "allin", "win", "pot"];
  const LEVEL = { riffle: .8, card: .8, chip: .65, bet: .8, check: .8, fold: .8, turn: .85,
    alert: .8, bank: .85, expired: .8, allin: .9, win: .9, pot: .8, room: 1 };
  const create = (ctx, destination, ambience = false) => {
    const buffers = Object.create(null), pending = Object.create(null), controllers = new Set(), voices = [];
    let disposed = false, loading = null;
    const next = Object.create(null);
    for (let i = 0; i < (ambience ? 1 : 10); i++) {
      const gain = ctx.createGain(), pan = ctx.createStereoPanner();
      gain.connect(pan); pan.connect(destination);
      voices.push({ gain, pan, source: null, key: "" });
    }
    const release = voice => {
      const source = voice.source;
      if (!source) return;
      voice.source = null; voice.key = ""; source.onended = null;
      try { source.stop(); } catch { /* already ended */ }
      source.disconnect();
    };
    const stop = () => { for (const voice of voices) release(voice); };
    const decode = async key => {
      const data = BL.pokerFoleyData, value = data.clips[key];
      let bytes;
      if (data.external) {
        const controller = new AbortController(); controllers.add(controller);
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const response = await fetch(value, { signal: controller.signal, credentials: "omit" });
          if (!response.ok) throw new Error("Poker recording unavailable");
          bytes = await response.arrayBuffer();
        } finally { clearTimeout(timer); controllers.delete(controller); }
      } else {
        const raw = atob(value), array = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) array[i] = raw.charCodeAt(i);
        bytes = array.buffer;
      }
      if (disposed) return;
      const buffer = await ctx.decodeAudioData(bytes);
      if (!disposed) buffers[key] = buffer;
    };
    // A failed batch may be retried while its siblings are still fetching or decoding. Share each key's whole
    // operation until it settles; only a failed key is retried, and a completed buffer needs no further work.
    const load = key => {
      if (buffers[key] || disposed) return;
      if (!pending[key]) pending[key] = decode(key).finally(() => { delete pending[key]; });
      return pending[key];
    };
    const prepare = () => {
      if (disposed) return Promise.resolve(false);
      if (!loading) loading = Promise.resolve().then(() => BL.deferred.load("poker-foley")).then(() => {
        if (!disposed) return Promise.all((ambience ? ["room"] : TABLE).map(load));
      }).then(() => !disposed).catch(error => { loading = null; throw error; });
      return loading;
    };
    // Reserve one voice for the clock and another for all-in/win, so neither can be swallowed by a busy pot.
    // A new clock stage stops the preceding tick/knock. No queue: a late card should remain silent.
    // `delay` (s) starts it that much later on the audio clock and `level` scales its loudness (a check's two raps).
    // `spare` keeps that many ordinary voices free for others (a chip shuffle's clicks, poker-chip-shuffle.js, take
    // neither the dealer's nor the players' sounds).
    const play = (key, alert = false, pan = 0, delay = 0, level = 1, spare = 0) => {
      const takes = VARIANTS[key], clip = takes ? takes[(next[key] = ((next[key] ?? -1) + 1) % takes.length)] : key;
      if (disposed || ctx.state !== "running" || !buffers[clip]) return false;
      // An automatic check can open the next street with the same player on turn, in the very frame the bank
      // expires. Let the bell finish; skip that turn knock instead of replacing it or queuing a stale alert.
      if (alert && key === "turn" && voices[8].key === "expired") return false;
      const important = !ambience && (key === "allin" || key === "win");
      if (alert) release(voices[8]);
      if (important) release(voices[9]);
      const first = alert ? 8 : important ? 9 : 0, end = ambience ? 1 : alert ? 9 : important ? 10 : 8;
      if (spare) { let idle = 0; for (let i = first; i < end; i++) if (!voices[i].source) idle++; if (idle <= spare) return false; }
      for (let i = first; i < end; i++) {
        const voice = voices[i];
        if (voice.source) continue;
        const source = ctx.createBufferSource();
        source.buffer = buffers[clip]; source.loop = ambience;
        voice.gain.gain.setValueAtTime(LEVEL[key] * level, ctx.currentTime);
        voice.pan.pan.setValueAtTime(pan, ctx.currentTime);
        source.connect(voice.gain); voice.source = source; voice.key = key;
        source.onended = () => { if (voice.source === source) { voice.source = null; voice.key = ""; } source.disconnect(); };
        source.start(ctx.currentTime + delay);
        return true;
      }
      return false;
    };
    return { prepare, play, stop, stopAlerts(keepExpired = false) {
      if (!ambience && (!keepExpired || voices[8].key !== "expired")) release(voices[8]);
    }, dispose() {
      disposed = true;
      for (const controller of controllers) controller.abort();
      controllers.clear(); stop();
      for (const voice of voices) { voice.gain.disconnect(); voice.pan.disconnect(); }
      for (const key of Object.keys(buffers)) delete buffers[key];
    } };
  };
  // Where the check recording's knock lands (s from its start), so a rap can be played to meet the hand on the felt.
  const KNOCK_AT = 0.05;
  BL.pokerFoley = { create, KNOCK_AT };
})();
