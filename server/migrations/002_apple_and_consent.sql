-- One statement per block, each safe to run again. Runs on CockroachDB and PostgreSQL.

-- Whether this person agreed to have what they open recorded. Off until they turn it on.
ALTER TABLE users ADD COLUMN IF NOT EXISTS activity BOOL NOT NULL DEFAULT false;

-- Apple only: the encrypted token that lets deleting an account also end its link at Apple.
ALTER TABLE identities ADD COLUMN IF NOT EXISTS refresh_token TEXT;
