CREATE TABLE "ai_quota_policies" (
  "id" TEXT NOT NULL,
  "institution_id" TEXT NOT NULL,
  "student_daily_quota" INTEGER NOT NULL,
  "faculty_daily_quota" INTEGER NOT NULL,
  "school_days_per_year" INTEGER NOT NULL,
  "expected_usage_percent" INTEGER NOT NULL,
  "monthly_budget_cap" DECIMAL(14,6),
  "version" INTEGER NOT NULL,
  "effective_from" TIMESTAMPTZ(6) NOT NULL,
  "approved_by" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_quota_policies_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_quota_policies_institution_id_version_key" ON "ai_quota_policies"("institution_id", "version");
CREATE UNIQUE INDEX "ai_quota_policies_id_institution_id_key" ON "ai_quota_policies"("id", "institution_id");
CREATE INDEX "ai_quota_policies_institution_id_effective_from_version_idx" ON "ai_quota_policies"("institution_id", "effective_from", "version");
ALTER TABLE "ai_quota_policies" ADD CONSTRAINT "ai_quota_policies_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_quota_policies" ADD CONSTRAINT "ai_quota_policies_approved_by_institution_id_fkey" FOREIGN KEY ("approved_by", "institution_id") REFERENCES "users"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ai_quota_policy_history" (
  "id" TEXT NOT NULL,
  "institution_id" TEXT NOT NULL,
  "policy_id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "old_values" JSONB,
  "new_values" JSONB NOT NULL,
  "changed_by" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_quota_policy_history_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_quota_policy_history_institution_id_version_key" ON "ai_quota_policy_history"("institution_id", "version");
CREATE INDEX "ai_quota_policy_history_institution_id_created_at_idx" ON "ai_quota_policy_history"("institution_id", "created_at");
ALTER TABLE "ai_quota_policy_history" ADD CONSTRAINT "ai_quota_policy_history_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_quota_policy_history" ADD CONSTRAINT "ai_quota_policy_history_policy_id_institution_id_fkey" FOREIGN KEY ("policy_id", "institution_id") REFERENCES "ai_quota_policies"("id", "institution_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_quota_policy_history" ADD CONSTRAINT "ai_quota_policy_history_changed_by_institution_id_fkey" FOREIGN KEY ("changed_by", "institution_id") REFERENCES "users"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ai_usage_records" (
  "id" TEXT NOT NULL,
  "institution_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "role" "Role" NOT NULL,
  "model" TEXT NOT NULL,
  "input_tokens" INTEGER,
  "output_tokens" INTEGER,
  "cost_usd" DECIMAL(14,8) NOT NULL DEFAULT 0,
  "reserved_cost_usd" DECIMAL(14,8) NOT NULL DEFAULT 0,
  "is_estimated" BOOLEAN NOT NULL DEFAULT false,
  "state" VARCHAR(16) NOT NULL DEFAULT 'reserved',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_usage_records_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_usage_records_institution_id_created_at_idx" ON "ai_usage_records"("institution_id", "created_at");
CREATE INDEX "ai_usage_records_user_id_institution_id_created_at_idx" ON "ai_usage_records"("user_id", "institution_id", "created_at");
CREATE INDEX "ai_usage_records_institution_id_role_created_at_idx" ON "ai_usage_records"("institution_id", "role", "created_at");
ALTER TABLE "ai_usage_records" ADD CONSTRAINT "ai_usage_records_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ai_usage_records" ADD CONSTRAINT "ai_usage_records_user_id_institution_id_fkey" FOREIGN KEY ("user_id", "institution_id") REFERENCES "users"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
