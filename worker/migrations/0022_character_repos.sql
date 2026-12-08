-- Characters read from contributors' own repositories (docs/character-repos.md). Each account's repository is found by
-- the standard's name, <login>/ooga-characters, then followed by GitHub's numeric repository id, so a rename keeps it
-- and cannot hand it to anyone else; a row with no repo_id records that none was found and when it was last looked
-- for. Each character it publishes is kept as its validated baked file, gzipped, by the SHA-256 of its JSON. Deleting
-- the account deletes both.

CREATE TABLE IF NOT EXISTS character_repos (
  player_id  INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  repo_id    INTEGER UNIQUE,                  -- GitHub numeric repository id; NULL while none is found
  repo       TEXT,                            -- owner/name when last read, for showing only
  head       TEXT,                            -- the commit last read
  verified_at INTEGER NOT NULL DEFAULT 0,     -- unix seconds GitHub last confirmed it public and the account's own
  checked_at INTEGER NOT NULL DEFAULT 0,      -- unix seconds of the last read or look
  error      TEXT                             -- what the last read refused, shown to its owner
);

CREATE TABLE IF NOT EXISTS character_published (
  handle       TEXT    PRIMARY KEY COLLATE NOCASE,
  player_id    INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  digest       TEXT    NOT NULL,              -- SHA-256 hex of the baked JSON
  body         TEXT    NOT NULL,              -- the body version it was baked against
  commit_sha   TEXT    NOT NULL,
  data         BLOB    NOT NULL,              -- the baked JSON, gzipped
  published_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS character_published_player ON character_published(player_id);
CREATE INDEX IF NOT EXISTS character_published_digest ON character_published(digest);
