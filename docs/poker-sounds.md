# Poker recordings

The reviewed casino foley replaces the table's synthesized card/chip bursts and electronic alerts. Sources and CC0 notices are in [CREDITS.md](../CREDITS.md). All multi-take selections use **Take C**; the mixes are unchanged apart from MP3 encoding and in-game volume.

| Event | Approved mix |
| --- | --- |
| Animated riffle | `shuffle-short.wav`, the short riffle cut for each animated pass |
| Dealt card | `deal-3.wav` (C) |
| Chip landing | `chip-3.wav` (C) |
| Bet, raise or call | `bet-3.wav` (C) |
| Check | `check-3.wav` (C) |
| Fold | `fold-3.wav` (C) |
| Your turn | `your-turn.wav`, two wood knocks |
| Five seconds left | `low-time.wav`, clock ticks |
| Time bank begins | `time-bank.wav`, knock and ticks |
| Your clock expires | `time-expired.wav`, damped desk bell |
| Any player goes all in | `all-in.wav`, larger chip-stack shove |
| Pot you win (including a split pot, excluding refunds) | `win.wav` |
| Other pot collected | `pot.wav` |
| Room hum | `casino-room.wav`, the 32-second casino/crowd loop |

Table sounds remain opt-in in poker's Options and use the existing **Poker table** volume. The bed uses **Room hum** and the existing distance mix. Global mute applies to both. The lounge music and its separate controls are unchanged.

Hosted builds defer a small descriptor until poker audio starts and fetch only the enabled player's recordings, from hashed same-origin `/audio/poker-*.mp3` files. The portable page embeds the same bytes. No third-party runtime requests, dependencies or content-policy changes. Each clip shares one pending fetch/decode across retries. Loads are bounded, failed table loads show a quiet-play notice and may be retried by checking the option again. Missed events are never queued for playback after loading.

Each table player has eight physical voices, one clock voice and one reserved all-in/win voice; gain and pan nodes are reused. Web Audio requires a fresh one-shot source for each recording; sources are capped by those slots, disconnected when done and stopped on deselection/disposal. A clock-stage transition replaces the preceding alert, except that an immediate next-turn knock is skipped while the expiration bell finishes. Returning to an already-running turn does not replay its expired stages. Switching tables and reconnecting establish a new baseline rather than replaying actions. The room holds one looping source and releases it and its decoded buffer on exit.

`node scripts/poker-foley.mjs <approved-review/v2-directory>` packages the approved WAVs with the host's ffmpeg. It is an authoring tool, not a build dependency. Input filenames and SHA-256 hashes are recorded beside the committed bytes in `poker-foley-data.js`; ordinary builds need only those committed bytes. MP3s are written to seekable files before packaging to retain encoder-delay/padding metadata for the room loop.

Maintainer play-test: enable Table sounds, play a practice and a live hand in both table views; check C's deals/checks/folds/bets, an all-in call and raise, a split pot and an uncalled refund, your own timer through warning/bank/expiration, table switching/reconnection, mute and both volume controls, and exit/re-entry while audio is loading. Listen for the room loop seam under the lounge music. Browser and full-suite testing require the task's explicit testing scope (AGENTS.md).
