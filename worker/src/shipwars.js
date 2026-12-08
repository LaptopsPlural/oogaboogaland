// ShipWars' leaderboard (D1 `shipwars_factions` and `shipwars_captains`, migration 0021): every match the Keep's
// object ends (worker/src/games/keep.js, src/js/keep-shipwars.js `takeResult`) is recorded once with `record`: a win
// for the winning faction, a loss for the other, and a win for each captain of the winning side (whoever was at a
// ship's helm as the match ended, never the crew). A draw records nothing.
// `GET /api/shipwars` answers the board for anyone: each faction's wins and losses and its five captains with the
// most wins (level on wins, the latest win first), by display name and login, never an id. Kept in the edge cache
// (`caches.default`, as game-summaries.js does) for `SNAPSHOT_S` seconds, so a data centre reads D1 once a while.
import { json } from "./http.js";

export const FACTIONS = ["bigbtc", "pleb"];
const TOP = 5, SNAPSHOT_S = 15;

/** Records a match: `{ winner, loser, captains: [{ id }] }`. Resolves true when something was written. */
export const record = async (db, result, now = Math.floor(Date.now() / 1000)) => {
  if (!db || !result || !FACTIONS.includes(result.winner) || !FACTIONS.includes(result.loser) || result.winner === result.loser) return false;
  const ids = [...new Set((Array.isArray(result.captains) ? result.captains : []).map((c) => c && c.id).filter((id) => Number.isSafeInteger(id) && id > 0))].slice(0, 8);
  await db.batch([
    db.prepare("UPDATE shipwars_factions SET wins = wins + 1 WHERE faction = ?1").bind(result.winner),
    db.prepare("UPDATE shipwars_factions SET losses = losses + 1 WHERE faction = ?1").bind(result.loser),
    // A captain with no account row (never signed in on this site) keeps no entry.
    ...ids.map((id) => db.prepare(`INSERT INTO shipwars_captains (player_id, faction, wins, last_win_at) SELECT id, ?2, 1, ?3 FROM players WHERE id = ?1
      ON CONFLICT(player_id, faction) DO UPDATE SET wins = wins + 1, last_win_at = excluded.last_win_at`).bind(id, result.winner, now))
  ]);
  return true;
};

/** The board: `{ factions: { bigbtc: { wins, losses, top: [{ name, login, wins }] }, pleb: … } }`. */
export const board = async (db) => {
  const out = { factions: {} };
  for (const f of FACTIONS) out.factions[f] = { wins: 0, losses: 0, top: [] };
  const [tally, ...tops] = await Promise.all([
    db.prepare("SELECT faction, wins, losses FROM shipwars_factions").all(),
    ...FACTIONS.map((f) => db.prepare(`SELECT p.login AS login, p.display AS display, c.wins AS wins FROM shipwars_captains c JOIN players p ON p.id = c.player_id
      WHERE c.faction = ?1 AND p.banned_at IS NULL ORDER BY c.wins DESC, c.last_win_at DESC LIMIT ?2`).bind(f, TOP).all())
  ]);
  for (const row of tally.results) if (out.factions[row.faction]) { out.factions[row.faction].wins = row.wins; out.factions[row.faction].losses = row.losses; }
  FACTIONS.forEach((f, i) => { out.factions[f].top = tops[i].results.map((r) => ({ name: r.display || r.login, login: r.login, wins: r.wins })); });
  return out;
};

/** GET /api/shipwars, through the edge cache: one D1 read per data centre per `SNAPSHOT_S`, whoever asks. `cacheOf`
 *  gives the cache (`caches.default`), so a check can stand one in. */
export const createShipWars = (cacheOf = () => globalThis.caches && globalThis.caches.default) => async (request, env, ctx) => {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method" }, 405, { allow: "GET, HEAD" });
  const url = new URL(request.url), cache = cacheOf(), key = new Request(url.origin + url.pathname);
  const hit = cache ? await cache.match(key) : null;
  if (hit) return hit;
  if (!env.DB) return json({ error: "closed" }, 503, { "retry-after": "60" });
  let response;
  try { response = json(await board(env.DB), 200, { "cache-control": `public, max-age=${SNAPSHOT_S}` }); }
  catch { return json({ error: "closed" }, 503, { "retry-after": "30" }); }
  if (cache && ctx) ctx.waitUntil(cache.put(key, response.clone()));
  return response;
};

export const handleShipWars = createShipWars();
