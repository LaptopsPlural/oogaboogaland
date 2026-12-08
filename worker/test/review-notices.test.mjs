// Review notices: GitHub's signed webhook, which reviews make a notice and for whom, how they are kept, and the page's
// own reads and changes, over SQLite standing in for D1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createSession, deletePlayer, ensureChatPlayer, upsertPlayerFromGitHub } from "../src/db.js";
import { routeFixture } from "./routes.mjs";

const SITE = "https://site.test", SECRET = "webhook-secret";
// The author owns an Ooga, as every island account does, so a session finds them.
const routes = routeFixture({ cast: [{ handle: "user7", github_login: "user7", joined_at: "2026-09-01T00:00:00Z", last_commit_at: "2026-10-01T00:00:00Z" }] });
const { createWebhookHandler, createReviewsHandler, noticeFrom, signedBy, pruneReviewNotices, CAP } = routes;
const database = () => {
  const sql = new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys = ON");
  for (const name of ["0001_init.sql", "0019_rescue_deletion.sql", "0024_review_notices.sql"])
    sql.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
  const statement = (query, args = []) => {
    const execute = (method) => {
      const values = [];
      const numbered = query.replace(/\?(\d+)/g, (_match, n) => { values.push(args[Number(n) - 1]); return "?"; });
      return sql.prepare(numbered)[method](...(values.length ? values : args));
    };
    return {
      bind: (...values) => statement(query, values),
      first: async (column) => { const row = execute("get"); return row ? column ? row[column] : { ...row } : null; },
      all: async () => ({ success: true, results: execute("all").map(row => ({ ...row })) }),
      execute: () => ({ success: true, meta: execute("run") }),
      run: async () => ({ success: true, meta: execute("run") }),
    };
  };
  return { sql, prepare: query => statement(query), batch: async (statements) => {
    sql.exec("BEGIN");
    try { const result = statements.map(s => s.execute()); sql.exec("COMMIT"); return result; }
    catch (error) { sql.exec("ROLLBACK"); throw error; }
  } };
};

const AUTHOR = 7, REVIEWER = 9, OWNER_ID = 1;
let serial = 1000;
const event = ({ author = AUTHOR, reviewer = REVIEWER, state = "APPROVED", body = "Looks good", action = "submitted", owner = "OogaBoogaX",
  title = "Poker seat entry", number = 1122, id = ++serial, url } = {}) => ({
  action,
  review: { id, state, body, html_url: url ?? `https://github.com/OogaBoogaX/oogaboogaland/pull/${number}#pullrequestreview-${id}`, user: { id: reviewer, login: `user${reviewer}` } },
  pull_request: { number, title, user: { id: author, login: `user${author}` } },
  repository: { name: "oogaboogaland", owner: { login: owner } },
});
const WATCHTOWER = "### Watchtower\nReviewed by Claude and ChatGPT.\n\n**Verdict:** `10 required fixes`\n\n<!-- watchtower:reviewed=0123456789abcdef0123456789abcdef01234567 -->";
const sign = (body, secret = SECRET) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
const hook = (payload, { kind = "pull_request_review", signature } = {}) => {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  return new Request(`${SITE}/api/github/webhook`, { method: "POST", body,
    headers: { "content-type": "application/json", "x-github-event": kind, "x-hub-signature-256": signature ?? sign(body) } });
};
const setup = async (t) => {
  const DB = database(); t.after(() => DB.sql.close());
  await upsertPlayerFromGitHub(DB, { id: AUTHOR, login: "user7" });
  const pushed = [], env = { SITE_ORIGIN: SITE, DB, GITHUB_WEBHOOK_SECRET: SECRET };
  return { DB, env, pushed, webhook: createWebhookHandler(async (_env, player, notice) => { pushed.push({ player, notice }); }) };
};
const rows = (DB) => DB.sql.prepare("SELECT * FROM review_notices ORDER BY created_at DESC, id DESC").all();

test("review notices: GitHub's signature is checked in constant time, and only a signed request is read", async () => {
  const body = JSON.stringify({ zen: "Keep it logically awesome." });
  assert.equal(await signedBy(SECRET, body, sign(body)), true);
  assert.equal(await signedBy(SECRET, body, sign(body, "other")), false);
  assert.equal(await signedBy(SECRET, body + " ", sign(body)), false);
  for (const header of [null, "", "sha1=abc", `sha256=${"g".repeat(64)}`, sign(body).toUpperCase()]) assert.equal(await signedBy(SECRET, body, header), false);
  assert.equal(await signedBy("", body, sign(body, "")), false);
});

test("review notices: a review by someone else, or Watchtower's on any pull request, is a notice for the author", () => {
  const approved = noticeFrom(event());
  assert.equal(approved.player, AUTHOR); assert.equal(approved.state, "approved"); assert.equal(approved.reviewer, "user9");
  assert.equal(noticeFrom(event({ state: "CHANGES_REQUESTED" })).state, "changes");
  assert.equal(noticeFrom(event({ state: "COMMENTED", body: "" })).state, "commented");
  const own = noticeFrom(event({ reviewer: AUTHOR, body: WATCHTOWER, state: "COMMENTED", title: "Poker seat entry (10 required fixes)" }));
  assert.deepEqual([own.state, own.verdict, own.title], ["watchtower", "10 required fixes", "Poker seat entry"]);
  assert.equal(noticeFrom(event({ reviewer: AUTHOR })), null, "their own review of their own pull request is no news");
  for (const n of [event({ action: "edited" }), event({ action: "dismissed" }), event({ owner: "SomeoneElse" }), event({ state: "PENDING" }),
    event({ url: "https://evil.test/x" }), event({ author: 0 }), { action: "submitted" }, null]) assert.equal(noticeFrom(n), null);
  assert.equal(noticeFrom(event({ title: "a\u0000b\u001fc" })).title, "a b c");
});

test("review notices: the webhook stores a signed review for an island account and pushes it to the room", async (t) => {
  const { DB, env, pushed, webhook } = await setup(t);
  assert.equal((await webhook(new Request(`${SITE}/api/github/webhook`), env)).status, 405);
  assert.equal((await webhook(hook(event(), { signature: sign("{}") }), env)).status, 401);
  assert.equal((await webhook(hook(event()), { ...env, GITHUB_WEBHOOK_SECRET: "" })).status, 503);
  assert.equal((await webhook(hook({ zen: "hi" }, { kind: "ping" }), env)).status, 200);
  assert.equal((await webhook(hook(event(), { kind: "issues" }), env)).status, 202);
  assert.equal((await webhook(hook("not json"), env)).status, 400);
  assert.equal(rows(DB).length, 0);
  const res = await webhook(hook(event({ body: WATCHTOWER, reviewer: OWNER_ID, state: "COMMENTED" })), env);
  assert.equal(res.status, 201);
  const [row] = rows(DB);
  assert.deepEqual([row.player_id, row.state, row.verdict, row.seen], [AUTHOR, "watchtower", "10 required fixes", 0]);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].player, AUTHOR);
  assert.deepEqual(pushed[0].notice, { id: row.id, repo: "oogaboogaland", number: 1122, title: "Poker seat entry", reviewer: "user1",
    reviewerId: OWNER_ID, state: "watchtower", verdict: "10 required fixes", url: row.url, at: row.created_at, seen: false });
  // A room that cannot be reached loses nothing: the notice is already kept.
  const failing = createWebhookHandler(async () => { throw new Error("room down"); });
  assert.equal((await failing(hook(event()), env)).status, 201);
  assert.equal(rows(DB).length, 2);
});

test("review notices: nobody without an island sign-in, a banned account or an Ooga Chat-only record gets one", async (t) => {
  const { DB, env, pushed, webhook } = await setup(t);
  assert.equal((await webhook(hook(event({ author: 404 })), env)).status, 202);
  await ensureChatPlayer(DB, { id: 405, login: "chat-only" });
  assert.equal((await webhook(hook(event({ author: 405 })), env)).status, 202);
  await upsertPlayerFromGitHub(DB, { id: 406, login: "banned" });
  DB.sql.prepare("UPDATE players SET banned_at = 1 WHERE id = 406").run();
  assert.equal((await webhook(hook(event({ author: 406 })), env)).status, 202);
  assert.equal(rows(DB).length, 0); assert.equal(pushed.length, 0);
});

test("review notices: a newer review by the same reviewer replaces one not yet seen, a redelivery keeps one, and an account keeps CAP", async (t) => {
  const { DB, env, webhook } = await setup(t);
  await webhook(hook(event({ id: 1, state: "COMMENTED" })), env);
  await webhook(hook(event({ id: 2, state: "COMMENTED" })), env);
  assert.deepEqual(rows(DB).map(r => r.id), [2]);
  // Watchtower's verdict and the same account's own review are kept apart.
  await webhook(hook(event({ id: 3, body: WATCHTOWER })), env);
  assert.deepEqual(rows(DB).map(r => r.id).sort(), [2, 3]);
  DB.sql.prepare("UPDATE review_notices SET seen = 1").run();
  await webhook(hook(event({ id: 4, state: "APPROVED" })), env);
  assert.deepEqual(rows(DB).map(r => r.id).sort(), [2, 3, 4]);
  const again = event({ id: 4, state: "APPROVED" });
  assert.equal((await webhook(hook(again), env)).status, 201);
  assert.equal(rows(DB).filter(r => r.id === 4).length, 1);
  for (let i = 0; i < CAP + 5; i++) await webhook(hook(event({ id: 100 + i, number: 2000 + i })), env);
  assert.equal(rows(DB).length, CAP);
  assert.ok(rows(DB).every(r => r.id >= 100));
});

test("review notices: the page reads, marks seen and removes only its own account's, from the site", async (t) => {
  const { DB, env, webhook } = await setup(t);
  await upsertPlayerFromGitHub(DB, { id: 8, login: "user8" });
  for (const [id, author] of [[11, AUTHOR], [12, AUTHOR], [13, 8]]) await webhook(hook(event({ id, author, number: id })), env);
  let who = { player: { id: AUTHOR } };
  const reviews = createReviewsHandler(async () => who);
  const call = (path, method = "GET", body, origin = SITE) => reviews(new Request(`${SITE}${path}`, { method, headers: { origin, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, new URL(`${SITE}${path}`));
  const list = await (await call("/api/reviews")).json();
  assert.deepEqual(list.reviews.map(r => r.id).sort(), [11, 12]);
  assert.equal(list.reviews[0].seen, false);
  assert.equal((await call("/api/reviews/seen", "POST", { ids: [11, 13] }, "https://elsewhere.test")).status, 403);
  assert.equal((await call("/api/reviews/seen", "POST", { ids: ["11"] })).status, 400);
  assert.equal((await call("/api/reviews/seen", "POST", { ids: [11, 13] })).status, 200);
  assert.deepEqual(rows(DB).map(r => [r.id, r.seen]).sort((a, b) => a[0] - b[0]), [[11, 1], [12, 0], [13, 0]]);
  assert.equal((await call("/api/reviews/13", "DELETE")).status, 204);
  assert.equal(rows(DB).length, 3, "another account's notice stays");
  assert.equal((await call("/api/reviews/12", "DELETE")).status, 204);
  assert.deepEqual(rows(DB).map(r => r.id).sort(), [11, 13]);
  assert.equal((await call("/api/reviews", "DELETE")).status, 204);
  assert.deepEqual(rows(DB).map(r => r.id), [13]);
  assert.equal((await call("/api/reviews", "PUT")).status, 405);
  assert.equal((await call("/api/reviews/abc", "DELETE")).status, 404);
  who = null;
  assert.equal((await call("/api/reviews")).status, 401);
});

test("review notices: routed by the Worker, flagged in /api/me, gone with the account and pruned after a week", async (t) => {
  const { DB, env } = await setup(t);
  await routes.worker.fetch(hook(event({ id: 21 })), env);
  assert.equal(rows(DB).length, 1);
  const token = await createSession(DB, AUTHOR, "test"), cookie = `__Host-obl_session=${token}`;
  const me = await (await routes.worker.fetch(new Request(`${SITE}/api/me`, { headers: { cookie } }), env)).json();
  assert.equal(me.reviews, true);
  const read = await routes.worker.fetch(new Request(`${SITE}/api/reviews`, { headers: { cookie } }), env);
  assert.equal(read.status, 200);
  assert.deepEqual((await read.json()).reviews.map(r => r.id), [21]);
  DB.sql.prepare("UPDATE review_notices SET created_at = created_at - 8 * 86400").run();
  assert.deepEqual((await (await routes.worker.fetch(new Request(`${SITE}/api/reviews`, { headers: { cookie } }), env)).json()).reviews, [], "a week-old notice is not read");
  await pruneReviewNotices(DB);
  assert.equal(rows(DB).length, 0);
  // Every webhook prunes too, whoever it is for.
  await routes.worker.fetch(hook(event({ id: 22 })), env);
  DB.sql.prepare("UPDATE review_notices SET created_at = created_at - 8 * 86400").run();
  await routes.worker.fetch(hook(event({ id: 24, author: 404 })), env);
  assert.equal(rows(DB).length, 0);
  await routes.worker.fetch(hook(event({ id: 23 })), env);
  await deletePlayer(DB, AUTHOR);
  assert.equal(rows(DB).length, 0);
});
