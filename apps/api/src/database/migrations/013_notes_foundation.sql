-- Migration 013: Phase 4A Notes Foundation
-- Tables: notes, note_settings
-- Additive only: Does NOT modify user_nodes columns.

-- 1. Cleanly replace the unused 001 placeholder notes and note_lines tables (both had 0 rows)
DROP TABLE IF EXISTS note_lines CASCADE;
DROP TABLE IF EXISTS notes CASCADE;

-- 2. Create the real Phase 4A notes table
CREATE TABLE notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES user_enrollments(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('text', 'file')),
  body text CHECK (body IS NULL OR length(body) <= 20000),
  file_original_name text,
  file_mime text,
  file_size_bytes bigint,
  storage_key text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  deleted_at timestamptz
);

-- Fast lookup indexes
CREATE INDEX IF NOT EXISTS idx_notes_node_active
  ON notes(node_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notes_user_enrollment
  ON notes(user_id, enrollment_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notes_user_storage
  ON notes(user_id, file_size_bytes)
  WHERE deleted_at IS NULL AND kind = 'file';

-- 3. Create note_settings table for chapter-level settings
CREATE TABLE IF NOT EXISTS note_settings (
  node_id uuid NOT NULL REFERENCES user_nodes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  use_own_notes boolean NOT NULL DEFAULT false,
  updated_at timestamptz DEFAULT now(),
  PRIMARY KEY (node_id, user_id)
);

-- 4. Re-establish any foreign keys from existing placeholder tables if they exist
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'study_packs') THEN
    ALTER TABLE study_packs DROP CONSTRAINT IF EXISTS study_packs_note_id_fkey;
    ALTER TABLE study_packs ADD CONSTRAINT study_packs_note_id_fkey FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'explain_requests') THEN
    ALTER TABLE explain_requests DROP CONSTRAINT IF EXISTS explain_requests_saved_to_note_id_fkey;
    ALTER TABLE explain_requests ADD CONSTRAINT explain_requests_saved_to_note_id_fkey FOREIGN KEY (saved_to_note_id) REFERENCES notes(id) ON DELETE SET NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'revision_schedule') THEN
    ALTER TABLE revision_schedule DROP CONSTRAINT IF EXISTS revision_schedule_note_id_fkey;
    ALTER TABLE revision_schedule ADD CONSTRAINT revision_schedule_note_id_fkey FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE;
  END IF;
END $$;
