# Credits

Ooga Booga Land is public domain under [The Ooga Booga License](LICENSE). Third-party works retain their own licences or public-domain dedications, listed below; their notices travel with the files that carry them.

## Poker foley

The approved table sounds and casino room bed (`src/js/poker-foley-data.js`) use recordings published under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/):

- Kenney Vleugels / Kenney.nl, [Casino Audio 1.1](https://kenney.nl/assets/casino-audio): cards and chips, from the author's original OGG archive.
- Breviceps, [Shuffle cards](https://freesound.org/people/Breviceps/sounds/447918/): riffle shuffle.
- thatkellytrna, [Knock on Wood.wav](https://freesound.org/people/thatkellytrna/sounds/425780/): checks and attention knocks.
- blukotek, [ticking of the clock 01.wav](https://freesound.org/people/blukotek/sounds/412751/): low-time and time-bank ticks.
- tonmayster, [desk bell center.mp3](https://freesound.org/people/tonmayster/sounds/685111/): expiration bell.
- craigsmith, [G16-05-Casino Ambience.wav](https://freesound.org/people/craigsmith/sounds/438129/): vintage casino room bed.
- Breviceps, [Busy Room Ambience / People talking in background #2](https://freesound.org/people/Breviceps/sounds/465699/): distant crowd texture.

Freesound inputs are the publicly available HQ MP3 previews, not WAV masters. Edits include trims, filtering, level matching, fades, panning, sequencing and ambience layering. The approved mixes are encoded as 160 kbps stereo MP3; Take C is used for dealing, checks and folds; takes A and B for single chips, and A, B and C, trimmed, for bets. See [poker sound mapping](docs/poker-sounds.md).

## Music

The Ember Den's lounge playlist (`src/js/lounge-track-*.js`), played in the poker room. Each track was re-encoded from the published MP3 to AAC (M4A) at 96 kbps stereo; nothing was cut or mixed.

- "Lobby Time" Kevin MacLeod (incompetech.com)
  Licensed under Creative Commons: By Attribution 4.0
  https://creativecommons.org/licenses/by/4.0/
- "Cool Vibes" Kevin MacLeod (incompetech.com)
  Licensed under Creative Commons: By Attribution 4.0
  https://creativecommons.org/licenses/by/4.0/
- "Vibing Over Venus" Kevin MacLeod (incompetech.com)
  Licensed under Creative Commons: By Attribution 4.0
  https://creativecommons.org/licenses/by/4.0/
- "Bossa Antigua" Kevin MacLeod (incompetech.com)
  Licensed under Creative Commons: By Attribution 4.0
  https://creativecommons.org/licenses/by/4.0/

The downloadable page includes mono AAC encodings of the same four lounge recordings.

## Genesis Museum voices

The Genesis Museum shows' read-aloud clips (`src/media/genesis-voice/`) are spoken by [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), an open-weight text-to-speech model by hexgrad released under [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0), in two of its own voices: `bm_george` (George) and `af_heart` (Heart). They were made by `scripts/genesis-voice.mjs` with the [ONNX export](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) through [kokoro-js](https://github.com/hexgrad/kokoro/tree/main/kokoro.js) (Apache-2.0), trimmed, levelled and encoded as 40 kbps mono MP3. The folder's README has the recipe and the spoken forms.

## Code

- LifeHash v2 (`src/js/lifehash.js`), adapted from Blockchain Commons' bc-lifehash. Copyright 2019 Blockchain Commons, LLC. BSD-2-Clause-Patent; the full notice is in the file's header.

## Ember Den Moon

The lunar surface uses the 2K LROC Wide Angle Camera color mosaic and the 4-pixel-per-degree LOLA elevation map from NASA’s Scientific Visualization Studio, visualized by Ernie Wright with scientist Noah Petro. The bundled material combines relief shading with an original field of impact craters in the shape of a Bitcoin symbol. [CGI Moon Kit and dataset credits](https://svs.gsfc.nasa.gov/4720/)

## Ember Den Charging Bull

The original in-game Charging Bull model takes its pose from Arturo Di Modica’s sculpture at Bowling Green. [The artist’s estate](https://arturodimodica.com/works/charging-bull/)

## Whale Watch onyx

The storm cloud uses Victor Slyotov’s 2006 photograph of polished agate onyx. The photographer permits reuse and derivatives with attribution. The game crops the specimen, reduces its resolution and grades its bands to black, silver and amber. [Original photograph and permission](https://commons.wikimedia.org/wiki/File:AgateOnyxSl-.jpg)
