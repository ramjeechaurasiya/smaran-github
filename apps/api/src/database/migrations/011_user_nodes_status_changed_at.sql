-- Migration 011: Add nullable status_changed_at timestamp to user_nodes
-- Enables real, authentic status change timestamps for activity lines without inventing data

ALTER TABLE user_nodes
  ADD COLUMN IF NOT EXISTS status_changed_at timestamptz;
