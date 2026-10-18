-- OTP login challenges and per-account trusted devices.
-- All additions are guarded so this migration can also be applied where db push
-- previously created the same objects. Composite user FK enforces tenant isolation.
CREATE UNIQUE INDEX IF NOT EXISTS "users_id_institutionId_key"
  ON users (id, "institutionId");

CREATE TABLE IF NOT EXISTS trusted_devices (
  id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  institution_id TEXT NOT NULL,
  device_id_hash VARCHAR(64) NOT NULL,
  last_used_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TIMESTAMPTZ(6),
  CONSTRAINT trusted_devices_pkey PRIMARY KEY (id),
  CONSTRAINT trusted_devices_account_id_institution_id_fkey FOREIGN KEY (account_id, institution_id)
    REFERENCES users (id, "institutionId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT trusted_devices_institution_id_fkey FOREIGN KEY (institution_id)
    REFERENCES institutions (id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS trusted_devices_account_id_device_id_hash_key ON trusted_devices (account_id, device_id_hash);
CREATE INDEX IF NOT EXISTS trusted_devices_account_id_institution_id_revoked_at_idx
  ON trusted_devices (account_id, institution_id, revoked_at);

CREATE TABLE IF NOT EXISTS auth_otp_challenges (
  id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  institution_id TEXT NOT NULL,
  otp_hash VARCHAR(64) NOT NULL,
  device_id_hash VARCHAR(64),
  login_type VARCHAR(16) NOT NULL,
  expires_at TIMESTAMPTZ(6) NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  resend_count INTEGER NOT NULL DEFAULT 0,
  last_sent_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  consumed_at TIMESTAMPTZ(6),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT auth_otp_challenges_pkey PRIMARY KEY (id),
  CONSTRAINT auth_otp_challenges_account_id_institution_id_fkey FOREIGN KEY (account_id, institution_id)
    REFERENCES users (id, "institutionId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT auth_otp_challenges_institution_id_fkey FOREIGN KEY (institution_id)
    REFERENCES institutions (id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS auth_otp_challenges_account_id_institution_id_created_at_idx
  ON auth_otp_challenges (account_id, institution_id, created_at);
CREATE INDEX IF NOT EXISTS auth_otp_challenges_expires_at_idx
  ON auth_otp_challenges (expires_at);
