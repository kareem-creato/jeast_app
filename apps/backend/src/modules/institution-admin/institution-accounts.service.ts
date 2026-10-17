import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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

const BCRYPT_ROUNDS = 12;

const ACCOUNT_SELECT = {
  id: true,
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
      duplicateAccounts: Array<{ id: string; name: string; email: string; role: Role }>;
      duplicateEmailAccounts: Array<{ id: string; name: string; email: string; role: Role }>;
      requiresEmailConfirmation: boolean;
    }
  | {
      requiresConfirmation: false;
      duplicateAccounts: Array<{ id: string; name: string; email: string; role: Role }>;
      duplicateEmailAccounts: Array<{ id: string; name: string; email: string; role: Role }>;
      requiresEmailConfirmation: false;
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
  constructor(private readonly prisma: PrismaService) {}

  async createFacultyAccount(
    dto: CreateFacultyAccountDto,
    actor: AuthenticatedTenantActor,
  ): Promise<CreateAccountResult> {
    const scope = this.requireInstitutionAdmin(actor);
    const passwordHash = await this.hashPassword(dto.password);
    return this.prisma.$transaction((tx) =>
      this.createAccountInTransaction(
        tx,
        {
          name: dto.name,
          email: dto.email,
          passwordHash,
          academicTitle: dto.academicTitle,
          confirmDuplicate: dto.confirmDuplicate,
          confirmDuplicateEmail: dto.confirmDuplicateEmail,
          role: Role.FACULTY,
        },
        scope,
      ),
    );
  }

  async createStudentAccount(
    dto: CreateStudentAccountDto,
    actor: AuthenticatedTenantActor,
  ): Promise<CreateAccountResult> {
    const scope = this.requireInstitutionAdmin(actor);
    const passwordHash = await this.hashPassword(dto.password);
    return this.prisma.$transaction((tx) =>
      this.createAccountInTransaction(
        tx,
        {
          name: dto.name,
          email: dto.email,
          passwordHash,
          departmentId: dto.departmentId,
          academicLevelId: dto.academicLevelId,
          confirmDuplicate: dto.confirmDuplicate,
          confirmDuplicateEmail: dto.confirmDuplicateEmail,
          role: Role.STUDENT,
        },
        scope,
      ),
    );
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
        email: dto.email,
        passwordHash,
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
        email: dto.email,
        passwordHash,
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
    return this.getManagedAccountInTransaction(this.prisma, accountId, scope.institutionId);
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
      username: user.name,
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

  private scopedWhere<T extends Record<string, unknown>>(institutionId: string, where: T) {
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
      email: string;
      passwordHash: string;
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
        where: this.scopedWhere(scope.institutionId, { id: input.departmentId }),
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
        throw new NotFoundException('السنة الدراسية غير موجودة أو لا تتبع القسم المحدد في مؤسستك');
      }
    }

    const userId = randomUUID();
    const createdUsers = await tx.$queryRaw<Array<{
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
    }>>`
      INSERT INTO "users" (
        "id", "name", "email", "passwordHash", "role", "status", "institutionId",
        "departmentId", "academicLevelId", "academic_title", "must_change_password",
        "updatedAt"
      ) VALUES (
        ${userId}, ${name}, ${email}, ${input.passwordHash}, ${input.role}::"Role",
        ${UserStatus.ACTIVE}::"UserStatus", ${scope.institutionId},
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
      UPDATE "users" SET "accountCode" = ${accountCode.code} WHERE "id" = ${user.id}
    `;
    const updatedUser = { ...user, accountCode: accountCode.code };

    await tx.accountAuditLog.create({
      data: {
        institutionId: scope.institutionId,
        actorId: scope.actorId,
        targetAccountId: user.id,
        action: input.role === Role.FACULTY ? 'ACCOUNT_CREATED_FACULTY' : 'ACCOUNT_CREATED_STUDENT',
      },
      select: { id: true },
    });

    return {
      requiresConfirmation: false,
      duplicateAccounts,
      duplicateEmailAccounts,
      requiresEmailConfirmation: false,
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        username: updatedUser.name,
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
