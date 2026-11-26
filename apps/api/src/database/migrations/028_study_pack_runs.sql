-- Migration 028: Study Pack Runs tracking (Parts 1, 5, 6)
-- Tracks in-progress runs, status per kind, error messages, and last progress timestamp
CREATE TABLE IF NOT EXISTS study_pack_runs (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES user_enrollments(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'running', -- 'running', 'completed', 'partial', 'failed'
  set_label text NOT NULL,
  scope_notes jsonb DEFAULT '[]'::jsonb,
  selected_note_ids jsonb DEFAULT '[]'::jsonb,
  kinds_status jsonb DEFAULT '{}'::jsonb, -- e.g. {"mind_map": "done", "flowchart": "making", ...}
  kinds_errors jsonb DEFAULT '{}'::jsonb,
  error_message text NULL,
  last_progress_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_study_pack_runs_user_node ON study_pack_runs(user_id, node_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_study_pack_runs_stale ON study_pack_runs(status, last_progress_at) WHERE status = 'running';
