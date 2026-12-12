-- F-14 controlled provisioning artifact (NOT a Prisma migration).
--
-- This file is stored outside prisma/migrations/ and is never applied by
-- `prisma migrate` or by application startup. An authorised database operator
-- must review and execute it separately in each target environment AFTER the
-- 20261127000000_add_otp_recovery_proof_foundation migration has been applied.
--
-- No passwords, connection strings, or other secret values appear here.
-- Authentication for the two LOGIN roles must be configured out of band via
-- the platform secret manager (for example ALTER ROLE ... PASSWORD issued by
-- the operator), and the resulting URLs supplied only through
-- OTP_PROOF_INGEST_DATABASE_URL and OTP_RECOVERY_EXECUTION_DATABASE_URL.
--
-- The normal application identity (for example jeasr_app_role) is deliberately
-- NOT granted membership in either dedicated role. Do not add such a grant.
-- The two LOGIN roles below must not be superusers and must not inherit broad
-- application privileges.

-- Dedicated login identities. The NOLOGIN group roles are created by the
-- foundation migration; guard functions call pg_has_role(current_user, ...,
-- 'MEMBER'), so login-role membership is required in addition to the
-- transaction-local set_config value.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_otp_proof_ingest_login') THEN
    CREATE ROLE jeasr_otp_proof_ingest_login LOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_otp_recovery_exec_login') THEN
    CREATE ROLE jeasr_otp_recovery_exec_login LOGIN;
  END IF;
END
$$;

-- Membership in the guard roles. This satisfies the 'MEMBER' checks in
-- otp_recovery_proofs_ingest_guard_fn, otp_recovery_proofs_identity_immutable_fn,
-- and otp_recovery_audits_append_only_fn. It is granted ONLY to the dedicated
-- login roles, never to jeasr_app_role.
GRANT jeasr_otp_proof_ingestor TO jeasr_otp_proof_ingest_login;
GRANT jeasr_otp_recovery_operator TO jeasr_otp_recovery_exec_login;

-- Both identities need schema usage. Object privileges are granted directly
-- to the login roles below, so effective privileges do not depend on whether
-- a role has the INHERIT attribute.
GRANT USAGE ON SCHEMA "public" TO jeasr_otp_proof_ingest_login;
GRANT USAGE ON SCHEMA "public" TO jeasr_otp_recovery_exec_login;

-- Evidence ingestion identity.
--   SELECT ... FOR UPDATE on otp_send_attempts
--     (otp_recovery_proof_attempt_lookup) requires SELECT plus UPDATE because
--     PostgreSQL row locking needs UPDATE privilege on the locked table.
--   INSERT INTO otp_recovery_proofs (otp_recovery_proof_insert) requires INSERT;
--     the BEFORE INSERT trigger adds the authorization guard.
GRANT SELECT, UPDATE ON "otp_send_attempts" TO jeasr_otp_proof_ingest_login;
GRANT INSERT ON "otp_recovery_proofs" TO jeasr_otp_proof_ingest_login;

-- Recovery execution identity.
--   SELECT on otp_recovery_proofs (otp_recovery_proof_target_lookup) and
--     SELECT ... FOR UPDATE on otp_send_attempts / otp_recovery_proofs
--     (otp_recovery_attempt_lock, otp_recovery_proof_lock) require SELECT plus
--     UPDATE on the locked tables.
--   UPDATE otp_send_attempts (otp_recovery_attempt_update) requires UPDATE.
--   UPDATE otp_recovery_proofs (otp_recovery_proof_consume) requires UPDATE;
--     the BEFORE UPDATE trigger adds the authorization guard.
--   INSERT INTO otp_recovery_audits (otp_recovery_audit_insert) requires INSERT;
--     the BEFORE INSERT trigger adds the authorization guard.
GRANT SELECT, UPDATE ON "otp_send_attempts" TO jeasr_otp_recovery_exec_login;
GRANT SELECT, UPDATE ON "otp_recovery_proofs" TO jeasr_otp_recovery_exec_login;
GRANT INSERT ON "otp_recovery_audits" TO jeasr_otp_recovery_exec_login;

-- The foundation migration revokes proof/audit DML from PUBLIC and from
-- jeasr_app_role and grants only SELECT to jeasr_app_role. Do not add INSERT,
-- UPDATE, or DELETE grants for jeasr_app_role on those tables, and do not
-- grant either dedicated role to jeasr_app_role.
