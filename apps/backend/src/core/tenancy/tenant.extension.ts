import { PrismaClient, Prisma } from '@prisma/client';
import { TenantContextService } from './tenant-context.service';

/**
 * Global models that are exempt from containing institutionId.
 * All other business models MUST have institutionId field.
 */
const GLOBAL_EXEMPT_MODELS = new Set(['Institution']);

/**
 * Enforces that every model defined in schema.prisma (except global exempt models)
 * contains a mandatory `institutionId` field.
 * Throws an exception at application startup if a new table is added without institutionId.
 */
export function validateSchemaTenancy(dmmf: any): void {
  const models = dmmf.datamodel?.models || [];
  const invalidModels: string[] = [];

  for (const model of models) {
    if (GLOBAL_EXEMPT_MODELS.has(model.name)) {
      continue;
    }

    const hasInstitutionId = model.fields.some((field: any) => field.name === 'institutionId');
    if (!hasInstitutionId) {
      invalidModels.push(model.name);
    }
  }

  if (invalidModels.length > 0) {
    throw new Error(
      `[MultiTenancy Schema Violation]: The following Prisma models lack mandatory 'institutionId' field: ${invalidModels.join(
        ', ',
      )}. All non-global entity tables in Jeasr MUST contain 'institutionId'.`,
    );
  }
}

/**
 * Creates an extended PrismaClient instance with automatic tenant isolation.
 */
export function createTenantPrismaClient(prisma: PrismaClient) {
  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          // Skip global exempt models
          if (GLOBAL_EXEMPT_MODELS.has(model)) {
            return query(args);
          }

          const tenantId = TenantContextService.getTenantId();
          const queryArgs = args as any;

          // Auto-inject institutionId filter for read/update/delete operations if context exists
          if (tenantId) {
            if (
              [
                'findMany',
                'findFirst',
                'findUnique',
                'count',
                'updateMany',
                'deleteMany',
              ].includes(operation)
            ) {
              queryArgs.where = {
                ...queryArgs.where,
                institutionId: tenantId,
              };
            }

            // Auto-inject institutionId into create operations if context exists
            if (operation === 'create') {
              queryArgs.data = {
                ...queryArgs.data,
                institutionId: tenantId,
              };
            }
          }

          return query(queryArgs);
        },
      },
    },
  });
}
