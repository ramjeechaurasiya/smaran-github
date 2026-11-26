-- ==============================================================================
-- Migration 033: P6 Mistake Notebook, Leitner Quick Recall, and Study Events
-- ==============================================================================

-- 1. Study Events (Additive Event Layer)
CREATE TABLE IF NOT EXISTS study_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  type text NOT NULL,
  subject_id uuid,
  topic_id uuid,
  note_id uuid,
  ref_key text,
  payload jsonb DEFAULT '{}'::jsonb,
  occurred_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_events_user_occurred ON study_events(user_id, occurred_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_study_events_idempotent ON study_events(user_id, type, ref_key) WHERE ref_key IS NOT NULL;

-- 2. Additive columns for mistakes table
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS source text DEFAULT 'manual' CHECK (source IN ('quiz', 'flashcard', 'manual'));
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS source_key text DEFAULT gen_random_uuid()::text;
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES user_nodes(id) ON DELETE SET NULL;
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS topic_id uuid REFERENCES user_nodes(id) ON DELETE SET NULL;
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS note_id uuid REFERENCES notes(id) ON DELETE SET NULL;
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS options jsonb DEFAULT '[]'::jsonb;
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS correct_answer text;
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS user_answer text;
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS explanation text;
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS source_lines int[] DEFAULT '{}';
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS status text DEFAULT 'open' CHECK (status IN ('open', 'revising', 'mastered'));
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS times_wrong int DEFAULT 1;
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS last_wrong_at timestamptz DEFAULT now();
ALTER TABLE mistakes ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

-- Backfill source_key and unique constraint
UPDATE mistakes SET source_key = gen_random_uuid()::text WHERE source_key IS NULL;
UPDATE mistakes SET correct_answer = right_answer WHERE correct_answer IS NULL AND right_answer IS NOT NULL;
UPDATE mistakes SET user_answer = wrong_answer WHERE user_answer IS NULL AND wrong_answer IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mistakes_user_source_key ON mistakes(user_id, source, source_key);
CREATE INDEX IF NOT EXISTS idx_mistakes_user_status ON mistakes(user_id, status);

-- 3. Quick Recall Leitner State
CREATE TABLE IF NOT EXISTS recall_state (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('flashcard', 'mistake')),
  item_key text NOT NULL,
  box int NOT NULL DEFAULT 1 CHECK (box BETWEEN 1 AND 5),
  due_at timestamptz NOT NULL DEFAULT now(),
  last_result text,
  streak_correct int NOT NULL DEFAULT 0,
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT uq_recall_state_user_item UNIQUE (user_id, item_type, item_key)
);

CREATE INDEX IF NOT EXISTS idx_recall_state_user_due ON recall_state(user_id, due_at);
