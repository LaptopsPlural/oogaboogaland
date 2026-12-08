// Review notices (docs/review-notices.md). GitHub tells this Worker when a review is submitted on a pull request in the
// OogaBoogaX organisation (`POST /api/github/webhook`, signed with the GITHUB_WEBHOOK_SECRET secret), and the pull
// request's author, when they have signed in on the island, gets a notice for the banner's bell (notification-bell.js): kept in
// D1 a week, at most CAP an account, and pushed at once to their page if it is in the island's room (`notifyReview`).
// A Watchtower review (its hidden `watchtower:reviewed=` mark) carries its verdict line and counts on the author's own
// pull requests too; anyone else reviewing their own pull request is no news. A newer review by the same reviewer
// replaces one not yet seen, so a run of replies to review threads is one notice, not many.
// The page reads them with `GET /api/reviews`, marks those it showed seen (`POST /api/reviews/seen`, `{ ids }`) and
// removes one (`DELETE /api/reviews/<id>`) or all (`DELETE /api/reviews`).

import { fromSite, getSessionFromRequest, json, readBody, text } from "./http.js";

export const RETAIN = 7 * 86400, CAP = 30;
const BODY_MAX = 1024 * 1024, OWNER = "oogaboogax", MARK = "watchtower:reviewed=";
const STATES = { APPROVED: "approved", CHANGES_REQUESTED: "changes", COMMENTED: "commented" };
// The fix count Watchtower writes on the end of a title, which the notice's verdict already says.
const COUNT = / \(\d+ required fix(?:es)?\)$/;
const clean = (value, max) => String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
const id = (value) => Number.isSafeInteger(value) && value > 0;

/** True when `header` is GitHub's `sha256=` HMAC of `body` under `secret`, compared in constant time. */
export const signedBy = async (secret, body, header) => {
  if (!secret || typeof header !== "string" || !/^sha256=[0-9a-f]{64}$/.test(header)) return false;
  const encode = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encode.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const mac = new Uint8Array(32);
  for (let i = 0; i < 32; i++) mac[i] = parseInt(header.substr(7 + i * 2, 2), 16);
  return crypto.subtle.verify("HMAC", key, mac, encode.encode(body));
};

/** The notice a `pull_request_review` event makes, or null when it is not one to tell anyone about. */
export const noticeFrom = (event) => {
  const review = event?.review, pull = event?.pull_request, repo = event?.repository;
  if (event?.action !== "submitted" || !review || !pull || !repo) return null;
  if (String(repo.owner?.login || "").toLowerCase() !== OWNER) return null;
  const author = pull.user?.id, reviewer = review.user?.id;
  if (!id(author) || !id(reviewer) || !id(review.id) || !id(pull.number)) return null;
  const body = typeof review.body === "string" ? review.body : "";
  let state, verdict = "";
  if (body.includes(MARK)) {
    state = "watchtower";
    const line = /^\*\*Verdict:\*\*\s*`?([^`\n]+)`?/m.exec(body);
    if (line) verdict = clean(line[1], 80);
  } else {
    if (author === reviewer) return null;
    state = STATES[String(review.state || "").toUpperCase()];
    if (!state) return null;
  }
  const url = String(review.html_url || "");
  if (!url.startsWith("https://github.com/") || url.length > 300) return null;
  return { id: review.id, player: author, repo: clean(repo.name, 100), number: pull.number,
    title: clean(String(pull.title || "").replace(COUNT, ""), 200), reviewer: clean(review.user.login, 39),
    reviewerId: reviewer, state, verdict, url };
};

// A row as the page reads it.
const shape = (row) => ({ id: row.id, repo: row.repo, number: row.number, title: row.title, reviewer: row.reviewer,
  reviewerId: row.reviewer_id, state: row.state, verdict: row.verdict, url: row.url, at: row.created_at, seen: !!row.seen });

const list = async (db, player) => (await db.prepare(`SELECT * FROM review_notices WHERE player_id = ?1 AND created_at >= ?2
  ORDER BY created_at DESC, id DESC LIMIT ?3`).bind(player, Math.floor(Date.now() / 1000) - RETAIN, CAP).all()).results.map(shape);

/** Keeps `n` for its author if they have an island account; the stored notice as the page reads it, or null. */
export const storeNotice = async (db, n) => {
  const now = Math.floor(Date.now() / 1000);
  const watchtower = n.state === "watchtower" ? 1 : 0;
  const result = await db.batch([
    db.prepare("DELETE FROM review_notices WHERE created_at < ?1").bind(now - RETAIN),
    db.prepare(`DELETE FROM review_notices WHERE player_id = ?1 AND repo = ?2 AND number = ?3 AND reviewer_id = ?4 AND seen = 0
      AND (state = 'watchtower') = ?5`).bind(n.player, n.repo, n.number, n.reviewerId, watchtower),
    // Only an account that has signed in on the island and is not banned; an Ooga Chat contributor's record never has.
    db.prepare(`INSERT OR IGNORE INTO review_notices (id, player_id, created_at, repo, number, title, reviewer, reviewer_id, state, verdict, url)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
      WHERE EXISTS (SELECT 1 FROM players WHERE id = ?2 AND last_login_at > 0 AND banned_at IS NULL)`)
      .bind(n.id, n.player, now, n.repo, n.number, n.title, n.reviewer, n.reviewerId, n.state, n.verdict, n.url),
    db.prepare(`DELETE FROM review_notices WHERE player_id = ?1 AND id NOT IN
      (SELECT id FROM review_notices WHERE player_id = ?1 ORDER BY created_at DESC, id DESC LIMIT ?2)`).bind(n.player, CAP),
  ]);
  if (!result[2].meta.changes) return null;
  return shape({ ...n, reviewer_id: n.reviewerId, created_at: now, seen: 0 });
};

export const pruneReviewNotices = (db) => db
  ? db.prepare("DELETE FROM review_notices WHERE created_at < ?1").bind(Math.floor(Date.now() / 1000) - RETAIN).run()
  : Promise.resolve();

// The island's room tells the author's page now, if it is there; a page elsewhere reads it at its next look.
const pushToRoom = (env, player, notice) => env.ROOM.getByName("island").notifyReview(player, notice);

export const createWebhookHandler = (push = pushToRoom) => async (request, env) => {
  if (request.method !== "POST") return text("Method not allowed", 405, { allow: "POST" });
  if (!env.GITHUB_WEBHOOK_SECRET || !env.DB) return text("Not configured", 503);
  const raw = await readBody(request, BODY_MAX);
  if (raw === null) return text("Too large", 413);
  if (!(await signedBy(env.GITHUB_WEBHOOK_SECRET, raw, request.headers.get("x-hub-signature-256")))) return text("Bad signature", 401);
  const kind = request.headers.get("x-github-event");
  if (kind === "ping") return text("pong", 200);
  if (kind !== "pull_request_review") return text("Ignored", 202);
  let event;
  try { event = JSON.parse(raw); } catch { return text("Bad JSON", 400); }
  const notice = noticeFrom(event);
  if (!notice) return text("Ignored", 202);
  const stored = await storeNotice(env.DB, notice);
  if (!stored) return text("No island account", 202);
  // Stored first: a room that cannot be reached loses nothing.
  await Promise.resolve().then(() => push(env, notice.player, stored)).catch(() => {});
  return text("Stored", 201);
};
export const handleGithubWebhook = createWebhookHandler();

export const createReviewsHandler = (session = getSessionFromRequest) => async (request, env, url) => {
  if (!env.DB) return json({ error: "unavailable" }, 503);
  const method = request.method, rest = url.pathname.slice("/api/reviews".length);
  if (method !== "GET" && !fromSite(request, env.SITE_ORIGIN)) return json({ error: "forbidden" }, 403);
  let found;
  try { found = await session(request, env, true); }
  catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
  if (!found) return json({ error: "unauthenticated" }, 401);
  const player = found.player.id;
  if (rest === "" && method === "GET") return json({ reviews: await list(env.DB, player) });
  if (rest === "/seen" && method === "POST") {
    const raw = await readBody(request, 2048);
    if (raw === null) return json({ error: "too large" }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "bad json" }, 400); }
    const ids = body && Array.isArray(body.ids) ? body.ids : null;
    if (!ids || ids.length > CAP || !ids.every(id)) return json({ error: "bad ids" }, 400);
    await env.DB.prepare("UPDATE review_notices SET seen = 1 WHERE player_id = ?1 AND id IN (SELECT value FROM json_each(?2))")
      .bind(player, JSON.stringify(ids)).run();
    return json({ ok: true });
  }
  if (method === "DELETE" && rest === "") {
    await env.DB.prepare("DELETE FROM review_notices WHERE player_id = ?1").bind(player).run();
    return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  }
  if (method === "DELETE" && /^\/[1-9]\d{0,15}$/.test(rest)) {
    await env.DB.prepare("DELETE FROM review_notices WHERE player_id = ?1 AND id = ?2").bind(player, Number(rest.slice(1))).run();
    return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  }
  if (rest === "" || rest === "/seen") return json({ error: "method not allowed" }, 405);
  return json({ error: "not found" }, 404);
};
export const handleReviews = createReviewsHandler();
