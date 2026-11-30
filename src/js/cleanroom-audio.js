// The EntropyLab clean room's sound, on factory-audio.js's pattern: one context after a gesture, a bed built once and
// only re-levelled, pooled voices for what happens, the page-wide mute, closed in `dispose`. The bed is a clean room at
// work: the air handling's rush everywhere, a low hum under it, the air shower's blast while it blows (`room.shower`,
// 0 to 1) and the grinders' whine while Vanity's Workers spin (`room.grind`), each quieter with distance from where it
// is. `cue(name, x, y, z, loud)` plays an event's own sound where it happens, panned to its side: the doors, the suit
// going on, a console's press and its answer, a die's rattle, a key turned, the valve, a servo, steam. An unknown cue
// throws. `listen(x, y, z, fx, fz)` says where the visitor hears from once a frame, `update(dt, room)` levels the bed
// ten times a second. The bed starts with the visitor's first press or key in the hall, or as the sound is turned back
// on, without waiting for a cue. Nothing is fetched: every sound is made here.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const MASTER = 0.55, REF = 7, VOICES = 6, TICK = 0.1;
  // A cue's recipe: noise through a band that sweeps from one pitch to another (`n`: from, to, seconds, level), a tone
  // that glides (`t`: from, to, seconds, level, shape), or several of either, each after a delay (the last number).
  const CUES = {
    door: [["n", 500, 1900, 0.55, 0.5, 0]],
    zap: [["n", 6200, 1400, 0.16, 0.5, 0], ["t", 1900, 260, 0.2, 0.2, "sawtooth", 0], ["n", 4200, 900, 0.12, 0.34, 0.2], ["t", 1500, 220, 0.16, 0.14, "sawtooth", 0.2]],
    seal: [["t", 110, 70, 0.14, 0.7, "sine", 0], ["n", 1800, 900, 0.05, 0.4, 0]],
    suit: [["n", 1800, 4200, 0.5, 0.35, 0], ["t", 320, 760, 0.5, 0.12, "triangle", 0]],
    ready: [["t", 880, 880, 0.12, 0.3, "sine", 0], ["t", 1320, 1320, 0.2, 0.3, "sine", 0.12]],
    beep: [["t", 1040, 1040, 0.06, 0.28, "square", 0]],
    pass: [["t", 780, 780, 0.09, 0.26, "sine", 0], ["t", 1170, 1170, 0.16, 0.26, "sine", 0.09]],
    warn: [["t", 196, 185, 0.32, 0.4, "sawtooth", 0], ["t", 196, 185, 0.32, 0.4, "sawtooth", 0.4]],
    roll: [["n", 2600, 2200, 0.035, 0.7, 0], ["n", 3000, 2400, 0.03, 0.55, 0.11], ["n", 2400, 2000, 0.04, 0.6, 0.24], ["n", 2000, 1800, 0.05, 0.45, 0.4]],
    key: [["n", 3200, 2600, 0.03, 0.6, 0], ["t", 520, 500, 0.07, 0.22, "square", 0.02]],
    valve: [["n", 900, 2600, 0.9, 0.4, 0]],
    servo: [["t", 210, 330, 0.34, 0.16, "sawtooth", 0], ["t", 330, 250, 0.2, 0.12, "sawtooth", 0.5]],
    drop: [["t", 300, 180, 0.12, 0.35, "sine", 0], ["n", 700, 400, 0.08, 0.4, 0]],
    steam: [["n", 2400, 5200, 1.5, 0.55, 0]],
    tick: [["n", 4200, 3600, 0.02, 0.35, 0]]
  };
  const create = () => {
    let ctx = null, out = null, muted = BL.sound.muted, since = 0, disposed = false;
    const channel = BL.sound.channel("lab"), ear = { x: 0, y: 0, z: 0, fx: 0, fz: -1 }, heard = {}, bed = {}, noises = [], tones = [];
    let nextNoise = 0, nextTone = 0;
    const open = () => {
      if (ctx || disposed || typeof AudioContext === "undefined" || navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;
      ctx = new AudioContext();
      out = ctx.createGain(); out.gain.value = muted ? 0 : MASTER; out.connect(channel.node(ctx));
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
      const filtered = (type, hz, q, level) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; const g = ctx.createGain(); g.gain.value = level; noise.connect(f); f.connect(g); g.connect(out); return { f, g }; };
      // The bed: the air, the hum, the air shower's blast and the grinders' whine.
      bed.air = filtered("lowpass", 380, 0.4, 0.07);
      bed.shower = filtered("highpass", 1100, 0.6, 0);
      const hum = ctx.createOscillator(), humGain = ctx.createGain(); hum.frequency.value = 100; humGain.gain.value = 0.012; hum.connect(humGain); humGain.connect(out); hum.start();
      const whine = ctx.createOscillator(), whineGain = ctx.createGain(); whine.type = "sawtooth"; whine.frequency.value = 140; whineGain.gain.value = 0;
      const soft = ctx.createBiquadFilter(); soft.type = "lowpass"; soft.frequency.value = 1400; whine.connect(soft); soft.connect(whineGain); whineGain.connect(out); whine.start();
      bed.whine = { o: whine, g: whineGain };
      // The pools: noise through a band, and tones, each with its own level and side.
      for (let i = 0; i < VOICES; i++) {
        const f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(); f.type = "bandpass"; f.Q.value = 1.6; g.gain.value = 0; noise.connect(f); f.connect(g); g.connect(p); p.connect(out); noises.push({ f, g, p });
        const o = ctx.createOscillator(), tg = ctx.createGain(), tp = ctx.createStereoPanner(); tg.gain.value = 0; o.connect(tg); tg.connect(tp); tp.connect(out); o.start(); tones.push({ o, g: tg, p: tp });
      }
      noise.start();
      return true;
    };
    // The bed does not wait for a cue: it starts with a gesture the browser has already counted (so nothing warns in
    // the console), which also wakes a context the browser left suspended, and as the sound is turned back on.
    const activate = () => {
      if (disposed) return;
      if (ctx) { if (ctx.state === "suspended") ctx.resume().catch(() => {}); return; }
      if (!muted) open();
    };
    window.addEventListener("pointerdown", activate, true);
    window.addEventListener("keydown", activate, true);
    // How loud and to which side a place is heard.
    const place = (x, y, z, o) => {
      const dx = x - ear.x, dy = y - ear.y, dz = z - ear.z, d = Math.hypot(dx, dy, dz);
      o.level = 1 / (1 + (d / REF) * (d / REF));
      o.pan = d < 0.3 ? 0 : Math.max(-1, Math.min(1, (dx * -ear.fz + dz * ear.fx) / d));
      return o;
    };
    const AT = { level: 1, pan: 0 };
    const cue = (name, x, y, z, loud = 1) => {
      const recipe = CUES[name];
      if (!recipe) throw new Error(`cleanroom-audio: no cue "${name}"`);
      heard[name] = (heard[name] || 0) + 1;
      if (muted || !ctx && !open()) return;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      place(x, y, z, AT);
      const now = ctx.currentTime;
      for (const part of recipe) {
        const noisy = part[0] === "n", from = part[1], to = part[2], long = part[3], level = part[4] * loud * AT.level, t = now + part[noisy ? 5 : 6];
        if (level < 0.004) continue;
        const v = noisy ? noises[nextNoise = (nextNoise + 1) % VOICES] : tones[nextTone = (nextTone + 1) % VOICES], pitch = noisy ? v.f.frequency : v.o.frequency;
        if (!noisy) v.o.type = part[5];
        v.p.pan.setValueAtTime(AT.pan, t);
        pitch.cancelScheduledValues(t); pitch.setValueAtTime(from, t); pitch.exponentialRampToValueAtTime(to, t + long);
        v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(0.0001, t); v.g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.02, long / 3)); v.g.gain.exponentialRampToValueAtTime(0.0001, t + long);
      }
    };
    const listen = (x, y, z, fx, fz) => { ear.x = x; ear.y = y; ear.z = z; const l = Math.hypot(fx, fz) || 1; ear.fx = fx / l; ear.fz = fz / l; };
    // The bed's levels, ten times a second: `room.shower` and `room.grind` (0 to 1) and where each is.
    const update = (dt, room) => {
      if (!ctx || (since += dt) < TICK) return;
      since = 0;
      const now = ctx.currentTime;
      place(room.showerAt.x, 1.4, room.showerAt.z, AT);
      bed.shower.g.gain.setTargetAtTime(room.shower * 0.5 * AT.level, now, 0.08);
      place(room.grindAt.x, 1, room.grindAt.z, AT);
      bed.whine.g.gain.setTargetAtTime(room.grind * 0.1 * AT.level, now, 0.1);
      bed.whine.o.frequency.setTargetAtTime(140 + room.grind * 300, now, 0.25);
    };
    const offSound = BL.sound.subscribe((on) => { muted = on; if (out) out.gain.setTargetAtTime(on ? 0 : MASTER, ctx.currentTime, 0.015); else if (!on) activate(); });
    const dispose = () => {
      offSound(); channel.release();
      disposed = true;
      window.removeEventListener("pointerdown", activate, true);
      window.removeEventListener("keydown", activate, true);
      if (ctx) ctx.close().catch(() => {});
      ctx = out = null; noises.length = tones.length = 0;
    };
    return { cue, listen, update, dispose, heard, get open() { return !!ctx; } };
  };
  BL.cleanroomAudio = { create, CUES };
})();
