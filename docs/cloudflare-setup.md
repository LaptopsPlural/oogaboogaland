# Cloudflare setup

The island runs as two Cloudflare Workers in the account `1e5c1e8f7c343bf6cabced151b1ae2c6`. Each serves the staged site (`npm run build:site` → `_site/`) from static assets plus GitHub sign-in on D1, the island room and voice (see `docs/auth-and-presence.md`):

| Worker | Address | Config | Deploys |
|---|---|---|---|
| `oogaboogaland-staging` | https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev | `wrangler.staging.jsonc` | on every merge to `rock`, or by hand (`cloudflare-staging.yml`) |
| `oogaboogaland-production` | https://oogabooga.land (www redirects there; the workers.dev address serves the page signed out) | `wrangler.production.jsonc` | by hand on `rock` (`cloudflare-production.yml`) |

The two share code and nothing else: each has its own D1 database, room, OAuth App, Realtime app, secrets and rate-limit counters. Everything below is done once per Worker.

Ooga Chat (`ooga.chat`) has two more Workers of its own, `ooga-chat-staging` and `ooga-chat-production`, with their own D1, OAuth apps and counters (2010–2014, 1010–1014), and a private binding into these two (`ChatBridge`). Their resources, flags, secrets and runbook are in `docs/ooga-chat-backend.md`. On these Workers the bridge's switch is the var `OOGA_CHAT_FEATURES`, empty until the release runbook turns it on.

## What exists, per Worker

| Thing | Name | Set where |
|---|---|---|
| D1 database | `oogaboogaland-staging`, `oogaboogaland-production`; accounts, Tess and shared game high scores | `d1_databases` (`database_id`), migrations in `worker/migrations` |
| Rate limiters | `AUTH_LIMITER` 10 sign-ins a minute per IP; `ROOM_LIMITER` 20 room connections and `VOICE_LIMITER` 120 voice calls a minute per player; `VOICE_ICE_LIMITER` 6 TURN credential requests per minute per player; `TESS_LIMITER` 5 questions to Tess a minute per IP; `HIGHSCORE_LIMITER` 120 public score reads per IP or submissions per account per minute, on separate keys; `GAME_LIMITER` 20 hosted-game connections a minute per player; `GAME_WATCH_LIMITER` 60 hosted-game watcher connections a minute per IP | `ratelimits` (staging namespaces 2001–2009, production 1001–1009) |
| Durable Object | `Room`, one named `island`; `GameHost` (binding `GAMES`), one a hosted game's instance, named only from `worker/src/games.js` (`docs/game-host.md`), with `/game/*` in `run_worker_first`. Optional vars: `GAME_LOCATION_HINT`, the region a new instance is made in (else near whoever first connects, and it stays there), and on staging `GAME_DEBUG_IDS` | `durable_objects`, `migrations` (v1 `Room`, v2 `GameHost`) |
| Durable Object inspector | `Inspector` (binding `INSPECTOR`), one named `global`, migration `v3`, with `/inspect` in `run_worker_first`. Off until the optional secret `INSPECTOR_IDS` names the numeric GitHub ids that may open `<site>/inspect` (`wrangler secret put INSPECTOR_IDS --config wrangler.<env>.jsonc`; unset, empty or malformed: off, and no object reports). See "The Durable Object inspector" in `docs/auth-and-presence.md` | `durable_objects`, `migrations` |
| Cron | daily 04:00 UTC, purges expired sessions and Tess's questions not asked for 90 days | `triggers` |
| Service binding | `DONATIONS` → `bananapayserver-staging`'s `PageApi` on staging, `bananapayserver-production`'s on production; `OOGATRON` → `oogatron` on both, for the contributor stats behind the sign-in fallback and the audience's speaker order (a Worker cannot fetch another of its own account's `workers.dev` addresses) | `services`, with `/donations/*` in `run_worker_first`. The bound Worker must exist before a deploy carries the binding |
| Vars | `SITE_ORIGIN`, `GITHUB_CLIENT_ID`, `REALTIME_APP_ID`; optionally `TESS_DAILY_CENTS` (Tess's daily cap, 50 when unset) and `STUDIO_HOST_IDS`, the comma-separated numeric GitHub ids that may host DSB Studio (unset, empty or malformed: nobody; see `docs/dsb-studio-session.md`) | `vars` |
| Worker secrets | `GITHUB_CLIENT_SECRET`, `REALTIME_SECRET`; optionally `ANTHROPIC_API_KEY` for Tess's answers, and `GITHUB_TOKEN`, a fine-grained token with no repository permissions (public read only) that lifts the totems' GitHub scans from 60 requests an hour per Cloudflare address to 5,000 for the token. Merge Rock's feed (`/api/repo-totems`) needs it outright: it asks GitHub's GraphQL API, which takes no anonymous requests, about all of the island's repositories in a few queries a scan (well under a hundred points an hour), and without the token it answers closed and the island's totems stay dark. Give each Worker its own token: `/api/totems` has no limiter, and the Cache API keeps a scan for six minutes only in the data centre that ran it (on `workers.dev` as on the custom domain), so a token shared with production would also pay for staging's scans from every data centre that serves it. Fine-grained tokens expire (the default is 30 days): set a reminder, or the longest expiry GitHub allows. An expired or revoked token answers 401 and the scan carries on unauthenticated, so the totems keep working on the shared 60 an hour until the secret is replaced | `wrangler secret put` |
| Realtime SFU app | `oogaboogaland-staging`, `oogaboogaland-production` | Realtime → Serverless SFU |
| GitHub OAuth App | one per Worker, no scopes | the OogaBoogaX org's Developer settings |
| GitHub repo secret | `CLOUDFLARE_API_TOKEN` | OogaBoogaX repo Settings → Secrets and variables → Actions |

## Who administers it

Workers, databases, rooms, rate limiters, secrets and Realtime apps belong to the account, so any of its Super Administrators (or Administrators) can change, redeploy or rotate them whoever created them. Two things are tied to an owner, so they live where they outlast any one person:
- The deploy token is an **account-owned** API token (Manage Account → Account API Tokens), not a personal one.
- The OAuth Apps belong to the **OogaBoogaX** GitHub org, where every org owner can manage them.

Secrets cannot be read back once set; keep the OAuth client secrets, Realtime app secrets and the Anthropic key in a shared password manager. A lost one is regenerated and set again.

## One-time setup, per Worker

Run from `worker/` after `npm ci`, logged in with `npx wrangler login` as a member of the account (`npx wrangler whoami` lists it). `<env>` is `staging` or `production`.

1. **D1.** `npx wrangler d1 create oogaboogaland-<env>`; put its id in `database_id` (wrangler may offer to add a second binding: keep only `DB`).
2. **GitHub OAuth App** (OogaBoogaX → Settings → Developer settings → OAuth Apps → New): homepage `https://oogaboogaland-<env>.wickedsmartbitcoin.workers.dev`, callback `https://oogaboogaland-<env>.wickedsmartbitcoin.workers.dev/auth/callback`. Put the client id in `vars.GITHUB_CLIENT_ID`, then `npx wrangler secret put GITHUB_CLIENT_SECRET --config ../wrangler.<env>.jsonc`.
3. **Voice.** dash.cloudflare.com → Realtime → Serverless SFU → Create `oogaboogaland-<env>`; put the App ID in `vars.REALTIME_APP_ID`, then `npx wrangler secret put REALTIME_SECRET --config ../wrangler.<env>.jsonc` with the App token. Without it **Join voice** says voice is unavailable and everything else works.
   For UDP-blocked networks, create a separate Realtime TURN key per environment and set `REALTIME_TURN_KEY_ID` and `REALTIME_TURN_TOKEN` as Worker secrets. Configure staging first. To exercise renewal quickly on staging, temporarily set `REALTIME_TURN_TTL` to `300` (accepted range 300–7200 seconds; default 7200), then restore the default after testing.
4. **Tess's answers** (optional). An Anthropic API key from a workspace with a monthly spend limit, one key per Worker: `npx wrangler secret put ANTHROPIC_API_KEY --config ../wrangler.<env>.jsonc`. Without it `/api/tess` answers `closed` and Tess says only what the page knows by itself.
5. `npm run deploy:<env>`: builds `_site`, applies the D1 migrations and deploys.
6. **Deploy token**, once for both: Manage Account → Account API Tokens → Create, with *Workers Scripts → Edit* and *D1 → Edit* on this account. Save it in the OogaBoogaX repo as `CLOUDFLARE_API_TOKEN`.

## The oogabooga.land domain

The zone `oogabooga.land` is in this account. Production serves the apex as a Worker Custom Domain (`routes` in `wrangler.production.jsonc`). `www` is a proxied DNS record (`CNAME www → oogabooga.land`) that a Redirect Rule in the zone (Rules → Redirect Rules, "Redirect from WWW to root", 301, keeping the path and query) sends to the apex; it never reaches the Worker. `SITE_ORIGIN` is `https://oogabooga.land`, and the production OAuth App's homepage and callback match it (`https://oogabooga.land/auth/callback`): sign-in cookies belong to that host alone. A Custom Domain can't be created over an existing DNS record for the same name, so a record left over from another host is deleted first. A deploy that changes `routes` needs *Zone → Workers Routes → Edit* on `oogabooga.land` in the deploy token.

## Every deploy

`cloudflare-staging.yml` runs on every push to `rock`: each merge, but not the artifact job's `[skip ci]` commit (the portable page and any reconciled contributors), which reaches staging with the next merge. Once that run succeeds, `ooga-chat-staging.yml` deploys Ooga Chat's staging edge from the same commit, so its bridge never runs ahead of the island's. Either can also run by hand on any branch (Actions → Deploy Cloudflare staging → Run workflow), and that deploy lasts until the next merge replaces it. `cloudflare-production.yml` runs only by hand on `rock`: Actions → Deploy Cloudflare production → Run workflow. Merging never deploys production. Each takes a fresh jumbotron snapshot, runs `npm run build:site`, installs the Worker's locked dependencies (`npm ci --prefix worker --omit=dev`, the Anthropic SDK its bundle imports), runs the Worker's checks, applies D1 migrations and deploys. Every deploy drops live sockets, and clients reconnect on their own: both configs pin `durable_objects.code_update_strategy` to `immediate`, so each active Durable Object takes the new code at once instead of Cloudflare's default of up to 5 minutes on the old code while it waits to hibernate. Removing that line brings the deferred default back, and then a deploy may not drop sockets at all. These workflows are the normal deploy path: keep Workers Builds (a Worker's Settings → Build) disconnected and don't deploy from the dashboard, or a second deploy can replace the Worker and drop its secrets. If GitHub Actions is unavailable, the README documents the emergency laptop deployment procedure.

For the Inspector rollout (#643, then #640), first deploy and verify any already-merged changes on staging and
production before merging #643. Otherwise those changes would share its irreversible class-creation deployment.
Then merge #643 alone, deploy staging and verify the existing site and room still work, and deploy production.
Record each successful deployment's commit and Worker version: these are the rollback targets for part 2.
Only then merge #640. On its staging deployment, verify the `INSPECTOR_IDS` access gate, the island room's card,
reconnect reporting and voice before production. Deploy the site and Worker together through the workflows above.
Rolling back part 2 keeps the `Inspector` class and migration `v3`; it does not remove the namespace. Any later class
migration uses a new tag (`v4` or later), never a rewritten `v3`.

Production's `DONATIONS` binding to `bananapayserver-production`'s `PageApi` and `/donations/*` in `assets.run_worker_first` must be committed to `rock` before deploying; a live-only binding is replaced by the checked-out config. The Worker's donation checks enforce both before the workflow deploys.

On `bananapayserver-production`, keep `PILE_START=0` and `PILE_EAT_PER_HOUR=0` as Cloudflare secrets, set with `wrangler secret put` in that repository. Normal Wrangler deploys preserve secrets absent from the config, so these settings stay out of `vars` and need no deploy-time reset. Donation records and donor totals live in its D1 database, and the corrected pile lives in its existing Durable Object namespace; keep both resource identities and migrations intact. `PILE_START` initializes a new pile only, so never use it to re-credit a donation already recorded.

## Local development

```sh
cp worker/.dev.vars.example .dev.vars   # at the repo root, next to the wrangler configs; fill in the local OAuth App
cd worker
npm run migrate:local
npm run dev                             # http://localhost:8787, with the staging config
```

The local OAuth App has homepage `http://localhost:8787` and callback `http://localhost:8787/auth/callback`. `npm run dev` builds `_site/` and passes `--local-upstream localhost:8787`, so the Origin check sees the local address. Local D1 and the room live in `.wrangler/` and never touch staging.

Shared game records use this same database through `0003_highscores.sql`: one JSON high-score
row per game, public reads and signed-in submissions. No additional D1 resource is required.
Apply local migrations before previewing the boards; the staging and production workflows
apply them before deploy as usual. See [Shared game high scores](highscores.md) for the game
inventory, duplicate machine IDs, identity lifecycle and rollout checks.

To show production donation totals and the leaderboard with the local page, sign in to
Wrangler and run this from the repository root:

```sh
npm --prefix worker run dev:live-donations
```

Open `http://localhost:8787`. `wrangler.local-donations.jsonc` serves the current local build
and connects only `DONATIONS` remotely, to `bananapayserver-production`'s `PageApi`. Sign-in
and the room use local storage; optional local OAuth and voice credentials still come from
`.dev.vars`. Viewing totals does not require sign-in. The donation kiosk in this preview
uses real production invoices. Use this config only with `wrangler dev`, never deploy it.
If using local sign-in, first apply its local schema with
`wrangler d1 migrations apply DB --local --config wrangler.local-donations.jsonc`.

The feed reflects the currently deployed backend. The independent sats leaderboard requires
bananapayserver's donor-sats migration and updated feed to be deployed; starting this local
preview does not deploy either.

## TURN staging acceptance

Use two distinct eligible contributor accounts, both driving Oogas in the same voice region. Block UDP in the test browsers, join voice, and verify a selected relay candidate over TLS/TCP port 443 on both publish and receive connections, with audible sound in both directions. With staging TTL 300, keep the call past five minutes and verify fresh connections/credentials, continued two-way audio and preserved mute. Repeat receive-only and leave/rejoin. Record browser versions, deployment revision and observed gaps; mocked signalling checks do not establish live relay connectivity.

Renewal fetches new credentials while the old connections are still active, then rebuilds using those credentials. A failed fetch leaves the call running and retries in 60 seconds; stopping during a fetch cannot resurrect voice. The SFU still uses one publication per account, so this is not overlapping audio sessions or a guarantee of gapless renewal.

Capture `BL.voice.inspect().relayRenewals` before closing the page. It holds the last eight renewals: credential-fetch time, rebuild time, first replacement receive-track event, peer count, mute state and outcome. `firstTrackMs` is measured from the start of rebuilding and stays null when no remote track arrives. A track event and successful signalling do **not** prove audible sound or RTP continuity: measure audible gaps separately on both staging clients and compare with these timings. No credentials, candidates/IP addresses, conversation content, storage or network telemetry are added.

## Valhodl's music (R2)

Valhodl's music is not in git or the staged site: `src/js/keep-music-data.js` names each track (`<name>-<hash>.mp3`), the page fetches `/media/keep/<file>`, and the Worker answers it from the private `KEEP_MUSIC` bucket (`worker/src/lecture-audio.js`), as it answers lecture recordings from theirs.

- Each bucket is made once, before the first deploy that binds it (a deploy fails on a binding to a bucket that does not exist). From `worker/`: `npx wrangler r2 bucket create oogaboogaland-staging-keep-music` and `npx wrangler r2 bucket create oogaboogaland-production-keep-music`.
- The tracks live in the gitignored `untracked/keep-music/`. `node scripts/keep-music.mjs` lists them; `node scripts/keep-music.mjs --import <name> <file.mp3>` brings one in or replaces one and rewrites its line in the manifest.
- Before a deploy that names new tracks: `npm --prefix worker run keep-music:staging` (or `keep-music:production`). It checks each file against the hash in its name and skips one the site already serves. `keep-music:local` fills the bucket `npm run dev` uses.
- A track the bucket does not hold is silence in the land, nothing more. The portable page opened from disk has no music.
