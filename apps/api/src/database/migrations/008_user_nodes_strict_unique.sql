-- Migration 008: Strict Normalized Unique Constraints for user_nodes (custom subjects and child nodes)
-- 1. Merge and archive any existing duplicates (only archiving duplicate records, never hard-deleting)

DO $$
DECLARE
  dup_record RECORD;
  keeper_id uuid;
  dupe_id uuid;
  keeper_status text;
  dupe_status text;
BEGIN
  -- Handle duplicate root subjects (parent_id IS NULL)
  FOR dup_record IN
    SELECT user_id, lower(regexp_replace(trim(name), '\s+', ' ', 'g')) AS norm_name
    FROM user_nodes
    WHERE parent_id IS NULL AND deleted_at IS NULL AND name IS NOT NULL
    GROUP BY user_id, lower(regexp_replace(trim(name), '\s+', ' ', 'g'))
    HAVING COUNT(*) > 1
  LOOP
    SELECT id, status INTO keeper_id, keeper_status
    FROM user_nodes
    WHERE user_id = dup_record.user_id 
      AND parent_id IS NULL 
      AND deleted_at IS NULL
      AND lower(regexp_replace(trim(name), '\s+', ' ', 'g')) = dup_record.norm_name
    ORDER BY 
      CASE status 
        WHEN 'done' THEN 1 
        WHEN 'in_progress' THEN 2 
        WHEN 'untouched' THEN 3 
        WHEN 'archived' THEN 4 
        ELSE 5 
      END ASC,
      created_at ASC
    LIMIT 1;

    FOR dupe_id, dupe_status IN
      SELECT id, status
      FROM user_nodes
      WHERE user_id = dup_record.user_id 
        AND parent_id IS NULL 
        AND deleted_at IS NULL
        AND lower(regexp_replace(trim(name), '\s+', ' ', 'g')) = dup_record.norm_name
        AND id != keeper_id
    LOOP
      UPDATE user_nodes SET parent_id = keeper_id WHERE parent_id = dupe_id;
      UPDATE focus_sessions SET node_id = keeper_id WHERE node_id = dupe_id;
      UPDATE focus_sessions SET subject_id = keeper_id WHERE subject_id = dupe_id;
      UPDATE planner_items SET node_id = keeper_id WHERE node_id = dupe_id;
      UPDATE notes SET node_id = keeper_id WHERE node_id = dupe_id;
      UPDATE user_nodes SET deleted_at = now(), status = 'archived' WHERE id = dupe_id;
    END LOOP;
  END LOOP;

  -- Handle duplicate child nodes (parent_id IS NOT NULL)
  FOR dup_record IN
    SELECT user_id, parent_id, lower(regexp_replace(trim(name), '\s+', ' ', 'g')) AS norm_name
    FROM user_nodes
    WHERE parent_id IS NOT NULL AND deleted_at IS NULL AND name IS NOT NULL
    GROUP BY user_id, parent_id, lower(regexp_replace(trim(name), '\s+', ' ', 'g'))
    HAVING COUNT(*) > 1
  LOOP
    SELECT id, status INTO keeper_id, keeper_status
    FROM user_nodes
    WHERE user_id = dup_record.user_id 
      AND parent_id = dup_record.parent_id 
      AND deleted_at IS NULL
      AND lower(regexp_replace(trim(name), '\s+', ' ', 'g')) = dup_record.norm_name
    ORDER BY 
      CASE status 
        WHEN 'done' THEN 1 
        WHEN 'in_progress' THEN 2 
        WHEN 'untouched' THEN 3 
        WHEN 'archived' THEN 4 
        ELSE 5 
      END ASC,
      created_at ASC
    LIMIT 1;

    FOR dupe_id, dupe_status IN
      SELECT id, status
      FROM user_nodes
      WHERE user_id = dup_record.user_id 
        AND parent_id = dup_record.parent_id 
        AND deleted_at IS NULL
        AND lower(regexp_replace(trim(name), '\s+', ' ', 'g')) = dup_record.norm_name
        AND id != keeper_id
    LOOP
      UPDATE user_nodes SET parent_id = keeper_id WHERE parent_id = dupe_id;
      UPDATE focus_sessions SET node_id = keeper_id WHERE node_id = dupe_id;
      UPDATE focus_sessions SET chapter_id = keeper_id WHERE chapter_id = dupe_id;
      UPDATE planner_items SET node_id = keeper_id WHERE node_id = dupe_id;
      UPDATE notes SET node_id = keeper_id WHERE node_id = dupe_id;
      UPDATE user_nodes SET deleted_at = now(), status = 'archived' WHERE id = dupe_id;
    END LOOP;
  END LOOP;
END $$;

-- 2. Drop the old inadequate index
DROP INDEX IF EXISTS idx_user_nodes_unique_parent_name;

-- 3. Create strict normalized unique index for root custom subjects (parent_id IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_nodes_custom_subject_unique
  ON user_nodes (user_id, lower(regexp_replace(trim(name), '\s+', ' ', 'g')))
  WHERE parent_id IS NULL AND deleted_at IS NULL AND name IS NOT NULL;

-- 4. Create strict normalized unique index for child nodes (parent_id IS NOT NULL)
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_nodes_custom_child_unique
  ON user_nodes (user_id, parent_id, lower(regexp_replace(trim(name), '\s+', ' ', 'g')))
  WHERE parent_id IS NOT NULL AND deleted_at IS NULL AND name IS NOT NULL;
