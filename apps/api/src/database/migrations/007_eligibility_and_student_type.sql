-- Migration 007: Eligibility Rules and Student Types

-- 1. Catalog Eligibility Table
CREATE TABLE IF NOT EXISTS catalog_eligibility (
  id text PRIMARY KEY,
  exam_family text NOT NULL,
  exam text,
  student_type text NOT NULL,
  stream text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_catalog_eligibility_lookup 
  ON catalog_eligibility (student_type, stream, exam_family, exam);

-- 2. Extend user_profiles with student_type and stream
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS student_type text;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS stream text;

-- 3. Create user_enrollments table for single-active-exam tracking
CREATE TABLE IF NOT EXISTS user_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_type text NOT NULL,
  stream text,
  exam_family text NOT NULL,
  exam_id text NOT NULL REFERENCES catalog_exam(id),
  stage_id text REFERENCES catalog_stage(id),
  stream_id text REFERENCES catalog_stream(id),
  class_ids text[],
  is_active boolean NOT NULL DEFAULT true,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_enrollments_one_active
  ON user_enrollments (user_id) WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_user_enrollments_user_active
  ON user_enrollments (user_id, is_active);
