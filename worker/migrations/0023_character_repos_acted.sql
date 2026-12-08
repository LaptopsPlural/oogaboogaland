-- The studio's Save and Check now throttle on a timestamp of their own (worker/src/character-repos.js), apart from
-- `checked_at`, which pushes and the room's sweep move: a nudge from anyone can then never keep a player's Save refusing.
ALTER TABLE character_repos ADD COLUMN acted_at INTEGER NOT NULL DEFAULT 0;
