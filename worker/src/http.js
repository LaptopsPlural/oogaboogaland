// Response helpers and the request checks every route shares.

import { cookieNames, parseCookies } from "./cookies.js";
import { getSession } from "./db.js";
import { contributorDecision, contributorForEnv } from "./contributor-access.js";
import { oogatron } from "./contributor-policy.js";

const BASE_HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { ...BASE_HEADERS, "content-type": "application/json; charset=utf-8", ...headers } });

export const text = (body, status, headers = {}) =>
  new Response(body, { status, headers: { ...BASE_HEADERS, "content-type": "text/plain; charset=utf-8", ...headers } });

/** A request's body as text, read no further than `max` bytes; null past that, where `request.text()` would buffer it all. */
export const readBody = async (request, max) => {
  if (Number(request.headers.get("content-length") || 0) > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader(), bytes = new Uint8Array(max);
  let used = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (used + value.byteLength > max) { await reader.cancel(); return null; }
      bytes.set(value, used); used += value.byteLength;
    }
    return new TextDecoder().decode(bytes.subarray(0, used));
  } finally { reader.releaseLock(); }
};

export const redirect = (location, cookies = []) => {
  const headers = new Headers(BASE_HEADERS);
  headers.set("location", location);
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(null, { status: 302, headers });
};

/** State-changing requests must come from the site itself: a matching Origin, or same-origin fetch metadata. */
export const fromSite = (request, siteOrigin) => {
  const origin = request.headers.get("origin");
  if (origin) return origin === siteOrigin;
  return request.headers.get("sec-fetch-site") === "same-origin";
};

/** Accepts only a same-site path: `/x`, never `//host`, `/\host`, a scheme, or control characters. */
export const safeNext = (value) => {
  if (typeof value !== "string" || value.length > 512) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return "/";
  // A normalized pathname may later be serialized as a relative Location.
  // Dot segments must not turn a same-site path into a network-path reference.
  if (new URL(value, "https://same-site.invalid").pathname.startsWith("//")) return "/";
  return value;
};

export const clientIp = (request) => request.headers.get("cf-connecting-ip") || "local";

/** A rate limiter binding answers `{ success }`; an unbound one (tests, a missing binding) never limits. */
export const allowed = async (limiter, key) => !limiter || (await limiter.limit({ key })).success;

export const sessionToken = (request, env) =>
  parseCookies(request.headers.get("cookie")).get(cookieNames(env.SITE_ORIGIN).session) || null;

const findSession = async (request, env, removal, strict = false) => {
  const token = sessionToken(request, env);
  if (!token) return null;
  try {
    const found = await getSession(env.DB, token);
    if (!found) return null;
    if (removal) return { ...found, token };
    const { character, fresh } = await contributorDecision(contributorForEnv(env), found.player.login, found.player.id, oogatron(env));
    if (!character && !fresh) throw Object.assign(new Error("Character catalog is unavailable"), { code: "character_unavailable" });
    return character ? { ...found, token, character } : null;
  } catch (err) {
    if (err.code !== "character_unavailable") console.error("session lookup failed", err);
    // `/api/me` says it could not tell rather than "signed out", which a page believes for its whole life.
    if (strict) throw err;
    return null;
  }
};

/** `{ player, session, token, character }` for a current character owner, or null. */
export const getSessionFromRequest = (request, env, strict = false) => findSession(request, env, false, strict);

// Losing character eligibility must not prevent clearing one's sessions or deleting one's account.
// This authenticates ownership only; use exclusively for those removal operations.
export const getSessionForRemoval = (request, env, strict = false) => findSession(request, env, true, strict);

// A temporary catalog outage must not tell a reconnecting client that its account was signed out.
export const serviceSession = async (request, env) => {
  try { return await getSessionFromRequest(request, env, true); }
  catch (error) {
    return error.code === "character_unavailable"
      ? text("Characters temporarily unavailable", 503, { "retry-after": "15" }) : null;
  }
};

// A hosted game's socket for a page nobody signed in on (a kind with `watchers`, game-host.js): no identity at all, only
// the game's name and that it watches, and nothing a client sent of its own.
export const asWatcher = (request, name) => {
  const headers = new Headers(request.headers);
  for (const key of [...headers.keys()]) if (key.startsWith("x-player-") || key.startsWith("x-game-")) headers.delete(key);
  headers.set("x-game-name", name);
  headers.set("x-game-watcher", "1");
  return new Request(request, { headers });
};

// The request passed on to a socket's object, with the player as the session says and nothing a client sent of its own.
export const asPlayer = (request, found, extra = null) => {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith("x-player-") || name.startsWith("x-game-")) headers.delete(name);
  headers.set("x-player-id", String(found.player.id));
  headers.set("x-player-login", found.player.login);
  headers.set("x-player-display", found.player.display || found.player.login);
  headers.set("x-player-contributor", "1");
  if (extra) for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return new Request(request, { headers });
};
