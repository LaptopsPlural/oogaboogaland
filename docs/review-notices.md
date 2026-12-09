# The banner's bell and review notices

Every notification for a signed-in visitor sits under one bell in the banner, beside Sign out, Controls and Sound. It
holds two kinds:

- **On the island**: what the panels count while the visitor is not looking at them. Players signing in and out
  (`players.js`), runs of new lines in The Commons (`chat.js`) and requests to speak in a hosted chat (`cloud-panel.js`).
  `sheet.js` keeps these lines for the page (`notices`, `subscribeNotices`).
- **Your pull requests**: reviews on pull requests the visitor opened in the OogaBoogaX organisation, which the Worker
  keeps for a week and pushes to their page as each one arrives.

The panels' own bells are gone. A closed tab still shows its own count.

## The bell (`src/js/notification-bell.js`)

- **When it shows.** The bell shows in every scene but the character studio, signed in or out. Its badge is the number of
  everything unread: unseen reviews plus the panels' counts (`sheet.notices().unread`), written "99+" past 99.
- **Signed out**, which has none of them, its list holds only a line on what signing in brings and Sign in with GitHub
  (`net.login`), or, on a page with no backend, a line saying this copy can't sign in; no rows, Clear all or foot.
- **Opening it reads everything.** Pressing the bell opens the list under it. Unseen reviews are marked seen on the
  page, and each one gets an orange dot while the list stays open. Each counted tab hears `sheetview`
  (`sheet.acknowledge`), just as opening the tab would, so `players.js`, `chat.js` and `cloud-panel.js` clear their own
  counts. The island lines that were read move into the list's snapshot, newest first, at most 12, with an "N earlier"
  line for the rest. They stay there until the next lines arrive or the page closes.
- **Island rows** are buttons. Pressing one closes the list and opens that tab (`sheet.selectTab`).
- **Review rows** link to the review on GitHub, in a new tab with `noopener noreferrer`. Each shows:
  - the reviewer's picture from this origin (`/api/avatar/<id>`), or their initial if it does not load. Watchtower
    gets a drawn lookout tower instead.
  - who reviewed and how long ago
  - the pull request's number and title
  - a chip, coloured by tone:

    | Review | Chip | Tone |
    |---|---|---|
    | Approved | Approved | green |
    | Changes requested | Changes requested | amber |
    | Commented | Commented | plain |
    | Watchtower, no required fixes | its verdict line as written | green |
    | Watchtower, N required fixes | its verdict line as written | amber |
    | Watchtower, anything that mentions malicious code | Possible malicious code | red |

  - a × button that removes that review.
- **Clear all** removes every review. The list's foot says reviews are kept a week.
- **A new review** rings the bell (no animation under reduced motion) and plays a soft two-note chime. The chime plays only
  after the page has had a gesture, at the game sounds' level, and never while muted. An `aria-live` line says it
  politely, for example "New review on #1125: 10 required fixes". Island notices do not ring, because they already toast.
- **Pop-ups.** On a desktop in the new layout (`popsUp`: not `ui=classic`, wider than 720px, a fine pointer) each new review
  and each island line the panels add (`sheet.subscribeNotices` hands the bell the line it added or grew) also pops up
  under the rail as a card made from its list row (`#notification-pops`): at most three, newest on top, each gone after
  six seconds unless the pointer rests on them, a run of messages in The Commons growing in its one card. A click does
  what the row would (a review opened there is marked seen), × puts the card away and leaves it unread, and opening the
  list puts every card away. An island line is said on the `aria-live` line too, and `players.js` leaves its "… is
  online" toast to the card there.
- **Other tabs** of the same browser follow reviews arriving, being seen, removed and cleared over the `ooga-reviews`
  BroadcastChannel.
- **When reviews are read.** There is no timer. The page reads them on sign-in, on each room welcome (a page back from a
  dropped socket picks up what it missed), and when a tab that is shown again has not read them for a minute.
- **Placement.** The list opens under the bell and stays inside the window. On a phone (640 px or narrower) the banner's
  Sign out button stays hidden while the bell shows; Sign out is still in Contributing Oogas. Signed out there, the classic banner's Sign in
  button stays and the bell steps aside, since it would only offer the same.
- **Controller.** A pad drives the list through `pad-focus.js` (`#notifications` is one of its layers).
- **Fixture.** `?debug=1&reviews=fixture` shows four sample reviews, signed in or not, and reads none.

## The Worker (`worker/src/review-notices.js`)

### Webhook: `POST /api/github/webhook`

GitHub's `pull_request_review` webhook, signed with the `GITHUB_WEBHOOK_SECRET` secret.

| Condition | Status |
|---|---|
| Not a POST | 405 |
| No secret set, or no database | 503 |
| Body larger than 1 MiB | 413 |
| Bad `x-hub-signature-256` (HMAC-SHA256 of the raw body, checked in constant time) | 401 |
| `ping` event | 200 |
| Any event other than `pull_request_review` | 202 |
| Malformed JSON | 400 |
| Not a review worth telling anyone about | 202 |
| The author has no island account | 202 |
| Stored | 201 |

A review is worth a notice only when all of these hold:

- The action is `submitted`.
- The repository's owner is `OogaBoogaX`.
- The ids are whole numbers.
- The review links to `https://github.com/`.
- Its state is approved, changes requested or commented. A Watchtower review is the exception to that rule; it carries
  the hidden `watchtower:reviewed=` mark, and its chip is its `**Verdict:**` line.

Who gets one:

- Watchtower reviews count even on the author's own pull requests.
- Anyone else reviewing their own pull request is no news.
- Watchtower's ` (N required fixes)` suffix is taken off the title, since the verdict already says it.

After storing a notice, the webhook pushes it to the author's page through the island room's binding-only RPC
`notifyReview(id, notice)`. That RPC sends `{ t: "review", notice }` to the page when the account has a live,
unheld connection. Push errors are swallowed: the notice is already stored, and the page reads it at its next look.

### Storage

D1 `review_notices` (migration `0024_review_notices.sql`). A row is one review:

- GitHub's review id
- the author's numeric account id, as `player_id` (`ON DELETE CASCADE`)
- when it arrived and whether it has been seen
- the repository's name, the pull request's number and title
- the reviewer's login and numeric id
- the state and the verdict
- the review's URL

Rules:

- **Who is kept.** Only an account that has signed in on the island (`last_login_at > 0`) and is not banned. An Ooga
  Chat-only contributor record never gets one.
- **One per thread.** A newer review by the same reviewer on the same pull request replaces one not yet seen.
  Watchtower's reviews and a human's are kept apart, so a run of replies to review threads is one notice.
- **Retention.** At most 30 a player (`CAP`), kept 7 days (`RETAIN`). Every webhook prunes, and the daily `scheduled`
  run prunes too.
- **Deleting an account** (`DELETE /api/me`) deletes its notices.

### Page API

These routes need a signed-in island account with an Ooga. Anything but GET must come from the site's own origin.

- `GET /api/reviews`: `{ reviews: [...] }`, newest first. Each review has `id`, `repo`, `number`, `title`, `reviewer`,
  `reviewerId`, `state`, `verdict`, `url`, `at` and `seen`.
- `POST /api/reviews/seen` with `{ ids }`: at most 30 ids; marks the account's own reviews seen.
- `DELETE /api/reviews/<id>`: removes one review. `DELETE /api/reviews`: removes them all.

`/api/me` says `reviews: true` when the Worker has its database. The page reads none without that flag.

## Setup

1. Apply the migration. The deploy workflows run D1 migrations.
2. Make a random secret and set it on each Worker:

   ```bash
   npx wrangler secret put GITHUB_WEBHOOK_SECRET --config wrangler.production.jsonc
   ```

3. In the OogaBoogaX organisation's settings, add a webhook:
   - **Payload URL:** the site's `/api/github/webhook`
   - **Content type:** `application/json`
   - **Secret:** the same secret
   - **Events:** "Pull request reviews" only

   GitHub's ping should come back 200. Staging can have a webhook of its own, pointed at the staging Worker.

Without the secret the webhook answers 503 and the bell shows only the island's notices.
