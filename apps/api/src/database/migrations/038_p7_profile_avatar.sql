-- Migration 038: P7 Profile Avatar (Photo, Emoji, Preset)
-- Strictly additive only.

-- 1. Additive avatar columns to user_profiles
ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS avatar_type text,
  ADD COLUMN IF NOT EXISTS avatar_value text,
  ADD COLUMN IF NOT EXISTS avatar_bg text;

-- 2. Dedicated avatar photos table with foreign key cascaded delete
CREATE TABLE IF NOT EXISTS profile_avatar_photos (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  photo_bytes bytea NOT NULL,
  mime_type text NOT NULL,
  file_size_bytes integer NOT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profile_avatar_photos_user ON profile_avatar_photos(user_id);

