-- Migration 017: Phase P4 - Spaced Repetition and Student Scheduled Revisions
-- Strictly additive only.

-- 1. Add revision flags to plan_items and focus_sessions
ALTER TABLE plan_items
  ADD COLUMN IF NOT EXISTS is_revision boolean NOT NULL DEFAULT false;

ALTER TABLE focus_sessions
  ADD COLUMN IF NOT EXISTS is_revision boolean NOT NULL DEFAULT false;

-- 2. Create chapter_revisions table
CREATE TABLE IF NOT EXISTS chapter_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES user_enrollments(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes(id) ON DELETE CASCADE,
  is_manual boolean NOT NULL DEFAULT false,
  scheduled_date date NOT NULL,
  repeat_pattern text,
  step_index integer NOT NULL DEFAULT 0,
  last_gap_days integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'pending',
  completed_at timestamptz,
  last_feedback text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- At most one active pending automatic revision per chapter per enrollment
CREATE UNIQUE INDEX IF NOT EXISTS idx_chapter_revisions_active_auto
  ON chapter_revisions (user_id, enrollment_id, node_id)
  WHERE is_manual = false AND status = 'pending';

CREATE INDEX IF NOT EXISTS idx_chapter_revisions_user_date
  ON chapter_revisions (user_id, enrollment_id, scheduled_date);

CREATE INDEX IF NOT EXISTS idx_chapter_revisions_user_node
  ON chapter_revisions (user_id, node_id);
