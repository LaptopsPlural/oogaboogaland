// Characters read from a contributor's own repository (character-repos.js), against the migrations' own SQL in memory
// and a GitHub stood in for: finding <login>/ooga-characters by itself, publishing, the conditional read, keeping the
// last good revision, ownership, withdrawal.
import { memoryD1 } from "./cloudflare-host.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const { syncRepository, syncOnVisit, sweepRepositories, handleCharacterRepos } = await import("../src/character-repos.js");
const BAKED = readFileSync(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url), "utf8");
const CANONICAL = JSON.stringify(JSON.parse(BAKED)), DIGEST = createHash("sha256").update(CANONICAL).digest("hex");
const SHA = (n) => String(n).repeat(40).slice(0, 40);

globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };

const setup = (t) => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url)), told = [];
  DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at) VALUES (100, 'w-s-bitcoin', 0, 0), (200, 'someone', 0, 0)").run();
  const gh = { exists: true, owner: 100, login: "w-s-bitcoin", head: SHA(1), manifest: '{"standard":1,"characters":["w-s-bitcoin"]}', files: { [SHA(1)]: CANONICAL }, calls: [] };
  const saved = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    gh.calls.push(String(url));
    const u = new URL(url), headers = init.headers || {};
    if (u.host === "api.github.com") {
      if ((u.pathname === "/repositories/555" || u.pathname === "/repos/w-s-bitcoin/ooga-characters") && !gh.exists) return new Response("{}", { status: 404 });
      if (u.pathname === "/repositories/555" || u.pathname === "/repos/w-s-bitcoin/ooga-characters")
        return Response.json({ id: 555, full_name: "w-s-bitcoin/ooga-characters", private: false, visibility: "public", default_branch: "main",
          owner: { type: "User", id: gh.owner, login: gh.login } });
      if (u.pathname === "/repositories/555/commits/HEAD") {
        if (!gh.exists) return new Response("{}", { status: 404 });
        if (headers["if-none-match"] === `"${gh.head}"`) return new Response(null, { status: 304 });
        return new Response(gh.head);
      }
    }
    if (u.host === "raw.githubusercontent.com") {
      const [, , , sha, ...rest] = u.pathname.split("/"), path = rest.join("/");
      if (path === "ooga.json") return new Response(gh.manifest);
      if (path === "characters/w-s-bitcoin/character.json" && gh.files[sha]) return new Response(gh.files[sha]);
    }
    return new Response("missing", { status: 404 });
  };
  t.after(() => { globalThis.fetch = saved; });
  const env = { DB, CHARACTER_REPOS: "1", ROOM: { getByName: () => ({ charactersPublished: async (changes) => told.push(...changes) }) } };
  return { DB, env, gh, told, me: { id: 100, login: "w-s-bitcoin" } };
};

test("character repos: <login>/ooga-characters is found by itself and publishes its baked character by digest and tells the room", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  const result = await syncRepository(env, me, { force: true });
  assert.equal(result.error, null);
  assert.deepEqual(told, [{ handle: "w-s-bitcoin", digest: DIGEST }]);
  const row = DB.raw.prepare("SELECT digest, commit_sha, body, data FROM character_published WHERE handle = 'W-S-BITCOIN'").get();
  assert.equal(row.digest, DIGEST); assert.equal(row.commit_sha, SHA(1)); assert.equal(row.body, "hero-1");
  assert.equal(gunzipSync(row.data).toString(), CANONICAL);
  // The page's built copy carries the same digest (scripts/characters.mjs), so a page built from this file fetches nothing.
  const gen = readFileSync(new URL("../../src/js/characters.gen.js", import.meta.url), "utf8");
  assert.ok(gen.includes(`"${DIGEST}"`), "the build names the digest the Worker publishes");

  assert.equal(DB.raw.prepare("SELECT repo_id FROM character_repos").get().repo_id, 555);
  // Unchanged: one conditional request for its head commit by id, a 304, nothing else read or told.
  gh.calls.length = 0; told.length = 0;
  await syncRepository(env, me);
  assert.deepEqual(gh.calls, ["https://api.github.com/repositories/555/commits/HEAD"]);
  assert.deepEqual(told, []);
  // A page's look at /api/me just after asks GitHub nothing.
  await syncOnVisit(env, me);
  assert.equal(gh.calls.length, 1);

  const list = await (await handleCharacterRepos(new Request("https://site.test/api/characters/published"), env, new URL("https://site.test/api/characters/published"))).json();
  assert.deepEqual(list.characters, [{ handle: "w-s-bitcoin", digest: DIGEST, body: "hero-1" }]);
  const url = new URL(`https://site.test/api/characters/published/${DIGEST}`), file = await handleCharacterRepos(new Request(url), env, url);
  assert.equal(file.headers.get("content-encoding"), "gzip");
  assert.match(file.headers.get("cache-control"), /immutable/);
  assert.equal(gunzipSync(Buffer.from(await file.arrayBuffer())).toString(), CANONICAL);
  const off = await handleCharacterRepos(new Request(url), { ...env, CHARACTER_REPOS: "0" }, url);
  assert.equal(off.status, 404);
});

test("character repos: a broken revision keeps the last good one and says why", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  await syncRepository(env, me, { force: true });
  told.length = 0;
  const broken = JSON.parse(CANONICAL); broken.geometries[0].verts = "!!!";
  Object.assign(gh, { head: SHA(2), etag: '"e2"' }); gh.files[SHA(2)] = JSON.stringify(broken);
  const result = await syncRepository(env, me);
  assert.match(result.error, /^w-s-bitcoin: character: /);
  assert.deepEqual(told, []);
  assert.equal(DB.raw.prepare("SELECT digest FROM character_published").get().digest, DIGEST);
  assert.equal(DB.raw.prepare("SELECT head FROM character_repos").get().head, SHA(2));
});

test("character repos: only the owner's own characters, from a repository that is still theirs", async (t) => {
  const { DB, env, gh, me } = setup(t);
  gh.owner = 999;
  assert.match((await syncRepository(env, me, { force: true })).error, /must be public and belong to your own account/);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM character_published").get().n, 0);
  // A repository whose owner is not the character's login.
  Object.assign(gh, { owner: 100, login: "someone-else" });
  assert.match((await syncRepository(env, me, { force: true })).error, /belongs to w-s-bitcoin, not someone-else/);
  // A handle another account has already published.
  gh.login = "w-s-bitcoin";
  DB.raw.prepare("INSERT INTO character_published (handle, player_id, digest, body, commit_sha, data, published_at) VALUES ('w-s-bitcoin', 200, ?, 'hero-1', ?, x'00', 0)").run("0".repeat(64), SHA(9));
  assert.match((await syncRepository(env, me, { force: true })).error, /published by another account/);
  // A manifest past the standard.
  DB.raw.prepare("DELETE FROM character_published").run();
  gh.manifest = '{"standard":1,"characters":["a","b","c","d","e"]}';
  assert.match((await syncRepository(env, me, { force: true })).error, /ooga\.json must be/);
});

test("character repos: a character the manifest stops naming is withdrawn", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  await syncRepository(env, me, { force: true });
  told.length = 0;
  Object.assign(gh, { head: SHA(3), etag: '"e3"', manifest: '{"standard":1,"characters":["kortik-ii"]}' });
  const result = await syncRepository(env, me);
  assert.match(result.error, /kortik-ii/);
  assert.deepEqual(told, [{ handle: "w-s-bitcoin", digest: null }]);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM character_published").get().n, 0);
  // Deleting the account deletes its link and anything it published.
  DB.raw.prepare("DELETE FROM players WHERE id = 100").run();
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM character_repos").get().n, 0);
});

test("character repos: no repository costs one look a day, and one that goes away withdraws what it published", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  gh.exists = false;
  await syncOnVisit(env, me);
  assert.deepEqual(gh.calls, ["https://api.github.com/repos/w-s-bitcoin/ooga-characters"]);
  assert.deepEqual({ ...DB.raw.prepare("SELECT repo_id, error FROM character_repos").get() }, { repo_id: null, error: null });
  await syncOnVisit(env, me);
  assert.equal(gh.calls.length, 1, "looked for again only after a day");
  // Made since: found the next day.
  gh.exists = true;
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 86400").run();
  await syncOnVisit(env, me);
  assert.deepEqual(told, [{ handle: "w-s-bitcoin", digest: DIGEST }]);
  // Deleted (or turned private): everything it published is withdrawn and it is looked for again by name.
  told.length = 0; gh.exists = false;
  await syncRepository(env, me, { force: true });
  assert.deepEqual(told, [{ handle: "w-s-bitcoin", digest: null }]);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM character_published").get().n, 0);
  assert.equal(DB.raw.prepare("SELECT repo_id FROM character_repos").get().repo_id, null);
});

// A new revision at a new commit: the same Ooga with another display name.
const revise = (gh, n) => {
  const data = JSON.parse(CANONICAL); data.character.display = `Wicked ${n}`;
  const text = JSON.stringify(data);
  gh.head = SHA(n); gh.files[SHA(n)] = text;
  return createHash("sha256").update(text).digest("hex");
};
const push = (env, headers, body = "{}") => {
  const waits = [], url = new URL("https://site.test/api/characters/push");
  const reply = handleCharacterRepos(new Request(url, { method: "POST", headers: { "x-github-event": "push", ...headers }, body }), env, url, { waitUntil: (p) => waits.push(p) });
  return Promise.resolve(reply).then(async (r) => { await Promise.all(waits); return r; });
};

test("character repos: a push's webhook nudge reads the repository at once, believing nothing it says", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  // Pushed before the Worker had found it: a nudge naming any player's ooga-characters asks GitHub nothing (finding a
  // repository costs the island's token; sign-in does it), so nobody can spend the token by naming accounts.
  const unknown = await push(env, {}, JSON.stringify({ repository: { id: 555, name: "ooga-characters", owner: { id: 100 } } }));
  assert.equal(unknown.status, 202);
  assert.deepEqual(gh.calls, []);
  assert.deepEqual(told, []);
  await syncRepository(env, me);
  assert.deepEqual(told, [{ handle: "w-s-bitcoin", digest: DIGEST }]);
  // A later push, named by GitHub's header: read again from GitHub, by its head commit.
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 11").run();
  told.length = 0;
  const digest = revise(gh, 4);
  await push(env, { "x-github-hook-installation-target-id": "555" });
  assert.deepEqual(told, [{ handle: "w-s-bitcoin", digest }]);
  // Nudges closer together than NUDGE_GAP_S ask GitHub nothing; one for a repository nobody has asks nothing either.
  gh.calls.length = 0;
  await push(env, { "x-github-hook-installation-target-id": "555" });
  await push(env, { "x-github-hook-installation-target-id": "777" }, JSON.stringify({ repository: { name: "other", owner: { id: 100 } } }));
  assert.deepEqual(gh.calls, []);
  assert.equal((await push(env, { "x-github-event": "ping" })).status, 200);
  // The App's own delivery names the App in its header and the repository in its body, by id.
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 11").run();
  told.length = 0;
  const later = revise(gh, 6);
  await push(env, { "x-github-hook-installation-target-id": "6122782" }, JSON.stringify({ repository: { id: 555 } }));
  assert.deepEqual(told, [{ handle: "w-s-bitcoin", digest: later }]);
  // Too many nudges from one address are refused before anything is read.
  let left = 1;
  const limited = { ...env, CHARACTER_PUSH_LIMITER: { limit: async () => ({ success: left-- > 0 }) } };
  assert.equal((await push(limited, { "x-github-hook-installation-target-id": "555" })).status, 202);
  assert.equal((await push(limited, { "x-github-hook-installation-target-id": "555" })).status, 429);
});

test("character repos: nudges never keep a player's Save or Check now refusing", async (t) => {
  const { DB, env, me } = setup(t);
  await syncRepository(env, me, { force: true });
  // A nudge moves checked_at to now; the player's own throttles keep a timestamp of their own.
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 11").run();
  await push(env, { "x-github-hook-installation-target-id": "555" });
  const row = DB.raw.prepare("SELECT checked_at, acted_at FROM character_repos WHERE player_id = 100").get();
  assert.ok(row.checked_at >= Math.floor(Date.now() / 1000) - 1, "the nudge read it");
  assert.equal(row.acted_at, 0, "and left the player's own throttle alone");
});

test("character repos: the room's minute sweep reads connected players' repositories, each at most once a minute", async (t) => {
  const { DB, env, gh, me } = setup(t);
  await syncRepository(env, me, { force: true });
  const heard = [], tell = (_env, changes) => heard.push(...changes);
  assert.equal(await sweepRepositories(env, [100, 200], tell), 0, "read just now");
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 60").run();
  const digest = revise(gh, 5);
  assert.equal(await sweepRepositories(env, [100, 200], tell), 1);
  assert.deepEqual(heard, [{ handle: "w-s-bitcoin", digest }]);
  gh.calls.length = 0;
  assert.equal(await sweepRepositories(env, [100], tell), 0);
  assert.deepEqual(gh.calls, []);
});

test("character repos: deleting the account deletes what was kept for its repository", async (t) => {
  const { DB, env, me } = setup(t);
  await syncRepository(env, me, { force: true });
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_published WHERE player_id = 100").get().n, 1);
  DB.raw.prepare("DELETE FROM players WHERE id = 100").run();
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_repos WHERE player_id = 100").get().n, 0);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_published WHERE player_id = 100").get().n, 0);
});

test("character repos: a sweep reads at most a few accounts, the longest unread first", async (t) => {
  const { DB, env } = setup(t);
  const now = Math.floor(Date.now() / 1000);
  for (let i = 1; i <= 7; i++) {
    DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at) VALUES (?, ?, 0, 0)").run(1000 + i, `p${i}`);
    DB.raw.prepare("INSERT INTO character_repos (player_id, repo_id, repo, head, verified_at, checked_at) VALUES (?, ?, ?, ?, ?, ?)").run(1000 + i, 9000 + i, `p${i}/ooga-characters`, SHA(1), now, now - 100 - i);
  }
  const read = await sweepRepositories(env, [1001, 1002, 1003, 1004, 1005, 1006, 1007], () => {});
  assert.equal(read, 4);
  const untouched = DB.raw.prepare("SELECT player_id FROM character_repos WHERE player_id > 1000 AND checked_at < ? ORDER BY player_id").all(now - 50).map((r) => r.player_id);
  assert.deepEqual(untouched, [1001, 1002, 1003], "the four read longest ago went first");
});

// The island's GitHub App, stood in for: its JWT checked, a token for one repository, the contents API written to.
const { generateKeyPairSync, createVerify } = await import("node:crypto");
const { saveCharacter } = await import("../src/character-repos.js");
const KEY = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const withApp = (t, setupResult) => {
  const { env, gh } = setupResult, inner = globalThis.fetch;
  Object.assign(gh, { installed: true, blob: "b1", writes: [], jwts: [], tokens: [] });
  Object.assign(env, { CHARACTER_APP_ID: "7", CHARACTER_APP_KEY: KEY.privateKey, CHARACTER_APP_SLUG: "ooga-booga-land", SITE_ORIGIN: "https://site.test" });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url), auth = init.headers?.authorization || "";
    if (u.host === "api.github.com" && u.pathname === "/repos/w-s-bitcoin/ooga-characters/installation") {
      gh.jwts.push(auth.slice(7));
      return gh.installed ? Response.json({ id: 9 }) : new Response("{}", { status: 404 });
    }
    if (u.host === "api.github.com" && u.pathname === "/app/installations/9/access_tokens") { gh.tokens.push(JSON.parse(init.body)); return Response.json({ token: "t1" }); }
    if (u.host === "api.github.com" && u.pathname.startsWith("/repos/w-s-bitcoin/ooga-characters/contents/")) {
      assert.equal(auth, "Bearer t1");
      const path = u.pathname.slice("/repos/w-s-bitcoin/ooga-characters/contents/".length);
      if (init.method === "PUT") {
        const body = JSON.parse(init.body), text = Buffer.from(body.content, "base64").toString();
        gh.writes.push({ path, sha: body.sha || null, author: body.author, message: body.message });
        if (path === "ooga.json") gh.manifest = text;
        else { if (body.sha !== gh.blob) return new Response("{}", { status: 409 }); gh.head = SHA(gh.writes.length + 6); gh.files[gh.head] = text; gh.blob = "b" + gh.writes.length; }
        return Response.json({ commit: { sha: gh.head } });
      }
      if (path === "ooga.json") return Response.json({ type: "file", sha: "m1", encoding: "base64", content: Buffer.from(gh.manifest).toString("base64") });
      return Response.json({ type: "file", sha: gh.blob, encoding: "base64", content: "" });
    }
    return inner(url, init);
  };
  t.after(() => { globalThis.fetch = inner; });
};
const saving = (env, me, body) => saveCharacter(new Request("https://site.test/api/characters/repo/save", { method: "POST", body: JSON.stringify(body) }), env, me);

test("character repos: the studio's Save commits through the island's App, as the player, and publishes it at once", async (t) => {
  const s = setup(t), { DB, env, gh, told, me } = s;
  withApp(t, s);
  await syncRepository(env, me, { force: true });
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 60").run();
  told.length = 0;
  const next = JSON.parse(CANONICAL); next.character.display = "Dressed";
  const text = JSON.stringify(next), digest = createHash("sha256").update(text).digest("hex");
  const reply = await saving(env, me, { handle: "w-s-bitcoin", base: DIGEST, character: next });
  assert.equal(reply.status, 200);
  const body = await reply.json();
  assert.equal(body.saved, digest);
  assert.deepEqual(told, [{ handle: "w-s-bitcoin", digest }]);
  assert.deepEqual(gh.writes.map((w) => [w.path, w.sha, w.author.email]), [["characters/w-s-bitcoin/character.json", "b1", "100+w-s-bitcoin@users.noreply.github.com"]]);
  // The App's JWT is its own, signed with its key; the token asked for is one repository's contents.
  const [head, claims, signature] = gh.jwts[0].split(".");
  assert.equal(JSON.parse(Buffer.from(claims, "base64url")).iss, "7");
  assert.ok(createVerify("RSA-SHA256").update(`${head}.${claims}`).verify(KEY.publicKey, Buffer.from(signature, "base64url")));
  assert.deepEqual(gh.tokens, [{ repository_ids: [555], permissions: { contents: "write" } }]);
  // Too soon for another save.
  assert.equal((await saving(env, me, { handle: "w-s-bitcoin", base: digest, character: next })).status, 429);
});

test("character repos: Save refuses a stale base, a push the island has not read, a file not the player's, and a repository without the App", async (t) => {
  const s = setup(t), { DB, env, gh, me } = s;
  withApp(t, s);
  await syncRepository(env, me, { force: true });
  const again = () => DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 60, acted_at = acted_at - 60").run();
  const next = JSON.parse(CANONICAL); next.character.display = "Dressed";
  again();
  assert.equal((await saving(env, me, { handle: "w-s-bitcoin", base: "0".repeat(64), character: next })).status, 409);
  // Pushed meanwhile: read first, and the page's base is no longer the newest.
  again();
  const pushed = revise(gh, 3);
  const stale = await saving(env, me, { handle: "w-s-bitcoin", base: DIGEST, character: next });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).digest, pushed);
  assert.equal(gh.writes.length, 0);
  // Someone else's character.
  again();
  const theirs = JSON.parse(CANONICAL); theirs.character.github = "someone";
  assert.equal((await saving(env, me, { handle: "w-s-bitcoin", base: pushed, character: theirs })).status, 422);
  // The App not installed: where to install it.
  again(); gh.installed = false;
  const install = await saving(env, me, { handle: "w-s-bitcoin", base: pushed, character: next });
  assert.equal(install.status, 403);
  assert.equal((await install.json()).install, "https://github.com/apps/ooga-booga-land/installations/new");
  // Not set up at all.
  assert.equal((await saving({ ...env, CHARACTER_APP_KEY: "" }, me, { handle: "w-s-bitcoin", base: pushed, character: next })).status, 503);
});
