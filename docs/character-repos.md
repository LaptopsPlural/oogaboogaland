# Characters from contributors' own repositories

Status: the baked format, its validator, the repository reader, the Worker's side and saving from the studio are
built, and one character has moved: w-s-bitcoin's Ooga is read from
[w-s-bitcoin/ooga-characters](https://github.com/w-s-bitcoin/ooga-characters). The Worker's side is on in staging and
production (`CHARACTER_REPOS`), each with its own GitHub App for saving from the studio (Saving from the island,
below). New players start here: their Ooga goes to their repository and one joining file to the cast. Still to do: a
"Check now" button in the page, the studio changing a joined Ooga's body and colours (its code is not in the cast,
so only its hat, mask and pet's size change there), and the body version
rules (Body versions and lands, agreed and not yet built). How a contributor's
agent sets one up is section 10 of [make-your-ooga.md](make-your-ooga.md).

## What exists now

- `src/js/character-baked.js`, shared unchanged by the page and the Worker: `validate` (the whole check),
  `restore` (a baked file back into the template `models.templateFor` returns), `bake` and `entry`.
- `npm run character:bake -- <handle> [out.json]`: builds a character from `src/characters/` in the suite's Chrome and
  writes it baked, checked by the same validator.
- `node scripts/character-repo.mjs <owner>/<repository>`: reads a repository at its head commit, checks the manifest,
  each file and that every character belongs to the repository's owner, and writes `src/characters-baked/<handle>.json`
  with its provenance in `src/characters-baked/sources.json` (repository and owner by numeric id, and the commit).
- The build joins `src/characters-baked/` into the cast beside `src/characters/`. A baked file beside a code file for
  the same handle is that character's published revision, worn over its code (`characters.publish`); one alone is the
  character. Each code file's SHA-256 rides with it (`characters.setSource`), and the identity check counts baked owners.
- All 70 characters of the cast bake, pass the validator and restore to the same nodes, meshes, heads and pixels as
  their builders make (vertices are kept at 32 bits, the precision the renderer draws). Sizes: median 282 KB, the
  largest (Bitcoin-Bill) 1.45 MB; 24 to 88 KB over the wire with brotli.
- `worker/src/character-repos.js` (migration `0022_character_repos.sql`), on while `CHARACTER_REPOS` is "1":
  - Nothing is linked by hand: the repository is `<login>/ooga-characters`, public, on the player's own account, found
    by that name and then followed by GitHub's numeric id (a rename keeps it; a transfer, deletion or turning private
    withdraws everything it published). `GET /api/characters/repo` says what was read for the signed-in account;
    `POST /api/characters/repo/sync` is Check now.
  - Reading: on sign-in; at once on a push, from the island App's webhook or the repository's own
    (`POST /api/characters/push`, unsigned, limited per address and used only as a nudge: it names a repository the
    Worker already reads, by id, and the Worker reads it from GitHub as always, at most once every 10 s an account; a
    repository not found yet is found on sign-in, never from a nudge); about once a minute from the island room's
    existing sweep for connected players with a repository (at most four a sweep, the longest unread first, after the
    sweep's evictions); and from `/api/me` at most every five minutes. A known repository costs one conditional request for its
    head commit by id (a 304 while nothing was pushed, which GitHub does not count against the token's limit); who owns
    it and whether it is public is checked again when that moves and at least daily. An account with no such
    repository is looked for again on sign-in or once a day, one request. An unchanged
    repository costs one conditional request (a 304). Each character must pass the validator, belong to the owner's
    login, already be in the island's cast as that login's (a new Ooga joins with one small plain-data pull request,
    a joining file, section 8 of make-your-ooga.md), and not be published by another account. A file that fails keeps its last good revision and the reason
    is shown in `error`; a character the manifest stops naming is withdrawn.
  - Storage: the canonical JSON gzipped in D1 by its SHA-256, not R2 (Bitcoin-Bill is 271 KB gzipped, well inside a
    row). Deleting the account deletes the link and everything it published.
  - Public: `GET /api/characters/published` (the list, at the edge for 30 s) and `/api/characters/published/<digest>`
    (the file, gzipped and immutable). The room's `charactersPublished` tells every live page of a change.
- `src/js/character-live.js`: a page whose Worker reads repositories reads the list once and the room's notices after,
  fetches a revision it lacks by digest, checks it with the same validator and puts it in the registry. The page's
  built copy carries its digest, so a page built from the published file fetches nothing. The visitor's own Ooga and
  every other player's are rebuilt in place on their next equipment pass when the new build has the same shape (new
  meshes, colours or proportions); a revision that adds or removes parts (a hat drawn on, a pet) is built anew where
  each body stands, the visitor's own Ooga, its NPC copies and other players' copies alike, in the same frame and with
  a brief sparkle, so everyone sees it without a reload or a change of zone.
- A baked revision records what it was made from (`made`: the SHA-256 of the cast's code file and the wardrobe it
  wore). Where a page has that same code (`reproducible`), the revision is that code wearing that look, so the wardrobe
  works on it as on any Ooga: a change is built from the code with the new look. A revision made from other code is
  shown as baked, and only what goes on over it can change: shared hats (measured on its head, never the per-handle
  fittings reviewed on its code), a mask and a pet's size.

## Saving from the island

Both ways, with the repository the one place the look is kept:

- **The repository to the island.** A push (by hand, or a contributor's agent baking anew) reaches every page through
  the webhook, the sweep and `/api/me`, as above.
- **The island to the repository.** In the studio, Save on a character its owner publishes from their repository (or
  has a repository for) bakes the Ooga as it is now dressed, in the page, from the cast's own code of it
  (`characterWardrobe.bake`, which records `made`), and sends it to `POST /api/characters/repo/save` with the digest it
  was editing. The Worker checks it as it checks a file read from the repository, reads the repository first if it has
  moved since (so a push not yet read is never written over), refuses with 409 when the character is no longer at that
  digest (the studio then shows the newest), commits `characters/<handle>/character.json` as the player (their no-reply
  address as author) and adds the handle to `ooga.json` if it is missing, then reads the repository at once. The
  room's notice brings the new revision to every page round them. At most one save every 10 s an account.
- **What is kept where.** The look (body, height, colours, head pieces and paint) is the repository's. The hat, mask, a
  pet's size and the weapon go on over it and stay with the account, as for everyone (`characterWardrobe.EQUIPPED`):
  a published Ooga's own look slots saved with the account are not worn.
- **Writing needs the island's GitHub App.** The Worker reads public repositories with its own token, which writes
  nothing. To save from the studio a player installs the App once on `ooga-characters` alone (GitHub asks which
  repositories; nothing else is touched). Each save asks GitHub for a token good for an hour, limited to that one
  repository and its contents, and lets it go; no token is stored. Without the App the studio says where to install it,
  and the repository still takes pushes by hand.

Setting up the App (once, by the maintainer):

1. github.com → Settings → Developer settings → GitHub Apps → New GitHub App. Name it (its slug is the
   `CHARACTER_APP_SLUG`), homepage the site, no callback URL, webhook active with URL
   `<site>/api/characters/push` (no secret: a push is only a nudge), and Repository permissions **Contents: Read and
   write** (Metadata read-only comes with it); subscribe to **Push** events; installable on **Any account**.
2. Generate a private key and put it in the Worker: `wrangler secret put CHARACTER_APP_KEY` (the .pem as GitHub gives
   it, PKCS#1 or PKCS#8). The App's id and slug are not secret: they are vars in the environment's Wrangler config
   (`CHARACTER_APP_ID`, `CHARACTER_APP_SLUG`). Each environment has its own App, since an App has one webhook URL:
   staging's is [obl-characters-staging](https://github.com/apps/obl-characters-staging) and production's
   [obl-characters](https://github.com/apps/obl-characters), both under the OogaBoogaX organization. The App's own webhook means a player who
   installs it needs no repository webhook of their own.


Today every character is a file in `src/characters/`, merged through the bundle
PRs (`docs/character-bundles.md`). Plain data merges itself each night. Custom code,
about half the cast, waits 24 hours and then for a maintainer to read and approve
it, because that code runs in every visitor's browser.

This proposal hands each character to the person it belongs to. A contributor keeps
their characters in a GitHub repository of their own, built to one standard. The
island reads it when they sign in and shows the change to everyone around them. No
maintainer approves anything. The rules are strict enough, and simple enough to
check, that a small validator is the whole review.

## The one idea that makes it safe

**The island never runs a contributor's code.** It accepts only *baked* characters:
plain data that the game's own code draws and animates. A contributor may write as
much code as they like to make their Ooga, in their own repository, with our kit,
on their own machine or in their own GitHub Actions. What reaches us is the output:
meshes, colours, look fields, voice lines and switches from a fixed list.

Data can be checked completely, quickly and deterministically. Code cannot. So the
server's work is one validator over one file, and an approval is never needed.

## The repository standard

A contributor keeps one public repository, `<login>/ooga-characters`, on their own GitHub account. Its layout:

```
ooga.json                      the manifest
characters/<handle>/
  character.json               the baked character, the only file the island reads
  src/                         optional: whatever the contributor builds it from
.github/workflows/ooga.yml     optional: our template that bakes and checks on push
```

`ooga.json`:

```json
{
  "standard": 1,
  "characters": ["satoshi-ooga"]
}
```

- **Finding it.** The repository is always `<login>/ooga-characters` on the contributor's
  own account, so nothing is linked by hand: making it is the opt-in. The Worker finds it
  by that name, then records its numeric repository id and checks the owner's numeric
  account id, so a rename keeps it and a transfer cannot hand a character to someone else.
- **One character.** An account publishes exactly one character, its own Ooga, under the
  handle the island's cast keys to its login (Body versions and lands, rule 1).
- **Public and pinned.** The island reads the repository at an exact commit SHA. A
  published revision is that commit's `character.json`, stored by its digest.

## When the island reads it

On sign-in, on a push (its webhook), about once a minute while the contributor is on the island, and on a "Check now" press, the Worker makes one conditional
request for the default branch's head commit (an ETag, so an unchanged repository
costs nothing against the rate limit). Unchanged: done. Changed: it fetches
`ooga.json` and each `character.json` at that commit, validates them, and stores each
valid one in R2 under its digest with a D1 row (account, handle, digest, body
version, commit). An invalid file changes nothing: the last good revision stays, and
the contributor sees the validator's message in the studio.

A plain repository webhook, which a contributor's agent adds with one `gh api` call, tells the Worker of a push at
once. It carries no secret and is never believed: it only says which repository to read.

## Showing it to everyone

- **Players nearby.** The room already tells pages about bodies and equipment. It
  adds the character's revision digest. A page that lacks that digest fetches it once
  (a few KB to a few tens of KB, cached by digest, immutable), then swaps the Ooga on
  its next frame, as the wardrobe already does. Nearby players might see the old look
  for a moment.
- **Everyone else, and offline Oogas.** The roster's NPCs need every character
  without anyone being online. Each deploy bakes the current published set into the
  page, as `characters.gen.js` does today. Between deploys, the page reads one small
  list of digests that changed since its build (`/api/characters?since=<build>`),
  served through the edge cache. This is the catalog of #831, fed by repositories
  instead of the bundle PRs.
- **UX.** First load is the same as today. A change arrives within a sign-in or a
  push, not at the next midnight bundle or approval.

## The baked format

`character.json` is canonical JSON, a few rules wide:

- `standard` and `body`: the repository standard and the **body version** it was
  baked against (see Body versions and lands).
- `handle`, `display`, `joined`: as today's character files.
- `look`: the documented look fields only (skin, hair, fur, height, build and the
  listed flags).
- `parts`: one mesh per named part of that body version (`head`, `headClosed`,
  `torso`, `upperArmL`, `foreArmL`, `handL`, ..., `club`, `hat`, and the attachment
  points the body version lists). Each mesh is vertices and faces with colours from
  a palette, in the part's own frame, the frame the game animates. No part may reach
  past its envelope in that body version (a torso cannot be a wall, a hat cannot be a
  tower).
- `behaviours`: switches from a fixed list the game's own code implements:
  `petRidesHat`, `skater`, `gasMask`, `stoneAxe`, `nunchaku`, a worn jetpack, a pet
  with legs... A new behaviour is a game change we make once, and then anyone can
  turn it on.
- `voice`: the poke line and idle lines.

Nothing else. No functions, no URLs, no fields the standard does not list.

## Airtight, cheap rules

One validator, shared unchanged by the Worker, the studio and a contributor's own
check, as `chat-policy.js` and `reaction-policy.js` are shared today. A contributor
who passes it locally passes on the server. It checks:

1. **Shape.** Exactly the listed fields and types; total size at most 2 MiB (`LIMITS` in
   `character-baked.js`).
2. **Geometry.** Finite numbers, every vertex within 6 m of its part's origin (per-part
   envelopes for each body version are still to come), faces only indexing real
   vertices. Per character: at most 120,000 vertices and 80,000 faces, so no Ooga costs
   much more to draw than the most detailed one today.
3. **Behaviours.** Only listed switches, with their documented parameters in range.
4. **Text.** `display` and voice lines pass the existing character text screen,
   lengths capped.
5. **Identity.** The handle is the account's own reserved handle; the body version
   is one the island supports.

All of it is a single linear pass. Nothing is run, rendered or judged by hand.

What the validator cannot catch (a crude shape, an offensive picture made of blocks)
is handled after the fact, as chat is: a report button, and maintainer tools to hide
a revision, roll a character back, or ban an account's publishing. Rollback is cheap
because every revision is kept by digest.

## Budgets and tiers

Every limit is a budget the validator checks, and budgets can differ by account: a free allowance, with paid
subscriptions given more. What a budget should measure is what a character costs everyone else, since every player near
it downloads it and every page draws it:

- **Detail** (vertices and faces), which is the cost on every viewer's GPU. This is the budget worth tiering. Today's
  median Ooga is a sensible free amount; the cap above, about Bitcoin-Bill, is the most any tier should reach.
- **Bytes**, which follows detail closely and costs download and storage.
- **Revisions per day**, which cost storage and review attention. Characters per account are not a budget: every account has one.

Two things stay the same for every tier, so paying buys detail, not an advantage: the body's size and reach (its
envelope), and the switches it may turn on. A crowded place can still draw distant or numerous Oogas at lower detail
whatever their tier. The account's tier comes from the server, never from the file: the validator takes the budget as
an argument.


## Body versions and lands

This is the rule every character and every land follows. It is agreed; the parts marked *to build* are not code yet.

### Terms

- A **body version** is the contract a character is baked against: its parts, their frames and envelopes, its
  attachment points and the behaviours it offers. Versions are named `hero-1`, `hero-2`, ... and ordered by that
  number. `hero-1` is today's modelled body (`BODY` in `character-baked.js`).
- A **revision** is one published `character.json`, stored by its digest. It names exactly one body version.
- A **land** is anything that draws players' Oogas: each scene of the island, an integrated scene, and an independent
  land that chooses to draw OBL characters from the public published files.
- The **default Ooga** of a body version is the look hashed from the account's login at that version, as a new
  player's is today. It is never stored, so every land can make it.

### The rules

1. **One character per account.** `ooga.json` names exactly one character, the one the island's cast keys to that
   login. Pets, costumes and seasonal looks are the wardrobe's, not extra characters. The validator refuses a manifest
   that names more than one.
2. **The island keeps one revision per body version.** For each account it keeps the current revision and the last
   good revision at every older body version that account ever published (its **shelf**). Publishing at `hero-3`
   never deletes the `hero-2` revision; a newer `hero-2` push replaces the old `hero-2` one. Withdrawing the character
   (the manifest stops naming it, the repository goes private, is deleted or is transferred) withdraws the whole shelf.
3. **A land declares which body versions it can draw, and two choices.** Nothing else about versions is a land's to
   decide or to code:

   ```js
   bodies: {
     oldest: "hero-1",      // the oldest body version it draws
     newest: "hero-2",      // the newest
     older: "upgrade",      // a character older than "oldest": "upgrade" (default) or "default"
     newer: "previous",     // a character newer than "newest": "previous" (default) or "default"
   }
   ```

   An island scene sets it on its scene object (a scene without one draws what the island draws). An independent land
   that draws OBL characters puts it in its `cave-connection.json` and its directory entry.
4. **One shared function decides what is shown.** `resolve(shelf, land)` (*to build*, in a shared module both the page
   and the Worker load, as `character-baked.js` is) returns the revision to draw and why:

   | The account's current revision is... | The land draws... |
   |---|---|
   | within `oldest`..`newest` | the current revision |
   | newer than `newest`, `newer: "previous"` | the newest revision on the shelf within the range; if there is none, the default Ooga at `newest` |
   | newer than `newest`, `newer: "default"` | the default Ooga at `newest` |
   | older than `oldest`, `older: "upgrade"` | the current revision run through the upgrade steps up to the newest version within the range; if a step is missing, the default Ooga at `newest` |
   | older than `oldest`, `older: "default"` | the default Ooga at `newest` |

   No land writes its own fallback. Every land showing the same player the same way is the point: a player who walks
   from one land into another sees their Ooga change only where those lands' ranges differ.
5. **Whoever ships a new body version ships its upgrade step.** A new version `hero-N+1` comes with
   `upgrade["hero-N"]`, a pure function from a `hero-N` revision to a `hero-N+1` one (an extra joint moves with its
   parent, a moved attachment point is moved), or with an explicit `null` and the reason in its spec, in which case
   older characters fall to the default Ooga in lands that no longer draw `hero-N`. Steps chain. There are no downgrade
   steps; the shelf covers a land that is behind.
6. **The island's support window.** The main island draws a body version for at least six months after its successor
   ships, and the version's spec states the date it ends. The studio warns an owner from 60 days before, and offers
   Upgrade. Other lands set their own range, and say so in their declaration.
7. **A player is told.** Where a land draws a fallback, the player's own tooltip and the studio say which (shown as
   your `hero-1` Ooga here; shown as your default Ooga here, and why), so nobody wonders where their look went.

### What changes where (to build)

- **Shared module** (`character-versions.js`): `BODIES` in order, each with the date it shipped, its support end and
  its upgrade step; `resolve(shelf, land)`; the land declaration's validator.
- **Validator** (`character-baked.js`): accept any body version in `BODIES`, not only `hero-1`; refuse a manifest with
  more than one character.
- **Worker** (`character-repos.js`): keep one row per account and body version in `character_published`; the published
  list gives each handle its shelf (`{ handle, current, shelf: { "hero-1": digest, ... } }`); the room carries the
  shelf's digests rather than one.
- **Page** (`character-live.js`): resolve each Ooga against the active scene's declaration, and resolve again when the
  scene changes.
- **Checks:** a suite check that every scene's declaration (or the island's) is valid and that `resolve` is the only
  path from a shelf to a drawn Ooga; a check that each body version but the first has an upgrade step or a stated
  `null`; the directory's validator refuses an entry that draws OBL characters without a declaration.

## The kit and the studio

- The bake tool is ours, versioned with the body version: today's
  `models.buildCaveman`, `hero-body.js`, `dress` hooks and the build kit `k`, run
  once on the contributor's side to produce `character.json`. Their code runs only
  there.
- The studio is the friendly path: edit, preview and Save, which commits to the
  player's repository through the island's GitHub App (Saving from the island).
- `docs/make-your-ooga.md` becomes "make your Ooga repository": create it from our
  template repository, edit, check, push.

## Moving the current cast

1. Build the baked format, the validator and the bake tool for the current body
   version. Bake all 58 existing characters with them, as a check that the format
   carries everything the cast does today. A character it cannot carry shows which
   behaviour needs adding to the list.
2. Ship the reading side behind a switch: the island reads baked characters from the
   page and from R2, and the room carries revision digests.
3. Open linking. Each existing contributor gets a template repository already holding
   their baked character, to adopt when they like. Until they do, the in-tree
   version stays.
4. Once the cast has moved, retire the manual bundle lane, then the daily lane.
   `src/characters/` keeps only what has not moved.

## Costs and limits

- **GitHub.** One request a day for each signed-in account without a repository; one conditional request per read for one with it, a few more on a
  change, through the Worker's existing token.
- **Storage.** One D1 row per published character, its file gzipped (tens to a few hundred KB).
- **Room.** One digest per body record, sent only on a change.
- **Not covered:** a genuinely new kind of behaviour or movement still needs a game
  change from us. Looks, gear, colours, voice and existing behaviours never need a
  maintainer again.

## Open questions

- Does a contributor's own Ooga still need to be a contributor (a merged PR), or is
  linking a repository enough?
