-- Migration 024: Study Pack Sets, Labels, and Soft Deletion
-- Add columns: run_id, set_label, deleted_at

ALTER TABLE study_packs ADD COLUMN IF NOT EXISTS run_id text;
ALTER TABLE study_packs ADD COLUMN IF NOT EXISTS set_label text;
ALTER TABLE study_packs ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

-- Index for fast lookup of active sets by node and user
CREATE INDEX IF NOT EXISTS idx_study_packs_node_run ON study_packs(node_id, run_id, created_at DESC) WHERE deleted_at IS NULL;

-- Backfill: existing packs of one node become one "Earlier set" per node. No data loss.
UPDATE study_packs
SET run_id = 'run_legacy_' || replace(node_id::text, '-', ''),
    set_label = 'Earlier set'
WHERE run_id IS NULL AND node_id IS NOT NULL;
