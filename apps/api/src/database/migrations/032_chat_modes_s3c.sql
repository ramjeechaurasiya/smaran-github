-- Migration 032: S3-C1 Chat modes support (explain, alternate, numerical)
-- Additive only migration

ALTER TABLE chat_messages_v2
  ALTER COLUMN language DROP NOT NULL;

ALTER TABLE chat_messages_v2
  ADD COLUMN IF NOT EXISTS parent_message_id uuid REFERENCES chat_messages_v2(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ladder_unlocked text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS attempt_text text,
  ADD COLUMN IF NOT EXISTS structured_answer jsonb;

CREATE INDEX IF NOT EXISTS idx_chat_messages_v2_parent_msg
  ON chat_messages_v2 (parent_message_id)
  WHERE parent_message_id IS NOT NULL;
