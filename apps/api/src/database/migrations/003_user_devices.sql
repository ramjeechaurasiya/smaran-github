-- Migration 003: User Devices for Real Device Recognition & E4 Security Alerts
CREATE TABLE IF NOT EXISTS user_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  device_token_hash text NOT NULL,
  device_name text,
  user_agent text,
  ip inet,
  approx_city text,
  last_seen_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id, device_token_hash)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_lookup ON user_devices (user_id, device_token_hash);

-- Account Lockout after 5 failed login attempts
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts int DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until timestamptz;
