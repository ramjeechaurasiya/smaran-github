-- Migration 012: Add nullable class_id to user_nodes
-- Rationale: Allows student-created custom chapters to be associated with an official catalog class
-- in subjects with multiple classes (e.g. NEET/JEE Class 11 and 12).
-- Nullable and additive: NULL indicates legacy custom chapters created prior to this pass.
-- Catalog tables are never modified.

ALTER TABLE user_nodes
  ADD COLUMN IF NOT EXISTS class_id text REFERENCES catalog_class(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_user_nodes_class_id
  ON user_nodes(class_id)
  WHERE class_id IS NOT NULL AND deleted_at IS NULL;
