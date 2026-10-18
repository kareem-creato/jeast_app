-- Down removes OTP challenges and device trust state created by the matching up.
-- Deleting these rows logs users out of remembered-device trust; no user/account
-- or institutional records are removed.
DROP TABLE IF EXISTS auth_otp_challenges;
DROP TABLE IF EXISTS trusted_devices;
DROP INDEX IF EXISTS "users_id_institutionId_key";
DROP INDEX IF EXISTS users_id_institution_id_key;
