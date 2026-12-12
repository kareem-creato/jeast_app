import { BadRequestException, NotFoundException } from '@nestjs/common';
import { performance } from 'node:perf_hooks';
import { KnowledgeBaseService } from './knowledge-base.service';

describe('KnowledgeBaseService', () => {
  const institutionUser = {
    userId: 'admin-1',
    institutionId: 'institution-1',
    role: 'ADMIN',
  };
  const pdfText =
    'The academic handbook explains attendance rules, course registration, examinations, and student services in detail.';
  const pdfBuffer = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Length 100 >>\nstream\nBT\n(${pdfText}) Tj\nET\nendstream\nendobj\n%%EOF`,
    'latin1',
  );
  const paddedPdf = (sizeBytes: number, text = pdfText) => {
    const prefix = Buffer.from(
      `%PDF-1.4\n1 0 obj\n<< /Length 120 >>\nstream\nBT\n(${text}) Tj\nET\nendstream\nendobj\n%%EOF\n`,
      'latin1',
    );
    if (prefix.length >= sizeBytes)
      throw new Error('Fixture text is too large for the requested PDF size.');
    return Buffer.concat([
      prefix,
      Buffer.alloc(sizeBytes - prefix.length, 0x20),
    ]);
  };
  const prisma = {
    $transaction: jest.fn(),
    knowledgeDocument: { findMany: jest.fn() },
    documentChunk: { findMany: jest.fn(), findFirst: jest.fn() },
  };
  const createDocument = jest.fn();
  const createChunks = jest.fn();
  let service: KnowledgeBaseService;

  beforeEach(() => {
    jest.clearAllMocks();
    createDocument.mockResolvedValue({ id: 'document-1', title: 'Handbook' });
    createChunks.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockImplementation(
      async (callback: (tx: any) => unknown) =>
        callback({
          knowledgeDocument: { create: createDocument },
          documentChunk: { createMany: createChunks },
        }),
    );
    service = new KnowledgeBaseService(prisma as any);
  });

  it('extracts text, stores the original PDF bytes, and indexes text chunks in one transaction', async () => {
    const result = await service.uploadPdf(
      {
        originalname: 'handbook.pdf',
        mimetype: 'application/pdf',
        size: pdfBuffer.length,
        buffer: pdfBuffer,
      } as Express.Multer.File,
      'Handbook',
      institutionUser,
    );

    expect(result).toEqual({
      success: true,
      documentId: 'document-1',
      title: 'Handbook',
      totalChunksCount: 1,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(createDocument).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fileData: pdfBuffer,
        fileSize: pdfBuffer.length,
        institutionId: institutionUser.institutionId,
      }),
    });
    expect(createChunks).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          content: expect.stringContaining('attendance rules'),
          institutionId: institutionUser.institutionId,
        }),
      ],
    });
  });

  it('normalizes Arabic diacritics, hamza forms, ta marbuta and Arabic digits for search', () => {
    expect((service as any).normalizeArabic('أَحْكامٌ، ة ١٢٣')).toBe(
      'احكام ه 123',
    );
    const match = (service as any).makeSearchMatch(
      'تشرح أَحْكام اللائحة الدراسية.',
      'احكام',
      4,
      'chunk-id',
      0.82,
    );
    expect(match.page).toBe(4);
    expect(
      match.excerpt.slice(match.highlights[0].start, match.highlights[0].end),
    ).toBe('أَحْكام');
    expect(match.score).toBe(0.82);
  });

  it('rejects short student queries before database access', async () => {
    await expect(
      service.searchStudentDocuments(
        { query: 'اب' },
        { ...institutionUser, role: 'STUDENT' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects content that only claims to be a PDF', async () => {
    await expect(
      service.uploadPdf(
        {
          originalname: 'fake.pdf',
          mimetype: 'application/pdf',
          size: 36,
          buffer: Buffer.from('<html>not a PDF document</html>'),
        } as Express.Multer.File,
        'Fake',
        institutionUser,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a non-PDF MIME type', async () => {
    await expect(
      service.uploadPdf(
        {
          originalname: 'handbook.pdf',
          mimetype: 'image/png',
          size: pdfBuffer.length,
          buffer: pdfBuffer,
        } as Express.Multer.File,
        'Wrong type',
        institutionUser,
      ),
    ).rejects.toThrow('PDF فقط');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('accepts and measures a 35 MiB text PDF', async () => {
    const buffer = paddedPdf(35 * 1024 * 1024);
    const rssBeforeBytes = process.memoryUsage().rss;
    const peakBeforeKiB = process.resourceUsage().maxRSS;
    const startedAt = performance.now();
    const result = await service.uploadPdf(
      {
        originalname: '35-mib.pdf',
        mimetype: 'application/pdf',
        size: buffer.length,
        buffer,
      } as Express.Multer.File,
      '35 MiB fixture',
      institutionUser,
    );
    const elapsedMs = performance.now() - startedAt;
    const peakAfterKiB = process.resourceUsage().maxRSS;
    const rssAfterBytes = process.memoryUsage().rss;
    expect(result.success).toBe(true);
    console.info(
      `PDF_BENCHMARK sizeMiB=35 elapsedMs=${elapsedMs.toFixed(3)} rssBeforeBytes=${rssBeforeBytes} rssAfterBytes=${rssAfterBytes} rssDeltaBytes=${rssAfterBytes - rssBeforeBytes} peakRssBeforeKiB=${peakBeforeKiB} peakRssAfterKiB=${peakAfterKiB} peakIncreaseKiB=${peakAfterKiB - peakBeforeKiB}`,
    );
  });

  it('measures extraction on a 50 MiB PDF', async () => {
    const buffer = paddedPdf(50 * 1024 * 1024);
    const rssBeforeBytes = process.memoryUsage().rss;
    const peakBeforeKiB = process.resourceUsage().maxRSS;
    const startedAt = performance.now();
    const extractedText = (service as any).extractPdfText(buffer) as string;
    const elapsedMs = performance.now() - startedAt;
    const peakAfterKiB = process.resourceUsage().maxRSS;
    const rssAfterBytes = process.memoryUsage().rss;
    expect(extractedText).toContain('attendance rules');
    console.info(
      `PDF_BENCHMARK sizeMiB=50 elapsedMs=${elapsedMs.toFixed(3)} rssBeforeBytes=${rssBeforeBytes} rssAfterBytes=${rssAfterBytes} rssDeltaBytes=${rssAfterBytes - rssBeforeBytes} peakRssBeforeKiB=${peakBeforeKiB} peakRssAfterKiB=${peakAfterKiB} peakIncreaseKiB=${peakAfterKiB - peakBeforeKiB}`,
    );
  });

  it('rejects a PDF above the configured upload size with a clear message', async () => {
    const previous = process.env.MAX_UPLOAD_MB;
    process.env.MAX_UPLOAD_MB = '1';
    try {
      const buffer = paddedPdf(1024 * 1024 + 1);
      await expect(
        service.uploadPdf(
          {
            originalname: 'oversized.pdf',
            mimetype: 'application/pdf',
            size: buffer.length,
            buffer,
          } as Express.Multer.File,
          'Oversized',
          institutionUser,
        ),
      ).rejects.toThrow('1 MB');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.MAX_UPLOAD_MB;
      else process.env.MAX_UPLOAD_MB = previous;
    }
  });

  it('rejects extracted text over its separate configured limit', async () => {
    const previous = process.env.MAX_EXTRACTED_CHARS;
    process.env.MAX_EXTRACTED_CHARS = '100';
    try {
      const longText = 'x'.repeat(101);
      const buffer = Buffer.from(
        `%PDF-1.4\n<< /Length 140 >>\nstream\nBT\n(${longText}) Tj\nET\nendstream\n%%EOF`,
        'latin1',
      );
      await expect(
        service.uploadPdf(
          {
            originalname: 'long-text.pdf',
            mimetype: 'application/pdf',
            size: buffer.length,
            buffer,
          } as Express.Multer.File,
          'Long text',
          institutionUser,
        ),
      ).rejects.toThrow('100');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.MAX_EXTRACTED_CHARS;
      else process.env.MAX_EXTRACTED_CHARS = previous;
    }
  });

  it('rejects content that exceeds the configured chunk count', async () => {
    const previous = process.env.MAX_CHUNKS;
    process.env.MAX_CHUNKS = '1';
    try {
      const longText = 'attendance '.repeat(200);
      const buffer = Buffer.from(
        `%PDF-1.4\n<< /Length 2500 >>\nstream\nBT\n(${longText}) Tj\nET\nendstream\n%%EOF`,
        'latin1',
      );
      await expect(
        service.uploadPdf(
          {
            originalname: 'many-chunks.pdf',
            mimetype: 'application/pdf',
            size: buffer.length,
            buffer,
          } as Express.Multer.File,
          'Many chunks',
          institutionUser,
        ),
      ).rejects.toThrow('1 مقطع');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.MAX_CHUNKS;
      else process.env.MAX_CHUNKS = previous;
    }
  });

  it('rejects an account without an institution before accessing database data', async () => {
    await expect(
      service.getDocuments({ userId: 'orphaned-admin' }),
    ).rejects.toThrow();
    expect(prisma.knowledgeDocument.findMany).not.toHaveBeenCalled();
  });

  it('scopes search and source lookups to the authenticated institution', async () => {
    const chunk = {
      id: 'chunk-1',
      documentId: 'document-1',
      chunkIndex: 0,
      pageNumber: 1,
      content: pdfText,
      document: {
        id: 'document-1',
        title: 'Handbook',
        fileType: 'PDF',
        fileName: 'handbook.pdf',
      },
    };
    prisma.documentChunk.findMany.mockResolvedValue([chunk]);
    prisma.documentChunk.findFirst.mockResolvedValue({
      ...chunk,
      id: 'chunk-1',
    });

    const search = await service.searchSemantic(
      { query: 'attendance rules', topK: 5 },
      institutionUser,
    );
    expect(search.resultsCount).toBe(1);
    expect(prisma.documentChunk.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          institutionId: institutionUser.institutionId,
          document: { institutionId: institutionUser.institutionId },
        },
      }),
    );

    await service.getChunkSource('chunk-1', institutionUser);
    expect(prisma.documentChunk.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'chunk-1',
          institutionId: institutionUser.institutionId,
          document: { institutionId: institutionUser.institutionId },
        }),
      }),
    );
  });

  it('rejects a PDF source id that is outside the current institution', async () => {
    prisma.documentChunk.findFirst.mockResolvedValue(null);
    await expect(
      service.getChunkSource('foreign-chunk', institutionUser),
    ).rejects.toThrow(NotFoundException);
  });
});
