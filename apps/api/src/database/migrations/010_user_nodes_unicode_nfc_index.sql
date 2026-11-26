-- Migration 010: Normalize Unicode NFC in per-enrollment unique indexes
-- Aligns database functional unique indexes with the @smaran/shared normalization helper:
-- trim(), collapse inner whitespace, Unicode NFC via normalize(..., NFC), and lower()

DROP INDEX IF EXISTS idx_user_nodes_custom_subject_enrollment_unique;
DROP INDEX IF EXISTS idx_user_nodes_custom_child_enrollment_unique;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_nodes_custom_subject_enrollment_unique
  ON user_nodes (user_id, enrollment_id, lower(normalize(regexp_replace(trim(name), '\s+', ' ', 'g'), NFC)))
  WHERE parent_id IS NULL AND catalog_id IS NULL AND deleted_at IS NULL AND name IS NOT NULL AND enrollment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_nodes_custom_child_enrollment_unique
  ON user_nodes (user_id, enrollment_id, parent_id, lower(normalize(regexp_replace(trim(name), '\s+', ' ', 'g'), NFC)))
  WHERE parent_id IS NOT NULL AND catalog_id IS NULL AND deleted_at IS NULL AND name IS NOT NULL AND enrollment_id IS NOT NULL;
