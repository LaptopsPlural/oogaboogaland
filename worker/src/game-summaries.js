// The Worker's reads of the games it hosts apart from their sockets (game-host.js): a kind's lobby, every venue's short
// public summary at /api/games/<kind> (a kind with `lobby`: Ember Den's tables), and letting go of an account's records
// at every venue of a kind that keeps them (`accounts`), for DELETE /api/me, asking a venue that fails again.
//
// The lobby read wakes each venue's object for a moment and starts nothing there (no timer, no hand: a table plays only
// while a page follows it). It is cached at the edge for SUMMARY_MAX_AGE seconds, so however many pages poll it, each
// table is woken at most once in that time per data centre.
import { GAME_KINDS, gameName } from "./games.js";
import { allowed, clientIp, json } from "./http.js";

export const SUMMARY_MAX_AGE = 15;

// The object for a game's name, made where GAME_LOCATION_HINT says, as index.js `handleGame` makes it.
const stubOf = (env, name) => {
  const hint = env.GAME_LOCATION_HINT;
  return env.GAMES.get(env.GAMES.idFromName(name), hint ? { locationHint: hint } : undefined);
};

// A venue's kept records (game-host.js `kept`): a poker table's hand record, which never changes once kept, and its
// misdeal log, which changes as misdeals come.
export const RECORD_MAX_AGE = 86400, LOG_MAX_AGE = 15;
const RECORD_ID = /^(\d{1,15})-([0-9a-f]{32}|[0-9a-f]{64})$/;

/** GET /api/games/<kind>/<venue>/hands/<at>-<nonce> and /api/games/<kind>/<venue>/misdeals: public, cached at the edge,
 * and an edge miss counted against the address (`GAME_WATCH_LIMITER`, the watchers' own). */
const keptRead = async (request, env, url, ctx, cache, [id, venue, what, which]) => {
  const kind = GAME_KINDS.get(id);
  if (!kind || !kind.kept || !kind.venues.includes(venue) || !env.GAMES || url.search) return json({ error: "not found" }, 404);
  let key = "", age = LOG_MAX_AGE;
  if (what === "hands" && which && RECORD_ID.test(which)) { const [, at, nonce] = RECORD_ID.exec(which); key = `hand:${at.padStart(15, "0")}:${nonce}`; age = RECORD_MAX_AGE; }
  else if (what !== "misdeals" || which !== undefined) return json({ error: "not found" }, 404);
  // A cache read must not extend the record's retention beyond its original timestamp.
  if (key) {
    const at = Number(RECORD_ID.exec(which)[1]);
    age = Math.min(age, Math.floor((at + kind.kept["hand:"] - Date.now()) / 1000));
    if (age <= 0) return json({ error: "not found" }, 404);
  }
  const cacheKey = new Request(url.origin + url.pathname), hit = cache ? await cache.match(cacheKey) : null;
  if (hit) return hit;
  if (env.GAME_WATCH_LIMITER && !(await allowed(env.GAME_WATCH_LIMITER, `ip:${clientIp(request)}`))) return json({ error: "too many requests" }, 429);
  const name = gameName(id, venue), stub = stubOf(env, name);
  const body = key ? await stub.keptRead(name, key) : { entries: await stub.keptRecent(name, "misdeal:", 50) };
  if (!body) return json({ error: "not found" }, 404);
  const response = json(body, 200, { "cache-control": `public, max-age=${age}, must-revalidate` });
  if (cache) ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
};

/** GET /api/games/<kind>: `{ kind, venues: { <venue>: summary or null }, at }`, public and cached briefly. */
export const createGameSummaries = (cacheOf = () => globalThis.caches && globalThis.caches.default) => async (request, env, url, ctx) => {
  if (request.method !== "GET") return json({ error: "method not allowed" }, 405, { allow: "GET" });
  const parts = url.pathname.slice("/api/games/".length).split("/");
  if (parts.length > 1) return parts.length <= 4 ? keptRead(request, env, url, ctx, cacheOf(), parts) : json({ error: "not found" }, 404);
  const id = parts[0], kind = GAME_KINDS.get(id);
  if (!kind || !kind.lobby || !env.GAMES || url.search) return json({ error: "not found" }, 404);
  const cache = cacheOf(), key = new Request(url.origin + url.pathname);
  const hit = cache ? await cache.match(key) : null;
  if (hit) return hit;
  const read = await Promise.all(kind.venues.map((venue) => {
    const name = gameName(id, venue);
    return Promise.resolve().then(() => stubOf(env, name).summary(name)).catch(() => null);
  }));
  const venues = {};
  kind.venues.forEach((venue, i) => { venues[venue] = read[i]; });
  const response = json({ kind: id, venues, at: Date.now() }, 200, { "cache-control": `public, max-age=${SUMMARY_MAX_AGE}` });
  if (cache) ctx.waitUntil(cache.put(key, response.clone()));
  return response;
};

export const handleGameSummaries = createGameSummaries();

// How long to wait before asking a venue again that failed to let go of an account, ms.
export const FORGET_RETRY_MS = [250, 1000];

/** Every venue of every kind that keeps a record per account lets go of account `id`'s (DELETE /api/me), each asked
 * again after `retry` ms when it fails. Resolves to how many venues confirmed. One that still cannot be reached does
 * not undo the deletion: its record is swept by its own alarm (game-host.js `ACCOUNT_KEEP_MS`) once nothing refreshes
 * it, which nothing can after the account is gone. */
export const forgetGameAccounts = async (env, id, retry = FORGET_RETRY_MS) => {
  if (!env.GAMES) return 0;
  const forget = async (name) => {
    for (let attempt = 0; ; attempt++) {
      const done = await Promise.resolve().then(() => stubOf(env, name).forgetAccount(name, id)).catch(() => false);
      if (done || attempt >= retry.length) return !!done;
      await new Promise((resolve) => setTimeout(resolve, retry[attempt]));
    }
  };
  const calls = [];
  for (const kind of GAME_KINDS.values()) {
    if (!kind.accounts) continue;
    for (const venue of kind.venues) calls.push(forget(gameName(kind.id, venue)));
  }
  return (await Promise.all(calls)).filter(Boolean).length;
};
