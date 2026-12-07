-- A pending account deletion closes admission to permanent rescue storage. The flag goes with the player row.
ALTER TABLE players ADD COLUMN rescue_deleting INTEGER NOT NULL DEFAULT 0;
