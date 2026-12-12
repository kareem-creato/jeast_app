CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE knowledge_documents
  ADD COLUMN IF NOT EXISTS department_id TEXT,
  ADD COLUMN IF NOT EXISTS academic_level_id TEXT,
  ADD COLUMN IF NOT EXISTS course_id TEXT;

ALTER TABLE document_chunks
  ADD COLUMN IF NOT EXISTS normalized_content TEXT NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION normalize_arabic_search(input_text TEXT)
RETURNS TEXT LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
  SELECT btrim(regexp_replace(
    translate(
      replace(replace(replace(replace(replace(replace(replace(replace(
        regexp_replace(lower(normalize(coalesce(input_text, ''), NFKC)), U&'[\064B-\065F\0670\0640]', '', 'g'),
        'أ', 'ا'), 'إ', 'ا'), 'آ', 'ا'), 'ٱ', 'ا'), 'ؤ', 'و'), 'ئ', 'ي'), 'ى', 'ي'), 'ة', 'ه'),
      '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'
    ),
    U&'[^[:alnum:]\0600-\06FF]+', ' ', 'g'
  ));
$$;

CREATE OR REPLACE FUNCTION document_chunks_normalize_search_content()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.normalized_content := normalize_arabic_search(NEW.content);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS document_chunks_normalize_search_content_trigger ON document_chunks;
CREATE TRIGGER document_chunks_normalize_search_content_trigger
BEFORE INSERT OR UPDATE OF content ON document_chunks
FOR EACH ROW EXECUTE FUNCTION document_chunks_normalize_search_content();

UPDATE document_chunks
SET normalized_content = normalize_arabic_search(content)
WHERE normalized_content = '' OR normalized_content IS DISTINCT FROM normalize_arabic_search(content);

CREATE INDEX IF NOT EXISTS knowledge_documents_institution_department_level_idx
  ON knowledge_documents ("institutionId", department_id, academic_level_id);
CREATE INDEX IF NOT EXISTS knowledge_documents_institution_course_idx
  ON knowledge_documents ("institutionId", course_id);
CREATE INDEX IF NOT EXISTS document_chunks_normalized_content_trgm_idx
  ON document_chunks USING GIN (normalized_content gin_trgm_ops);
