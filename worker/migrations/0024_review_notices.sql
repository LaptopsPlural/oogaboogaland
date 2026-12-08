-- Reviews on a signed-in player's own pull requests (review-notices.js), for the banner's bell. Kept a week, at most
-- 30 an account; account deletion cascades. Everything here is public on GitHub but the link to the account.
CREATE TABLE review_notices (
  id          INTEGER PRIMARY KEY,                -- GitHub's review id
  player_id   INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,                   -- unix seconds, when the webhook arrived
  seen        INTEGER NOT NULL DEFAULT 0,
  repo        TEXT    NOT NULL,                   -- the repository's name in the OogaBoogaX organisation
  number      INTEGER NOT NULL,
  title       TEXT    NOT NULL,
  reviewer    TEXT    NOT NULL,                   -- the reviewer's login
  reviewer_id INTEGER NOT NULL,
  state       TEXT    NOT NULL CHECK (state IN ('approved', 'changes', 'commented', 'watchtower')),
  verdict     TEXT    NOT NULL,                   -- a Watchtower review's verdict line, else empty
  url         TEXT    NOT NULL CHECK (url LIKE 'https://github.com/%')
);
CREATE INDEX review_notices_account ON review_notices(player_id, created_at);
CREATE INDEX review_notices_time ON review_notices(created_at);
