-- ShipWars' leaderboard (worker/src/shipwars.js): every match's result. `shipwars_factions` keeps each faction's
-- wins and losses; `shipwars_captains` each winning captain's wins for a faction (whoever was at a winning ship's helm
-- as the match ended; crew are not counted). Deleting an account removes its rows.
CREATE TABLE shipwars_factions (
  faction TEXT PRIMARY KEY,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0
);
INSERT INTO shipwars_factions (faction) VALUES ('bigbtc'), ('pleb');
CREATE TABLE shipwars_captains (
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  faction TEXT NOT NULL,
  wins INTEGER NOT NULL CHECK (wins > 0),
  last_win_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, faction)
);
CREATE INDEX shipwars_captains_top ON shipwars_captains(faction, wins DESC, last_win_at DESC);
