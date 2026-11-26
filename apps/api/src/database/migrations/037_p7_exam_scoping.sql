-- Migration 037: Exam Scoping for Learning Tables
-- Additive only: adds exam_type to mistakes, recall_state, study_events, and weekly_reports
-- Creates indexes on (user_id, exam_type)
-- Backfills NULLs from active enrollment

ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS exam_type TEXT;
ALTER TABLE recall_state ADD COLUMN IF NOT EXISTS exam_type TEXT;
ALTER TABLE study_events ADD COLUMN IF NOT EXISTS exam_type TEXT;
ALTER TABLE weekly_reports ADD COLUMN IF NOT EXISTS exam_type TEXT;

CREATE INDEX IF NOT EXISTS idx_mistakes_user_exam ON mistakes (user_id, exam_type);
CREATE INDEX IF NOT EXISTS idx_recall_user_exam ON recall_state (user_id, exam_type);
CREATE INDEX IF NOT EXISTS idx_study_events_user_exam ON study_events (user_id, exam_type);
CREATE INDEX IF NOT EXISTS idx_weekly_reports_user_exam ON weekly_reports (user_id, exam_type);

-- Backfill mistakes from active enrollment or user profiles
UPDATE mistakes m
SET exam_type = CASE
  WHEN LOWER(COALESCE(ue.exam_family, ue.exam_id, up.exam_type, '')) LIKE '%neet%' THEN 'NEET'
  ELSE 'JEE'
END
FROM users u
LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
LEFT JOIN user_profiles up ON u.id = up.user_id
WHERE m.user_id = u.id AND m.exam_type IS NULL;

-- Backfill recall_state
UPDATE recall_state r
SET exam_type = CASE
  WHEN LOWER(COALESCE(ue.exam_family, ue.exam_id, up.exam_type, '')) LIKE '%neet%' THEN 'NEET'
  ELSE 'JEE'
END
FROM users u
LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
LEFT JOIN user_profiles up ON u.id = up.user_id
WHERE r.user_id = u.id AND r.exam_type IS NULL;

-- Backfill study_events
UPDATE study_events s
SET exam_type = CASE
  WHEN LOWER(COALESCE(ue.exam_family, ue.exam_id, up.exam_type, '')) LIKE '%neet%' THEN 'NEET'
  ELSE 'JEE'
END
FROM users u
LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
LEFT JOIN user_profiles up ON u.id = up.user_id
WHERE s.user_id = u.id AND s.exam_type IS NULL;

-- Backfill weekly_reports
UPDATE weekly_reports w
SET exam_type = CASE
  WHEN LOWER(COALESCE(ue.exam_family, ue.exam_id, up.exam_type, '')) LIKE '%neet%' THEN 'NEET'
  ELSE 'JEE'
END
FROM users u
LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
LEFT JOIN user_profiles up ON u.id = up.user_id
WHERE w.user_id = u.id AND w.exam_type IS NULL;

-- Update weekly_reports unique constraint to include exam_type
ALTER TABLE weekly_reports DROP CONSTRAINT IF EXISTS weekly_reports_user_id_week_key_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_weekly_reports_user_week_exam ON weekly_reports (user_id, week_key, exam_type);

