// Trace the poker cards' ranks and suits into the convex pieces the 3D cards print (poker-cards.js `TRACED`); an
// authoring tool, never part of a build. Usage: node scripts/poker-glyphs.mjs. Needs the suite's Chrome (test/browser.mjs)
// and the host's Times New Roman Bold, the face the rail sets its ranks in (style.css `poker-rank`).
//
// Each shape is drawn large on a canvas, its ink read row by row as runs (each run's ends found to a fraction of a pixel
// where the ink crosses half), and runs that follow one another down a straight edge on both sides gathered into one
// trapezoid: convex pieces that tile the shape, holes and all, with no polygon arithmetic. The suits are the rail's own
// (style.css `--suit`), so the panel and the cards share one spade, heart, diamond and club.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { launch } from "../test/browser.mjs";

const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
// The rail's suits (style.css `--suit`), in a 100 square.
const SUITS = {
  spade: "M50 2C30 28 4 40 4 60c0 16 18 24 34 14-2 10-6 18-12 24h48c-6-6-10-14-12-24 16 10 34 2 34-14 0-20-26-32-46-58z",
  heart: "M50 96C30 78 4 62 4 34 4 16 18 4 32 4c10 0 16 6 18 14 2-8 8-14 18-14 14 0 28 12 28 30 0 28-26 44-46 62z",
  diamond: "M50 2 88 50 50 98 12 50z",
  club: "M50 3a21 21 0 1 0 0.01 0zM24 37a21 21 0 1 0 0.01 0zM76 37a21 21 0 1 0 0.01 0zM50 39a9 9 0 1 0 0.01 0zM45 52c0 22-5 34-15 46h40c-10-12-15-24-15-46z"
};
// Rows a shape is traced at, and how far (px) a run's end may stray from its piece's straight edge.
const ROWS = 96, TOL = 0.45;

const b = await launch({ w: 800, h: 600 });
await b.open("about:blank");
const traced = await b.evaluate(`(() => {
  const ROWS = ${ROWS}, TOL = ${TOL};
  // A shape's runs, row by row: [[l, r], ...] in pixels, ends where the ink crosses half.
  const runsOf = (draw, w, h) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); g.fillStyle = "#000"; draw(g);
    const a = g.getImageData(0, 0, w, h).data, rows = [];
    for (let y = 0; y < h; y++) {
      const runs = []; let open = -1;
      const at = x => x < 0 || x >= w ? 0 : a[(y * w + x) * 4 + 3] / 255;
      for (let x = 0; x <= w; x++) {
        const v = at(x), on = v >= 0.5;
        // (between the centres of pixels x - 1 and x, x - 0.5 and x + 0.5, where the coverage crosses half)
        if (on && open < 0) { const p = at(x - 1); open = x - 0.5 + (0.5 - p) / Math.max(1e-6, v - p); }
        else if (!on && open >= 0) { const p = at(x - 1); runs.push([open, x - 0.5 + (p - 0.5) / Math.max(1e-6, p - v)]); open = -1; }
      }
      rows.push(runs);
    }
    return rows;
  };
  // Runs gathered into trapezoids: a piece goes on down while exactly one run continues it and both its ends stay
  // within TOL of the straight edges through its first rows; each piece [y0, y1, l0, r0, l1, r1] spans rows y0 to y1.
  const piecesOf = rows => {
    const out = []; let live = [];
    const close = p => out.push(p);
    for (let y = 0; y < rows.length; y++) {
      const runs = rows[y], next = [];
      const used = new Array(runs.length).fill(false);
      for (const p of live) {
        const hits = runs.map((r, i) => r[0] < p.r + 1 && r[1] > p.l - 1 ? i : -1).filter(i => i >= 0);
        if (hits.length !== 1) { close(p); continue; }
        const i = hits[0], r = runs[i];
        const owners = live.filter(q => r[0] < q.r + 1 && r[1] > q.l - 1).length;
        if (owners !== 1 || used[i]) { close(p); continue; }
        const n = y - p.y0;
        const ok = n < 2 ? true : Math.abs(p.l0 + (p.l - p.l0) / (n - 1) * n - r[0]) < TOL && Math.abs(p.r0 + (p.r - p.r0) / (n - 1) * n - r[1]) < TOL;
        if (!ok) { close(p); continue; }
        used[i] = true; p.l = r[0]; p.r = r[1]; p.y1 = y; next.push(p);
      }
      runs.forEach((r, i) => { if (!used[i]) next.push({ y0: y, y1: y, l0: r[0], r0: r[1], l: r[0], r: r[1] }); });
      live = next;
    }
    live.forEach(close);
    // Each piece's corners on the row edges: its first and last rows' ends carried out half a row, and on a further
    // OVERLAP rows into the piece under it, so pieces cut from one shape overlap rather than leave a hairline between
    // them (one colour over itself costs the card no print layer).
    const OVERLAP = 2;
    return out.map(p => {
      const n = p.y1 - p.y0, sl = n ? (p.l - p.l0) / n : 0, sr = n ? (p.r - p.r0) / n : 0;
      // Carried on down into the ink under it, as far as OVERLAP rows, its ends held inside each of those rows' run
      // (so it never shows past the shape's edge where the shape turns there).
      let down = 0.5, lo = -Infinity, hi = Infinity;
      for (let k = 1; k <= OVERLAP; k++) {
        const r = (rows[p.y1 + k] || []).find(r => r[0] < p.r && r[1] > p.l);
        if (!r) break;
        lo = Math.max(lo, r[0]); hi = Math.min(hi, r[1]); down = k + 0.5;
      }
      return [p.y0, p.y1 + 0.5 + down, p.l0 - sl / 2, p.r0 - sr / 2, Math.max(p.l + sl * down, Math.min(lo, p.l)), Math.min(p.r + sr * down, Math.max(hi, p.r))];
    });
  };
  const result = { ranks: {}, suits: {} };
  // Ranks: set at a size whose cap height is ROWS rows, measured on H; x from the ink's left, in cap heights.
  const font = s => "700 " + s + "px 'Times New Roman'";
  const probe = document.createElement("canvas").getContext("2d"); probe.font = font(1000);
  const cap = probe.measureText("H").actualBoundingBoxAscent / 1000, size = ROWS / cap;
  for (const rank of ${JSON.stringify(RANKS)}) {
    probe.font = font(size); probe.letterSpacing = rank === "10" ? (-0.06 * size) + "px" : "0px";
    const m = probe.measureText(rank), left = m.actualBoundingBoxLeft, w = Math.ceil(left + m.actualBoundingBoxRight) + 4;
    const below = Math.ceil(m.actualBoundingBoxDescent) + 2, h = ROWS + below + 2;
    const rows = runsOf(g => { g.font = font(size); g.letterSpacing = probe.letterSpacing; g.fillText(rank, left + 2, ROWS + 2); }, w, h);
    const pieces = piecesOf(rows).map(([y0, y1, l0, r0, l1, r1]) => [y0 - 2, y1 - 2, l0 - 2, r0 - 2, l1 - 2, r1 - 2].map(v => Math.round(v / ROWS * 1000) / 1000));
    result.ranks[rank] = { width: Math.round((w - 4) / ROWS * 1000) / 1000, pieces };
  }
  // Suits: their 100 square traced at ROWS rows, in that square's units over 100 (0 to 1).
  for (const [name, d] of Object.entries(${JSON.stringify(SUITS)})) {
    const k = ROWS / 100, rows = runsOf(g => { g.scale(k, k); g.fill(new Path2D(d)); }, ROWS, ROWS);
    result.suits[name] = piecesOf(rows).map(p => p.map(v => Math.round(v / ROWS * 1000) / 1000));
  }
  return result;
})()`);
await b.close?.();

// Into poker-cards.js between its TRACED markers.
const file = fileURLToPath(new URL("../src/js/poker-cards.js", import.meta.url));
const src = readFileSync(file, "utf8"), start = src.indexOf("  // TRACED start"), end = src.indexOf("  // TRACED end");
if (start < 0 || end < 0) throw new Error("poker-cards.js has no TRACED markers");
const body = "  // TRACED start: generated by scripts/poker-glyphs.mjs (Times New Roman Bold ranks, the rail's suits); each piece\n" +
  "  // [y0, y1, l0, r0, l1, r1], a trapezoid from row y0 to y1 with its left and right ends there (ranks in cap heights from\n" +
  "  // the cap line and the ink's left, suits in their square over 0 to 1).\n" +
  "  const TRACED = " + JSON.stringify(traced) + ";\n";
writeFileSync(file, src.slice(0, start) + body + src.slice(end));
const count = o => Object.values(o).reduce((n, v) => n + (Array.isArray(v) ? v.length : v.pieces.length), 0);
console.log("Traced " + RANKS.length + " ranks (" + count(traced.ranks) + " pieces) and 4 suits (" + count(traced.suits) + " pieces)");
process.exit(0);
