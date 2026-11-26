-- Migration 016: Phase P3 - Close the Day Card, Streak & XP Synchronization
-- Strictly additive only.

-- 1. Create closed_days table for recording single-action "Finish today"
CREATE TABLE IF NOT EXISTS closed_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES user_enrollments(id) ON DELETE CASCADE,
  day date NOT NULL,
  closed_at timestamptz NOT NULL DEFAULT now(),
  total_focus_minutes integer NOT NULL DEFAULT 0,
  planned_done integer NOT NULL DEFAULT 0,
  planned_total integer NOT NULL DEFAULT 0,
  unplanned_studied integer NOT NULL DEFAULT 0,
  xp_earned integer NOT NULL DEFAULT 0,
  streak_days integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, day)
);

CREATE INDEX IF NOT EXISTS idx_closed_days_user_day
  ON closed_days (user_id, day);

-- 2. Enhance xp_events with event_key (idempotency) and xp_amount column
ALTER TABLE xp_events
  ADD COLUMN IF NOT EXISTS event_key text,
  ADD COLUMN IF NOT EXISTS xp_amount integer;

CREATE UNIQUE INDEX IF NOT EXISTS idx_xp_events_event_key
  ON xp_events (event_key)
  WHERE event_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_xp_events_user_created
  ON xp_events (user_id, created_at DESC);
