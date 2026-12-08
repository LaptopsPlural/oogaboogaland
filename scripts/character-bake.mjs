// Bakes a character (docs/character-repos.md): builds it from its file in src/characters/ with the game's own models in
// the suite's Chrome, writes what the builder made as plain data (src/js/character-baked.js) and checks it with the same
// validator the island uses. `npm run character:bake -- <handle> [out.json]` writes untracked/character-bake/<handle>.json
// by default. It runs the character's code: use it on your own work. Needs Chrome and a build, as the preview does.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { dispose, launch } from "../test/browser.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// A character file's source as a bake records it (`made.source`): the SHA-256 of its text as the bundle carries it.
export const sourceOf = (text) => createHash("sha256").update(text.trim().replace(/\r\n/g, "\n")).digest("hex");

// The validator alone, as the Worker runs it: no page, no models.
export const checkBaked = (text) => {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(join(root, "src/js/character-baked.js"), "utf8"), context, { filename: "character-baked.js" });
  if (Buffer.byteLength(text) > context.BL.characterBaked.LIMITS.bytes) return "character: too large";
  context.text = text;
  return vm.runInContext("(() => { let data; try { data = JSON.parse(text); } catch { return 'character: not JSON'; } return BL.characterBaked.validate(data); })()", context, { timeout: 5000 });
};

const bakeIn = `(name) => {
  const BL = window.BL, character = BL.characters.get(name);
  if (!character) throw new Error(name + " has no character file");
  if (!character.dress && !character.look) throw new Error(name + " has nothing to bake");
  const traits = { ...BL.contributors.traitsFor(name), baked: undefined }, template = BL.models.caveman(traits).template;
  // The bare heads a shared hat goes on (built with equipmentBare): kept only where they differ from the ordinary ones.
  const bare = character.dress ? BL.models.caveman(traits).bareHead() : null;
  const data = BL.characterBaked.bake(template, bare, character, {});
  // Shown anywhere its code is not (another page, a later edit of the code), its head is measured for hats as anyone's
  // is (character-equipment.js): it must take one.
  BL.models.forgetBaked(name);
  const shown = BL.models.caveman({ ...traits, source: undefined, baked: data }), hats = BL.characterEquipment.supports(shown);
  BL.models.forgetBaked(name);
  return JSON.stringify({ text: JSON.stringify(data), hats });
}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name, target] = process.argv.slice(2);
  if (!name || !/^[A-Za-z0-9-]{1,39}$/.test(name)) { console.error("Name a character: npm run character:bake -- <handle> [out.json]"); process.exit(1); }
  const out = target || join(root, "untracked", "character-bake", name + ".json");
  const b = await launch({ w: 400, h: 300 });
  try {
    await b.open(`file://${join(root, "src", "index.html")}?debug=1&nosim=1&net=0&pos=0&welcome=0&scene=lab&compactGeometry=0`);
    const t0 = Date.now();
    while (!(await b.evaluate("!!(window.__ooga && window.__ooga.scene)").catch(() => false))) {
      if (Date.now() - t0 > 30000) throw new Error("The page did not start. Run npm run build first.");
      await b.sleep(100);
    }
    const { text, hats } = JSON.parse(await b.evaluate(`(${bakeIn})(${JSON.stringify(name)})`));
    const problem = checkBaked(text) || (hats ? null : "no shared hat can be fitted to its head");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, text);
    console.log(`${out}: ${(Buffer.byteLength(text) / 1024).toFixed(0)} KB, ${problem ? "fails: " + problem : "passes the check"}`);
    if (problem) process.exitCode = 1;
  } finally {
    b.close();
    await dispose();
  }
}
