-- A player's free poker chips (worker/src/games/poker-bank.js): `chips` is what they hold off the tables, `play` what
-- each table they sit at has drawn, as JSON. One row a player, changed only by compare-and-swap on `revision`, so two
-- tables can never spend the same chips. Deleting the account removes it.
CREATE TABLE poker_chips (
  player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  chips INTEGER NOT NULL CHECK (chips >= 0),
  play TEXT NOT NULL CHECK (json_valid(play) AND length(play) <= 4096),
  revision INTEGER NOT NULL CHECK (revision > 0),
  updated_at INTEGER NOT NULL
);
