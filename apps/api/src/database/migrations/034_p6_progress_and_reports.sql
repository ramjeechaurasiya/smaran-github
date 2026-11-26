-- SMARAN MIGRATION 034: P6 Progress, Weekly Reports and Profile Completion
-- Additive only: adds daily goal and avatar choice to user_profiles, creates weekly_reports cache table

ALTER TABLE user_profiles 
  ADD COLUMN IF NOT EXISTS daily_study_goal_minutes integer,
  ADD COLUMN IF NOT EXISTS avatar_choice text;

CREATE TABLE IF NOT EXISTS weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  week_key text NOT NULL,
  report_data jsonb NOT NULL,
  generated_at timestamptz DEFAULT now(),
  UNIQUE (user_id, week_key)
);

CREATE INDEX IF NOT EXISTS idx_weekly_reports_user_week ON weekly_reports (user_id, week_key);
CREATE INDEX IF NOT EXISTS idx_notifications_user_kind ON notifications (user_id, kind);

