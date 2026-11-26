-- Migration 004: Enhance focus_sessions schema and enforce unique user_nodes constraint

-- 1. Clean up leftover test/dev sessions as per requirement 5
DELETE FROM focus_sessions;

-- 2. Enhance focus_sessions table with subject_id, chapter_id, duration_seconds, and completed
ALTER TABLE focus_sessions
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES user_nodes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS chapter_id uuid REFERENCES user_nodes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS duration_seconds integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed boolean DEFAULT true;

-- Ensure node_id allows ON DELETE SET NULL or CASCADE if altered
ALTER TABLE focus_sessions
  DROP CONSTRAINT IF EXISTS focus_sessions_node_id_fkey;

ALTER TABLE focus_sessions
  ADD CONSTRAINT focus_sessions_node_id_fkey
  FOREIGN KEY (node_id) REFERENCES user_nodes(id) ON DELETE SET NULL;

-- 3. Deduplicate existing user_nodes before creating unique index
DELETE FROM user_nodes a
USING user_nodes b
WHERE a.id > b.id
  AND a.user_id = b.user_id
  AND a.parent_id IS NOT DISTINCT FROM b.parent_id
  AND LOWER(TRIM(a.name)) = LOWER(TRIM(b.name));

-- 4. Add unique index preventing duplicate nodes with identical parent & name for same user
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_nodes_unique_parent_name
  ON user_nodes (user_id, parent_id, LOWER(name));

-- 5. Add performance index on focus_sessions for user_id and started_at
CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_started
  ON focus_sessions (user_id, started_at DESC);
