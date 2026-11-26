-- Migration 030: Chat Threads v2 and Chat Messages v2
-- Additive only migration

CREATE TABLE IF NOT EXISTS chat_threads_v2 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES user_enrollments(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes(id) ON DELETE CASCADE,
  title text NOT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_chat_threads_v2_user_node_updated
  ON chat_threads_v2 (user_id, node_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages_v2 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES chat_threads_v2(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES user_enrollments(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('notes', 'explain', 'numerical', 'alternate')),
  language text NOT NULL CHECK (language IN ('en', 'hi', 'hinglish')),
  question text NOT NULL,
  answer jsonb,
  citations jsonb,
  understood boolean,
  flagged boolean NOT NULL DEFAULT false,
  model text,
  attempts integer DEFAULT 1,
  status text NOT NULL CHECK (status IN ('complete', 'failed')),
  reason_code text,
  created_at timestamptz DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_v2_thread_created
  ON chat_messages_v2 (thread_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_v2_user_id
  ON chat_messages_v2 (user_id, id);
