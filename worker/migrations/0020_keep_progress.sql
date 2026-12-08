-- A signed-in player's Valhodl progress (src/js/keep-progress.js, worker/src/keep-progress.js): their level and ship
-- level, weapon mastery, ships and upgrades, the land's bananas and weapons and their quests, as one JSON record the
-- page reads at login and writes as it changes. Deleting the account removes it.
CREATE TABLE keep_progress (
  player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  updated_at INTEGER NOT NULL,
  -- What the record may still gain before play earns more (worker/src/keep-progress.js `bound`): JSON, NULL a full pool.
  credit TEXT
);
