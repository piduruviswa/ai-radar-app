-- One statement per block, each safe to run again. Runs on CockroachDB and PostgreSQL.

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name TEXT,
  password_hash TEXT,
  email_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Outside sign-ins (Google) linked to a user.
CREATE TABLE IF NOT EXISTS identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject)
);

CREATE INDEX IF NOT EXISTS identities_user ON identities (user_id);

-- Only a hash of each sign-in token is stored.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

-- Six-digit codes sent by email. One live code per user and purpose.
CREATE TABLE IF NOT EXISTS email_codes (
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset')),
  code_hash TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (user_id, purpose)
);

-- A Google sign-in in progress. Lives for minutes.
CREATE TABLE IF NOT EXISTS auth_flows (
  id_hash TEXT PRIMARY KEY,
  redirect_uri TEXT NOT NULL,
  challenge TEXT NOT NULL,
  user_id UUID REFERENCES users (id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS auth_flows_user ON auth_flows (user_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  hits INT NOT NULL,
  resets_at TIMESTAMPTZ NOT NULL
);

-- Every daily briefing, kept for good.
CREATE TABLE IF NOT EXISTS feed_days (
  day DATE PRIMARY KEY,
  headline TEXT NOT NULL,
  doc JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

-- AI words, tips and webinars that the briefings refer to.
CREATE TABLE IF NOT EXISTS feed_library (
  kind TEXT NOT NULL CHECK (kind IN ('word', 'tip', 'webinar')),
  key TEXT NOT NULL,
  doc JSONB NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, key)
);

-- Keeps its own copy of the title and link, so a bookmark outlives the briefing.
CREATE TABLE IF NOT EXISTS bookmarks (
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT,
  source TEXT,
  day DATE,
  saved BOOL NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (user_id, item_key)
);

CREATE TABLE IF NOT EXISTS story_reads (
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day DATE NOT NULL,
  item_key TEXT NOT NULL,
  is_read BOOL NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (user_id, day, item_key)
);

CREATE TABLE IF NOT EXISTS tips_tried (
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  tip_key TEXT NOT NULL,
  tried BOOL NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (user_id, tip_key)
);

-- Append-only log of what a signed-in user did. The phone makes the id, so a retry never counts twice.
CREATE TABLE IF NOT EXISTS activity_events (
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id UUID NOT NULL,
  type TEXT NOT NULL,
  item_key TEXT,
  item_kind TEXT,
  item_title TEXT,
  day DATE,
  turned_on BOOL,
  occurred_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS activity_events_user_time ON activity_events (user_id, occurred_at DESC);
