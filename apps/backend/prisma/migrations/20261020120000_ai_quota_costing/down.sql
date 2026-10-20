DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ai_quota_policies")
     OR EXISTS (SELECT 1 FROM "ai_quota_policy_history")
     OR EXISTS (SELECT 1 FROM "ai_usage_records") THEN
    RAISE EXCEPTION 'AI quota rollback blocked: policy, history, or usage rows exist; no rows or tables were changed.';
  END IF;
END $$;

DROP TABLE IF EXISTS "ai_usage_records";
DROP TABLE IF EXISTS "ai_quota_policy_history";
DROP TABLE IF EXISTS "ai_quota_policies";
