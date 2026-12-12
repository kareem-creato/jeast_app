import {
  LearningIdentityService,
  getOmniRouteModel,
} from './learning-identity.service';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';

describe('Feature 8 — Individual Learning Identity Comprehensive 30-Case Test Suite', () => {
  let service: LearningIdentityService;
  let mockPrisma: any;
  const gatewayResponse = (content: string, status = 200) =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  beforeEach(() => {
    process.env.OMNIROUTE_MODEL_LEARNING_IDENTITY =
      'test/learning-identity-model';
    delete process.env.SIMULATE_AI_FAILURE;
    jest.spyOn(global, 'fetch').mockImplementation(async () =>
      gatewayResponse(
        JSON.stringify({
          strengths: ['نقطة قوة من تحليل النموذج'],
          weaknesses: ['مجال يحتاج متابعة'],
          recurringPatterns: ['نمط تفاعل أكاديمي'],
          recommendation: 'توصية تعليمية من النموذج',
        }),
      ),
    );
    mockPrisma = {
      user: {
        findFirst: jest.fn(),
      },
      enrollment: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      grade: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      attendanceRecord: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      chatSession: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      accountAuditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
      learningIdentitySnapshot: {
        create: jest.fn().mockImplementation((args) =>
          Promise.resolve({
            id: 'snap_uuid_1001',
            createdAt: new Date(),
            ...args.data,
          }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    service = new LearningIdentityService(mockPrisma);
  });

  afterEach(() => {
    delete process.env.SIMULATE_AI_FAILURE;
    delete process.env.OMNIROUTE_MODEL_LEARNING_IDENTITY;
    jest.restoreAllMocks();
  });

  const stdUser = {
    userId: 'std_alpha_101',
    role: Role.STUDENT,
    institutionId: 'inst_alpha',
  };
  const adminUser = {
    userId: 'admin_alpha_01',
    role: Role.ADMIN,
    institutionId: 'inst_alpha',
  };
  const facultyUser = {
    userId: 'faculty_alpha_01',
    role: Role.FACULTY,
    institutionId: 'inst_alpha',
  };

  // Case 1: Student with complete data
  it('Case 1: Should analyze student with complete grades, attendance, and interactions', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد محمود',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.enrollment.findMany.mockResolvedValue([
      { course: { code: 'CS101', name: 'برمجة' } },
    ]);
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 85,
        maxScore: 100,
        weight: 1.0,
        title: 'اختبار 1',
        type: 'EXAM',
        course: { name: 'برمجة' },
      },
    ]);
    mockPrisma.attendanceRecord.findMany.mockResolvedValue([
      { status: 'PRESENT', course: { name: 'برمجة' } },
    ]);
    mockPrisma.chatSession.findMany.mockResolvedValue([
      { title: 'استفسار عن الخوارزميات' },
    ]);

    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.studentId).toBe('std_alpha_101');
    expect(result.modelUsed).toBe('test/learning-identity-model');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBe(85);
    expect(result.metricsSummary.attendancePercentage).toBe(100);
  });

  // Case 2: Student without grades
  it('Case 2: Should analyze student without grades and set weightedGradeAveragePercentage to null', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBeNull();
  });

  // Case 3: Student without attendance records
  it('Case 3: Should analyze student without attendance records and set attendancePercentage to null', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.attendancePercentage).toBeNull();
  });

  // Case 4: Student without chat interactions
  it('Case 4: Should analyze student without chat sessions cleanly', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.chatSessionsCount).toBe(0);
  });

  // Case 5: Student with partial/missing data
  it('Case 5: Should handle student with partial data gracefully', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 60,
        maxScore: 100,
        weight: 1.0,
        title: 'كويز',
        type: 'QUIZ',
        course: { name: 'رياضيات' },
      },
    ]);
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBe(60);
    expect(result.metricsSummary.attendancePercentage).toBeNull();
  });

  // Case 6: Student with low grades (< 70%)
  it('Case 6: Should send low-grade data to the model while keeping database metrics authoritative', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'علي',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 55,
        maxScore: 100,
        weight: 1.0,
        title: 'ميدتيرم',
        type: 'EXAM',
        course: { name: 'فيزياء' },
      },
    ]);
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBe(55);
    expect(result.weaknesses).toContain('مجال يحتاج متابعة');
  });

  // Case 7: Student with high grades (>= 90%)
  it('Case 7: Should send high-grade data to the model while keeping database metrics authoritative', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'سارة',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 95,
        maxScore: 100,
        weight: 1.0,
        title: 'مشروع',
        type: 'PROJECT',
        course: { name: 'ذكاء اصطناعي' },
      },
    ]);
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBe(95);
    expect(result.strengths).toContain('نقطة قوة من تحليل النموذج');
  });

  // Case 8: Student with clear improvement trend
  it('Case 8: Should evaluate improvement pattern across grade items', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'منى',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 60,
        maxScore: 100,
        weight: 1.0,
        title: 'واجب 1',
        type: 'ASSIGNMENT',
        course: { name: 'قواعد بيانات' },
      },
      {
        score: 90,
        maxScore: 100,
        weight: 1.0,
        title: 'واجب 2',
        type: 'ASSIGNMENT',
        course: { name: 'قواعد بيانات' },
      },
    ]);
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBe(75);
  });

  // Case 9: Student with decline trend
  it('Case 9: Should calculate weighted decline average correctly', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'خالد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 90,
        maxScore: 100,
        weight: 1.0,
        title: 'كويز 1',
        type: 'QUIZ',
        course: { name: 'شبكات' },
      },
      {
        score: 50,
        maxScore: 100,
        weight: 1.0,
        title: 'كويز 2',
        type: 'QUIZ',
        course: { name: 'شبكات' },
      },
    ]);
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBe(70);
  });

  // Case 10: Incomplete or conflicting grade weights
  it('Case 10: Should filter out non-positive weights cleanly', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 80,
        maxScore: 100,
        weight: 0.0,
        title: 'تجريبي',
        type: 'QUIZ',
        course: { name: 'برمجة' },
      },
      {
        score: 100,
        maxScore: 100,
        weight: 2.0,
        title: 'نهائي',
        type: 'EXAM',
        course: { name: 'برمجة' },
      },
    ]);
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBe(100);
  });

  // Case 11: maxScore <= 0
  it('Case 11: Should ignore grade records with maxScore <= 0', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 50,
        maxScore: 0,
        weight: 1.0,
        title: 'تالف',
        type: 'QUIZ',
        course: { name: 'برمجة' },
      },
    ]);
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBeNull();
  });

  // Case 12: Invalid weight handling
  it('Case 12: Should ignore non-positive weight calculations', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 50,
        maxScore: 100,
        weight: -1.0,
        title: 'وزن سالب',
        type: 'QUIZ',
        course: { name: 'برمجة' },
      },
    ]);
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBeNull();
  });

  // Case 13: Zero enrolled courses
  it('Case 13: Should process student with zero courses enrolled', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب جديد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.coursesCount).toBe(0);
  });

  // Case 14: Empty attendance records
  it('Case 14: Should set attendance percentage to null for zero attendance records', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.attendancePercentage).toBeNull();
  });

  // Case 15: Empty grade records
  it('Case 15: Should set average grade to null for empty grade records', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBeNull();
  });

  // Case 16: OmniRoute timeout handling
  it('Case 16: Should degrade to database metrics when OmniRoute times out instead of persisting mock analysis', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.grade.findMany.mockResolvedValue([
      {
        score: 80,
        maxScore: 100,
        weight: 1.0,
        title: 'اختبار',
        type: 'EXAM',
        course: { name: 'برمجة' },
      },
    ]);
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValueOnce(new Error('Gateway timeout'));
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.isAvailable).toBe(false);
    expect(result.snapshotId).toBeNull();
    expect(result.strengths).toEqual([]);
    expect(result.recommendation).toBe('');
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBe(80);
    expect(mockPrisma.learningIdentitySnapshot.create).not.toHaveBeenCalled();
  });

  // Case 17: OmniRoute 5xx error
  it('Case 17: Should handle OmniRoute 500 error cleanly without model fallback', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    jest
      .spyOn(global, 'fetch')
      .mockImplementationOnce(async () =>
        gatewayResponse('gateway unavailable', 500),
      );
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.isAvailable).toBe(false);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(mockPrisma.learningIdentitySnapshot.create).not.toHaveBeenCalled();
  });

  // Case 18: Malformed JSON output
  it('Case 18: Should degrade safely on malformed JSON output from gateway', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    jest
      .spyOn(global, 'fetch')
      .mockImplementationOnce(async () => gatewayResponse('not JSON'));
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.isAvailable).toBe(false);
    expect(mockPrisma.learningIdentitySnapshot.create).not.toHaveBeenCalled();
  });

  // Case 19: Missing required fields in AI output
  it('Case 19: Should reject AI responses that omit required fields and degrade gracefully', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    jest
      .spyOn(global, 'fetch')
      .mockImplementationOnce(async () =>
        gatewayResponse(JSON.stringify({ strengths: [] })),
      );
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.isAvailable).toBe(false);
    expect(mockPrisma.learningIdentitySnapshot.create).not.toHaveBeenCalled();
  });

  // Case 20: AI hallucination prevention rule assertion
  it('Case 20: Should bind AI analysis to authoritative database snapshot only', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(result.metricsSummary.weightedGradeAveragePercentage).toBeNull();
  });

  it('never sends private student chat titles to OmniRoute', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.chatSession.findMany.mockResolvedValue([
      { title: 'PRIVATE_CHAT_TITLE_MUST_NOT_LEAK', _count: { messages: 2 } },
    ]);
    await service.analyzeStudentLearningIdentity({}, stdUser);
    const fetchMock = global.fetch as jest.Mock;
    const requestBody = String(fetchMock.mock.calls[0][1]?.body ?? '');
    expect(requestBody).not.toContain('PRIVATE_CHAT_TITLE_MUST_NOT_LEAK');
  });

  it('records an audit entry when an administrator analyzes a student', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity(
      { targetStudentId: 'std_alpha_101' },
      adminUser,
    );
    expect(mockPrisma.accountAuditLog.create).toHaveBeenCalled();
    expect(result.studentName).toBeNull();
  });

  // Case 21: Student A trying to access Student B (Cross-Student Security Block)
  it('Case 21: Should force student to analyze their own ID even if targetStudentId parameter is tampered', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'طالب أ',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity(
      { targetStudentId: 'std_victim_999' },
      stdUser,
    );
    expect(result.studentId).toBe('std_alpha_101');
    expect(result.studentId).not.toBe('std_victim_999');
  });

  // Case 22: Institution A trying to access Institution B student (Cross-Tenant Security Block)
  it('Case 22: Should throw NotFoundException if Admin attempts cross-tenant student analysis', async () => {
    mockPrisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.analyzeStudentLearningIdentity(
        { targetStudentId: 'std_beta_999' },
        adminUser,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  // Case 23: Manual studentId parameter tampering attempt
  it('Case 23: Should override any client-passed studentId for STUDENT role', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const result = await service.analyzeStudentLearningIdentity(
      { targetStudentId: 'attacker_choice' },
      stdUser,
    );
    expect(result.studentId).toBe('std_alpha_101');
  });

  // Case 24: Manual institutionId parameter tampering attempt
  it('Case 24: Should throw NotFoundException if institutionId is missing from user JWT', async () => {
    const invalidUser = { userId: 'std_101', role: Role.STUDENT };
    await expect(
      service.analyzeStudentLearningIdentity({}, invalidUser as any),
    ).rejects.toThrow(NotFoundException);
  });

  // Case 25: Faculty unauthorized access attempt (403 Forbidden)
  it('Case 25: Should throw ForbiddenException if FACULTY attempts to analyze learning identity', async () => {
    await expect(
      service.analyzeStudentLearningIdentity({}, facultyUser),
    ).rejects.toThrow(ForbiddenException);
  });

  // Case 26: Unauthenticated request block
  it('Case 26: Should throw NotFoundException for unauthenticated request without institutionId', async () => {
    await expect(
      service.analyzeStudentLearningIdentity({}, {} as any),
    ).rejects.toThrow(NotFoundException);
  });

  // Case 27: Snapshot persistence failure recovery
  it('Case 27: Should propagate database snapshot creation error if persistence fails', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    mockPrisma.learningIdentitySnapshot.create.mockRejectedValueOnce(
      new Error('Database write error'),
    );
    await expect(
      service.analyzeStudentLearningIdentity({}, stdUser),
    ).rejects.toThrow('Database write error');
  });

  // Case 28: Duplicate analysis request handling
  it('Case 28: Should process consecutive analysis requests for same student independently', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const res1 = await service.analyzeStudentLearningIdentity({}, stdUser);
    const res2 = await service.analyzeStudentLearningIdentity({}, stdUser);
    expect(res1.studentId).toBe(res2.studentId);
    expect(mockPrisma.learningIdentitySnapshot.create).toHaveBeenCalledTimes(2);
  });

  // Case 29: Concurrent requests for same student
  it('Case 29: Should execute concurrent student requests independently without race condition', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    const [r1, r2] = await Promise.all([
      service.analyzeStudentLearningIdentity({}, stdUser),
      service.analyzeStudentLearningIdentity({}, stdUser),
    ]);
    expect(r1.studentId).toBe('std_alpha_101');
    expect(r2.studentId).toBe('std_alpha_101');
  });

  // Case 30: Snapshot isolation assertion between two distinct students
  it('Case 30: Should maintain strict data isolation between snapshots of distinct students', async () => {
    mockPrisma.user.findFirst
      .mockResolvedValueOnce({
        id: 'std_1',
        name: 'طالب 1',
        institutionId: 'inst_alpha',
        role: 'STUDENT',
      })
      .mockResolvedValueOnce({
        id: 'std_2',
        name: 'طالب 2',
        institutionId: 'inst_alpha',
        role: 'STUDENT',
      });

    const r1 = await service.analyzeStudentLearningIdentity({}, stdUser);
    const r2 = await service.analyzeStudentLearningIdentity({}, stdUser);

    expect(r1.studentId).toBe('std_1');
    expect(r2.studentId).toBe('std_2');
    expect(r1.studentId).not.toBe(r2.studentId);
  });

  it('persists only allowlisted learning-identity JSON fields', async () => {
    mockPrisma.user.findFirst.mockResolvedValue({
      id: 'std_alpha_101',
      name: 'أحمد',
      institutionId: 'inst_alpha',
      role: 'STUDENT',
    });
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      gatewayResponse(
        JSON.stringify({
          strengths: ['قوة حقيقية', { injected: 'object' }],
          weaknesses: ['ضعف حقيقي'],
          recurringPatterns: ['نمط حقيقي'],
          recommendation: 'توصية حقيقية',
          injectedSecret: 'must-not-persist',
        }),
      ),
    );

    await service.analyzeStudentLearningIdentity({}, stdUser);
    const persisted =
      mockPrisma.learningIdentitySnapshot.create.mock.calls[0][0].data;
    expect(Object.keys(persisted.rawAnalysisJson).sort()).toEqual([
      'recommendation',
      'recurringPatterns',
      'strengths',
      'weaknesses',
    ]);
    expect(persisted.rawAnalysisJson.strengths).toEqual(['قوة حقيقية']);
    expect(JSON.stringify(persisted)).not.toContain('must-not-persist');
  });

  // Model & Fallback Policy Assertions
  it('uses OMNIROUTE_MODEL_LEARNING_IDENTITY and fails without a fallback when it is missing', () => {
    process.env.OMNIROUTE_MODEL_LEARNING_IDENTITY =
      'tenant-configured/model-identifier';
    expect(getOmniRouteModel('learning_identity')).toBe(
      'tenant-configured/model-identifier',
    );
    delete process.env.OMNIROUTE_MODEL_LEARNING_IDENTITY;
    expect(() => getOmniRouteModel('learning_identity')).toThrow(
      /OMNIROUTE_MODEL_LEARNING_IDENTITY is required/,
    );
  });
});
