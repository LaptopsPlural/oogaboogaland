# Voices: opt-in only

An Ooga or a lecture audience member may speak in the real voice of the person it stands for, but only if that person gave it. This page is the rule for people and for AI agents working on the game.

## How a voice is given

Contributors give their voice with Voice Studio in [w-s-bitcoin/lecture-studio](https://github.com/w-s-bitcoin/lecture-studio), a local app (`./voice studio`):

1. They choose where their voice may be used:
   - their Ooga's voice lines and reactions in Ooga Booga Land;
   - lectures and lecture videos.
2. They sign a consent saying all of the following:
   - they are the person recorded;
   - generated lines will say things they never said;
   - their reference recordings will be public;
   - they can withdraw.
3. They record a twelve-minute reading that covers each mood the game and the lectures use.
4. They build the voice, compare it with their real takes, adjust it until it sounds like them, and approve it.
5. From their own GitHub account, they open a pull request adding `cast/<handle>/` to that repository.

## The rules

- **Never** make a voice from interviews, podcasts, Spaces, videos or any other recording that its speaker did not give for this. Being publicly recorded is not consent to a synthetic voice. Contributors are reachable, so ask them.
- A voice is used only where its `consent.json` allows, and within any `limits` it lists. It is never used for:
  - endorsements;
  - payments or requests for money;
  - political statements;
  - anything presented as a real statement by that person.
- Generated lines are credited as made with that person's voice model.
- A contributor without a voice in `cast/` keeps a text-only voice: their character file's `poke` and `idle` lines. Where a scene needs sound for them, it uses a stock voice.
- Withdrawing a voice means removing the person's `cast/` folder and every line rendered from it here, promptly.

The character file's `voice` field (`poke`, `idle`) is unchanged: it holds the words an Ooga says, not a recording.
