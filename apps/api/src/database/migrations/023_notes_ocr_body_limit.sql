-- Migration 023: Notes OCR Body Limit, Chunk Progress, and Error Code
-- Additive migration on notes table

-- 1. Replace notes_body_check to allow file notes up to MAX_RECOGNIZED_TEXT_CHARS (180,000 chars)
-- while keeping typed notes strictly at 20,000 chars.
ALTER TABLE notes DROP CONSTRAINT IF EXISTS notes_body_check;
ALTER TABLE notes ADD CONSTRAINT notes_body_check CHECK (
  (body IS NULL) OR
  (kind = 'text' AND length(body) <= 20000) OR
  (kind = 'file' AND length(body) <= 180000)
);

-- 2. Add ocr_error_code for honest error reporting
ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS ocr_error_code text
    CHECK (ocr_error_code IS NULL OR ocr_error_code IN ('UNREADABLE', 'AI_RATE_LIMIT', 'AI_ERROR', 'SAVE_ERROR', 'TOO_LARGE'));

-- 3. Add progress columns for chunk-by-chunk page tracking
ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS pages_done integer,
  ADD COLUMN IF NOT EXISTS pages_total integer;
