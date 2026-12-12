import {
  ForbiddenException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { AiAssistantService } from './ai-assistant.service';
import {
  callOmniRouteChatCompletion,
  getOmniRouteModel,
} from '../../core/ai/omniroute.client';

jest.mock('../../core/ai/omniroute.client', () => ({
  callOmniRouteChatCompletion: jest.fn(),
  getOmniRouteModel: jest.fn(),
}));

describe('AiAssistantService privacy and selected PDF sources', () => {
  const user = {
    userId: 'student-1',
    institutionId: 'institution-1',
    role: 'STUDENT',
  };
  const source = {
    chunkId: 'chunk-1',
    documentId: 'document-1',
    documentTitle: 'Student Handbook',
    fileName: 'handbook.pdf',
    fileType: 'PDF',
    chunkIndex: 0,
    pageNumber: 1,
    content: 'The library closes at 8 PM on weekdays.',
    similarityScore: 100,
  };
  const prisma = {
    chatSession: {
      findFirst: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
    },
    chatMessage: { create: jest.fn(), createMany: jest.fn(), count: jest.fn() },
    $transaction: jest.fn(),
  };
  const knowledgeBase = {
    searchSemantic: jest.fn(),
    getChunkSource: jest.fn(),
  };
  const quotaService = {
    reserve: jest.fn(),
    settle: jest.fn(),
    fail: jest.fn(),
  };
  let service: AiAssistantService;

  beforeEach(() => {
    jest.clearAllMocks();
    (getOmniRouteModel as jest.Mock).mockReturnValue('test/assistant-model');
    (callOmniRouteChatCompletion as jest.Mock).mockResolvedValue(
      'The library closes at 8 PM.',
    );
    prisma.chatSession.findFirst.mockResolvedValue(null);
    prisma.chatSession.create.mockResolvedValue({ id: 'session-1' });
    prisma.chatSession.findMany.mockResolvedValue([]);
    prisma.chatMessage.createMany.mockResolvedValue({ count: 2 });
    prisma.chatMessage.create.mockResolvedValue({});
    prisma.chatMessage.count.mockResolvedValue(0);
    quotaService.reserve.mockResolvedValue('usage-1');
    quotaService.settle.mockResolvedValue(undefined);
    quotaService.fail.mockResolvedValue(undefined);
    prisma.$transaction.mockImplementation(
      async (callback: (tx: any) => unknown) =>
        callback({
          $queryRaw: jest
            .fn()
            .mockResolvedValue([{ pg_advisory_xact_lock: null }]),
          chatMessage: prisma.chatMessage,
          chatSession: prisma.chatSession,
        }),
    );
    knowledgeBase.searchSemantic.mockResolvedValue({ results: [] });
    knowledgeBase.getChunkSource.mockResolvedValue(source);
    service = new AiAssistantService(
      prisma as any,
      knowledgeBase as any,
      quotaService as any,
    );
  });

  it('answers from a validated selected source even when lexical retrieval finds no additional chunks', async () => {
    const result = await service.askQuestion(
      {
        question: 'When does the library close?',
        sourceChunkId: source.chunkId,
      },
      user,
    );

    expect(knowledgeBase.getChunkSource).toHaveBeenCalledWith(
      source.chunkId,
      user,
    );
    expect(callOmniRouteChatCompletion).toHaveBeenCalledTimes(1);
    expect(result.answer).toContain('The library closes at 8 PM.');
    expect(result.modelCombo).toBe('test/assistant-model');
    expect(result.citations).toHaveLength(1);
    expect(prisma.chatMessage.create).toHaveBeenCalledTimes(2);
    expect(prisma.chatMessage.create).toHaveBeenNthCalledWith(1, {
      data: expect.objectContaining({
        role: 'user',
        institutionId: user.institutionId,
      }),
    });
    expect(prisma.chatMessage.create).toHaveBeenNthCalledWith(2, {
      data: expect.objectContaining({
        role: 'assistant',
        institutionId: user.institutionId,
      }),
    });
  });

  it('rejects a session not owned by the current user before retrieval or AI calls', async () => {
    await expect(
      service.askQuestion(
        {
          question: 'What is in the handbook?',
          sessionId: 'another-student-session',
        },
        user,
      ),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.chatSession.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'another-student-session',
        userId: user.userId,
        institutionId: user.institutionId,
      },
      select: { id: true },
    });
    expect(knowledgeBase.searchSemantic).not.toHaveBeenCalled();
    expect(callOmniRouteChatCompletion).not.toHaveBeenCalled();
    expect(prisma.chatMessage.createMany).not.toHaveBeenCalled();
  });

  it('scopes session history to the authenticated student and institution', async () => {
    await service.getSessions(user);

    expect(prisma.chatSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: user.userId, institutionId: user.institutionId },
      }),
    );
  });

  it('does not substitute a demo identity when authenticated identity is missing', async () => {
    await expect(service.getSessions({ role: 'STUDENT' })).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.chatSession.findMany).not.toHaveBeenCalled();
  });

  it('enforces the database quota before contacting the model', async () => {
    quotaService.reserve.mockRejectedValue({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    await expect(
      service.askQuestion(
        {
          question: 'When does the library close?',
          sourceChunkId: source.chunkId,
        },
        user,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    expect(quotaService.reserve).toHaveBeenCalledWith(
      user.institutionId,
      user.userId,
      user.role,
      'test/assistant-model',
    );
    expect(prisma.chatMessage.create).not.toHaveBeenCalled();
    expect(callOmniRouteChatCompletion).not.toHaveBeenCalled();
  });
});
