-- Drops archive tables no released code ever wrote to, and indexes the OAuth lookups by owner.

DROP TABLE IF EXISTS events;
DROP TABLE IF EXISTS chronicles;
DROP TABLE IF EXISTS belief_breaks;
DROP TABLE IF EXISTS directive_acks;

CREATE INDEX IF NOT EXISTS idx_oauth_refresh_tokens_grant ON oauth_refresh_tokens (grant_id);
CREATE INDEX IF NOT EXISTS idx_oauth_grants_sponsor ON oauth_grants (sponsor_id);
