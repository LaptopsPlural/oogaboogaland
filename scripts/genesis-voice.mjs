// Record the Genesis Museum shows' read-aloud clips: every caption of every show (src/js/timechain-genesis-shows*.js)
// said by Kokoro-82M's two voices and written as MP3 (mono, 24 kHz, 40 kbps) to
// src/media/genesis-voice/<voice>/<show>-<hash>.mp3. An authoring tool, never part of a build: the game gains no
// dependency. The model's runner and the MP3 encoder are installed somewhere outside this repository and found by
// the folder passed in:
//   mkdir ~/genesis-voice-tools && cd ~/genesis-voice-tools && npm install kokoro-js@1.2.1 @breezystack/lamejs@1.2.7
//   node scripts/genesis-voice.mjs --tools ~/genesis-voice-tools            (or GENESIS_VOICE_TOOLS=<folder>)
// The first run downloads the model (onnx-community/Kokoro-82M-v1.0-ONNX, 8-bit, about 90 MB) into that folder.
// A clip already there is kept (its name is the hash of its caption, so a changed caption is a new clip) and a clip
// no caption names any more is deleted; with nothing to say the tools are not needed.
//   --voice george|heart   one voice alone        --only <show>   one show alone (nothing deleted)
//   --force                say them again         --list          write what would be said, and stop
//   --out <folder>         write there instead of src/media/genesis-voice
// `npm run test:unit` (the `genesis voice` check) then says whether every caption has its clip in each voice.
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { spoken } from "./genesis-voice-speech.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const VOICES = { george: "bm_george", heart: "af_heart" };
// 40 kbps, not less: under it lamejs resamples 24 kHz to 22.05 kHz, and its resampler leaves the line all but silent
// (every clip made at 32 kbps decoded to a peak of a few steps in 32767). A clip whose frames are not at `RATE` is refused.
const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX", RATE = 24000, KBPS = 40;
// Silence under `floor` is cut from both ends, `lead` and `tail` seconds kept, the tail faded over `fade`.
const TRIM = { floor: 0.012, lead: 0.03, tail: 0.12, fade: 0.03 };
// Every line is brought to the same loudest sample, `PEAK` of full scale (-3 dBFS), before it is encoded.
const PEAK = 0.708;
const FILES = ["timechain-genesis-shows.js", "timechain-genesis-shows-keys.js", "timechain-genesis-shows-cash.js", "timechain-genesis-shows-chain.js"];
const USAGE = "usage: node scripts/genesis-voice.mjs --tools <folder with kokoro-js and @breezystack/lamejs installed> [--voice george|heart] [--only <show>] [--force] [--list] [--out <folder>]";

const fail = (message) => { console.error(message); process.exit(1); };
const args = process.argv.slice(2), VALUED = ["--tools", "--voice", "--only", "--out"], FLAGS = ["--force", "--list"];
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] || ""; };
for (let i = 0; i < args.length; i++) {
  if (VALUED.includes(args[i])) { if (!args[++i]) fail(`${args[i - 1]} needs a value\n${USAGE}`); }
  else if (!FLAGS.includes(args[i])) fail(`Unknown argument "${args[i]}"\n${USAGE}`);
}

// The shows' captions, the engine's `said` clean-up and its clip names, read from the game's own sources (which
// only build their tables until a show is played, so stand-ins for the page are enough).
const captions = () => {
  const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : any), apply: () => any });
  const BL = { scene: any, models: any, math: any }, context = { window: { BL }, location: { pathname: "/", protocol: "https:" } };
  for (const file of FILES) runInNewContext(readFileSync(join(root, "src/js", file), "utf8"), context, { filename: file });
  const { SHOWS, VOICE, clipOf, said } = BL.timechainGenesisShows, lines = [];
  if (VOICE.voices.join() !== Object.keys(VOICES).join()) fail(`The engine's voices (${VOICE.voices}) are not this script's (${Object.keys(VOICES)})`);
  for (const [show, script] of Object.entries(SHOWS)) for (const [, text] of script.captions) lines.push({ show, text, say: spoken(text, said), name: clipOf("v", show, text).split("/v/")[1] });
  return { shows: SHOWS, lines };
};
const { shows, lines } = captions();
const only = opt("--only"), force = args.includes("--force"), voices = opt("--voice") ? [opt("--voice")] : Object.keys(VOICES);
for (const voice of voices) if (!VOICES[voice]) fail(`No voice "${voice}": ${Object.keys(VOICES).join(" or ")}`);
if (only && !Object.hasOwn(shows, only)) fail(`No show "${only}": ${Object.keys(shows).join(", ")}`);
if (args.includes("--list")) { for (const l of lines) if (!only || l.show === only) console.log(`${l.name}\t${l.say}`); process.exit(0); }

const out = opt("--out") ? resolve(opt("--out")) : join(root, "src/media/genesis-voice");
const todo = [];
for (const voice of voices) for (const l of lines) if ((!only || l.show === only) && (force || !existsSync(join(out, voice, l.name)))) todo.push({ voice, ...l });

// The tools, from outside the repository: a package's own entry for `import`, read from its package.json.
const entry = (folder, name) => {
  const at = join(folder, "node_modules", name), file = join(at, "package.json");
  if (!existsSync(file)) fail(`${name} is not installed in ${folder}. There: npm install kokoro-js@1.2.1 @breezystack/lamejs@1.2.7`);
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  let e = pkg.exports && (pkg.exports["."] || pkg.exports) || pkg.module || pkg.main;
  while (e && typeof e === "object") e = e.node || e.import || e.default;
  if (typeof e !== "string") fail(`${name} in ${folder} names no entry to import`);
  return pathToFileURL(join(at, e)).href;
};
let say = null;
if (todo.length) {
  const tools = opt("--tools") || process.env.GENESIS_VOICE_TOOLS;
  if (!tools) fail(`${todo.length} clips to record, and no tools: pass --tools <folder> or set GENESIS_VOICE_TOOLS to a folder outside this repository where kokoro-js and @breezystack/lamejs are installed (npm install kokoro-js@1.2.1 @breezystack/lamejs@1.2.7).\n${USAGE}`);
  const folder = resolve(tools);
  if (!existsSync(folder)) fail(`No tools folder ${folder}`);
  if (`${folder}/`.startsWith(root)) fail(`Install the tools outside this repository (${folder} is inside it): the game takes no dependency`);
  const { KokoroTTS } = await import(entry(folder, "kokoro-js")), { Mp3Encoder } = await import(entry(folder, "@breezystack/lamejs"));
  const tts = await KokoroTTS.from_pretrained(MODEL, { dtype: "q8", device: "cpu" });
  const trim = (pcm) => {
    let a = 0, b = pcm.length - 1;
    while (a < b && Math.abs(pcm[a]) < TRIM.floor) a++;
    while (b > a && Math.abs(pcm[b]) < TRIM.floor) b--;
    a = Math.max(0, a - Math.round(TRIM.lead * RATE)); b = Math.min(pcm.length - 1, b + Math.round(TRIM.tail * RATE));
    const cut = pcm.slice(a, b + 1), fade = Math.min(cut.length, Math.round(TRIM.fade * RATE));
    for (let i = 0; i < fade; i++) cut[cut.length - 1 - i] *= i / fade;
    return cut;
  };
  const mp3 = (pcm) => {
    let top = 0;
    for (let i = 0; i < pcm.length; i++) top = Math.max(top, Math.abs(pcm[i]));
    if (top < 0.01) fail(`Kokoro said a line all but silently (peak ${top})`);
    const ints = new Int16Array(pcm.length), gain = PEAK / top * 32767;
    for (let i = 0; i < pcm.length; i++) ints[i] = Math.max(-32768, Math.min(32767, Math.round(pcm[i] * gain)));
    const encoder = new Mp3Encoder(1, RATE, KBPS), parts = [];
    for (let i = 0; i < ints.length; i += 1152) { const part = encoder.encodeBuffer(ints.subarray(i, i + 1152)); if (part.length) parts.push(Buffer.from(part)); }
    const last = encoder.flush();
    if (last.length) parts.push(Buffer.from(last));
    const data = Buffer.concat(parts);
    // MPEG-2 Layer III's sampling rates: 22.05, 24 and 16 kHz.
    if (data[0] !== 0xff || (data[1] & 0xfe) !== 0xf2 || [22050, 24000, 16000][(data[2] >> 2) & 3] !== RATE) fail(`The encoder wrote frames that are not MPEG-2 Layer III at ${RATE} Hz`);
    return data;
  };
  say = async (text, voice) => {
    const audio = await tts.generate(text, { voice: VOICES[voice] });
    if (audio.sampling_rate !== RATE) fail(`Kokoro spoke at ${audio.sampling_rate} Hz, not ${RATE}`);
    const pcm = trim(audio.audio);
    return { data: mp3(pcm), seconds: pcm.length / RATE };
  };
}
for (const voice of voices) {
  const folder = join(out, voice);
  mkdirSync(folder, { recursive: true });
  let made = 0, bytes = 0, seconds = 0;
  for (const l of todo) {
    if (l.voice !== voice) continue;
    const clip = await say(l.say, voice);
    writeFileSync(join(folder, l.name), clip.data);
    made++; bytes += clip.data.length; seconds += clip.seconds;
    console.log(`${voice}\t${l.name}\t${clip.seconds.toFixed(2)}\t${clip.data.length}\t${l.say}`);
  }
  let removed = 0;
  if (!only) { const want = new Set(lines.map((l) => l.name)); for (const file of readdirSync(folder)) if (file.endsWith(".mp3") && !want.has(file)) { unlinkSync(join(folder, file)); removed++; console.log(`${voice}\tremoved ${file}`); } }
  console.error(`${voice}: ${made} said (${seconds.toFixed(0)} s, ${(bytes / 1024).toFixed(0)} KB), ${lines.filter((l) => !only || l.show === only).length - made} kept, ${removed} removed`);
}
