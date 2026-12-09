// node scripts/clanker/hats.mjs : fits every hat the game puts on a gorilla (the Arcade staff's four, the Factory's and
// Hangar's hard hat, the Ember Den's December Santa hat) to the new body's head in the suite's Chrome, and writes the
// fits into src/js/clanker-dress.js between HATS-BEGIN and HATS-END, so the game seats them without fitting. Run it after changing a hat or the head; a hat
// the table lacks is still fitted in the game, only slower.
import { readFileSync, writeFileSync } from "node:fs";
import { launch, dispose } from "../../test/browser.mjs";
const ROOT = new URL("../../", import.meta.url).pathname, FILE = ROOT + "src/js/clanker-dress.js";
const b = await launch({ w: 400, h: 300 });
try {
  await b.open(`file://${ROOT}src/index.html?debug=1&nosim=1&pos=0&welcome=0&net=0`);
  for (let i = 0; i < 300; i++) { if (await b.evaluate("!!(window.BL && BL.clankerDress && BL.arcadeModels && BL.factoryModels && BL.clankerModel && BL.pokerHoliday)").catch(() => false)) break; await b.sleep(200); }
  const table = await b.evaluate(`(() => { const D = BL.clankerDress, out = {}, hats = [0, 1, 2, 3].map((i) => BL.arcadeModels.staffHat(i)).concat([BL.factoryModels.hardHat(), BL.pokerHoliday.santaHat()]);
    for (const form of ["ape"]) { const head = D.ref(form).head.geometry; for (const hat of hats) { const f = D.hatFit(head, hat); out[D.print(hat) + "|" + D.print(head)] = [f.s, f.pos[0], f.pos[1], f.pos[2]]; } }
    return out; })()`);
  const src = readFileSync(FILE, "utf8"), body = Object.entries(table).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n");
  const next = src.replace(/(\/\/ HATS-BEGIN\n)[\s\S]*?(\n\s*\/\/ HATS-END)/, `$1  const HATS = {\n${body}\n  };$2`);
  if (next === src) throw new Error("hats.mjs: no HATS-BEGIN/HATS-END block in clanker-dress.js");
  writeFileSync(FILE, next); console.log("baked", Object.keys(table).length, "hat fits");
} finally { await b.close(true); await dispose(); }
