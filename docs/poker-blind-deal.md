# Blind dealing at the hosted tables

At tables 7 and 8 (`BLIND_TABLES` in `worker/src/games/poker.js`), a hand that two or more people are dealt into is dealt from an encrypted deck. Honest table operation keeps a person's hidden cards encrypted, but a modified table can still induce disclosure by lying about forward game progress. **A person who leaves never cancels the hand**, before the deal or during it. Every other table deals verifiably, as `docs/poker-verifiable-deal.md` describes.

**Experimental and unaudited: the table can still read hands by misreporting play.** Betting actions, timeouts and departure markers are not authenticated by the players. The interim gates below close the direct forged-showdown/fold/all-in paths, but do not replace a signed action log replayed through `poker-rules.js`. Do not claim protection from an actively malicious table until that work is reviewed. It's the encrypted deck from `docs/poker-protocol.md` plus #974's board-key escrow, and it needs an independent review of this text and its code before it carries real play.

Files:
- `worker/src/games/poker-blind.js`: the table's side.
- `src/js/poker-blind-seat.js`: the page's side.
- `src/js/poker-escrow.js`: the escrow cryptography.
- `src/js/poker-crypto.js`: the deck and its proofs.

## Keys

Each seat has three keys for the hand. People's pages make their own; the table makes and keeps its NPCs'.

- **The hand key** `x` (`X = xG`) encrypts the deck. It is never escrowed.
- **The board key** `b` (`B = bG`) is what a board card is finally opened with.
- **An encryption key** `E` (people only) receives escrow pieces.

The hand key's proof of possession covers `B` and `E`. The encryption key also proves knowledge of its scalar under `encryption-key`, bound to the hand context and seat. Pages reject repeated keys across all three key roles and reject replacement of any pinned key during a hand (identical replay is allowed). The table proves its NPCs' keys the same way, and every page checks every key's proofs before building on any of them.

## Knowing who you play

Everything a page sees arrives through the table, so on its own a page can't tell whether "the other players" are real. A malicious table could invent them for one page and read its cards. Two things the table can't fake close that gap (`src/js/poker-identity.js`):

- **A device identity per account.**
  - Each browser makes an ECDSA P-256 signing key with Web Crypto, keeps it in IndexedDB, and its private half can never be exported.
  - It signs the page's per-hand keys, bound to the hand, the seat and the player's login.
  - The table checks the signature against the login the player's own socket signed in as, and every page checks it again. A per-hand key is never accepted without it.
- **Pinning.** Each page pins each login's identity the first time it sees it (localStorage `ooga-poker-pins`, up to four devices per login).
  - **Known:** the identity is pinned for that login.
  - **New:** first time this browser has seen that login.
  - **Changed:** another identity is pinned for that login. The page warns that the player is on a device it hasn't seen, and to compare the hand code before trusting the hand.
- **The hand code.** Once the deck is agreed, each page shows eight digits in the table panel ("Hand code 1234 5678"), made from the deck's digest and every player's seat, login and identity as that page saw them.
  - If everyone at the table reads the same code, everyone saw the same players and the same deck.
  - A table that showed anyone a different player can't make the codes match.
  - Players at a table share voice, so comparing takes a few seconds.

What this doesn't do:
- **A first meeting on a brand-new device** is trust on first use, until someone compares codes.
- **Pins live in one browser.** Clearing site data starts over.
- **The table itself still sees logins.** It knows which player sits where, as it always has.
## Setting a hand up

Nothing is dealt and no blind is posted until every step below is done.

- **Seats are frozen meanwhile.** Sitting, standing, refilling and post-or-wait all wait for the next hand. The deal is fixed when setup begins.
- **Anyone who stops answering** at a step (`KEY_MS`, `SHUFFLE_MS`, `ACK_MS` plus `ACK_EACH_MS` per shuffle, `ESCROW_MS`, `CHECK_MS`, `BUNDLE_MS`), or is caught cheating, sits that hand out, and setup starts again without them. That costs time, not a misdeal. Repeats double the hands they sit out.

1. **Keys** (`bl-key`). When every key is in, the aggregate of the `X` gives the starting deck.
2. **Shuffles** (`bl-shuffle`): each person, in seat order, shuffles with a proof.
   - NPCs never shuffle; one honest shuffle makes the deck uniform.
   - The table derives each deck from the transcript without checking its proofs (`applyShuffle`).
   - Each shuffler checks every shuffle before its own. A page that finds a failing one names it and the switch that fails (`bl-bad`). The table checks just that switch, and whoever is wrong is dropped.
3. **Agreement** (`bl-ack`): each page checks every shuffle, works out the deal itself from the public table (button and who is in, `poker-rules.js` `dealIn` and `dealPositions`), and signs the deck's digest with that deal.
4. **Escrow** (`bl-escrow`): only once every other person has signed the same deck and deal, each page sends its escrow. That's `b` split into the table's piece `b₀` and a Feldman sharing of `b − b₀` among the other people, sent as commitments plus each piece sealed to its holder. The table checks that the commitments with `b₀` rebuild `B`.
5. **Checks** (`bl-check`, within `CHECK_MS`): a holder whose piece fails names only the dealer. No ECDH point is sent. The table emits `complaint {dealer, holder}`; the dealer answers with `bl-piece {holder, piece}`. Both the table and holder verify that particular scalar against the Feldman commitments. A bad answer or an unanswered complaint drops the dealer. A valid answer is public and the holder checks again; it does not prove whether the original ciphertext was good or which party complained honestly. Repeats for the same resolved piece are refused.
   - A revealed piece reduces the number of additional holders needed to open this dealer's board key by one. A holder already had that piece and could disclose it to a colluding table; no other dealer's sealing secret is exposed.
6. **Bundles** (`bl-bundle`): each page sends its share of every other seat's hole cards, and its conversion of each board card, `S = (x − b)·A`, proved against `X − B`. The table checks them and holds them all until the deal.

The rules then deal positions exactly as every page signed for, and post the blinds. Seats are frozen, so they can't differ; if a fault ever made them differ, the table would refund rather than deal. Only then does the table release every hole-card share, so each person opens their own two with their own key, which never leaves the page. The table opens only its NPCs'.

## Playing it

- **Board cards:** a board card opens once every seat has given its board-key share (`bl-bshares`). The shares come:
  - from each seat when that card's street is dealt
  - all five at once only after that page itself sent a fold and the table reports it folded
  - from the table, for its NPCs

  Nobody acts, and no turn's clock runs, while a card is owed.
- **At a showdown**, a contender sends its own shares (`bl-own`) only after all five board cards have opened and checked on its page. All of them open together, once every contender has shown or the window has closed. A contender who hasn't shown by then mucks.
- **Going all in**, a page converts its own two cards to its board key (`bl-allin`) only after it sent the action spending its remaining stack, so the escrow could show them if they leave.

## When someone leaves mid-hand

- **When they count as gone:** their page has been closed for `GONE_MS`, or they've been silent past a share's window (`SHARE_MS`). A holder who withholds an escrow partial past its window counts as gone too. The table says so publicly (`gone`).
- **Their board shares:** these come from the escrow. The table gives its piece's partial, and any `threshold` of the other people give theirs (`bl-partials`, each proved against the holder's public piece). They combine into the gone person's `b·A`.
- **Their turns:** their clock checks or folds for them.
- **At a showdown:**
  - if they went all in, their hand opens through the escrow and plays
  - otherwise it is mucked, since a hand that can't be shown can't win
- **The one case left:** more people gone at once than the escrow can cover (fewer than `threshold` holders still here), or a hand running past `HAND_MAX_MS`. The cards then can't be opened, but the hand is **not refunded** while a human contender in it is still there (`rules.forfeit`). NPCs are excluded from the recipients. Each human player still in gets back what they put in, and they split what the gone and folded players put in. A refund (logged as `blind-missing`) happens only if no human contender remains.

| people seated | escrow threshold (with the table's piece) |
|---|---|
| 2 | the one opponent |
| 3 | both other players |
| 4 or 5 | 2 players |
| 6 or 7 | 3 players |
| 8 or 9 | 4 players |

## Gaming it, and what stops it

The setup and the hand were reviewed adversarially: by us, and by an independent reviewer reading the code cold. Each row is an attack and what defeats it.

| Attack | Defence |
|---|---|
| **Look, then walk away.** See your own cards before the deal, then stall or fail a step to escape a bad hand. | The table holds every hole-card share until the deal, after the blinds are posted. Before then nobody holds anything that opens their cards. |
| **Refund on demand.** Leave, alone or with friends, so a losing hand can't finish. | The escrow opens the board without the leaver. If too many leave for it, the hand is settled with `rules.forfeit`, never refunded while anyone in it is still there: they keep their own chips and split the leavers'. A refund happens only if no human contender remains. |
| **Withhold escrow partials** to freeze the hand, or to stop an all-in opponent who left being shown. | Each partial has a window. A holder who misses it counts as gone, which brings the forfeit. Every hand also has a hard limit, `HAND_MAX_MS`, after which it's forfeited the same way. |
| **Look at the other hands at the showdown, then muck.** | Every contender's cards stay closed until all have shown or the window ends. A contender who hasn't shown by then mucks, and a hand not shown can't win. |
| **Don't show when losing.** | Same rule. Silence is a muck. |
| **Go all in, then leave,** hoping to deny the result. | Your hand is shown through the escrow if you converted it with the all in. If you didn't, you're mucked and lose. |
| **Fail the setup on purpose,** to stall the table or dodge a big blind. | Each failure sits you out of a hand, and repeats double it (1, 3, 7… hands). A miss only wears away after `BLIND_CLEAN` clean hands, so taking turns with friends doesn't reset it. Coming back costs a live big blind under the rules' own blind rule. |
| **A false shuffle accusation,** to get an honest player dropped, or to burn the table's CPU. | The accuser names one switch, and the table checks only that one (`gateValid`, milliseconds). Whoever is wrong is dropped. |
| **A false escrow complaint.** | The holder names a dealer without revealing an ECDH point. The dealer reveals only that piece; invalid or missing answers drop the dealer. A complaint can expose the holder's own piece, which that holder could already disclose. |
| **Change your seat mid-setup** (post or wait, refill, stand) so the deal no longer matches what everyone signed. | Seats are frozen while a hand is set up, and the deal is fixed when setup begins. Changes wait for the next hand. |
| **A rogue key from the table** (an NPC key chosen to cancel the others out), or a swapped encryption key. | Every key carries proofs over the hand and seat. Every page checks every key's proofs before building on any of them. |
| **A table relaying bad shares** to blind a player, or to get them marked gone. | Pages check every share and conversion they use. A failing one is reported, not used. |
| **A slow or lost message** making an honest player look gone. | Pages resend whatever the table's view still says they owe, every `RESEND_MS`. After a table restart, pages get `RESTORE_GRACE_MS` to come back. |
| **Racing a slow check** so a result lands on the wrong hand. | Every check applies only to the hand it began in. |
| **Leaking another seat's cards** by having the table ask for the wrong share. | Positions stay fixed to the signed deal. Own cards need five locally checked board cards; fold and all-in releases need the page's own action. Backward streets, an unfold, or a changed dealer/roster stop the page. Forward progress is still table-reported. |

## What the escrow can and can't do

- **It can't touch live or folded hands.** A person's hole cards stay under their hand key `x`, which is never split. The table needs people's shares, but unauthenticated game state can trick honest pages into releasing them; the interim gates are not a full solution to that threat.
- **The table plus a threshold of players, with modified pages, could:**
  - see board cards early
  - open an all-in player's hand early
- **Heads-up, the table plus the one opponent** could see the board early. With the table alone dealing (the verifiable tables), it can see everything.
- **What a page answers:** only what its own reading of the public table allows (`boardCount`, `observe` and the local action flags). It never answers merely because the table asks. It gives an escrow partial only for a seat the table has said is gone, and only for a dealt board card or that seat's own cards at a showdown it reached all in.
- **What it doesn't stop:**
  - colluding players sharing their cards with each other
  - one person playing several seats
  - the table falsely saying someone is gone. That is retained publicly. Censorship can decide a pot, not only muck a hand; NPCs cannot receive outage forfeits.
  - **a table that impersonates the other players,** unless someone notices. Device identities, pinning and the hand code (above) make it detectable. A changed identity is flagged, and a hand code that doesn't match is proof. But it's only stopped if players compare codes, or already know each other's devices.
  - many colluders leaving together so that one friend still in the hand avoids losing to a stronger hand. Under `forfeit` the leavers lose what they put in, so it costs the group.

## Public openings and retained records

Every board and showdown card is recomputed from the agreed encrypted deck, checked conversions and shares. Escrow openings additionally check the gone marker, dealer commitments, table partial and threshold of distinct human holders' proved partials. Missing evidence leaves a card face down; a mismatch stops the page and its actions. A new street's shares require the preceding street to have opened locally. A state may arrive before the proof events, so the page waits for those events before drawing it.

A `kind: "blind"` hand record uses the existing `/hands/<at>-<nonce>` route, retention and caps. It holds the signed deck/deal, public key proofs, bundles, shares, gone markers, partials, openings, outage state and final public state. It contains no login, account or device identity, private scalar, table escrow piece or unrevealed card. Shuffle transcripts are omitted: this record checks openings against the deck the seats signed, not shuffle fairness or real-world identities. `BL.pokerBlindSeat.verify(record)` replays each public opening, including escrow opens; the panel's Verify and Download use it.

**A table can choose an outage.** It controls message delivery and can stall past `HAND_MAX_MS` when a favoured player is losing. Outage and stale-restart records preserve the public state and gone markers so a pattern can be examined, but cannot prevent it or prove that a departure was real. A table can also omit or falsify unsigned actions or settlement; the record verifier makes no claim to authenticate those.

## Cost and limits

- **How long a hand takes to start:** on a recent Mac, a shuffle takes about 3.5 s and checking one about 4.2 s. Each person shuffles once and checks everyone's, so two people start a hand after roughly 10–15 s. Phones take several times longer. The escrow adds only milliseconds.
- **Recovery:**
  - a page that reloads mid-hand loses its keys and counts as gone, so the escrow covers it
  - if the table restarts while setting up a hand, it starts the setup again
  - if the table restarts mid-hand, it keeps what it needs to carry on
- **Not yet:**
  - re-splitting pieces after each departure (#974); a run of departures can still reach the refund
  - mucking at the showdown for players who are present
  - encrypted key recovery
