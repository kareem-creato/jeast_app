import { ForbiddenException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import * as tenantExtension from './tenant.extension';
import { createTenantPrismaClient } from './tenant.extension';
import { TenantContextService } from './tenant-context.service';
import { TenancyMiddleware } from './tenancy.middleware';
import { PrismaService } from '../database/prisma.service';

type OperationHandler = (params: {
  model: string;
  operation: string;
  args: any;
  query: (args: any) => Promise<any>;
}) => Promise<any>;

function captureHandler(): OperationHandler {
  const prisma = {
    $extends: jest.fn((extension: any) => ({ extension })),
  } as any;
  const extended = createTenantPrismaClient(prisma);
  return (extended as any).extension.query.$allModels.$allOperations;
}

describe('Tenant enforcement', () => {
  it('injects the verified tenant into filter operations', async () => {
    const handler = captureHandler();
    const query = jest.fn().mockResolvedValue([]);
    await TenantContextService.runWithTenant(
      { institutionId: 'tenant-a', userId: 'user-a' },
      () =>
        handler({
          model: 'Course',
          operation: 'findMany',
          args: { where: { name: 'X' } },
          query,
        }),
    );
    expect(query).toHaveBeenCalledWith({
      where: { name: 'X', institutionId: 'tenant-a' },
    });
  });

  it('bypasses tenant predicate injection only for explicitly global OTP recovery models', async () => {
    const handler = captureHandler();
    const query = jest.fn().mockResolvedValue([]);

    await TenantContextService.runWithTenant(
      { institutionId: 'tenant-a', userId: 'user-a' },
      async () => {
        for (const model of [
          'OtpSendAttempt',
          'OtpRecoveryProof',
          'OtpRecoveryAudit',
        ]) {
          await handler({
            model,
            operation: 'findMany',
            args: { where: {} },
            query,
          });
        }
      },
    );

    expect(query).toHaveBeenCalledTimes(3);
    for (const [args] of query.mock.calls) {
      expect(args).toEqual({ where: {} });
    }
  });

  it('does not extend OTP global exemption to unrelated model names', async () => {
    const handler = captureHandler();
    const query = jest.fn().mockResolvedValue([]);

    await TenantContextService.runWithTenant(
      { institutionId: 'tenant-a', userId: 'user-a' },
      async () => {
        await handler({
          model: 'Course',
          operation: 'findMany',
          args: { where: {} },
          query,
        });
        await handler({
          model: 'OtpSendAttemptArchive',
          operation: 'findMany',
          args: { where: {} },
          query,
        });
      },
    );

    expect(query).toHaveBeenNthCalledWith(1, {
      where: { institutionId: 'tenant-a' },
    });
    expect(query).toHaveBeenNthCalledWith(2, {
      where: { institutionId: 'tenant-a' },
    });
  });

  it('scopes unique reads and writes before they execute', async () => {
    const handler = captureHandler();
    const read = jest.fn().mockResolvedValue(null);
    const write = jest.fn().mockResolvedValue(null);
    await TenantContextService.runWithTenant(
      { institutionId: 'tenant-a', userId: 'user-a' },
      async () => {
        await handler({
          model: 'Course',
          operation: 'findUnique',
          args: { where: { id: 'course-b' } },
          query: read,
        });
        await handler({
          model: 'Course',
          operation: 'delete',
          args: { where: { id: 'course-b' } },
          query: write,
        });
      },
    );
    expect(read).toHaveBeenCalledWith({
      where: { id: 'course-b', institutionId: 'tenant-a' },
    });
    expect(write).toHaveBeenCalledWith({
      where: { id: 'course-b', institutionId: 'tenant-a' },
    });
  });

  it('cannot reassign a row to another tenant through update or upsert', async () => {
    const handler = captureHandler();
    const update = jest.fn().mockResolvedValue(null);
    const upsert = jest.fn().mockResolvedValue(null);
    await TenantContextService.runWithTenant(
      { institutionId: 'tenant-a', userId: 'user-a' },
      async () => {
        await handler({
          model: 'Course',
          operation: 'update',
          args: {
            where: { id: 'course-a' },
            data: { institutionId: 'tenant-b', name: 'X' },
          },
          query: update,
        });
        await handler({
          model: 'Course',
          operation: 'upsert',
          args: {
            where: { id: 'course-a' },
            create: { institutionId: 'tenant-b', name: 'X' },
            update: { institutionId: 'tenant-b' },
          },
          query: upsert,
        });
      },
    );
    expect((update.mock.calls[0] as any)[0].data.institutionId).toBe(
      'tenant-a',
    );
    const upsertArgs = (upsert.mock.calls[0] as any)[0];
    expect(upsertArgs.create.institutionId).toBe('tenant-a');
    expect(upsertArgs.update.institutionId).toBe('tenant-a');
    expect(upsertArgs.where.institutionId).toBe('tenant-a');
  });

  it('rejects unique-operation results from another tenant', async () => {
    const handler = captureHandler();
    await expect(
      TenantContextService.runWithTenant(
        { institutionId: 'tenant-a', userId: 'user-a' },
        () =>
          handler({
            model: 'Course',
            operation: 'findUnique',
            args: { where: { id: 'course-b' } },
            query: async () => ({ id: 'course-b', institutionId: 'tenant-b' }),
          }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects queries when no verified tenant exists instead of inventing a scope', async () => {
    const handler = captureHandler();
    const query = jest.fn().mockResolvedValue([]);
    await expect(
      TenantContextService.runWithTenant({}, () =>
        handler({
          model: 'Course',
          operation: 'findMany',
          args: { where: {} },
          query,
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(query).not.toHaveBeenCalled();
  });

  it('allows prisma.system only with an explicit system scope and opt-in', () => {
    const priorAllow = process.env.ALLOW_SYSTEM_PRISMA;
    delete process.env.ALLOW_SYSTEM_PRISMA;
    try {
      const service: any = new PrismaService();
      expect(() => service.system).toThrow('ALLOW_SYSTEM_PRISMA');
      process.env.ALLOW_SYSTEM_PRISMA = 'true';
      expect(() => service.system).toThrow('explicit system scope');
      TenantContextService.runAsSystem(() => {
        expect(() => service.system).not.toThrow();
        expect(service.system).toBeDefined();
      });
    } finally {
      if (priorAllow === undefined) delete process.env.ALLOW_SYSTEM_PRISMA;
      else process.env.ALLOW_SYSTEM_PRISMA = priorAllow;
    }
  });

  it('denies unsafe raw APIs through the injected service outside the system gate', () => {
    const priorAllow = process.env.ALLOW_SYSTEM_PRISMA;
    delete process.env.ALLOW_SYSTEM_PRISMA;
    try {
      const service: any = new PrismaService();
      const unsafeApis = [
        '$queryRawUnsafe',
        '$executeRawUnsafe',
        '$runCommandRaw',
      ];
      for (const api of unsafeApis) {
        expect(() => service[api]).toThrow('explicit system scope');
      }

      process.env.ALLOW_SYSTEM_PRISMA = 'true';
      for (const api of unsafeApis) {
        expect(() => service[api]).toThrow('explicit system scope');
      }
      TenantContextService.runWithTenant(
        { institutionId: 'tenant-a', userId: 'user-a' },
        () => {
          for (const api of unsafeApis) {
            expect(() => service[api]).toThrow('explicit system scope');
          }
        },
      );
    } finally {
      if (priorAllow === undefined) delete process.env.ALLOW_SYSTEM_PRISMA;
      else process.env.ALLOW_SYSTEM_PRISMA = priorAllow;
    }
  });

  it('allows unsafe raw APIs only under the same system scope and opt-in gate', () => {
    const priorAllow = process.env.ALLOW_SYSTEM_PRISMA;
    delete process.env.ALLOW_SYSTEM_PRISMA;
    try {
      const service: any = new PrismaService();
      expect(() =>
        TenantContextService.runAsSystem(() => service.$queryRawUnsafe),
      ).toThrow('ALLOW_SYSTEM_PRISMA');

      process.env.ALLOW_SYSTEM_PRISMA = 'true';
      TenantContextService.runAsSystem(() => {
        expect(typeof service.$queryRawUnsafe).toBe('function');
        expect(typeof service.$executeRawUnsafe).toBe('function');
        expect(typeof service.$runCommandRaw).toBe('function');
      });
    } finally {
      if (priorAllow === undefined) delete process.env.ALLOW_SYSTEM_PRISMA;
      else process.env.ALLOW_SYSTEM_PRISMA = priorAllow;
    }
  });

  it('keeps tagged raw APIs callable and bound to the raw Prisma target', async () => {
    let queryThis: any;
    let executeThis: any;
    const queryRaw = jest
      .spyOn(PrismaClient.prototype as any, '$queryRaw')
      .mockImplementation(function (this: any) {
        queryThis = this;
        return Promise.resolve([]);
      });
    const executeRaw = jest
      .spyOn(PrismaClient.prototype as any, '$executeRaw')
      .mockImplementation(function (this: any) {
        executeThis = this;
        return Promise.resolve(0);
      });

    try {
      const service: any = new PrismaService();
      await service.$queryRaw`SELECT ${1}`;
      await service.$executeRaw`UPDATE "example" SET "value" = ${1}`;

      expect(queryRaw).toHaveBeenCalledTimes(1);
      expect(executeRaw).toHaveBeenCalledTimes(1);
      expect(queryThis).toBeDefined();
      expect(executeThis).toBeDefined();
      expect(queryThis).not.toBe(service);
      expect(executeThis).not.toBe(service);
    } finally {
      queryRaw.mockRestore();
      executeRaw.mockRestore();
    }
  });

  it('rejects nested relation operators that cannot be tenant-pinned', async () => {
    const handler = captureHandler();
    const query = jest.fn().mockResolvedValue([]);
    await expect(
      TenantContextService.runWithTenant(
        { institutionId: 'tenant-a', userId: 'user-a' },
        () =>
          handler({
            model: 'Course',
            operation: 'findMany',
            args: {
              where: {
                enrollments: {
                  isNot: { studentId: 'student-b' },
                },
              },
            },
            query,
          }),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects a foreign to-one relation returned through include', async () => {
    const handler = captureHandler();
    await expect(
      TenantContextService.runWithTenant(
        { institutionId: 'tenant-a', userId: 'user-a' },
        () =>
          handler({
            model: 'Course',
            operation: 'findFirst',
            args: {
              where: { id: 'course-a' },
              include: { department: { select: { name: true } } },
            },
            query: async () => ({
              id: 'course-a',
              institutionId: 'tenant-a',
              department: {
                id: 'department-b',
                institutionId: 'tenant-b',
                name: 'Foreign department',
              },
            }),
          }),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('ignores x-institution-id and default tenant hints', () => {
    const middleware = new TenancyMiddleware();
    let observed: string | undefined = 'unset';
    middleware.use(
      { headers: { 'x-institution-id': 'attacker-tenant' } } as any,
      {} as any,
      () => {
        observed = TenantContextService.getTenantId();
      },
    );
    expect(observed).toBeUndefined();
  });

  it('exposes PrismaService lifecycle hooks through the tenant Proxy', async () => {
    const init = jest.fn();
    const destroy = jest.fn();

    class LifecycleProbeService extends PrismaService {
      private readonly hookTargetMarker = 'raw-prisma-instance';

      async onModuleInit() {
        init((this as any).hookTargetMarker);
      }

      async onModuleDestroy() {
        destroy((this as any).hookTargetMarker);
      }
    }

    const service: any = new LifecycleProbeService();
    expect(typeof service.onModuleInit).toBe('function');
    expect(typeof service.onModuleDestroy).toBe('function');

    await service.onModuleInit();
    await service.onModuleDestroy();

    expect(init).toHaveBeenCalledWith('raw-prisma-instance');
    expect(destroy).toHaveBeenCalledWith('raw-prisma-instance');
  });

  it('runs schema validation and raw connect/disconnect from the bound hooks', async () => {
    const validate = jest
      .spyOn(tenantExtension, 'validateSchemaTenancy')
      .mockImplementation(() => undefined);
    const connect = jest
      .spyOn(PrismaClient.prototype as any, '$connect')
      .mockResolvedValue(undefined);
    const disconnect = jest
      .spyOn(PrismaClient.prototype as any, '$disconnect')
      .mockResolvedValue(undefined);

    try {
      const service: any = new PrismaService();
      await service.onModuleInit();
      await service.onModuleDestroy();

      expect(validate).toHaveBeenCalledWith(Prisma.dmmf);
      expect(connect).toHaveBeenCalledTimes(1);
      expect(disconnect).toHaveBeenCalledTimes(1);
    } finally {
      validate.mockRestore();
      connect.mockRestore();
      disconnect.mockRestore();
    }
  });
});
