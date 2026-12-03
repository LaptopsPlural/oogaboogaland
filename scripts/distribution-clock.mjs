// The hidden page's clock (src/js/hidden-clock-worker.js, director.js) as a same-origin file named by its content, the
// only way the content policy lets a worker load. Without it (the portable page, the source tree) the page's own timer
// stands in.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export const writeHiddenClock = (root, out) => {
  const source = readFileSync(join(root, "src/js/hidden-clock-worker.js"), "utf8");
  const name = `hidden-clock-${createHash("sha256").update(source).digest("hex").slice(0, 16)}.js`;
  mkdirSync(join(out, "js"), { recursive: true }); writeFileSync(join(out, "js", name), source);
  return { url: `/js/${name}` };
};
