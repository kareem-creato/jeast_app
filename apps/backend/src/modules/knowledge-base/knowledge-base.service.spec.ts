import { BadRequestException, NotFoundException } from '@nestjs/common';
import { KnowledgeBaseService } from './knowledge-base.service';

describe('KnowledgeBaseService', () => {
  const institutionUser = { userId: 'admin-1', institutionId: 'institution-1', role: 'ADMIN' };
  const pdfText = 'The academic handbook explains attendance rules, course registration, examinations, and student services in detail.';
  const pdfBuffer = Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Length 100 >>\nstream\nBT\n(${pdfText}) Tj\nET\nendstream\nendobj\n%%EOF`,
    'latin1',
  );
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
    prisma.$transaction.mockImplementation(async (callback: (tx: any) => unknown) => callback({
      knowledgeDocument: { create: createDocument },
      documentChunk: { createMany: createChunks },
    }));
    service = new KnowledgeBaseService(prisma as any);
  });

  it('extracts text, stores the original PDF bytes, and indexes text chunks in one transaction', async () => {
    const result = await service.uploadPdf({
      originalname: 'handbook.pdf', mimetype: 'application/pdf', size: pdfBuffer.length, buffer: pdfBuffer,
    } as Express.Multer.File, 'Handbook', institutionUser);

    expect(result).toEqual({ success: true, documentId: 'document-1', title: 'Handbook', totalChunksCount: 1 });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(createDocument).toHaveBeenCalledWith({ data: expect.objectContaining({
      fileData: pdfBuffer,
      fileSize: pdfBuffer.length,
      institutionId: institutionUser.institutionId,
    }) });
    expect(createChunks).toHaveBeenCalledWith({ data: [expect.objectContaining({
      content: expect.stringContaining('attendance rules'),
      institutionId: institutionUser.institutionId,
    })] });
  });

  it('rejects content that only claims to be a PDF', async () => {
    await expect(service.uploadPdf({
      originalname: 'fake.pdf', mimetype: 'application/pdf', size: 36, buffer: Buffer.from('<html>not a PDF document</html>'),
    } as Express.Multer.File, 'Fake', institutionUser)).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an account without an institution before accessing database data', async () => {
    await expect(service.getDocuments({ userId: 'orphaned-admin' })).rejects.toThrow();
    expect(prisma.knowledgeDocument.findMany).not.toHaveBeenCalled();
  });

  it('scopes search and source lookups to the authenticated institution', async () => {
    const chunk = {
      id: 'chunk-1', documentId: 'document-1', chunkIndex: 0, pageNumber: 1,
      content: pdfText,
      document: { id: 'document-1', title: 'Handbook', fileType: 'PDF', fileName: 'handbook.pdf' },
    };
    prisma.documentChunk.findMany.mockResolvedValue([chunk]);
    prisma.documentChunk.findFirst.mockResolvedValue({ ...chunk, id: 'chunk-1' });

    const search = await service.searchSemantic({ query: 'attendance rules', topK: 5 }, institutionUser);
    expect(search.resultsCount).toBe(1);
    expect(prisma.documentChunk.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { institutionId: institutionUser.institutionId, document: { institutionId: institutionUser.institutionId } },
    }));

    await service.getChunkSource('chunk-1', institutionUser);
    expect(prisma.documentChunk.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'chunk-1',
        institutionId: institutionUser.institutionId,
        document: { institutionId: institutionUser.institutionId },
      }),
    }));
  });

  it('rejects a PDF source id that is outside the current institution', async () => {
    prisma.documentChunk.findFirst.mockResolvedValue(null);
    await expect(service.getChunkSource('foreign-chunk', institutionUser)).rejects.toThrow(NotFoundException);
  });
});
