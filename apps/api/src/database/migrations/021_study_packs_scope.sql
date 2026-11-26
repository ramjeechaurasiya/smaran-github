-- Migration 021: Study Pack Scope (Whole Chapter & Subtopic)
-- Add columns: node_id, scope_notes
-- Alter: note_id DROP NOT NULL, note_version DROP NOT NULL

-- 1. Add node_id (references user_nodes) and scope_notes jsonb
ALTER TABLE study_packs ADD COLUMN IF NOT EXISTS node_id uuid REFERENCES user_nodes(id) ON DELETE CASCADE;
ALTER TABLE study_packs ADD COLUMN IF NOT EXISTS scope_notes jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 2. Make note_id and note_version nullable (since study pack now belongs to node_id scope)
ALTER TABLE study_packs ALTER COLUMN note_id DROP NOT NULL;
ALTER TABLE study_packs ALTER COLUMN note_version DROP NOT NULL;

-- 3. Backfill existing study_packs rows:
-- Set node_id from the note's node_id
UPDATE study_packs sp
SET node_id = n.node_id
FROM notes n
WHERE sp.note_id = n.id AND sp.node_id IS NULL;

-- Set scope_notes if empty from note_id and note_version
UPDATE study_packs
SET scope_notes = jsonb_build_array(jsonb_build_object('note_id', note_id, 'version', note_version))
WHERE (scope_notes IS NULL OR scope_notes = '[]'::jsonb) AND note_id IS NOT NULL;

-- 4. Create index for fast scope lookup
CREATE INDEX IF NOT EXISTS idx_study_packs_node ON study_packs(node_id, created_at DESC);
