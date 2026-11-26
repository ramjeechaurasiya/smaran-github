-- Migration 041: Syllabus Catalog Administration & Audit Log Actions
-- Additive only migration for Screen N3d (Task P9-B)

-- 1. Extend admin_audit_log to support syllabus actions and target_node_id
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT con.conname
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
        WHERE rel.relname = 'admin_audit_log'
          AND con.contype = 'c'
          AND pg_get_constraintdef(con.oid) LIKE '%action%'
    ) LOOP
        EXECUTE 'ALTER TABLE admin_audit_log DROP CONSTRAINT IF EXISTS ' || quote_ident(r.conname);
    END LOOP;
END $$;

ALTER TABLE admin_audit_log DROP CONSTRAINT IF EXISTS admin_audit_log_action_check;
ALTER TABLE admin_audit_log ADD CONSTRAINT admin_audit_log_action_check
  CHECK (action IN ('disable', 'enable', 'delete', 'login', 'syllabus_add', 'syllabus_edit_title', 'syllabus_verify', 'syllabus_unverify'));

ALTER TABLE admin_audit_log ADD COLUMN IF NOT EXISTS target_node_id text;
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_target_node ON admin_audit_log(target_node_id);

-- 2. Update syllabus_nodes for manual admin verification and catalog linkage
ALTER TABLE syllabus_nodes ALTER COLUMN version_id DROP NOT NULL;
ALTER TABLE syllabus_nodes ADD COLUMN IF NOT EXISTS verified_at timestamptz;
ALTER TABLE syllabus_nodes ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE syllabus_nodes ADD COLUMN IF NOT EXISTS catalog_id text;
ALTER TABLE syllabus_nodes ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_syllabus_nodes_parent ON syllabus_nodes(parent_id);
CREATE INDEX IF NOT EXISTS idx_syllabus_nodes_level ON syllabus_nodes(level);
CREATE INDEX IF NOT EXISTS idx_syllabus_nodes_verified ON syllabus_nodes(verified);

-- 3. Update catalog_chapter for manual admin verification and audit persistence
ALTER TABLE catalog_chapter ADD COLUMN IF NOT EXISTS verified_at timestamptz;
ALTER TABLE catalog_chapter ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE catalog_chapter ADD COLUMN IF NOT EXISTS source_name text;
ALTER TABLE catalog_chapter ADD COLUMN IF NOT EXISTS source_year int;
ALTER TABLE catalog_chapter ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE catalog_chapter ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

