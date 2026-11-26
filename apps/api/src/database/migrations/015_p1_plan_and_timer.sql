-- Migration 015: Phase P1 - Plan Items, Study Sessions enhancement, and Single Server Active Timer
-- Strictly additive only.

-- 1. Create plan_items table
CREATE TABLE IF NOT EXISTS plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES user_enrollments(id) ON DELETE CASCADE,
  plan_date date NOT NULL,
  node_id uuid NOT NULL REFERENCES user_nodes(id) ON DELETE CASCADE,
  subtopic_id uuid REFERENCES user_nodes(id) ON DELETE SET NULL,
  target_minutes integer,
  sort_order integer DEFAULT 0,
  carried_from_date date,
  created_at timestamptz DEFAULT now(),
  deleted_at timestamptz
);

-- Unique per (user, plan_date, node_id) among non-deleted rows
CREATE UNIQUE INDEX IF NOT EXISTS idx_plan_items_user_date_node_active
  ON plan_items (user_id, plan_date, node_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_plan_items_user_date
  ON plan_items (user_id, plan_date)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_plan_items_enrollment
  ON plan_items (enrollment_id, plan_date);

-- 2. Enhance existing focus_sessions table with missing columns (study sessions)
ALTER TABLE focus_sessions
  ADD COLUMN IF NOT EXISTS enrollment_id uuid REFERENCES user_enrollments(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS subtopic_id uuid REFERENCES user_nodes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS seconds_focused integer DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_enr_started
  ON focus_sessions (user_id, enrollment_id, started_at DESC);

-- 3. Create active_timers table (Single running timer per student)
CREATE TABLE IF NOT EXISTS active_timers (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES user_enrollments(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('pomodoro', 'countdown', 'stopwatch')),
  started_at timestamptz NOT NULL DEFAULT now(),
  paused_total_seconds integer NOT NULL DEFAULT 0,
  paused_at timestamptz,
  target_seconds integer,
  last_ping_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_active_timers_user_last_ping
  ON active_timers (user_id, last_ping_at);
