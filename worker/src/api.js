// /api/*: who is signed in, their display name, and deleting the account.
// Signed out, /api/me answers 200 with `player: null`, so a signed-out page logs nothing. Its `donations` says
// whether this Worker reaches bananapayserver (the `DONATIONS` binding), which turns the page's real donations on
// through its own address; without the binding the page stays simulated. Its `tess` says whether the Worker has the key
// for Tess's answers (/api/tess); without it the page answers only what it knows by itself. Its `games` lists the games
// this Worker hosts itself (games.js, over the GAMES binding), each a page then follows over its own socket. Deleting the
// account also deletes what those games keep for it (game-summaries.js `forgetGameAccounts`: Ember Den's chips). Its `reviews`
// says this Worker keeps review notices (review-notices.js) for the banner's bell; deleting the account deletes them too.

import { cookieNames, isSecureOrigin, serializeCookie } from "./cookies.js";
import { deletePlayer, getPlayer, publicPlayer, sanitizeDisplay, updateDisplay } from "./db.js";
import { fromSite, getSessionForRemoval, getSessionFromRequest, json, text } from "./http.js";
import { turnConfigured } from "./sfu.js";
import { GAME_KINDS } from "./games.js";
import { equipmentEnabled } from "./equipment-model.js";
import { revokeChats } from "./chat-revoke.js";
import { announceRename } from "./renames.js";
import { forgetGameAccounts } from "./game-summaries.js";
import { characterReposEnabled, syncOnVisit } from "./character-repos.js";

const BODY_MAX = 1024;

const me = async (request, env, ctx) => {
  let found;
  try { found = await (request.method === "DELETE" ? getSessionForRemoval : getSessionFromRequest)(request, env, true); }
  catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
  // A linked character repository is read again in the background, at most every few minutes (character-repos.js).
  if (request.method === "GET" && found && ctx && characterReposEnabled(env)) ctx.waitUntil(syncOnVisit(env, found.player).catch(() => {}));
  if (request.method === "GET") return json({ player: found ? publicPlayer(found.player) : null,
    character: found ? found.character : null, donations: !!env.DONATIONS, tess: !!env.ANTHROPIC_API_KEY, highscores: !!env.DB, highscoreSnapshots: !!env.DB, arcadePlays: !!env.DB, connectionReports: !!env.DB && !!env.CONNECTION_REPORT_LIMITER, reviews: !!env.DB,
    games: env.GAMES ? [...GAME_KINDS.values()].filter(k => !k.enabled || k.enabled(env)).map(k => k.id) : [], equipment: equipmentEnabled(env), characterRepos: characterReposEnabled(env),
    ...(found && turnConfigured(env) ? { voiceTurn: true } : {}) });
  if (!fromSite(request, env.SITE_ORIGIN)) return json({ error: "forbidden" }, 403);
  if (!found) return json({ error: "unauthenticated" }, 401);

  if (request.method === "PATCH") {
    const raw = await request.text();
    if (raw.length > BODY_MAX) return json({ error: "too large" }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "bad json" }, 400);
    }
    const display = sanitizeDisplay(body && body.display);
    if (!display) return json({ error: "display must be 3-24 letters, digits or simple punctuation" }, 400);
    await updateDisplay(env.DB, found.player.id, display);
    // Every live page and Ooga Chat connection showing this account takes the new name now (renames.js).
    await announceRename(env, found.player.id, display);
    return json({ player: publicPlayer(await getPlayer(env.DB, found.player.id)) });
  }

  if (request.method === "DELETE") {
    // Rescue ownership outlives an empty world. Confirm its erasure while the caller
    // still has a session with which to retry an unavailable object.
    try {
      if (env.GAMES) await env.DB.prepare("UPDATE players SET rescue_deleting = 1 WHERE id = ?1").bind(found.player.id).run();
      await forgetGameAccounts(env, found.player.id, undefined, true);
    }
    catch { return json({ error: "account cleanup unavailable" }, 503, { "retry-after": "5" }); }
    await deletePlayer(env.DB, found.player.id);
    // The room's voice links are by account; one that cannot be reached now must not undo the deletion.
    await Promise.resolve().then(() => env.ROOM.getByName("island").forgetVoiceLinks(found.player.id)).catch(() => {});
    // Its hosted chat sockets from the island close; one that cannot be reached now must not undo the deletion.
    await revokeChats(env, { id: `ob_${found.player.id}` }, "deleted").catch(() => 0);
    if (equipmentEnabled(env)) await Promise.resolve().then(() => env.ROOM.getByName("island").forgetEquipment(found.player.id)).catch(() => {});
    // Its chips at Ember Den's hosted tables (game-summaries.js): a table that fails is asked again, and one that still
    // cannot be reached sweeps the record itself within game-host.js's ACCOUNT_KEEP_MS.
    await forgetGameAccounts(env, found.player.id, undefined, false).catch(() => 0);
    const clear = serializeCookie(cookieNames(env.SITE_ORIGIN).session, "", { maxAge: 0, secure: isSecureOrigin(env.SITE_ORIGIN) });
    return new Response(null, { status: 204, headers: { "set-cookie": clear, "cache-control": "no-store" } });
  }

  return json({ error: "method not allowed" }, 405, { allow: "GET, PATCH, DELETE" });
};

export const handleApi = (request, env, url, ctx) => {
  if (url.pathname === "/api/me") return me(request, env, ctx);
  if (url.pathname === "/api/health") return text("ok", 200);
  return json({ error: "not found" }, 404);
};
