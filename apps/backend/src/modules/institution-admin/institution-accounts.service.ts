import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Prisma, Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../core/database/prisma.service';
import {
  AuthenticatedTenantActor,
  TenantContextService,
} from '../../core/tenancy/tenant-context.service';
import { createAccountCodeWithRetry } from '../auth/account-code';
import {
  CreateFacultyAccountDto,
  CreateStudentAccountDto,
} from './dto/create-institution-account.dto';
import { isStrongPassword } from '../auth/password-policy';
import { EmailService } from '../auth/email.service';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { getBcryptRounds } from '../../core/security/bcrypt-rounds';

const BCRYPT_ROUNDS = getBcryptRounds();

const ACCOUNT_SELECT = {
  id: true,
  username: true,
  name: true,
  email: true,
  role: true,
  status: true,
  institutionId: true,
  departmentId: true,
  academicLevelId: true,
  academicTitle: true,
  accountCode: true,
  mustChangePassword: true,
} satisfies Prisma.UserSelect;

type AccountTransaction = Prisma.TransactionClient;
type CreateAccountResult =
  | {
      requiresConfirmation: true;
      duplicateAccounts: Array<{
        id: string;
        name: string;
        email: string;
        role: Role;
      }>;
      duplicateEmailAccounts: Array<{
        id: string;
        name: string;
        email: string;
        role: Role;
      }>;
      requiresEmailConfirmation: boolean;
    }
  | {
      requiresConfirmation: false;
      duplicateAccounts: Array<{
        id: string;
        name: string;
        email: string;
        role: Role;
      }>;
      duplicateEmailAccounts: Array<{
        id: string;
        name: string;
        email: string;
        role: Role;
      }>;
      requiresEmailConfirmation: false;
      emailDelivery?: string;
      user: {
        id: string;
        name: string;
        username: string;
        email: string;
        role: Role;
        status: UserStatus;
        institutionId: string;
        departmentId: string | null;
        academicLevelId: string | null;
        academicTitle: string | null;
        publicId: string;
        mustChangePassword: boolean;
      };
    };

@Injectable()
export class InstitutionAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService = new EmailService(),
  ) {}

  async createFacultyAccount(
    dto: CreateFacultyAccountDto,
    actor: AuthenticatedTenantActor,
  ): Promise<CreateAccountResult> {
    const scope = this.requireInstitutionAdmin(actor);
    const passwordHash = await this.hashPassword(dto.password);
    const result = await this.prisma.$transaction((tx) =>
      this.createAccountInTransaction(
        tx,
        {
          name: dto.name,
          username:
            dto.username ?? `${dto.name.trim()}-${randomUUID().slice(0, 6)}`,
          email: dto.email,
          passwordHash,
          credentialPassword: dto.password,
          academicTitle: dto.academicTitle,
          confirmDuplicate: dto.confirmDuplicate,
          confirmDuplicateEmail: dto.confirmDuplicateEmail,
          role: Role.FACULTY,
        },
        scope,
      ),
    );
    return this.notifyCreatedAccount(result);
  }

  async createStudentAccount(
    dto: CreateStudentAccountDto,
    actor: AuthenticatedTenantActor,
  ): Promise<CreateAccountResult> {
    const scope = this.requireInstitutionAdmin(actor);
    const passwordHash = await this.hashPassword(dto.password);
    const result = await this.prisma.$transaction((tx) =>
      this.createAccountInTransaction(
        tx,
        {
          name: dto.name,
          username:
            dto.username ?? `${dto.name.trim()}-${randomUUID().slice(0, 6)}`,
          email: dto.email,
          passwordHash,
          credentialPassword: dto.password,
          departmentId: dto.departmentId,
          academicLevelId: dto.academicLevelId,
          confirmDuplicate: dto.confirmDuplicate,
          confirmDuplicateEmail: dto.confirmDuplicateEmail,
          role: Role.STUDENT,
        },
        scope,
      ),
    );
    return this.notifyCreatedAccount(result);
  }

  /**
   * Transaction-composable provisioning operation, also used by the database
   * integration tests to prove that account, code, and audit rows roll back as
   * one unit. Production HTTP handlers call the public methods above.
   */
  async createFacultyAccountInTransaction(
    tx: AccountTransaction,
    dto: CreateFacultyAccountDto,
    actor: AuthenticatedTenantActor,
  ): Promise<CreateAccountResult> {
    const scope = this.requireInstitutionAdmin(actor);
    const passwordHash = await this.hashPassword(dto.password);
    return this.createAccountInTransaction(
      tx,
      {
        name: dto.name,
        username:
          dto.username ?? `${dto.name.trim()}-${randomUUID().slice(0, 6)}`,
        email: dto.email,
        passwordHash,
        credentialPassword: dto.password,
        academicTitle: dto.academicTitle,
        confirmDuplicate: dto.confirmDuplicate,
        confirmDuplicateEmail: dto.confirmDuplicateEmail,
        role: Role.FACULTY,
      },
      scope,
    );
  }

  async createStudentAccountInTransaction(
    tx: AccountTransaction,
    dto: CreateStudentAccountDto,
    actor: AuthenticatedTenantActor,
  ): Promise<CreateAccountResult> {
    const scope = this.requireInstitutionAdmin(actor);
    const passwordHash = await this.hashPassword(dto.password);
    return this.createAccountInTransaction(
      tx,
      {
        name: dto.name,
        username:
          dto.username ?? `${dto.name.trim()}-${randomUUID().slice(0, 6)}`,
        email: dto.email,
        passwordHash,
        credentialPassword: dto.password,
        departmentId: dto.departmentId,
        academicLevelId: dto.academicLevelId,
        confirmDuplicate: dto.confirmDuplicate,
        confirmDuplicateEmail: dto.confirmDuplicateEmail,
        role: Role.STUDENT,
      },
      scope,
    );
  }

  async getManagedAccount(accountId: string, actor: AuthenticatedTenantActor) {
    const scope = this.requireInstitutionAdmin(actor);
    return this.getManagedAccountInTransaction(
      this.prisma,
      accountId,
      scope.institutionId,
    );
  }

  async getCredentialDeliveryStatuses(actor: AuthenticatedTenantActor) {
    const scope = this.requireInstitutionAdmin(actor);
    return this.prisma.credentialEmailJob.findMany({
      where: { institutionId: scope.institutionId },
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: {
        id: true,
        accountId: true,
        recipient: true,
        status: true,
        attemptCount: true,
        resendCount: true,
        lastError: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async resendCredentials(
    accountId: string,
    password: string,
    actor: AuthenticatedTenantActor,
  ) {
    const scope = this.requireInstitutionAdmin(actor);
    const passwordHash = await this.hashPassword(password);
    const [user, institution] = await Promise.all([
      this.prisma.user.findFirst({
        where: this.scopedWhere(scope.institutionId, {
          id: accountId,
          role: { in: [Role.FACULTY, Role.STUDENT] },
        }),
        select: {
          id: true,
          name: true,
          username: true,
          email: true,
          accountCode: true,
          tokenVersion: true,
        },
      }),
      this.prisma.institution.findUnique({
        where: { id: scope.institutionId },
        select: { name: true },
      }),
    ]);
    if (!user || !user.accountCode)
      throw new NotFoundException('الحساب غير موجود أو غير تابع لمؤسستك');
    let resendCount = 0;
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'credential-resend:' + user.id}, 0)) IS NULL AS locked`;
      const previous = await tx.credentialEmailJob.findFirst({
        where: { institutionId: scope.institutionId, accountId },
        orderBy: [{ resendCount: 'desc' }, { createdAt: 'desc' }],
        select: { resendCount: true },
      });
      resendCount = (previous?.resendCount ?? 0) + 1;
      if (resendCount > 5)
        throw new BadRequestException(
          'تم بلوغ الحد الأقصى لإعادة إرسال بيانات الدخول لهذا الحساب',
        );
      const changed = await tx.user.updateMany({
        where: {
          id: user.id,
          institutionId: scope.institutionId,
          role: { in: [Role.FACULTY, Role.STUDENT] },
        },
        data: {
          passwordHash,
          mustChangePassword: true,
          tokenVersion: { increment: 1 },
        },
      });
      if (changed.count !== 1)
        throw new NotFoundException('الحساب غير موجود أو غير تابع لمؤسستك');
      await tx.trustedDevice.updateMany({
        where: {
          accountId: user.id,
          institutionId: scope.institutionId,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      await tx.accountAuditLog.create({
        data: {
          institutionId: scope.institutionId,
          actorId: scope.actorId,
          targetAccountId: user.id,
          action: 'CREDENTIALS_RESENT',
        },
      });
      const encrypted = this.encryptSecretOrUnavailable(password);
      await tx.credentialEmailJob.updateMany({
        where: {
          accountId: user.id,
          institutionId: scope.institutionId,
          encryptedSecret: { not: '' },
        },
        data: {
          encryptedSecret: '',
          iv: '',
          authTag: '',
          status: 'failed',
          lastError: 'superseded',
        },
      });
      return tx.credentialEmailJob.create({
        data: {
          accountId: user.id,
          institutionId: scope.institutionId,
          recipient: user.email,
          resendCount,
          ...encrypted,
        },
      });
    });
    await this.deliverCredentialJob(
      updated.id,
      user,
      institution?.name ?? '',
      user.accountCode,
    );
    const job = await this.prisma.credentialEmailJob.findUnique({
      where: { id: updated.id },
      select: { status: true, attemptCount: true, resendCount: true },
    });
    return {
      accountId: user.id,
      emailDelivery: job?.status ?? 'failed',
      attemptCount: job?.attemptCount ?? 0,
      resendCount: job?.resendCount ?? resendCount,
    };
  }

  async updatePersonalEmailAndResend(
    accountId: string,
    email: string,
    password: string,
    actor: AuthenticatedTenantActor,
  ) {
    const scope = this.requireInstitutionAdmin(actor);
    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await this.hashPassword(password);
    const institution = await this.prisma.institution.findUnique({
      where: { id: scope.institutionId },
      select: { name: true },
    });
    // R24: authoritative student read + CAS + update + durable audit in one
    // `@transaction`. `User.email` is NOT `@unique`; shared personal email is
    // allowed. Stable user.id and registrationReference remain unchanged.
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findFirst({
        where: this.scopedWhere(scope.institutionId, {
          id: accountId,
          role: Role.STUDENT,
        }),
        select: { id: true, name: true, username: true, accountCode: true, email: true },
      });
      if (!user || !user.accountCode) {
        throw new NotFoundException('الحساب غير موجود أو غير تابع لمؤسستك');
      }
      const previousEmail = user.email;
      const updated = await tx.user.updateMany({
        where: {
          id: user.id,
          institutionId: scope.institutionId,
          role: Role.STUDENT,
          email: previousEmail,
        },
        data: {
          email: normalizedEmail,
          passwordHash,
          mustChangePassword: true,
          tokenVersion: { increment: 1 },
          emailVerified: false,
        },
      });
      if (updated.count !== 1) {
        // Stale-write conflict; no audit; `@transaction` rolls back.
        throw new ConflictException('تم تغيير البريد بالفعل؛ أعد المحاولة');
      }
      await tx.trustedDevice.updateMany({
        where: {
          accountId: user.id,
          institutionId: scope.institutionId,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      // Durable `InstitutionAuditLog`, no R23 model/migration modification.

      await tx.institutionAuditLog.create({
        data: {
          institutionId: scope.institutionId,
          actorId: scope.actorId,
          action: 'STUDENT_PERSONAL_EMAIL_CHANGED',
          previousValue: previousEmail,
          newValue: normalizedEmail,
          result: 'SUCCESS',
          metadata: {
            targetAccountId: user.id,
            field: 'email',
          },
        },
      });
      await tx.credentialEmailJob.updateMany({
        where: {
          accountId: user.id,
          institutionId: scope.institutionId,
          encryptedSecret: { not: '' },
        },
        data: {
          encryptedSecret: '',
          iv: '',
          authTag: '',
          status: 'failed',
          lastError: 'superseded',
        },
      });
      const job = await tx.credentialEmailJob.create({
        data: {
          accountId: user.id,
          institutionId: scope.institutionId,
          recipient: normalizedEmail,
          resendCount: 0,
          ...this.encryptSecretOrUnavailable(password),
        },
      });
      return { job, user, accountCode: user.accountCode };
    });
    await this.deliverCredentialJob(
      created.job.id,
      { ...created.user, email: normalizedEmail, username: created.user.username },
      institution?.name ?? '',
      created.accountCode,
    );
    const job = await this.prisma.credentialEmailJob.findUnique({
      where: { id: created.job.id },
      select: { status: true },
    });
    return { accountId: created.user.id, emailDelivery: job?.status ?? 'failed' };
  }

  async importAccountsCsv(
    csv: string,
    kind: 'students' | 'faculty',
    confirmDuplicateNames: boolean,
    actor: AuthenticatedTenantActor,
  ) {
    this.requireInstitutionAdmin(actor);
    if (Buffer.byteLength(csv, 'utf8') > 1_048_576)
      throw new BadRequestException('حجم CSV يتجاوز 1 ميغابايت');
    const rows = parseCsv(csv);
    if (rows.length < 2)
      throw new BadRequestException('ملف CSV فارغ أو بلا صفوف بيانات');
    if (rows.length > 501)
      throw new BadRequestException('الحد الأقصى 500 صف بيانات لكل ملف');
    const headers = rows[0].map((value) => value.trim());
    const required =
      kind === 'students'
        ? [
            'name',
            'email',
            'departmentId',
            'academicLevelId',
            'username',
            'password',
          ]
        : ['name', 'email', 'academicTitle', 'username', 'password'];
    if (
      new Set(headers).size !== headers.length ||
      required.some((header) => !headers.includes(header))
    ) {
      throw new BadRequestException(
        `ترويسة CSV غير صالحة؛ الأعمدة المطلوبة: ${required.join(',')}`,
      );
    }
    const seenNames = new Set<string>();
    const report: Array<Record<string, unknown>> = [];
    for (let index = 1; index < rows.length; index++) {
      const values = rows[index];
      const row = Object.fromEntries(
        headers.map((header, column) => [header, values[column] ?? '']),
      );
      const name = String(row.name ?? '').trim();
      const key = name.toLocaleLowerCase();
      const repeated = seenNames.has(key);
      seenNames.add(key);
      if (repeated && !confirmDuplicateNames) {
        report.push({
          row: index + 1,
          status: 'error',
          errors: ['اسم مكرر؛ أعد الاستيراد مع تأكيد التكرار الصريح'],
        });
        continue;
      }
      try {
        const dto =
          kind === 'students'
            ? plainToInstance(CreateStudentAccountDto, {
                ...row,
                confirmDuplicate: confirmDuplicateNames,
                confirmDuplicateEmail: false,
              })
            : plainToInstance(CreateFacultyAccountDto, {
                ...row,
                confirmDuplicate: confirmDuplicateNames,
                confirmDuplicateEmail: false,
              });
        const errors = validateSync(dto as object, { whitelist: true });
        if (errors.length) {
          report.push({
            row: index + 1,
            status: 'error',
            errors: errors.flatMap((error) =>
              Object.keys(error.constraints ?? {}),
            ),
          });
          continue;
        }
        const created =
          kind === 'students'
            ? await this.createStudentAccount(
                dto as CreateStudentAccountDto,
                actor,
              )
            : await this.createFacultyAccount(
                dto as CreateFacultyAccountDto,
                actor,
              );
        if (created.requiresConfirmation) {
          report.push({
            row: index + 1,
            status: 'error',
            errors: ['يتطلب الحساب تأكيد تكرار الاسم أو البريد'],
          });
        } else {
          report.push({
            row: index + 1,
            status: 'created',
            accountId: created.user.id,
            code: created.user.publicId,
            emailDelivery: created.emailDelivery ?? 'failed',
          });
        }
      } catch (error) {
        report.push({
          row: index + 1,
          status: 'error',
          errors: [
            error instanceof BadRequestException
              ? error.message
              : 'تعذر إنشاء هذا الصف',
          ],
        });
      }
    }
    return {
      totalRows: rows.length - 1,
      createdRows: report.filter((entry) => entry.status === 'created').length,
      rows: report,
    };
  }

  private encryptionKey(): Buffer {
    const encoded = process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY;
    if (!encoded || !/^[a-fA-F0-9]{64}$/.test(encoded)) {
      throw new Error(
        'CREDENTIAL_EMAIL_ENCRYPTION_KEY must be configured as 32-byte hex.',
      );
    }
    return Buffer.from(encoded, 'hex');
  }

  private encryptSecret(secret: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const encrypted = Buffer.concat([
      cipher.update(secret, 'utf8'),
      cipher.final(),
    ]);
    return {
      encryptedSecret: encrypted.toString('base64'),
      iv: iv.toString('hex'),
      authTag: cipher.getAuthTag().toString('hex'),
    };
  }

  private decryptSecret(job: {
    encryptedSecret: string;
    iv: string;
    authTag: string;
  }) {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey(),
      Buffer.from(job.iv, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(job.authTag, 'hex'));
    return Buffer.concat([
      decipher.update(Buffer.from(job.encryptedSecret, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  private encryptSecretOrUnavailable(secret: string) {
    try {
      return {
        ...this.encryptSecret(secret),
        status: 'pending',
        lastError: null,
      };
    } catch {
      return {
        encryptedSecret: '',
        iv: '',
        authTag: '',
        status: 'failed',
        lastError: 'encryption_unavailable',
      };
    }
  }

  private async notifyCreatedAccount<T extends CreateAccountResult>(
    result: T,
  ): Promise<T> {
    if (result.requiresConfirmation || !result.user) return result;
    const job = await this.prisma.credentialEmailJob.findFirst({
      where: {
        accountId: result.user.id,
        institutionId: result.user.institutionId,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!job) return { ...result, emailDelivery: 'failed' };
    const institution = await this.prisma.institution.findUnique({
      where: { id: result.user.institutionId },
      select: { name: true },
    });
    await this.deliverCredentialJob(
      job.id,
      result.user,
      institution?.name ?? '',
      result.user.publicId,
    );
    const state = await this.prisma.credentialEmailJob.findUnique({
      where: { id: job.id },
      select: { status: true },
    });
    return { ...result, emailDelivery: state?.status ?? 'failed' };
  }

  private async deliverCredentialJob(
    jobId: string,
    user: { id: string; name: string; email: string; username?: string | null },
    institution: string,
    code: string,
  ) {
    for (;;) {
      const job = await this.prisma.credentialEmailJob.findUnique({
        where: { id: jobId },
      });
      if (!job || job.status === 'sent') return;
      if (!job.encryptedSecret) {
        if (job.status !== 'failed') {
          await this.prisma.credentialEmailJob.update({
            where: { id: jobId },
            data: {
              status: 'failed',
              encryptedSecret: '',
              iv: '',
              authTag: '',
              lastError: 'delivery_failed',
            },
          });
        }
        return;
      }
      if (job.attemptCount >= 3) {
        await this.prisma.credentialEmailJob.update({
          where: { id: jobId },
          data: {
            status: 'failed',
            encryptedSecret: '',
            iv: '',
            authTag: '',
            lastError: 'delivery_failed',
          },
        });
        return;
      }
      const exhausted = job.attemptCount + 1 >= 3;
      await this.prisma.credentialEmailJob.update({
        where: { id: jobId },
        data: { attemptCount: { increment: 1 }, status: 'pending' },
      });
      try {
        const password = this.decryptSecret(job);
        await this.email.sendAccountCredentialsEmail({
          to: job.recipient,
          name: user.name,
          username: user.username ?? user.name,
          password,
          code,
          institution,
          loginUrl: process.env.LOGIN_URL ?? 'https://jeasr.edu/login',
        });
        await this.prisma.credentialEmailJob.update({
          where: { id: jobId },
          data: {
            status: 'sent',
            encryptedSecret: '',
            iv: '',
            authTag: '',
            lastError: null,
          },
        });
        return;
      } catch {
        await this.prisma.credentialEmailJob.update({
          where: { id: jobId },
          data: {
            status: exhausted ? 'failed' : 'pending',
            lastError: 'delivery_failed',
            ...(exhausted ? { encryptedSecret: '', iv: '', authTag: '' } : {}),
          },
        });
        if (exhausted) return;
      }
    }
  }

  async getManagedAccountInTransaction(
    tx: Pick<AccountTransaction, 'user'>,
    accountId: string,
    institutionId: string,
  ) {
    const user = await tx.user.findFirst({
      where: this.scopedWhere(institutionId, {
        id: accountId,
        role: { in: [Role.FACULTY, Role.STUDENT] },
      }),
      select: ACCOUNT_SELECT,
    });
    if (!user) {
      throw new NotFoundException('الحساب غير موجود أو غير تابع لمؤسستك');
    }

    return {
      id: user.id,
      username: user.username ?? user.name,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      institutionId: user.institutionId,
      departmentId: user.departmentId,
      academicLevelId: user.academicLevelId,
      academicTitle: user.academicTitle,
      publicId: user.accountCode,
      mustChangePassword: user.mustChangePassword,
    };
  }

  private requireInstitutionAdmin(actor: AuthenticatedTenantActor) {
    if (actor?.role !== Role.ADMIN) {
      throw new ForbiddenException('إنشاء الحسابات متاح لمسؤول المؤسسة فقط');
    }
    return TenantContextService.requireActorScope(actor);
  }

  private scopedWhere<T extends Record<string, unknown>>(
    institutionId: string,
    where: T,
  ) {
    return { ...where, institutionId };
  }

  private async hashPassword(password: string): Promise<string> {
    if (!isStrongPassword(password)) {
      throw new BadRequestException(
        'كلمة المرور ضعيفة؛ استخدم 12 خانة على الأقل مع أحرف كبيرة وصغيرة ورقم ورمز',
      );
    }
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  private async createAccountInTransaction(
    tx: AccountTransaction,
    input: {
      name: string;
      username: string;
      email: string;
      passwordHash: string;
      credentialPassword: string;
      role: typeof Role.FACULTY | typeof Role.STUDENT;
      academicTitle?: string;
      departmentId?: string;
      academicLevelId?: string;
      confirmDuplicate?: boolean;
      confirmDuplicateEmail?: boolean;
    },
    scope: { institutionId: string; actorId: string },
  ): Promise<CreateAccountResult> {
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    const duplicateAccounts = await tx.user.findMany({
      where: this.scopedWhere(scope.institutionId, {
        name: { equals: name, mode: 'insensitive' as const },
      }),
      select: { id: true, name: true, email: true, role: true },
      take: 10,
    });

    const duplicateEmailAccounts = await tx.user.findMany({
      where: this.scopedWhere(scope.institutionId, {
        email: { equals: email, mode: 'insensitive' as const },
      }),
      select: { id: true, name: true, email: true, role: true },
      take: 10,
    });

    const requiresEmailConfirmation =
      duplicateEmailAccounts.length > 0 && !input.confirmDuplicateEmail;
    if (
      (duplicateAccounts.length > 0 && !input.confirmDuplicate) ||
      requiresEmailConfirmation
    ) {
      return {
        requiresConfirmation: true,
        duplicateAccounts,
        duplicateEmailAccounts,
        requiresEmailConfirmation,
      };
    }

    if (input.role === Role.STUDENT) {
      const department = await tx.department.findFirst({
        where: this.scopedWhere(scope.institutionId, {
          id: input.departmentId,
        }),
        select: { id: true },
      });
      if (!department) {
        throw new NotFoundException('القسم غير موجود أو غير تابع لمؤسستك');
      }

      const academicLevel = await tx.academicLevel.findFirst({
        where: this.scopedWhere(scope.institutionId, {
          id: input.academicLevelId,
          departmentId: department.id,
        }),
        select: { id: true },
      });
      if (!academicLevel) {
        throw new NotFoundException(
          'السنة الدراسية غير موجودة أو لا تتبع القسم المحدد في مؤسستك',
        );
      }
    }

    const userId = randomUUID();
    const createdUsers = await tx.$queryRaw<
      Array<{
        id: string;
        name: string;
        email: string;
        role: Role;
        status: UserStatus;
        institutionId: string;
        departmentId: string | null;
        academicLevelId: string | null;
        academicTitle: string | null;
        accountCode: string | null;
        mustChangePassword: boolean;
      }>
    >`
      INSERT INTO "users" (
        "id", "name", "email", "passwordHash", "role", "status", "institutionId",
        "username", "departmentId", "academicLevelId", "academic_title", "must_change_password",
        "updatedAt"
      ) VALUES (
        ${userId}, ${name}, ${email}, ${input.passwordHash}, ${input.role}::"Role",
        ${UserStatus.ACTIVE}::"UserStatus", ${scope.institutionId}, ${input.username.trim()},
        ${input.role === Role.STUDENT ? input.departmentId : null},
        ${input.role === Role.STUDENT ? input.academicLevelId : null},
        ${input.role === Role.FACULTY ? input.academicTitle!.trim() : null}, TRUE, CURRENT_TIMESTAMP
      )
      RETURNING
        "id", "name", "email", "role", "status", "institutionId", "departmentId",
        "academicLevelId", "academic_title" AS "academicTitle", "accountCode",
        "must_change_password" AS "mustChangePassword"
    `;
    const user = createdUsers[0];

    const accountCode = await createAccountCodeWithRetry(tx, {
      accountType: input.role === Role.STUDENT ? 'student' : 'faculty',
      accountId: user.id,
      institutionId: scope.institutionId,
      createdBy: scope.actorId,
    });

    await tx.$executeRaw`
      UPDATE "users" SET "accountCode" = ${accountCode.code}
      WHERE "id" = ${user.id} AND "institutionId" = ${scope.institutionId}
    `;
    const updatedUser = { ...user, accountCode: accountCode.code };

    await tx.accountAuditLog.create({
      data: {
        institutionId: scope.institutionId,
        actorId: scope.actorId,
        targetAccountId: user.id,
        action:
          input.role === Role.FACULTY
            ? 'ACCOUNT_CREATED_FACULTY'
            : 'ACCOUNT_CREATED_STUDENT',
      },
      select: { id: true },
    });
    await tx.credentialEmailJob.create({
      data: {
        accountId: user.id,
        institutionId: scope.institutionId,
        recipient: email,
        ...this.encryptSecretOrUnavailable(input.credentialPassword),
      },
    });

    return {
      requiresConfirmation: false,
      duplicateAccounts,
      duplicateEmailAccounts,
      requiresEmailConfirmation: false,
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        username: input.username.trim(),
        email: updatedUser.email,
        role: updatedUser.role,
        status: updatedUser.status,
        institutionId: updatedUser.institutionId,
        departmentId: updatedUser.departmentId,
        academicLevelId: updatedUser.academicLevelId,
        academicTitle: updatedUser.academicTitle,
        publicId: accountCode.code,
        mustChangePassword: updatedUser.mustChangePassword,
      },
    };
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') {
      if (field.length) throw new BadRequestException('تنسيق CSV تالف');
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++;
      row.push(field);
      field = '';
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
    } else field += char;
  }
  if (quoted) throw new BadRequestException('تنسيق CSV تالف: اقتباس غير مغلق');
  row.push(field);
  if (row.some((value) => value.trim() !== '')) rows.push(row);
  if (rows.some((item) => item.length !== rows[0].length))
    throw new BadRequestException('عدد الأعمدة غير متساوٍ بين صفوف CSV');
  return rows;
}
