-- Migration 022: Notes OCR Background Reading Engine
-- Columns: ocr_status, ocr_unread, ocr_engine, ocr_at
-- Additive migration on notes table

ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS ocr_status text NOT NULL DEFAULT 'none'
    CHECK (ocr_status IN ('none', 'reading', 'read', 'partial', 'failed')),
  ADD COLUMN IF NOT EXISTS ocr_unread jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS ocr_engine text
    CHECK (ocr_engine IS NULL OR ocr_engine IN ('text_layer', 'gemini')),
  ADD COLUMN IF NOT EXISTS ocr_at timestamptz;

-- Set initial status for existing text notes to 'read', and existing file notes to 'none'
UPDATE notes
  SET ocr_status = 'read'
  WHERE kind = 'text' AND (ocr_status IS NULL OR ocr_status = 'none');

-- Index for querying notes by OCR status (e.g. for stuck job cleanup and background worker)
CREATE INDEX IF NOT EXISTS idx_notes_ocr_status
  ON notes(ocr_status, updated_at)
  WHERE deleted_at IS NULL AND kind = 'file';
