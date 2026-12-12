import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient, Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { KnowledgeBaseService } from '../knowledge-base/knowledge-base.service';

jest.setTimeout(30_000);
const databaseUrl = process.env.TEST_DATABASE_URL;
const enabled = databaseUrl ? describe : describe.skip;
if (databaseUrl) {
  const url = new URL(databaseUrl);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.pathname !== '/jeasr_test'
  ) {
    throw new Error('TEST_DATABASE_URL must target local jeasr_test only.');
  }
}

enabled('AI quota HTTP and PostgreSQL integration', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jwt: JwtService;
  let suffix: string;
  let institutionA: any;
  let institutionB: any;
  let adminA: any;
  let studentA: any;
  let facultyA: any;
  let adminB: any;
  let tokens: Record<string, string>;
  const policy = {
    studentDailyQuota: 2,
    facultyDailyQuota: 1,
    schoolDaysPerYear: 200,
    expectedUsagePercent: 50,
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.JWT_SECRET =
      'jeasr-test-only-ai-quota-jwt-secret-never-use-outside-tests';
    process.env.OMNIROUTE_MODEL_ASSISTANT = 'test/mock-assistant';
    process.env.AI_INPUT_TOKEN_PRICE_USD_PER_MILLION = '0.1';
    process.env.AI_OUTPUT_TOKEN_PRICE_USD_PER_MILLION = '0.4';
    process.env.AI_AVG_INPUT_TOKENS_PER_QUESTION = '2000';
    process.env.AI_AVG_OUTPUT_TOKENS_PER_QUESTION = '1000';
    const { AppModule } = jest.requireActual('../../app.module');
    const kbMock = {
      searchSemantic: jest.fn().mockResolvedValue({
        results: [
          {
            chunkId: 'test-chunk',
            documentId: 'test-document',
            documentTitle: 'Test source',
            fileName: 'source.pdf',
            chunkIndex: 0,
            pageNumber: 1,
            content: 'Trusted test source.',
            similarityScore: 99,
          },
        ],
      }),
      getChunkSource: jest.fn(),
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KnowledgeBaseService)
      .useValue(kbMock)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    jwt = app.get(JwtService);
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl! } } });
    suffix = randomUUID().replace(/-/g, '');
    const [a, b] = await Promise.all([
      prisma.institution.create({
        data: {
          name: 'AI quota A',
          slug: `aiquota-a-${suffix}`,
          code: `AQ-A-${suffix.slice(0, 8)}`,
        },
      }),
      prisma.institution.create({
        data: {
          name: 'AI quota B',
          slug: `aiquota-b-${suffix}`,
          code: `AQ-B-${suffix.slice(0, 8)}`,
        },
      }),
    ]);
    institutionA = a;
    institutionB = b;
    const passwordHash = await bcrypt.hash('AiQuotaFixturePassword123!', 4);
    const makeUser = (role: Role, institutionId: string) =>
      prisma.user.create({
        data: {
          email: `${role.toLowerCase()}-${institutionId}-${suffix}@example.test`,
          username: `${role.toLowerCase()}-${suffix}`,
          passwordHash,
          name: `${role} fixture`,
          role,
          status: UserStatus.ACTIVE,
          institutionId,
        },
      });
    [adminA, studentA, facultyA, adminB] = await Promise.all([
      makeUser(Role.ADMIN, a.id),
      makeUser(Role.STUDENT, a.id),
      makeUser(Role.FACULTY, a.id),
      makeUser(Role.ADMIN, b.id),
    ]);
    const sign = (user: any) =>
      jwt.sign({
        sub: user.id,
        email: user.email,
        role: user.role,
        institutionId: user.institutionId,
        institutionSlug: user.institutionId === a.id ? a.slug : b.slug,
        tokenVersion: user.tokenVersion,
        mustChangePassword: false,
      });
    tokens = {
      adminA: sign(adminA),
      studentA: sign(studentA),
      facultyA: sign(facultyA),
      adminB: sign(adminB),
    };
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        usage: { prompt_tokens: 10, completion_tokens: 7 },
        choices: [{ message: { content: 'Mocked answer.' } }],
      }),
    }) as any;
  });

  afterAll(async () => {
    if (global.fetch && jest.isMockFunction(global.fetch))
      jest.restoreAllMocks();
    if (prisma && institutionA && institutionB) {
      const ids = [institutionA.id, institutionB.id];
      await prisma.aiQuotaPolicyHistory.deleteMany({
        where: { institutionId: { in: ids } },
      });
      await prisma.aiUsageRecord.deleteMany({
        where: { institutionId: { in: ids } },
      });
      await prisma.aiQuotaPolicy.deleteMany({
        where: { institutionId: { in: ids } },
      });
      await prisma.user.deleteMany({ where: { institutionId: { in: ids } } });
      await prisma.institution.deleteMany({ where: { id: { in: ids } } });
      await prisma.$disconnect();
    }
    if (app) await app.close();
  });

  it('previews actual tenant user counts and commits a new audited version', async () => {
    const preview = await request(app.getHttpServer())
      .post('/institution-admin/ai-quota/preview')
      .set('Authorization', `Bearer ${tokens.adminA}`)
      .send(policy)
      .expect(201);
    expect(preview.body.users).toEqual({ students: 1, faculty: 1 });
    expect(preview.body.expectedMonthlyCostUsd).toBeGreaterThan(0);
    expect(preview.body.expectedAnnualCostUsd).toBeGreaterThan(
      preview.body.expectedMonthlyCostUsd,
    );
    expect(preview.body.maximumAnnualCostUsd).toBeGreaterThan(
      preview.body.expectedAnnualCostUsd,
    );
    expect(preview.body.expectedStudentAnnualCostUsd).toBeGreaterThan(0);
    expect(
      await prisma.aiQuotaPolicy.count({
        where: { institutionId: institutionA.id },
      }),
    ).toBe(0);
    const saved = await request(app.getHttpServer())
      .post('/institution-admin/ai-quota/policies')
      .set('Authorization', `Bearer ${tokens.adminA}`)
      .send(policy)
      .expect(201);
    expect(saved.body.version).toBe(1);
    expect(saved.body.approvedBy).toBe(adminA.id);
    expect(
      await prisma.aiQuotaPolicyHistory.count({
        where: { institutionId: institutionA.id },
      }),
    ).toBe(1);
  });

  it('rejects platform quota overflow and non-admin access with 400 and 403', async () => {
    await request(app.getHttpServer())
      .post('/institution-admin/ai-quota/preview')
      .set('Authorization', `Bearer ${tokens.adminA}`)
      .send({ ...policy, studentDailyQuota: 1001 })
      .expect(400);
    await request(app.getHttpServer())
      .post('/institution-admin/ai-quota/preview')
      .set('Authorization', `Bearer ${tokens.studentA}`)
      .send(policy)
      .expect(403);
  });

  it('isolates institution user counts and ignores tenant identifiers supplied in a body', async () => {
    const own = await request(app.getHttpServer())
      .post('/institution-admin/ai-quota/preview')
      .set('Authorization', `Bearer ${tokens.adminB}`)
      .send(policy)
      .expect(201);
    expect(own.body.users).toEqual({ students: 0, faculty: 0 });
    await request(app.getHttpServer())
      .post('/institution-admin/ai-quota/preview')
      .set('Authorization', `Bearer ${tokens.adminA}`)
      .send({ ...policy, institutionId: institutionB.id })
      .expect(400);
  });

  it('atomically enforces parallel per-user requests and records actual tokens; daily usage resets by Cairo day', async () => {
    await request(app.getHttpServer())
      .post('/institution-admin/ai-quota/policies')
      .set('Authorization', `Bearer ${tokens.adminA}`)
      .send({ ...policy, studentDailyQuota: 1 })
      .expect(201);
    const responses = await Promise.all([
      request(app.getHttpServer())
        .post('/ai-assistant/chat')
        .set('Authorization', `Bearer ${tokens.studentA}`)
        .send({ question: 'First question' }),
      request(app.getHttpServer())
        .post('/ai-assistant/chat')
        .set('Authorization', `Bearer ${tokens.studentA}`)
        .send({ question: 'Parallel question' }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 429]);
    const record = await prisma.aiUsageRecord.findFirstOrThrow({
      where: { institutionId: institutionA.id, userId: studentA.id },
    });
    expect(record.inputTokens).toBe(10);
    expect(record.outputTokens).toBe(7);
    expect(record.state).toBe('complete');
    await prisma.aiUsageRecord.update({
      where: { id: record.id },
      data: { createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000) },
    });
    const quota = await request(app.getHttpServer())
      .get('/ai-assistant/quota')
      .set('Authorization', `Bearer ${tokens.studentA}`)
      .expect(200);
    expect(quota.body.used).toBe(0);
    expect(quota.body.remaining).toBe(1);
    const facultyQuota = await request(app.getHttpServer())
      .get('/ai-assistant/quota')
      .set('Authorization', `Bearer ${tokens.facultyA}`)
      .expect(200);
    expect(facultyQuota.body.quota).toBe(1);
    await request(app.getHttpServer())
      .post('/ai-assistant/chat')
      .set('Authorization', `Bearer ${tokens.facultyA}`)
      .send({ question: 'Faculty quota question' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/ai-assistant/chat')
      .set('Authorization', `Bearer ${tokens.facultyA}`)
      .send({ question: 'Faculty quota exceeded' })
      .expect(429);
  });

  it('blocks calls at the monthly cap and returns tenant-scoped consumption', async () => {
    await request(app.getHttpServer())
      .post('/institution-admin/ai-quota/policies')
      .set('Authorization', `Bearer ${tokens.adminA}`)
      .send({ ...policy, studentDailyQuota: 2, monthlyBudgetCap: 0.000001 })
      .expect(201);
    await request(app.getHttpServer())
      .post('/ai-assistant/chat')
      .set('Authorization', `Bearer ${tokens.studentA}`)
      .send({ question: 'Budget capped question' })
      .expect(429);
    const usage = await request(app.getHttpServer())
      .get('/institution-admin/ai-quota/usage')
      .set('Authorization', `Bearer ${tokens.adminA}`)
      .expect(200);
    expect(usage.body.users.some((user: any) => user.id === studentA.id)).toBe(
      true,
    );
    expect(usage.body.users.some((user: any) => user.id === adminB.id)).toBe(
      false,
    );
  });
});
