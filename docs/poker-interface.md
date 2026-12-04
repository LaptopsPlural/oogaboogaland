# Ember Den interface revision

The floor needs a clear path from walking in to playing a hand. The previous
table view mixed betting, room preferences and protocol detail, and its Walk
control also relinquished a practice seat. This revision separates those jobs
while retaining the eight tables, nine seats per table, suited gorillas and free
banana chips.

## Player flow

- Walk up to an empty chair, then press **Y** or tap **Sit down**; **Watch** (V) follows the table's game in a panel as you walk.
- For a quick practice hand or live play, open **Table tools → Options** at a table.
- **Follow a hand:** the oval table emphasizes the board, pot, acting player,
  stacks and round bets. Private cards sit above the visitor’s own plaque, always at the bottom. Table tools
  opens hand history and table options.
- **Act:** Fold, Check/Call and Bet/Raise retain their positions. Presets choose
  a size without sending it. The input is a total for the round; helper text
  explains the additional chips and remaining stack. Calls and maximum raises
  explicitly identify all-ins. Refills say they are free.
- **Ask Ooga To Move:** a computer opponent's seat card (on live tables, a seat
  with a guest's figure and no player) offers Ask Ooga To Move on hover or keyboard focus.
  On phones, tap the seat for that action. After a mid-hand request its status reads "Moves after this hand". Your Ooga lifts the guest and
  you carry it; a bar low in the middle of the floor view says what the aim is
  on, shows the keys ("Aim with the camera · Space or Throw throws · Esc puts
  down", or the stick's words on touch) and holds Throw (enabled only while a
  throw would go through a pane) and Put down. The seat is then free for you to
  take. All of it stays on your page; see Computer opponents and Ask Ooga To Move
  in [banana-poker.md](banana-poker.md). Not verified: the bar's place on phones
  beside the sticks, and the seat card's extra line on the narrowest seats.
- **Walk the floor** opens a confirmation for seated players. Stay at table
  dismisses it. Leaving returns the player to the aisle and releases the chair.
  A live departure during a hand finishes through the connected worker.
  Spectators can walk away immediately.
- **Leave:** Table options contains a separate Leave seat control. Practice
  can check/fold remaining turns and leave after settlement; live play requires
  waiting between hands. Walking never silently submits a poker action.

The selected table sets the artwork, title, crest, rail, seat and control palette in practice and live play. Each surface follows its matching floor table. The hosted site fetches the selected picture when the table opens. The single-file build embeds all ten.

On portrait phones the action dock sits below the table. In phone landscape the status strip and the action dock sit beside the table. Tap a seat to inspect its stack and last action. The seat sheet offers the applicable seating or move action. The dock exposes the presets, slider, exact total and Bet/Raise button directly. Presets only select an amount; the action button sends it. Chair view retains the sizing sheet. Table tools opens on Hand history. Open Options to manage preferences. Choose another table from the casino floor. A changed turn or connection closes an outstanding bet before it can be submitted.

## The table view

The 2D panel fills the viewport with an opaque table palette. Walk the floor,
Table tools, connection recovery, hand timing and emotes remain available.
The physical room and optional chair view retain their existing controls.
The artwork's dark surround extends across the full horizontal section. The
image has no rounded crop, and keeps the same table dimensions and seat anchors;
only the matching background layer expands to fill the screen.

- **Stable geometry:** each viewport reserves fixed table, plaque, turn/help
  and action-dock boxes. Dealing, betting, folding and settlement never resize
  these boxes. Landscape phones devote the left side to a taller table and the
  right side to a dock extending from directly below the header to the bottom
  safe margin, with matching 12px gaps below the header and at the right and
  bottom edges (larger where device safe areas require it). Connection status
  and timing share the header. The landscape table name and mode badge wrap
  within their own fixed area, clear of connection text and controls; the result area
  fills the dock above its next-hand controls instead of staying at a fixed
  small height. The dock keeps the same dimensions during and after a hand.
- **Seats:** the visitor stays at the bottom. Horizontal opaque plaques match
  the portrait's height. Empty seats show a centered plus, with accessible
  seating labels. Landscape phones use a smaller 32px vacancy circle and 14px
  plus while retaining the full tap target. Long names truncate visually and remain available in the
  seat's accessible name, tooltip and details dialog. The dealer button follows
  its real seat; there is no fixed gorilla dealer in the 2D panel.
- **Cards:** hole cards tuck above and behind each plaque during play. Revealed
  cards extend farther at showdown. One deterministic best five for each actual
  main/side-pot winner is highlighted; unused cards and losing hands retract and
  mute their colors without becoming transparent. Split winners contribute a
  union of used board cards. Unrevealed wins do not invent a winning five;
  folded cards always stay face-down. Folded plaques and portraits also mute.
  Each nonfolded player with a revealed hand gets their hand type below their
  plaque at showdown, including losing hands. All hand-type labels use the
  visitor's same font, size, weight and color at each screen size. Hidden hands
  get no public label.
- **Amounts:** all numbers, including 2D card ranks, use system-ui with tabular
  digits. In portrait and short landscape views, community ranks sit closely
  above their centered suits; player cards show rank and suit side by side,
  except raised, highlighted winning cards, which center the rank above the suit.
  The pot label, amount and
  banana-chip label form one centered group between the upper felt and board.
- **Betting:** Min, one-third pot, half pot and All in select legal round totals.
  Each round bet sits on the felt side of its owner. Lower-corner bets follow
  the inward diagonal beside their cards; they stay inward of the side-seat
  bets, preserving left-to-right seat order without overlapping the cards.
  In compact views all bets are centered at the top edge of their owners'
  card pairs, overlapping only two pixels of the card border. Ranks and suits
  remain clear underneath. The visitor's cards use the same tucked height as
  the opponents', with no extra exposure to accommodate a bet.
  The slider and input share that total, and Bet or Raise to displays it before
  submission. The existing legal bounds, short all-ins, raise reopening and
  pending-command lock remain authoritative. Help states additional chips and
  remaining stack. Secondary tools share the action buttons' visual language.
- **Results:** the felt carries a short summary. Complete winner/side-pot/refund
  information stays in a bounded, focusable, touch-scrollable region in the
  fixed dock, with hand history and next-hand controls. Long names and many
  awards cannot cover player seats or move the action buttons.

- **Emotes:** with a live room connection and an Ooga to drive, an Emote
  button sits beside Walk the floor (in the status strip on phones, 44px tall)
  and opens a menu of ten emotes, each an emoji and its name: a dropdown on
  desktop, a sheet along the foot of the view on phones. A choice sends the
  room's existing reaction; the emoji shows over the sender's face at their seat
  and their seated Ooga acts out six of them (see Table emotes in
  [banana-poker.md](banana-poker.md) for the set and who sees what). A refused
  send reads "Not sent" on the button. The menu closes on a choice, a press
  outside, the view closing or Escape, and Escape closes the menu before it
  closes the view. With no backend or signed out the button never shows.
- **Tells and fidgets:** every seated figure shows the hand's body language
  without anyone choosing it: sweat on the brow after 5 seconds on turn (two
  beads at 10), a gulp facing a bet of half the pot or more, a fold's cards
  tossed to the middle, an all in's chips pushed in, a winner's cheer and a
  busted seat's slump, and small fidgets while others act (off under reduced
  motion). A chosen emote wins over them. Each page works them out from the
  table's public state alone (see Tells and fidgets in
  [banana-poker.md](banana-poker.md)); nothing is sent over the wire and no
  card is read.

## Live feedback and request handling

The interface distinguishes initial connection, connected play, sending a move,
automatic reconnection and a stopped connection. It shows the server's table
deadline and offers Reconnect after a stopped worker. Reconnecting uses the
existing account-bound browser checkpoint; it cannot extend a deadline or
recover cleared keys. Leaving the scene aborts pending connection work so a
late response cannot attach a worker to a later scene visit.

Each UI action gets a local request number. Controls lock immediately, and the
worker includes an acknowledgment in a subsequent verified state only after
that action finishes. An older state response cannot unlock another bet. An
uncertain signed command remains pending through the existing exact-byte retry
and recovery path. Network failure blocks new actions until a refreshed state
arrives; a stopped worker cannot be revived by a late state message. Request
numbers are UI bookkeeping, not a new signature, proof or server authorization.

Shuffle/reconnect progress clears when verified state arrives. Action errors
and explicit verification results survive unrelated refreshes. The shuffle,
betting rules, payout accounting and private-card filtering are unchanged.

## Validation handoff

This revision was built and its changed JavaScript was syntax-checked. Actual
practice-hand screenshots were captured on desktop, portrait and landscape
phones using the repository browser driver. No live deployment or two-account
live hand was performed. The extended steady-panel and winning-five regressions
are recorded in `test/run.mjs`; the full suite remains subject to the repository's
explicit test authorization and STOP ledger.

Remaining maintainer acceptance checks:

- Complete practice hands using all action types, preset sizes, short all-ins,
  free refills and automatic dealing; compare chip totals and showdown results.
- Use all floor filters, watch a table, then walk back to select another. Walk while
  seated, return on your turn, then deliberately leave after a practice hand.
  Verify Escape, keyboard focus, optional turn sounds and mirror round trips.
- Check phone portrait and landscape, narrow desktop windows, and zoomed text in
  the built page. Confirm cards, nine seats, bets and action
  controls remain readable and reachable without horizontal scrolling.
- Complete a live hand with two signed-in accounts. Interrupt and restore the
  network, delay an accepted action response, reload, reconnect a stopped
  worker and exit during initial connection. Check the turn timer and that no
  second action can be submitted while a move is uncertain.
- Walk a spectator between floor and table voice, with an occupied seat
  walking and returning too. Check visual presence and private-card boundaries.
- The table view: existing portrait and dealer hooks remain covered by the
  suite, with the fixed dealer hidden in 2D. Those suites were not rerun for
  this update. Still to check: reduced motion, 200% text zoom, a full live table
  with two signed-in accounts, and long names opening in the seat details.
- Seated players: the browser suite checks a remote seated as itself in a
  chair this page has empty, hidden behind a computer opponent, standing at
  floor height, and, with the tables made live as far as the scene reads them,
  that a matched player takes the stand-in down within a frame and shows their
  own face, that a hidden body leaves the stand-in and its face alone, and that
  the stand-in and its face come back the frame after the player leaves. Still
  to check: two real accounts at a live table (each sees the other seated, with
  their own face), a rename between the room and the poker service (the seat
  falls back to the stand-in), a full table of nine real players, a player
  sitting down from the aisle, held items against the rail, and the sitting
  pose by eye.
- Emotes: the browser suite checks the Emote button and menu (Escape closing
  the menu before the view, a press outside, Walk the floor from the keyboard),
  the visitor's own emote at their seat with its gesture and its clearing, a
  gesture replaced mid-run leaving the head level, standing mid-gesture, a
  matched player's emote at their seat with their Ooga gesturing, a burst
  showing the newest, the seat clearing when the player leaves, an emote at
  another table showing only once the view switches there, the button going
  when the connection drops, and on a phone the 44px button and the open menu on
  screen with the table still fitting. The room's socket is faked there. Still
  to check: two real accounts trading emotes at a live table; each gesture by
  eye and on a wide-headed or hatted Ooga (so far only Groan,
  Salute and Wow, on one Ooga); the knock, slow clap and shrug;
  the phone menu on a small phone; and a burst at the room's limit.
- Tells and fidgets: the Node checks cover each tell's trigger and timing, the
  big-bet rule through real practice hands, precedence, settling, the fairness
  boundary (a snapshot whose hidden fields throw, and a source naming no card
  field), the bot hold and an allocation-free frame. The browser suite's checks
  passed in the controller's run: a bot's fold, all in, cheer and slump at their
  own seats, the visitor's sweat (and none over a held seat walked away from),
  the bot hold on the scene's clock, an emote over a running tell, standing up
  mid-tell, a remote standing up mid-tell, reduced motion, a tell running
  through the round trip and a fold's toss on Canvas 2D. Reduced motion is read
  once, when the room is entered. Not verified by eye: each tell and fidget on
  screen in the grand hall, the bead's fit on a short, a tall and a remote Ooga,
  the toss and push, and Canvas 2D. Also still to check: two real
  accounts at a live table, and the frame-rate lane.

Keep the existing browser STOP ledger in force. These are acceptance tasks for
the maintainer, not authorization to retry a blocked browser session. Live
deployment and encrypted recovery also require the checks in
[poker-integration.md](poker-integration.md).
