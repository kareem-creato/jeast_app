-- JEASR pending migration preflight, source-aligned 2026-12-08.
-- READ ONLY: every executable statement is SELECT (including CTEs); all invoked functions are catalog, scalar, or privilege-inspection functions.
-- Outputs contain catalog identifiers, aggregate counts, and booleans only.
-- No row-level identity, email, passcode, OTP, hash, token, or credential value is selected.
-- Run from the target database only after confirming current_database() is jeasr_db.

-- 00. Connection identity and server state (no connection string or user data).
SELECT '00_connection' AS check_name,
       current_database() = 'jeasr_db' AS expected_database,
       current_user = 'postgres' AS connected_as_postgres,
       version() LIKE 'PostgreSQL 18.%' AS expected_major_version,
       inet_server_addr() AS server_address,
       inet_server_addr()::text IN ('::1','127.0.0.1') AS expected_loopback_address,
       inet_server_port() = 5432 AS expected_port,
       pg_is_in_recovery() AS is_in_recovery;

-- 01. All 18 migration history states plus overall failed/incomplete history.
-- Does not return Prisma logs or checksums.
WITH expected(migration_name) AS (VALUES
 ('20261017130000_login_event_types'),
 ('20261017150000_user_personal_email_contract'),
 ('20261017170000_credential_email_queue'),
 ('20261018110000_reconcile_prisma_schema'),
 ('20261018130000_login_otp_trusted_devices'),
 ('20261020120000_ai_quota_costing'),
 ('20261021170000_student_document_search'),
 ('20261126000000_add_rate_limit_counters'),
 ('20261126010000_harden_lecture_attendance'),
 ('20261126020000_tenant_query_indexes'),
 ('20261127000000_add_otp_recovery_proof_foundation'),
 ('20261127010000_add_otp_send_fencing'),
 ('20261127020000_add_otp_provider_message_uniqueness'),
 ('20261127030000_add_otp_correlation_token'),
 ('20261127100000_add_resend_webhook_f12_foundation'),
 ('20261202000000_add_institution_audit_log'),
 ('20261203000000_add_faculty_request_idempotency'),
 ('20261203010000_add_faculty_notification_outbox')
), history AS (
 SELECT migration_name,
        count(*)::bigint AS records,
        count(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)::bigint AS finished_records,
        count(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL)::bigint AS unfinished_records,
        count(*) FILTER (WHERE rolled_back_at IS NOT NULL)::bigint AS rolled_back_records,
        count(*) FILTER (WHERE logs IS NOT NULL)::bigint AS records_with_error_logs
 FROM public._prisma_migrations
 GROUP BY migration_name
)
SELECT '01_migration_history' AS check_name,
       e.migration_name,
       coalesce(h.records, 0) AS history_records,
       coalesce(h.finished_records, 0) AS finished_records,
       coalesce(h.unfinished_records, 0) AS unfinished_records,
       coalesce(h.rolled_back_records, 0) AS rolled_back_records,
       coalesce(h.records_with_error_logs, 0) AS records_with_error_logs,
       coalesce(h.records, 0) > 1 AS duplicate_history_rows
FROM expected e LEFT JOIN history h USING (migration_name)
UNION ALL
SELECT '01_migration_history_total', 'ALL_MIGRATIONS', count(*)::bigint,
       count(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)::bigint,
       count(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL)::bigint,
       count(*) FILTER (WHERE rolled_back_at IS NOT NULL)::bigint,
       count(*) FILTER (WHERE logs IS NOT NULL)::bigint,
       false
FROM public._prisma_migrations;

-- 02. Expected relation names: presence/type only, including partial/manual objects.
WITH expected(migration_name, object_name, object_kind) AS (VALUES
 ('20261017130000_login_event_types','login_events','table'),
 ('20261017150000_user_personal_email_contract','users','table'),
 ('20261017170000_credential_email_queue','credential_email_jobs','table'),
 ('20261018110000_reconcile_prisma_schema','academic_years','table'),
 ('20261018110000_reconcile_prisma_schema','submissions','table'),
 ('20261018110000_reconcile_prisma_schema','course_documents','table'),
 ('20261018130000_login_otp_trusted_devices','trusted_devices','table'),
 ('20261018130000_login_otp_trusted_devices','auth_otp_challenges','table'),
 ('20261020120000_ai_quota_costing','ai_quota_policies','table'),
 ('20261020120000_ai_quota_costing','ai_quota_policy_history','table'),
 ('20261020120000_ai_quota_costing','ai_usage_records','table'),
 ('20261126000000_add_rate_limit_counters','rate_limit_counters','table'),
 ('20261127000000_add_otp_recovery_proof_foundation','otp_send_attempts','table'),
 ('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_proofs','table'),
 ('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_audits','table'),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','schema'),
 ('20261127100000_add_resend_webhook_f12_foundation','resend_webhook_inbox','table'),
 ('20261127100000_add_resend_webhook_f12_foundation','resend_webhook_audit','table'),
 ('20261202000000_add_institution_audit_log','institution_audit_logs','table'),
 ('20261203010000_add_faculty_notification_outbox','notification_outbox','table')
)
SELECT '02_relation_presence' AS check_name, e.migration_name, e.object_name,
       e.object_kind,
       CASE WHEN e.object_kind='schema' THEN EXISTS (SELECT 1 FROM pg_namespace n WHERE n.nspname=e.object_name)
            ELSE EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=CASE WHEN e.migration_name='20261127100000_add_resend_webhook_f12_foundation' THEN 'jeasr_resend_webhook' ELSE 'public' END AND c.relname=e.object_name AND c.relkind IN ('r','p','v','m','f')) END AS exists,
       CASE WHEN e.object_kind='schema' THEN false
            ELSE EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=CASE WHEN e.migration_name='20261127100000_add_resend_webhook_f12_foundation' THEN 'jeasr_resend_webhook' ELSE 'public' END AND c.relname=e.object_name AND c.relkind IN ('r','p')) END AS is_table,
       CASE WHEN e.object_kind='schema' AND NOT EXISTS (SELECT 1 FROM pg_namespace n WHERE n.nspname=e.object_name) THEN 'OBJECT_ABSENT'
            WHEN e.object_kind='schema' THEN 'OBJECT_PRESENT_DEFINITION_UNVERIFIED'
            WHEN NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=CASE WHEN e.migration_name='20261127100000_add_resend_webhook_f12_foundation' THEN 'jeasr_resend_webhook' ELSE 'public' END AND c.relname=e.object_name) THEN 'OBJECT_ABSENT'
            WHEN EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=CASE WHEN e.migration_name='20261127100000_add_resend_webhook_f12_foundation' THEN 'jeasr_resend_webhook' ELSE 'public' END AND c.relname=e.object_name AND c.relkind IN ('r','p')) THEN 'OBJECT_PRESENT_DEFINITION_UNVERIFIED'
            ELSE 'OBJECT_PRESENT_CONFLICTING_TYPE' END AS catalog_status
FROM expected e ORDER BY e.migration_name, e.object_name;

-- 03. Column presence/type/nullability/default for migration-sensitive columns.
WITH expected(migration_name, table_name, column_name) AS (VALUES
 ('20261017130000_login_event_types','login_events','login_type'),
 ('20261017150000_user_personal_email_contract','users','email'),('20261017150000_user_personal_email_contract','users','role'),
 ('20261017170000_credential_email_queue','users','username'),
 ('20261018110000_reconcile_prisma_schema','academic_years','updatedAt'),('20261018110000_reconcile_prisma_schema','submissions','updatedAt'),('20261018110000_reconcile_prisma_schema','course_documents','updatedAt'),('20261018110000_reconcile_prisma_schema','assessments','studentId'),('20261018110000_reconcile_prisma_schema','assessments','maxScore'),('20261018110000_reconcile_prisma_schema','lectures','facultyId'),('20261018110000_reconcile_prisma_schema','attendance_records','lectureId'),('20261018110000_reconcile_prisma_schema','faculty_join_requests','academicYearId'),
 ('20261018130000_login_otp_trusted_devices','users','institutionId'),
 ('20261021170000_student_document_search','knowledge_documents','department_id'),('20261021170000_student_document_search','knowledge_documents','academic_level_id'),('20261021170000_student_document_search','knowledge_documents','course_id'),('20261021170000_student_document_search','document_chunks','normalized_content'),
 ('20261126010000_harden_lecture_attendance','lectures','currentPasscode'),('20261126010000_harden_lecture_attendance','attendance_records','lectureId'),
 ('20261127010000_add_otp_send_fencing','otp_send_attempts','fencing_generation'),('20261127030000_add_otp_correlation_token','otp_send_attempts','correlation_token'),
 ('20261202000000_add_institution_audit_log','institutions','organizationEmail'),
 ('20261203000000_add_faculty_request_idempotency','faculty_join_requests','idempotencyKey'),
 ('20261203010000_add_faculty_notification_outbox','notification_outbox','idempotencyKey')
)
SELECT '03_column_catalog' AS check_name, e.migration_name, e.table_name, e.column_name,
       c.column_name IS NOT NULL AS exists,
       c.data_type AS actual_data_type,
       coalesce(c.is_nullable='YES',false) AS is_nullable,
       c.column_default IS NOT NULL AS has_default
FROM expected e LEFT JOIN information_schema.columns c
 ON c.table_schema='public' AND c.table_name=e.table_name AND c.column_name=e.column_name
ORDER BY e.migration_name,e.table_name,e.column_name;

-- 04. Required extensions, enum labels, and exact function/trigger presence.
SELECT '04_extension' AS check_name, '20261021170000_student_document_search' AS migration_name,
       'pg_trgm' AS object_name, EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_trgm') AS exists;
SELECT '04_enum_labels' AS check_name, v.typname AS enum_name, v.enumlabel,
       (t.oid IS NOT NULL) AS enum_exists,
       (e.enumlabel IS NOT NULL) AS label_exists
FROM (VALUES ('AttendanceStatus','EXCUSED'),('DocumentFileType','MP4'),('DocumentFileType','OTHER'),('LectureStatus','SCHEDULED'),('MeetingProvider','CUSTOM'),('RecordingProvider','LOCAL_STORAGE'),('SubmissionStatus','SUBMITTED'),('FacultyNotificationEvent','SUBMISSION'),('FacultyNotificationEvent','APPROVAL'),('FacultyNotificationEvent','REJECTION'),('FacultyNotificationEvent','REAPPLICATION'),('NotificationOutboxStatus','PENDING'),('NotificationOutboxStatus','PROCESSING'),('NotificationOutboxStatus','SENT'),('NotificationOutboxStatus','FAILED'),('NotificationOutboxStatus','RETRYING')) v(typname,enumlabel)
LEFT JOIN pg_type t ON t.typname=v.typname AND t.typnamespace='public'::regnamespace
LEFT JOIN pg_enum e ON e.enumtypid=t.oid AND e.enumlabel=v.enumlabel
ORDER BY v.typname,v.enumlabel;
SELECT '04_function_presence' AS check_name, e.migration_name, e.function_name,
       EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=e.schema_name AND p.proname=e.function_name) AS exists
FROM (VALUES
 ('20261021170000_student_document_search','public','normalize_arabic_search'),('20261021170000_student_document_search','public','document_chunks_normalize_search_content'),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_send_attempts_identity_immutable_fn'),('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_ingest_guard_fn'),('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_identity_immutable_fn'),('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_no_delete_fn'),('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_audits_append_only_fn'),
 ('20261127010000_add_otp_send_fencing','public','otp_send_attempts_fencing_fn'),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','process_resend_signed_event'),('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','resend_webhook_audit_append_only_fn')
) e(migration_name,schema_name,function_name)
ORDER BY e.migration_name,e.function_name;
SELECT '04_trigger_presence' AS check_name, e.migration_name, e.table_name, e.trigger_name,
       (t.oid IS NOT NULL) AS exists,
       (n.nspname IS NOT NULL AND c.relname=e.table_name) AS table_matches,
       coalesce(t.tgenabled='O',false) AS enabled_for_origin,
       (p.proname=e.function_name) AS function_matches,
       (pn.nspname=CASE WHEN e.migration_name='20261127100000_add_resend_webhook_f12_foundation' THEN 'jeasr_resend_webhook' ELSE 'public' END) AS function_schema_matches,
       (t.oid IS NOT NULL AND pg_get_triggerdef(t.oid) ILIKE '%'||e.definition_fragment||'%') AS definition_matches,
       CASE WHEN t.oid IS NULL THEN 'OBJECT_ABSENT'
            WHEN n.nspname IS NULL OR c.relname<>e.table_name OR pn.nspname<>CASE WHEN e.migration_name='20261127100000_add_resend_webhook_f12_foundation' THEN 'jeasr_resend_webhook' ELSE 'public' END THEN 'OBJECT_PRESENT_CONFLICTING_DEFINITION'
            WHEN t.tgenabled<>'O' THEN 'OBJECT_PRESENT_INVALID'
            ELSE 'OBJECT_PRESENT_DEFINITION_UNVERIFIED' END AS catalog_status
FROM (VALUES
 ('20261021170000_student_document_search','document_chunks','document_chunks_normalize_search_content_trigger','document_chunks_normalize_search_content','BEFORE INSERT OR UPDATE OF content'),
 ('20261127000000_add_otp_recovery_proof_foundation','otp_send_attempts','otp_send_attempts_identity_immutable_trg','otp_send_attempts_identity_immutable_fn','BEFORE UPDATE'),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_proofs','otp_recovery_proofs_ingest_guard_trg','otp_recovery_proofs_ingest_guard_fn','BEFORE INSERT'),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_proofs','otp_recovery_proofs_identity_immutable_trg','otp_recovery_proofs_identity_immutable_fn','BEFORE UPDATE'),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_proofs','otp_recovery_proofs_no_delete_trg','otp_recovery_proofs_no_delete_fn','BEFORE DELETE'),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_audits','otp_recovery_audits_append_only_trg','otp_recovery_audits_append_only_fn','BEFORE INSERT OR UPDATE OR DELETE'),
 ('20261127010000_add_otp_send_fencing','otp_send_attempts','otp_send_attempts_fencing_trg','otp_send_attempts_fencing_fn','BEFORE UPDATE'),
 ('20261127100000_add_resend_webhook_f12_foundation','resend_webhook_audit','resend_webhook_audit_append_only_trg','resend_webhook_audit_append_only_fn','BEFORE INSERT OR UPDATE OR DELETE')
) e(migration_name,table_name,trigger_name,function_name,definition_fragment)
LEFT JOIN pg_trigger t ON t.tgname=e.trigger_name AND NOT t.tgisinternal
LEFT JOIN pg_class c ON c.oid=t.tgrelid
LEFT JOIN pg_namespace n ON n.oid=c.relnamespace AND ((e.migration_name='20261127100000_add_resend_webhook_f12_foundation' AND n.nspname='jeasr_resend_webhook') OR (e.migration_name<>'20261127100000_add_resend_webhook_f12_foundation' AND n.nspname='public'))
LEFT JOIN pg_proc p ON p.oid=t.tgfoid
LEFT JOIN pg_namespace pn ON pn.oid=p.pronamespace
ORDER BY e.migration_name,e.table_name,e.trigger_name;

-- 05. Expected constraints/index names and structural flags. No user data returned.
WITH expected(migration_name, object_name, expected_unique) AS (VALUES
 ('20261017130000_login_event_types','login_events_type_check',false),
 ('20261017150000_user_personal_email_contract','users_admin_email_lower_key',true),
 ('20261017170000_credential_email_queue','credential_email_jobs_pkey',true),('20261017170000_credential_email_queue','credential_email_jobs_status_check',false),('20261017170000_credential_email_queue','credential_email_jobs_account_id_fkey',false),('20261017170000_credential_email_queue','credential_email_jobs_institution_id_fkey',false),('20261017170000_credential_email_queue','users_institutionId_username_key',true),
 ('20261018110000_reconcile_prisma_schema','assessments_studentId_fkey',false),('20261018110000_reconcile_prisma_schema','academic_years_institutionId_fkey',false),('20261018110000_reconcile_prisma_schema','courses_academicYearId_fkey',false),('20261018110000_reconcile_prisma_schema','faculty_join_requests_academicYearId_fkey',false),('20261018110000_reconcile_prisma_schema','attendance_records_lectureId_fkey',false),('20261018110000_reconcile_prisma_schema','assessments_facultyId_fkey',false),('20261018110000_reconcile_prisma_schema','assessments_academicYearId_fkey',false),('20261018110000_reconcile_prisma_schema','submissions_assessmentId_fkey',false),('20261018110000_reconcile_prisma_schema','submissions_studentId_fkey',false),('20261018110000_reconcile_prisma_schema','submissions_institutionId_fkey',false),('20261018110000_reconcile_prisma_schema','lectures_facultyId_fkey',false),('20261018110000_reconcile_prisma_schema','lectures_departmentId_fkey',false),('20261018110000_reconcile_prisma_schema','lectures_academicLevelId_fkey',false),('20261018110000_reconcile_prisma_schema','lectures_academicYearId_fkey',false),('20261018110000_reconcile_prisma_schema','course_documents_courseId_fkey',false),('20261018110000_reconcile_prisma_schema','course_documents_institutionId_fkey',false),('20261018110000_reconcile_prisma_schema','course_documents_academicYearId_fkey',false),('20261018110000_reconcile_prisma_schema','course_documents_departmentId_fkey',false),('20261018110000_reconcile_prisma_schema','course_documents_academicLevelId_fkey',false),('20261018110000_reconcile_prisma_schema','course_documents_facultyId_fkey',false),
 ('20261018130000_login_otp_trusted_devices','users_id_institutionId_key',true),('20261018130000_login_otp_trusted_devices','trusted_devices_account_id_institution_id_fkey',false),('20261018130000_login_otp_trusted_devices','trusted_devices_institution_id_fkey',false),('20261018130000_login_otp_trusted_devices','trusted_devices_account_id_device_id_hash_key',true),('20261018130000_login_otp_trusted_devices','auth_otp_challenges_account_id_institution_id_fkey',false),('20261018130000_login_otp_trusted_devices','auth_otp_challenges_institution_id_fkey',false),
 ('20261020120000_ai_quota_costing','ai_quota_policies_institution_id_version_key',true),('20261020120000_ai_quota_costing','ai_quota_policies_id_institution_id_key',true),('20261020120000_ai_quota_costing','ai_quota_policies_institution_id_fkey',false),('20261020120000_ai_quota_costing','ai_quota_policies_approved_by_institution_id_fkey',false),('20261020120000_ai_quota_costing','ai_quota_policy_history_institution_id_version_key',true),('20261020120000_ai_quota_costing','ai_quota_policy_history_institution_id_fkey',false),('20261020120000_ai_quota_costing','ai_quota_policy_history_policy_id_institution_id_fkey',false),('20261020120000_ai_quota_costing','ai_quota_policy_history_changed_by_institution_id_fkey',false),('20261020120000_ai_quota_costing','ai_usage_records_institution_id_fkey',false),('20261020120000_ai_quota_costing','ai_usage_records_user_id_institution_id_fkey',false),
 ('20261021170000_student_document_search','knowledge_documents_institution_department_level_idx',false),('20261021170000_student_document_search','knowledge_documents_institution_course_idx',false),('20261021170000_student_document_search','document_chunks_normalized_content_trgm_idx',false),
 ('20261126010000_harden_lecture_attendance','attendance_records_lecture_student_key',true),
 ('20261127000000_add_otp_recovery_proof_foundation','otp_send_attempts_pkey',true),('20261127000000_add_otp_recovery_proof_foundation','otp_send_attempts_token_hash_key',true),('20261127000000_add_otp_recovery_proof_foundation','otp_send_attempts_message_id_key',true),('20261127000000_add_otp_recovery_proof_foundation','otp_send_attempts_idempotency_key_key',true),('20261127000000_add_otp_recovery_proof_foundation','otp_send_attempts_aggregate_idempotency_key',true),('20261127000000_add_otp_recovery_proof_foundation','otp_send_attempts_active_per_aggregate_uq',true),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_proofs_attempt_id_fkey',false),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_proofs_canonical_evidence_hash_key',true),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_proofs_source_reference_key',true),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_proofs_attempt_event_provider_key',true),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_audits_attempt_id_fkey',false),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_audits_proof_id_key',true),('20261127000000_add_otp_recovery_proof_foundation','otp_recovery_audits_proof_id_fkey',false),
 ('20261127020000_add_otp_provider_message_uniqueness','otp_send_attempts_provider_account_message_uq',true),('20261127030000_add_otp_correlation_token','otp_send_attempts_correlation_token_uq',true),('20261127030000_add_otp_correlation_token','otp_send_attempts_correlation_token_format_ck',false),
 ('20261202000000_add_institution_audit_log','institution_audit_logs_pkey',true),('20261202000000_add_institution_audit_log','institution_audit_logs_institution_id_fkey',false),('20261202000000_add_institution_audit_log','institutions_organization_email_lower_key',true),
 ('20261203000000_add_faculty_request_idempotency','faculty_join_requests_institutionId_idempotencyKey_key',true),
 ('20261203010000_add_faculty_notification_outbox','notification_outbox_pkey',true),('20261203010000_add_faculty_notification_outbox','notification_outbox_institutionId_idempotencyKey_key',true),('20261203010000_add_faculty_notification_outbox','notification_outbox_institutionId_fkey',false),('20261203010000_add_faculty_notification_outbox','notification_outbox_targetAccountId_fkey',false)
)
SELECT '05_named_constraint_or_index' AS check_name, e.migration_name, e.object_name,
       (coalesce(con.oid,ic.oid) IS NOT NULL) AS exists,
       coalesce(i.indisvalid,false) AS index_valid,
       coalesce(i.indisunique,false) AS is_unique,
       coalesce(con.contype='f',false) AS is_foreign_key,
       coalesce(con.contype='c',false) AS is_check_constraint,
       (e.expected_unique IS NULL OR coalesce(i.indisunique,con.contype IN ('p','u'))=e.expected_unique) AS uniqueness_matches,
       CASE WHEN coalesce(con.oid,ic.oid) IS NULL THEN 'OBJECT_ABSENT'
            WHEN i.indexrelid IS NOT NULL AND NOT i.indisvalid THEN 'OBJECT_PRESENT_INVALID'
            WHEN con.oid IS NOT NULL AND con.contype IN ('f','c') AND NOT con.convalidated THEN 'OBJECT_PRESENT_UNVALIDATED'
             ELSE 'OBJECT_PRESENT_DEFINITION_UNVERIFIED' END AS catalog_status
FROM expected e
LEFT JOIN pg_constraint con ON con.conname=e.object_name AND con.connamespace='public'::regnamespace
LEFT JOIN pg_class ic ON ic.relnamespace='public'::regnamespace AND ic.relname=e.object_name AND ic.relkind='i'
LEFT JOIN pg_index i ON i.indexrelid=ic.oid
ORDER BY e.migration_name,e.object_name;

-- 06. Catalog checks for ADMIN email predicate and key expected index definitions.
SELECT '06_email_index_definition' AS check_name, x.index_name,
       (i.indexrelid IS NOT NULL) AS exists,
       coalesce(i.indisvalid,false) AS valid,
       coalesce(i.indisunique,false) AS unique_index,
       (x.index_name='users_email_key' AND i.indexrelid IS NULL) AS expected_absence_matches,
       (i.indexrelid IS NOT NULL AND pg_get_indexdef(i.indexrelid) ILIKE '%lower(email)%' AND pg_get_expr(i.indpred,i.indrelid) ILIKE '%role%ADMIN%') AS admin_index_definition_fragments_match,
       CASE WHEN x.index_name='users_email_key' AND i.indexrelid IS NULL THEN 'EXPECTED_ABSENT'
            WHEN i.indexrelid IS NULL THEN 'OBJECT_ABSENT'
            WHEN NOT i.indisvalid THEN 'OBJECT_PRESENT_INVALID'
            WHEN x.index_name='users_email_key' THEN 'OBJECT_PRESENT_CONFLICTING_DEFINITION'
            ELSE 'OBJECT_PRESENT_DEFINITION_UNVERIFIED' END AS catalog_status
FROM (VALUES ('users_email_key'),('users_email_idx'),('users_admin_email_lower_key')) x(index_name)
LEFT JOIN pg_class c ON c.relname=x.index_name AND c.relnamespace='public'::regnamespace
LEFT JOIN pg_index i ON i.indexrelid=c.oid
UNION ALL
SELECT '06_named_drop_index_presence','assessments_studentId_idx',
       EXISTS (SELECT 1 FROM pg_class c WHERE c.relname='assessments_studentId_idx' AND c.relnamespace='public'::regnamespace),
       false,false,
       NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.relname='assessments_studentId_idx' AND c.relnamespace='public'::regnamespace),
       false,
       CASE WHEN EXISTS (SELECT 1 FROM pg_class c WHERE c.relname='assessments_studentId_idx' AND c.relnamespace='public'::regnamespace) THEN 'UNEXPECTED_PRESENT' ELSE 'EXPECTED_ABSENT' END;

-- Same-name CHECK constraints: pin the expected relation. Text predicates are hints only,
-- so a partial text match is never promoted to a matching-definition result.
SELECT '05b_constraint_definition' AS check_name, e.constraint_name, e.expected_table,
       (c.oid IS NOT NULL) AS exists,
       (n.nspname='public' AND r.relname=e.expected_table) AS table_matches,
       (c.contype='c') AS expected_check_constraint_type,
       CASE e.constraint_name
         WHEN 'login_events_type_check' THEN c.oid IS NOT NULL AND pg_get_constraintdef(c.oid) ILIKE '%code%' AND pg_get_constraintdef(c.oid) ILIKE '%admin_email%' AND pg_get_constraintdef(c.oid) ILIKE '%google%' AND pg_get_constraintdef(c.oid) ILIKE '%password_change%'
         WHEN 'credential_email_jobs_status_check' THEN c.oid IS NOT NULL AND pg_get_constraintdef(c.oid) ILIKE '%pending%' AND pg_get_constraintdef(c.oid) ILIKE '%sent%' AND pg_get_constraintdef(c.oid) ILIKE '%failed%'
         WHEN 'otp_send_attempts_owner_ck' THEN c.oid IS NOT NULL AND pg_get_constraintdef(c.oid) ILIKE '%PENDING%' AND pg_get_constraintdef(c.oid) ILIKE '%EXPIRED%' AND pg_get_constraintdef(c.oid) ILIKE '%owner_id%'
         WHEN 'otp_send_attempts_provider_message_ck' THEN c.oid IS NOT NULL AND pg_get_constraintdef(c.oid) ILIKE '%provider_message_id%' AND pg_get_constraintdef(c.oid) ILIKE '%SENDING%'
         WHEN 'otp_recovery_proofs_retention_ck' THEN c.oid IS NOT NULL AND pg_get_constraintdef(c.oid) ILIKE '%retained_until%' AND pg_get_constraintdef(c.oid) ILIKE '%received_at%'
         WHEN 'otp_recovery_proofs_consumption_ck' THEN c.oid IS NOT NULL AND pg_get_constraintdef(c.oid) ILIKE '%consumed_at%' AND pg_get_constraintdef(c.oid) ILIKE '%consumed_action%'
         ELSE false
       END AS definition_fragments_match,
       CASE WHEN c.oid IS NULL THEN 'OBJECT_ABSENT'
            WHEN NOT c.convalidated THEN 'OBJECT_PRESENT_UNVALIDATED'
            WHEN c.contype<>'c' OR n.nspname<>'public' OR r.relname<>e.expected_table THEN 'OBJECT_PRESENT_CONFLICTING_DEFINITION'
            ELSE 'OBJECT_PRESENT_DEFINITION_UNVERIFIED' END AS catalog_status
FROM (VALUES ('login_events_type_check','login_events'),('credential_email_jobs_status_check','credential_email_jobs'),('otp_send_attempts_owner_ck','otp_send_attempts'),('otp_send_attempts_provider_message_ck','otp_send_attempts'),('otp_recovery_proofs_retention_ck','otp_recovery_proofs'),('otp_recovery_proofs_consumption_ck','otp_recovery_proofs')) e(constraint_name,expected_table)
LEFT JOIN pg_constraint c ON c.conname=e.constraint_name AND c.connamespace='public'::regnamespace
LEFT JOIN pg_class r ON r.oid=c.conrelid
LEFT JOIN pg_namespace n ON n.oid=r.relnamespace
ORDER BY e.constraint_name;

SELECT '05b_index_definition' AS check_name, e.index_name,
       (i.indexrelid IS NOT NULL) AS exists,
       coalesce(i.indisvalid,false) AS valid,
       coalesce(i.indisunique,false) AS unique_index,
       CASE e.index_name
         WHEN 'users_admin_email_lower_key' THEN i.indexrelid IS NOT NULL AND pg_get_indexdef(i.indexrelid) ILIKE '%lower(email)%' AND pg_get_expr(i.indpred,i.indrelid) ILIKE '%ADMIN%'
         WHEN 'users_institutionId_username_key' THEN i.indexrelid IS NOT NULL AND pg_get_indexdef(i.indexrelid) ILIKE '%institutionId%username%'
         WHEN 'attendance_records_lecture_student_key' THEN i.indexrelid IS NOT NULL AND pg_get_indexdef(i.indexrelid) ILIKE '%lectureId%studentId%'
         WHEN 'otp_send_attempts_provider_account_message_uq' THEN i.indexrelid IS NOT NULL AND pg_get_indexdef(i.indexrelid) ILIKE '%provider_account_id%provider_message_id%'
         WHEN 'otp_send_attempts_correlation_token_uq' THEN i.indexrelid IS NOT NULL AND pg_get_indexdef(i.indexrelid) ILIKE '%correlation_token%'
         WHEN 'institutions_organization_email_lower_key' THEN i.indexrelid IS NOT NULL AND pg_get_indexdef(i.indexrelid) ILIKE '%lower("organizationEmail")%' AND pg_get_expr(i.indpred,i.indrelid) ILIKE '%IS NOT NULL%'
         WHEN 'faculty_join_requests_institutionId_idempotencyKey_key' THEN i.indexrelid IS NOT NULL AND pg_get_indexdef(i.indexrelid) ILIKE '%institutionId%idempotencyKey%'
         WHEN 'notification_outbox_institutionId_idempotencyKey_key' THEN i.indexrelid IS NOT NULL AND pg_get_indexdef(i.indexrelid) ILIKE '%institutionId%idempotencyKey%'
         ELSE false
       END AS definition_fragments_match,
       CASE WHEN i.indexrelid IS NULL THEN 'OBJECT_ABSENT' WHEN NOT i.indisvalid OR NOT i.indisready OR NOT i.indislive THEN 'OBJECT_PRESENT_INVALID'
            ELSE 'OBJECT_PRESENT_DEFINITION_UNVERIFIED' END AS catalog_status
FROM (VALUES ('users_admin_email_lower_key'),('users_institutionId_username_key'),('attendance_records_lecture_student_key'),('otp_send_attempts_provider_account_message_uq'),('otp_send_attempts_correlation_token_uq'),('institutions_organization_email_lower_key'),('faculty_join_requests_institutionId_idempotencyKey_key'),('notification_outbox_institutionId_idempotencyKey_key')) e(index_name)
LEFT JOIN pg_class c ON c.relname=e.index_name AND c.relnamespace='public'::regnamespace
LEFT JOIN pg_index i ON i.indexrelid=c.oid
ORDER BY e.index_name;

-- Foreign-key signatures: exact child/parent columns and schema, actions, match mode,
-- and deferrability. The migration definitions use default NOT DEFERRABLE, NOT DEFERRED, MATCH SIMPLE.
-- confdeltype/confupdtype: c=CASCADE, n=SET NULL, r=RESTRICT; confmatchtype s=SIMPLE.
WITH expected(migration_name,schema_name,constraint_name,child_table,child_cols,parent_schema,parent_table,parent_cols,delete_code,update_code) AS (VALUES
 ('20261017170000_credential_email_queue','public','credential_email_jobs_account_id_fkey','credential_email_jobs',ARRAY['account_id']::text[],'public','users',ARRAY['id']::text[],'c','c'),
 ('20261017170000_credential_email_queue','public','credential_email_jobs_institution_id_fkey','credential_email_jobs',ARRAY['institution_id']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261018110000_reconcile_prisma_schema','public','assessments_studentId_fkey','assessments',ARRAY['studentId']::text[],'public','users',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','academic_years_institutionId_fkey','academic_years',ARRAY['institutionId']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261018110000_reconcile_prisma_schema','public','courses_academicYearId_fkey','courses',ARRAY['academicYearId']::text[],'public','academic_years',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','faculty_join_requests_academicYearId_fkey','faculty_join_requests',ARRAY['academicYearId']::text[],'public','academic_years',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','attendance_records_lectureId_fkey','attendance_records',ARRAY['lectureId']::text[],'public','lectures',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','assessments_facultyId_fkey','assessments',ARRAY['facultyId']::text[],'public','users',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','assessments_academicYearId_fkey','assessments',ARRAY['academicYearId']::text[],'public','academic_years',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','submissions_assessmentId_fkey','submissions',ARRAY['assessmentId']::text[],'public','assessments',ARRAY['id']::text[],'c','c'),
 ('20261018110000_reconcile_prisma_schema','public','submissions_studentId_fkey','submissions',ARRAY['studentId']::text[],'public','users',ARRAY['id']::text[],'c','c'),
 ('20261018110000_reconcile_prisma_schema','public','submissions_institutionId_fkey','submissions',ARRAY['institutionId']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261018110000_reconcile_prisma_schema','public','lectures_facultyId_fkey','lectures',ARRAY['facultyId']::text[],'public','users',ARRAY['id']::text[],'c','c'),
 ('20261018110000_reconcile_prisma_schema','public','lectures_departmentId_fkey','lectures',ARRAY['departmentId']::text[],'public','departments',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','lectures_academicLevelId_fkey','lectures',ARRAY['academicLevelId']::text[],'public','academic_levels',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','lectures_academicYearId_fkey','lectures',ARRAY['academicYearId']::text[],'public','academic_years',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','course_documents_courseId_fkey','course_documents',ARRAY['courseId']::text[],'public','courses',ARRAY['id']::text[],'c','c'),
 ('20261018110000_reconcile_prisma_schema','public','course_documents_institutionId_fkey','course_documents',ARRAY['institutionId']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261018110000_reconcile_prisma_schema','public','course_documents_academicYearId_fkey','course_documents',ARRAY['academicYearId']::text[],'public','academic_years',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','course_documents_departmentId_fkey','course_documents',ARRAY['departmentId']::text[],'public','departments',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','course_documents_academicLevelId_fkey','course_documents',ARRAY['academicLevelId']::text[],'public','academic_levels',ARRAY['id']::text[],'n','c'),
 ('20261018110000_reconcile_prisma_schema','public','course_documents_facultyId_fkey','course_documents',ARRAY['facultyId']::text[],'public','users',ARRAY['id']::text[],'n','c'),
 ('20261018130000_login_otp_trusted_devices','public','trusted_devices_account_id_institution_id_fkey','trusted_devices',ARRAY['account_id','institution_id']::text[],'public','users',ARRAY['id','institutionId']::text[],'c','c'),
 ('20261018130000_login_otp_trusted_devices','public','trusted_devices_institution_id_fkey','trusted_devices',ARRAY['institution_id']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261018130000_login_otp_trusted_devices','public','auth_otp_challenges_account_id_institution_id_fkey','auth_otp_challenges',ARRAY['account_id','institution_id']::text[],'public','users',ARRAY['id','institutionId']::text[],'c','c'),
 ('20261018130000_login_otp_trusted_devices','public','auth_otp_challenges_institution_id_fkey','auth_otp_challenges',ARRAY['institution_id']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261020120000_ai_quota_costing','public','ai_quota_policies_institution_id_fkey','ai_quota_policies',ARRAY['institution_id']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261020120000_ai_quota_costing','public','ai_quota_policies_approved_by_institution_id_fkey','ai_quota_policies',ARRAY['approved_by','institution_id']::text[],'public','users',ARRAY['id','institutionId']::text[],'r','c'),
 ('20261020120000_ai_quota_costing','public','ai_quota_policy_history_institution_id_fkey','ai_quota_policy_history',ARRAY['institution_id']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261020120000_ai_quota_costing','public','ai_quota_policy_history_policy_id_institution_id_fkey','ai_quota_policy_history',ARRAY['policy_id','institution_id']::text[],'public','ai_quota_policies',ARRAY['id','institution_id']::text[],'c','c'),
 ('20261020120000_ai_quota_costing','public','ai_quota_policy_history_changed_by_institution_id_fkey','ai_quota_policy_history',ARRAY['changed_by','institution_id']::text[],'public','users',ARRAY['id','institutionId']::text[],'r','c'),
 ('20261020120000_ai_quota_costing','public','ai_usage_records_institution_id_fkey','ai_usage_records',ARRAY['institution_id']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261020120000_ai_quota_costing','public','ai_usage_records_user_id_institution_id_fkey','ai_usage_records',ARRAY['user_id','institution_id']::text[],'public','users',ARRAY['id','institutionId']::text[],'c','c'),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_attempt_id_fkey','otp_recovery_proofs',ARRAY['attempt_id']::text[],'public','otp_send_attempts',ARRAY['attempt_id']::text[],'r','a'),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_audits_attempt_id_fkey','otp_recovery_audits',ARRAY['attempt_id']::text[],'public','otp_send_attempts',ARRAY['attempt_id']::text[],'r','a'),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_audits_proof_id_fkey','otp_recovery_audits',ARRAY['proof_id']::text[],'public','otp_recovery_proofs',ARRAY['proof_id']::text[],'r','a'),
 ('20261202000000_add_institution_audit_log','public','institution_audit_logs_institution_id_fkey','institution_audit_logs',ARRAY['institution_id']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261203010000_add_faculty_notification_outbox','public','notification_outbox_institutionId_fkey','notification_outbox',ARRAY['institutionId']::text[],'public','institutions',ARRAY['id']::text[],'c','c'),
 ('20261203010000_add_faculty_notification_outbox','public','notification_outbox_targetAccountId_fkey','notification_outbox',ARRAY['targetAccountId']::text[],'public','users',ARRAY['id']::text[],'c','c'),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','resend_webhook_audit_event_id_fkey','resend_webhook_audit',ARRAY['event_id']::text[],'jeasr_resend_webhook','resend_webhook_inbox',ARRAY['event_id']::text[],'r','a')
)
SELECT '05d_foreign_key_signature' AS check_name,e.migration_name,e.constraint_name,
       (con.oid IS NOT NULL) AS exists,
       coalesce(con.convalidated,false) AS validated,
       coalesce(con.condeferrable,false) AS is_deferrable,
       coalesce(con.condeferred,false) AS initially_deferred,
       con.confmatchtype AS match_type,
       CASE WHEN con.oid IS NULL THEN false ELSE
         (child_ns.nspname=e.schema_name AND child.relname=e.child_table AND parent_ns.nspname=e.parent_schema AND parent.relname=e.parent_table
          AND ARRAY(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_attribute a ON a.attrelid=con.conrelid AND a.attnum=k.attnum ORDER BY k.ord)=e.child_cols
          AND ARRAY(SELECT a.attname::text FROM unnest(con.confkey) WITH ORDINALITY k(attnum,ord) JOIN pg_attribute a ON a.attrelid=con.confrelid AND a.attnum=k.attnum ORDER BY k.ord)=e.parent_cols
          AND con.confdeltype=e.delete_code AND con.confupdtype=e.update_code
          AND NOT con.condeferrable AND NOT con.condeferred AND con.confmatchtype='s')
       END AS definition_matches,
       CASE WHEN con.oid IS NULL THEN 'OBJECT_ABSENT' WHEN NOT con.convalidated THEN 'OBJECT_PRESENT_UNVALIDATED' WHEN
         (child_ns.nspname=e.schema_name AND child.relname=e.child_table AND parent_ns.nspname=e.parent_schema AND parent.relname=e.parent_table
          AND ARRAY(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_attribute a ON a.attrelid=con.conrelid AND a.attnum=k.attnum ORDER BY k.ord)=e.child_cols
          AND ARRAY(SELECT a.attname::text FROM unnest(con.confkey) WITH ORDINALITY k(attnum,ord) JOIN pg_attribute a ON a.attrelid=con.confrelid AND a.attnum=k.attnum ORDER BY k.ord)=e.parent_cols
           AND con.confdeltype=e.delete_code AND con.confupdtype=e.update_code
           AND NOT con.condeferrable AND NOT con.condeferred AND con.confmatchtype='s') THEN 'OBJECT_PRESENT_MATCHING_DEFINITION' ELSE 'OBJECT_PRESENT_CONFLICTING_DEFINITION' END AS catalog_status
FROM expected e
LEFT JOIN pg_constraint con ON con.conname=e.constraint_name AND con.contype='f'
 AND con.connamespace=(SELECT oid FROM pg_namespace WHERE nspname=e.schema_name)
LEFT JOIN pg_class child ON child.oid=con.conrelid
LEFT JOIN pg_namespace child_ns ON child_ns.oid=child.relnamespace
LEFT JOIN pg_class parent ON parent.oid=con.confrelid
LEFT JOIN pg_namespace parent_ns ON parent_ns.oid=parent.relnamespace
ORDER BY e.migration_name,e.constraint_name;

-- Expected index signatures for all migrations (not row data). Predicate comparison normalizes
-- PostgreSQL's ANY(ARRAY[...]) deparse, but text normalization is not proof of equivalence.
-- Operator class and collation signatures are not fully checked for every index, so present
-- indexes are reported as OBJECT_PRESENT_DEFINITION_UNVERIFIED rather than fully matching.
WITH expected(migration_name,schema_name,index_name,table_name,key_fragment,is_unique,access_method,predicate_fragment) AS (VALUES
 ('20261017170000_credential_email_queue','public','credential_email_jobs_pkey','credential_email_jobs','id',true,'btree',NULL),
 ('20261017150000_user_personal_email_contract','public','users_admin_email_lower_key','users','lower(email)',true,'btree','role=''admin'''),
 ('20261017170000_credential_email_queue','public','credential_email_jobs_institution_id_status_updated_at_idx','credential_email_jobs','institution_id%status%updated_at',false,'btree',NULL),
 ('20261017170000_credential_email_queue','public','credential_email_jobs_account_id_updated_at_idx','credential_email_jobs','account_id%updated_at',false,'btree',NULL),
 ('20261017170000_credential_email_queue','public','users_institutionId_username_key','users','institutionId%username',true,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','academic_years_institutionId_name_key','academic_years','institutionId%name',true,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','academic_years_pkey','academic_years','id',true,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','academic_years_institutionId_idx','academic_years','institutionId',false,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','submissions_assessmentId_studentId_key','submissions','assessmentId%studentId',true,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','submissions_pkey','submissions','id',true,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','submissions_institutionId_idx','submissions','institutionId',false,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','submissions_studentId_idx','submissions','studentId',false,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','submissions_assessmentId_idx','submissions','assessmentId',false,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','course_documents_institutionId_idx','course_documents','institutionId',false,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','course_documents_pkey','course_documents','id',true,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','course_documents_courseId_idx','course_documents','courseId',false,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','assessments_courseId_idx','assessments','courseId',false,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','attendance_records_lectureId_idx','attendance_records','lectureId',false,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','courses_academicYearId_idx','courses','academicYearId',false,'btree',NULL),
 ('20261018110000_reconcile_prisma_schema','public','lectures_facultyId_idx','lectures','facultyId',false,'btree',NULL),
 ('20261018130000_login_otp_trusted_devices','public','users_id_institutionId_key','users','id%institutionId',true,'btree',NULL),
 ('20261018130000_login_otp_trusted_devices','public','trusted_devices_account_id_device_id_hash_key','trusted_devices','account_id%device_id_hash',true,'btree',NULL),
 ('20261018130000_login_otp_trusted_devices','public','trusted_devices_pkey','trusted_devices','id',true,'btree',NULL),
 ('20261018130000_login_otp_trusted_devices','public','trusted_devices_account_id_institution_id_revoked_at_idx','trusted_devices','account_id%institution_id%revoked_at',false,'btree',NULL),
 ('20261018130000_login_otp_trusted_devices','public','auth_otp_challenges_account_id_institution_id_created_at_idx','auth_otp_challenges','account_id%institution_id%created_at',false,'btree',NULL),
 ('20261018130000_login_otp_trusted_devices','public','auth_otp_challenges_expires_at_idx','auth_otp_challenges','expires_at',false,'btree',NULL),
 ('20261018130000_login_otp_trusted_devices','public','auth_otp_challenges_pkey','auth_otp_challenges','id',true,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_quota_policies_institution_id_version_key','ai_quota_policies','institution_id%version',true,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_quota_policies_pkey','ai_quota_policies','id',true,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_quota_policies_id_institution_id_key','ai_quota_policies','id%institution_id',true,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_quota_policies_institution_id_effective_from_version_idx','ai_quota_policies','institution_id%effective_from%version',false,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_quota_policy_history_institution_id_version_key','ai_quota_policy_history','institution_id%version',true,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_quota_policy_history_pkey','ai_quota_policy_history','id',true,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_quota_policy_history_institution_id_created_at_idx','ai_quota_policy_history','institution_id%created_at',false,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_usage_records_institution_id_created_at_idx','ai_usage_records','institution_id%created_at',false,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_usage_records_pkey','ai_usage_records','id',true,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_usage_records_user_id_institution_id_created_at_idx','ai_usage_records','user_id%institution_id%created_at',false,'btree',NULL),
 ('20261020120000_ai_quota_costing','public','ai_usage_records_institution_id_role_created_at_idx','ai_usage_records','institution_id%role%created_at',false,'btree',NULL),
 ('20261021170000_student_document_search','public','knowledge_documents_institution_department_level_idx','knowledge_documents','institutionId%department_id%academic_level_id',false,'btree',NULL),
 ('20261021170000_student_document_search','public','knowledge_documents_institution_course_idx','knowledge_documents','institutionId%course_id',false,'btree',NULL),
 ('20261021170000_student_document_search','public','document_chunks_normalized_content_trgm_idx','document_chunks','normalized_content',false,'gin',NULL),
 ('20261126000000_add_rate_limit_counters','public','rate_limit_counters_updated_at_idx','rate_limit_counters','updated_at',false,'btree',NULL),
 ('20261126000000_add_rate_limit_counters','public','rate_limit_counters_pkey','rate_limit_counters','counter_key',true,'btree',NULL),
 ('20261126010000_harden_lecture_attendance','public','attendance_records_lecture_student_key','attendance_records','lectureId%studentId',true,'btree',NULL),
 ('20261126020000_tenant_query_indexes','public','lectures_institution_start_end_idx','lectures','institutionId%startTime%endTime',false,'btree',NULL),
 ('20261126020000_tenant_query_indexes','public','attendance_institution_student_date_idx','attendance_records','institutionId%studentId%date',false,'btree',NULL),
 ('20261126020000_tenant_query_indexes','public','grades_institution_student_course_idx','grades','institutionId%studentId%courseId',false,'btree',NULL),
 ('20261126020000_tenant_query_indexes','public','login_events_institution_created_at_idx','login_events','institution_id%created_at',false,'btree',NULL),
 ('20261126020000_tenant_query_indexes','public','enrollments_institution_student_idx','enrollments','institutionId%studentId',false,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_send_attempts_aggregate_state_idx','otp_send_attempts','aggregate_key%state',false,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_send_attempts_pkey','otp_send_attempts','attempt_id',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_send_attempts_token_hash_key','otp_send_attempts','token_hash',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_send_attempts_message_id_key','otp_send_attempts','message_id',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_send_attempts_idempotency_key_key','otp_send_attempts','idempotency_key',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_send_attempts_subject_digest_idx','otp_send_attempts','subject_digest',false,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_send_attempts_aggregate_idempotency_key','otp_send_attempts','aggregate_key%idempotency_key',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_send_attempts_active_per_aggregate_uq','otp_send_attempts','aggregate_key',true,'btree','state=anyarray[''pending'',''sending'',''unknown'']'),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_source_reference_key','otp_recovery_proofs','source_identity%source_reference',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_pkey','otp_recovery_proofs','proof_id',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_canonical_evidence_hash_key','otp_recovery_proofs','canonical_evidence_hash',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_attempt_event_provider_key','otp_recovery_proofs','attempt_id%event_type%provider_message_id',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_attempt_id_idx','otp_recovery_proofs','attempt_id',false,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_proofs_consumed_at_idx','otp_recovery_proofs','consumed_at',false,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_audits_attempt_id_idx','otp_recovery_audits','attempt_id',false,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_audits_pkey','otp_recovery_audits','audit_id',true,'btree',NULL),
 ('20261127000000_add_otp_recovery_proof_foundation','public','otp_recovery_audits_proof_id_key','otp_recovery_audits','proof_id',true,'btree',NULL),
 ('20261127020000_add_otp_provider_message_uniqueness','public','otp_send_attempts_provider_account_message_uq','otp_send_attempts','provider_account_id%provider_message_id',true,'btree',NULL),
 ('20261127030000_add_otp_correlation_token','public','otp_send_attempts_correlation_token_uq','otp_send_attempts','correlation_token',true,'btree','correlation_tokenisnotnull'),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','resend_webhook_inbox_dedupe_uq','resend_webhook_inbox','provider%environment%provider_account_id%svix_id',true,'btree',NULL),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','resend_webhook_inbox_pkey','resend_webhook_inbox','event_id',true,'btree',NULL),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','resend_webhook_inbox_correlation_idx','resend_webhook_inbox','correlation_token',false,'btree','correlation_tokenisnotnull'),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','resend_webhook_inbox_received_at_idx','resend_webhook_inbox','received_at',false,'btree',NULL),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','resend_webhook_audit_event_id_idx','resend_webhook_audit','event_id',false,'btree',NULL),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','resend_webhook_audit_pkey','resend_webhook_audit','audit_id',true,'btree',NULL),
 ('20261127100000_add_resend_webhook_f12_foundation','jeasr_resend_webhook','resend_webhook_audit_attempt_id_idx','resend_webhook_audit','attempt_id',false,'btree','attempt_idisnotnull'),
 ('20261202000000_add_institution_audit_log','public','institution_audit_logs_institution_id_created_at_idx','institution_audit_logs','institution_id%created_at',false,'btree',NULL),
 ('20261202000000_add_institution_audit_log','public','institution_audit_logs_pkey','institution_audit_logs','id',true,'btree',NULL),
 ('20261202000000_add_institution_audit_log','public','institution_audit_logs_actor_id_created_at_idx','institution_audit_logs','actor_id%created_at',false,'btree',NULL),
 ('20261202000000_add_institution_audit_log','public','institution_audit_logs_action_created_at_idx','institution_audit_logs','action%created_at',false,'btree',NULL),
 ('20261202000000_add_institution_audit_log','public','institutions_organization_email_lower_key','institutions','lower(organizationEmail)',true,'btree','organizationemailisnotnull'),
 ('20261203000000_add_faculty_request_idempotency','public','faculty_join_requests_institutionId_idempotencyKey_key','faculty_join_requests','institutionId%idempotencyKey',true,'btree',NULL),
 ('20261203010000_add_faculty_notification_outbox','public','notification_outbox_institutionId_idempotencyKey_key','notification_outbox','institutionId%idempotencyKey',true,'btree',NULL),
 ('20261203010000_add_faculty_notification_outbox','public','notification_outbox_pkey','notification_outbox','id',true,'btree',NULL),
 ('20261203010000_add_faculty_notification_outbox','public','notification_outbox_status_nextAttemptAt_idx','notification_outbox','status%nextAttemptAt',false,'btree',NULL),
 ('20261203010000_add_faculty_notification_outbox','public','notification_outbox_institutionId_createdAt_idx','notification_outbox','institutionId%createdAt',false,'btree',NULL),
 ('20261203010000_add_faculty_notification_outbox','public','notification_outbox_targetAccountId_createdAt_idx','notification_outbox','targetAccountId%createdAt',false,'btree',NULL)
), observed AS (
 SELECT e.*,ic.oid AS index_oid,i.indisvalid,i.indisready,i.indislive,i.indisunique,i.indisprimary,
        i.indnullsnotdistinct,i.indnkeyatts,i.indnatts,i.indoption,i.indclass,
        tn.nspname AS actual_schema,t.relname AS actual_table,am.amname AS actual_method,
        coalesce(
          tn.nspname=e.schema_name AND t.relname=e.table_name
          AND i.indisunique=e.is_unique AND i.indisprimary=(e.index_name LIKE '%_pkey')
          AND am.amname=e.access_method AND NOT coalesce(i.indnullsnotdistinct,false)
          AND i.indnkeyatts=cardinality(string_to_array(e.key_fragment,'%'))
          AND i.indnatts=i.indnkeyatts
          AND NOT EXISTS (SELECT 1 FROM unnest(string_to_array(e.key_fragment,'%')) WITH ORDINALITY k(expected_key,ord)
                          WHERE replace(replace(pg_get_indexdef(i.indexrelid,k.ord::integer,true),'"',''),' gin_trgm_ops','')<>k.expected_key)
          AND NOT EXISTS (SELECT 1 FROM generate_series(0,i.indnkeyatts-1) k(ord) WHERE i.indoption[k.ord]<>0),false) AS core_signature_matches,
        coalesce(
          (e.predicate_fragment IS NULL AND i.indpred IS NULL)
          OR (e.predicate_fragment IS NOT NULL AND i.indpred IS NOT NULL
              AND replace(replace(replace(replace(replace(lower(pg_get_expr(i.indpred,i.indrelid)),'"',''),'::text',''),' ',''),'(',''),')','')=e.predicate_fragment),false) AS predicate_signature_matches,
        (e.index_name='document_chunks_normalized_content_trgm_idx'
         AND EXISTS (SELECT 1 FROM pg_opclass opc WHERE opc.oid=i.indclass[0] AND opc.opcname='gin_trgm_ops')) AS operator_class_fully_verified
 FROM expected e
 LEFT JOIN pg_class ic ON ic.relname=e.index_name AND ic.relnamespace=(SELECT oid FROM pg_namespace WHERE nspname=e.schema_name) AND ic.relkind='i'
 LEFT JOIN pg_index i ON i.indexrelid=ic.oid
 LEFT JOIN pg_class t ON t.oid=i.indrelid
 LEFT JOIN pg_namespace tn ON tn.oid=t.relnamespace
 LEFT JOIN pg_am am ON am.oid=ic.relam
)
SELECT '05c_index_signature' AS check_name,e.migration_name,e.index_name,
       (e.index_oid IS NOT NULL) AS exists,
       coalesce(e.indisvalid,false) AS valid,
       coalesce(e.indisready,false) AS ready,
       coalesce(e.indislive,false) AS live,
       e.core_signature_matches,
       e.predicate_signature_matches,
       e.operator_class_fully_verified,
       false AS collation_signature_fully_verified,
       (NOT coalesce(e.indnullsnotdistinct,false)) AS nulls_distinct_matches,
       false AS complete_index_definition_verified,
       CASE WHEN e.index_oid IS NULL THEN 'OBJECT_ABSENT'
            WHEN NOT e.indisvalid OR NOT e.indisready OR NOT e.indislive THEN 'OBJECT_PRESENT_INVALID'
            ELSE 'OBJECT_PRESENT_DEFINITION_UNVERIFIED' END AS catalog_status
FROM observed e
ORDER BY e.migration_name,e.index_name;

-- 07. Migration 171300 exact CHECK predicate: NULL values pass PostgreSQL CHECK semantics.
WITH measured AS (
 SELECT count(*) FILTER (WHERE NOT (login_type IN ('code','admin_email','google','password_change')))::bigint AS violating_rows
 FROM public.login_events
)
SELECT '20261017130000_login_event_types' AS migration_name,
       violating_rows,
       CASE WHEN violating_rows=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status,
       (SELECT count(*)::bigint FROM pg_constraint WHERE conname='login_events_type_check' AND connamespace='public'::regnamespace) AS same_name_constraints
FROM measured;

-- 08. Migration 171500 exact guard/index predicate. Counts only duplicate groups/excess rows.
SELECT '20261017150000_user_personal_email_contract' AS migration_name,
       migration_guard_duplicate_groups,
       (SELECT count(*)::bigint FROM (SELECT lower(email) AS key_value FROM public.users WHERE role='ADMIN' AND email IS NOT NULL GROUP BY lower(email) HAVING count(*)>1) uq) AS unique_index_conflict_groups,
       CASE WHEN migration_guard_duplicate_groups=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS migration_guard_status,
       CASE WHEN (SELECT count(*) FROM (SELECT lower(email) FROM public.users WHERE role='ADMIN' AND email IS NOT NULL GROUP BY lower(email) HAVING count(*)>1) uq2)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS unique_index_status
FROM (SELECT count(*)::bigint AS migration_guard_duplicate_groups
      FROM (SELECT lower(email) AS normalized_key FROM public.users WHERE role='ADMIN'
            GROUP BY lower(email) HAVING count(*)>1) d) measured;

-- 09. Migration 171700 username is nullable. to_jsonb avoids assuming that the column exists.
SELECT '20261017170000_credential_email_queue' AS migration_name,
       (SELECT count(*)::bigint FROM public.users) AS users_scanned,
       count(*)::bigint AS duplicate_nonnull_institution_username_groups,
       CASE WHEN NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='username') OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='institutionId') THEN 'UNVERIFIED_MISSING_OBJECT'
            WHEN count(*)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status
FROM (SELECT to_jsonb(u)->>'institutionId' AS institution_id,
             to_jsonb(u)->>'username' AS username, count(*) AS n
      FROM public.users u
      WHERE to_jsonb(u)->>'institutionId' IS NOT NULL AND to_jsonb(u)->>'username' IS NOT NULL
      GROUP BY to_jsonb(u)->>'institutionId',to_jsonb(u)->>'username'
      HAVING count(*)>1) d;

-- Unique indexes introduced by 181100 use PostgreSQL's default NULLS DISTINCT behavior.
WITH required_columns(table_name,column_name) AS (VALUES
 ('academic_years','institutionId'),('academic_years','name'),('submissions','assessmentId'),('submissions','studentId')
)
SELECT '20261018110000_reconcile_prisma_schema_unique_preflight' AS migration_name,
       NOT EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) AS required_columns_present,
       (SELECT count(*)::bigint FROM (SELECT to_jsonb(y)->>'institutionId',to_jsonb(y)->>'name' FROM public.academic_years y WHERE to_jsonb(y)->>'institutionId' IS NOT NULL AND to_jsonb(y)->>'name' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q) AS academic_year_institution_name_conflicts,
       (SELECT count(*)::bigint FROM (SELECT to_jsonb(s)->>'assessmentId',to_jsonb(s)->>'studentId' FROM public.submissions s WHERE to_jsonb(s)->>'assessmentId' IS NOT NULL AND to_jsonb(s)->>'studentId' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q) AS submission_assessment_student_conflicts,
       CASE WHEN EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) THEN 'UNVERIFIED_MISSING_OBJECT'
            WHEN (SELECT count(*) FROM (SELECT to_jsonb(y)->>'institutionId',to_jsonb(y)->>'name' FROM public.academic_years y WHERE to_jsonb(y)->>'institutionId' IS NOT NULL AND to_jsonb(y)->>'name' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q)+(SELECT count(*) FROM (SELECT to_jsonb(s)->>'assessmentId',to_jsonb(s)->>'studentId' FROM public.submissions s WHERE to_jsonb(s)->>'assessmentId' IS NOT NULL AND to_jsonb(s)->>'studentId' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status;

-- 10. Migration 181100: counts rows that the three explicit updatedAt backfills would touch.
SELECT '20261018110000_reconcile_prisma_schema' AS migration_name,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='academic_years' AND column_name='updatedAt') AS academic_years_updated_at_exists,
       (SELECT count(*)::bigint FROM public.academic_years WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='academic_years' AND column_name='updatedAt') AND to_jsonb(academic_years)->>'updatedAt' IS NULL) AS academic_years_updated_at_null_rows,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='submissions' AND column_name='updatedAt') AS submissions_updated_at_exists,
       (SELECT count(*)::bigint FROM public.submissions WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='submissions' AND column_name='updatedAt') AND to_jsonb(submissions)->>'updatedAt' IS NULL) AS submissions_updated_at_null_rows,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='course_documents' AND column_name='updatedAt') AS course_documents_updated_at_exists,
       (SELECT count(*)::bigint FROM public.course_documents WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='course_documents' AND column_name='updatedAt') AND to_jsonb(course_documents)->>'updatedAt' IS NULL) AS course_documents_updated_at_null_rows,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='assessments' AND column_name='maxScore') AS assessment_maxscore_exists,
       (SELECT count(*)::bigint FROM public.assessments WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='assessments' AND column_name='maxScore') AND to_jsonb(assessments)->>'maxScore' IS NULL) AS assessment_maxscore_null_rows,
       (SELECT count(*)::bigint FROM public.attendance_records WHERE to_jsonb(attendance_records)->>'lectureId' IS NOT NULL) AS attendance_rows_with_lecture_id,
       CASE WHEN
        NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='academic_years' AND column_name='updatedAt')
        OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='submissions' AND column_name='updatedAt')
        OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='course_documents' AND column_name='updatedAt')
        OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='assessments' AND column_name='maxScore')
       THEN 'UNVERIFIED_MISSING_OBJECT'
       WHEN
        (SELECT count(*) FROM public.academic_years WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='academic_years' AND column_name='updatedAt') AND to_jsonb(academic_years)->>'updatedAt' IS NULL)
       +(SELECT count(*) FROM public.submissions WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='submissions' AND column_name='updatedAt') AND to_jsonb(submissions)->>'updatedAt' IS NULL)
       +(SELECT count(*) FROM public.course_documents WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='course_documents' AND column_name='updatedAt') AND to_jsonb(course_documents)->>'updatedAt' IS NULL)
       +(SELECT count(*) FROM public.assessments WHERE EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='assessments' AND column_name='maxScore') AND to_jsonb(assessments)->>'maxScore' IS NULL)=0
       THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS backfill_preflight_status;

-- 11. Migration 181100 FK preflight. JSON projection prevents parse failures on absent columns,
-- and required_columns prevents such absent keys from being misreported as zero orphans.
-- Each value below is an orphan count for a specific child->parent relation; NULL optional FK values are excluded.
WITH required_columns(table_name,column_name) AS (VALUES
 ('academic_years','institutionId'),('institutions','id'),('courses','academicYearId'),('faculty_join_requests','academicYearId'),
 ('attendance_records','lectureId'),('lectures','id'),('assessments','studentId'),('assessments','facultyId'),('assessments','academicYearId'),
 ('users','id'),('users','institutionId'),('submissions','assessmentId'),('submissions','studentId'),('submissions','institutionId'),
 ('departments','id'),('academic_levels','id'),('lectures','facultyId'),('lectures','departmentId'),('lectures','academicLevelId'),('lectures','academicYearId'),
 ('course_documents','courseId'),('course_documents','institutionId'),('course_documents','academicYearId'),('course_documents','departmentId'),('course_documents','academicLevelId'),('course_documents','facultyId'),('courses','id'),('assessments','id'),('academic_years','id')
)
SELECT '20261018110000_reconcile_prisma_schema_fk' AS migration_name,
       NOT EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) AS required_columns_present,
       (SELECT count(*)::bigint FROM public.academic_years x WHERE to_jsonb(x)->>'institutionId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institutionId')) AS academic_years_institution_orphans,
       (SELECT count(*)::bigint FROM public.courses x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId')) AS courses_academic_year_orphans,
       (SELECT count(*)::bigint FROM public.faculty_join_requests x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId')) AS faculty_requests_academic_year_orphans,
       (SELECT count(*)::bigint FROM public.attendance_records x WHERE to_jsonb(x)->>'lectureId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.lectures p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'lectureId')) AS attendance_lecture_orphans,
       (SELECT count(*)::bigint FROM public.assessments x WHERE to_jsonb(x)->>'studentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'studentId')) AS assessments_student_orphans,
       (SELECT count(*)::bigint FROM public.assessments x WHERE to_jsonb(x)->>'facultyId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'facultyId')) AS assessments_faculty_orphans,
       (SELECT count(*)::bigint FROM public.assessments x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId')) AS assessments_academic_year_orphans,
       (SELECT count(*)::bigint FROM public.submissions x WHERE to_jsonb(x)->>'assessmentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.assessments p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'assessmentId')) AS submissions_assessment_orphans,
       (SELECT count(*)::bigint FROM public.submissions x WHERE to_jsonb(x)->>'studentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'studentId')) AS submissions_student_orphans,
       (SELECT count(*)::bigint FROM public.submissions x WHERE to_jsonb(x)->>'institutionId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institutionId')) AS submissions_institution_orphans,
       (SELECT count(*)::bigint FROM public.lectures x WHERE to_jsonb(x)->>'facultyId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'facultyId')) AS lectures_faculty_orphans,
       (SELECT count(*)::bigint FROM public.lectures x WHERE to_jsonb(x)->>'departmentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.departments p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'departmentId')) AS lectures_department_orphans,
       (SELECT count(*)::bigint FROM public.lectures x WHERE to_jsonb(x)->>'academicLevelId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_levels p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicLevelId')) AS lectures_level_orphans,
       (SELECT count(*)::bigint FROM public.lectures x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId')) AS lectures_year_orphans,
       (SELECT count(*)::bigint FROM public.course_documents x WHERE to_jsonb(x)->>'courseId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.courses p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'courseId')) AS course_documents_course_orphans,
       (SELECT count(*)::bigint FROM public.course_documents x WHERE to_jsonb(x)->>'institutionId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institutionId')) AS course_documents_institution_orphans,
       (SELECT count(*)::bigint FROM public.course_documents x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId')) AS course_documents_year_orphans,
       (SELECT count(*)::bigint FROM public.course_documents x WHERE to_jsonb(x)->>'departmentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.departments p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'departmentId')) AS course_documents_department_orphans,
       (SELECT count(*)::bigint FROM public.course_documents x WHERE to_jsonb(x)->>'academicLevelId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_levels p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicLevelId')) AS course_documents_level_orphans,
       (SELECT count(*)::bigint FROM public.course_documents x WHERE to_jsonb(x)->>'facultyId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'facultyId')) AS course_documents_faculty_orphans,
        CASE WHEN EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) THEN 'UNVERIFIED_MISSING_OBJECT'
        WHEN
        (SELECT count(*) FROM public.academic_years x WHERE to_jsonb(x)->>'institutionId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institutionId'))
       +(SELECT count(*) FROM public.courses x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId'))
       +(SELECT count(*) FROM public.faculty_join_requests x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId'))
       +(SELECT count(*) FROM public.attendance_records x WHERE to_jsonb(x)->>'lectureId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.lectures p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'lectureId'))
       +(SELECT count(*) FROM public.assessments x WHERE to_jsonb(x)->>'studentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'studentId'))
       +(SELECT count(*) FROM public.assessments x WHERE to_jsonb(x)->>'facultyId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'facultyId'))
       +(SELECT count(*) FROM public.assessments x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId'))
       +(SELECT count(*) FROM public.submissions x WHERE to_jsonb(x)->>'assessmentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.assessments p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'assessmentId'))
       +(SELECT count(*) FROM public.submissions x WHERE to_jsonb(x)->>'studentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'studentId'))
       +(SELECT count(*) FROM public.submissions x WHERE to_jsonb(x)->>'institutionId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institutionId'))
       +(SELECT count(*) FROM public.lectures x WHERE to_jsonb(x)->>'facultyId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'facultyId'))
       +(SELECT count(*) FROM public.lectures x WHERE to_jsonb(x)->>'departmentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.departments p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'departmentId'))
       +(SELECT count(*) FROM public.lectures x WHERE to_jsonb(x)->>'academicLevelId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_levels p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicLevelId'))
       +(SELECT count(*) FROM public.lectures x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId'))
       +(SELECT count(*) FROM public.course_documents x WHERE to_jsonb(x)->>'courseId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.courses p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'courseId'))
       +(SELECT count(*) FROM public.course_documents x WHERE to_jsonb(x)->>'institutionId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institutionId'))
       +(SELECT count(*) FROM public.course_documents x WHERE to_jsonb(x)->>'academicYearId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_years p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicYearId'))
       +(SELECT count(*) FROM public.course_documents x WHERE to_jsonb(x)->>'departmentId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.departments p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'departmentId'))
       +(SELECT count(*) FROM public.course_documents x WHERE to_jsonb(x)->>'academicLevelId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.academic_levels p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'academicLevelId'))
       +(SELECT count(*) FROM public.course_documents x WHERE to_jsonb(x)->>'facultyId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'facultyId'))=0
       THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS foreign_key_preflight_status;

-- 12. Migration 181300 composite parent-key and orphan/duplicate checks.
WITH required_columns(table_name,column_name) AS (VALUES
 ('trusted_devices','account_id'),('trusted_devices','institution_id'),('trusted_devices','device_id_hash'),
 ('users','id'),('users','institutionId'),('institutions','id')
)
SELECT '20261018130000_login_otp_trusted_devices' AS migration_name,
       NOT EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) AS required_columns_present,
       EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid WHERE c.relname='users_id_institutionId_key' AND i.indisunique AND i.indisvalid) AS composite_parent_key_ready,
       (SELECT count(*)::bigint FROM public.trusted_devices d WHERE to_jsonb(d)->>'account_id' IS NOT NULL AND to_jsonb(d)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE to_jsonb(u)->>'id'=to_jsonb(d)->>'account_id' AND to_jsonb(u)->>'institutionId'=to_jsonb(d)->>'institution_id')) AS trusted_device_orphans,
       (SELECT count(*)::bigint FROM public.trusted_devices d WHERE to_jsonb(d)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions i WHERE to_jsonb(i)->>'id'=to_jsonb(d)->>'institution_id')) AS trusted_device_institution_orphans,
       (SELECT count(*)::bigint FROM (SELECT to_jsonb(d)->>'account_id',to_jsonb(d)->>'device_id_hash' FROM public.trusted_devices d WHERE to_jsonb(d)->>'account_id' IS NOT NULL AND to_jsonb(d)->>'device_id_hash' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q) AS duplicate_trusted_device_keys,
       CASE WHEN EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) THEN 'UNVERIFIED_MISSING_OBJECT'
       WHEN
         (SELECT count(*) FROM public.trusted_devices d WHERE to_jsonb(d)->>'account_id' IS NOT NULL AND to_jsonb(d)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users u WHERE to_jsonb(u)->>'id'=to_jsonb(d)->>'account_id' AND to_jsonb(u)->>'institutionId'=to_jsonb(d)->>'institution_id'))
        +(SELECT count(*) FROM public.trusted_devices d WHERE to_jsonb(d)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions i WHERE to_jsonb(i)->>'id'=to_jsonb(d)->>'institution_id'))
        +(SELECT count(*) FROM (SELECT to_jsonb(d)->>'account_id',to_jsonb(d)->>'device_id_hash' FROM public.trusted_devices d WHERE to_jsonb(d)->>'account_id' IS NOT NULL AND to_jsonb(d)->>'device_id_hash' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q)=0
       THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status;

-- 13. Migration 201200 parent-key and row-integrity checks for any existing quota tables.
WITH required_columns(table_name,column_name) AS (VALUES
 ('ai_quota_policies','institution_id'),('ai_quota_policies','approved_by'),('ai_quota_policies','id'),
 ('ai_usage_records','user_id'),('ai_usage_records','institution_id'),
 ('ai_quota_policy_history','policy_id'),('ai_quota_policy_history','institution_id'),('ai_quota_policy_history','changed_by'),
 ('users','id'),('users','institutionId'),('institutions','id')
)
SELECT '20261020120000_ai_quota_costing' AS migration_name,
       NOT EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) AS required_columns_present,
       EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid WHERE c.relname='users_id_institutionId_key' AND i.indisunique AND i.indisvalid) AS composite_user_parent_key_ready,
       (SELECT count(*)::bigint FROM public.ai_quota_policies x WHERE to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institution_id')) AS policy_institution_orphans,
       (SELECT count(*)::bigint FROM public.ai_quota_policies x WHERE to_jsonb(x)->>'approved_by' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'approved_by' AND to_jsonb(p)->>'institutionId'=to_jsonb(x)->>'institution_id')) AS policy_approver_orphans,
       (SELECT count(*)::bigint FROM public.ai_usage_records x WHERE to_jsonb(x)->>'user_id' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'user_id' AND to_jsonb(p)->>'institutionId'=to_jsonb(x)->>'institution_id')) AS usage_user_orphans,
       (SELECT count(*)::bigint FROM public.ai_quota_policy_history x WHERE to_jsonb(x)->>'policy_id' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ai_quota_policies p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'policy_id' AND to_jsonb(p)->>'institution_id'=to_jsonb(x)->>'institution_id')) AS policy_history_policy_orphans,
       (SELECT count(*)::bigint FROM public.ai_quota_policy_history x WHERE to_jsonb(x)->>'changed_by' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'changed_by' AND to_jsonb(p)->>'institutionId'=to_jsonb(x)->>'institution_id')) AS policy_history_actor_orphans,
       CASE WHEN EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) THEN 'UNVERIFIED_MISSING_OBJECT'
       WHEN
         (SELECT count(*) FROM public.ai_quota_policies x WHERE to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institution_id'))
        +(SELECT count(*) FROM public.ai_quota_policies x WHERE to_jsonb(x)->>'approved_by' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'approved_by' AND to_jsonb(p)->>'institutionId'=to_jsonb(x)->>'institution_id'))
        +(SELECT count(*) FROM public.ai_usage_records x WHERE to_jsonb(x)->>'user_id' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'user_id' AND to_jsonb(p)->>'institutionId'=to_jsonb(x)->>'institution_id'))
        +(SELECT count(*) FROM public.ai_quota_policy_history x WHERE to_jsonb(x)->>'policy_id' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ai_quota_policies p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'policy_id' AND to_jsonb(p)->>'institution_id'=to_jsonb(x)->>'institution_id'))
        +(SELECT count(*) FROM public.ai_quota_policy_history x WHERE to_jsonb(x)->>'changed_by' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'changed_by' AND to_jsonb(p)->>'institutionId'=to_jsonb(x)->>'institution_id'))=0
       THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS foreign_key_preflight_status;

WITH required_columns(table_name,column_name) AS (VALUES
 ('ai_quota_policies','institution_id'),('ai_quota_policies','version'),('ai_quota_policies','id'),
 ('ai_quota_policy_history','institution_id'),('ai_quota_policy_history','version')
)
SELECT '20261020120000_ai_quota_costing_unique_preflight' AS migration_name,
       NOT EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) AS required_columns_present,
       (SELECT count(*)::bigint FROM (SELECT to_jsonb(x)->>'institution_id',to_jsonb(x)->>'version' FROM public.ai_quota_policies x WHERE to_jsonb(x)->>'institution_id' IS NOT NULL AND to_jsonb(x)->>'version' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q) AS policy_institution_version_conflicts,
       (SELECT count(*)::bigint FROM (SELECT to_jsonb(x)->>'id',to_jsonb(x)->>'institution_id' FROM public.ai_quota_policies x WHERE to_jsonb(x)->>'id' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q) AS policy_id_institution_conflicts,
       (SELECT count(*)::bigint FROM (SELECT to_jsonb(x)->>'institution_id',to_jsonb(x)->>'version' FROM public.ai_quota_policy_history x WHERE to_jsonb(x)->>'institution_id' IS NOT NULL AND to_jsonb(x)->>'version' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q) AS history_institution_version_conflicts,
       CASE WHEN EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) THEN 'UNVERIFIED_MISSING_OBJECT'
            WHEN (SELECT count(*) FROM (SELECT to_jsonb(x)->>'institution_id',to_jsonb(x)->>'version' FROM public.ai_quota_policies x WHERE to_jsonb(x)->>'institution_id' IS NOT NULL AND to_jsonb(x)->>'version' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q)+(SELECT count(*) FROM (SELECT to_jsonb(x)->>'id',to_jsonb(x)->>'institution_id' FROM public.ai_quota_policies x WHERE to_jsonb(x)->>'id' IS NOT NULL AND to_jsonb(x)->>'institution_id' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q)+(SELECT count(*) FROM (SELECT to_jsonb(x)->>'institution_id',to_jsonb(x)->>'version' FROM public.ai_quota_policy_history x WHERE to_jsonb(x)->>'institution_id' IS NOT NULL AND to_jsonb(x)->>'version' IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) q)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status;

-- 14. Migration 211700 affected-row count using the exact migration UPDATE predicate.
WITH normalized AS (
 SELECT c.normalized_content,
        btrim(regexp_replace(
          translate(
            replace(replace(replace(replace(replace(replace(replace(replace(
              regexp_replace(lower(normalize(coalesce(c.content, ''), NFKC)), U&'[\064B-\065F\0670\0640]', '', 'g'),
              'أ', 'ا'), 'إ', 'ا'), 'آ', 'ا'), 'ٱ', 'ا'), 'ؤ', 'و'), 'ئ', 'ي'), 'ى', 'ي'), 'ة', 'ه'),
            '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'
          ),
          U&'[^[:alnum:]\0600-\06FF]+', ' ', 'g'
        )) AS expected_normalized
 FROM public.document_chunks c
)
SELECT '20261021170000_student_document_search' AS migration_name,
       count(*) FILTER (WHERE normalized_content = '' OR normalized_content IS DISTINCT FROM expected_normalized)::bigint AS rows_the_update_would_touch,
       CASE WHEN count(*) FILTER (WHERE normalized_content = '' OR normalized_content IS DISTINCT FROM expected_normalized)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status,
       (SELECT count(*)::bigint FROM pg_extension WHERE extname='pg_trgm') AS pg_trgm_extension_count,
       (SELECT count(*)::bigint FROM pg_proc WHERE proname='normalize_arabic_search' AND pronamespace='public'::regnamespace) AS normalizer_function_count
FROM normalized;

-- 15. Migration 260100 exact predicates: random replacement only for literal passcode '123456';
-- unique guard is exactly lectureId IS NOT NULL GROUP BY lectureId,studentId HAVING COUNT(*)>1.
SELECT '20261126010000_harden_lecture_attendance' AS migration_name,
       (SELECT count(*)::bigint FROM public.lectures WHERE "currentPasscode"='123456') AS rows_matching_exact_passcode_update_predicate,
       (SELECT count(*)::bigint FROM (SELECT "lectureId","studentId" FROM public.attendance_records WHERE "lectureId" IS NOT NULL GROUP BY "lectureId","studentId" HAVING count(*)>1) d) AS migration_guard_duplicate_groups,
       (SELECT count(*)::bigint FROM (SELECT "lectureId","studentId" FROM public.attendance_records WHERE "lectureId" IS NOT NULL AND "studentId" IS NOT NULL GROUP BY "lectureId","studentId" HAVING count(*)>1) d2) AS unique_index_conflict_groups,
       CASE WHEN (SELECT count(*) FROM (SELECT "lectureId","studentId" FROM public.attendance_records WHERE "lectureId" IS NOT NULL GROUP BY "lectureId","studentId" HAVING count(*)>1) d)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS migration_guard_status,
       CASE WHEN (SELECT count(*) FROM (SELECT "lectureId","studentId" FROM public.attendance_records WHERE "lectureId" IS NOT NULL AND "studentId" IS NOT NULL GROUP BY "lectureId","studentId" HAVING count(*)>1) d)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS unique_index_status;

-- 16. Migration 211700 search objects and 260000/260200 exact index prerequisites.
SELECT '20261126000000_add_rate_limit_counters' AS migration_name,
       EXISTS (SELECT 1 FROM pg_class c WHERE c.relname='rate_limit_counters' AND c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p')) AS table_exists,
       EXISTS (SELECT 1 FROM pg_class c WHERE c.relname='rate_limit_counters_updated_at_idx' AND c.relnamespace='public'::regnamespace) AS index_exists;
SELECT '20261126020000_tenant_query_indexes' AS migration_name, x.index_name,
       (c.oid IS NOT NULL) AS exists, coalesce(i.indisvalid,false) AS valid
FROM (VALUES ('lectures_institution_start_end_idx'),('attendance_institution_student_date_idx'),('grades_institution_student_course_idx'),('login_events_institution_created_at_idx'),('enrollments_institution_student_idx')) x(index_name)
LEFT JOIN pg_class c ON c.relname=x.index_name AND c.relnamespace='public'::regnamespace
LEFT JOIN pg_index i ON i.indexrelid=c.oid
ORDER BY x.index_name;

-- 17. Migration 270000 OTP exact object names, check constraints, triggers, and role attributes.
WITH roles(role_name) AS (VALUES ('jeasr_otp_proof_ingestor'),('jeasr_otp_recovery_operator'),('jeasr_otp_proof_ingest_login'),('jeasr_otp_recovery_exec_login'))
SELECT '20261127000000_add_otp_recovery_proof_foundation_roles' AS migration_name,
       r.role_name, (p.oid IS NOT NULL) AS exists,
       coalesce(p.rolcanlogin,false) AS can_login,
       coalesce(p.rolsuper,false) AS is_superuser,
       coalesce(p.rolcreatedb,false) AS can_create_database,
       coalesce(p.rolcreaterole,false) AS can_create_roles
FROM roles r LEFT JOIN pg_roles p ON p.rolname=r.role_name ORDER BY r.role_name;
WITH expected(object_name) AS (VALUES
 ('otp_send_attempts_owner_ck'),('otp_send_attempts_provider_message_ck'),('otp_recovery_proofs_retention_ck'),('otp_recovery_proofs_consumption_ck'),('otp_recovery_proofs_attempt_id_fkey'),('otp_recovery_audits_attempt_id_fkey'),('otp_recovery_audits_proof_id_fkey'),('otp_recovery_audits_proof_id_key'),('otp_send_attempts_pkey'),('otp_send_attempts_token_hash_key'),('otp_send_attempts_message_id_key'),('otp_send_attempts_idempotency_key_key'),('otp_send_attempts_aggregate_idempotency_key'),('otp_send_attempts_active_per_aggregate_uq'),('otp_recovery_proofs_pkey'),('otp_recovery_proofs_canonical_evidence_hash_key'),('otp_recovery_proofs_source_reference_key'),('otp_recovery_proofs_attempt_event_provider_key'),('otp_recovery_proofs_attempt_id_idx'),('otp_recovery_proofs_consumed_at_idx'),('otp_recovery_audits_pkey'),('otp_recovery_audits_attempt_id_idx'),('otp_send_attempts_aggregate_state_idx'),('otp_send_attempts_subject_digest_idx'))
SELECT '20261127000000_add_otp_recovery_proof_foundation_objects' AS migration_name,
       e.object_name,
       (coalesce(c.oid,ic.oid) IS NOT NULL) AS exists,
       coalesce(i.indisvalid,false) AS index_valid,
       coalesce(i.indisunique,false) AS is_unique,
       (con.contype='f') AS is_foreign_key,
       (con.contype='c') AS is_check
FROM expected e
LEFT JOIN pg_constraint con ON con.conname=e.object_name AND con.connamespace='public'::regnamespace
LEFT JOIN pg_class c ON c.relname=e.object_name AND c.relnamespace='public'::regnamespace
LEFT JOIN pg_class ic ON ic.relname=e.object_name AND ic.relnamespace='public'::regnamespace AND ic.relkind='i'
LEFT JOIN pg_index i ON i.indexrelid=ic.oid
ORDER BY e.object_name;

-- All OTP foundation/amendment columns: existence and exact expected type/nullability flags.
WITH expected(table_name,column_name,data_type,should_be_nullable) AS (VALUES
 ('otp_send_attempts','attempt_id','uuid',false),('otp_send_attempts','token_hash','text',false),('otp_send_attempts','aggregate_key','text',false),('otp_send_attempts','purpose','text',false),('otp_send_attempts','subject_digest','text',false),('otp_send_attempts','recipient_hash','text',false),('otp_send_attempts','provider_account_id','text',true),('otp_send_attempts','message_id','text',false),('otp_send_attempts','provider_message_id','text',true),('otp_send_attempts','reserved_by','text',false),('otp_send_attempts','owner_id','text',true),('otp_send_attempts','state','text',false),('otp_send_attempts','aggregate_window_start','timestamp with time zone',false),('otp_send_attempts','cooldown_epoch','timestamp with time zone',false),('otp_send_attempts','hit_count_snapshot','integer',false),('otp_send_attempts','idempotency_key','text',false),('otp_send_attempts','created_at','timestamp with time zone',false),('otp_send_attempts','updated_at','timestamp with time zone',false),('otp_send_attempts','fencing_generation','bigint',false),('otp_send_attempts','correlation_token','text',true),
 ('otp_recovery_proofs','proof_id','uuid',false),('otp_recovery_proofs','attempt_id','uuid',false),('otp_recovery_proofs','token_hash','text',false),('otp_recovery_proofs','aggregate_key','text',false),('otp_recovery_proofs','purpose','text',false),('otp_recovery_proofs','subject_digest','text',false),('otp_recovery_proofs','message_id','text',false),('otp_recovery_proofs','provider_message_id','text',false),('otp_recovery_proofs','recipient_hash','text',false),('otp_recovery_proofs','provider_account_id','text',false),('otp_recovery_proofs','event_type','text',false),('otp_recovery_proofs','observed_state','text',false),('otp_recovery_proofs','source_identity','text',false),('otp_recovery_proofs','source_reference','text',false),('otp_recovery_proofs','canonical_evidence_hash','text',false),('otp_recovery_proofs','raw_evidence_hash','text',false),('otp_recovery_proofs','raw_evidence_ref','text',false),('otp_recovery_proofs','source_authentication_method','text',false),('otp_recovery_proofs','source_authentication_reference','text',false),('otp_recovery_proofs','captured_at','timestamp with time zone',false),('otp_recovery_proofs','received_at','timestamp with time zone',false),('otp_recovery_proofs','retained_until','timestamp with time zone',false),('otp_recovery_proofs','recorded_by','text',false),('otp_recovery_proofs','consumed_at','timestamp with time zone',true),('otp_recovery_proofs','consumed_by','text',true),('otp_recovery_proofs','consumed_action','text',true),
 ('otp_recovery_audits','audit_id','uuid',false),('otp_recovery_audits','attempt_id','uuid',false),('otp_recovery_audits','proof_id','uuid',false),('otp_recovery_audits','previous_state','text',false),('otp_recovery_audits','new_state','text',false),('otp_recovery_audits','action','text',false),('otp_recovery_audits','source_identity','text',false),('otp_recovery_audits','source_reference','text',false),('otp_recovery_audits','operator_identity','text',false),('otp_recovery_audits','reason','text',false),('otp_recovery_audits','canonical_evidence_hash','text',false),('otp_recovery_audits','created_at','timestamp with time zone',false)
)
SELECT '20261127000000_add_otp_recovery_proof_foundation_columns' AS migration_name,
       e.table_name,e.column_name,
       (c.column_name IS NOT NULL) AS exists,
       (c.data_type=e.data_type) AS data_type_matches,
       (c.column_name IS NOT NULL AND (c.is_nullable='YES')=e.should_be_nullable) AS nullability_matches
FROM expected e LEFT JOIN information_schema.columns c
 ON c.table_schema='public' AND c.table_name=e.table_name AND c.column_name=e.column_name
ORDER BY e.table_name,e.column_name;

-- 18. OTP amendment data guards: exact unique-index key predicates; NULL key components are excluded by PostgreSQL unique semantics.
SELECT '20261127020000_add_otp_provider_message_uniqueness' AS migration_name,
       count(*)::bigint AS duplicate_nonnull_provider_account_message_groups,
       CASE WHEN count(*)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status
FROM (SELECT provider_account_id,provider_message_id FROM public.otp_send_attempts
      WHERE provider_account_id IS NOT NULL AND provider_message_id IS NOT NULL
      GROUP BY provider_account_id,provider_message_id HAVING count(*)>1) d;
SELECT '20261127030000_add_otp_correlation_token' AS migration_name,
       count(*) FILTER (WHERE correlation_token IS NOT NULL AND correlation_token !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')::bigint AS invalid_nonnull_tokens,
       (SELECT count(*)::bigint FROM (SELECT correlation_token FROM public.otp_send_attempts WHERE correlation_token IS NOT NULL GROUP BY correlation_token HAVING count(*)>1) d) AS duplicate_nonnull_tokens,
       CASE WHEN count(*) FILTER (WHERE correlation_token IS NOT NULL AND correlation_token !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')=0 AND (SELECT count(*) FROM (SELECT correlation_token FROM public.otp_send_attempts WHERE correlation_token IS NOT NULL GROUP BY correlation_token HAVING count(*)>1) d)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status
FROM public.otp_send_attempts;
SELECT '20261127010000_add_otp_send_fencing' AS migration_name,
       count(*) FILTER (WHERE fencing_generation IS NULL OR fencing_generation<1)::bigint AS invalid_existing_fencing_rows,
       CASE WHEN count(*) FILTER (WHERE fencing_generation IS NULL OR fencing_generation<1)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status
FROM public.otp_send_attempts;

-- OTP runtime privilege visibility only. Roles/tables absent yield false, not errors.
WITH expected(role_name, group_role, target_table, required_privilege) AS (VALUES
 ('jeasr_otp_proof_ingest_login','jeasr_otp_proof_ingestor','otp_send_attempts','SELECT'),
 ('jeasr_otp_proof_ingest_login','jeasr_otp_proof_ingestor','otp_send_attempts','UPDATE'),
 ('jeasr_otp_proof_ingest_login','jeasr_otp_proof_ingestor','otp_recovery_proofs','INSERT'),
 ('jeasr_otp_recovery_exec_login','jeasr_otp_recovery_operator','otp_send_attempts','SELECT'),
 ('jeasr_otp_recovery_exec_login','jeasr_otp_recovery_operator','otp_send_attempts','UPDATE'),
 ('jeasr_otp_recovery_exec_login','jeasr_otp_recovery_operator','otp_recovery_proofs','SELECT'),
 ('jeasr_otp_recovery_exec_login','jeasr_otp_recovery_operator','otp_recovery_proofs','UPDATE'),
 ('jeasr_otp_recovery_exec_login','jeasr_otp_recovery_operator','otp_recovery_audits','INSERT')
)
SELECT '20261127000000_otp_runtime_privileges' AS migration_name,
       e.role_name,e.group_role,e.target_table,e.required_privilege,
       (r.oid IS NOT NULL) AS login_role_exists,
       CASE WHEN r.oid IS NOT NULL AND g.oid IS NOT NULL THEN pg_has_role(r.rolname,g.rolname,'MEMBER') ELSE false END AS group_membership,
       CASE WHEN r.oid IS NOT NULL AND to_regclass('public.'||e.target_table) IS NOT NULL
            THEN has_table_privilege(r.rolname,'public.'||e.target_table,e.required_privilege) ELSE false END AS effective_privilege,
       CASE WHEN r.oid IS NOT NULL THEN has_schema_privilege(r.rolname,'public','USAGE') ELSE false END AS public_schema_usage
FROM expected e
LEFT JOIN pg_roles r ON r.rolname=e.role_name
LEFT JOIN pg_roles g ON g.rolname=e.group_role
ORDER BY e.role_name,e.target_table,e.required_privilege;

-- 19. F-12 inspection only: schema, roles, tables, function, and prerequisite OTP columns.
-- No F-12 SQL is executed and no ownership/grant is changed by this file.
SELECT '20261127100000_add_resend_webhook_f12_foundation' AS migration_name,
       EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='jeasr_resend_webhook') AS schema_exists,
       EXISTS (SELECT 1 FROM pg_roles WHERE rolname='jeasr_resend_webhook_ingestor') AS owner_role_exists,
       EXISTS (SELECT 1 FROM pg_roles WHERE rolname='jeasr_resend_webhook_login') AS login_role_exists,
       EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='jeasr_resend_webhook' AND c.relname='resend_webhook_inbox') AS inbox_exists,
       EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='jeasr_resend_webhook' AND c.relname='resend_webhook_audit') AS audit_exists,
       EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='jeasr_resend_webhook' AND p.proname='process_resend_signed_event' AND p.prosecdef) AS definer_function_exists,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='otp_send_attempts' AND column_name='fencing_generation') AS fencing_column_exists,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='otp_send_attempts' AND column_name='correlation_token') AS correlation_column_exists;
SELECT '20261127100000_f12_ownership_and_privilege_inspection' AS migration_name,
       EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='jeasr_resend_webhook' AND c.relname='resend_webhook_inbox' AND r.rolname='jeasr_resend_webhook_ingestor') AS inbox_owned_by_expected_role,
       EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='jeasr_resend_webhook' AND c.relname='resend_webhook_audit' AND r.rolname='jeasr_resend_webhook_ingestor') AS audit_owned_by_expected_role,
       CASE WHEN EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jeasr_resend_webhook_login') AND to_regnamespace('jeasr_resend_webhook') IS NOT NULL THEN has_schema_privilege('jeasr_resend_webhook_login','jeasr_resend_webhook','USAGE') ELSE false END AS login_has_schema_usage;

-- 20. Migration 20261202000000 exact lower(email) predicate, no trim in index expression.
SELECT '20261202000000_add_institution_audit_log' AS migration_name,
       count(*)::bigint AS duplicate_lowercase_nonnull_organization_email_groups,
       coalesce(sum(n-1),0)::bigint AS excess_rows,
       CASE WHEN count(*)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status
FROM (SELECT lower("organizationEmail") AS normalized_key,count(*) AS n
      FROM public.institutions WHERE "organizationEmail" IS NOT NULL
      GROUP BY lower("organizationEmail") HAVING count(*)>1) d;

-- 21. Migration 20261203000000 unique key exact NULL behavior.
WITH required_columns(table_name,column_name) AS (VALUES ('faculty_join_requests','institutionId'),('faculty_join_requests','idempotencyKey'))
SELECT '20261203000000_add_faculty_request_idempotency' AS migration_name,
       NOT EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) AS required_columns_present,
       count(*)::bigint AS duplicate_nonnull_institution_idempotency_groups,
       CASE WHEN EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) THEN 'UNVERIFIED_MISSING_OBJECT'
            WHEN count(*)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status
FROM (SELECT to_jsonb(r)->>'institutionId' AS institution_id,
             to_jsonb(r)->>'idempotencyKey' AS idempotency_key,count(*) AS n
      FROM public.faculty_join_requests r
      WHERE to_jsonb(r)->>'institutionId' IS NOT NULL AND to_jsonb(r)->>'idempotencyKey' IS NOT NULL
      GROUP BY to_jsonb(r)->>'institutionId',to_jsonb(r)->>'idempotencyKey' HAVING count(*)>1) d;

-- 22. Migration 20261203010000 enum/table/FK conflict and orphan checks.
SELECT '20261203010000_add_faculty_notification_outbox' AS migration_name,
       EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typname='FacultyNotificationEvent' AND t.typtype='e') AS event_enum_exists,
       EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typname='NotificationOutboxStatus' AND t.typtype='e') AS status_enum_exists,
       EXISTS (SELECT 1 FROM pg_class c WHERE c.relname='notification_outbox' AND c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p')) AS table_exists,
       EXISTS (SELECT 1 FROM pg_constraint WHERE conname='notification_outbox_institutionId_fkey' AND connamespace='public'::regnamespace) AS institution_fk_exists,
       EXISTS (SELECT 1 FROM pg_constraint WHERE conname='notification_outbox_targetAccountId_fkey' AND connamespace='public'::regnamespace) AS account_fk_exists;
WITH required_columns(table_name,column_name) AS (VALUES ('notification_outbox','institutionId'),('notification_outbox','idempotencyKey'))
SELECT '20261203010000_add_faculty_notification_outbox_unique_preflight' AS migration_name,
       NOT EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) AS required_columns_present,
       count(*)::bigint AS duplicate_nonnull_institution_idempotency_groups,
       CASE WHEN EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) THEN 'UNVERIFIED_MISSING_OBJECT'
            WHEN count(*)=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status
FROM (SELECT to_jsonb(x)->>'institutionId',to_jsonb(x)->>'idempotencyKey' FROM public.notification_outbox x
      WHERE to_jsonb(x)->>'institutionId' IS NOT NULL AND to_jsonb(x)->>'idempotencyKey' IS NOT NULL
      GROUP BY 1,2 HAVING count(*)>1) q;
WITH required_columns(table_name,column_name) AS (VALUES
 ('notification_outbox','institutionId'),('notification_outbox','targetAccountId'),('institutions','id'),('users','id')
)
SELECT '20261203010000_add_faculty_notification_outbox_fk_preflight' AS migration_name,
       NOT EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) AS required_columns_present,
       (SELECT count(*)::bigint FROM public.notification_outbox x WHERE to_jsonb(x)->>'institutionId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institutionId')) AS institution_orphans,
       (SELECT count(*)::bigint FROM public.notification_outbox x WHERE to_jsonb(x)->>'targetAccountId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'targetAccountId')) AS account_orphans,
       CASE WHEN EXISTS (SELECT 1 FROM required_columns r LEFT JOIN information_schema.columns c ON c.table_schema='public' AND c.table_name=r.table_name AND c.column_name=r.column_name WHERE c.column_name IS NULL) THEN 'UNVERIFIED_MISSING_OBJECT'
            WHEN (SELECT count(*) FROM public.notification_outbox x WHERE to_jsonb(x)->>'institutionId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.institutions p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'institutionId'))+(SELECT count(*) FROM public.notification_outbox x WHERE to_jsonb(x)->>'targetAccountId' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users p WHERE to_jsonb(p)->>'id'=to_jsonb(x)->>'targetAccountId'))=0 THEN 'VERIFIED_ZERO' ELSE 'VERIFIED_NONZERO' END AS result_status;

-- 23. Broad index/constraint inventory for expected same-name conflicts.
-- Definition strings and row contents are intentionally not returned.
SELECT '20261208000000_catalog_validity_summary' AS check_name,
       (SELECT count(*)::bigint FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT i.indisvalid) AS invalid_public_indexes,
       (SELECT count(*)::bigint FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT con.convalidated) AS unvalidated_public_constraints,
       (SELECT count(*)::bigint FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','jeasr_resend_webhook') AND NOT t.tgisinternal AND t.tgenabled='D') AS disabled_relevant_triggers;
