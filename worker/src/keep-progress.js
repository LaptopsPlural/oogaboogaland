// A signed-in player's Valhodl progress (D1 `keep_progress`, migration 0020), so it follows the account to any device.
// `GET /api/keep/progress` answers the record (`{ revision, data }`, revision 0 and no data before the first save);
// `PUT` takes `{ revision, data, w }` and saves it if `revision` is the one stored, else answers 409 with what is stored;
// `w`, the write's id (`<page>.<n>`: the page's own token and its count of writes), is kept with the record, the newest
// for each page (`PAGES_KEPT` pages, none older than `PAGE_KEEP_MS`). A page has one write unanswered at most and
// sends the next only once it is answered, so its newest saved write tells how any write it sends again stands: the
// same id is saved (answered as saved, `again`, never merged twice, however many writes came since), another means it
// never was (the 409 says so, `unsaved`). With none kept for its page, the record's `gone` (the highest revision of
// any entry dropped, kept beside them) decides: a write sent on revision R is saved only as R + 1, so with nothing
// past R dropped it never was (`unsaved`); only otherwise is it unsure, which the page takes as saved, its merge then
// bringing back neither the write's spend nor what it bought (keep-progress.js `merge`).
// Every answer with a record also carries its `summary` (the rules' own: level, rank, ship level and ship rank),
// worked out here from what is stored, so the account's levels and ranks are the server's word, not the page's.
// `data` is `{ p, purse, quests }`: the progress state the page's rules keep (src/js/keep-progress.js, imported here
// unchanged, whose `load` checks it), the land's bananas and weapons, and its quests' steps. A write may gain no more
// than the record's credit (`credit`, a pool refilled by steady play's rate, the rules' `allowance` and `POOL`, and
// spent by each write's gains, so back-to-back writes earn nothing new), and a first write, which brings in what
// this browser had before signing in, no more than `IMPORT`; past either, what it claims is cut back to the bound and
// the record as saved goes back to the page, which takes it.
import "../../src/js/keep-progress.js";
import { allowed, fromSite, getSessionFromRequest, json, readBody } from "./http.js";

const P = globalThis.BL.keepProgress;
const WARES = ["sword", "staff", "wand", "axe"], LEVELLED = ["sword", "axe", "wand", "staff"], LEVEL_MAX = 3, BANANAS_MAX = 1e9;
const IMPORT = { xp: P.TOTAL[5], shipXp: P.SHIP_TOTAL[3], bananas: 500, mastery: 100 };
const QUEST_IDS = /^[a-z]{1,16}$/, STEP = /^[a-z]{1,16}$/;

const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// The purse's save version, as scene-keep.js `PURSE_V`: a purse saved before it held the dagger and four levels, and is
// read with the sword in the dagger's place and its levels on the three (old 3 is gone, old 4 is the new 3).
const PURSE_V = 2, OLD_LEVEL = [0, 1, 2, 2, 3];
const purseNow = (raw) => {
  if (!isObject(raw) || raw.v === PURSE_V) return raw;
  const out = { ...raw, v: PURSE_V };
  if (Array.isArray(raw.owned)) {
    out.owned = raw.owned.map((id) => id === "dagger" ? "sword" : id).filter((id, i, a) => a.indexOf(id) === i);
    if (raw.active === "dagger") out.active = "sword";
  }
  for (const field of ["levels", "use"]) {
    const v = raw[field];
    if (!isObject(v)) continue;
    out[field] = {};
    for (const id of Object.keys(v)) out[field][id] = int(v[id], 1, 4) ? OLD_LEVEL[v[id]] : v[id];
  }
  return out;
};

/** The land's purse as the page keeps it (scene-keep.js `purse`), checked, or null. */
export const purseOf = (saved) => {
  const raw = purseNow(saved);
  if (!isObject(raw) || !int(raw.bananas, 0, BANANAS_MAX) || !Array.isArray(raw.owned) || raw.owned.length > WARES.length) return null;
  const owned = [];
  for (const id of raw.owned) { if (!WARES.includes(id) || owned.includes(id)) return null; owned.push(id); }
  const levels = {}, use = {};
  for (const [field, out, lo] of [["levels", levels, 2], ["use", use, 1]]) {
    const v = raw[field] === undefined ? {} : raw[field];
    if (!isObject(v)) return null;
    for (const id of Object.keys(v)) { if (!LEVELLED.includes(id) || !owned.includes(id) || !int(v[id], lo, LEVEL_MAX)) return null; out[id] = v[id]; }
  }
  const active = raw.active === null || raw.active === undefined ? null : raw.active;
  if (active !== null && !owned.includes(active)) return null;
  return { v: PURSE_V, bananas: raw.bananas, owned, active, levels, use };
};
/** The quests' steps (scene-keep.js `quests`), checked, or null. */
export const questsOf = (raw) => {
  if (!isObject(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length > 32) return null;
  const out = {};
  for (const id of keys) { if (!QUEST_IDS.test(id) || typeof raw[id] !== "string" || !STEP.test(raw[id])) return null; out[id] = raw[id]; }
  return out;
};
/** A whole record's data, checked, or null. */
export const dataOf = (raw) => {
  if (!isObject(raw)) return null;
  const p = P.load(raw.p), purse = purseOf(raw.purse), quests = questsOf(raw.quests);
  return p && purse && quests ? { p, purse, quests } : null;
};

const masteryOf = (p) => Object.values(p.mastery).reduce((a, n) => a + n, 0);
const CREDIT = ["xp", "shipXp", "mastery", "bananas"];
/** The credit a record has left to gain, as stored (`credit`, JSON), or a full pool for one with none. */
export const creditOf = (raw) => {
  let c = null;
  try { c = typeof raw === "string" ? JSON.parse(raw) : null; } catch { c = null; }
  const out = {};
  for (const k of CREDIT) out[k] = c && Number.isFinite(c[k]) ? Math.max(0, Math.min(P.POOL[k], c[k])) : P.POOL[k];
  return out;
};
/** Each page's newest saved write, kept beside the record's credit (`ws`): `[page, write id, revision, saved at]`; and
 *  `gone`, the highest revision of any entry dropped (past `PAGES_KEPT`, older than `PAGE_KEEP_MS`, or of a shape no
 *  longer read). */
const writesOf = (raw) => {
  let c = null;
  try { c = typeof raw === "string" ? JSON.parse(raw) : null; } catch { c = null; }
  const all = c && Array.isArray(c.ws) ? c.ws : [], ok = (e) => Array.isArray(e) && e.length === 4 && typeof e[0] === "string" && typeof e[1] === "string" && Number.isInteger(e[2]) && Number.isFinite(e[3]);
  let gone = c && Number.isInteger(c.gone) && c.gone >= 0 ? c.gone : 0;
  for (const e of all) if (!ok(e) && Array.isArray(e) && Number.isInteger(e[1])) gone = Math.max(gone, e[1]);
  const writes = all.filter(ok);
  for (const e of writes.slice(0, -PAGES_KEPT)) gone = Math.max(gone, e[2]);
  return { writes: writes.slice(-PAGES_KEPT), gone };
};
const WRITE_ID = /^([A-Za-z0-9]{8,32})\.[0-9]{1,9}$/, PAGES_KEPT = 32, PAGE_KEEP_MS = 7 * 86400e3;
/** What the quests in `done` and not in `was` pay (keep-progress.js `QUEST_XP`, `SEA_QUESTS`, `QUEST_BANANAS`); nothing
 *  for a first write (`was` null), which `IMPORT` bounds. */
const questReward = (was, done) => {
  const out = { xp: 0, shipXp: 0, bananas: 0 };
  if (!was || !Array.isArray(done)) return out;
  for (const id of done) if (!was.includes(id) && Object.hasOwn(P.QUEST_XP, id)) {
    out.xp += P.QUEST_XP[id];
    if (P.SEA_QUESTS.includes(id)) out.shipXp += P.QUEST_XP[id];
    out.bananas += P.QUEST_BANANAS[id] || 0;
  }
  return out;
};
/** `next` cut back to what `prev` (null: a first write, bounded by `IMPORT`) could have become: the credit it had left
 * (`credit`) and what play earns over the `seconds` since (`allowance`), together at most a full pool (`POOL`). Answers
 * whether anything was cut, and the credit left after this write's gains. */
export const bound = (prev, next, seconds, credit = null) => {
  const base = prev || { p: P.fresh(), purse: { bananas: 0 } }, earned = P.allowance(seconds), have = credit || P.POOL, A = {};
  for (const k of CREDIT) A[k] = prev ? Math.min(P.POOL[k], have[k] + earned[k]) : IMPORT[k];
  // A quest done since `prev` pays its own reward on top of the pool, once: `done` records it, and the rules refuse to pay
  // a quest twice, so its experience and bananas are credited by the quest rather than by time.
  let cut = false;
  // A quest once done stays done: a write that leaves one out has it put back, so no quest is paid twice by dropping
  // it from one write and claiming it again in the next.
  if (prev) {
    const kept = base.p.done || [], lost = kept.filter((id) => !next.p.done.includes(id));
    if (lost.length) { next.p.done = [...next.p.done, ...lost]; cut = true; }
  }
  const quest = questReward(prev ? base.p.done || [] : null, next.p.done);
  const cap = (now, was, most) => { if (now - was > most) { cut = true; return was + most; } return now; };
  next.p.xp = cap(next.p.xp, base.p.xp, A.xp + quest.xp);
  next.p.shipXp = cap(next.p.shipXp, base.p.shipXp, A.shipXp + quest.shipXp);
  next.purse.bananas = cap(next.purse.bananas, base.purse.bananas, A.bananas + quest.bananas);
  // Mastery past its bound goes back to what was kept.
  if (masteryOf(next.p) - masteryOf(base.p) > A.mastery) { next.p.mastery = { ...base.p.mastery }; cut = true; }
  // What this write gained comes off the credit (bananas spent are no gain); a first write starts with a full pool.
  const gained = { xp: next.p.xp - base.p.xp, shipXp: next.p.shipXp - base.p.shipXp, mastery: masteryOf(next.p) - masteryOf(base.p), bananas: next.purse.bananas - base.purse.bananas }, left = {};
  for (const k of CREDIT) left[k] = prev ? Math.max(0, A[k] - Math.max(0, gained[k] - (quest[k] || 0))) : P.POOL[k];
  return { cut, left };
};

const read = async (db, id) => {
  const row = await db.prepare("SELECT data, revision, updated_at, credit FROM keep_progress WHERE player_id = ?1").bind(id).first();
  if (!row) return null;
  let data = null;
  try { data = dataOf(JSON.parse(row.data)); } catch { data = null; }
  return { data, revision: row.revision, updated: row.updated_at, credit: creditOf(row.credit), ...writesOf(row.credit) };
};

export const createKeepProgressHandler = (session = getSessionFromRequest, now = () => Date.now()) => async (request, env) => {
  if (request.method !== "GET" && request.method !== "PUT") return json({ error: "method not allowed" }, 405, { allow: "GET, PUT" });
  if (!fromSite(request, env.SITE_ORIGIN)) return json({ error: "forbidden" }, 403);
  let found;
  try { found = await session(request, env, true); } catch { return json({ error: "unavailable" }, 503); }
  if (!found) return json({ error: "unauthenticated" }, 401);
  if (!env.DB) return json({ error: "unavailable" }, 503);
  if (!(await allowed(env.KEEP_PROGRESS_LIMITER, `${found.player.id}:${request.method}`))) return json({ error: "limited" }, 429, { "retry-after": "60" });
  const id = found.player.id;
  let stored;
  try { stored = await read(env.DB, id); } catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
  if (request.method === "GET") return json(stored && stored.data ? { revision: stored.revision, data: stored.data, summary: P.summary(stored.data.p) } : { revision: stored ? stored.revision : 0, data: null, summary: null });
  const raw = await readBody(request, 8192);
  if (raw === null) return json({ error: "too large" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "invalid" }, 400); }
  const data = isObject(body) ? dataOf(body.data) : null;
  const write = body.w === undefined ? null : typeof body.w === "string" && WRITE_ID.test(body.w) ? body.w : false;
  if (!data || write === false || !int(body.revision, 0, Number.MAX_SAFE_INTEGER - 1)) return json({ error: "invalid" }, 400);
  const page = write ? write.slice(0, write.indexOf(".")) : null;
  // The same write again (its answer was lost on the way back, and the page sends it once more, as it sent it): it is
  // already saved, at `at`, so the record as it stands is answered (`again`), whatever was saved since, and the page
  // merges onto it only what it played after that write, never the write itself a second time. Its page's newest write
  // being another, or none kept and nothing past the revision it was sent on dropped (`gone`), it was never saved, and a
  // 409 says so (`unsaved`), so the page merges it in once.
  const known = (rec) => {
    const mine = page && rec ? rec.writes.find((e) => e[0] === page) : null;
    if (mine && mine[1] === write && rec.data) return json({ revision: rec.revision, data: rec.data, cut: false, again: true, at: mine[2], summary: P.summary(rec.data.p) });
    const unsaved = !write || !rec || !!mine || rec.gone <= body.revision;
    return json({ error: "stale", revision: rec ? rec.revision : 0, data: rec ? rec.data : null, unsaved }, 409);
  };
  const have = stored ? stored.revision : 0;
  if (body.revision !== have) return known(stored);
  const at = now(), { cut, left } = bound(stored && stored.data, data, stored ? (at - stored.updated) / 1000 : 0, stored ? stored.credit : null), revision = have + 1;
  let gone = stored ? stored.gone : 0;
  const writes = [];
  for (const e of stored ? stored.writes : []) {
    if (e[0] === page) continue;
    if (at - e[3] < PAGE_KEEP_MS) writes.push(e); else gone = Math.max(gone, e[2]);
  }
  if (write) writes.push([page, write, revision, at]);
  for (const e of writes.slice(0, -PAGES_KEPT)) gone = Math.max(gone, e[2]);
  try {
    const result = await env.DB.prepare(`INSERT INTO keep_progress (player_id, data, revision, updated_at, credit) VALUES (?1, ?2, ?3, ?4, ?6)
      ON CONFLICT(player_id) DO UPDATE SET data = excluded.data, revision = excluded.revision, updated_at = excluded.updated_at, credit = excluded.credit
      WHERE keep_progress.revision = ?5`).bind(id, JSON.stringify(data), revision, at, have, JSON.stringify({ ...left, ws: writes.slice(-PAGES_KEPT), gone })).run();
    if (!result.meta || result.meta.changes !== 1) return known(await read(env.DB, id));
  } catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
  return json({ revision, data, cut, summary: P.summary(data.p) });
};

export const handleKeepProgress = createKeepProgressHandler();
