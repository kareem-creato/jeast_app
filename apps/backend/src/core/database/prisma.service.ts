import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
import {
  createTenantPrismaClient,
  validateSchemaTenancy,
} from '../tenancy/tenant.extension';
import { TenantContextService } from '../tenancy/tenant-context.service';

const UNSAFE_RAW_PRISMA_APIS = new Set([
  '$queryRawUnsafe',
  '$executeRawUnsafe',
  '$runCommandRaw',
]);

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  public tenantClient: ReturnType<typeof createTenantPrismaClient>;
  /** Explicit raw client for audited public/system flows. */
  public system: PrismaClient;

  constructor() {
    super();
    const extended = createTenantPrismaClient(this);
    this.tenantClient = extended;
    this.system = this;

    // All injected PrismaService consumers use the tenant-aware client by
    // default. `prisma.system` remains available for explicit public/system
    // flows that derive their own scope (login, provisioning, migrations).
    return new Proxy(this, {
      get(target, property, receiver) {
        const hasSystemAccess =
          TenantContextService.isSystemScope() &&
          process.env.ALLOW_SYSTEM_PRISMA === 'true';
        if (property === 'system') {
          if (!hasSystemAccess) {
            throw new Error(
              'prisma.system requires an explicit system scope and ALLOW_SYSTEM_PRISMA=true',
            );
          }
          Logger.warn(
            'prisma.system raw-client escape hatch used',
            PrismaService.name,
          );
          return target;
        }
        if (property === 'tenantClient') return extended;
        // Nest discovers lifecycle hooks by reading them from the injected
        // provider. The tenant extension does not expose these methods, so they
        // must be resolved from the raw PrismaService instance and bound to it.
        if (property === 'onModuleInit' || property === 'onModuleDestroy') {
          return Reflect.get(target, property, receiver).bind(target);
        }
        const propertyName = String(property);
        if (UNSAFE_RAW_PRISMA_APIS.has(propertyName)) {
          const rawApi = Reflect.get(target, property, receiver);
          // Never synthesize an API the generated Prisma client does not expose.
          if (typeof rawApi !== 'function') return undefined;
          if (!hasSystemAccess) {
            throw new Error(
              `${propertyName} requires an explicit system scope and ALLOW_SYSTEM_PRISMA=true`,
            );
          }
          Logger.warn(
            `PrismaService ${propertyName} escape hatch used`,
            PrismaService.name,
          );
          return rawApi.bind(target);
        }
        // Tagged raw templates remain available for parameterized global
        // locks/counters. The tenant extension does not provide them, so bind
        // them to the raw client explicitly. Callers must still supply tenant
        // predicates themselves when querying tenant-bearing tables.
        if (propertyName === '$queryRaw' || propertyName === '$executeRaw') {
          const rawApi = Reflect.get(target, property, receiver);
          if (typeof rawApi === 'function') return rawApi.bind(target);
        }
        const value = Reflect.get(extended as any, property, extended);
        if (typeof value === 'function') {
          return value.bind(extended);
        }
        if (value !== undefined) return value;
        if (typeof property === 'symbol' || propertyName.startsWith('$')) {
          return Reflect.get(target, property, receiver);
        }
        return undefined;
      },
    }) as PrismaService;
  }

  async onModuleInit() {
    validateSchemaTenancy(Prisma.dmmf);
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
