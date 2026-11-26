-- Migration 029: Allow AI_TIMEOUT in notes_ocr_error_code_check
-- Additive only migration

ALTER TABLE notes DROP CONSTRAINT IF EXISTS notes_ocr_error_code_check;
ALTER TABLE notes ADD CONSTRAINT notes_ocr_error_code_check CHECK (
  ocr_error_code IS NULL OR ocr_error_code IN ('UNREADABLE', 'AI_RATE_LIMIT', 'AI_ERROR', 'SAVE_ERROR', 'TOO_LARGE', 'AI_TIMEOUT')
);
