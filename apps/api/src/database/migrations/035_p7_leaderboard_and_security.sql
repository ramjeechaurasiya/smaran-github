-- SMARAN MIGRATION 035: P7 Leaderboard, Security & Privacy
-- Strictly additive only.

-- 1. Leaderboard Opt-in and Display Nickname
ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS leaderboard_opt_in boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS leaderboard_name text;

CREATE INDEX IF NOT EXISTS idx_user_profiles_leaderboard
  ON user_profiles (leaderboard_opt_in)
  WHERE leaderboard_opt_in = true;

-- 2. Leaderboard Daily Rank Tracking (for trend and once-per-day notifications)
CREATE TABLE IF NOT EXISTS leaderboard_daily_ranks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day text NOT NULL,
  period text NOT NULL DEFAULT 'weekly',
  rank integer NOT NULL,
  points integer NOT NULL,
  updated_at timestamptz DEFAULT now(),
  UNIQUE (user_id, day, period)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_daily_ranks_user
  ON leaderboard_daily_ranks (user_id, period, day DESC);

