-- Migration 031: Add client_request_id to chat_messages_v2 for idempotency
-- Additive only migration

ALTER TABLE chat_messages_v2
  ADD COLUMN IF NOT EXISTS client_request_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_messages_v2_user_client_req
  ON chat_messages_v2 (user_id, client_request_id)
  WHERE client_request_id IS NOT NULL;
