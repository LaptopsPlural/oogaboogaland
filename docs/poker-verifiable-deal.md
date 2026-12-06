# Verifiable dealing at the Ember Den's hosted tables

Each hosted table is a Durable Object that shuffles and deals by itself (#962). This document describes how a table proves it didn't arrange the deal: what it commits to, how players' seeds set the order, what gets opened, and how anyone can check a hand afterwards. The decisions behind it are on [#962](https://github.com/OogaBoogaX/oogaboogaland/issues/962#issuecomment-7294728803). The code is `src/js/poker-proof.js`, which the page, the Worker (`worker/src/games/poker.js`) and any checker share. The tests are `worker/test/poker-proof.test.mjs`.

## What it proves, and what it doesn't

- **It proves:**
  - no card was swapped once the hand began
  - nobody could steer a card to a seat, as long as at least one person's seed was honest
- **It doesn't prove:**
  - that the server can't see the cards; it can. Blind dealing (#974) is the step after this.
  - anything about cards that are never opened: folds, mucks, burns and undealt cards

## When it runs

- **Proved:** only a hand **two or more people** are dealt into. Pending seats and departures are applied first. The table uses the same `dealIn` result as `rules.start`, including big-blind waiters, and restarts the proof if the button or dealt identities change before the deal.
- **Not proved:** a hand with one person and NPCs, or NPCs only. These are dealt by the table as before, and the panel says "Dealt by the table".

## Encodings

- **Bytes:** every value is lowercase hex.
- **Table:** one byte, its index from 0.
- **Nonce:** 16 random bytes per layout.
- **Position, card and seat:** one byte each. Cards are numbered 0–51 as `poker-rules.js` numbers them: rank `card % 13` (2 to A), suit `floor(card / 13)` (♣ ♦ ♥ ♠).
- **Labels:** each label below is its UTF-8 bytes followed by one zero byte. `‖` means concatenation.

## 1. The layout

The table shuffles 52 cards into positions 0–51 and gives every position its own 32-byte random salt.

```
fingerprint[p] = SHA-256("ooga-poker-card-v1" ‖ table ‖ nonce ‖ p ‖ card ‖ salt[p])
deck           = SHA-256("ooga-poker-deck-v1" ‖ table ‖ nonce ‖ fingerprint[0] ‖ … ‖ fingerprint[51])
```

The table publishes `nonce` and `deck` before it accepts any seed. The 52 fingerprints come with the hand's record. Every seed commitment covers `deck`, so the fingerprints can't be changed afterwards without breaking every commitment.

## 2. Seeds

Each person asked has a seat and a page that is connected and visible, with its seed not paused.

1. **Commit.** The page draws a 32-byte seed and sends this commitment within `COMMIT_MS` (3 s):

   ```
   commitment = SHA-256("ooga-poker-seed-v1" ‖ table ‖ nonce ‖ deck ‖ seat ‖ seed)
   ```

   A hidden page passes instead (it sends `null`), so the table never waits on it.
2. **Reveal.** Once every commitment is in, or the window closes, each committed page reveals its seed within `REVEAL_MS` (3 s).
3. **Mix.** The revealed seeds are combined in seat order:

   ```
   mix = SHA-256("ooga-poker-mix-v1" ‖ table ‖ nonce ‖ deck ‖ seat₀ ‖ seed₀ ‖ seat₁ ‖ seed₁ ‖ …)
   ```

   Hashing the seeds together, rather than XOR-ing them, means equal seeds can't cancel each other out. Including each seat means a copied commitment can't be revealed.

## 3. The deal order

Run SHA-256 in counter mode over `mix`:

- block *i* is `SHA-256("ooga-poker-perm-v1" ‖ mix ‖ i)`, with *i* as four bytes, big-endian, from 0
- each block gives eight 32-bit big-endian words, used in order

Then shuffle:

```
π = [0, 1, …, 51]
for i = 51 down to 1:
  repeat: w = next word   until w < 2³² − (2³² mod (i + 1))
  j = w mod (i + 1)
  swap π[i], π[j]
```

The rules deal from their deck in order (`deck[cursor++]`): two rounds of hole cards from the first seat left of the button, then a burn before the flop, the turn and the river. **The card dealt in slot k is the layout card at position π[k].** If no seed was revealed (see below), π is the identity and the hand is marked `seedless`.

## 4. Openings

An opening is `{ slot, position, card, salt }`. It checks if `position` equals `π[slot]` and the fingerprint recomputes from it.

- **The record opens:**
  - the board cards as they are dealt
  - every hand shown at a showdown
- **Your own private state opens:** your own two hole cards. Your page keeps the first displayed cards and their openings in `localStorage` (`ooga-poker-mine`) for its last 50 hands, so your copy of a record opens them too. A public showdown opening for the same slot must match that first private opening; it never replaces it unchecked.
- **Never opened:** burns, folds, mucked hands and undealt cards.

## 5. Misdeals and void hands

A hand is thrown away only for one of `REASONS`:

| Reason | When | Stage |
|---|---|---|
| `reveal-missing` | a committed seed was never revealed | before the deal |
| `reveal-invalid` | a revealed seed doesn't match its commitment | before the deal |
| `no-seeds` | someone was asked and no commitment came at all | before the deal |
| `roster-changed` | the button or dealt identities changed during setup | before the deal |
| `restored-stale` | the table restarted with a hand record older than its 10-minute resume limit | after the deal |
| `save-failed`, `deploy` | reserved for a server fault that ends a hand | after the deal |

- **Before all reveals arrive:** the server cannot know the final deal while an honest seed remains secret. Once it sees the last reveal, it knows the deal and could falsely claim a missing reveal to reroll it. The page keeps its sent seed and reveal status and reports that contradiction; this makes rerolls visible, not impossible. The table lays out a fresh deck at once. Each seat blamed has its seed paused for 3 hands, doubling with every repeat (at most 96), and is still dealt in meanwhile. Pauses and misses are kept in the account record, including after standing or reconnecting. A commitment that arrives late is simply left out (`late`).
- **After the deal:** the table already knew the order, so the log entry opens all 52 cards. Anyone can then see what the voided hand would have been.

The table shows a misdeal before the deal as "Misdeal · redealing", and one after it as "Hand void · chips returned".

## 6. Records and the log

- **The hand record** (`v: 1`) holds:
  - the table, hand, start time `at` and `nonce`
  - `fingerprints`, `deck` and `mix`, plus `seedless`
  - `seeds`, one per seat asked, with its state (`revealed`, `passed`, `late`, `paused` or `away`), its commitment and its seed once revealed
  - the button and the blinds
  - the seats: people by seat number only, NPCs by name, with starting stacks
  - every action in order, the openings, and the result

  It's kept 24 hours, at most 500 per table, and read at `GET /api/games/poker/table-N/hands/<at>-<nonce>`. A finished record never changes. Its cache lifetime is capped by the remaining retention time, with `must-revalidate`; even an edge hit is refused after expiry. Limits are enforced from stored key ranges, independently of whether the game is still in memory. The host keeps its bound name so an idle wake can sweep the records.
- **The misdeal log** keeps 30 days, at most 1,000 entries per table, read newest first at `GET /api/games/poker/table-N/misdeals` (cached 15 s). Each entry has the time, the hand, the stage, the reason and the seats blamed. A void hand's entry also opens its whole deck.
- **Neither** ever holds a name or an account id.

## Checking a record

`BL.pokerProof.verify(record)` does all of this. To check a record by hand:

1. Recompute `deck` from the 52 fingerprints.
2. Check unique seats 0–8. A `revealed` entry needs a matching seed and commitment; `passed`, `late`, `paused` and `away` require both to be null. Reject all other states.
3. Recompute `mix` from the revealed seeds and π from `mix`.
4. For every opening, check `position = π[slot]` and that its fingerprint recomputes.

The page keeps `{nonce, seat, deck, commitment, seed, revealSent}` with its local hand evidence until the record arrives, subject to the same 50-hand cap, and checks the record automatically. An excluded seed is reported with its reason. If a sent reveal is blamed as missing, the page says “Your reveal was sent; the table says it didn’t arrive”. Storage failure is reported.

The table panel's **Verify hand** button runs this on the last hand. **Download record** saves your page's copy, including your own openings. **Check a saved record** runs it on a file.

## Test vectors

| Input | Value |
|---|---|
| table | 4 |
| nonce | `00112233445566778899aabbccddeeff` |
| card at position *p* | `(p × 7) mod 52` |
| salt at position *p* | the byte *p* repeated 32 times |

| Output | Value |
|---|---|
| `fingerprint[0]` | `1e7ee3fea19eac14f44d6f32c8faadfe154e1fb3a944f1e3cb995eb1a880d885` |
| `fingerprint[51]` | `95c6df4b9a1941ace2a7767760c48efa050fe711a0267ab4ec66d51e173a93f8` |
| `deck` | `366fb46d3e29a4454e1d898a0b8f4a145313d8cf151169656f43745699a6aa87` |
| commitment, seat 1, seed `11`×32 | `b4064143978dc0cae6b252bc392e2ac6676832e36954fab8dab0df0811676ceb` |
| commitment, seat 6, seed `22`×32 | `403f2e1fd8676350a66fcebf0d7d8c9438fb31a92e1ea757ea35cd8af5f9db84` |
| `mix` of those two | `f361cd4d2a1c9822548112589bd280f3caf36239244d60874ab9ec833b51aecf` |
| π (first eight) | 5, 7, 35, 12, 37, 14, 15, 44 |
