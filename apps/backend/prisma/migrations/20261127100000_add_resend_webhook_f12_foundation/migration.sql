-- F-12 Phase 1: dedicated webhook schema, durable inbox, append-only audit, and
-- exactly one externally callable SECURITY DEFINER orchestration function.
--
-- Hand-written SQL. This file deliberately does NOT change schema.prisma, does
-- not add Prisma models, and does not touch any F-13/F-14 object. All F-12
-- persistence lives in schema jeasr_resend_webhook, owned by the NOLOGIN role
-- jeasr_resend_webhook_ingestor.
--
-- PREREQUISITES (see prisma/provisioning/resend-webhook-f12-identities.sql):
--   Stage A executed: dedicated schema exists with the correct owner, temporary
--                     membership in the owner role granted to the migration
--                     identity with SET TRUE, INHERIT FALSE, ADMIN FALSE.
--   Stage B executed: the NOLOGIN owner holds only the proven column-level
--                     SELECT/UPDATE privileges on public.otp_send_attempts.
--   Bootstrap cleanup (Stage C) is executed separately after this transaction
--   commits OR rolls back. That earlier grant is not rolled back by this file.
--
-- WHY AN EXPLICIT TRANSACTION IS REQUIRED:
--   Object creation, PUBLIC privilege revocation, least-privilege grants, and
--   the role switch must succeed together. A partial result would leave an
--   under-protected webhook entry point. This repository already uses explicit
--   BEGIN;/COMMIT; in hand-written migrations. The role switch uses SET LOCAL
--   so it is transaction-scoped; RESET ROLE is issued before COMMIT so no
--   assumed identity survives the migration.

BEGIN;

-- Fail closed before creating anything. The migration identity must start as
-- itself, must actually hold the temporary owner membership, and the dedicated
-- schema must already exist with the exact approved owner. MEMBER is used for
-- version portability; the subsequent SET LOCAL ROLE is the definitive proof
-- that the SET option is present.
DO $f12_preflight$
DECLARE
  v_owner_oid oid;
BEGIN
  IF session_user IS DISTINCT FROM current_user THEN
    RAISE EXCEPTION 'F-12 BLOCKED: migration started with an assumed role';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_resend_webhook_ingestor') THEN
    RAISE EXCEPTION 'F-12 BLOCKED: jeasr_resend_webhook_ingestor does not exist';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_roles
     WHERE rolname = 'jeasr_resend_webhook_ingestor'
       AND (rolcanlogin OR rolsuper OR rolcreaterole OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'F-12 BLOCKED: F-12 owner role has an unintended attribute';
  END IF;

  IF NOT pg_has_role(current_user, 'jeasr_resend_webhook_ingestor', 'MEMBER') THEN
    RAISE EXCEPTION
      'F-12 BLOCKED: migration identity is not a member of jeasr_resend_webhook_ingestor';
  END IF;

  SELECT oid INTO v_owner_oid
    FROM pg_roles
   WHERE rolname = 'jeasr_resend_webhook_ingestor';

  IF NOT EXISTS (
    SELECT 1
      FROM pg_namespace
     WHERE nspname = 'jeasr_resend_webhook'
       AND nspowner = v_owner_oid
  ) THEN
    RAISE EXCEPTION
      'F-12 BLOCKED: schema jeasr_resend_webhook is absent or has the wrong owner';
  END IF;
END
$f12_preflight$;

SET LOCAL ROLE jeasr_resend_webhook_ingestor;

DO $f12_role_check$
BEGIN
  IF current_user <> 'jeasr_resend_webhook_ingestor'
     OR session_user = 'jeasr_resend_webhook_ingestor' THEN
    RAISE EXCEPTION 'F-12 BLOCKED: expected definer is not the active role';
  END IF;
END
$f12_role_check$;

-- ---------------------------------------------------------------------------
-- A. Durable webhook inbox
-- ---------------------------------------------------------------------------
-- No raw request body, OTP, message body, subject, full recipient, secret, or
-- API key is stored. payload_hash is a safe integrity evidence value computed
-- by the caller over the exact signed bytes; the bytes themselves are never
-- persisted by F-12.
CREATE TABLE jeasr_resend_webhook.resend_webhook_inbox (
  event_id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider            TEXT NOT NULL CHECK (provider = 'RESEND'),
  environment         TEXT NOT NULL CHECK (
                        environment ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'
                      ),
  provider_account_id TEXT NOT NULL CHECK (
                        provider_account_id ~ '^resend:v1:[a-z0-9][a-z0-9-]{0,31}:[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$'
                      ),
  svix_id             TEXT NOT NULL CHECK (
                        svix_id ~ '^[A-Za-z0-9._:-]{1,256}$'
                      ),
  event_type          TEXT CHECK (
                        event_type IS NULL
                        OR event_type ~ '^[A-Za-z0-9._-]{1,128}$'
                      ),
  provider_email_id   TEXT CHECK (
                        provider_email_id IS NULL
                        OR (length(provider_email_id) BETWEEN 1 AND 256
                            AND provider_email_id !~ '[[:cntrl:]]')
                      ),
  correlation_token   TEXT CHECK (
                        correlation_token IS NULL
                        OR correlation_token ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
                      ),
  classification      TEXT NOT NULL CHECK (
                        classification IN (
                          'RECEIVED', 'ATTACHED', 'DUPLICATE', 'UNSUPPORTED',
                          'QUARANTINED', 'UNCORRELATED', 'CONFLICT'
                        )
                      ),
  reason_code         TEXT NOT NULL CHECK (
                        reason_code ~ '^[A-Z][A-Z0-9_]{1,63}$'
                      ),
  received_at         TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  payload_hash        TEXT NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),

  CONSTRAINT "resend_webhook_inbox_dedupe_uq"
    UNIQUE (provider, environment, provider_account_id, svix_id)
);

CREATE INDEX "resend_webhook_inbox_correlation_idx"
  ON jeasr_resend_webhook.resend_webhook_inbox (correlation_token)
  WHERE correlation_token IS NOT NULL;

CREATE INDEX "resend_webhook_inbox_received_at_idx"
  ON jeasr_resend_webhook.resend_webhook_inbox (received_at);

-- ---------------------------------------------------------------------------
-- B. Append-only ingestion audit (SECURITY INVOKER trigger)
-- ---------------------------------------------------------------------------
CREATE TABLE jeasr_resend_webhook.resend_webhook_audit (
  audit_id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id           BIGINT NOT NULL
    REFERENCES jeasr_resend_webhook.resend_webhook_inbox (event_id)
    ON DELETE RESTRICT,
  attempt_id         UUID,
  correlation_token  TEXT,
  provider_email_id  TEXT,
  classification     TEXT NOT NULL CHECK (
                       classification IN (
                         'ATTACHED', 'DUPLICATE', 'UNSUPPORTED',
                         'QUARANTINED', 'UNCORRELATED', 'CONFLICT'
                       )
                     ),
  reason_code        TEXT NOT NULL CHECK (
                       reason_code ~ '^[A-Z][A-Z0-9_]{1,63}$'
                     ),
  ingestion_decision TEXT NOT NULL CHECK (
                       ingestion_decision IN ('ATTACH', 'NO_ATTACH', 'DUPLICATE')
                     ),
  session_identity   TEXT NOT NULL,
  execution_identity TEXT NOT NULL,
  created_at         TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE INDEX "resend_webhook_audit_event_id_idx"
  ON jeasr_resend_webhook.resend_webhook_audit (event_id);
CREATE INDEX "resend_webhook_audit_attempt_id_idx"
  ON jeasr_resend_webhook.resend_webhook_audit (attempt_id)
  WHERE attempt_id IS NOT NULL;

-- The GUC marker is required but is never sufficient. The trigger verifies the
-- approved marker, the expected current_user (definer) and the expected
-- session_user (original runtime login) together. SECURITY INVOKER is explicit.
CREATE FUNCTION jeasr_resend_webhook.resend_webhook_audit_append_only_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, jeasr_resend_webhook
AS $f12_audit_fn$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'F-12 ingestion audit is append-only'
      USING ERRCODE = '0A000';
  END IF;

  IF COALESCE(current_setting('jeasr.resend_webhook_authorization', true), '') <> 'authorized'
     OR current_user <> 'jeasr_resend_webhook_ingestor'
     OR session_user <> 'jeasr_resend_webhook_login' THEN
    RAISE EXCEPTION 'F-12 ingestion audit insertion is not authorized'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$f12_audit_fn$;

CREATE TRIGGER "resend_webhook_audit_append_only_trg"
BEFORE INSERT OR UPDATE OR DELETE
  ON jeasr_resend_webhook.resend_webhook_audit
FOR EACH ROW
  EXECUTE FUNCTION jeasr_resend_webhook.resend_webhook_audit_append_only_fn();

-- ---------------------------------------------------------------------------
-- C. The single externally callable orchestration function
-- ---------------------------------------------------------------------------
-- One SECURITY DEFINER boundary performs dedupe, receipt persistence, exact
-- correlation, conditional evidence attachment, and audit insertion atomically.
-- There are no application-callable privileged helpers.
--
-- Provider identity note: public.otp_send_attempts has no separate provider
-- column. RESEND identity is bound by the trusted p_provider = 'RESEND' argument
-- and the exact configured Resend provider-account identifier, which is
-- compared to the persisted provider_account_id. Nothing is inferred from the
-- webhook payload.
--
-- Expected owner and fencing generation are taken from the row locked FOR UPDATE
-- at function entry and repeated verbatim in the fenced UPDATE predicate. Any
-- intervening F-11/F-13 change therefore yields CONFLICT and no attachment.
CREATE FUNCTION jeasr_resend_webhook.process_resend_signed_event(
  p_provider           TEXT,
  p_environment        TEXT,
  p_provider_account_id TEXT,
  p_svix_id            TEXT,
  p_event_type         TEXT,
  p_provider_email_id  TEXT,
  p_correlation_token  TEXT,
  p_payload_hash       TEXT,
  p_expected_purpose   TEXT,
  p_received_at        TIMESTAMPTZ
)
RETURNS TABLE (
  o_outcome    TEXT,
  o_http_class TEXT,
  o_event_id   BIGINT,
  o_reason_code TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, jeasr_resend_webhook
AS $f12_orchestration$
DECLARE
  v_classification              TEXT;
  v_reason_code                 TEXT;
  v_event_id                    BIGINT;
  v_existing_reason             TEXT;
  v_match_count                 BIGINT;
  v_attempt_id                  UUID;
  v_owner_id                    TEXT;
  v_generation                  BIGINT;
  v_state                       TEXT;
  v_token                       TEXT;
  v_provider_account_id         TEXT;
  v_purpose                     TEXT;
  v_existing_provider_message_id TEXT;
  v_event_type                  TEXT;
  v_provider_email_id           TEXT;
  v_correlation_token           TEXT;
BEGIN
  -- Three independent conditions. GUC alone is never authorization.
  IF session_user <> 'jeasr_resend_webhook_login'
     OR current_user <> 'jeasr_resend_webhook_ingestor'
     OR COALESCE(current_setting('jeasr.resend_webhook_authorization', true), '') <> 'authorized' THEN
    RAISE EXCEPTION 'F-12 orchestration is not authorized'
      USING ERRCODE = '42501';
  END IF;

  -- Trusted configuration inputs. Invalid values indicate a deployment error,
  -- not a malformed provider event, so they fail the transaction closed.
  IF p_provider IS DISTINCT FROM 'RESEND'
     OR p_environment IS NULL
     OR p_environment !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'
     OR p_provider_account_id IS NULL
     OR p_provider_account_id !~ '^resend:v1:[a-z0-9][a-z0-9-]{0,31}:[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$'
     OR p_svix_id IS NULL
     OR p_svix_id !~ '^[A-Za-z0-9._:-]{1,256}$'
     OR p_payload_hash IS NULL
     OR p_payload_hash !~ '^[a-f0-9]{64}$'
     OR p_expected_purpose IS NULL
     OR p_expected_purpose NOT IN (
          'email', 'institutional-email', 'organization-email',
          'student-registration', 'institution-registration'
        )
     OR p_received_at IS NULL
     OR p_received_at < now() - interval '7 days'
     OR p_received_at > now() + interval '1 day' THEN
    RAISE EXCEPTION 'F-12 orchestration received invalid trusted input'
      USING ERRCODE = '22023';
  END IF;

  -- Event-derived values are untrusted. Build bounded, validated copies before
  -- any of them can reach a constrained inbox column. A value that fails its
  -- column rule becomes NULL; no field is inferred, invented, truncated or
  -- heuristically matched. The raw parameters remain available only for the
  -- classification decision and the exact-signed-payload hash is untouched.
  v_event_type := CASE
    WHEN p_event_type IS NOT NULL
     AND p_event_type ~ '^[A-Za-z0-9._-]{1,128}$'
    THEN p_event_type
    ELSE NULL
  END;

  v_provider_email_id := CASE
    WHEN p_provider_email_id IS NOT NULL
     AND length(p_provider_email_id) BETWEEN 1 AND 256
     AND p_provider_email_id !~ '[[:cntrl:]]'
    THEN p_provider_email_id
    ELSE NULL
  END;

  v_correlation_token := CASE
    WHEN p_correlation_token ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    THEN p_correlation_token
    ELSE NULL
  END;

  -- Event-derived values: malformed signed events are durable, never discarded
  -- and never turned into exceptions. Classification uses the raw values so a
  -- malformed field can be reported; persistence uses only the sanitized copies.
  IF p_event_type IS NULL
     OR p_event_type NOT IN (
          'email.sent', 'email.delivered', 'email.delivery_delayed',
          'email.bounced', 'email.complained', 'email.suppressed'
        ) THEN
    v_classification := 'UNSUPPORTED';
    v_reason_code := 'UNSUPPORTED_EVENT_TYPE';
  ELSIF p_provider_email_id IS NULL THEN
    v_classification := 'QUARANTINED';
    v_reason_code := 'MISSING_PROVIDER_EMAIL_ID';
  ELSIF length(p_provider_email_id) < 1
     OR length(p_provider_email_id) > 256
     OR p_provider_email_id ~ '[[:cntrl:]]' THEN
    v_classification := 'QUARANTINED';
    v_reason_code := 'INVALID_PROVIDER_EMAIL_ID';
  ELSIF p_correlation_token IS NULL THEN
    v_classification := 'QUARANTINED';
    v_reason_code := 'MISSING_CORRELATION_TOKEN';
  ELSIF p_correlation_token !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
    v_classification := 'QUARANTINED';
    v_reason_code := 'INVALID_CORRELATION_TOKEN';
  ELSE
    v_classification := 'RECEIVED';
    v_reason_code := 'SIGNED_EVENT_ACCEPTED';
  END IF;

  -- Durable receipt and dedupe. The composite unique constraint is the
  -- concurrency-safe boundary for repeated svix-id deliveries.
  INSERT INTO jeasr_resend_webhook.resend_webhook_inbox (
    provider, environment, provider_account_id, svix_id, event_type,
    provider_email_id, correlation_token, classification, reason_code,
    received_at, payload_hash
  ) VALUES (
    p_provider, p_environment, p_provider_account_id, p_svix_id, v_event_type,
    v_provider_email_id, v_correlation_token, v_classification, v_reason_code,
    p_received_at, p_payload_hash
  )
  ON CONFLICT (provider, environment, provider_account_id, svix_id) DO NOTHING
  RETURNING event_id INTO v_event_id;

  IF v_event_id IS NULL THEN
    -- Concurrent or retried delivery of a committed event. No new inbox row;
    -- append-only audit records the duplicate observation.
    SELECT i.event_id, i.reason_code
      INTO v_event_id, v_existing_reason
      FROM jeasr_resend_webhook.resend_webhook_inbox i
     WHERE i.provider = p_provider
       AND i.environment = p_environment
       AND i.provider_account_id = p_provider_account_id
       AND i.svix_id = p_svix_id;

    IF v_event_id IS NULL OR v_existing_reason IS NULL THEN
      RAISE EXCEPTION 'F-12 duplicate receipt lookup failed'
        USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO jeasr_resend_webhook.resend_webhook_audit (
      event_id, attempt_id, correlation_token, provider_email_id,
      classification, reason_code, ingestion_decision,
      session_identity, execution_identity, created_at
    )
    SELECT i.event_id, NULL, v_correlation_token, v_provider_email_id,
           'DUPLICATE', 'DUPLICATE_SVIX_ID', 'DUPLICATE',
           session_user, current_user, now()
      FROM jeasr_resend_webhook.resend_webhook_inbox i
     WHERE i.provider = p_provider
       AND i.environment = p_environment
       AND i.provider_account_id = p_provider_account_id
       AND i.svix_id = p_svix_id;

    RETURN QUERY
      SELECT 'DUPLICATE'::text, 'SUCCESS'::text, v_event_id, v_existing_reason;
    RETURN;
  END IF;

  IF v_classification IN ('UNSUPPORTED', 'QUARANTINED') THEN
    INSERT INTO jeasr_resend_webhook.resend_webhook_audit (
      event_id, attempt_id, correlation_token, provider_email_id,
      classification, reason_code, ingestion_decision,
      session_identity, execution_identity, created_at
    ) VALUES (
      v_event_id, NULL, v_correlation_token, v_provider_email_id,
      v_classification, v_reason_code, 'NO_ATTACH',
      session_user, current_user, now()
    );

    RETURN QUERY SELECT v_classification, 'SUCCESS'::text, v_event_id, v_reason_code;
    RETURN;
  END IF;

  -- No heuristic matching of any kind. NULL historical tokens never match.
  SELECT count(*)
    INTO v_match_count
    FROM public."otp_send_attempts"
   WHERE "correlation_token" = v_correlation_token;

  IF v_match_count > 1 THEN
    UPDATE jeasr_resend_webhook.resend_webhook_inbox
       SET classification = 'CONFLICT', reason_code = 'MULTIPLE_MATCHING_ATTEMPTS'
     WHERE event_id = v_event_id;

    INSERT INTO jeasr_resend_webhook.resend_webhook_audit (
      event_id, attempt_id, correlation_token, provider_email_id,
      classification, reason_code, ingestion_decision,
      session_identity, execution_identity, created_at
    ) VALUES (
      v_event_id, NULL, v_correlation_token, v_provider_email_id,
      'CONFLICT', 'MULTIPLE_MATCHING_ATTEMPTS', 'NO_ATTACH',
      session_user, current_user, now()
    );

    RETURN QUERY
      SELECT 'CONFLICT'::text, 'SUCCESS'::text, v_event_id,
             'MULTIPLE_MATCHING_ATTEMPTS'::text;
    RETURN;
  END IF;

  IF v_match_count = 0 THEN
    UPDATE jeasr_resend_webhook.resend_webhook_inbox
       SET classification = 'UNCORRELATED', reason_code = 'NO_MATCHING_ATTEMPT'
     WHERE event_id = v_event_id;

    INSERT INTO jeasr_resend_webhook.resend_webhook_audit (
      event_id, attempt_id, correlation_token, provider_email_id,
      classification, reason_code, ingestion_decision,
      session_identity, execution_identity, created_at
    ) VALUES (
      v_event_id, NULL, v_correlation_token, v_provider_email_id,
      'UNCORRELATED', 'NO_MATCHING_ATTEMPT', 'NO_ATTACH',
      session_user, current_user, now()
    );

    RETURN QUERY
      SELECT 'UNCORRELATED'::text, 'SUCCESS'::text, v_event_id,
             'NO_MATCHING_ATTEMPT'::text;
    RETURN;
  END IF;

  -- Lock the single matching attempt and capture the expected owner and fencing
  -- generation inside the same atomic operation.
  SELECT a."attempt_id", a."owner_id", a."fencing_generation", a."state",
         a."correlation_token", a."provider_account_id", a."purpose",
         a."provider_message_id"
    INTO v_attempt_id, v_owner_id, v_generation, v_state,
         v_token, v_provider_account_id, v_purpose,
         v_existing_provider_message_id
    FROM public."otp_send_attempts" a
   WHERE a."correlation_token" = v_correlation_token
   FOR UPDATE;

  IF v_attempt_id IS NULL THEN
    UPDATE jeasr_resend_webhook.resend_webhook_inbox
       SET classification = 'UNCORRELATED', reason_code = 'NO_MATCHING_ATTEMPT'
     WHERE event_id = v_event_id;

    INSERT INTO jeasr_resend_webhook.resend_webhook_audit (
      event_id, attempt_id, correlation_token, provider_email_id,
      classification, reason_code, ingestion_decision,
      session_identity, execution_identity, created_at
    ) VALUES (
      v_event_id, NULL, v_correlation_token, v_provider_email_id,
      'UNCORRELATED', 'NO_MATCHING_ATTEMPT', 'NO_ATTACH',
      session_user, current_user, now()
    );

    RETURN QUERY
      SELECT 'UNCORRELATED'::text, 'SUCCESS'::text, v_event_id,
             'NO_MATCHING_ATTEMPT'::text;
    RETURN;
  END IF;

  -- Every predicate is rechecked atomically before the only permitted mutation.
  IF v_token IS DISTINCT FROM v_correlation_token THEN
    v_reason_code := 'CORRELATION_TOKEN_MISMATCH';
  ELSIF v_provider_account_id IS NULL
     OR v_provider_account_id <> p_provider_account_id THEN
    v_reason_code := 'PROVIDER_ACCOUNT_MISMATCH';
  ELSIF v_purpose IS NULL OR v_purpose <> p_expected_purpose THEN
    v_reason_code := 'PURPOSE_MISMATCH';
  ELSIF v_owner_id IS NULL THEN
    v_reason_code := 'MISSING_ATTEMPT_OWNER';
  ELSIF v_generation IS NULL OR v_generation < 1 THEN
    v_reason_code := 'INVALID_FENCING_GENERATION';
  ELSIF v_state NOT IN ('SENDING', 'UNKNOWN') THEN
    v_reason_code := 'DISALLOWED_ATTEMPT_STATE';
  ELSIF v_existing_provider_message_id IS NOT NULL
    AND v_existing_provider_message_id <> v_provider_email_id THEN
    v_reason_code := 'PROVIDER_MESSAGE_ID_CONFLICT';
  ELSE
    v_reason_code := NULL;
  END IF;

  IF v_reason_code IS NOT NULL THEN
    UPDATE jeasr_resend_webhook.resend_webhook_inbox
       SET classification = 'CONFLICT', reason_code = v_reason_code
     WHERE event_id = v_event_id;

    INSERT INTO jeasr_resend_webhook.resend_webhook_audit (
      event_id, attempt_id, correlation_token, provider_email_id,
      classification, reason_code, ingestion_decision,
      session_identity, execution_identity, created_at
    ) VALUES (
      v_event_id, v_attempt_id, v_correlation_token, v_provider_email_id,
      'CONFLICT', v_reason_code, 'NO_ATTACH',
      session_user, current_user, now()
    );

    RETURN QUERY SELECT 'CONFLICT'::text, 'SUCCESS'::text, v_event_id, v_reason_code;
    RETURN;
  END IF;

  -- The only permitted OtpSendAttempt mutation: exact provider_message_id and
  -- the explicitly approved timestamp. The WHERE clause repeats every observed
  -- predicate so a concurrent F-11/F-13 change makes the attachment fail closed.
  UPDATE public."otp_send_attempts" a
     SET "provider_message_id" = v_provider_email_id,
         "updated_at" = now()
   WHERE a."attempt_id" = v_attempt_id
     AND a."correlation_token" = v_correlation_token
     AND a."provider_account_id" = p_provider_account_id
     AND a."purpose" = p_expected_purpose
     AND a."owner_id" = v_owner_id
     AND a."fencing_generation" = v_generation
     AND a."state" = v_state
     AND (a."provider_message_id" IS NULL
          OR a."provider_message_id" = v_provider_email_id);

  IF NOT FOUND THEN
    UPDATE jeasr_resend_webhook.resend_webhook_inbox
       SET classification = 'CONFLICT', reason_code = 'FENCED_ATTEMPT_CHANGED'
     WHERE event_id = v_event_id;

    INSERT INTO jeasr_resend_webhook.resend_webhook_audit (
      event_id, attempt_id, correlation_token, provider_email_id,
      classification, reason_code, ingestion_decision,
      session_identity, execution_identity, created_at
    ) VALUES (
      v_event_id, v_attempt_id, v_correlation_token, v_provider_email_id,
      'CONFLICT', 'FENCED_ATTEMPT_CHANGED', 'NO_ATTACH',
      session_user, current_user, now()
    );

    RETURN QUERY
      SELECT 'CONFLICT'::text, 'SUCCESS'::text, v_event_id,
             'FENCED_ATTEMPT_CHANGED'::text;
    RETURN;
  END IF;

  UPDATE jeasr_resend_webhook.resend_webhook_inbox
     SET classification = 'ATTACHED', reason_code = 'EXACT_CORRELATION_ATTACHED'
   WHERE event_id = v_event_id;

  INSERT INTO jeasr_resend_webhook.resend_webhook_audit (
    event_id, attempt_id, correlation_token, provider_email_id,
    classification, reason_code, ingestion_decision,
    session_identity, execution_identity, created_at
  ) VALUES (
    v_event_id, v_attempt_id, v_correlation_token, v_provider_email_id,
    'ATTACHED', 'EXACT_CORRELATION_ATTACHED', 'ATTACH',
    session_user, current_user, now()
  );

  RETURN QUERY
    SELECT 'ATTACHED'::text, 'SUCCESS'::text, v_event_id,
           'EXACT_CORRELATION_ATTACHED'::text;
END;
$f12_orchestration$;

-- ---------------------------------------------------------------------------
-- D. Least-privilege hardening
-- ---------------------------------------------------------------------------
REVOKE ALL ON SCHEMA jeasr_resend_webhook FROM PUBLIC;
REVOKE ALL ON TABLE jeasr_resend_webhook.resend_webhook_inbox FROM PUBLIC;
REVOKE ALL ON TABLE jeasr_resend_webhook.resend_webhook_audit FROM PUBLIC;

-- Functions grant EXECUTE to PUBLIC by default. Remove it from both, then grant
-- only the single orchestration entry point to the runtime login identity.
REVOKE ALL ON FUNCTION jeasr_resend_webhook.process_resend_signed_event(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ
) FROM PUBLIC;
REVOKE ALL ON FUNCTION jeasr_resend_webhook.resend_webhook_audit_append_only_fn()
  FROM PUBLIC;

GRANT USAGE ON SCHEMA jeasr_resend_webhook TO jeasr_resend_webhook_login;
GRANT EXECUTE ON FUNCTION jeasr_resend_webhook.process_resend_signed_event(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ
) TO jeasr_resend_webhook_login;

-- No INSERT/UPDATE/DELETE/SELECT grants on inbox or audit to runtime.
-- No privileges of any kind on public.otp_send_attempts to runtime.
-- No membership in jeasr_resend_webhook_ingestor, F-14 or F-11 roles.

DO $f12_postflight$
DECLARE
  v_owner_oid oid;
  v_bad_count integer;
BEGIN
  SELECT oid INTO v_owner_oid
    FROM pg_roles
   WHERE rolname = 'jeasr_resend_webhook_ingestor';

  SELECT count(*) INTO v_bad_count
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'jeasr_resend_webhook'
     AND c.relname IN ('resend_webhook_inbox', 'resend_webhook_audit')
     AND c.relowner <> v_owner_oid;

  IF v_bad_count <> 0 THEN
    RAISE EXCEPTION 'F-12 BLOCKED: unexpected F-12 table owner';
  END IF;

  SELECT count(*) INTO v_bad_count
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname IN (
           'process_resend_signed_event',
           'resend_webhook_audit_append_only_fn'
         );

  IF v_bad_count <> 0 THEN
    RAISE EXCEPTION 'F-12 BLOCKED: F-12 function found in the public schema';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'jeasr_resend_webhook'
       AND p.proname = 'process_resend_signed_event'
       AND p.prosecdef
       AND p.proowner = v_owner_oid
  ) THEN
    RAISE EXCEPTION 'F-12 BLOCKED: orchestration function is not SECURITY DEFINER owned by the definer';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'jeasr_resend_webhook'
       AND p.proname = 'resend_webhook_audit_append_only_fn'
       AND p.prosecdef
  ) THEN
    RAISE EXCEPTION 'F-12 BLOCKED: audit trigger function must remain SECURITY INVOKER';
  END IF;
END
$f12_postflight$;

RESET ROLE;

DO $f12_reset_check$
BEGIN
  IF current_user IS DISTINCT FROM session_user THEN
    RAISE EXCEPTION 'F-12 BLOCKED: role was not reset before commit';
  END IF;
END
$f12_reset_check$;

COMMIT;
