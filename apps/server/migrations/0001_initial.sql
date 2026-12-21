-- Revirra D1 append-only archive & OAuth 2.1 schema (expand-first).
-- SectorDO SQLite is the sole authoritative store for live mutable entities.

CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,
  sector_id TEXT NOT NULL,
  subtick INTEGER NOT NULL,
  epoch_iso TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor_unit_id TEXT,
  h3_index TEXT,
  payload_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_sector_subtick ON events (sector_id, subtick);

CREATE TABLE IF NOT EXISTS highlights (
  highlight_id TEXT PRIMARY KEY,
  sector_id TEXT NOT NULL,
  subtick INTEGER NOT NULL,
  epoch_iso TEXT NOT NULL,
  score INTEGER NOT NULL,
  category TEXT NOT NULL,
  unit_id TEXT,
  summary TEXT NOT NULL,
  say_text TEXT,
  think_text TEXT,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_highlights_sector_score ON highlights (sector_id, score DESC, subtick DESC);

CREATE TABLE IF NOT EXISTS chronicles (
  chronicle_id TEXT PRIMARY KEY,
  sector_id TEXT NOT NULL,
  day_utc TEXT NOT NULL,
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  stats_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_chronicles_sector_day ON chronicles (sector_id, day_utc);

CREATE TABLE IF NOT EXISTS dead_letters (
  dlq_id TEXT PRIMARY KEY,
  queue_name TEXT NOT NULL,
  sector_id TEXT,
  unit_id TEXT,
  wake_nonce TEXT,
  reason TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  received_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS belief_breaks (
  break_id TEXT PRIMARY KEY,
  sector_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  subtick INTEGER NOT NULL,
  source_kind TEXT NOT NULL,
  matched_terms_json TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS directive_acks (
  ack_id TEXT PRIMARY KEY,
  sector_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  directive_id TEXT NOT NULL,
  status TEXT NOT NULL,
  reason TEXT NOT NULL,
  subtick INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_clients (
  client_id TEXT PRIMARY KEY,
  client_name TEXT NOT NULL,
  redirect_uris_json TEXT NOT NULL,
  grant_types_json TEXT NOT NULL,
  token_endpoint_auth_method TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_grants (
  grant_id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  sponsor_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  resource TEXT NOT NULL,
  revoked_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash TEXT PRIMARY KEY,
  grant_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_challenge TEXT NOT NULL,
  code_challenge_method TEXT NOT NULL,
  resource TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  used_at_ms INTEGER
);

CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  grant_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  used_at_ms INTEGER,
  revoked_at_ms INTEGER
);

CREATE TABLE IF NOT EXISTS access_tokens (
  token_hash TEXT PRIMARY KEY,
  token_kind TEXT NOT NULL,
  grant_id TEXT,
  sponsor_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  resource TEXT NOT NULL,
  expires_at_ms INTEGER,
  revoked_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_access_tokens_grant ON access_tokens (grant_id);
