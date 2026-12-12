-- F-12 Phase 1 controlled provisioning artifact (NOT a Prisma migration).
--
-- This file is stored outside prisma/migrations/ and is never applied by
-- `prisma migrate`, by application startup, or by any automated deployment job.
-- An authorised database operator must review and execute each stage separately,
-- in order, in every target environment.
--
-- NO PASSWORDS, CONNECTION STRINGS, WEBHOOK SECRETS OR OTHER SECRET VALUES APPEAR
-- HERE. Authentication for jeasr_resend_webhook_login must be configured out of
-- band through the platform secret manager, and the resulting URL supplied only
-- through RESEND_WEBHOOK_DATABASE_URL.
--
-- RUNTIME IS DISABLED UNTIL THE STAGE C CLEANUP GATE HAS PASSED.
--
-- ---------------------------------------------------------------------------
-- EXECUTION ORDER (one environment at a time)
-- ---------------------------------------------------------------------------
--   0. F-13/F-14 migrations already applied; public."otp_send_attempts" exists.
--   1. STAGE A  - Bootstrap. Roles, dedicated schema, temporary migration
--                membership. Bootstrap is the recorded grantor.
--   2. STAGE B  - Actual owner of public."otp_send_attempts" (or a superuser
--                acting with that owner's authority). Column-level privileges
--                for the NOLOGIN definer only. No runtime privileges.
--   3. F-12 Prisma SQL migration (temporary role switch, object creation,
--              least-privilege grants, RESET ROLE, COMMIT).
--   4. STAGE C  - Bootstrap ONLY. Revoke the temporary membership granted in
--                Stage A, regardless of whether step 3 committed or rolled back.
--   5. Independent cleanup gate (verification checklist below). Only then may
--                RESEND_WEBHOOK_DATABASE_URL be configured and the route enabled.
--
-- ---------------------------------------------------------------------------
-- AUTHORITY MODEL
-- ---------------------------------------------------------------------------
--   Bootstrap ................. authorised role-provisioning identity. It is the
--                               recorded grantor of the Stage A membership and
--                               the only identity permitted to perform Stage C.
--   jeasr_resend_webhook_ingestor
--                               NOLOGIN owner of the dedicated schema and all
--                               F-12 objects. Never a login identity. Never
--                               granted to the runtime identity.
--   jeasr_resend_webhook_login
--                               LOGIN runtime identity. No owner membership, no
--                               F-14/F-11 membership, no direct table DML.
--   <migration_identity> ...... deployment placeholder. REPLACE IT before
--                               execution. The repository does not define this
--                               role name; do not invent or reuse an existing
--                               application role for it.
--
-- Why CREATEROLE alone is insufficient for ownership transfer:
--   PostgreSQL requires the ability to SET ROLE to the intended owner in order
--   to create objects owned by that role. CREATEROLE permits role administration
--   but does not by itself confer SET membership in the target owner role. This
--   is why Stage A grants SET TRUE to the migration identity instead.
--
-- Why ADMIN OPTION does not make the migration identity the revoker:
--   ADMIN OPTION permits a member to grant and revoke *membership*, but the
--   Stage A grant is recorded with Bootstrap as grantor. A grant recorded under
--   another grantor is not revocable as though the member were that grantor;
--   only Bootstrap (or a superuser) can remove that specific grant. ADMIN FALSE
--   is therefore intentional; ADMIN TRUE would not solve cleanup authority.
--
-- Why receiving schema CREATE does not grant revocation authority:
--   object/membership privilege revocation follows recorded grantor and ownership
--   rules, not merely possession of a CREATE privilege. Design D grants no
--   temporary CREATE on the shared application schema at all.
--
-- Why a failed migration does not roll back Stage A:
--   Stage A is committed independently before the F-12 migration transaction
--   starts. A ROLLBACK of the migration cannot undo an already committed grant.
--   Stage C is therefore mandatory after both success and failure.
--
-- Same-session execution does not change grantor identity: a grant executed by
-- Bootstrap remains Bootstrap's grant even if a later statement in the same
-- session is issued by another role. RESET ROLE changes current_user only; it
-- does not rewrite pg_auth_members.grantor.
-- ---------------------------------------------------------------------------

-- ===========================================================================
-- STAGE A - BOOTSTRAP PROVISIONING
-- Execute as the authorised Bootstrap identity. Runtime remains disabled.
-- ===========================================================================

DO $stage_a$
DECLARE
  v_migration_identity name := '<migration_identity>'; -- OPERATOR: REPLACE
  v_owner_oid          oid;
  v_login_oid          oid;
BEGIN
  IF position('<' in v_migration_identity::text) > 0
     OR v_migration_identity = '' THEN
    RAISE EXCEPTION
      'STAGE A BLOCKED: replace <migration_identity> with the exact deployment migration role name before execution';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_migration_identity) THEN
    RAISE EXCEPTION
      'STAGE A BLOCKED: declared migration identity % does not exist', v_migration_identity;
  END IF;

  -- Dedicated NOLOGIN owner. NOLOGIN plus NOINHERIT prevents any implicit use of
  -- its privileges by application sessions.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_resend_webhook_ingestor') THEN
    CREATE ROLE jeasr_resend_webhook_ingestor
      NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_roles
     WHERE rolname = 'jeasr_resend_webhook_ingestor'
       AND (rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb
            OR rolreplication OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION
      'STAGE A BLOCKED: jeasr_resend_webhook_ingestor has an unintended attribute';
  END IF;

  -- Dedicated LOGIN runtime identity. Authentication is configured out of band.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_resend_webhook_login') THEN
    CREATE ROLE jeasr_resend_webhook_login
      LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_roles
     WHERE rolname = 'jeasr_resend_webhook_login'
       AND (rolsuper OR rolcreaterole OR rolcreatedb
            OR rolreplication OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION
      'STAGE A BLOCKED: jeasr_resend_webhook_login has an unintended attribute';
  END IF;

  SELECT oid INTO v_owner_oid FROM pg_roles WHERE rolname = 'jeasr_resend_webhook_ingestor';
  SELECT oid INTO v_login_oid FROM pg_roles WHERE rolname = 'jeasr_resend_webhook_login';

  -- Runtime must not be a member of the owner, F-14 proof/recovery roles,
  -- the repository's ordinary application identity, or its own dedicated F-11
  -- recovery decisions role. The repository source does not define an F-11 role
  -- name; the operator must additionally verify any environment-specific F-11
  -- role in the Stage C checklist.
  IF EXISTS (
    SELECT 1
      FROM pg_auth_members m
     WHERE m.member = v_login_oid
       AND m.roleid IN (
             v_owner_oid,
             (SELECT oid FROM pg_roles WHERE rolname = 'jeasr_otp_proof_ingestor'),
             (SELECT oid FROM pg_roles WHERE rolname = 'jeasr_otp_recovery_operator'),
             (SELECT oid FROM pg_roles WHERE rolname = 'jeasr_app_role')
           )
  ) THEN
    RAISE EXCEPTION
      'STAGE A BLOCKED: runtime identity is a member of a prohibited role';
  END IF;

  -- Dedicated schema. Must be owned by the NOLOGIN definer. Never in public.
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'jeasr_resend_webhook') THEN
    CREATE SCHEMA jeasr_resend_webhook
      AUTHORIZATION jeasr_resend_webhook_ingestor;
  ELSIF NOT EXISTS (
    SELECT 1
      FROM pg_namespace n
     WHERE n.nspname = 'jeasr_resend_webhook'
       AND n.nspowner = v_owner_oid
  ) THEN
    RAISE EXCEPTION
      'STAGE A BLOCKED: jeasr_resend_webhook is not owned by jeasr_resend_webhook_ingestor';
  END IF;

  -- Design D grants NO temporary CREATE on the shared application schema and
  -- does not need one. A pre-existing CREATE grant is not created, extended,
  -- relied upon, or revoked by F-12; if one exists from an earlier, separate
  -- deployment it must be reviewed in the cleanup gate.
  IF has_schema_privilege(v_migration_identity, 'public', 'CREATE') THEN
    RAISE NOTICE
      'STAGE A review item: % already has CREATE on public from an earlier, non-F-12 grant; F-12 did not grant it',
      v_migration_identity;
  END IF;

  -- Bootstrap is the recorded grantor of this temporary membership.
  -- SET TRUE enables the migration's SET LOCAL ROLE; INHERIT FALSE prevents
  -- implicit privilege use; ADMIN FALSE prevents delegation of owner membership.
  EXECUTE format(
    'GRANT jeasr_resend_webhook_ingestor TO %I WITH SET TRUE, INHERIT FALSE, ADMIN FALSE',
    v_migration_identity
  );

  RAISE NOTICE
    'STAGE A complete: temporary owner membership granted to % by Bootstrap',
    v_migration_identity;
END
$stage_a$;

-- ===========================================================================
-- STAGE B - DEFiner-side OTP TABLE PRIVILEGE GRANT
-- Execute as the ACTUAL owner of public."otp_send_attempts", or as a superuser
-- acting with that owner's authority. Never executed by the runtime identity.
-- ===========================================================================

DO $stage_b_guard$
DECLARE
  v_table_owner name;
  v_is_superuser boolean;
BEGIN
  SELECT r.rolname INTO v_table_owner
    FROM pg_class c
    JOIN pg_roles r ON r.oid = c.relowner
   WHERE c.oid = 'public."otp_send_attempts"'::regclass;

  SELECT rolsuper INTO v_is_superuser
    FROM pg_roles
   WHERE rolname = session_user;

  IF NOT (session_user = v_table_owner OR COALESCE(v_is_superuser, FALSE)) THEN
    RAISE EXCEPTION
      'STAGE B BLOCKED: execute as the owner of public.otp_send_attempts (%) or as a superuser',
      v_table_owner;
  END IF;
END
$stage_b_guard$;

-- Column-level authority proven from prisma/schema.prisma OtpSendAttempt and the
-- F-13/F-14 migrations. SELECT columns are exactly those read by the
-- orchestration function's lookup and fenced predicates. UPDATE columns are
-- exactly provider_message_id and updated_at. No table-level shortcut grant.
GRANT SELECT (
  "attempt_id",
  "correlation_token",
  "provider_account_id",
  "purpose",
  "owner_id",
  "fencing_generation",
  "state",
  "provider_message_id"
) ON public."otp_send_attempts" TO jeasr_resend_webhook_ingestor;

GRANT UPDATE ("provider_message_id", "updated_at")
  ON public."otp_send_attempts" TO jeasr_resend_webhook_ingestor;

-- Explicitly no grant to jeasr_resend_webhook_login:
--   no SELECT, no UPDATE, no table-level privilege on public.otp_send_attempts.

-- ===========================================================================
-- STAGE C - BOOTSTRAP CLEANUP (MANDATORY AFTER MIGRATION SUCCESS OR FAILURE)
-- Execute ONLY as Bootstrap, the identity that issued the Stage A grant.
-- The migration identity must never perform this REVOKE.
-- ===========================================================================

DO $stage_c$
DECLARE
  v_migration_identity name := '<migration_identity>'; -- OPERATOR: REPLACE
  v_is_superuser boolean;
  v_owner_oid oid;
  v_member_oid oid;
BEGIN
  IF position('<' in v_migration_identity::text) > 0
     OR v_migration_identity = '' THEN
    RAISE EXCEPTION
      'STAGE C BLOCKED: replace <migration_identity> with the exact deployment migration role name before execution';
  END IF;

  SELECT rolsuper INTO v_is_superuser
    FROM pg_roles
   WHERE rolname = session_user;

  SELECT oid INTO v_owner_oid
    FROM pg_roles
   WHERE rolname = 'jeasr_resend_webhook_ingestor';
  SELECT oid INTO v_member_oid
    FROM pg_roles
   WHERE rolname = v_migration_identity;

  -- Bootstrap must hold superuser authority or ADMIN on the target owner role
  -- in order to revoke a grant recorded under another grantor.
  IF NOT COALESCE(v_is_superuser, FALSE)
     AND NOT EXISTS (
       SELECT 1
         FROM pg_auth_members
        WHERE roleid = v_owner_oid
          AND member = (SELECT oid FROM pg_roles WHERE rolname = session_user)
          AND admin_option
     ) THEN
    RAISE EXCEPTION
      'STAGE C BLOCKED: session identity lacks authority to revoke the Bootstrap-recorded grant';
  END IF;

  -- The Stage A grant survives a failed migration transaction; absence here
  -- means Stage A did not complete and must be investigated, not bypassed.
  IF NOT EXISTS (
    SELECT 1
      FROM pg_auth_members
     WHERE roleid = v_owner_oid
       AND member = v_member_oid
  ) THEN
    RAISE EXCEPTION
      'STAGE C BLOCKED: expected temporary owner membership is absent; investigate before enabling runtime';
  END IF;

  EXECUTE format(
    'REVOKE jeasr_resend_webhook_ingestor FROM %I',
    v_migration_identity
  );

  RAISE NOTICE
    'STAGE C complete: Bootstrap revoked temporary owner membership from %',
    v_migration_identity;
END
$stage_c$;

-- ===========================================================================
-- CLEANUP GATE VERIFICATION CHECKLIST (operator-run; not executed here)
-- RUNTIME REMAINS DISABLED UNTIL EVERY ITEM PASSES.
-- On failure: KEEP THE RUNTIME DISABLED. NEVER BYPASS THE CLEANUP GATE.
-- ===========================================================================
-- [ ] pg_auth_members has NO row with roleid = jeasr_resend_webhook_ingestor
--     and member = <migration_identity>.
-- [ ] jeasr_resend_webhook_login is NOT a member of
--     jeasr_resend_webhook_ingestor, jeasr_otp_proof_ingestor,
--     jeasr_otp_recovery_operator, jeasr_app_role, or any environment-specific
--     F-11 recovery-decisions role.
-- [ ] No role has CREATE on the shared "public" schema as a result of F-12.
-- [ ] Schema jeasr_resend_webhook is owned by jeasr_resend_webhook_ingestor.
-- [ ] Inbox, audit, orchestration function and audit trigger are all owned by
--     jeasr_resend_webhook_ingestor and live only in jeasr_resend_webhook.
-- [ ] Orchestration function is SECURITY DEFINER with fixed search_path.
-- [ ] Audit trigger function is SECURITY INVOKER.
-- [ ] PUBLIC has no EXECUTE on any F-12 function.
-- [ ] Runtime has USAGE on jeasr_resend_webhook and EXECUTE on exactly the one
--     orchestration function; no INSERT/UPDATE/DELETE/SELECT grants on inbox or
--     audit; no privileges on public.otp_send_attempts.
-- [ ] Definer has exactly the approved column SELECT/UPDATE set on
--     public.otp_send_attempts and no table-level grant.
-- [ ] This artifact contains no secret values.
