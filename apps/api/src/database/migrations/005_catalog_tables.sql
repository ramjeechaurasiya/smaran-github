-- Migration 005: New Syllabus Catalog Tables & Student Linkage

-- 1. Catalog Exam Families (e.g. Boards, Competitive, Banking, Government)
CREATE TABLE IF NOT EXISTS catalog_exam_family (
  id text PRIMARY KEY,
  name text NOT NULL,
  display_label text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz
);

-- 2. Catalog Exams (e.g. CBSE, ICSE, UP Board, JEE Main, NEET, IBPS PO, SSC CGL...)
CREATE TABLE IF NOT EXISTS catalog_exam (
  id text PRIMARY KEY,
  exam_family_id text NOT NULL REFERENCES catalog_exam_family(id),
  name text NOT NULL,
  display_label text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz
);

-- 3. Catalog Stages (e.g. Preliminary, Main, Phase 1, Tier 1...)
CREATE TABLE IF NOT EXISTS catalog_stage (
  id text PRIMARY KEY,
  name text NOT NULL,
  display_label text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz
);

-- 4. Catalog Streams (e.g. Science, Commerce, Humanities)
CREATE TABLE IF NOT EXISTS catalog_stream (
  id text PRIMARY KEY,
  name text NOT NULL,
  display_label text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz
);

-- 5. Catalog Classes (e.g. 9, 10, 11, 12)
CREATE TABLE IF NOT EXISTS catalog_class (
  id text PRIMARY KEY,
  name text NOT NULL,
  display_label text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz
);

-- 6. Catalog Subjects (e.g. Physics, Chemistry, Accountancy...)
CREATE TABLE IF NOT EXISTS catalog_subject (
  id text PRIMARY KEY,
  name text NOT NULL,
  display_label text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz
);

-- 7. Catalog Offerings (which subjects exist for which exam, stage, stream, class)
CREATE TABLE IF NOT EXISTS catalog_offering (
  id text PRIMARY KEY,
  exam_id text NOT NULL REFERENCES catalog_exam(id),
  stage_id text REFERENCES catalog_stage(id),
  stream_id text REFERENCES catalog_stream(id),
  class_id text REFERENCES catalog_class(id),
  subject_id text NOT NULL REFERENCES catalog_subject(id),
  sort_order int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_catalog_offering_lookup 
  ON catalog_offering (exam_id, stage_id, stream_id, class_id, status);

-- 8. Catalog Chapters (2377 authentic curriculum chapters)
CREATE TABLE IF NOT EXISTS catalog_chapter (
  id text PRIMARY KEY,
  offering_id text NOT NULL REFERENCES catalog_offering(id),
  name text NOT NULL,
  display_label text NOT NULL,
  chapter_no int NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz,
  admin_edited boolean NOT NULL DEFAULT false,
  verified boolean NOT NULL DEFAULT true,
  verified_on date
);
CREATE INDEX IF NOT EXISTS idx_catalog_chapter_lookup 
  ON catalog_chapter (offering_id, status, sort_order);

-- 9. Catalog Import Reports
CREATE TABLE IF NOT EXISTS catalog_import_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filename text NOT NULL,
  report_markdown text NOT NULL,
  applied boolean NOT NULL DEFAULT false,
  stats jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 10. Update user_nodes to link directly with catalog items
ALTER TABLE user_nodes ADD COLUMN IF NOT EXISTS catalog_id text;
ALTER TABLE user_nodes ADD COLUMN IF NOT EXISTS is_custom boolean NOT NULL DEFAULT false;

-- Allow user_nodes.name to be nullable for catalog items (read at query time)
ALTER TABLE user_nodes ALTER COLUMN name DROP NOT NULL;

-- Expand status check constraint to include 'archived'
ALTER TABLE user_nodes DROP CONSTRAINT IF EXISTS user_nodes_status_check;
ALTER TABLE user_nodes ADD CONSTRAINT user_nodes_status_check 
  CHECK (status IN ('untouched', 'in_progress', 'done', 'archived'));

CREATE INDEX IF NOT EXISTS idx_user_nodes_catalog_link 
  ON user_nodes (user_id, catalog_id) WHERE deleted_at IS NULL;
