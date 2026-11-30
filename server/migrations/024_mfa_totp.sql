-- 024 two-factor authentication (TOTP)
--
-- The TOTP secret is stored encrypted (AES-256-GCM, key derived from
-- JWT_SECRET). Recovery codes are stored only as SHA-256 hashes, and each one
-- is single-use. MFA stays optional; admins can enable it from their profile.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS mfa_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS mfa_secret text;
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS mfa_enrolled_at timestamptz;

CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS mfa_recovery_codes_user_hash_idx
  ON mfa_recovery_codes(user_id, code_hash);
CREATE INDEX IF NOT EXISTS mfa_recovery_codes_user_idx
  ON mfa_recovery_codes(user_id);
