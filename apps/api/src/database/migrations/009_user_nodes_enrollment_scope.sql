-- Migration 009: Per-Enrollment Scoping for user_nodes and Adjusted Unique Index
-- Resolves Phase 2 Part D requirement D2:
-- 1. Links custom user_nodes (subject, chapter, section) to user_enrollments(id)
-- 2. Backfills unambiguous custom nodes (where user has exactly 1 enrollment)
-- 3. Drops global migration 008 indexes and replaces them with per-enrollment custom unique indexes

-- 1. Add nullable enrollment_id foreign key to user_nodes
ALTER TABLE user_nodes 
  ADD COLUMN IF NOT EXISTS enrollment_id UUID REFERENCES user_enrollments(id) ON DELETE SET NULL;

-- 2. Create index on enrollment_id for fast scoped lookups
CREATE INDEX IF NOT EXISTS idx_user_nodes_enrollment 
  ON user_nodes(enrollment_id) 
  WHERE deleted_at IS NULL;

-- 3. Backfill ONLY unambiguous custom nodes (user has exactly 1 enrollment record)
-- Leaves ambiguous records (0 or >1 enrollments) untouched with enrollment_id = NULL
UPDATE user_nodes un
SET enrollment_id = single_enr.id
FROM (
  SELECT user_id, (array_agg(id))[1] AS id
  FROM user_enrollments
  GROUP BY user_id
  HAVING count(*) = 1
) single_enr
WHERE un.user_id = single_enr.user_id
  AND un.catalog_id IS NULL
  AND un.enrollment_id IS NULL;

-- 4. Drop migration 008 global unique indexes that blocked cross-exam legitimate cases
DROP INDEX IF EXISTS idx_user_nodes_custom_subject_unique;
DROP INDEX IF EXISTS idx_user_nodes_custom_child_unique;

-- 5. Create per-enrollment strict functional unique indexes restricted to custom nodes (catalog_id IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_nodes_custom_subject_enrollment_unique
  ON user_nodes (user_id, enrollment_id, lower(regexp_replace(trim(name), '\s+', ' ', 'g')))
  WHERE parent_id IS NULL AND catalog_id IS NULL AND deleted_at IS NULL AND name IS NOT NULL AND enrollment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_nodes_custom_child_enrollment_unique
  ON user_nodes (user_id, enrollment_id, parent_id, lower(regexp_replace(trim(name), '\s+', ' ', 'g')))
  WHERE parent_id IS NOT NULL AND catalog_id IS NULL AND deleted_at IS NULL AND name IS NOT NULL AND enrollment_id IS NOT NULL;
