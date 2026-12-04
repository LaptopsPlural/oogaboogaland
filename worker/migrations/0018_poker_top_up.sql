-- Whether a player has ever held 10,000 chips in all (worker/src/games/poker-bank.js): their free top-ups then bring them to
-- 10,000 rather than 1,000, for good. Whoever holds that many now has it already,
-- as do the two players known to have held it before anything recorded it.
ALTER TABLE poker_chips ADD COLUMN unlocked INTEGER NOT NULL DEFAULT 0 CHECK (unlocked IN (0, 1));
-- While they are seated, what each table and the rest of their chips held over time, until every table has been heard from.
ALTER TABLE poker_chips ADD COLUMN line TEXT CHECK (line IS NULL OR json_valid(line));
UPDATE poker_chips SET unlocked = 1
  WHERE chips + COALESCE((SELECT SUM(json_extract(j.value, '$.chips')) FROM json_each(poker_chips.play) j), 0) >= 10000
    OR player_id IN (SELECT id FROM players WHERE login COLLATE NOCASE IN ('MrHodlX', 'w-s-bitcoin'));
