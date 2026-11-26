-- Migration 020: Study Pack Engine Foundation & AI Usage Monitoring
-- Tables: study_packs, study_pack_reports, study_pack_quiz_attempts, ai_usage
-- Column: notes.version

-- 1. Ensure notes has version column (additive)
ALTER TABLE notes ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

-- 2. Cleanly replace old unused 001 placeholder tables
DROP TABLE IF EXISTS pack_reports CASCADE;
DROP TABLE IF EXISTS flashcard_reviews CASCADE;
DROP TABLE IF EXISTS quiz_answers CASCADE;
DROP TABLE IF EXISTS study_packs CASCADE;

-- 3. Table ai_usage(id, user_id, day, kind, created_at)
CREATE TABLE IF NOT EXISTS ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day text NOT NULL,
  kind text NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_day ON ai_usage(user_id, day);

-- 4. Table study_packs
CREATE TABLE study_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES user_enrollments(id) ON DELETE CASCADE,
  note_id uuid NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  note_version integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('mind_map', 'flowchart', 'formula_sheet', 'cheat_sheet', 'flashcards', 'daily_quiz')),
  status text NOT NULL CHECK (status IN ('draft', 'approved', 'reported_removed', 'NO_PROCESS')),
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  covers_lines integer NOT NULL DEFAULT 0,
  total_lines integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  approved_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_study_packs_user_enrollment ON study_packs(user_id, enrollment_id);
CREATE INDEX IF NOT EXISTS idx_study_packs_note ON study_packs(note_id, created_at DESC);

-- 5. Table study_pack_reports
CREATE TABLE IF NOT EXISTS study_pack_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pack_id uuid NOT NULL REFERENCES study_packs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_n integer,
  reason text,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_pack_reports_pack ON study_pack_reports(pack_id);

-- 6. Table study_pack_quiz_attempts (records quiz try and reveals answer)
CREATE TABLE IF NOT EXISTS study_pack_quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pack_id uuid NOT NULL REFERENCES study_packs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_n integer NOT NULL,
  selected_index integer NOT NULL,
  is_correct boolean NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE(pack_id, user_id, item_n)
);

CREATE INDEX IF NOT EXISTS idx_study_pack_attempts_pack_user ON study_pack_quiz_attempts(pack_id, user_id);
