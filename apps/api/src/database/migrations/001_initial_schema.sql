-- SMARAN (स्मरण) — INITIAL SCHEMA MIGRATION
-- Enables citext and pgcrypto extensions
CREATE EXTENSION IF NOT EXISTS "citext";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- 1. ACCOUNTS & AUTHENTICATION
-- ==============================================================================
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext UNIQUE NOT NULL,
  password_hash text,                       -- argon2id hash; null for Google-only accounts
  email_verified_at timestamptz,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student')),
  onboarded_at timestamptz,
  created_at timestamptz DEFAULT now(),
  last_login_at timestamptz,
  is_disabled boolean DEFAULT false,        -- Admin toggle
  deleted_at timestamptz                    -- Soft-delete / account deletion marker
);

CREATE TABLE IF NOT EXISTS auth_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  provider text NOT NULL,                   -- 'google'
  provider_user_id text NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE (provider, provider_user_id)
);

CREATE TABLE IF NOT EXISTS otp_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  code_hash text NOT NULL,                  -- Keyed hash of 6-digit code
  purpose text NOT NULL,                    -- 'verify_email', 'login_2fa'
  expires_at timestamptz NOT NULL,          -- 10-minute lifetime
  attempts int DEFAULT 0,                   -- Max 5 attempts
  consumed_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash text NOT NULL,                 -- Keyed hash of random 32-byte token
  expires_at timestamptz NOT NULL,          -- 30-minute lifetime
  used_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  session_hash text UNIQUE NOT NULL,        -- Hash of random 256-bit opaque cookie token
  user_agent text,
  device_name text,                         -- e.g. "Chrome on Windows", "Safari on iPhone"
  browser text,
  ip inet,
  approx_city text,                         -- Coarse location for 19a Login Activity
  remember boolean DEFAULT false,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_seen_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  first_name text,
  last_name text,
  dob date,
  phone text,
  city text,
  class_grade text,                         -- Class 10, Class 11, Class 12, Repeater
  exam_type text,                           -- JEE, NEET, CBSE, SSC, etc.
  target_exam_date date,
  photo_file_id uuid,
  username citext UNIQUE,
  language text DEFAULT 'en'
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  theme text DEFAULT 'system',              -- 'light' | 'dark' | 'system'
  ui_language text DEFAULT 'en',            -- 'en' | 'hi'
  explain_language text DEFAULT 'hinglish', -- 'en' | 'hi' | 'hinglish'
  reminders_enabled boolean DEFAULT true,
  reminder_time time DEFAULT '20:30',
  email_reminders boolean DEFAULT true,
  timezone text DEFAULT 'Asia/Kolkata'
);

CREATE TABLE IF NOT EXISTS two_factor_auth (
  user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  totp_secret text NOT NULL,                -- Encrypted or encoded TOTP secret
  backup_codes_hashes text[] NOT NULL DEFAULT '{}',
  enabled boolean DEFAULT false,
  enabled_at timestamptz
);

CREATE TABLE IF NOT EXISTS security_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  event_type text NOT NULL,                 -- 'password_changed', 'email_changed', 'new_device_login', '2fa_enabled', '2fa_disabled'
  description text NOT NULL,                -- Human-readable summary for Screen 19b
  ip inet,
  user_agent text,
  approx_city text,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_security_events_user ON security_events(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS data_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','preparing','ready','error')),
  file_key text,
  download_token text,
  expires_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- ==============================================================================
-- 2. SYLLABUS TEMPLATES (PART B)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS syllabus_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_group text NOT NULL,                 -- 'jee' | 'neet' | 'cbse' | 'up_board' | 'icse_isc' | 'ssc' | 'banking'
  label text NOT NULL,
  source_year int,
  is_current boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS syllabus_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES syllabus_versions ON DELETE CASCADE,
  parent_id uuid REFERENCES syllabus_nodes ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('exam','board_or_stage','class_or_level','stream','subject','section','chapter','subsection','subtopic')),
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  textbook text,
  source_name text,
  source_type text CHECK (source_type IN ('textbook','official syllabus','exam notification')),
  source_year int,
  verified boolean DEFAULT false,
  verified_on date,
  note text
);
CREATE INDEX IF NOT EXISTS idx_syllabus_nodes_lookup ON syllabus_nodes (version_id, parent_id, sort_order);

CREATE TABLE IF NOT EXISTS exam_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  path jsonb NOT NULL,                      -- e.g. {"group":"board","board":"cbse","class":10}
  assigned_node_ids uuid[] NOT NULL,
  label text
);

CREATE TABLE IF NOT EXISTS to_verify (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id uuid NOT NULL REFERENCES syllabus_nodes ON DELETE CASCADE,
  reason text NOT NULL,
  resolved_at timestamptz
);

-- ==============================================================================
-- 3. STUDENT'S PERSONAL TREE & ONBOARDING
-- ==============================================================================
CREATE TABLE IF NOT EXISTS user_exam_selections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  exam_catalog_id uuid REFERENCES exam_catalog,
  version_id uuid REFERENCES syllabus_versions,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  parent_id uuid REFERENCES user_nodes ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('subject','section','chapter','subsection','subtopic')),
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  template_node_id uuid REFERENCES syllabus_nodes,
  edited boolean DEFAULT false,             -- true if student modified name/position
  verified boolean DEFAULT false,
  source_note text,
  icon text,
  color text,
  status text DEFAULT 'untouched' CHECK (status IN ('untouched','in_progress','done')),
  created_at timestamptz DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_user_nodes_lookup ON user_nodes (user_id, parent_id, sort_order) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS template_update_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  version_id uuid REFERENCES syllabus_versions,
  summary jsonb,
  seen_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- ==============================================================================
-- 4. FILES & NOTES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL,                       -- 'photo' | 'pdf' | 'voice' | 'profile_photo' | 'export'
  storage_key text NOT NULL,
  mime text,
  size_bytes bigint,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes ON DELETE CASCADE,
  note_date date NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('photo','pdf','voice','typed')),
  source_label text,
  file_id uuid REFERENCES files,
  status text DEFAULT 'uploading' CHECK (status IN ('uploading','recognising','ready','partial','failed')),
  created_at timestamptz DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_notes_lookup ON notes (user_id, node_id, note_date) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS note_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES notes ON DELETE CASCADE,
  line_no int NOT NULL,
  text text,
  read_ok boolean DEFAULT true,
  confidence numeric(4,3),
  UNIQUE (note_id, line_no)
);

-- ==============================================================================
-- 5. AI STUDY PACKS & CHAT
-- ==============================================================================
CREATE TABLE IF NOT EXISTS study_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  note_id uuid NOT NULL REFERENCES notes ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('mind_map','flowchart','formula_sheet','cheat_sheet','flashcards','daily_quiz')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('generating','draft','approved','failed')),
  content jsonb NOT NULL DEFAULT '[]',
  coverage_used int,
  coverage_total int,
  model text,
  prompt_version text,
  generated_at timestamptz,
  approved_at timestamptz,
  UNIQUE (note_id, type)
);

CREATE TABLE IF NOT EXISTS pack_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  pack_id uuid NOT NULL REFERENCES study_packs ON DELETE CASCADE,
  item_index int,
  reason text,
  created_at timestamptz DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE IF NOT EXISTS explain_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  node_id uuid REFERENCES user_nodes,
  question text NOT NULL,
  language text DEFAULT 'hinglish',
  answer text,
  attempt int DEFAULT 1,
  understood boolean,
  saved_to_note_id uuid REFERENCES notes,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes ON DELETE CASCADE,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES chat_threads ON DELETE CASCADE,
  role text CHECK (role IN ('user','assistant')),
  mode text CHECK (mode IN ('from_notes','explain_simply','hint','steps','solution','solved_example')),
  content text NOT NULL,
  source_lines jsonb,
  language text,
  created_at timestamptz DEFAULT now()
);

-- ==============================================================================
-- 6. PLANNER & FOCUS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS planner_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  plan_date date NOT NULL,
  UNIQUE (user_id, plan_date)
);

CREATE TABLE IF NOT EXISTS planner_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day_id uuid NOT NULL REFERENCES planner_days ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes ON DELETE CASCADE,
  planned boolean DEFAULT true,
  completed boolean DEFAULT false,
  rolled_over_from date,
  sort_order int DEFAULT 0
);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  node_id uuid REFERENCES user_nodes,
  mode text CHECK (mode IN ('pomodoro','countdown','stopwatch')),
  planned_seconds int,
  actual_seconds int,
  started_at timestamptz DEFAULT now(),
  ended_at timestamptz
);

-- ==============================================================================
-- 7. REVISION & MISTAKES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS revision_schedule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes ON DELETE CASCADE,
  note_id uuid NOT NULL REFERENCES notes ON DELETE CASCADE,
  gap_days int NOT NULL CHECK (gap_days IN (1,3,7,15,30)),
  due_date date NOT NULL,
  done_at timestamptz,
  reminded_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_revision_due ON revision_schedule (user_id, due_date) WHERE done_at IS NULL;

CREATE TABLE IF NOT EXISTS flashcard_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  pack_id uuid NOT NULL REFERENCES study_packs ON DELETE CASCADE,
  card_index int NOT NULL,
  knew boolean NOT NULL,
  reviewed_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quiz_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  quiz_date date NOT NULL,
  pack_ids uuid[] NOT NULL,
  score int DEFAULT 0,
  total int DEFAULT 5,
  started_at timestamptz DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS quiz_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES quiz_sessions ON DELETE CASCADE,
  pack_id uuid REFERENCES study_packs,
  question_index int NOT NULL,
  chosen_option int,
  correct boolean,
  removed_by_report boolean DEFAULT false
);

CREATE TABLE IF NOT EXISTS recall_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  time_limit_seconds int,
  correct_count int DEFAULT 0,
  total int DEFAULT 0,
  best_streak int DEFAULT 0,
  started_at timestamptz DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS mistakes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  node_id uuid REFERENCES user_nodes,
  origin text CHECK (origin IN ('quiz','recall','problem')),
  question text NOT NULL,
  wrong_answer text,
  right_answer text,
  tag text CHECK (tag IN ('concept','calculation','silly')),
  retried_correct boolean,
  created_at timestamptz DEFAULT now()
);

-- ==============================================================================
-- 8. PROGRESS & GAMIFICATION
-- ==============================================================================
CREATE TABLE IF NOT EXISTS mastery (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES user_nodes ON DELETE CASCADE,
  level text NOT NULL DEFAULT 'untouched' CHECK (level IN ('untouched','weak','medium','strong')),
  score numeric(5,2) DEFAULT 0,
  updated_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, node_id)
);

CREATE TABLE IF NOT EXISTS streak_days (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  day date NOT NULL,
  active boolean DEFAULT false,
  PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS xp_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  reason text NOT NULL,
  points int NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS medals (
  code text PRIMARY KEY,
  title text NOT NULL,
  kind text NOT NULL,
  threshold int NOT NULL
);

CREATE TABLE IF NOT EXISTS user_medals (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  medal_code text NOT NULL REFERENCES medals ON DELETE CASCADE,
  earned_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, medal_code)
);

CREATE TABLE IF NOT EXISTS mood_logs (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  day date NOT NULL,
  mood text NOT NULL,
  PRIMARY KEY (user_id, day)
);

-- ==============================================================================
-- 9. SOCIAL
-- ==============================================================================
CREATE TABLE IF NOT EXISTS invite_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token text UNIQUE NOT NULL,
  expires_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS friendships (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  friend_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending','accepted')),
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, friend_id)
);

-- ==============================================================================
-- 10. NOTIFICATIONS & AI USAGE MONITORING
-- ==============================================================================
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL,
  payload jsonb,
  channel text DEFAULT 'in_app',
  sent_at timestamptz,
  read_at timestamptz
);

CREATE TABLE IF NOT EXISTS ai_usage_daily (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  day date NOT NULL,
  generations int DEFAULT 0,
  chat_messages int DEFAULT 0,
  explains int DEFAULT 0,
  PRIMARY KEY (user_id, day)
);

CREATE TABLE IF NOT EXISTS ai_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users ON DELETE SET NULL,
  kind text NOT NULL,
  model text,
  input_tokens int,
  output_tokens int,
  latency_ms int,
  ok boolean NOT NULL,
  error_code text,
  created_at timestamptz DEFAULT now()
);

-- ==============================================================================
-- 11. SMALL ADMIN AREA & AUDIT TRAIL
-- ==============================================================================
CREATE TABLE IF NOT EXISTS admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext UNIQUE NOT NULL,
  password_hash text NOT NULL,              -- argon2id
  totp_secret text,                         -- TOTP 2FA secret
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin','syllabus_editor')),
  created_at timestamptz DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES admin_users ON DELETE CASCADE,
  session_hash text UNIQUE NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES admin_users ON DELETE SET NULL,
  action text NOT NULL,
  target_type text,
  target_id text,
  details jsonb,
  created_at timestamptz DEFAULT now()
);
