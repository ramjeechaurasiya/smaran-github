-- Migration 018: Phase P5 - Reminders and Timer Alarm Settings
-- Strictly additive only.

ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS revision_reminders boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS study_reminders boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS morning_reminder_time time DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS evening_reminder_time time DEFAULT '21:30',
  ADD COLUMN IF NOT EXISTS streak_reminders boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS close_day_reminders boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS paused_reminders_date date,
  ADD COLUMN IF NOT EXISTS timer_alarm_enabled boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS timer_alarm_sound text DEFAULT 'soft_chime',
  ADD COLUMN IF NOT EXISTS timer_alarm_volume integer DEFAULT 80,
  ADD COLUMN IF NOT EXISTS timer_alarm_vibrate boolean DEFAULT true;

-- Indexes for notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications (user_id, read_at)
  WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_sent
  ON notifications (user_id, sent_at DESC);
