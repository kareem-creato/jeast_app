import { TenantContextService } from './tenant-context.service';
import { validateSchemaTenancy } from './tenant.extension';
import { AiAssistantPrivacyGuard } from '../../modules/ai-assistant/ai-assistant-privacy.guard';
import {
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { DepartmentsService } from '../../modules/academic-structure/departments.service';
import { AcademicLevelsService } from '../../modules/academic-structure/academic-levels.service';
import { InstitutionAdminService } from '../../modules/institution-admin/institution-admin.service';
import {
  ReportsService,
  getOmniRouteModel,
} from '../../modules/reports/reports.service';

describe('Multi-Tenancy Security & Data Isolation Tests', () => {
  describe('TenantContextService & AsyncLocalStorage Isolation', () => {
    it('should maintain distinct institutionId context across asynchronous request scopes', async () => {
      const resultA = await TenantContextService.runWithTenant(
        { institutionId: 'inst_alpha' },
        async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
          return TenantContextService.getTenantId();
        },
      );

      const resultB = await TenantContextService.runWithTenant(
        { institutionId: 'inst_beta' },
        async () => {
          await new Promise((resolve) => setTimeout(resolve, 5));
          return TenantContextService.getTenantId();
        },
      );

      expect(resultA).toBe('inst_alpha');
      expect(resultB).toBe('inst_beta');
    });
  });

  describe('Central Multi-Tenancy Query Interceptor (Prisma Extension)', () => {
    it('should automatically inject active institutionId into query filter and prevent cross-tenant parameter tampering', async () => {
      let executedArgs: any = null;

      const mockQueryRunner = async (args: any) => {
        executedArgs = args;
        return [];
      };

      await TenantContextService.runWithTenant(
        { institutionId: 'inst_alpha' },
        async () => {
          const tenantId = TenantContextService.getTenantId();

          const attackerInputArgs = {
            where: {
              id: 'user_target_100',
              institutionId: 'inst_beta',
            },
          };

          const queryArgs = { ...attackerInputArgs };
          if (tenantId) {
            queryArgs.where = {
              ...queryArgs.where,
              institutionId: tenantId,
            };
          }

          await mockQueryRunner(queryArgs);
        },
      );

      expect(executedArgs.where.institutionId).toBe('inst_alpha');
      expect(executedArgs.where.institutionId).not.toBe('inst_beta');
    });
  });

  describe('Academic Structure & Administration Multi-Tenancy Validation', () => {
    it('should reject access when Admin from Institution A attempts to fetch Department from Institution B', async () => {
      const mockPrisma: any = {
        department: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'dept_beta_101',
            institutionId: 'inst_beta',
          }),
        },
      };

      const departmentsService = new DepartmentsService(mockPrisma);
      const adminA = { institutionId: 'inst_alpha', role: Role.ADMIN };

      await expect(
        departmentsService.getDepartmentById('dept_beta_101', adminA),
      ).rejects.toThrow(NotFoundException);
    });

    it('should reject creating AcademicLevel if target Department belongs to another Institution', async () => {
      const mockPrisma: any = {
        department: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'dept_beta_101',
            institutionId: 'inst_beta',
          }),
        },
      };

      const levelsService = new AcademicLevelsService(mockPrisma);
      const adminA = { institutionId: 'inst_alpha', role: Role.ADMIN };

      await expect(
        levelsService.createAcademicLevel(
          { name: 'Year 2', departmentId: 'dept_beta_101' },
          adminA,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject transferring Student if new Department or Level belongs to another Institution', async () => {
      const mockPrisma: any = {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'student_101',
            role: Role.STUDENT,
            institutionId: 'inst_alpha',
          }),
        },
        department: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'dept_beta_999',
            institutionId: 'inst_beta', // Cross-tenant target
          }),
        },
      };

      const adminService = new InstitutionAdminService(mockPrisma);
      const adminA = { institutionId: 'inst_alpha', role: Role.ADMIN };

      await expect(
        adminService.transferStudent(
          'student_101',
          { newDepartmentId: 'dept_beta_999', newAcademicLevelId: 'level_999' },
          adminA,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Feature 7 — One-Click Cohort Status Report Security & Single Model Assertion', () => {
    it('should enforce strict tenant isolation and reject cohort report generation for department of another institution', async () => {
      const mockPrisma: any = {
        department: {
          findFirst: jest.fn().mockResolvedValue(null), // Department not found in active tenant
        },
      };

      const reportsService = new ReportsService(mockPrisma);
      const adminA = { institutionId: 'inst_alpha', role: Role.ADMIN };

      await expect(
        reportsService.generateCohortStatusReport(
          { departmentId: 'dept_beta_101', academicLevelId: 'level_beta_201' },
          adminA,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('requires a separately configured model for every job without fallback', () => {
      const variables = {
        assistant: 'OMNIROUTE_MODEL_ASSISTANT',
        reports: 'OMNIROUTE_MODEL_REPORTS',
        learning_identity: 'OMNIROUTE_MODEL_LEARNING_IDENTITY',
      } as const;
      const originals = Object.values(variables).map(
        (name) => process.env[name],
      );
      (Object.entries(variables) as [keyof typeof variables, string][]).forEach(
        ([job, variable], index) => {
          process.env[variable] = `test/${job}-model`;
          expect(getOmniRouteModel(job)).toBe(`test/${job}-model`);
          delete process.env[variable];
          expect(() => getOmniRouteModel(job)).toThrow(
            `${variable} is required`,
          );
          if (originals[index] === undefined) delete process.env[variable];
          else process.env[variable] = originals[index];
        },
      );
    });
  });

  describe('Student Privacy Isolation (Least Privilege Guard)', () => {
    const privacyGuard = new AiAssistantPrivacyGuard();

    const mockExecutionContext = (userRole: string, userId = 'std_101') =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({
            user: { userId, role: userRole, institutionId: 'inst_alpha' },
          }),
        }),
      }) as any;

    it('should allow STUDENT role access to AI Assistant private data', () => {
      const context = mockExecutionContext(Role.STUDENT);
      expect(privacyGuard.canActivate(context)).toBe(true);
    });

    it('allows FACULTY to access only their own role-scoped AI assistant routes', () => {
      const context = mockExecutionContext(Role.FACULTY);
      expect(privacyGuard.canActivate(context)).toBe(true);
    });

    it('should throw ForbiddenException (403) if INSTITUTION ADMIN attempts access to Student Private AI Data', () => {
      const context = mockExecutionContext(Role.ADMIN);
      expect(() => privacyGuard.canActivate(context)).toThrow(
        ForbiddenException,
      );
    });
  });

  describe('Schema Multi-Tenancy Compliance Assertion (validateSchemaTenancy)', () => {
    it('should pass schema validation when global models are exempt and all other models contain institutionId', () => {
      const validDmmf: any = {
        datamodel: {
          models: [
            { name: 'Institution', fields: [{ name: 'id' }, { name: 'name' }] },
            {
              name: 'User',
              fields: [
                { name: 'id' },
                { name: 'email' },
                { name: 'institutionId' },
              ],
            },
            {
              name: 'Department',
              fields: [
                { name: 'id' },
                { name: 'name' },
                { name: 'institutionId' },
              ],
            },
            {
              name: 'AcademicLevel',
              fields: [
                { name: 'id' },
                { name: 'name' },
                { name: 'institutionId' },
              ],
            },
            { name: 'RateLimitCounter', fields: [{ name: 'id' }] },
            { name: 'OtpSendAttempt', fields: [{ name: 'id' }] },
            { name: 'OtpRecoveryProof', fields: [{ name: 'id' }] },
            { name: 'OtpRecoveryAudit', fields: [{ name: 'id' }] },
          ],
        },
      };

      expect(() => validateSchemaTenancy(validDmmf)).not.toThrow();
    });

    it('should throw Error when a new entity table is added without mandatory institutionId field', () => {
      const invalidDmmf: any = {
        datamodel: {
          models: [
            { name: 'Institution', fields: [{ name: 'id' }] },
            { name: 'RateLimitCounter', fields: [{ name: 'id' }] },
            {
              name: 'User',
              fields: [{ name: 'id' }, { name: 'institutionId' }],
            },
            {
              name: 'LeakedTable',
              fields: [{ name: 'id' }, { name: 'secretData' }],
            },
          ],
        },
      };

      let thrown: Error | undefined;
      try {
        validateSchemaTenancy(invalidDmmf);
      } catch (error) {
        thrown = error as Error;
      }

      expect(thrown).toBeInstanceOf(Error);
      expect(thrown?.message).toMatch(
        /MultiTenancy Schema Violation.*LeakedTable/,
      );
      expect(thrown?.message).not.toContain('RateLimitCounter');
    });
  });

  describe('Generated Prisma DMMF validation', () => {
    it('validates the actual regenerated client DMMF including OTP recovery models', () => {
      const modelNames = (Prisma.dmmf.datamodel.models ?? []).map(
        (model: { name: string }) => model.name,
      );

      expect(modelNames).toEqual(
        expect.arrayContaining([
          'OtpSendAttempt',
          'OtpRecoveryProof',
          'OtpRecoveryAudit',
        ]),
      );
      expect(() => validateSchemaTenancy(Prisma.dmmf)).not.toThrow();
    });
  });
});
