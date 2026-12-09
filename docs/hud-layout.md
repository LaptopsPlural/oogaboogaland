# The new HUD layout

The new layout replaces the banner, on every page. A page opened with `?ui=classic` runs the old banner instead, as the
suite (`test/run.mjs` adds it to every page it opens) and the character studio do. The flag is not remembered: the
`ooga-ui` choice the early version kept in localStorage is cleared on load.

## What goes where

- **Top left**: the equipment row (the Ooga's face, its weapons and the jetpack), on every screen. It
  sits beside the rail when it fits and under it when it doesn't. Where the place has its own strip of buttons (its
  views, a game's buttons), the strip follows it on the same row, or goes under it. The title, the zone line, the clock
  and the block height are gone from the screen; the menu says where the visitor is and when. No shade runs behind
  the buttons: the view goes up to the screen's top edge. The buttons stand one small gap (6px, style.css `--ui-gap`)
  in from the screen's top and sides, and the messages line up with them. On a screen wider than a phone they are as
  tall as the rail's buttons (hud.js `fitNext`); on a phone a little shorter. The face, which switches between carry and
  combat, shows only where the player can switch: not in a game with no Ooga to walk (Drop, Orbit, Mine, the hall's
  machines and cabinets), while a game keeps the Ooga in combat (the ghost hunt), or at a card table; Cloud Hopper keeps
  it. In either layout.
- **Messages** (who came online, Commons lines, notices) come down from the top left, under all of that. The newest is
  at the foot. At most six lines show, four on a phone, and the oldest leave first. On a phone, a hint or notice in the
  same corner stands above them.
- **Top right**, the rail, left to right:
  - Sign in, a gold button, shown only while signed out where the page has a backend
  - the bell, with every notification (`docs/review-notices.md`); signed out it shows too, and its list says what signing
    in brings, with Sign in where the page can
  - the panels' button, a people icon with no name (its hidden label, for screen readers, is Panels), which opens the
    list of the panels, or puts the list away; the panels that are up stay up
  - the menu, which holds Map, so the rail has no Map of its own and no place shows the classic Map tile
- **New notifications**, on a desktop (wider than 720px, with a mouse), pop up under the rail as cards in its glass,
  newest on top, at most three: whatever the bell would list (someone signing in or out, a run of new lines in The
  Commons, a review of the visitor's pull request). Each goes after six seconds, or stays while the pointer rests on
  the cards; a click opens it as its row under the bell would, × puts the card away and leaves it unread there, and
  opening the bell puts every card away. The bell stays the place for what was missed. The "… is online" line that
  would also come down at the top left does not there. A phone, a tablet and the classic layout have no cards.
- **The menu**, under its button. Its header names the place, carved in the island's letters as the panels' titles
  are, and gives the time and block height. Below that it lists:
  - Map, which in ₿IFRÖST also lists the other lands and the independent sites
  - Controls
  - Sound
  - Leave, back to the parent of the zone the visitor is in, named for where it goes: DSB Studio to DSB Land, DSB Land
    to the ₿IFRÖST chamber, the chamber to its islet, the islet, Merge Rock, the rainforest or the Sphere's porch to
    the island at the foot of its bridge, the cave under the lake to the rainforest, the basement to HQ, HQ to the
    island before its mouth, Ghost Hunter's Arena and its hallway to the Arcade hall (a hunter leaves the hunt first, as
    Exit hunt does). None on the island itself or on a bridge. The banner's own Leave is kept out of sight.
  - the account: who is signed in, with Sign out, or Sign in with GitHub

  Each item presses the control it stands for, so no scene's wiring changes. Escape, × or a press outside closes it.
  The menu names a game with no zone line of its own (Ooga Drop, Orbit, Mine, Block Frenzy) by its title card.
- **The list of the panels**: a menu with no title under the panels' button, sized to its rows and never resized, that
  lists the panels (Bananas, Contributing Oogas, Online Oogas, The Commons, Ooga Chat, and the Ember Den's in the Ember
  Den), each with its tab's pixel icon, its carved title, a line on what it holds and its unread count, the panels that
  are up lit. Choosing a row puts it away; Escape, the button again or a press outside closes it too.
- **The panels' windows** have no tabs. A row of the list opens its panel, as its tab did, and clears its count: in the
  drawer while the drawer is down, else in a window of its own a step down and left of the window in front, the same
  size, so several panels can be up at once; the panels' button opens the list again for the next. A row whose panel is
  up brings its window to the front, and a notification opens its panel the same way. Each panel keeps its carved
  title, with an × after it that closes its window alone, in place of a phone's lower button; a window stays up until
  then, or until Escape closes the window in front. A closed window keeps its place and size, and its panel opens there
  again; the windows are remembered in this browser. A window moves by its title row, anywhere on the screen but never
  past its edge or over the buttons at the top, and resizes from its edges and, diagonally, its corners, with no marks
  on any: each lights green while pointed at or dragged. Over an ×, only the × answers the pointer, a grip of the
  window over it included. On a phone the panels share one bottom drawer, resized only from its top edge, which
  carries a small pull bar. A window or the drawer goes up no further than leaves the same gap under the buttons as
  above them, to the screen's top. The classic layout keeps its one drawer, with its tabs.
- **The poker seat's panel** (the players, the board and, on the visitor's turn, the betting panel under them) is a
  window too wherever the two stand as one (wider than 560px and taller than 520px, outside the Table view): its
  Players heading (or a watched table's name) or its bare glass moves both together, kept on the screen and under the
  buttons, remembered in this browser, and let go near where it stands by default it goes back there; its edges and
  corners resize it with the windows' green lines, the top and bottom the players list's height, the sides its width.
- **The Ember Den's table view** (the 2D table, seated or watching) covers the screen, the rail standing over it with
  only the bell and the menu (the panels lie under the table, so their button stands aside). The table's own buttons
  are in the menu instead, above Map, while the table view is up (the scene's `menuItems`, game-menu.js): seated, Hand
  history, Options, and the 3D view and the 2D table side by side in one row, the one shown marked; watching, Table
  tools, Emote (its emotes open under the rail) and Walk the floor. The table's title starts on the rail's row and
  leaves the rail its corner.
- **DSB Land's arrival card** stands in the middle under the rail's row, as wide as its lines, and the menu opens over
  it.
- **The bottom** keeps only what is pressed: the Space action, and on a phone the sticks. On a phone on its side the
  Space action (JUMP and the rest) stands over the right stick and Shoot! or Hit! under it, the weapon in hand held to
  fire or charge (the club taken out when nothing is in hand; Cloud Hopper's hook first while it holds one), shown only
  where the weapon buttons are; both rise with the sticks over an open drawer. Upright, and in the classic layout, the
  Space action stays in the middle and there is no Shoot! button.

## The look

It follows the Ember Den's den pages (the poker tab): dark glass with a hairline edge, system lettering, quiet
translucent buttons, green for what is switched on and gold for the one thing to press. The classic wood and stone come
from tokens (`--planks`, `--wood`, `--stone`, `--ink` and their kin in `src/native.css`), and the new layout sets those
tokens to glass on `body[data-ui="next"]`, so every panel follows. The rest of its rules in `src/style.css` take off
what glass has no use for (nail heads, drop shadows) and place the rail, the menu, the drawer and the equipment row.
The panels keep the classic look's own type: their carved titles, the classic font for their figures and labels, and
Feed the Oogas as the classic amber button in carved lettering (`.feed-open` and `.panel-primary` keep the classic
`--ink`, `--wood-edge` and `--nail`, and their carved signs).

Someone else's Ooga or gorilla, tapped, simply stays put: the refusal that it is not the visitor's own goes unsaid
(`net.unsaid`, checked where `pilot.js`, `clanker-play.js` and the hub would toast it). Every other refusal is still said.

## Files

- `src/js/game-menu.js`: `choose(params)` (the director's, before any HUD is made) and `create()` (the rail and the
  menu; it does nothing under the classic layout)
- `src/js/hud.js` `fitNext`: places the equipment row, the place's strip, the messages and the drawer's top under the
  new layout
- `src/js/sheet.js` `toggle`, `opened`, `names` (the panels on offer), `unread` (one panel's count) and `selectTab`'s
  `viewed`
- `src/js/sound-panel.js`: opens under the menu button when its own button is not shown
- a scene's optional `menuItems()` (game-menu.js): items of its own the menu lists above Map, each `{ label, pressed,
  pair, take }`; the Ember Den's table view (`scene-poker.js`) is the one so far

## Not yet done

- The suite runs every page under `ui=classic`, so no check measures the new layout yet, and the phone-layout checks
  still measure the classic banner.
- The games' own HUDs, title cards and dialogs keep their wood. Only what reads the shared tokens has turned to glass.
- Escape does not open the menu, and there is no key for the panels' button.
- A game whose own HUD stands at the top left may meet the messages there.
