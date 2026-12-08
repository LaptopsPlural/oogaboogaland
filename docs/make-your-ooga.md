# Make your Ooga

For a player and the AI helping them. If someone has asked you for a character in Ooga Booga
Land, in any words ("make me a character in Ooga Booga Land", "add me to the game", "make my
Ooga"), this page is the whole job: follow it in order, from section 1.

An Ooga lives in the player's own public GitHub repository, `<login>/ooga-characters`,
baked into plain data the island reads and checks (section 10). The player owns it and
changes it there whenever they like, with no review. One small pull request to
[OogaBoogaX/oogaboogaland](https://github.com/OogaBoogaX/oogaboogaland), a file of three
lines, adds them to the island's cast once; that is what lets them sign in. This page says
how to get the player set up, what to ask, how to build and show the Ooga on their own
computer, and how to send it. `AGENTS.md` (Adding things, A contributor) holds the full
build contract, [character-repos.md](character-repos.md) the repository's, and
[character-bundles.md](character-bundles.md) the intake rules; this page is the short way in.

Tell the player at the start what it takes from them, and do the rest yourself:

- make a GitHub account, if they have none, and approve one sign-in in their browser;
- answer a few questions at a time, and send a picture or two if they have them;
- look at their Ooga in the studio, a page on their own computer, and say what to change;
- say yes before anything is sent, once, when the Ooga is finished (section 8): it makes
  their repository and opens the joining pull request;
- install the island's GitHub App on that one repository, so the island's studio can save
  their look to it later (a click on GitHub, section 10);
- wait for it to go live: the joining pull request merges the next day, and the island
  shows their Ooga after its next deploy. Only then can they sign in (section 9). Until
  then they can visit [oogabooga.land](https://oogabooga.land) signed out.

Every change after that goes to their repository, and shows within seconds.

## 1. Get set up

Do this first, before the file. Every step runs on the player's own computer. Ask before
installing anything and before opening their browser. Never ask for a password, a token or
a code: the player types those into GitHub themselves.

**An agent that runs commands.** The studio, the check and the PR all run on the player's
computer. A chat assistant that cannot run commands there can still hold the interview
(section 2) and write the file, but say so plainly and offer the easy way on: a coding agent
that works on their computer (Claude Code, Codex or another), started in an empty folder with
the same request. A player who wants only plain data (section 4) can also send it from the
browser without seeing it first: on GitHub, in the repository's `src/characters` folder,
**Add file**, **Create new file** named `<login>.js`, paste the file, **Propose changes**, and
open the pull request. GitHub makes the fork and the PR in their name.

**A GitHub account.** The Ooga belongs to one: its handle is the account's login, only that
account (or a maintainer) can change it, and signing in on the island with it is what hands
the player their own Ooga to drive. Ask whether they have one. If not, they make it
themselves at [github.com/signup](https://github.com/signup): it is free, with their own
email and password, and the email confirmed. The login is their Ooga's name on the island
(a display name can differ), so suggest one they are happy to be called.

**Sign in on this computer.** GitHub's own tool, `gh`, signs them in once for everything
after:

```bash
gh auth status
```

If `gh` is missing, install it with their OK (`brew install gh` on a Mac,
`winget install --id GitHub.cli` on Windows, [cli.github.com](https://cli.github.com) for
the rest). If it says they are not signed in:

```bash
gh auth login --hostname github.com --git-protocol https --web
gh auth setup-git
```

Tell them what happens: a one-time code shows here, a page opens on github.com, and they
sign in there and type the code. That is all. If your shell cannot wait on a prompt, ask
them to run those two lines in their own terminal. Then ask GitHub who they are:

```bash
gh api user --jq .login
```

That answer is the handle. Use it, never a login typed in the chat, and show it to them to
check it is the account they mean: the intake takes the PR's author as the character's
owner, and refuses a file named for anyone else.

**The tools.** `git --version`, and `node --version` for Node 22 or newer. Install what is
missing with their OK (Node from [nodejs.org](https://nodejs.org), or `brew install node`).
Nothing else: there is no `npm install`.

**Their copy of the repository.** Players cannot push to OogaBoogaX's repository; every Ooga
arrives as a PR from the player's own fork:

```bash
gh repo fork OogaBoogaX/oogaboogaland --clone --default-branch-only -- --depth 1
cd oogaboogaland
git switch -c ooga/<login>
```

`--depth 1` fetches only the newest commit, about 100 MB in a few seconds. The whole
history is several times that, and an Ooga needs none of it.

A player who already has the clone: `git switch rock`, `gh repo sync`, `git pull`, then the
branch.

**Commits in their name.** The intake reads every commit that changes the file, and each
must belong on GitHub to the account that opens the PR; a commit whose author GitHub cannot
match to an account is refused. Set this clone, and not the computer's other settings, to
their GitHub no-reply address, which always matches:

```bash
git config user.name "$(gh api user --jq .login)"
git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
```

**Open the studio now.** With their OK, start it and leave it running in the background for
the whole session (section 7 says what it shows):

```bash
npm run character:studio -- <login>
```

With no file yet it shows the Ooga their login already gets, which is the place to start
the interview: this is you today; what should change?

## 2. Interview first

Do not write the file from one sentence. Ask a few questions at a time, in plain words,
never as a form, and wait for the answers.

**Pictures first.** Ask for anything to work from: a photo of themselves, their avatar, a
drawing, a character or an outfit they like. Several help, and front, side and back help
most. If you can see images, say back what you take from each (colours, hair, clothes, what
they hold, a pet) and check it with them; if you cannot, ask them to describe it. Without a
picture, offer the Oogas already on the island: the studio's list at the top right puts any
of them on the pad, and "like that one, but" is a good start.

Then, part by part, with the picture beside you:

- **Build.** A male or a female Ooga? (`build: "normal"` or `build: "slim"`.) The studio's
  **Female** button shows a file-less Ooga in the other build, and
  `npm run character:preview -- <login> <login>:slim` draws both as a still.
- **Body.** Skin, hair and fur colours; taller or shorter; a beard, a smirk, a plain nose or
  no face feature; bald or not; eye colour, and whether the eyes glow.
- **Outfit.** What they wear on the chest, hips, legs and feet.
- **Head.** Hair shape, a hat, a crown, glasses, earrings.
- **In the hand.** A club is the default. A sword, an axe, a staff, a guitar, a bouquet?
- **Company.** A pet at their heel? A bag, a shield, a pack?
- **Voice.** One line for when they are poked and up to 24 idle lines, 160 characters each.
  Ask what they are like and what they would say: a catchphrase, a joke, how they talk.
- **Name.** The handle is their GitHub login (section 1). A `display` name is cosmetic.
- **How long they will wait.** Their joining pull request merges on its own the next day,
  whatever their Ooga is drawn with, because the island draws it from their repository
  (section 8).

Before building, say the whole plan back in a few lines, sorted as section 3 sorts it, and
wait for a yes.

## 3. Sort every wish before you build

Tell the player which column each wish falls in, and offer the nearest plain-data choice
where a wish does not fit.

| | What it covers | How it reaches the island |
|---|---|---|
| **Plain data** | Colours, build, height, face, eyes, voice (section 4) | Baked into their repository |
| **Custom code** | Any shape the stock Ooga does not have: clothes, hair, a hat, a held item, a pet, a bag (section 5) | Baked into their repository. The island never runs the code: it draws the baked file, which the bake tool and the island check alike |
| **Not from a character file** | Anything that happens over time or that the game must know about (section 6) | Needs a change to the game itself: ask a maintainer first |

Both of the first two columns are written as the same character file and shown in the same
studio; only the bake (section 8) turns them into what the island reads. Only the way
without a repository (section 8, at its end) still sends custom code to a maintainer.

## 4. Plain data

The automatic lane takes exactly this wrapper and nothing beside it: no code, no
comments you need kept (the bundle rewrites the file from its data).

```js
(() => {
  "use strict";
  const BL = window.BL;
  BL.characters.add({
    handle: "your-login",
    joined: 1700000000,
    lastCommit: 1700000000,
    look: { build: "slim", skin: "#c98a5b", hair: "#3a2412", eyeColor: "#ff2438", eyeGlow: 0.8 },
    voice: { poke: "Ooga!", idle: ["Ooga build.", "Stack sats."] }
  });
})();
```

- `handle` is the GitHub login, `github` the owning login where the handle differs from it,
  `display` a name of at most 39 characters.
- `joined` and `lastCommit` are Unix seconds, never in the future. `joined` orders the
  roster. For a new Ooga set both to now, the number `date +%s` prints: the numbers in the
  example above are only placeholders, and `npm run test:unit` fails a new player's file
  that keeps them. If the game already made a file for the player, keep its dates.
- `look` may hold, and nothing else:
  - colours as six-digit hex: `skin`, `hair`, `fur`, `eyeColor`;
  - `build`: `"slim"` (female) or `"normal"` (male, the default);
  - `face`: `"nose"`, `"beard"`, `"smirk"` or `"none"`;
  - `height` from 0.8 to 1.3 (a hashed Ooga is 0.92 to 1.16);
  - `eyeGlow` from 0 to 1, with `eyeColor`, for eyes that shine;
  - true or false: `bald`, `hairless`, `cleanShaven`, `noBrow`, `wideEyes`, `noPupils`;
  - `portrait` (`min` and `max` corners), which only frames the face icon.
- `voice` is `poke` and 1 to 24 `idle` lines, plain text, 160 characters at most.

`cigarette`, `gasMask`, `stoneAxe`, `skater` and `pumpkin` are also accepted as true or
false, but each only switches on behaviour for a part that custom code builds (a board to
ride, a mask to breathe through). On a plain-data Ooga they add nothing to see.

A value outside these sends the file to custom review even though it holds no code.
`npm run character:check` says so and names the field.

## 5. Custom code

Custom code is a `dress` object of hooks beside the data. `AGENTS.md` lists them and what
each means under the modelled look. In short: `torso` and `gear` paint blocks that the
body wears as bands of colour; `crown`, `skull`, `eyes` and `mark` build the head in
blocks; `club`, `headgear` and `extras` add pieces; `model(k, wear)` builds what blocks
cannot say and lifts it off the body with `BL.heroBody.trunk(slim)`.

Put removable headwear in `dress.hat(k, v)` (hat voxels on the authored head grid)
or `dress.hatNodes(k)` (hat nodes attached to `k.parts.head`). Keep hair, glasses,
facial features and anatomy in their existing head hooks so taking a hat off
preserves the character underneath. These hooks still belong in your one file.

If your hat is already available in the shared wardrobe, submit changes only to
your character file. Normal builds use the committed wearable archives; changes
to your voice, body or hat do not require you to edit the shared catalog. Your
authored Ooga changes with the reviewed character release. A maintainer separately
reviews and publishes any shared hat update, retaining older wearable versions
for players who keep them; see [Live character hats](character-equipment.md).

The limits a maintainer cannot waive:

- **One file, 32,768 bytes**, comments included. The check prints how full it is.
- **The screen reads comments and strings too.** None of these words anywhere, in any
  letter case: `eval`, `function`, `fetch`, `XMLHttpRequest`, `WebSocket`, `import`,
  `require`, `process`, `globalThis`, `document`, `localStorage`, `sessionStorage`,
  `navigator`, `location`, `constructor`, `__proto__`, `prototype`, `setTimeout`,
  `setInterval`, `Worker`, `atob`; no `window` except `window.BL`; no web addresses; no
  `\x` or `\u` escapes. Hooks are written as methods and arrows. Write "an opening in
  her hair", not "a window".
- **Your own identity in every commit.** The intake reads each commit, not only the last.
  Start from the wrapper above or from the file the game made for you. Never start from a
  copy of another character's file: a commit that holds someone else's handle closes the PR.
- **Nothing else in the PR.** A character PR changes its one file.

Leave comments out. They count toward the 32,768 bytes, the screen reads them, and they ship
in every visitor's page. Say what each part is for in the PR's description instead.

What tends to go wrong, from the Oogas already here:

- **Clothes floating or cut by the body.** A garment is a piece of its own that follows the
  trunk a little off it. Loft it through `trunk().ring(y)` with a ring at each of
  `trunk().heights`, and lift flat pieces with `trunk().lift`.
- **A held thing that does not sit in the fist.** Keep its butt short, set `rest` and `carry`,
  and say how it lies on the back: `slingTurn` lays a blade flat, `slingHiltUp` puts the
  grip over the shoulder. A slim build's fist is three quarters the size.
- **A pet that slides.** Build it as `parts.dog`, standing at `-k.legH`, and list its four
  `legs` (hinged at the hips) and its `tail` on the node, with `packAt` for its jetpack.
  The crew then walks it, wags it, flies it and lays it down beside the hammock.
- **A face that does not match the body.** A block head carries the renderer's block detail;
  the modelled body is one flat colour.
- **Random detail that moves other Oogas.** Vary by a fixed hash of the cell, never by
  drawing from `k.rand` out of turn.
- **Rounded, bubbly shapes.** The look is flat planes with crisp bevels.

## 6. What a character file cannot do

A character file builds a shape once. It has no say in what happens afterwards. These need
a change to the game, reviewed as ordinary code, so ask a maintainer before promising them:

- a new animation, pose, reaction or idle habit, for the Ooga or its pet;
- sound;
- anything other players' pages must agree on beyond the shape itself;
- a change to the shared bodies (how shoulders, hands or hips are built for everyone);
- a new plain-data option;
- a panel tab of their own. That is planned: [custom-tabs.md](custom-tabs.md) describes it
  (text and a pixel icon, for everyone, signed-in players or contributors as the builder
  chooses, off by default until a visitor adds it). Until it is built, don't
  add a `tab` field; help the player write the tab's title, who should see it and its text in an issue instead.
  Anyone can read a tab's text in the page's source, whoever it is shown to, so it holds
  nothing private.

If the wish is close to something an Ooga already does, say which one, and build on that.

## 7. Show, check, repeat

**The studio.** Opened in section 1, with the player's OK, since it opens a page in their
browser:

```bash
npm run character:studio -- <handle>
```

puts their Ooga alone on a wide pad with a chair, a bed, a hammock and a fire, and reloads
the page every time the file is saved, back in the same place and view. Leave it running
for the whole session. It serves the repository to this machine only (127.0.0.1), with
every live feed off; `--no-open` prints the address instead of opening it, and Ctrl+C
stops it. Its address is the studio and nothing else (the island is not there):
`?scene=studio&character=<handle>`. A handle with no file yet shows the default Ooga,
and `<handle>:slim` its female build.

- The buttons down the left side put the Ooga in each place without the walk: **Stand**,
  **Chair**, **Bed**, **Hammock**, **Fire** (sitting on the ground beside it, as the
  island's Oogas do). **1st person** looks out of its own eyes and **3rd person** from
  behind and a little above (in combat, X, over its shoulder). **Free cam** gives the
  player a camera of their own while the Ooga stays as it is: W A S D fly it, Space and
  X lift and lower it, a drag turns it, the wheel moves it in and out, and Escape gives
  the view back. **Day** turns to **Night** and back, **Female** switches a file-less
  Ooga's build, and **Speak** says its voice lines in turn.
- In the top banner are the game's own buttons: its portrait as the game frames it, the
  jetpack (or J) and what it holds (1 and 2: the rifle puts the held thing on its back).
  The list at the top right puts any other Ooga on the pad, A to Z, in the same place
  and view and with no reload: useful for seeing how others solved the same problem.
- The player can walk it too: W A S D, Space beside a place to sit, sleep or rest and again
  to get up, the wheel to zoom in to its own eyes, a drag to look round it. Asleep, the
  movement keys turn it over.
- **This Ooga**, the panel on the right, lists everything the file gives the Ooga on the
  pad: its plain-data look and voice (a click on a colour copies its value), each custom
  hook (its name's tooltip says what such a hook does), and the parts it builds (a pet, its
  own jetpack, a board, a shield). Under them it shows how much of the
  32,768 bytes the file takes, with each hook's share, and the lane the intake puts it in.
  It is read again on every save. It stands against the right edge: drag its left edge to
  make it wider or narrower, and its arrow folds it to a tab on the edge.
- Each reload says what the intake's screen makes of the file (its lane, how full it is,
  or what would be refused). A file that no longer parses is named with its line and the
  page stays as it was; a hook that throws is named at the foot of the page, with the
  default Ooga standing in until it is mended.

**Taking notes.** Tell the player how to give them: say what to change in plain words and
where they saw it ("in the chair, the skirt cuts through her legs"), or send a screenshot of
the studio. Take one note at a time, save, let the page reload in front of them, and ask
whether it is right before the next.

Look at every round in each place, because each shows something else: standing from all
round; the rifle out, for how the held thing lies on the back; the jetpack on, for the
pack over hair and clothes and a pet's flight or ride; the chair and the ground by the
fire, for hems, skirts and legs; the bed, on each side, for hair and hats on the pillow and the gear
stood beside it; the hammock, for the pet lying down beside it; night, for anything that
glows; its own eyes, for what the hand holds.

**A picture.** For a still to send or to set beside a reference:

```bash
npm run character:preview -- <handle>
```

draws the Ooga from the front, three-quarter, side and back, with its head, trunk, legs,
held thing and pet close up, to `untracked/character-preview/<handle>.png`, and turns it
once round in `untracked/character-preview/<handle>.gif`. Take the player's notes one at a
time. Expect many small rounds.

**Show the spin every round.** After each round the player approves, run the preview and
put the GIF in front of them in the chat itself (inline, or as an attachment where your chat
cannot show it inline), so they see the change from all round without opening anything.
The same GIF suits the PR's description; keep it out of the PR's diff, which holds only the
character file.

**The check.**

```bash
npm run character:check -- <handle>
```

runs the intake's own screen on the file and says which lane it lands in, why, and how
full the file is. It cannot check ownership: GitHub settles that from the PR.

```bash
npm run test:unit
```

must pass before the PR. It builds every Ooga and checks their stowed gear, and takes a
minute or two. If it names the player's own handle under `characters:`, look at the file's
`joined` and `lastCommit` first (section 4).

## 8. Send it: the repository and the joining PR

**Send it once, finished.** Every round of changes happens on the player's computer, in the
studio, before anything is sent. Send it when the player says the Ooga is done, not after
each round. Ask the player before each step: both put their work on GitHub, in public.

**1. Their repository.** Make `<login>/ooga-characters` as section 10 says (**Make it**),
then bake the Ooga into it and push (**Bake and push a change**, steps 2 and 3). Bake from
the character file you built in sections 4 to 7; the bake copies that file into the
repository too, so it is kept there, in the player's own hands, from now on.

**2. The joining PR.** The island reads a repository only for a handle already in its cast,
and signs in only an account whose Ooga it has. One small file puts them there. On the
player's branch in the island's clone, replace `src/characters/<login>.js` with exactly
this, both numbers the one `date +%s` prints now:

```js
(() => {
  "use strict";
  const BL = window.BL;
  BL.characters.add({
    handle: "<login>",
    joined: 1700000000,
    lastCommit: 1700000000
  });
})();
```

Nothing else: the look, the voice and any code are in the repository, and the island wears
the repository's Ooga over this file. Check it, then send it:

```bash
npm run character:check -- <login>
git add src/characters/<login>.js
git commit -m "Add <login>'s Ooga"
git push -u origin ooga/<login>
gh pr create --repo OogaBoogaX/oogaboogaland --base rock --head <login>:ooga/<login> --draft \
  --title "<login>'s Ooga" --body "Joins <login>, whose Ooga is in https://github.com/<login>/ooga-characters"
gh pr ready
```

The check must say plain data. Mark it ready at once: the bot never reads a draft, so
nothing happens to it, however long the player waits.

- Commit as the player (section 1). Do not force-push over commits the bot has read.
- The bot takes at most three versions of one character a day (UTC), and a newer PR from the
  same account replaces their version still waiting. With the look in the repository there
  should be no second one.
- The bot reads the file as text and never runs it. It copies an accepted file into one of
  two standing bundle PRs, says which and why, and **closes your PR on purpose**: the
  bundle carries the change from there.
- Plain data rides the daily bundle. Custom code waits in the manual bundle for
  w-s-bitcoin or 2140data.
- A refusal is a policy finding, with the reason in the bot's comment. Fix it and reopen,
  or, when an earlier commit is what was refused, open a new PR from a fresh branch that
  adds only the file.
- Only the GitHub owner of a character, or a maintainer, can change it.

**Without a repository.** A player who does not want a repository of their own sends the
whole character file instead of the joining one, and their Ooga changes only through more
pull requests. Plain data still merges with the next daily bundle, but custom code waits:
a maintainer is asked to review it only after it has sat unchanged for 24 hours, and reads
every version sent, so send one version, finished. Use the same commands, with the whole
file and the plan from section 2, sorted as section 3 sorts it, as the PR's description.

## 9. Tell them what happens next

Finish by telling the player, in plain words, where their Ooga is and what is left:

- **It is sent, not live.** The bot's comment on the PR says which bundle took it. The
  joining file merges at or after the next midnight UTC (a whole file sent without a
  repository: plain data the same, custom code when a maintainer has read it).
  `gh pr view <number> --repo OogaBoogaX/oogaboogaland --comments` shows the bot's answer,
  so read it before you say it went through.
- **Then the island has to deploy.** The maintainers deploy
  [oogabooga.land](https://oogabooga.land) by hand, so a merged Ooga can take a while
  longer to appear. The player can visit signed out meanwhile and look for their name in
  the Contributing Oogas panel (under **Show away**, if some weeks have passed): once it
  is listed there, it is live, wearing the Ooga from their repository.
- **Then they sign in.** The sign-in button at the top right of the island (an arrow
  going in at a door, left of the controller) signs them in with GitHub, using the
  account that opened the PR, and the island hands them their own Ooga
  to drive, among the other players, with voice and chat. (**Contributor sign-in** in the
  Contributing Oogas panel does the same.)
- **Signing in earlier is refused.** The island signs in only an account whose Ooga it
  already has. A player who tries too soon lands back on the island signed out, with
  nothing lost, and can try again later.
- **From then on, the repository.** Every change is baked and pushed to it, or saved from
  the island's studio, and shows within seconds, with no pull request (section 10).

## 10. Your own character repository

A player keeps their Ooga in a repository of their own and changes it there: no PR, no
bundle, no waiting for a maintainer. The island finds the repository by
its name, reads it when they sign in, checks it, and shows the new look to everyone around
them. The whole design is in [character-repos.md](character-repos.md); this section is what
you do.

**The joining file first.** The island reads a repository only for a handle already in its
cast under the same GitHub login. A new player's joining PR (section 8) puts it there; until
it is merged and deployed, the island refuses the repository, naming the reason under
`error` in `/api/characters/repo`, and nothing is lost: it reads it again on their first
sign-in.

**Where it is read.** The live island, [oogabooga.land](https://oogabooga.land), and staging
([oogaboogaland-staging.wickedsmartbitcoin.workers.dev](https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev))
both read these repositories, each through its own GitHub App (below).

### The name, the owner and the settings

The island looks for exactly one repository per player and never anywhere else:

- **Name:** `ooga-characters`, spelled exactly so.
- **Owner:** the player's own GitHub account, the login their Ooga is named for:
  `https://github.com/<login>/ooga-characters`. Not an organization, not someone else's
  account, and not a fork of another player's.
- **Visibility:** public. The island reads it without any permission from the player, the
  way anyone can read a public repository. A private repository is invisible to it, and
  making one private, deleting it, or transferring it to another account takes back
  everything it published: the island shows its own copy again.
- **Branch:** the default branch (usually `main`). The island reads its newest commit and
  nothing else, so a change shows only once it is pushed there.
- **The island's App.** The island's own GitHub App, installed on this repository alone
  (**Make it**, below), tells the island the moment the player pushes and lets the studio's
  Save commit to it. Nothing else: no collaborators, deploy keys, tokens, secrets, other
  Apps or Actions for the island's sake, and never a token or password in the repository:
  it is public.

Renaming the repository later is harmless (the island remembers it by GitHub's id), but keep
the name: it is how the island found it, and how it finds it again if it is ever recreated.

### What goes in it

```
ooga.json                             which characters it holds
characters/<login>/character.json     the baked character: the only file the island reads
characters/<login>/src/<login>.js     what it is baked from (optional, for people)
README.md                             optional
```

`ooga.json` is exactly this, with the player's login:

```json
{ "standard": 1, "characters": ["<login>"] }
```

No other fields, and exactly one handle: an account has one character, its own Ooga. Pets,
costumes and seasonal looks go on it through the wardrobe, never as a second character.

`character.json` is the Ooga **baked**: plain data the bake tool writes from the character
file, never code. Never write it by hand. The island never runs anything in the repository;
it reads these two files, at most 4 KB and 2 MiB, and checks the baked file with the same
validator the bake tool runs.

### Make it

From the folder that holds the player's `oogaboogaland` clone (section 1), with `gh` signed
in as the player and their OK, since it puts the repository on GitHub in public:

```bash
gh repo create ooga-characters --public --description "My Oogas for Ooga Booga Land" --clone
cd ooga-characters
git config user.name "$(gh api user --jq .login)"
git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
mkdir -p characters/<login>/src
printf '{ "standard": 1, "characters": ["%s"] }\n' "<login>" > ooga.json
cd ..
```

`gh repo create` with a bare name makes it on the signed-in account. Check the owner it
printed is the player's login.

Then the player installs the island's GitHub App on this one repository:
[github.com/apps/obl-characters/installations/new](https://github.com/apps/obl-characters/installations/new),
choosing their own account, **Only select repositories** and `ooga-characters` alone. It is
their own click on GitHub; you cannot do it for them. The App tells the island the moment
they push, so a change shows within seconds instead of within a minute, and it lets the
island's studio save their look (**Save from the studio**). A player who plays on staging
too installs its App the same way:
[github.com/apps/obl-characters-staging/installations/new](https://github.com/apps/obl-characters-staging/installations/new).

A player who will not install the App can add a webhook instead, for the speed alone (the
studio's Save still needs the App). It needs no secret: the island treats it only as a
nudge to go and read the repository itself, and believes nothing it says. One per island:

```bash
gh api repos/<login>/ooga-characters/hooks -f name=web -F active=true -f 'events[]=push' \
  -f config[url]=https://oogabooga.land/api/characters/push -f config[content_type]=json
```

For staging, the same with
`config[url]=https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev/api/characters/push`.
`gh` signed in as in section 1 is allowed to do this on the player's own repository. GitHub
sends a `ping` straight away; `gh api repos/<login>/ooga-characters/hooks` lists the hooks, and
each one's **Recent Deliveries** on GitHub (the repository's **Settings**, **Webhooks**) shows
whether the island answered (`200` for the ping, `202` for a push). With neither the App nor
a webhook everything still works, a little slower. A repository with the App needs no webhook.

### Bake and push a change

A look the studio can make (a body, a height, colours, head pieces, paint) is quickest saved
from the studio itself (**Save from the studio**). Bake and push by hand for anything else:
a change to the character file's own code.

1. Edit the Ooga in the island's clone as sections 4 to 7 describe, in
   `src/characters/<login>.js`, and show it in the studio. If the island's clone holds only
   the joining file (section 8), or none, put the player's source there from their
   repository's `src/`. A
   `src/characters-baked/<login>.json` beside it is the revision the island last published,
   and may stay. Do not commit either change to the island's clone.
2. Bake it straight into their repository:

   ```bash
   npm run build
   npm run character:bake -- <login> ../ooga-characters/characters/<login>/character.json
   cp src/characters/<login>.js ../ooga-characters/characters/<login>/src/
   ```

   The bake prints the file's size and `passes the check`. A failure names what is wrong;
   fix the character file and bake again. Nothing that fails here would pass on the island.
   It also checks that a shared hat still fits the head: a head no hat can be fitted to
   fails the bake.

   The baked file records the hash of the code it was baked from. Until that same code
   reaches the island's cast (the usual pull request, section 9), the island shows this
   revision exactly as baked, and its studio can change only the hat, mask and pet's size
   over it. Tell the player so.
3. Commit and push, with the player's OK:

   ```bash
   cd ../ooga-characters
   git add ooga.json characters
   git commit -m "Update <login>'s Ooga"
   git push
   ```

### When the island shows it

- **With the App** (or a webhook), a push is read within seconds. Without either, the island reads the
  repository about once a minute while the player is on the island, and on every sign-in.
  An account it found no repository for is looked at again on sign-in or once a day, so a
  new repository shows first when the player signs in (or signs out and in) after pushing it;
  from then on, every push shows within seconds.
- Players near them see the new look straight away when it has the same parts as before (new
  colours, meshes or proportions). A change that adds or removes parts shows from the next
  place they walk into, and for everyone else from their next visit.
- **What the island read.** Signed in, the player can open `/api/characters/repo` on the
  island where they signed in (`https://oogabooga.land/api/characters/repo`, or the same path
  on staging) in their browser: it shows the repository found,
  the commit read, what is published, and in `error` anything refused and why. A refused
  file changes nothing: the last good version stays up.
- To go back to the island's own copy, remove the handle from `ooga.json` (or delete the
  repository) and push.

### Body versions

Every baked file names the **body version** it was baked against (`hero-1` today). When the
island ships a new body, the player's file keeps working on the old one for at least six
months; the studio warns them 60 days before that ends and offers Upgrade, and an agent
re-bakes with the new kit and fixes what its migration guide lists.

Each place in the world says which body versions it draws. Tell the player what that means
for them, in these words:

- **A place behind them** (it does not draw their new body yet) shows their last Ooga from a
  body it does draw, kept by the island automatically; never delete old versions to "clean
  up", there is nothing to delete.
- **A place ahead of them** (it no longer draws their old body) upgrades their Ooga where the
  new body allows it, and otherwise shows their default Ooga until they upgrade.
- Wherever a fallback shows, their tooltip and the studio say so.

The whole rule is Body versions and lands in [character-repos.md](character-repos.md). Never
work round it in a character file: no hook, data or file layout changes what a place draws.

### Save from the studio

With the repository made, the player can change their Ooga's look in the island's studio
(signed in, on an island where repositories are read) and press **Save my look**: the island
bakes the Ooga as it now looks and commits it to `ooga-characters`, as the player, and
everyone around them sees it within seconds. Their hat, mask, pet's size and weapon are saved
with their account as before. A push made meanwhile is never written over: the studio shows
the newest look and the player chooses again.

For now the studio changes a body, a height and colours only on an Ooga whose code is in the
island's cast. A player who joined with the joining file (section 8) has only the hat, the
mask and the pet's size there; every other change to their look is baked and pushed by hand
(**Bake and push a change**), from the source kept in their repository.

Writing needs the island's GitHub App, installed once. The studio links to its install page
the first time the player saves; you can also send them there. On GitHub's page they choose
**Only select repositories** and pick `ooga-characters` alone: the App can then write to that
repository's files and nothing else, and the island asks GitHub for a short-lived key each
time it saves, which it never keeps. Installing it is the player's own click on GitHub; you
cannot do it for them. With the App installed the repository needs no webhook of its own.
Uninstalling it (GitHub, **Settings**, **Applications**) stops saving from the studio; the
repository and its pushes keep working.
