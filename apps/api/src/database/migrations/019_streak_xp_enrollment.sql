-- Migration 019: Scope Streak and XP to active exam enrollment
-- Strictly additive only.

-- 1. Add nullable enrollment_id to streak_days
ALTER TABLE streak_days
  ADD COLUMN IF NOT EXISTS enrollment_id uuid REFERENCES user_enrollments(id) ON DELETE CASCADE;

-- 2. Add nullable enrollment_id to xp_events
ALTER TABLE xp_events
  ADD COLUMN IF NOT EXISTS enrollment_id uuid REFERENCES user_enrollments(id) ON DELETE CASCADE;

-- 3. Adjust unique constraint on streak_days to support per-enrollment streak
ALTER TABLE streak_days DROP CONSTRAINT IF EXISTS streak_days_pkey;

CREATE UNIQUE INDEX IF NOT EXISTS idx_streak_days_user_enrollment_day
  ON streak_days (user_id, enrollment_id, day)
  WHERE enrollment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_streak_days_user_null_enrollment_day
  ON streak_days (user_id, day)
  WHERE enrollment_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_streak_days_user_enrollment
  ON streak_days (user_id, enrollment_id, day DESC);

-- 4. Index xp_events by user and enrollment
CREATE INDEX IF NOT EXISTS idx_xp_events_user_enrollment_created
  ON xp_events (user_id, enrollment_id, created_at DESC);

-- 5. Update closed_days unique constraint to be per-enrollment (user_id, enrollment_id, day)
ALTER TABLE closed_days DROP CONSTRAINT IF EXISTS closed_days_user_id_day_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_closed_days_user_enrollment_day
  ON closed_days (user_id, enrollment_id, day);

CREATE INDEX IF NOT EXISTS idx_closed_days_user_enrollment
  ON closed_days (user_id, enrollment_id, day);
