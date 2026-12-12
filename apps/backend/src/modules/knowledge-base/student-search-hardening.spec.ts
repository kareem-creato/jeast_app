import { KnowledgeBaseService } from './knowledge-base.service';

describe('student search rate limiting ownership', () => {
  function createPrismaMock() {
    return {
      user: {
        findFirst: jest.fn().mockResolvedValue({
          departmentId: 'department-1',
          academicLevelId: 'level-1',
          enrollments: [{ courseId: 'course-1' }],
        }),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
  }

  const user = {
    institutionId: 'institution-1',
    userId: 'student-1',
    role: 'STUDENT',
  };

  it('does not expose a service-level per-process search limiter', async () => {
    const prisma = createPrismaMock();
    const service = new KnowledgeBaseService(prisma as any);

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await expect(
        service.searchStudentDocuments({ query: 'رياضيات' }, user),
      ).resolves.toEqual({ page: 1, pageSize: 10, results: [] });
    }

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(10);
  });

  it('pins the document institution in the raw student-search SQL', async () => {
    const prisma = createPrismaMock();
    const service = new KnowledgeBaseService(prisma as any);

    await service.searchStudentDocuments({ query: 'رياضيات' }, user);

    const call = prisma.$queryRaw.mock.calls[0] as any[];
    const sql = call[0].join('?');
    expect(sql).toContain('ch."institutionId" = ?');
    expect(sql).toContain('d."institutionId" = ?');
    expect(sql).toContain('LEFT JOIN courses c');
    const institutionParameters = call
      .slice(1)
      .filter((value) => value === user.institutionId);
    expect(institutionParameters.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps the student search service signature free of a client ip limiter parameter', () => {
    expect(KnowledgeBaseService.prototype.searchStudentDocuments.length).toBe(2);
  });
});
