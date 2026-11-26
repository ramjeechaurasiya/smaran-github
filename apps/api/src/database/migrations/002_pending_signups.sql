-- 002_pending_signups.sql
-- Pending Sign-ups table: holds unverified registration attempts until email OTP verification.
-- Ensures that real rows in 'users' are only created AFTER email ownership is verified.

CREATE TABLE IF NOT EXISTS pending_signups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext UNIQUE NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  phone text,
  class_grade text,
  exam_type text,
  password_hash text NOT NULL,
  otp_hash text NOT NULL,
  otp_expires_at timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  last_otp_sent_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pending_signups_email ON pending_signups(email);
CREATE INDEX IF NOT EXISTS idx_pending_signups_created_at ON pending_signups(created_at);

-- Delete any existing unverified test users created during prior testing
-- Clean up all cascade dependencies cleanly
DELETE FROM users 
WHERE email LIKE 'verify\_%' ESCAPE '\'
  AND lower(email) <> ALL(ARRAY['cramjee05371@gmail.com', 'cramjee053719@gmail.com', 'cramjee.prep@gmail.com'])
  AND email_verified_at IS NULL;

