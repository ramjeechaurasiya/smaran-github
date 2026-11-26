-- Migration 036: Scope xp_events idempotency index by user_id and event_key
-- Strictly additive/refinement: replaces global event_key unique index
-- with user-scoped composite unique index (user_id, event_key) where event_key IS NOT NULL.

DROP INDEX IF EXISTS idx_xp_events_event_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_xp_events_user_event_key
  ON xp_events (user_id, event_key)
  WHERE event_key IS NOT NULL;

