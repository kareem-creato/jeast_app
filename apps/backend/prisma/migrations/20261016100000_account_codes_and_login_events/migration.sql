-- Expand-only account identity and login audit schema.
-- Public codes are retained forever; deletes are rejected by a database trigger.
ALTER TABLE "users"
  ADD COLUMN "must_change_password" BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE "account_codes" (
  "id" TEXT NOT NULL,
  "code" VARCHAR(10) NOT NULL,
  "account_type" VARCHAR(16) NOT NULL,
  "account_id" TEXT,
  "institution_id" TEXT NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" TEXT,
  CONSTRAINT "account_codes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "account_codes_type_check" CHECK ("account_type" IN ('student', 'faculty')),
  CONSTRAINT "account_codes_status_check" CHECK ("status" IN ('active', 'disabled')),
  CONSTRAINT "account_codes_format_check" CHECK (
    "code" ~ '^[A-Za-z0-9]{10}$'
    AND length(regexp_replace("code", '[^A-Za-z]', '', 'g')) = 5
    AND length(regexp_replace("code", '[^0-9]', '', 'g')) = 5
    AND "code" ~ '[A-Z]'
  ),
  CONSTRAINT "account_codes_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "account_codes_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "account_codes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Lower-case functional uniqueness prevents case-only duplicates.
CREATE UNIQUE INDEX "account_codes_lower_code_key" ON "account_codes" (lower("code"));
CREATE INDEX "account_codes_account_id_idx" ON "account_codes"("account_id");
CREATE INDEX "account_codes_institution_id_idx" ON "account_codes"("institution_id");
CREATE INDEX "account_codes_status_idx" ON "account_codes"("status");

CREATE FUNCTION "jeasr_reject_account_code_mutation"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Account codes are permanent; disable the code instead.' USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  IF NEW."code" IS DISTINCT FROM OLD."code" THEN
    RAISE EXCEPTION 'Account codes are immutable.' USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "account_codes_immutable_code_trigger"
BEFORE UPDATE OR DELETE ON "account_codes"
FOR EACH ROW EXECUTE FUNCTION "jeasr_reject_account_code_mutation"();

CREATE FUNCTION "jeasr_disable_account_code_on_user_change"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE "account_codes"
      SET "status" = 'disabled', "account_id" = NULL
      WHERE "account_id" = OLD."id";
    RETURN OLD;
  END IF;

  IF NEW."status" = 'INACTIVE' AND OLD."status" IS DISTINCT FROM NEW."status" THEN
    UPDATE "account_codes"
      SET "status" = 'disabled'
      WHERE "account_id" = NEW."id" AND "status" = 'active';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "users_disable_account_code_trigger"
BEFORE UPDATE OF "status" OR DELETE ON "users"
FOR EACH ROW EXECUTE FUNCTION "jeasr_disable_account_code_on_user_change"();

CREATE TABLE "login_events" (
  "id" TEXT NOT NULL,
  "account_code" TEXT,
  "identifier_hash" VARCHAR(64),
  "account_id" TEXT,
  "institution_id" TEXT,
  "login_type" VARCHAR(16) NOT NULL,
  "success" BOOLEAN NOT NULL,
  "failure_reason" TEXT,
  "ip" TEXT,
  "user_agent" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "login_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "login_events_type_check" CHECK ("login_type" IN ('code', 'admin_email')),
  CONSTRAINT "login_events_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "login_events_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "login_events_account_code_created_at_idx" ON "login_events"("account_code", "created_at");
CREATE INDEX "login_events_ip_created_at_idx" ON "login_events"("ip", "created_at");
CREATE INDEX "login_events_identifier_hash_created_at_idx" ON "login_events"("identifier_hash", "created_at");
CREATE INDEX "login_events_account_id_created_at_idx" ON "login_events"("account_id", "created_at");
CREATE INDEX "login_events_created_at_idx" ON "login_events"("created_at");
