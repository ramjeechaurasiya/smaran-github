-- Migration 027: Chat Budget & Attempts Tracking
-- Additive only migration

ALTER TABLE ai_usage
  ADD COLUMN IF NOT EXISTS attempts integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS model text;
