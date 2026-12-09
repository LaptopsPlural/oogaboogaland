// Voice between signed-in players near the pile, on Cloudflare Realtime SFU, ported from the OBL-Audio
// prototype. Two peer connections, as in Cloudflare's video-room example: one publishes the microphone
// (the browser offers, the SFU answers), one receives (the SFU offers, the browser answers), so each
// negotiates in one direction only. Every SFU call goes through the Worker (`/api/voice/*`); the page
// never holds credentials or another player's session. The room says whom to hear (`setPeers`, from its
// `voice` message) and this module makes it so one change at a time, since a session's changes must be
// serialised. The room lets a player hear only those in the same place (out on the island, HQ, one cave);
// this visitor can quiet or boost each player and turn their own hearing range down (below).
// `enable` must run inside the click that asks for the microphone; `toggle` is the account's button.
// `setMuted` changes mute state without acquiring a microphone, including while joining or only listening.
// Who is speaking is measured here, for the roster: an analyser on the microphone and on each voice
// received, read every SPEAK_MS while voice is on (`stats.speaking` for this page, `speaking(id)` for
// others). A player muted for this listener alone (`muteLocal`, by stable player id) is still pulled and measured,
// only not played. Mute and volume are saved locally under this listener's account id; old browser-wide login
// mutes are not imported, since they may belong to another account on a shared browser.
// The room's lists carry each voice's publication count, so a microphone published again (its owner
// reconnected or restarted) is pulled again rather than left on a dead track; a connection that fails or stays
// dropped after it was up starts voice over on its own, and a pull that misses a wanted voice is retried.
// A loss that was not the visitor's choice (a network change, a dropped socket) is a reconnect, never a leave: what
// they had is kept and put back (`recover`, `stats.reconnecting`), the microphone open again if it was open.
// Alone (#181): while the room's list of whom to hear is empty, nobody here can hear this page either (the room
// lists exactly the players driving an Ooga in the same place with a live microphone, and lets a page pull only
// those), so the microphone track is held off as a mute holds it (`stats.alone`), and comes back by itself when the
// room lists someone. It is still published, so the room can tell others this page is here to be heard. Alone is
// not a mute: the room is not told, and a visitor's own mute stands whoever comes and goes. The visitor's own meter
// reads a copy of the track the hold never touches (`ownMeter`), so alone their voice still shows as speaking, and a
// visitor can see their microphone works with nobody about; nothing of the copy is sent. In DSB Studio an
// audience can listen without publishing, so there the room's `voice` message also counts the other receive
// sessions (`listeners`), and that count holds the gate instead; no count ever acquires a microphone.
// Hearing range (#380): a visitor may turn their own hearing down from no limit to RADIUS_MIN..RADIUS_MAX metres
// (`setRadius`, `stats.radius`, 0 for no limit, kept in localStorage). It changes only how loud this page plays each
// voice it receives, never the microphone or what anyone else hears; the room still decides who is pulled, so nothing
// is saved on the network. A voice plays at full inside the radius and is silent at or beyond it (`falloff`).
// Distances are this page's last reported position (`net.state.self`)
// to each remote's, in the place both stand in: a voice in another place of the same voice group, which has coordinates
// of its own, or one not yet placed here counts as past the radius; a page with no position of its own here plays everyone.
// Movement updates the cutoff on the speaking meter's own 150 ms read; changing the range applies it immediately.
// No distance fade or volume ramp crosses the cutoff. A local mute still wins.
// Voice links (net.js `voiceLink`): the room also lists a linked partner wherever they are, and that voice plays at full
// whatever the crossing or this visitor's hearing range. `inEarshot` says whether a player can be heard where both stand.
// Levels and crossings (#392): between two levels of the main world, or along a crossing between two places
// (voice-blend.js), the room also lets a player hear the other, and each voice plays at its equal-power share
// (`BL.voiceBlend.gain`, from `net.state.blendT` and the speaker's step), gated by the hearing range, so the two fade
// into each other. Only this share eases by NEAR_STEP. The main world's zones, and Ooga Arcade's hall, its haunted
// hallway and Ghost Hunter's Arena (#422), each share one scene's coordinates (`BL.voiceBlend.sameFrame`), so the range
// is measured between them too.
// Where a voice's level goes: with Web Audio (`GAIN_PLAY`), each voice plays through a gain fed by its
// speaking meter's own source, in the context the Join click made, while its element stays muted and only keeps the
// stream flowing; the gain carries the receive level, the hearing range, local volume and mute alike. A limiter after
// it protects boosted peaks: its ratio is 1, leaving the voice unchanged, unless the combined gain is above 1. The output never joins
// the page-wide environment mute (sound.js), which voice has never joined. Its nodes are made when a voice's track lands and disconnected when the voice is dropped, a restart or a stop (`unplug`).
// Safari suspends or interrupts that context (a call, another app), which silences every voice, so then the voices
// count as blocked, as a refused element play does, and the next tap or key wakes it (`wake`). `fades` says whether a
// range can be heard at all: where the element's volume is honoured, or through a gain. Without Web Audio, the
// element remains the playback path and volume tops out at 1 rather than offering a boost it cannot play.
// Coming back: a visitor who pressed Join voice and has not pressed Leave voice since, in this browser and account
// (`JOINED_KEY`), is put back in voice muted whenever the room lets them in (`restart(true)`), however the last session
// ended. The microphone stays closed (`stats.returning`, a listening connection) until they unmute, which opens it inside
// that press. Browsers hold sound until a first click or key, so that press connects them, or the room's welcome on a page
// that has had one. DSB Studio's sound and microphone stay its own choices, there and on the way in.
// Ooga Chat's outdoor audience (outdoor-voice.js, #661) reaches this module through `setOutdoor(held, audience, sources)`
// alone, and never acquires, publishes or unmutes anything: `held` keeps the microphone track off while a publication the
// public audience may still hold is being revoked (`stats.held`; the mute, the room and the publication are untouched, so
// the voice comes back the moment the room confirms), `audience` counts the public listeners the room admitted, who keep
// an outdoor speaker from being alone with no other player near, and `sources` names the bodyless public speakers the room
// lists to be heard, who play at full whatever the hearing range or a crossing, as a voice link does.
// Exports support, probe, ICE_BLOCKED, enable, listen, dropMic, preflight, cancelPreflight, devices, selectDevice, setReceiveLevel, setPlayersLevel, setMuted, toggle, leave, restart, resumed, stop,
// setPeers, setOutdoor, overhearTable, subscribe, dispose, inspect, speaking, inEarshot, muteLocal, mutedLocally, setVolume, volumeOf, VOLUME_MAX, setRadius, setRail, setKeyFilter, falloff, fades,
// RADIUS_MIN, RADIUS_MAX and stats.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const ICE = { iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }], bundlePolicy: "max-bundle" };
  const TURN_TLS = "turns:turn.cloudflare.com:443?transport=tcp";
  // WebKit on an IPv6-only mobile network (NAT64) reaches only the first IPv4 address a connection's UDP socket sends
  // to (bugs.webkit.org 330921): with a STUN server listed that is the STUN server, and the SFU never hears the page.
  // The SFU needs no address from STUN, since it answers the page's own checks from wherever they come. So a connection
  // that never came up is tried next without the STUN server (`bare`), one that never came up without it is tried with
  // it again, and the way that last worked is kept for this browser. `unreached(was)` takes the way the connection that
  // never came up was built, so two connections failing the same way change it once.
  const BARE_KEY = "oogaboogaland.voice-bare";
  let bare = false;
  try {
    bare = localStorage.getItem(BARE_KEY) === "1";
  } catch {
    // Storage off: found again each page.
  }
  const unreached = (was) => {
    if (bare !== was) return;
    bare = !was;
    try {
      if (bare) localStorage.setItem(BARE_KEY, "1");
      else localStorage.removeItem(BARE_KEY);
    } catch {
      // Storage off: this page only.
    }
  };
  const shaped = (config) => bare ? { ...config, iceServers: config.iceServers.filter((server) => server !== ICE.iceServers[0]) } : config;
  const ICE_GATHER_MS = 1500, RELAY_GATHER_MS = 3500, CONNECT_MS = 10000, RETRY_MS = 2000, SLOW_RETRY_MS = 15000;
  // A connection that drops after it was up gets this long to come back on its own before voice starts over.
  const DROP_GRACE_MS = 5000;
  // Coming back from a loss (`recover`, below): the waits between tries, how many in a row while the room is live, how
  // soon after the loss an open microphone comes back open, and how long a microphone is held with nothing to publish it on.
  const RECOVER_WAIT_MS = [1000, 2000, 4000, 8000, 15000], RECOVER_TRIES = 6, RETURN_MS = 60000, MIC_HOLD_MS = 120000;
  // Speaking: RMS over SPEAK_ON starts it at once; SPEAK_HOLD quiet reads in a row end it, so words do not flicker.
  const SPEAK_MS = 150, SPEAK_ON = 0.02, SPEAK_HOLD = 4, SAMPLES = 1024;
  const PREF_KEY = "oogaboogaland.voice-players.", PREF_MAX = 512;
  const JOINED_KEY = "oogaboogaland.voice-joined.", STUDIO_ZONE = "dsb-studio";
  // Hearing range: the radius in metres (0 is no limit), a crossing share's most change per meter read.
  const RADIUS_KEY = "oogaboogaland.voice-radius", RADIUS_MIN = 1, RADIUS_MAX = 60, NEAR_STEP = 0.15;
  // The keyboard noise filter (`setKeyFilter`, below): this browser's choice, and its worklet module, which only a
  // staged site names (`BL.micFilter`, scripts/distribution-mic.mjs). Without one there is no filter to offer.
  const KEY_FILTER_KEY = "oogaboogaland.voice-key-filter";
  const KEY_FILTER_URL = BL.micFilter && /^\/js\/mic-filter-[0-9a-f]{16}\.js$/.test(BL.micFilter.url)
    && typeof window.AudioWorkletNode === "function" && typeof window.AudioContext === "function" ? BL.micFilter.url : "";
  // Every other player's voice at once (the speaker button's panel, sound-panel.js), for this browser on every visit.
  const PLAYERS_KEY = "oogaboogaland.voice-players-level";
  // Gains support a modest +6 dB boost on desktop as well as iOS, whose elements ignore their volume.
  // Without Web Audio, keep the element path and expose only the volume range it can actually play.
  const volumeProbe = document.createElement("audio");
  volumeProbe.volume = 0.5;
  const ELEMENT_VOLUME = volumeProbe.volume === 0.5, GAIN_PLAY = typeof window.AudioContext === "function", GAIN_TAU = 0.05;
  const VOLUME_MAX = GAIN_PLAY ? 2 : 1;
  const subscribers = new Set();
  const subs = new Map();
  // Each wanted voice's publication count from the room: a new count is a microphone published again.
  const wantedGen = new Map();
  const stats = { enabled: false, rail: true, passive: false, muted: false, alone: false, micWanted: false, returning: false, speaking: false, joining: false, peers: 0, hearing: 0, error: "", micError: "", publishing: false, blocked: false, ready: false, preflight: false, preflightPending: false, permission: "unknown", deviceId: "", receiveLevel: 1, playersLevel: 1, micLevel: 0, receiveState: "off", radius: 0, held: false, reconnecting: false, yielded: 0, keyFilter: false, keyFilterOffered: !!KEY_FILTER_URL };
  const samples = new Float32Array(SAMPLES);
  const preferences = new Map();
  const duels = BL.duelListening.create();
  // Independent of saved per-player mutes: the panel feeds room duel events even while its tab is closed.
  stats.muteDuels = false;
  let preferenceOwner = 0;
  let mic = null, pubPc = null, subPc = null, desired = [], queue = Promise.resolve();
  let listenerCount = null;
  const LISTENERS_MAX = 1024;
  // The outdoor bridge's word (setOutdoor): the microphone held off, public listeners, public speakers to play at full.
  let outdoorHeld = false, outdoorAudience = 0, outdoorSources = null;
  // Overhearing (below, `overhear`): a receive session this page opened by itself to hear the main island's public
  // conversation without joining voice. `passive` while it is up, `passiveWanted` while the bridge says the body
  // stands in that conversation, `passiveOpening` while it connects, `passiveArmed` while it waits for a first press.
  // (so is a table in the Ember Den, for whoever sits at it or stands by it: `overhearTable`)
  let outdoorHeard = false, tableHeard = false, tableWatched = false, tableTried = -Infinity;
  // The Ember Den's fade by table (`overhearTable`'s `gain`): from a table's index, how loud its players play for a
  // spectator on the floor where they stand now (0 to 1), or null to hear them at full.
  let tableGain = null, watchedTable = -1;
  let passive = false, passiveWanted = false, passiveOpening = false, passiveArmed = false, soundWatched = false;
  // A session is up: the visitor's own voice, or the overheard conversation.
  const up = () => stats.enabled || passive;
  const outdoorSource = (id) => !!outdoorSources && outdoorSources.has(id);
  let lifecycle = 0, micGeneration = 0, microphoneWanted = stats.micWanted = false;
  let cleanup = Promise.resolve(), receiverOpening = null;
  // A returning visitor: waiting for a first press, connecting, and an Unmute pressed while that connects.
  let armed = false, rejoining = false, unmuteAsked = false;
  const requests = new Set();
  const current = (token) => { if (token !== lifecycle) throw new Error("voice operation cancelled"); };
  const abortRequests = () => { for (const controller of requests) controller.abort(); requests.clear(); };
  let audio = null, micMeter = null, speakTimer = 0, changed = false;
  // Each connection's own pending restart after a drop, so one connection's change never cancels the other's.
  const dropTimers = new Map();
  const validId = (id) => Number.isSafeInteger(id) && id > 0;
  // Login callers (the contributing roster) resolve only against the current room. Saves never key by a name,
  // so a rename keeps its settings and a different account acquiring the old name inherits nothing.
  const playerId = (player) => {
    if (validId(player)) return player;
    if (typeof player !== "string") return 0;
    const login = player.toLowerCase();
    for (const [id, rec] of BL.net.remotes) if (rec.login.toLowerCase() === login) return id;
    return 0;
  };
  const syncPreferences = () => {
    const me = BL.net.state.me, owner = me && validId(me.id) ? me.id : 0;
    if (owner === preferenceOwner) return;
    preferenceOwner = owner; preferences.clear(); duels.clear(); stats.muteDuels = false;
    if (owner) try {
      stats.muteDuels = localStorage.getItem(PREF_KEY + owner + ".duels") === "true";
      const raw = localStorage.getItem(PREF_KEY + owner);
      const saved = raw && raw.length <= 65536 ? JSON.parse(raw) : null;
      if (Array.isArray(saved)) for (const item of saved.slice(0, PREF_MAX)) {
        if (!Array.isArray(item) || !validId(item[0]) || typeof item[1] !== "boolean" || !Number.isFinite(item[2]) || item[2] < 0 || item[2] > 2) continue;
        if (item[1] || item[2] !== 1) preferences.set(item[0], { muted: item[1], volume: Math.min(VOLUME_MAX, item[2]) });
      }
    } catch {
      // Storage off or malformed: this account starts with defaults, never another account's settings.
    }
    // Reset synchronously on an account change, before any caller can play media with the previous listener's gain.
    for (const [id, s] of subs) { hear(s, heard(id)); setLevel(s, true); }
    emit();
  };
  const savePreferences = () => {
    if (!preferenceOwner) return;
    try {
      localStorage.setItem(PREF_KEY + preferenceOwner, JSON.stringify([...preferences].map(([id, p]) => [id, p.muted, p.volume])));
    } catch {
      // Storage off: this account's settings last until the page closes.
    }
  };
  // A radius in metres, held to the range; anything else (0, past RADIUS_MAX, not a number) is no limit.
  const radiusOf = (value) => {
    const metres = Math.round(Number(value));
    return metres > 0 && metres <= RADIUS_MAX ? Math.max(RADIUS_MIN, metres) : 0;
  };
  try {
    stats.radius = radiusOf(localStorage.getItem(RADIUS_KEY));
    const saved = localStorage.getItem(PLAYERS_KEY), level = Number(saved);
    if (saved !== null && level >= 0 && level <= 1) stats.playersLevel = level;
  } catch {
    // Storage is off: no limit.
  }
  try {
    stats.keyFilter = !!KEY_FILTER_URL && localStorage.getItem(KEY_FILTER_KEY) === "on";
  } catch {
    // Storage is off: no filter.
  }

  const emit = () => {
    for (const fn of subscribers) fn(stats);
  };

  // What voice needs, and what this page has: a secure page (the microphone API is not offered on one that is not),
  // WebRTC, and the microphone API. Checked before anything is asked for, so a browser that cannot do it says so
  // plainly instead of failing later as a microphone problem.
  const support = () => ({
    secure: window.isSecureContext !== false,
    webrtc: typeof RTCPeerConnection === "function",
    mic: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
  });
  const supportError = (s) => !s.secure ? "voice needs a secure page (https)" : !s.webrtc ? "this browser has no WebRTC" : !s.mic ? "this browser has no microphone API" : "";

  const gathered = (pc, relay = false) => new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const done = () => {
      window.clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = window.setTimeout(done, relay ? RELAY_GATHER_MS : ICE_GATHER_MS);
    pc.addEventListener("icegatheringstatechange", onChange);
  });

  // A browser told to keep WebRTC off the local network gathers no candidates at all, so the SFU can never reach the
  // page: a VPN's "WebRTC leak protection" does this by setting Brave's IP handling policy to disable non-proxied UDP.
  // One throwaway connection, without a microphone, answers whether candidates come at all; a good answer is kept for
  // the page, a bad one is asked again next time, so turning the protection off fixes the next join.
  const ICE_BLOCKED = "WebRTC blocked";
  let iceProbe = null;
  const probe = () => {
    // A STUN-only probe cannot rule out the configured TLS relay on a UDP-blocked network.
    // Let the normal connection gather with its short-lived TURN credentials instead.
    if (BL.net.state.voiceTurn) return Promise.resolve({ ok: false, candidates: 0, blocked: false });
    if (iceProbe) return iceProbe;
    const run = (async () => {
      if (typeof RTCPeerConnection !== "function") return { ok: false, candidates: 0, blocked: false };
      let pc = null;
      try {
        pc = new RTCPeerConnection(ICE);
        pc.addTransceiver("audio", { direction: "sendonly" });
        await pc.setLocalDescription(await pc.createOffer());
        await gathered(pc);
        const sdp = pc.localDescription ? pc.localDescription.sdp : "";
        const candidates = (sdp.match(/^a=candidate:/gm) || []).length;
        // Gathering finished and there is nothing: only then is WebRTC blocked. A probe that could not run says
        // nothing about the network, so the join tries as it always did.
        return { ok: candidates > 0, candidates, blocked: pc.iceGatheringState === "complete" && candidates === 0 };
      } catch {
        return { ok: false, candidates: 0, blocked: false };
      } finally { if (pc) pc.close(); }
    })();
    iceProbe = run;
    run.then((r) => { if (!r.ok && iceProbe === run) iceProbe = null; }, () => { if (iceProbe === run) iceProbe = null; });
    return run;
  };

  // Pulling a publication before its connection is up fails, so the mic is announced only once connected.
  const connected = (pc) => new Promise((resolve, reject) => {
    if (pc.connectionState === "connected") return resolve();
    const done = (ok) => {
      window.clearTimeout(timer);
      pc.removeEventListener("connectionstatechange", onChange);
      if (ok) resolve();
      else reject(new Error("voice connection failed"));
    };
    const onChange = () => {
      if (pc.connectionState === "connected") done(true);
      else if (pc.connectionState === "failed" || pc.connectionState === "closed") done(false);
    };
    const timer = window.setTimeout(() => done(false), CONNECT_MS);
    pc.addEventListener("connectionstatechange", onChange);
  });

  const meter = (stream) => {
    if (!audio) return null;
    const source = audio.createMediaStreamSource(stream), analyser = audio.createAnalyser();
    analyser.fftSize = SAMPLES;
    source.connect(analyser);
    return { source, analyser, quiet: 0, speaking: false, tap: null, level: 0 };
  };
  // The visitor's own meter, on a copy of the microphone's track that the alone and outdoor holds never disable.
  const ownMeter = (stream) => {
    if (!audio) return null;
    const tap = new MediaStream(stream.getAudioTracks().map((t) => { const copy = t.clone(); copy.enabled = true; return copy; }));
    const m = meter(tap);
    m.tap = tap;
    return m;
  };
  const dropMeter = () => {
    if (!micMeter) return;
    micMeter.source.disconnect();
    if (micMeter.tap) for (const t of micMeter.tap.getTracks()) t.stop();
    micMeter = null;
  };

  // The keyboard noise filter: the microphone through mic-filter-worklet.js, a gate that opens on a voice and stays
  // shut on key and mouse clicks, published in place of the raw track while the choice is on. The raw microphone stays
  // the capture, the meter's source and what a mute or hold disables; the filter's track is disabled with it (`gate`),
  // since its delay line would otherwise still let sound out. Voice never depends on it: a module that will not load,
  // a node that will not build or a context that is not running sends the raw track instead.
  let filter = null, filterModule = null, pubSender = null;
  const sendTrack = () => filter && filter.stream === mic && stats.keyFilter && audio && audio.state === "running" ? filter.track : mic.getAudioTracks()[0];
  let switchingMic = false, switchError = "";
  const resend = () => { if (!switchingMic && pubPc && pubSender && mic) pubSender.replaceTrack(sendTrack()).catch(() => {}); };
  const dropFilter = () => {
    if (!filter) return;
    filter.node.port.postMessage(0);
    filter.source.disconnect(); filter.node.disconnect();
    filter.track.stop();
    filter = null;
  };
  const buildFilter = async () => {
    if (filter && filter.stream !== mic) dropFilter();
    if (!stats.keyFilter || filter || !mic || !audio) return;
    const stream = mic, context = audio;
    try {
      await (filterModule || (filterModule = context.audioWorklet.addModule(KEY_FILTER_URL)));
      if (mic !== stream || audio !== context || filter || !stats.keyFilter) return;
      const source = context.createMediaStreamSource(stream), out = context.createMediaStreamDestination();
      const node = new AudioWorkletNode(context, "mic-filter", { channelCount: 1, channelCountMode: "explicit", outputChannelCount: [1] });
      out.channelCount = 1;
      // A processor that throws would send silence from a running context: back to the microphone as it is.
      node.onprocessorerror = () => { if (filter && filter.node === node) { dropFilter(); resend(); } };
      source.connect(node); node.connect(out);
      filter = { stream, source, node, track: out.stream.getAudioTracks()[0] };
      gate();
    } catch {
      // No filter this time: the microphone goes out as it is.
      if (audio === context) filterModule = null;
    }
  };

  // One read of a meter; true when its speaking flag changed.
  const readMeter = (m) => {
    if (!m) return false;
    m.analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < SAMPLES; i++) sum += samples[i] * samples[i];
    const level = Math.sqrt(sum / SAMPLES);
    if (m === micMeter) stats.micLevel = level;
    m.level = BL.nativeIcons.shapeLevel(m.level, level);
    if (m.level) levelsOn = true;
    const loud = level > SPEAK_ON;
    m.quiet = loud ? 0 : m.quiet + 1;
    const speaking = loud || m.speaking && m.quiet < SPEAK_HOLD;
    if (speaking === m.speaking) return false;
    m.speaking = speaking;
    return true;
  };
  const listenSub = (s) => {
    if (readMeter(s.meter)) changed = true;
  };

  // Full volume inside the radius, silence at or beyond it; 0 for the radius is no limit.
  // Unknown distances are silent while a range is set.
  const falloff = (metres, radius) => !radius || Number.isFinite(metres) && metres < radius ? 1 : 0;
  // The smoothly changing share across a crossing (#392), independent of the hard hearing-range cutoff.
  const nearness = (id) => {
    const s = BL.net.state, zone = s.zone, rec = BL.net.remotes.get(id);
    let share = 1;
    if ((s.blendTo || rec && rec.blendTo) && BL.net.voiceLink(id) !== "linked" && !outdoorSource(id)) {
      if (!rec) return 0;
      share = BL.voiceBlend.gain(zone, s.blendTo, s.blendT, rec.zone, rec.blendTo, rec.blendK / BL.voiceBlend.STEPS);
    }
    return share;
  };
  const RAIL_M = 8, RAIL_KEY = "oogaboogaland.voice-rail";
  const railRange = (id) => {
    const me = BL.net.state.self, rec = BL.net.remotes.get(id);
    if (!rec || rec.poseZone !== rec.zone || me.zone !== rec.zone) return 0;
    return falloff(Math.hypot(rec.x - me.x, rec.y - me.y, rec.z - me.z), stats.radius ? Math.min(RAIL_M, stats.radius) : RAIL_M);
  };
  // Whether the visitor hears spectators at a poker table (the table's Options; on until turned off, this browser's choice).
  try { stats.rail = localStorage.getItem(RAIL_KEY) !== "0"; } catch { /* storage refused: on */ }
  const setRail = (on) => {
    stats.rail = !!on;
    try { localStorage.setItem(RAIL_KEY, on ? "1" : "0"); } catch { /* the choice holds this page */ }
  };
  // Two zones a crossing joins share coordinates, so a voice across it is measured too.
  const withinRange = (id) => {
    // At a poker table a spectator on the floor is heard from near it alone, and only while this visitor wants them.
    const rail = BL.net.state.rail;
    if (rail && rail.has(id)) return stats.rail ? railRange(id) : 0;
    // A linked partner plays at full from anywhere, a table or not.
    if (BL.net.voiceLink(id) === "linked") return 1;
    // A player at a table heard from the floor: that table's share by the spectator's distance to it, then the hearing
    // range as for anyone, unless it is the table followed from anywhere in the room.
    let share = 1;
    const tableVoices = BL.net.state.tableVoices;
    if (tableVoices && tableVoices.has(id)) {
      const t = BL.net.state.tableOf?.get(id);
      share = tableGain && t !== undefined ? tableGain(t) : 1;
      if (!share || tableWatched && (t === undefined || t === watchedTable)) return share;
    }
    if (!stats.radius || BL.net.voiceLink(id) === "linked" || outdoorSource(id)) return share;
    const s = BL.net.state, zone = s.zone, me = s.self, rec = BL.net.remotes.get(id);
    if (me.zone !== zone) return 1;
    const frame = BL.voiceBlend.sameFrame, Z = BL.zoneMap;
    const across = rec && (frame(rec.zone, zone) || Z.sharedFrame(rec.zone, zone) || rec.zone === s.blendTo || rec.blendTo === zone);
    if (!across || rec.poseZone !== rec.zone) return 0;
    // An area of a land reports from its own middle (zone-map.js `offsetOf`), added back for the distance.
    const oa = Z.offsetOf(rec.zone), ob = Z.offsetOf(zone);
    return share * falloff(Math.hypot(rec.x + oa.x - me.x - ob.x, rec.y - me.y, rec.z + oa.z - me.z - ob.z), stats.radius);
  };
  // Whether this visitor could hear player `id` where both stand now: a voice link, or one place by the room's rule
  // (`sharesPlace` in worker/src/protocol.js) and inside the hearing range. For the Online Oogas panel's faded mark.
  const inEarshot = (id) => {
    if (BL.net.voiceLink(id) === "linked" || outdoorSource(id)) return true;
    const s = BL.net.state, rec = BL.net.remotes.get(id), B = BL.voiceBlend;
    if (!rec || !withinRange(id)) return false;
    const k = s.blendTo ? Math.max(1, Math.min(B.STEPS, Math.round(s.blendT * B.STEPS))) : 0;
    return s.blendTo || rec.blendTo || B.world(s.zone) || B.world(rec.zone) ? B.shares(s.zone, s.blendTo, k, rec.zone, rec.blendTo, rec.blendK) : B.group(s.zone) === B.group(rec.zone);
  };
  const localVolume = (id) => preferences.get(id)?.volume ?? 1;
  // Overheard voices are part of the place, so the environment's mute silences them; a joined voice plays regardless.
  const playVolume = (s) => stats.receiveLevel * stats.playersLevel * s.near * s.inRange * localVolume(s.id) * (passive && BL.sound.muted ? 0 : 1);
  // The limiter compresses peaks only while the combined level is a boost over 100%.
  const limitRatio = (value) => value > 1 ? 20 : 1;
  // A voice's level where it plays: its element's volume, or on GAIN_PLAY its gain (nothing until its track lands), which
  // also carries whether it is heard at all.
  const setLevel = (s, immediate = false) => {
    if (!GAIN_PLAY) s.el.volume = playVolume(s);
    else if (s.gain) {
      const value = s.on ? playVolume(s) : 0, param = s.gain.gain;
      s.limiter.ratio.value = limitRatio(value);
      if (immediate) { param.cancelScheduledValues(audio.currentTime); param.setValueAtTime(value, audio.currentTime); }
      else param.setTargetAtTime(value, audio.currentTime, GAIN_TAU);
    }
  };
  // Plays a received voice or silences it for this page: its element's mute, or on GAIN_PLAY its gain, the element
  // staying muted.
  const hear = (s, on) => {
    s.on = on;
    if (GAIN_PLAY) setLevel(s, !on);
    else s.el.muted = !on;
  };
  const nearSub = (s, id) => {
    // Heard or not changes at once; a level in between (a table's fade) glides there, as the crossing's share does.
    const want = nearness(id), near = s.near, inRange = withinRange(id), cutoff = (inRange > 0) !== (s.inRange > 0);
    if (want === near && inRange === s.inRange) return;
    s.inRange = inRange;
    s.near = want > near ? Math.min(want, near + NEAR_STEP) : Math.max(want, near - NEAR_STEP);
    setLevel(s, cutoff);
  };
  // The voice marks' levels (`level`, `ownLevel`): each meter's shown level, and `subscribeLevels` heard after every read
  // while any level is up and once more as the last falls to nothing, so a mark empties.
  const levelSubs = new Set();
  let levelsOn = false, levelsWere = false;
  const tellLevels = (fn) => fn();
  const poll = () => {
    syncPreferences();
    changed = false;
    levelsOn = false;
    readMeter(micMeter);
    subs.forEach(listenSub);
    subs.forEach(nearSub);
    const self = stats.publishing && !!(micMeter && micMeter.speaking) && !stats.muted && !outdoorHeld;
    if (self !== stats.speaking) {
      stats.speaking = self;
      changed = true;
    }
    if (changed || stats.preflight) emit();
    if (levelsOn || levelsWere) levelSubs.forEach(tellLevels);
    levelsWere = levelsOn;
  };

  const PLAY_BLOCKED = "Press Enable sound to hear voices";
  // A voice with media is blocked until a gesture when its element's play was refused, or on GAIN_PLAY while the
  // context is not running.
  const reflectBlocked = () => {
    const asleep = GAIN_PLAY && !!audio && audio.state !== "running";
    stats.blocked = [...subs.values()].some((sub) => (sub.blocked || asleep) && sub.el.srcObject);
    if (stats.blocked) stats.error = PLAY_BLOCKED;
    else if (stats.error === PLAY_BLOCKED) stats.error = "";
    emit();
  };
  const playSub = (sub) => {
    const token = lifecycle, stream = sub.el.srcObject;
    if (!stream) return;
    sub.el.play().then(() => {
      if (token !== lifecycle || sub.el.srcObject !== stream) return;
      sub.blocked = false; reflectBlocked();
    }).catch(() => {
      if (token !== lifecycle || sub.el.srcObject !== stream) return;
      sub.blocked = true; reflectBlocked();
    });
  };
  // On GAIN_PLAY a voice sounds through a gain and peak limiter on its meter's own source. Its first
  // level is set at once, so a voice that lands faded or muted never starts at full.
  const plug = (s) => {
    s.gain = audio.createGain(); s.limiter = audio.createDynamicsCompressor();
    s.gain.gain.value = s.on ? playVolume(s) : 0;
    s.limiter.threshold.value = -1; s.limiter.knee.value = 0; s.limiter.ratio.value = limitRatio(s.gain.gain.value);
    s.limiter.attack.value = 0.003; s.limiter.release.value = 0.1;
    s.meter.source.connect(s.gain);
    // Local room reflections sit before this voice's gain: mute, range cutoff and
    // receive volume silence its dry sound and tail together. Never process the microphone.
    s.acoustics = BL.roomAcoustics.create(audio, s.meter.source, s.gain, 0.6);
    s.gain.connect(s.limiter); s.limiter.connect(audio.destination);
  };
  // Lets go of a voice's audio nodes; a source is bound to its one stream, so nothing here is kept for reuse.
  const unplug = (s) => {
    s.acoustics?.dispose(); s.acoustics = null;
    if (s.meter) s.meter.source.disconnect();
    if (s.gain) s.gain.disconnect();
    if (s.limiter) s.limiter.disconnect();
    s.meter = s.gain = s.limiter = null;
  };
  const silence = (s, notify = true) => {
    s.el.muted = true;
    s.el.pause();
    if (s.el.srcObject) for (const track of s.el.srcObject.getTracks()) track.stop();
    s.el.srcObject = null; s.blocked = false;
    if (notify) reflectBlocked();
    unplug(s);
  };

  // Whether this page plays a remote voice: the room wants it heard and this visitor has not muted them.
  const heard = (id) => {
    if (!preferenceOwner || !desired.includes(id)) return false;
    const sub = subs.get(id);
    return (!sub || sub.gen === wantedGen.get(id)) && !preferences.get(id)?.muted && !mutedByDuel(id);
  };

  const api = async (op, body, token = lifecycle) => {
    current(token);
    const controller = new AbortController();
    requests.add(controller);
    const timeout = window.setTimeout(() => controller.abort(), CONNECT_MS);
    try {
      const res = await fetch(`/api/voice/${op}`, {
        method: "POST", credentials: "same-origin", signal: controller.signal,
        headers: { "content-type": "application/json", "x-room-token": BL.net.state.connectionToken || "" },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json().catch(() => ({}));
      current(token);
      if (!res.ok) throw new Error(data.error || `voice ${op} ${res.status}`);
      return data;
    } finally { window.clearTimeout(timeout); requests.delete(controller); }
  };

  // Keep the direct candidates. A configured Worker can add a short-lived TLS relay to both peers.
  // `relayKept`: the credentials last minted and when they run out, which a restart uses again, so a recovery's tries
  // never spend the Worker's limit on new ones and end with no relay.
  let relayConfig = ICE, relayRequest = null, relayTimer = 0, relayProbe = null, relayKept = null;
  const relayRenewals = [];
  const scheduleRelay = (token, ttl) => {
    window.clearTimeout(relayTimer);
    relayTimer = window.setTimeout(() => token === lifecycle ? renewRelay(token, true) : undefined, (ttl - 60) * 1000);
  };
  const clearRelay = () => {
    window.clearTimeout(relayTimer);
    relayTimer = 0; relayRequest = null; relayConfig = ICE; relayProbe = null;
  };
  const renewRelay = (token, renewal = false) => {
    if (token !== lifecycle) return;
    const sample = renewal ? { startedAt: Date.now(), credentialsMs: null, rebuildAt: null, rebuildMs: null, firstTrackMs: null,
      status: "fetching", peers: desired.length, muted: stats.muted } : null;
    if (sample) { if (relayRenewals.length === 8) relayRenewals.shift(); relayRenewals.push(sample); }
    const refresh = async () => {
      const data = await api("ice", null, token).catch(() => null);
      current(token);
      if (relayRequest !== pending) return ICE;
      const server = data?.iceServers?.[0], ttl = data?.ttl;
      if (!server || server.urls !== TURN_TLS || !server.username || !server.credential || !Number.isInteger(ttl) || ttl < 120 || ttl > 172800) {
        if (sample) sample.status = "credentials-unavailable";
        if (relayConfig !== ICE) relayTimer = window.setTimeout(() => renewRelay(token, true), 60000);
        // No relay yet: the next connection asks again instead of going without one for as long as voice lasts.
        else relayRequest = null;
        return relayConfig;
      }
      const config = { ...ICE, iceServers: [...ICE.iceServers, server] };
      relayKept = { config, until: Date.now() + ttl * 1000 };
      // setConfiguration alone does not replace an established TURN allocation. Rebuild both
      // connections before expiry. Mint credentials while the old audio still runs, then use
      // the ordinary recovery path (one publication per account) with its preserved mute.
      if (sample) {
        sample.credentialsMs = Date.now() - sample.startedAt; sample.rebuildAt = Date.now(); sample.status = "rebuilding";
        await restart(false, { config, ttl, sample });
        sample.rebuildMs = Date.now() - sample.rebuildAt; sample.status = stats.enabled ? "rebuilt" : "stopped";
      } else { relayConfig = config; scheduleRelay(token, ttl); }
      return config;
    };
    const pending = refresh().catch(() => { if (sample) sample.status = "cancelled"; return ICE; });
    relayRequest = pending;
    return pending;
  };
  const iceFor = (token) => {
    if (!BL.net.state.voiceTurn) return ICE;
    if (!relayRequest) {
      const left = relayKept ? Math.floor((relayKept.until - Date.now()) / 1000) : 0;
      if (left > 120) { relayConfig = relayKept.config; relayRequest = Promise.resolve(relayConfig); scheduleRelay(token, left); }
      else renewRelay(token);
    }
    return relayRequest;
  };

  // Either connection failing, or staying disconnected past DROP_GRACE_MS, after it was up: start voice over, which
  // publishes the microphone again (a new count, so every listener pulls it anew) and pulls every voice again.
  // Why the restart: said with its `leave`, for the room's inspector (worker/src/inspect-report.js).
  let dropWhy = "";
  const watch = (pc, was = bare) => {
    let cameUp = pc.connectionState === "connected";
    pc.addEventListener("connectionstatechange", () => {
      if (pc !== pubPc && pc !== subPc) return;
      if (pc === subPc) { stats.receiveState = pc.connectionState; emit(); }
      window.clearTimeout(dropTimers.get(pc));
      dropTimers.delete(pc);
      if (pc.connectionState === "connected") cameUp = true;
      if (pc.connectionState === "failed") { if (!cameUp) unreached(was); dropWhy = "failed"; restart(); }
      else if (pc.connectionState === "disconnected") {
        // A network change (another Wi-Fi, Wi-Fi to cellular) shows here first, seconds before the room's socket is
        // known dead: the socket is asked now, so a dead one is replaced at once and voice comes back with its welcome.
        BL.net.probe();
        dropTimers.set(pc, window.setTimeout(() => {
          dropTimers.delete(pc);
          if ((pc === pubPc || pc === subPc) && pc.connectionState !== "connected") { dropWhy = "disconnected"; restart(); }
        }, DROP_GRACE_MS));
      }
    });
  };

  // The microphone's session and connection, announced only once connected; one more try on a fresh session
  // when the first connection does not come up.
  const publish = async (token, generation) => {
    await cleanup;
    const valid = () => { current(token); if (!microphoneWanted || generation !== micGeneration) throw new Error("microphone cancelled"); };
    for (let attempt = 0; ; attempt++) {
      valid();
      const config = await iceFor(token); valid();
      let pc = null;
      try {
        await api("session", { kind: "pub" }, token); valid();
        const was = bare;
        pc = new RTCPeerConnection(shaped(config));
        pubPc = pc;
        const tx = pc.addTransceiver(sendTrack(), { direction: "sendonly" });
        pubSender = tx.sender;
        const offer = await pc.createOffer(); valid();
        await pc.setLocalDescription(offer); valid();
        await gathered(pc, config !== ICE); valid();
        const pub = await api("publish", { sdp: pc.localDescription.sdp, mid: tx.mid }, token); valid();
        await pc.setRemoteDescription(pub.sessionDescription); valid();
        const own = pc;
        await connected(pc).catch((err) => { if (pubPc === own) unreached(was); throw err; }); valid();
        watch(pc);
        await api("live", null, token); valid();
        return;
      } catch (err) {
        if (pc) { pc.close(); if (pubPc === pc) pubPc = null; }
        valid();
        if (attempt) throw err;
      }
    }
  };

  const teardown = () => {
    clearRelay();
    window.clearTimeout(retryTimer);
    retried = false;
    for (const timer of dropTimers.values()) window.clearTimeout(timer);
    dropTimers.clear();
    window.clearInterval(speakTimer);
    speakTimer = 0;
    // Retire connections before close callbacks or UI notifications can observe them.
    const oldPub = pubPc, oldSub = subPc;
    pubPc = subPc = null;
    stats.enabled = false;
    passive = stats.passive = false;
    if (oldPub) oldPub.close();
    if (oldSub) oldSub.close();
    for (const s of subs.values()) silence(s, false);
    subs.clear();
    stats.ready = false; stats.receiveState = "off";
    stats.blocked = false;
    if (stats.error === PLAY_BLOCKED) stats.error = "";
    stats.publishing = false;
    stats.speaking = false;
    stats.peers = stats.hearing = 0;
  };

  const activate = () => {
    syncPreferences();
    if (!audio && window.AudioContext) {
      audio = new AudioContext();
      if (GAIN_PLAY) audio.addEventListener("statechange", reflectBlocked);
      if (KEY_FILTER_URL) audio.addEventListener("statechange", resend);
    }
    if (audio) audio.resume().catch(() => {});
    for (const s of subs.values()) playSub(s);
  };
  // On GAIN_PLAY a tap or key wakes a context Safari left suspended or interrupted, inside that gesture as it requires;
  // a touch counts as a gesture only as it lifts, so pointerup rather than pointerdown.
  const wake = (e) => {
    if (e.isTrusted && audio && audio.state !== "running" && audio.state !== "closed") audio.resume().catch(() => {});
  };
  if (GAIN_PLAY) {
    window.addEventListener("pointerup", wake, true);
    window.addEventListener("keydown", wake, true);
  }

  // What a visitor in voice hears as a hidden tab nears leaving the room (net.js), and the hang-up as it does: on this
  // page alone, straight to the context's output as the voices go, so the environment mute does not silence them. One
  // oscillator and gain for the context's life; a cue only schedules automation on them. Each note is [Hz, seconds].
  const CUE_LEVEL = 0.22, CUE_EDGE = 0.012, CUE_GAP = 0.05, CUE_START = 0.02;
  const CUE_WARNINGS = [[[659.25, 0.16], [880, 0.24]], [[880, 0.12], [880, 0.12], [880, 0.2]]];
  const CUE_HANG_UP = [[523.25, 0.16], [392, 0.16], [261.63, 0.36]];
  let cueOsc = null, cueGain = null;
  const playCue = (notes) => {
    if (!stats.enabled || !audio || audio.state !== "running") return 0;
    if (!cueGain) {
      cueGain = audio.createGain();
      cueGain.gain.value = 0;
      cueGain.connect(audio.destination);
      cueOsc = audio.createOscillator();
      cueOsc.type = "triangle";
      cueOsc.connect(cueGain);
      cueOsc.start();
    }
    const gain = cueGain.gain, begin = audio.currentTime + CUE_START;
    gain.cancelScheduledValues(begin);
    let t = begin;
    for (let i = 0; i < notes.length; i++) {
      const hz = notes[i][0], seconds = notes[i][1];
      cueOsc.frequency.setValueAtTime(hz, t);
      gain.setValueAtTime(0, t);
      gain.linearRampToValueAtTime(CUE_LEVEL, t + CUE_EDGE);
      gain.setValueAtTime(CUE_LEVEL, t + seconds - CUE_EDGE);
      gain.linearRampToValueAtTime(0, t + seconds);
      t += seconds + CUE_GAP;
    }
    return Math.ceil((t - audio.currentTime) * 1000);
  };
  const warnLeaving = (stage) => { playCue(CUE_WARNINGS[stage]); };
  // How long the hang-up lasts, in milliseconds, so the room is left once it has played; 0 for a visitor not in voice.
  const hangUp = () => playCue(CUE_HANG_UP);

  // Listening does not acquire or publish a microphone. Both entry points run inside a gesture.
  const listen = async () => {
    // Listening asks for no microphone, but the receiving side still needs WebRTC on a secure page.
    const s = support(), missing = s.secure ? s.webrtc ? "" : "this browser has no WebRTC" : "voice needs a secure page (https)";
    if (missing) { stats.error = missing; emit(); return; }
    activate();
    // Already in voice, or joining it: ending the overheard session here would cancel that join and leave it joining.
    if (stats.enabled || stats.joining) return;
    // A session the visitor asked for replaces the overheard one, which the room treats differently.
    if (passive || passiveOpening) endPassive();
    const token = lifecycle;
    stats.joining = true; stats.error = ""; emit();
    try {
      const ice = await probe();
      if (token !== lifecycle) return;
      if (ice.blocked) { stats.error = ICE_BLOCKED; teardown(); return; }
      await openReceiver(token);
      if (token !== lifecycle) return;
      stats.enabled = true; stats.ready = true;
      window.clearInterval(speakTimer);
      speakTimer = window.setInterval(poll, SPEAK_MS);
      schedule();
    } catch {
      if (token === lifecycle) { stats.error = "voice unavailable"; teardown(); }
    } finally {
      if (token === lifecycle) { stats.joining = false; emit(); }
    }
  };
  const micConstraints = (deviceId = stats.deviceId) => ({ audio: { echoCancellation: true, noiseSuppression: true,
    autoGainControl: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
  const devices = async () => {
    const list = await navigator.mediaDevices.enumerateDevices();
    return list.filter((device) => device.kind === "audioinput").map((device) => ({ deviceId: device.deviceId, label: device.label }));
  };
  // Hardware preview is local only: it never calls the SFU or grants publication consent.
  const preflight = async (deviceId = stats.deviceId) => {
    if (stats.publishing || stats.joining) return false;
    const missing = supportError(support());
    if (missing) { stats.micError = missing; emit(); return false; }
    cancelPreflight();
    stats.deviceId = String(deviceId || "");
    activate();
    const token = lifecycle, generation = ++micGeneration;
    stats.permission = "requesting"; stats.preflightPending = true; stats.micError = ""; emit();
    try {
      const stream = await navigator.mediaDevices.getUserMedia(micConstraints());
      if (token !== lifecycle || generation !== micGeneration) {
        for (const track of stream.getTracks()) track.stop(); return false;
      }
      mic = stream; micMeter = ownMeter(stream);
      stats.preflight = true; stats.preflightPending = false; stats.permission = "granted";
      window.clearInterval(speakTimer); speakTimer = window.setInterval(poll, SPEAK_MS);
      emit(); return true;
    } catch (err) {
      if (token === lifecycle && generation === micGeneration) {
        stats.preflightPending = false;
        stats.permission = err.name === "NotAllowedError" ? "denied" : "unknown";
        stats.micError = err.name === "NotAllowedError" ? "microphone blocked" : "microphone unavailable"; emit();
      }
      return false;
    }
  };
  const cancelPreflight = () => {
    if (stats.publishing || microphoneWanted) return;
    micGeneration++;
    if (mic) for (const track of mic.getTracks()) track.stop();
    mic = null; stats.deviceId = ""; dropFilter();
    dropMeter(); stats.preflight = false; stats.preflightPending = false; stats.micLevel = 0;
    if (stats.permission === "requesting") stats.permission = "unknown";
    if (!up()) { window.clearInterval(speakTimer); speakTimer = 0; }
    emit();
  };
  const microphone = () => {
    const track = mic && mic.getAudioTracks()[0];
    return { active: !!track && track.readyState !== "ended", id: track?.getSettings?.().deviceId || stats.deviceId,
      label: track?.label || "Microphone", switching: switchingMic, error: switchError,
      available: !!track && !!navigator.mediaDevices?.enumerateDevices && !stats.joining && !stats.reconnecting && (stats.publishing || stats.preflight) };
  };
  // Replace only the outgoing track. Keep the old capture, publication, meter and mute until the browser accepts
  // the new one. A leave, reconnect or revoked microphone invalidates both awaits; a late capture is stopped.
  const selectDevice = async (deviceId) => {
    if (switchingMic || stats.joining || stats.reconnecting) return false;
    if (!mic) return microphoneWanted ? false : preflight(deviceId);
    if (!stats.publishing && !stats.preflight) return false;
    const old = mic, sender = pubPc && pubSender, pc = pubPc, token = lifecycle, generation = micGeneration;
    const valid = () => mic === old && lifecycle === token && micGeneration === generation && pubPc === pc;
    let stream = null;
    switchingMic = true; switchError = ""; emit();
    try {
      stream = await navigator.mediaDevices.getUserMedia(micConstraints(String(deviceId || "")));
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === "ended") throw new Error("microphone unavailable");
      track.enabled = false;
      if (!valid()) return false;
      if (sender) await sender.replaceTrack(track);
      if (!valid()) return false;
      if (track.readyState === "ended") {
        if (sender) await sender.replaceTrack(sendTrack());
        throw new Error("microphone stopped");
      }
      dropFilter(); dropMeter();
      mic = stream; stream = null;
      stats.deviceId = String(deviceId || "");
      track.onended = micLost;
      micMeter = ownMeter(mic);
      gate();
      for (const t of old.getTracks()) { t.onended = null; t.stop(); }
      buildFilter().then(resend);
      return true;
    } catch {
      if (valid()) switchError = "Could not switch microphones. Your previous microphone is still selected.";
      return false;
    } finally {
      if (stream) for (const t of stream.getTracks()) t.stop();
      switchingMic = false;
      resend();
      if (!stats.keyFilter) dropFilter();
      emit();
    }
  };
  const setReceiveLevel = (value) => {
    const level = Number(value);
    if (!Number.isFinite(level)) return;
    stats.receiveLevel = Math.max(0, Math.min(1, level));
    for (const s of subs.values()) setLevel(s);
    emit();
  };
  // Every other player's voice at once, from 0 to 1, on top of each one's own volume; kept in this browser.
  const setPlayersLevel = (value) => {
    const level = Math.max(0, Math.min(1, Number(value) || 0));
    if (level === stats.playersLevel) return;
    stats.playersLevel = level;
    try {
      localStorage.setItem(PLAYERS_KEY, String(level));
    } catch {
      // Storage off: the level lasts this page.
    }
    for (const s of subs.values()) setLevel(s);
    emit();
  };
  // This visitor's hearing range, for this browser on every visit; apply its cutoff immediately.
  const setRadius = (metres) => {
    const radius = radiusOf(metres);
    if (radius === stats.radius) return;
    stats.radius = radius;
    try {
      localStorage.setItem(RADIUS_KEY, String(radius));
    } catch {
      // Storage off: the range lasts this page.
    }
    subs.forEach(nearSub);
    emit();
  };
  // The keyboard noise filter, for this browser on every visit; a speaker's track changes over where it stands.
  const setKeyFilter = (on) => {
    const wanted = !!on && !!KEY_FILTER_URL;
    if (wanted === stats.keyFilter) return;
    stats.keyFilter = wanted;
    try {
      localStorage.setItem(KEY_FILTER_KEY, wanted ? "on" : "off");
    } catch {
      // Storage off: the choice lasts this page.
    }
    if (wanted) buildFilter().then(resend);
    else if (!switchingMic) { resend(); dropFilter(); }
    emit();
  };
  // The microphone itself went (unplugged, a headset switched off): the speaker would go on hearing everyone and sending
  // nothing, with nothing to say so. Back in on the device that is there.
  const micLost = () => {
    if (!stats.publishing) return;
    if (mic) for (const track of mic.getTracks()) track.stop();
    mic = null; dropFilter();
    stats.deviceId = "";
    dropMeter();
    restart();
  };
  // `recovering` (the recovery's own tries): a connection that will not come up keeps the microphone and the mute for
  // the next try, where a join of the visitor's own gives the microphone up.
  const enable = async (preserveMute = false, recovering = false) => {
    const missing = supportError(support());
    if (missing) { stats.error = missing; emit(); return; }
    activate();
    if (stats.joining || stats.publishing) return;
    disarm();
    const token = lifecycle, generation = ++micGeneration;
    stats.joining = true; stats.micError = ""; stats.error = ""; microphoneWanted = stats.micWanted = true; stats.permission = "requesting"; stats.preflight = false; stats.preflightPending = false;
    if (!preserveMute) stats.muted = false;
    emit();
    let openingReceiver = false, openingPublisher = false;
    try {
      const stream = mic || await navigator.mediaDevices.getUserMedia(micConstraints());
      if (token !== lifecycle || generation !== micGeneration || !microphoneWanted) { for (const track of stream.getTracks()) track.stop(); return; }
      mic = stream; stats.permission = "granted";
      for (const track of mic.getAudioTracks()) { track.enabled = !stats.muted; track.onended = micLost; }
      micMeter = micMeter || ownMeter(mic);
      // Never awaited: the join publishes the raw track and changes over once the filter stands.
      buildFilter().then(resend);
      gate();
      // No candidates means the SFU can never reach this page: say why rather than wait out the publish. A gather
      // that could not run says nothing, so the publish goes ahead.
      const ice = await probe();
      if (token !== lifecycle || generation !== micGeneration || !microphoneWanted) return;
      if (ice.blocked) { stats.error = ICE_BLOCKED; if (recovering) teardown(); else dropMic(); return; }
      openingPublisher = true;
      await publish(token, generation);
      openingPublisher = false;
      if (token !== lifecycle || generation !== micGeneration || !microphoneWanted) return;
      stats.publishing = true;
      if (!subPc) { openingReceiver = true; await openReceiver(token); }
      if (token !== lifecycle) return;
      stats.enabled = true; stats.ready = true; stats.returning = false;
      passive = stats.passive = false;
      setMuted(stats.muted);
      window.clearInterval(speakTimer);
      speakTimer = window.setInterval(poll, SPEAK_MS);
      schedule();
    } catch (err) {
      if (token === lifecycle && generation === micGeneration) {
        const connection = openingReceiver || openingPublisher;
        if (connection) stats.error = "voice connection unavailable";
        else {
          stats.permission = err.name === "NotAllowedError" ? "denied" : "unknown";
          stats.micError = err.name === "NotAllowedError" ? "microphone blocked" : "microphone unavailable or not permitted";
        }
        if (recovering && connection) teardown();
        else dropMic();
      }
    } finally {
      if (token === lifecycle && generation === micGeneration) { stats.joining = false; gate(); emit(); }
    }
  };

  // The receiving side: a fresh session and connection, every remote voice pulled into it anew. Also the
  // recovery when the SFU refuses a pull on a receive session it calls disconnected.
  const openReceiver = (token = lifecycle, overheard = false) => {
    if (receiverOpening && receiverOpening.token === token) return receiverOpening.promise;
    const opening = { token, promise: null };
    opening.promise = createReceiver(token, overheard).finally(() => {
      if (receiverOpening === opening) receiverOpening = null;
    });
    receiverOpening = opening;
    return opening.promise;
  };
  const createReceiver = async (token, overheard = false) => {
    await cleanup;
    current(token);
    for (const s of subs.values()) silence(s);
    subs.clear();
    if (subPc) subPc.close();
    subPc = null;
    const config = await iceFor(token); current(token);
    await api("session", overheard ? { kind: "sub", passive: true } : { kind: "sub" }, token);
    current(token);
    const was = bare, pc = new RTCPeerConnection(shaped(config));
    subPc = pc; stats.receiveState = "idle";
    watch(pc, was);
    pc.addEventListener("track", (e) => {
      if (token !== lifecycle || pc !== subPc) return;
      syncPreferences();
      for (const [id, s] of subs) {
        if (s.mid !== e.transceiver.mid) continue;
        if (relayProbe?.token === token && relayProbe.sample.firstTrackMs === null) relayProbe.sample.firstTrackMs = Date.now() - relayProbe.sample.rebuildAt;
        // A track landing again for the same voice replaces its nodes, so it never plays twice.
        unplug(s);
        s.near = nearness(id); s.inRange = withinRange(id); hear(s, heard(id) && s.gen === wantedGen.get(id)); setLevel(s, true);
        s.el.srcObject = new MediaStream([e.track]);
        s.meter = meter(s.el.srcObject);
        if (GAIN_PLAY) plug(s);
        playSub(s);
      }
      countHearing();
    });
  };

  // The microphone sends only when this visitor has not muted it, the room lists someone to hear it (a player, or the
  // public audience out of doors), and no public publication is still being revoked.
  const gate = () => {
    // Only a visitor who opted in to speak (passed the mic test and permission step) is ever "alone";
    // a listen-only visitor has no microphone to hold off.
    stats.alone = microphoneWanted && (stats.publishing || stats.joining) && (listenerCount ?? desired.length) === 0 && !outdoorAudience;
    stats.held = microphoneWanted && outdoorHeld;
    if (mic) for (const t of mic.getAudioTracks()) t.enabled = !stats.muted && !stats.alone && !outdoorHeld;
    if (filter) filter.track.enabled = !stats.muted && !stats.alone && !outdoorHeld;
  };
  // The outdoor bridge's whole word, applied at once (synchronously, so a hold lands before the next private word).
  // `scope` is the public conversation the body stands in now ("main", "dsb" or null): the main island's is overheard.
  const setOutdoor = (held, audience, sources, scope = null) => {
    const was = stats.alone, wasHeld = stats.held;
    outdoorHeld = !!held;
    outdoorAudience = Number.isSafeInteger(audience) && audience > 0 ? audience : 0;
    outdoorSources = sources && sources.size ? sources : null;
    gate();
    subs.forEach(nearSub);
    if (stats.alone !== was || stats.held !== wasHeld) emit();
    outdoorHeard = scope === "main"; passiveWanted = outdoorHeard || tableHeard;
    if (passiveWanted) overhear();
  };
  // Every frame from the Ember Den: whether players sit at the table the visitor is at or by. Tried again now and then, for
  // a room or connection that was not ready.
  // `watched`: the table is followed from anywhere in the room, so the visitor's own hearing range does not cut it off.
  // `gain`: from a table's index, its players' share where the visitor stands (the scene's fade by distance), or null;
  // `table`, the followed table's index, whose players alone skip the hearing range.
  const overhearTable = (on, watched = false, gain = null, table = -1) => {
    if (watched !== tableWatched || gain !== tableGain || table !== watchedTable) { tableWatched = watched; tableGain = gain; watchedTable = table; subs.forEach(nearSub); }
    if (on === tableHeard && !(on && !passive && !stats.enabled && performance.now() - tableTried > 5000)) return;
    tableHeard = on; tableTried = performance.now(); passiveWanted = outdoorHeard || on;
    if (on) overhear();
  };

  // Overhearing: a signed-in player standing in the main island's public conversation hears its speakers (island
  // players talking outdoors and Ooga Chat's on their clouds) without joining voice. The page opens a receive session by
  // itself, marked `passive` for the room, which lists only that conversation's speakers for it and counts it in nobody's
  // voice; it asks for no microphone and shows as no voice state (`stats.enabled` stays false, `stats.passive` says so).
  // It starts once the bridge says the body is public there and the browser has had a gesture, stays up while the room
  // is live (the room empties its list wherever the body is not public), and gives way to the visitor's own voice:
  // Join voice publishes over it, and a returning listener's session replaces it. The banner's speaker mutes it.
  const disarmPassive = () => {
    if (!passiveArmed) return;
    passiveArmed = false;
    window.removeEventListener("pointerup", firstPassive, true);
    window.removeEventListener("keydown", firstPassive, true);
  };
  function firstPassive(e) {
    if (!e.isTrusted) return;
    disarmPassive();
    overhear();
  }
  const overhear = async () => {
    if (!passiveWanted || passive || passiveOpening || stats.enabled || stats.joining || armed || rejoining || BL.net.state.call || BL.net.state.room !== "live") return;
    const s = support();
    if (!s.secure || !s.webrtc) return;
    if (!(navigator.userActivation && navigator.userActivation.hasBeenActive)) {
      if (passiveArmed) return;
      passiveArmed = true;
      window.addEventListener("pointerup", firstPassive, true);
      window.addEventListener("keydown", firstPassive, true);
      return;
    }
    activate();
    const token = lifecycle;
    passiveOpening = true;
    try {
      const ice = await probe();
      if (token !== lifecycle || ice.blocked || stats.enabled || stats.joining) return;
      await openReceiver(token, true);
      if (token !== lifecycle || stats.enabled || stats.joining) return;
      passive = stats.passive = true; stats.ready = true;
      // The environment's mute silences what is overheard, from the first session on.
      if (!soundWatched) { soundWatched = true; BL.sound.subscribe(() => { if (passive) for (const s of subs.values()) setLevel(s, true); }); }
      window.clearInterval(speakTimer);
      speakTimer = window.setInterval(poll, SPEAK_MS);
      schedule();
    } catch {
      // Unheard, and said nowhere: the next time the body comes outdoors it is tried again.
      if (token === lifecycle && !stats.enabled && !stats.joining) teardown();
    } finally {
      passiveOpening = false;
      if (token === lifecycle) emit();
    }
  };
  // The overheard session ends for a session of the visitor's own: its connection closes and the room forgets it.
  const endPassive = () => {
    lifecycle++; abortRequests();
    teardown();
    passiveOpening = false;
    cleanup = api("leave").catch(() => {});
  };

  const setMuted = (on) => {
    stats.muted = on;
    gate();
    BL.net.setMuted(on);
    emit();
  };

  // Whether this account pressed Join voice here and has not pressed Leave voice since.
  const joinedBefore = () => {
    const me = BL.net.state.me;
    try {
      return !!me && validId(me.id) && localStorage.getItem(JOINED_KEY + me.id) === "1";
    } catch {
      return false;
    }
  };
  const rememberJoined = (on) => {
    const me = BL.net.state.me;
    if (!me || !validId(me.id)) return;
    try {
      if (on) localStorage.setItem(JOINED_KEY + me.id, "1");
      else localStorage.removeItem(JOINED_KEY + me.id);
    } catch {
      // Storage off: the next session starts out of voice.
    }
  };

  const firstPress = (e) => {
    if (e.isTrusted && !(navigator.userActivation && !navigator.userActivation.hasBeenActive)) rejoin();
  };
  const disarm = () => {
    if (!armed) return;
    armed = false;
    window.removeEventListener("pointerup", firstPress, true);
    window.removeEventListener("keydown", firstPress, true);
  };
  const notReturning = () => { disarm(); stats.returning = false; setMuted(false); };
  // The account spoke from Ooga Chat while this page was out of voice (the room's welcome, or its word since): from
  // then on the page does not come back into voice by itself. A dropped connection there reads as not speaking for a
  // moment, and a return in that gap, or on a first press made later, would take the voice it is speaking from. Join
  // voice, the visitor's own press, clears it.
  let spokeElsewhere = false;
  const elsewhere = () => {
    if (BL.net.state.voiceElsewhere && !stats.enabled && !stats.joining) spokeElsewhere = true;
    return spokeElsewhere;
  };
  const rejoin = async () => {
    disarm();
    if (BL.net.state.zone === STUDIO_ZONE) { notReturning(); return; }
    // Armed before the account began speaking from Ooga Chat: the press leaves that voice where it is.
    if (elsewhere()) { notReturning(); overhear(); return; }
    const token = lifecycle;
    BL.net.setMuted(true);
    rejoining = true;
    await listen();
    rejoining = false;
    if (token !== lifecycle) return;
    const unmute = unmuteAsked;
    unmuteAsked = false;
    if (!stats.enabled) notReturning();
    else if (unmute) join();
  };
  const resume = () => {
    // While the account speaks from Ooga Chat on another device, coming back by itself would take that voice away: the
    // visitor is asked instead (voice-handoff.js), and Join voice is their answer.
    // In a hosted chat's voice (chat-call.js) the island's waits until the visitor leaves it, which puts it back.
    if (armed || stats.enabled || stats.joining || BL.net.state.call || BL.net.state.zone === STUDIO_ZONE || elsewhere() || !joinedBefore()) return;
    armed = stats.returning = stats.muted = true;
    window.addEventListener("pointerup", firstPress, true);
    window.addEventListener("keydown", firstPress, true);
    emit();
    if (navigator.userActivation && navigator.userActivation.hasBeenActive) rejoin();
  };

  // Joining the island's voice hangs up a hosted chat's (chat-call.js): one voice at a time, the visitor's choice. A host
  // leaves only by handing the chat to a co-host or ending it (chat-hosts.js), so for them the island's voice waits.
  const join = () => {
    if (BL.net.state.call && BL.chatCall && BL.chatCall.room?.you?.rank === "host") {
      if (BL.hud && BL.hud.toast) BL.hud.toast("You're hosting a chat · hand it to a co-host or end it to join island voice");
      return Promise.resolve();
    }
    if (BL.net.state.call && BL.chatCall) BL.chatCall.leave();
    spokeElsewhere = false; endRecovery(); return enable().then(() => { if (stats.publishing) rememberJoined(true); });
  };

  // The footer's button: join, then mute and unmute. An Unmute while a returning visitor connects waits for that.
  const toggle = () => {
    // While a speaker's voice is coming back the button is still their mute: it sets how they land.
    if (recover && recover.wanted) { recover.muted = stats.muted = !recover.muted; recover.at = Date.now(); emit(); return; }
    if (armed) rejoin();
    if (rejoining) unmuteAsked = true;
    else if (!stats.publishing) join();
    else setMuted(!stats.muted);
  };

  // Leave voice, the visitor's own choice: unlike every other stop, the next session starts out of voice.
  const leave = () => { rememberJoined(false); stop(); };

  // Leaving voice for good (Leave voice, sign-out, another tab took over): the microphone is released too.
  const stop = () => {
    lifecycle++; micGeneration++; abortRequests(); microphoneWanted = stats.micWanted = false;
    disarm(); rejoining = unmuteAsked = stats.returning = false; relayKept = null;
    endRecovery();
    const was = up() || stats.joining || !!pubPc || !!subPc;
    disarmPassive();
    stats.joining = false; teardown();
    if (mic) for (const t of mic.getTracks()) t.stop();
    mic = null; stats.deviceId = ""; dropFilter(); stats.preflight = false; stats.preflightPending = false; stats.micLevel = 0;
    if (stats.permission === "requesting") stats.permission = "unknown";
    dropMeter();
    if (audio) audio.close().catch(() => {});
    audio = null; filterModule = null;
    cueOsc = cueGain = null;
    stats.muted = stats.alone = stats.held = false; stats.micError = "";
    BL.net.setMuted(false);
    desired = [];
    listenerCount = null;
    wantedGen.clear();
    if (was) cleanup = api("leave").catch(() => {});
    emit();
    // Out of voice by choice, and still standing in the public conversation: it is overheard again.
    overhear();
  };

  // Revocation releases hardware while keeping receive-only audio available.
  const dropMic = () => {
    if (recover) recover.wanted = false;
    micGeneration++; microphoneWanted = stats.micWanted = false; stats.joining = false;
    if (!stats.enabled) clearRelay();
    if (mic) for (const track of mic.getTracks()) track.stop();
    mic = null; stats.deviceId = ""; dropFilter(); stats.preflight = false; stats.preflightPending = false; stats.micLevel = 0;
    if (stats.permission === "requesting") stats.permission = "unknown";
    dropMeter();
    if (pubPc) pubPc.close();
    pubPc = null; stats.publishing = false; stats.speaking = false; stats.alone = stats.held = false;
    stats.muted = true; BL.net.setMuted(true);
    cleanup = api("unpublish").catch(() => {});
    emit();
  };
  // Coming back (`recover`). A loss that was not the visitor's choice (a network change, a dropped socket, a connection
  // that failed) never ends their voice by itself: what they had is kept here from the moment of the loss, `wanted` a
  // microphone and `muted`, until voice is up again as it was. The microphone stays captured meanwhile, so coming back
  // asks the browser for nothing. While the room's socket is down nothing is tried, since every call would be refused:
  // the room's welcome brings it back (`restart(true)`). While it is live a try that fails is made again after
  // RECOVER_WAIT_MS, RECOVER_TRIES in a row at most, counted afresh from each welcome. How a speaker lands follows how
  // long it took: within RETURN_MS of the loss as they were, the microphone open if it was open; later, muted; and with
  // the microphone given up after MIC_HOLD_MS (or one the browser will not hand back), a returning listener, whose
  // Unmute opens it (`stats.returning`). `stats.reconnecting` says so meanwhile. Leave voice and `stop` end it.
  let recover = null, recoverTimer = 0, micHoldTimer = 0;
  const endRecovery = () => {
    window.clearTimeout(recoverTimer); window.clearTimeout(micHoldTimer);
    recoverTimer = micHoldTimer = 0; recover = null; stats.reconnecting = false;
  };
  // The held microphone is let go: the visitor comes back hearing, and opens it again themselves.
  const unhold = () => {
    micHoldTimer = 0;
    if (!recover || stats.publishing || stats.joining) return;
    recover.wanted = false; recover.returning = true;
    micGeneration++; microphoneWanted = stats.micWanted = false;
    if (mic) for (const track of mic.getTracks()) track.stop();
    mic = null; stats.deviceId = ""; dropFilter(); stats.micLevel = 0;
    dropMeter();
    emit();
  };
  // Every try has failed: out of voice, saying so, and back as a returning listener if the room still lets them in.
  const giveUp = (token) => {
    const wanted = recover.wanted;
    endRecovery();
    if (wanted) dropMic();
    teardown();
    stats.error = "voice connection unavailable";
    cleanup = api("leave", null, token).catch(() => {});
    emit();
    resume();
  };
  const attempt = async (token) => {
    const r = recover;
    const speaker = r.wanted;
    if (speaker) {
      microphoneWanted = stats.micWanted = true;
      stats.muted = r.muted || Date.now() - r.at > RETURN_MS;
      await enable(true, true);
    } else {
      if (r.returning) { stats.returning = stats.muted = true; BL.net.setMuted(true); }
      await listen();
    }
    if (token !== lifecycle || recover !== r) return;
    if (stats.enabled && (!r.wanted || stats.publishing)) { endRecovery(); emit(); return; }
    // The microphone itself is the trouble (taken away, or no longer allowed): back hearing, as a returning listener.
    if (speaker && !r.wanted) { r.returning = true; stats.micError = ""; }
    else if (++r.tries >= RECOVER_TRIES) { giveUp(token); return; }
    stats.reconnecting = true; emit();
    recoverTimer = window.setTimeout(async () => {
      recoverTimer = 0;
      // Without the room nothing can be asked: its welcome starts this again.
      if (token !== lifecycle || recover !== r || BL.net.state.room !== "live") return;
      cleanup = api("leave", null, token).catch(() => {});
      await cleanup;
      if (token === lifecycle && recover === r) attempt(token);
    }, RECOVER_WAIT_MS[Math.min(r.tries, RECOVER_WAIT_MS.length) - 1] || 0);
  };
  // `welcomed`: the room has just let this page in, which puts a visitor out of voice back in if they were.
  const restart = async (welcomed = false, preparedRelay = null) => {
    const why = dropWhy;
    dropWhy = "";
    // The account began speaking from Ooga Chat while this page was away: that voice stands, and this page's waits for
    // the visitor's word (voice-handoff.js), as a page out of voice does.
    if (welcomed && BL.net.state.voiceElsewhere && (stats.enabled || recover)) { stop(); elsewhere(); stats.yielded++; emit(); return; }
    // A join or a listen under way is in voice too, once it may have asked the room for anything (a join captures the
    // microphone before its first call): its sessions may be the old connection's, which a new room record no longer
    // holds, so it goes on through the recovery rather than finishing as a publication nobody can pull.
    const underway = stats.joining && (!microphoneWanted || !!mic);
    if (!stats.enabled && !recover && !underway) {
      // An overheard session that dropped, or belonged to the connection before this one, is opened afresh.
      if (passive || passiveOpening) { lifecycle++; abortRequests(); teardown(); passiveOpening = false; emit(); }
      if (welcomed) resume();
      overhear();
      return;
    }
    // A welcome during a recovery is the same loss: what was kept at its start stands, and the tries start afresh.
    if (!recover) recover = { wanted: microphoneWanted, muted: stats.muted, returning: false, at: Date.now(), tries: 0 };
    else if (welcomed) recover.tries = 0;
    const r = recover;
    window.clearTimeout(recoverTimer); recoverTimer = 0;
    const token = ++lifecycle; micGeneration++; abortRequests();
    teardown(); stats.joining = false; stats.reconnecting = true;
    if (!micHoldTimer && r.wanted) micHoldTimer = window.setTimeout(unhold, MIC_HOLD_MS);
    if (preparedRelay) {
      relayConfig = preparedRelay.config; relayRequest = Promise.resolve(relayConfig);
      relayProbe = { token, sample: preparedRelay.sample }; scheduleRelay(token, preparedRelay.ttl);
    }
    emit();
    // The room's socket is down, and its sessions went with it: nothing to ask until its welcome comes here again.
    if (BL.net.state.room !== "live") return;
    // A new socket's room record holds no session of this page's; any other restart lets go of them first.
    if (!welcomed) {
      cleanup = api("leave", why ? { why } : null, token).catch(() => {});
      await cleanup;
      if (token !== lifecycle || recover !== r) return;
    }
    await attempt(token);
  };

  // The room held this page's record over a lost socket and handed it back (net.js `resume`): its sessions are still the
  // room's and every listener still pulls this microphone. Voice whose connections all stayed up stays as it is, the
  // room's next list applied as any other; anything else comes back as after any welcome.
  const resumed = () => {
    const still = (pc) => !pc || pc.connectionState === "connected";
    if (up() && !recover && !stats.joining && !passiveOpening && !BL.net.state.voiceElsewhere && subPc && still(subPc) && still(pubPc)) return;
    restart(true);
  };

  // Whom the room wants heard, and each one's publication count (`gens`; none from an older room).
  const setPeers = (ids, gens = null, listeners = null) => {
    syncPreferences();
    desired = ids.slice();
    // Linked partners in Ooga Chat add to the room's own players, up to its 64 links, so the bound is the two together.
    listenerCount = Number.isSafeInteger(listeners) && listeners >= 0 && listeners <= LISTENERS_MAX ? listeners : null;
    wantedGen.clear();
    for (let i = 0; i < ids.length; i++) wantedGen.set(ids[i], gens ? gens[i] : 0);
    for (const [id, s] of subs) hear(s, heard(id));
    const was = stats.alone;
    gate();
    if (stats.alone !== was) emit();
    schedule();
  };

  // A failed change is tried once more after RETRY_MS on a fresh receive session (the SFU can call a new
  // one disconnected) before the button says voice is unavailable; the room's next change tries again.
  let retried = false, retryTimer = 0;
  const schedule = () => {
    const token = lifecycle;
    queue = queue.then(() => { current(token); return apply(token); }).then(() => {
      if (token !== lifecycle) return;
      retried = false;
      if (!stats.error || stats.blocked) return;
      stats.error = ""; emit();
    }, () => {
      if (token !== lifecycle || !up()) return;
      if (!retried) {
        retried = true;
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          if (token !== lifecycle || !up()) return;
          queue = queue.then(() => openReceiver(token, passive)).catch(() => {});
          schedule();
        }, RETRY_MS);
        return;
      }
      // An overheard conversation that can't be reached says nothing: the visitor asked for no voice.
      if (!passive) { stats.error = "voice unavailable"; emit(); }
      // Whoever is still wanted goes on being tried, slowly, rather than waiting on the room's next change.
      window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => { if (token === lifecycle && up()) schedule(); }, SLOW_RETRY_MS);
    });
  };

  // Close whom the room no longer wants heard, and anyone whose microphone was published again; pull whom it
  // newly wants; renegotiate when the SFU asks. A wanted voice the pull did not deliver fails the change, so
  // it is retried rather than left silent.
  const apply = async (token) => {
    current(token);
    if (!up()) return;
    // A retry that could not open a new receive session leaves none, and nothing else would notice: open one or fail the change.
    if (!subPc) { await openReceiver(token, passive); current(token); }
    const pc = subPc;
    const valid = () => { current(token); if (pc !== subPc) throw new Error("receiver replaced"); };
    const want = new Set(desired);
    const mids = [];
    for (const [id, s] of subs) {
      if (want.has(id) && s.gen === wantedGen.get(id)) continue;
      silence(s);
      const tx = pc.getTransceivers().find((t) => t.mid === s.mid);
      try {
        if (tx) tx.stop();
      } catch {
        // Already stopped.
      }
      mids.push(s.mid);
      subs.delete(id);
    }
    if (mids.length) { await api("close", { mids }, token); valid(); }
    const add = desired.filter((id) => !subs.has(id));
    if (add.length) {
      stats.receiveState = pc.connectionState === "connected" ? "connected" : "connecting"; emit();
      const generations = new Map(add.map(id => [id, wantedGen.get(id)]));
      const res = await api("pull", { ids: add }, token); valid();
      for (const t of res.tracks) {
        if (t.errorCode || t.id === null) continue;
        const el = new Audio(), sub = { id: t.id, mid: t.mid, el, meter: null, gain: null, limiter: null, on: false, blocked: false, gen: generations.get(t.id), near: nearness(t.id), inRange: withinRange(t.id) };
        setLevel(sub);
        el.autoplay = true;
        el.muted = true;
        hear(sub, heard(t.id) && generations.get(t.id) === wantedGen.get(t.id));
        subs.set(t.id, sub);
      }
      if (res.requiresImmediateRenegotiation && res.sessionDescription) {
        await pc.setRemoteDescription(res.sessionDescription); valid();
        const answer = await pc.createAnswer(); valid();
        await pc.setLocalDescription(answer); valid();
        await gathered(pc, relayConfig !== ICE); valid();
        await api("renegotiate", { sdp: pc.localDescription.sdp }, token); valid();
      }
      // Against the list as it stands now: someone who left while this pull was out is no failure, and must not cost the listener every other voice.
      for (const id of add) if (!subs.has(id) && desired.includes(id)) throw new Error("voice pull incomplete");
    }
    if (!subs.size && pc.connectionState === "new") stats.receiveState = "idle";
    if (stats.peers !== subs.size) {
      stats.peers = subs.size;
      emit();
    }
    countHearing();
  };

  // How many remote voices have media arriving: pulled is not heard until the track lands.
  const countHearing = () => {
    let n = 0;
    for (const s of subs.values()) if (s.el.srcObject) n++;
    if (n === stats.hearing) return;
    stats.hearing = n;
    emit();
  };

  // Whether a voice this page receives is speaking now; false for anyone not received.
  const speaking = (id) => {
    const s = subs.get(id);
    return !!(s && s.meter && s.meter.speaking);
  };
  // Its shown level, 0 to 1 (native-icons.js `shapeLevel`), and the visitor's own while they speak.
  const level = (id) => { const s = subs.get(id); return s && s.meter ? s.meter.level : 0; };
  const ownLevel = () => micMeter && stats.speaking ? micMeter.level : 0;
  const subscribeLevels = (fn) => { levelSubs.add(fn); return () => levelSubs.delete(fn); };

  // Preferences are available before joining voice: no context, microphone or network operation is needed.
  const setPreference = (player, muted, volume) => {
    syncPreferences();
    const id = playerId(player);
    if (!preferenceOwner || !id || id === preferenceOwner) return;
    const previous = preferences.get(id), nextMuted = muted ?? previous?.muted ?? false, nextVolume = volume ?? previous?.volume ?? 1;
    if (nextMuted === (previous?.muted ?? false) && nextVolume === (previous?.volume ?? 1)) return;
    if (!nextMuted && nextVolume === 1) preferences.delete(id);
    else {
      if (!previous && preferences.size >= PREF_MAX) return;
      preferences.set(id, { muted: nextMuted, volume: nextVolume });
    }
    savePreferences();
    const sub = subs.get(id);
    if (sub) { hear(sub, heard(id)); setLevel(sub); }
    emit();
  };
  const muteLocal = (player, on) => setPreference(player, !!on, null);
  const mutedLocally = (player) => { syncPreferences(); return !!preferences.get(playerId(player))?.muted; };
  const setVolume = (player, value) => {
    const volume = Number(value);
    if (Number.isFinite(volume)) setPreference(player, null, Math.max(0, Math.min(VOLUME_MAX, volume)));
  };
  const volumeOf = (player) => { syncPreferences(); return localVolume(playerId(player)); };
  const mutedByDuel = (player) => stats.muteDuels && duels.muted(playerId(player), preferenceOwner);
  const refreshDuels = () => {
    for (const [id, s] of subs) hear(s, heard(id));
    emit();
  };
  const duel = (msg) => { if (duels.apply(msg)) refreshDuels(); };
  const setMuteDuels = (on) => {
    syncPreferences();
    if (!preferenceOwner || stats.muteDuels === !!on) return;
    stats.muteDuels = !!on;
    try { localStorage.setItem(PREF_KEY + preferenceOwner + ".duels", String(stats.muteDuels)); } catch { /* This visit only. */ }
    refreshDuels();
  };

  const subscribe = (fn) => {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  };

  const unsubscribeAccount = BL.net.subscribe(() => { elsewhere(); syncPreferences(); });
  syncPreferences();

  const dispose = () => {
    unsubscribeAccount();
    duels.clear();
    stop();
    subscribers.clear();
  };

  // For the feed panel and debugging: whom the room wants heard, whom this page pulled, both connections, where voices play
  // and the context's state.
  const inspect = () => ({ desired: desired.slice(), pulled: [...subs.keys()], publish: pubPc ? pubPc.connectionState : "none", receive: subPc ? subPc.connectionState : "none",
    playback: GAIN_PLAY ? "gain" : "element", context: audio ? audio.state : "none", relay: relayConfig !== ICE, bare,
    relayRenewals: relayRenewals.map(sample => ({ ...sample })) });

  BL.voice = { overhearTable, support, probe, ICE_BLOCKED, warnLeaving, hangUp, preflight, cancelPreflight, devices, selectDevice, microphone, setReceiveLevel, setPlayersLevel, enable, listen, dropMic, setMuted, toggle, leave, restart, resumed, stop, setPeers, setOutdoor, subscribe, dispose, inspect, speaking, level, ownLevel, subscribeLevels, inEarshot, muteLocal, mutedLocally, setVolume, volumeOf, VOLUME_MAX, duel, setMuteDuels, mutedByDuel, setRadius, setRail, setKeyFilter, falloff, fades: ELEMENT_VOLUME || GAIN_PLAY, RADIUS_MIN, RADIUS_MAX, stats };
})();
