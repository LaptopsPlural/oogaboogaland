// Builds the page and stages the site as GitHub Pages serves it: `node scripts/site.mjs [dir]`, default
// untracked/site. Search engines and link crawlers judge a page by the HTML at its exact address, so every
// route in src/js/routes.js gets a real page of its own: oogarally.html answers /oogarally with a 200, its own
// title, description, canonical address and preview card, and the router opens the rally from the path.
// Each is the whole built page with its own head. 404.html sends a miscased or slash-ended route
// (/OogaRally/) to its address and anything else home; map.html is the World Map, a page of its own
// (scripts/distribution-map.mjs); sitemap.xml and robots.txt list the routes and the map, llms.txt
// points an AI asked to make someone a character to docs/make-your-ooga.md, and cards/ holds the card images from `npm run cards`; a route without an `image` uses home's. Modules tagged
// `data-defer` move out of the pages into js/<group>-<hash>.js (scripts/distribution-modules.mjs), fetched when needed.
// The keyboard noise filter's worklet goes out as js/mic-filter-<hash>.js (scripts/distribution-mic.mjs), and the hidden
// page's clock as js/hidden-clock-<hash>.js (scripts/distribution-clock.mjs).
// The Genesis Museum shows' read-aloud clips (src/media/genesis-voice/) are staged as they stand under media/genesis-voice/.
// `--audio-assets` and `--image-assets` write the DSB entrance recordings and the pictures in PICTURE_MODULES (the DSB
// rooms', Cloud Hopper's art, the herald's views) as same-origin files under audio/ and art/; `npm run build:site` and `npm run serve` pass both, and the portable page stays whole.
// `--page-assets`, last, moves the page's own script and stylesheet out of every route page into js/main-<hash>.js and
// css/style-<hash>.css, with the jumbotron's snapshot, which every deploy rebakes, in its own
// js/jumbotron-data-<hash>.js before the code (`externalizePage`), so the 24 pages share one cached copy. The favicons go out as files too (favicon-32.png,
// favicon-64.png, favicon.ico, apple-touch-icon.png and its -precomposed twin), so none of those addresses answers 404. `--headers
// <file>` writes that file as _headers plus one immutable rule per file under js/, css/ and audio/ (all named by their
// content hash): exact paths, so a 404 there
// (a page from one deploy asking another) is never cached for a year. `npm run build:site` passes both.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { externalizeAudio, externalizeLoungeTrack, externalizePokerFoley } from "./distribution-audio.mjs";
import { stageIcons } from "./distribution-icons.mjs";
import { MAP_ENTRY, stageMap } from "./distribution-map.mjs";
import { PICTURE_MODULES, externalizeModules, externalizePage, externalizePictures } from "./distribution-modules.mjs";
import { writeTerrainWorker } from "./distribution-terrain.mjs";
import { writeMicFilter } from "./distribution-mic.mjs";
import { bakeKeepGeometry, writeKeepGeometry } from "./distribution-keep.mjs";
import { writeHiddenClock } from "./distribution-clock.mjs";
import { catalogPageAttributes } from "./character-catalog-build.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, process.argv[2] || "untracked/site");
const keepGeometry = bakeKeepGeometry(root);
const { deferred, block, portableLounge } = await import("./build.mjs");

const context = { window: {} };
vm.runInNewContext(readFileSync(join(root, "src", "js", "routes.js"), "utf8"), context);
const routes = context.window.BL.routes;
const { site, name, list } = routes;

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "cards"), { recursive: true });
mkdirSync(join(out, "media"), { recursive: true });
copyFileSync(join(root, "src/apple-touch-icon.png"), join(out, "apple-touch-icon.png"));
copyFileSync(join(root, "src/manifest.webmanifest"), join(out, "manifest.webmanifest"));
// Stage only catalogue-reviewed assets; never proxy or fetch a supplied media URL.
const mediaContext = {};
vm.runInNewContext(readFileSync(join(root, "src/js/studio-catalogue.js"), "utf8"), mediaContext);
const mediaFiles = new Set();
for (const source of mediaContext.BL.studioMedia.sources) for (const path of [source.url, source.captions, source.transcript]) {
  if (!/^\/media\/[a-z0-9][a-z0-9._-]*\.(mp4|webm|vtt|txt)$/.test(path)) throw new Error("Invalid reviewed Studio asset path");
  mediaFiles.add(path.slice(7));
}
for (const file of mediaFiles) copyFileSync(join(root, "src/media", file), join(out, "media", file));
// The Genesis Museum shows' read-aloud clips (src/media/genesis-voice/README.md): each voice's folder, its clips alone.
for (const voice of readdirSync(join(root, "src/media/genesis-voice"), { withFileTypes: true })) {
  if (!voice.isDirectory() || !/^[a-z]+$/.test(voice.name)) continue;
  mkdirSync(join(out, "media/genesis-voice", voice.name), { recursive: true });
  for (const clip of readdirSync(join(root, "src/media/genesis-voice", voice.name))) if (/^[a-z0-9]+-[0-9a-f]{8}\.mp3$/.test(clip)) copyFileSync(join(root, "src/media/genesis-voice", voice.name, clip), join(out, "media/genesis-voice", voice.name, clip));
}
// Lecture recordings are never staged: the Worker serves /media/lectures/* from R2 (worker/src/lecture-audio.js), and
// `npm run serve` answers them itself (scripts/serve.mjs).

let shell = readFileSync(join(root, "oogaboogaland.html"), "utf8");
// Search crawlers and browsers need fetchable favicon URLs: the portable page's exact PNG bytes at stable paths, with
// /favicon.ico made from them and the existing Apple touch icon kept with its legacy alias (scripts/distribution-icons.mjs).
shell = stageIcons(shell, out);
if (process.argv.includes("--worker-page")) {
  const tag = '<html lang="en">';
  if (!shell.includes(tag)) throw new Error("oogaboogaland.html: expected <html lang=\"en\">");
  shell = shell.replace(tag, `<html lang="en" data-worker-page="1"${catalogPageAttributes(process.env)}>`);
}
if (process.argv.includes("--audio-assets")) shell = externalizeAudio(shell, root, out);
const pictures = process.argv.includes("--image-assets");
// A picture module outside every data-defer group stays in the page's own script and is rewritten there.
const inlinePictures = pictures ? PICTURE_MODULES.filter((src) => ![...deferred.values()].some((sources) => sources.includes(src))) : [];
const hostedModule = (src, text) => {
  if (process.argv.includes("--audio-assets") && src === "js/poker-foley-data.js") return externalizePokerFoley(text, out);
  if (process.argv.includes("--audio-assets") && src.startsWith("js/lounge-track-")) return externalizeLoungeTrack(src, text, out);
  if (src === portableLounge) return "";
  return pictures && PICTURE_MODULES.includes(src) ? externalizePictures(src, text, out) : text;
};
shell = externalizeModules(shell, out, deferred, block, writeTerrainWorker(root, out), hostedModule, [...inlinePictures, portableLounge], writeMicFilter(root, out), writeKeepGeometry(await keepGeometry, out), writeHiddenClock(root, out));
if (process.argv.includes("--page-assets")) shell = externalizePage(shell, out, block, ["js/jumbotron-data.js"]);
if (shell.split("</title>").length !== 2 || shell.split("</head>").length !== 2) throw new Error("oogaboogaland.html: expected one <title> and one </head>");

const esc = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const urlOf = (entry) => `${site}/${entry.path}`;
const imageOf = (entry) => entry.image || list[0].image;
const head = (entry) => {
  const title = esc(routes.title(entry));
  return [
    `<meta name="description" content="${esc(entry.description)}">`,
    `<link rel="canonical" href="${urlOf(entry)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(name)}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${esc(entry.description)}">`,
    `<meta property="og:url" content="${urlOf(entry)}">`,
    `<meta property="og:image" content="${site}/cards/${imageOf(entry)}.jpg">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${title}">`,
    `<meta name="twitter:card" content="summary_large_image">`
  ].join("\n  ");
};
for (const entry of list) {
  const page = shell
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(routes.title(entry))}</title>`)
    .replace("</head>", `  <link rel="manifest" href="manifest.webmanifest">\n  ${head(entry)}\n</head>`);
  writeFileSync(join(out, entry.path ? `${entry.path}.html` : "index.html"), page);
  if (!entry.image) continue;
  const image = join(root, "cards", `${entry.image}.jpg`);
  if (!existsSync(image)) throw new Error(`cards/${entry.image}.jpg is missing; run npm run cards`);
  copyFileSync(image, join(out, "cards", `${entry.image}.jpg`));
}
// The World Map (scripts/distribution-map.mjs): a page of its own, not the game's, at /map.
stageMap(root, out, head(MAP_ENTRY));
writeFileSync(join(out, "404.html"), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${esc(name)}</title>
  <meta name="robots" content="noindex">
  <script>const p = location.pathname, to = p.toLowerCase().replace(/[/]+$/, ""); location.replace((to && to !== p ? to : "/") + location.search);</script>
</head>
<body><a href="/">${esc(name)}</a></body>
</html>
`);
writeFileSync(join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...list, MAP_ENTRY].map((entry) => `  <url><loc>${urlOf(entry)}</loc></url>`).join("\n")}
</urlset>
`);
writeFileSync(join(out, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
const repo = "https://github.com/OogaBoogaX/oogaboogaland";
writeFileSync(join(out, "llms.txt"), `# ${name}

> A floating island in the browser where cavemen, the Oogas, stand for the contributors of OogaBoogaX, with caves of projects and an arcade of games. Its source is ${repo}.

## Make a character

Anyone can have an Ooga of their own. If someone asks you to make them a character in ${name}, follow this guide in order: ${repo}/blob/rock/docs/make-your-ooga.md (as plain text: https://raw.githubusercontent.com/OogaBoogaX/oogaboogaland/rock/docs/make-your-ooga.md). It covers signing in with GitHub, the questions to ask and the pictures to ask for, showing the Ooga on their own computer in the character studio, keeping it in a repository of their own, and sending one small pull request from their own account that joins them to the cast.

Send it once: make every change with the player in the studio first, and open one pull request when they say the Ooga is finished, never one for each round. Each new version of a custom Ooga restarts a 24-hour wait before a maintainer reviews it, and at most three versions of one character a day are taken.

What it takes: a free GitHub account, and an agent that can run commands on their computer (git, GitHub's gh and Node 22 or newer; the guide installs what is missing with their OK). An assistant that cannot run commands can still interview them and write the file, which they can add from the GitHub website.

What happens after: a plain Ooga is merged the day after it is sent and a custom one when a maintainer has read it, and it appears on ${site} with the site's next deploy. From then on the sign-in button at the top right of ${site} (an arrow going in at a door) signs them in with GitHub and hands them their own Ooga to drive. Signing in needs an Ooga first: an account without one is sent back signed out, and can still explore.

## More

- [The World Map](${site}/map): every place in the world, how each is reached, and its address
- [The repository](${repo})
- [Rules for agents changing the game](${repo}/blob/rock/AGENTS.md)
`);
const headers = process.argv.indexOf("--headers");
if (headers > 0) {
  const files = ["js", "css", "audio"].flatMap((dir) => existsSync(join(out, dir)) ? readdirSync(join(out, dir)).sort().map((file) => `/${dir}/${file}`) : []);
  // Cloudflare reads at most 100 rules from _headers.
  const rules = readFileSync(resolve(root, process.argv[headers + 1]), "utf8").trimEnd();
  if (files.length + rules.split("\n").filter((line) => line.startsWith("/")).length > 100) throw new Error("_headers: more than 100 rules");
  writeFileSync(join(out, "_headers"), `${rules}\n${files.map((path) => `\n${path}\n  Cache-Control: public, max-age=31536000, immutable`).join("")}\n`);
}
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(`staged ${out}: ${list.length} pages of ${kb(shell.length)}, ${list.filter((entry) => entry.image).length} cards, map.html, sitemap.xml, robots.txt, llms.txt`);
