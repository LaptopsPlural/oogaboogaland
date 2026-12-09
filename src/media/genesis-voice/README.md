# Genesis Museum read-aloud clips

Every caption of every Genesis Museum show (`src/js/timechain-genesis-shows.js` and `timechain-genesis-shows-*.js`), said by two voices of the open-source [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) text-to-speech model (Apache-2.0; credit in `CREDITS.md`): `george/` is `bm_george`, the voice a visitor starts with, and `heart/` is `af_heart`. The show's READ ALOUD toggle plays them, and its VOICE button changes between the two. The voices are the model's own; no clip imitates a person.

As recorded for the 32 shows: 287 clips a voice, MP3 (mono, 24 kHz, 40 kbps). George's run 30 minutes in 9.0 MB, Heart's 27 minutes in 8.2 MB; a clip is 2 to 16 seconds and 9 to 79 KB.

## Names

A clip is `<voice>/<show key>-<hash>.mp3`. The hash is FNV-1a (32 bits, hex) of the caption exactly as it is written on screen (`clipOf` in the engine), so a caption that changes asks for a clip that is not there: that line is then read by the browser's own speech, where the device has an English voice of its own, until its clip is recorded, and the unit check `genesis voice` fails until every caption has its clip in each voice and no clip is left over.

`scripts/site.mjs` stages both folders at `/media/genesis-voice/`. The single-file page carries none: there the VOICE button is not shown, and the browser's speech reads where the device has an English voice of its own.

## Recording them again

Change or add a caption, and `npm run test:unit` fails at `genesis voice` until its clip is recorded in both voices. `scripts/genesis-voice.mjs` records them. It is an authoring tool, never part of a build, and the repository gains no dependency: the model's runner and the MP3 encoder are installed in a folder of your own outside it, and passed in.

```
mkdir ~/genesis-voice-tools && cd ~/genesis-voice-tools
npm install kokoro-js@1.2.1 @breezystack/lamejs@1.2.7

# then, from this repository:
node scripts/genesis-voice.mjs --tools ~/genesis-voice-tools                  # says every line that has no clip, deletes clips no caption names
node scripts/genesis-voice.mjs --tools ~/genesis-voice-tools --only merkle --force   # says one show again
node scripts/genesis-voice.mjs --list                                         # writes what would be said, and stops
```

`GENESIS_VOICE_TOOLS=<folder>` stands in for `--tools`; `--voice george` or `--voice heart` records one voice alone; `--out <folder>` writes somewhere else. The first run downloads the model (about 90 MB) into the tools folder. Commit the new clips and the deletions with the caption's change.

What it does:

1. The text of a line is its caption through the engine's own `said` clean-up, then the spoken forms below (`scripts/genesis-voice-speech.mjs`).
2. Kokoro-82M says it: the ONNX export `onnx-community/Kokoro-82M-v1.0-ONNX`, 8-bit quantized (`q8`), on the CPU, through `kokoro-js`, at the model's own speed, 24 kHz mono.
3. Silence under 1.2% of full scale is cut from both ends, leaving 30 ms before the first sound and 120 ms after the last, the last 30 ms faded out.
4. Its loudest sample is brought to -3 dBFS, the same for every line.
5. It is encoded as MP3 (MPEG-2 Layer III, mono, 24 kHz, 40 kbps constant) with `@breezystack/lamejs`. Not less than 40 kbps: below it lamejs resamples 24 kHz to 22.05 kHz, and its resampler leaves the line all but silent (the first recordings, at 32 kbps, decoded to a peak of a few steps in 32767). The script refuses a clip whose frames are not at 24 kHz, and the unit check `genesis voice` reads every clip's frames: mono 24 kHz Layer III at 40 kbps, and loud enough to hear.

## Spoken forms

Used for the recordings alone; the captions on screen are never changed. In order:

| Written | Said |
|---|---|
| `SHA-256` | shah two fifty-six |
| `secp256k1` | seck P two five six K one |
| `256-bit` | two fifty-six bit |
| `3,072-bit` | three thousand and seventy-two bit |
| `ECDSA` | E.C.D.S.A. (its letters) |
| `FAQ` | F.A.Q. (its letters) |
| `ecash` | e-cash |
| `bitcoin.org` | bitcoin dot org |
| `G, 2G, 3G…` | G, two G, three G, and on. |
| `port 8333` | port eighty-three thirty-three |
| `IBM 4758` | IBM forty-seven fifty-eight |
| `Crypto '88` | Crypto eighty-eight |
| `5,950,176` | five million, nine hundred and fifty thousand, one hundred and seventy-six |
| `18:15:05 UTC` | eighteen fifteen and five seconds, UTC |
| `2083236893` (the nonce) | its ten digits, one at a time |
| `Szabo` | Sabo |
| `Wei Dai`, `Dai's` | Way Dye, Dye's |
| `Rivest`, `Shamir`, `Adleman` | Rivvest, Shameer, Aidelman |
| `Kademlia` | Kadem-lia |
| `Massias` | Massee-as |
| `nonce` | nonss |
| `Reston` | Resston |
| `Usenet` | Yooz net |
| `DigiCash` | Didgy-cash |
| `CyberCash`, `CyberCoin`, `CyberBucks`, `BitTorrent` | Cybercash, Cybercoin, Cyberbucks, Bit Torrent |
| `1979–80`, `1977–78` | nineteen seventy-nine to eighty, nineteen seventy-seven to seventy-eight |
| a day and its month (`3 January`) | the third of January |
| a decimal (`0.07`, `0.666`, `0.1`) | zero point zero seven, and so on, digit by digit |
| a year from 1900 to 2099 | nineteen seventy-four, two thousand and eight, twenty ten |
| any other number | in words (`170`: one hundred and seventy) |
| `–` between words | to |
| a caption that ends or begins with `…`, and the `·` after a show's name | a pause; no comma is left at either end of a line |

The engine's `said` has already put `→` as "to", `§` as "section", `[7]` as 7, and `²`, `³`, `=`, `+`, `×`, `≥` as words.
