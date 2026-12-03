-- The free chips each player has been given (worker/src/games/poker-bank.js), their first 1,000 among them: the
-- leaderboard is what they have less these. Whoever has played already keeps their chips and starts level, at 0.
ALTER TABLE poker_chips ADD COLUMN free INTEGER NOT NULL DEFAULT 0;
UPDATE poker_chips SET free = chips + COALESCE((SELECT SUM(json_extract(j.value, '$.chips')) FROM json_each(poker_chips.play) j), 0);
