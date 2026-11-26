-- Migration 014: Planner Foundation (additive only)
-- Supports Screen 9 Daily Planner and P2 Today's Plan panel

ALTER TABLE planner_items ADD COLUMN IF NOT EXISTS planned_minutes integer DEFAULT 30;
CREATE INDEX IF NOT EXISTS idx_planner_items_day_node ON planner_items (day_id, node_id);
CREATE INDEX IF NOT EXISTS idx_planner_days_user_date ON planner_days (user_id, plan_date);
