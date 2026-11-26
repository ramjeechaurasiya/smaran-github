-- Migration 026: Save Quota & Rate Limiter Enhancements
-- Additive only migration

-- 1. Add SHA-256 file_hash and waiting_reason to notes table
ALTER TABLE notes
  ADD COLUMN IF NOT EXISTS file_hash text,
  ADD COLUMN IF NOT EXISTS waiting_reason text,
  ADD COLUMN IF NOT EXISTS ocr_error_message text;

CREATE INDEX IF NOT EXISTS idx_notes_file_hash
  ON notes(user_id, file_hash)
  WHERE deleted_at IS NULL;

-- 2. Add pages, calls, tokens_in, tokens_out to ai_usage table
ALTER TABLE ai_usage
  ADD COLUMN IF NOT EXISTS pages integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS calls integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS tokens_in integer,
  ADD COLUMN IF NOT EXISTS tokens_out integer;

CREATE INDEX IF NOT EXISTS idx_ai_usage_kind_day
  ON ai_usage(user_id, day, kind);
