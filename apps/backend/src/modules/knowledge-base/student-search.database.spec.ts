import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient, Role, UserStatus } from '@prisma/client';
import request from 'supertest';
import { randomUUID } from 'node:crypto';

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

enabled(
  'Student document search and discuss HTTP/PostgreSQL integration',
  () => {
    let app: INestApplication;
    let prisma: PrismaClient;
    let jwt: JwtService;
    let suffix: string;
    let tenantA: any;
    let tenantB: any;
    let student: any;
    let otherCohortStudent: any;
    let admin: any;
    let department: any;
    let level: any;
    let course: any;
    let courseDocChunk: any;
    let cohortChunk: any;
    let foreignChunk: any;
    let hiddenChunk: any;
    let tokens: any;

    beforeAll(async () => {
      process.env.DATABASE_URL = databaseUrl!;
      process.env.JWT_SECRET =
        'student-search-test-only-jwt-secret-never-use-outside-tests';
      process.env.OMNIROUTE_MODEL_ASSISTANT = 'test/mock-assistant';
      process.env.OMNIROUTE_API_KEY = 'test-key';
      process.env.AI_INPUT_TOKEN_PRICE_USD_PER_MILLION = '0.1';
      process.env.AI_OUTPUT_TOKEN_PRICE_USD_PER_MILLION = '0.4';
      process.env.AI_AVG_INPUT_TOKENS_PER_QUESTION = '2000';
      process.env.AI_AVG_OUTPUT_TOKENS_PER_QUESTION = '1000';
      const { AppModule } = jest.requireActual('../../app.module');
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      app.getHttpAdapter().getInstance().set('trust proxy', true);
      await app.init();
      jwt = app.get(JwtService);
      prisma = new PrismaClient({ datasources: { db: { url: databaseUrl! } } });
      suffix = randomUUID().replace(/-/g, '');
      [tenantA, tenantB] = await Promise.all([
        prisma.institution.create({
          data: {
            name: 'Search A',
            slug: `search-a-${suffix}`,
            code: `SA-${suffix.slice(0, 8)}`,
          },
        }),
        prisma.institution.create({
          data: {
            name: 'Search B',
            slug: `search-b-${suffix}`,
            code: `SB-${suffix.slice(0, 8)}`,
          },
        }),
      ]);
      department = await prisma.department.create({
        data: {
          name: 'هندسة',
          code: `ENG-${suffix.slice(0, 8)}`,
          institutionId: tenantA.id,
        },
      });
      level = await prisma.academicLevel.create({
        data: {
          name: 'السنة الأولى',
          departmentId: department.id,
          institutionId: tenantA.id,
        },
      });
      course = await prisma.course.create({
        data: {
          name: 'الرياضيات',
          code: `MATH-${suffix.slice(0, 8)}`,
          institutionId: tenantA.id,
          departmentId: department.id,
          academicLevelId: level.id,
        },
      });
      const passwordHash = 'not-used-by-http-auth-tests';
      const makeUser = (
        name: string,
        role: Role,
        institutionId: string,
        scope = false,
      ) =>
        prisma.user.create({
          data: {
            email: `${name}-${suffix}@example.test`,
            username: `${name}-${suffix}`,
            passwordHash,
            name,
            role,
            status: UserStatus.ACTIVE,
            institutionId,
            ...(scope
              ? { departmentId: department.id, academicLevelId: level.id }
              : {}),
          },
        });
      [student, otherCohortStudent, admin] = await Promise.all([
        makeUser('student', Role.STUDENT, tenantA.id, true),
        makeUser('other', Role.STUDENT, tenantA.id),
        makeUser('admin', Role.ADMIN, tenantA.id),
      ]);
      await prisma.enrollment.create({
        data: {
          studentId: student.id,
          courseId: course.id,
          institutionId: tenantA.id,
        },
      });
      await prisma.aiQuotaPolicy.create({
        data: {
          institutionId: tenantA.id,
          studentDailyQuota: 4,
          facultyDailyQuota: 1,
          schoolDaysPerYear: 200,
          expectedUsagePercent: 50,
          version: 1,
          effectiveFrom: new Date(),
          approvedBy: admin.id,
        },
      });
      const createDocumentChunk = async (
        institutionId: string,
        title: string,
        scope: any,
        content: string,
      ) => {
        const doc = await prisma.knowledgeDocument.create({
          data: {
            title,
            fileName: `${title}.pdf`,
            institutionId,
            uploadedBy: admin.email,
            ...scope,
          },
        });
        const chunk = await prisma.documentChunk.create({
          data: {
            documentId: doc.id,
            institutionId,
            chunkIndex: 0,
            pageNumber: 3,
            content,
            tokenCount: 20,
          },
        });
        return { doc, chunk };
      };
      cohortChunk = (
        await createDocumentChunk(
          tenantA.id,
          'وثيقة السنة',
          { departmentId: department.id, academicLevelId: level.id },
          'تشرح اللائحة أَحكام الرياضيات والتكامل.',
        )
      ).chunk;
      courseDocChunk = (
        await createDocumentChunk(
          tenantA.id,
          'مرجع المقرر',
          { courseId: course.id },
          'يشرح المرجع أُسس الجبر والتكامل.',
        )
      ).chunk;
      hiddenChunk = (
        await createDocumentChunk(
          tenantA.id,
          'وثيقة غير مسموحة',
          {},
          'هذه اللائحة سرية ولا تظهر للطالب.',
        )
      ).chunk;
      foreignChunk = (
        await createDocumentChunk(
          tenantB.id,
          'مستند مؤسسة أخرى',
          {},
          'معلومات الرياضيات الخاصة بمؤسسة أخرى.',
        )
      ).chunk;
      const sign = (user: any, institution: any) =>
        jwt.sign({
          sub: user.id,
          email: user.email,
          role: user.role,
          institutionId: institution.id,
          institutionSlug: institution.slug,
          tokenVersion: user.tokenVersion,
        });
      tokens = {
        student: sign(student, tenantA),
        otherCohort: sign(otherCohortStudent, tenantA),
        admin: sign(admin, tenantA),
      };
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          usage: { prompt_tokens: 18, completion_tokens: 12 },
          choices: [{ message: { content: 'شرح مبسط.' } }],
        }),
      }) as any;
    });

    afterAll(async () => {
      if (global.fetch && jest.isMockFunction(global.fetch))
        jest.restoreAllMocks();
      if (prisma && tenantA && tenantB) {
        await prisma.institution.deleteMany({
          where: { id: { in: [tenantA.id, tenantB.id] } },
        });
        await prisma.$disconnect();
      }
      if (app) await app.close();
    });

    it('searches by normalized Arabic in PostgreSQL and returns scoped grouped results without AI usage', async () => {
      const response = await request(app.getHttpServer())
        .post('/knowledge-base/student-search')
        .set('Authorization', `Bearer ${tokens.student}`)
        .send({ query: 'احكام التكامل', page: 1, pageSize: 10 })
        .expect(201);
      expect(response.body.results).toHaveLength(2);
      expect(
        response.body.results.map((item: any) => item.title).sort(),
      ).toEqual(['مرجع المقرر', 'وثيقة السنة']);
      expect(response.body.results[0].matches[0]).toEqual(
        expect.objectContaining({
          page: 3,
          chunkId: expect.any(String),
          score: expect.any(Number),
          highlights: expect.any(Array),
        }),
      );
      expect(
        await prisma.aiUsageRecord.count({
          where: { institutionId: tenantA.id, userId: student.id },
        }),
      ).toBe(0);
    });

    it('restricts results to the exact department/year cohort or an enrolled course', async () => {
      const response = await request(app.getHttpServer())
        .post('/knowledge-base/student-search')
        .set('Authorization', `Bearer ${tokens.otherCohort}`)
        .send({ query: 'لائحة سرية' })
        .expect(201);
      expect(response.body.results).toEqual([]);
      const courseResponse = await request(app.getHttpServer())
        .post('/knowledge-base/student-search')
        .set('Authorization', `Bearer ${tokens.student}`)
        .send({ query: 'اسس الجبر', page: 1, pageSize: 10 })
        .expect(201);
      expect(
        courseResponse.body.results.map((item: any) => item.title),
      ).toContain('مرجع المقرر');
    });

    it('does not expose another institution chunk and rejects a chunk outside student scope', async () => {
      await request(app.getHttpServer())
        .post('/ai-assistant/discuss')
        .set('Authorization', `Bearer ${tokens.student}`)
        .send({ chunkId: foreignChunk.id })
        .expect(404);
      await request(app.getHttpServer())
        .post('/ai-assistant/discuss')
        .set('Authorization', `Bearer ${tokens.student}`)
        .send({ chunkId: hiddenChunk.id })
        .expect(403);
    });

    it('discusses only the selected authorized chunk and neighbors, then charges the AI quota', async () => {
      const response = await request(app.getHttpServer())
        .post('/ai-assistant/discuss')
        .set('Authorization', `Bearer ${tokens.student}`)
        .send({ chunkId: cohortChunk.id })
        .expect(201);
      expect(response.body.answer).toContain('شرح مبسط');
      expect(
        await prisma.aiUsageRecord.count({
          where: {
            institutionId: tenantA.id,
            userId: student.id,
            state: 'complete',
          },
        }),
      ).toBe(1);
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('rejects empty and short search terms', async () => {
      await request(app.getHttpServer())
        .post('/knowledge-base/student-search')
        .set('Authorization', `Bearer ${tokens.student}`)
        .send({ query: '' })
        .expect(400);
      await request(app.getHttpServer())
        .post('/knowledge-base/student-search')
        .set('Authorization', `Bearer ${tokens.student}`)
        .send({ query: 'اب' })
        .expect(400);
    });

    it('blocks non-student roles from the student search endpoint', async () => {
      await request(app.getHttpServer())
        .post('/knowledge-base/student-search')
        .set('Authorization', `Bearer ${tokens.admin}`)
        .send({ query: 'رياضيات' })
        .expect(403);
    });
  },
);
