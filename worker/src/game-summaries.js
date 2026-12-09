// The Worker's reads of the games it hosts apart from their sockets (game-host.js): a kind's lobby, every venue's short
// public summary at /api/games/<kind> (a kind with `lobby`: Ember Den's tables), and letting go of an account's records
// at every venue of a kind that keeps them (`accounts`), for DELETE /api/me, asking a venue that fails again.
//
// The lobby read wakes each venue's object for a moment and starts nothing there (no timer, no hand: a table plays only
// while a page follows it). It is cached at the edge for SUMMARY_MAX_AGE seconds, so however many pages poll it, each
// table is woken at most once in that time per data centre.
import { GAME_KINDS, gameName } from "./games.js";
import { allowed, getSessionFromRequest, json } from "./http.js";

export const SUMMARY_MAX_AGE = 15;

// The object for a game's name, made where GAME_LOCATION_HINT says, as index.js `handleGame` makes it.
const stubOf = (env, name) => {
  const hint = env.GAME_LOCATION_HINT;
  return env.GAMES.get(env.GAMES.idFromName(name), hint ? { locationHint: hint } : undefined);
};

/** GET /api/games/<kind>: `{ kind, venues: { <venue>: summary or null }, at }`, public and cached briefly. */
export const createGameSummaries = (cacheOf = () => globalThis.caches && globalThis.caches.default, session = getSessionFromRequest) => async (request, env, url, ctx) => {
  if (request.method !== "GET") return json({ error: "method not allowed" }, 405, { allow: "GET" });
  const id = url.pathname.slice("/api/games/".length), kind = GAME_KINDS.get(id);
  const named = id === "blackjack" && url.search === "?seating=1";
  if (!kind || !kind.lobby || !env.GAMES || url.search && !named) return json({ error: "not found" }, 404);
  // Public summaries keep seat labels. Named seats are only read inside a signed-in session.
  if (named) {
    try {
      const found = await session(request, env, true);
      if (!found) return json({ error: "sign in" }, 401);
      if (!await allowed(env.GAME_LIMITER, "seating:" + found.player.id)) return json({ error: "too many requests" }, 429);
    } catch { return json({ error: "unavailable" }, 503); }
  }
  // The authenticated directory is identical for all signed-in players. Its edge key is not a lobby route.
  const cache = cacheOf(), key = new Request(url.origin + url.pathname + (named ? "/_named" : ""));
  const forPage = response => {
    if (!named) return response;
    const privateResponse = new Response(response.body, response);
    privateResponse.headers.set("cache-control", "private, no-store");
    return privateResponse;
  };
  const hit = cache ? await cache.match(key) : null;
  if (hit) return forPage(hit);
  const visible=kind.publicVenues || kind.venues;
  const read = await Promise.all(visible.map((venue) => {
    const name = gameName(id, venue);
    return Promise.resolve().then(() => stubOf(env, name).summary(name, named)).catch(() => null);
  }));
  const venues = {};
  visible.forEach((venue, i) => { venues[venue] = read[i]; });
  const response = json({ kind: id, venues, at: Date.now() }, 200, { "cache-control": `public, max-age=${SUMMARY_MAX_AGE}` });
  if (cache) ctx.waitUntil(cache.put(key, response.clone()));
  return forPage(response);
};

export const handleGameSummaries = createGameSummaries();

// How long to wait before asking a venue again that failed to let go of an account, ms.
export const FORGET_RETRY_MS = [250, 1000];

/** Every venue of every kind that keeps a record per account lets go of account `id`'s (DELETE /api/me), each asked
 * again after `retry` ms when it fails. Resolves to how many venues confirmed. One that still cannot be reached does
 * not undo the deletion: its record is swept by its own alarm (game-host.js `ACCOUNT_KEEP_MS`) once nothing refreshes
 * it, which nothing can after the account is gone. */
export const forgetGameAccounts = async (env, id, retry = FORGET_RETRY_MS, permanent = null) => {
  if (!env.GAMES) return 0;
  const forget = async (name) => {
    for (let attempt = 0; ; attempt++) {
      const done = await Promise.resolve().then(() => stubOf(env, name).forgetAccount(name, id)).catch(() => false);
      if (done) return true;
      if (attempt >= retry.length) {
        if (permanent === true) throw Error("Permanent game record was not cleared");
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, retry[attempt]));
    }
  };
  const calls = [];
  for (const kind of GAME_KINDS.values()) {
    if (!kind.accounts || permanent !== null && (kind.accountKeepMs === Infinity) !== permanent) continue;
    for (const venue of kind.venues) calls.push(forget(gameName(kind.id, venue)));
  }
  return (await Promise.all(calls)).filter(Boolean).length;
};
