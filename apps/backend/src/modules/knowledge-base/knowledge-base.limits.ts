function positiveInteger(name: string, fallback: number): number {
  const configured = process.env[name];
  if (!configured) return fallback;
  const value = Number(configured);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

export function getKnowledgeBaseLimits() {
  return Object.freeze({
    maxUploadBytes: positiveInteger('MAX_UPLOAD_MB', 75) * 1024 * 1024,
    maxExtractedChars: positiveInteger('MAX_EXTRACTED_CHARS', 5_000_000),
    maxChunks: positiveInteger('MAX_CHUNKS', 10_000),
    dailyAiQuestionsPerInstitution: positiveInteger(
      'AI_DAILY_QUESTION_QUOTA',
      1_000,
    ),
  });
}

export function maxUploadMessage(): string {
  const megabytes = Math.floor(
    getKnowledgeBaseLimits().maxUploadBytes / (1024 * 1024),
  );
  return `حجم الملف يتجاوز الحد الأقصى المسموح (${megabytes} MB)`;
}
