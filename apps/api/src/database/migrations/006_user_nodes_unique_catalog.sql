-- Migration 006: Add partial unique index on user_nodes (user_id, catalog_id)
-- Merge duplicates prior to index creation to preserve all progress without loss

DO $$
DECLARE
  dup_record RECORD;
  keeper_id uuid;
  dupe_id uuid;
  keeper_status text;
  dupe_status text;
BEGIN
  -- Iterate over all duplicate (user_id, catalog_id) pairs
  FOR dup_record IN
    SELECT user_id, catalog_id
    FROM user_nodes
    WHERE catalog_id IS NOT NULL AND deleted_at IS NULL
    GROUP BY user_id, catalog_id
    HAVING COUNT(*) > 1
  LOOP
    -- Find keeper node: prioritize 'done' > 'in_progress' > 'untouched' > 'archived', then earliest created
    SELECT id, status INTO keeper_id, keeper_status
    FROM user_nodes
    WHERE user_id = dup_record.user_id 
      AND catalog_id = dup_record.catalog_id 
      AND deleted_at IS NULL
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

    -- Merge each duplicate into the keeper
    FOR dupe_id, dupe_status IN
      SELECT id, status
      FROM user_nodes
      WHERE user_id = dup_record.user_id 
        AND catalog_id = dup_record.catalog_id 
        AND deleted_at IS NULL
        AND id != keeper_id
    LOOP
      -- Upgrade keeper status if dupe was further along
      IF (dupe_status = 'done' AND keeper_status != 'done') THEN
        UPDATE user_nodes SET status = 'done', updated_at = now() WHERE id = keeper_id;
        keeper_status := 'done';
      ELSIF (dupe_status = 'in_progress' AND keeper_status = 'untouched') THEN
        UPDATE user_nodes SET status = 'in_progress', updated_at = now() WHERE id = keeper_id;
        keeper_status := 'in_progress';
      END IF;

      -- Repoint any foreign keys from dupe to keeper
      UPDATE focus_sessions SET node_id = keeper_id WHERE node_id = dupe_id;
      UPDATE focus_sessions SET chapter_id = keeper_id WHERE chapter_id = dupe_id;
      UPDATE focus_sessions SET subject_id = keeper_id WHERE subject_id = dupe_id;
      UPDATE planner_items SET node_id = keeper_id WHERE node_id = dupe_id;
      UPDATE note_lines SET node_id = keeper_id WHERE node_id = dupe_id;

      -- Soft delete duplicate with merged timestamp to never delete user row
      UPDATE user_nodes 
      SET deleted_at = now(), 
          status = 'archived'
      WHERE id = dupe_id;
    END LOOP;
  END LOOP;
END $$;

-- Enforce partial unique index on (user_id, catalog_id) for active catalog-linked nodes
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_nodes_user_catalog_unique
  ON user_nodes (user_id, catalog_id)
  WHERE catalog_id IS NOT NULL AND deleted_at IS NULL;
