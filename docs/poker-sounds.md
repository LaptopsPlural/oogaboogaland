# Poker recordings

The reviewed casino foley replaces the table's synthesized card/chip bursts and electronic alerts. Sources and CC0 notices are in [CREDITS.md](../CREDITS.md). Multi-take selections use **Take C**, except the chip landing and the bet, which rotate through several takes so a run of them never repeats one hit (`VARIANTS` in `poker-foley.js`). The mixes are unchanged apart from MP3 encoding, in-game volume and the bets' trims below.

| Event | Approved mix |
| --- | --- |
| Animated riffle | `shuffle-short.wav`, the short riffle cut for each animated pass |
| Dealt card | `deal-3.wav` (C) |
| Chip landing (winnings stacked, pots pushed) | `chip.wav` (A) and `chip-2.wav` (B), alternating |
| A seat's chip shuffle (`poker-chip-shuffle.js`) | the chip landing's two takes, alternating, for each chip landing in the riffle and each squaring tap, at a level and pan from the seat's distance and side, never taking the last three ordinary voices |
| Bet, raise, call or blind | `bet.wav` (A), `bet-2.wav` (B) and `bet-3.wav` (C) in turn, each cut before its second chip hit (at 0.22, 0.30 and 0.29 s, a 50 ms fade out): `bet-1-short.wav`, `bet-2-short.wav`, `bet-3-short.wav` |
| Check | `check-3.wav` (C) twice, a double knock: each knock meets the felt as the checking hand raps it (`pokerTells.RAPS`, 0.36 and 0.52 s into the tell), the second a little softer |
| Fold | `fold-3.wav` (C) |
| Your turn | none (since 2026-12-02; `your-turn.wav`, two wood knocks, is still packaged) |
| Three seconds left | `low-time.wav`, clock ticks (at three seconds since 2026-12-02) |
| Time bank begins | none (since 2026-12-02; `time-bank.wav`, knock and ticks, is still packaged) |
| Your clock expires | `turn-bell-short.wav`, the desk bell (`turn-bell.wav`) cut to 0.7 s with a 0.35 s fade |
| Any player goes all in | `all-in.wav`, larger chip-stack shove |
| Pot you win (including a split pot, excluding refunds) | `win.wav` |
| Other pot collected | `pot.wav` |
| Room hum | `casino-room.wav`, the 32-second casino/crowd loop: **off** since 2026-12-02 (the poker room no longer starts it, and nothing synthesized stands in); the clip and its player are kept |

Table sounds remain opt-in in poker's Options (the choice remembered in this browser, localStorage `ooga-poker-table-sound`; saved on, they start with the first press or key) and use the existing **Poker table** volume. The room hum is off, so the poker room has no bed. Global mute applies to both. The lounge music and its separate controls are unchanged.

Hosted builds defer a small descriptor until poker audio starts and fetch only the enabled player's recordings, from hashed same-origin `/audio/poker-*.mp3` files. The portable page embeds the same bytes. No third-party runtime requests, dependencies or content-policy changes. Each clip shares one pending fetch/decode across retries. Loads are bounded, failed table loads show a quiet-play notice and may be retried by checking the option again. Missed events are never queued for playback after loading.

Each table player has eight physical voices, one clock voice and one reserved all-in/win voice; gain and pan nodes are reused. Web Audio requires a fresh one-shot source for each recording; sources are capped by those slots, disconnected when done and stopped on deselection/disposal. A clock-stage transition replaces the preceding alert, except that an immediate next-turn knock is skipped while the expiration bell finishes. Returning to an already-running turn does not replay its expired stages. Switching tables and reconnecting establish a new baseline rather than replaying actions. The room holds one looping source and releases it and its decoded buffer on exit.

`node scripts/poker-foley.mjs <approved-review/v2-directory>` packages the approved WAVs with the host's ffmpeg. It is an authoring tool, not a build dependency. Input filenames and SHA-256 hashes are recorded beside the committed bytes in `poker-foley-data.js`; ordinary builds need only those committed bytes. MP3s are written to seekable files before packaging to retain encoder-delay/padding metadata for the room loop.

Maintainer play-test: enable Table sounds, play a practice and a live hand in both table views; check C's deals/checks/folds/bets, an all-in call and raise, a split pot and an uncalled refund, your own timer through warning/bank/expiration, table switching/reconnection, mute and both volume controls, and exit/re-entry while audio is loading. Listen for the room loop seam under the lounge music. Browser and full-suite testing require the task's explicit testing scope (AGENTS.md).
