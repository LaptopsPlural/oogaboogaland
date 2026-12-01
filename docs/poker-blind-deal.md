# Blind dealing at the hosted tables

At tables 7 and 8 (`BLIND_TABLES` in `worker/src/games/poker.js`), a hand that two or more people are dealt into is dealt from an encrypted deck. The table's Durable Object then **never sees a hidden card**: not a person's hole cards, and not the board before it's public. Every other table deals verifiably, as `docs/poker-verifiable-deal.md` describes: the server can see the cards there, but can't arrange them.

This is #974's first step. It's **N-of-N**, so every key holder is needed for every public card. A person who disappears mid-hand cancels it and every chip goes back (a misdeal). The escrow that would let a hand survive a departure (#974's layers 1–6) comes later.

**The protocol is experimental and unaudited**, like the encrypted deck it uses (`docs/poker-protocol.md`). Don't treat it as more than that until it has had an independent review.

## Who does what

- **Each person's page** (`src/js/poker-blind-seat.js`, driven by `poker-live.js`):
  - makes a fresh hand key and proves it holds it
  - shuffles the deck once, with a proof of every switch
  - checks every other shuffle in full before acknowledging the deck
  - sends a decryption share for each card it owes
  - opens its own two cards with its own key, whose share never leaves it
- **The table** (`worker/src/games/poker-blind.js`):
  - relays everything
  - plays its NPC seats with keys it makes and keeps
  - checks every hand-key proof and every card share it relays
  - derives each shuffled deck from its transcript without checking the shuffle's proofs (`applyShuffle`)
  - checks a shuffle's proofs itself only when a page says one fails (`bl-bad`). Checking costs about 4 s of CPU per shuffle, too much to do for every hand.
- **NPCs never shuffle.** One honest shuffle makes the deck uniform, and every person shuffles. The table learns only its NPCs' own hole cards, which it opens with their keys.

## A hand

1. **Keys** (`KEY_MS`, 20 s): each person sends `bl-key`. When every key is in, the aggregate key gives the starting deck.
2. **Shuffles** (`SHUFFLE_MS`, 90 s each): each person shuffles in seat order (`bl-shuffle`, a transcript of a few hundred KB).
3. **Agreement** (`ACK_MS`, 120 s): each page checks every shuffle and acknowledges the final deck's digest (`bl-ack`). If a shuffle fails, the page names its seat instead (`bl-bad`). The table then checks that shuffle itself: whoever is wrong stands up, and the hand is a misdeal.
4. **The deal:** the rules deal positions (`start("blind")`). Every key holder except a hole card's owner sends a share for it (`bl-shares`, within `SHARE_MS`, 30 s).
5. **Each street** waits until every holder has sent a share for each new board card. No turn's clock runs, and nobody acts, until those cards are open.
6. **At a showdown,** each contender sends the shares for their own two cards, and the table opens them.

**Never opened:** folded hands, burns and undealt cards. Hands that would be mucked are still shown at a showdown for now.

## Misdeals

- **What counts:** a window running out (`blind-missing`) or a failed proof (`blind-proof`). These are logged in the table's misdeal log like the others (`/api/games/poker/table-N/misdeals`).
- **What happens:** every chip goes back, and the seats blamed stand up at the next hand, so the table goes on without them.
- **Joining mid-hand:** a seat taken while a hand is being set up waits for the next hand. A blind hand deals only the seats it has keys for.

## Cost and limits

- **How long a hand takes to start:** on a recent Mac, a shuffle takes about 3.5 s and checking one about 4.2 s. Each person shuffles once and checks everyone's, so with two people a hand starts after roughly 10–15 s. Phones take several times longer, and more people take longer.
- **Recovery:** a page that reloads mid-hand loses its hand key, and the hand is cancelled when its window runs out. Encrypted key recovery (`poker-recovery.js`) isn't wired up here yet.
- **Restarts:** if the table restarts while setting up a hand, it starts the setup again. If it restarts mid-hand, it keeps its deck, keys and shares and carries on.
- **What it doesn't stop:** colluding players and one person playing several seats, as with the encrypted deck everywhere.
