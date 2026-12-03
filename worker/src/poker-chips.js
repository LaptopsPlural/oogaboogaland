// The Ember Den's chip leaderboard: the ten highest totals once the free chips each player was given are taken off (poker-bank.js
// keeps the count). Public, and shared through the edge cache for 15 seconds. Chips at a table count as they were when
// their player last drew some, so a sitting's winnings and losses show once it ends.
import { allowed, clientIp, json } from "./http.js";

const TOP = 10, SNAPSHOT_MS = 15000;
const closed = () => json({ error: "closed" }, 503, { "retry-after": "60" });

export const readLeaders = async (db) => (await db.prepare(`SELECT login, name, held - free AS balance FROM (
    SELECT p.id, p.login, COALESCE(p.display, p.login) AS name, b.free, b.updated_at,
      b.chips + COALESCE((SELECT SUM(json_extract(j.value, '$.chips')) FROM json_each(b.play) j), 0) AS held
    FROM poker_chips b JOIN players p ON p.id = b.player_id WHERE p.banned_at IS NULL)
  ORDER BY balance DESC, updated_at, id LIMIT ?1`).bind(TOP).all()).results;

// Injecting the cache lets the route's actual SQL run against SQLite in its checks.
export const createPokerChipsHandler = (cacheFor = () => globalThis.caches?.default) => async (request, env) => {
  const url = new URL(request.url), cache = cacheFor(), key = new Request(new URL("/__poker-chips-cache/v1", url.origin));
  if (url.search) return json({ error: "not found" }, 404);
  if (request.method !== "GET") return json({ error: "method not allowed" }, 405, { allow: "GET" });
  if (!env.DB) return closed();
  try {
    if (!(await allowed(env.HIGHSCORE_LIMITER, "read:" + clientIp(request)))) return json({ error: "too many reads" }, 429, { "retry-after": "60" });
    if (cache) {
      try {
        const hit = await cache.match(key), saved = hit && await hit.json();
        if (saved && saved.expiresAt > Date.now()) return json({ leaders: saved.leaders });
      } catch { /* A cache failure still permits a fresh public read. */ }
    }
    const leaders = await readLeaders(env.DB);
    if (cache) try { await cache.put(key, json({ leaders, expiresAt: Date.now() + SNAPSHOT_MS }, 200, { "cache-control": "public, max-age=15" })); } catch { /* Serve the fresh read. */ }
    return json({ leaders });
  } catch { return closed(); }
};

export const handlePokerChips = createPokerChipsHandler();
