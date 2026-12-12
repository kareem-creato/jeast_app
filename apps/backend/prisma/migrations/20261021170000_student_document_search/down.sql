DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM knowledge_documents
    WHERE department_id IS NOT NULL OR academic_level_id IS NOT NULL OR course_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Rollback blocked: student search scope metadata exists; clear or migrate it before rollback.';
  END IF;
END $$;

DROP INDEX IF EXISTS document_chunks_normalized_content_trgm_idx;
DROP INDEX IF EXISTS knowledge_documents_institution_course_idx;
DROP INDEX IF EXISTS knowledge_documents_institution_department_level_idx;
DROP TRIGGER IF EXISTS document_chunks_normalize_search_content_trigger ON document_chunks;
DROP FUNCTION IF EXISTS document_chunks_normalize_search_content();
DROP FUNCTION IF EXISTS normalize_arabic_search(TEXT);
ALTER TABLE document_chunks DROP COLUMN IF EXISTS normalized_content;
ALTER TABLE knowledge_documents
  DROP COLUMN IF EXISTS course_id,
  DROP COLUMN IF EXISTS academic_level_id,
  DROP COLUMN IF EXISTS department_id;
