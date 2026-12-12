import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient, Role } from '@prisma/client';

jest.setTimeout(30_000);

const databaseUrl = process.env.TEST_DATABASE_URL;
if (databaseUrl) {
  const url = new URL(databaseUrl);
  const databaseName = decodeURIComponent(
    url.pathname.replace(/^\//, '').split('?')[0],
  );
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    databaseName !== 'jeasr_test'
  ) {
    throw new Error(
      'TEST_DATABASE_URL must target the local jeasr_test database.',
    );
  }
}
const databaseDescribe = databaseUrl ? describe : describe.skip;

databaseDescribe('personal email contract PostgreSQL integration', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl! } } });
  });

  async function insertUser(
    id: string,
    institutionId: string,
    email: string,
    role: Role,
    name: string,
  ) {
    return prisma.$executeRaw`
      INSERT INTO "users" (
        "id", "name", "email", "passwordHash", "role", "status", "institutionId", "updatedAt"
      ) VALUES (
        ${id}, ${name}, ${email}, 'test-only-hash', ${role}::"Role",
        'ACTIVE'::"UserStatus", ${institutionId}, CURRENT_TIMESTAMP
      )
    `;
  }

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  it('allows repeated student email, permits sharing with an institution admin and organization email, and keeps admin/university email uniqueness', async () => {
    const token = randomUUID();
    const sharedEmail = `shared-${token}@example.test`;
    const studentInstitution = await prisma.institution.create({
      data: {
        name: 'Contract student fixture',
        slug: `contract-stu-${token}`,
        code: `CS-${token.slice(0, 8)}`,
      },
      select: { id: true },
    });
    const student1Id = randomUUID();
    const student2Id = randomUUID();
    const adminId = randomUUID();
    try {
      await insertUser(
        student1Id,
        studentInstitution.id,
        sharedEmail,
        Role.STUDENT,
        'Student one',
      );
      await insertUser(
        student2Id,
        studentInstitution.id,
        sharedEmail,
        Role.STUDENT,
        'Student two',
      );
      await insertUser(
        adminId,
        studentInstitution.id,
        sharedEmail,
        Role.ADMIN,
        'Admin sharing email',
      );
      expect(
        await prisma.user.count({
          where: { id: { in: [student1Id, student2Id, adminId] } },
        }),
      ).toBe(3);
      await expect(
        insertUser(
          randomUUID(),
          studentInstitution.id,
          sharedEmail.toUpperCase(),
          Role.ADMIN,
          'Duplicate admin',
        ),
      ).rejects.toThrow();

      // An institution contact may share an address with personal accounts.
      await prisma.$executeRaw`
        UPDATE "institutions" SET "organizationEmail" = ${sharedEmail}
        WHERE "id" = ${studentInstitution.id}
      `;

      const campusEmail = `campus-${token}@university.test`;
      await prisma.$executeRaw`UPDATE "users" SET "institutionalEmail" = ${campusEmail} WHERE "id" = ${student1Id}`;
      await expect(prisma.$executeRaw`
        UPDATE "users" SET "institutionalEmail" = ${campusEmail} WHERE "id" = ${student2Id}
      `).rejects.toThrow();
    } finally {
      await prisma.institution.delete({ where: { id: studentInstitution.id } });
    }
  });

  it('down migration fails on duplicate emails without changing rows or indexes', async () => {
    const token = randomUUID();
    const email = `rollback-duplicate-${token}@example.test`;
    const institution = await prisma.institution.create({
      data: {
        name: 'Contract down fixture',
        slug: `contract-down-${token}`,
        code: `CD-${token.slice(0, 8)}`,
      },
      select: { id: true },
    });
    const createdIds: string[] = [];
    try {
      for (const name of ['Rollback duplicate one', 'Rollback duplicate two']) {
        const id = randomUUID();
        await insertUser(id, institution.id, email, Role.STUDENT, name);
        createdIds.push(id);
      }

      const indexesBefore = await prisma.$queryRaw<
        Array<{ indexname: string; indexdef: string }>
      >`
        SELECT indexname, indexdef FROM pg_indexes
        WHERE schemaname = current_schema() AND tablename = 'users'
          AND indexname IN ('users_email_key', 'users_email_idx', 'users_admin_email_lower_key')
        ORDER BY indexname
      `;
      const url = new URL(databaseUrl!);
      const username = decodeURIComponent(url.username);
      const password = decodeURIComponent(url.password);
      const psqlPath =
        process.env.PSQL_PATH ||
        (process.platform === 'win32' &&
        existsSync('C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe')
          ? 'C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe'
          : 'psql');
      let failure: any;
      try {
        execFileSync(
          psqlPath,
          [
            '-v',
            'ON_ERROR_STOP=1',
            '-h',
            url.hostname,
            '-p',
            url.port || '5432',
            '-U',
            username,
            '-d',
            'jeasr_test',
            '-f',
            resolve(
              __dirname,
              '../../../prisma/migrations/20261017150000_user_personal_email_contract/migration.down.sql',
            ),
          ],
          {
            encoding: 'utf8',
            env: { ...process.env, PGPASSWORD: password },
          },
        );
      } catch (error) {
        failure = error;
      }
      expect(failure?.status).not.toBe(0);
      const output = `${failure?.stdout ?? ''}\n${failure?.stderr ?? ''}`;
      expect(output).toContain(
        'Contract rollback blocked: duplicate email values exist',
      );

      const [usersAfter, indexesAfter] = await Promise.all([
        prisma.user.count({ where: { id: { in: createdIds } } }),
        prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
          SELECT indexname, indexdef FROM pg_indexes
          WHERE schemaname = current_schema() AND tablename = 'users'
            AND indexname IN ('users_email_key', 'users_email_idx', 'users_admin_email_lower_key')
          ORDER BY indexname
        `,
      ]);
      expect(usersAfter).toBe(2);
      expect(indexesAfter).toEqual(indexesBefore);
    } finally {
      await prisma.user.deleteMany({ where: { id: { in: createdIds } } });
      await prisma.institution.delete({ where: { id: institution.id } });
    }
  });
});
