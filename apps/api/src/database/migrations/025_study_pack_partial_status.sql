-- Migration 025: Add 'partial' and 'failed' to study_packs.status CHECK constraint (Additive only)
ALTER TABLE study_packs DROP CONSTRAINT IF EXISTS study_packs_status_check;
ALTER TABLE study_packs ADD CONSTRAINT study_packs_status_check CHECK (status IN ('draft', 'approved', 'failed', 'reported_removed', 'NO_PROCESS', 'partial'));
