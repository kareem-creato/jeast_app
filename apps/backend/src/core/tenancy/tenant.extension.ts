import { ForbiddenException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { TenantContextService } from './tenant-context.service';

/**
 * Global models that are exempt from containing institutionId.
 * All other business models MUST have institutionId field.
 */
const GLOBAL_EXEMPT_MODELS = new Set([
  'Institution',
  'RateLimitCounter',
  // Global system-level OTP evidence and audit models.
  'OtpSendAttempt',
  'OtpRecoveryProof',
  'OtpRecoveryAudit',
]);

// Every operation that accepts a `where` clause is scoped BEFORE execution.
// Post-execution checks alone are unsafe: an out-of-tenant UPDATE/DELETE would
// already be committed by the time the check throws.
const TENANT_FILTER_OPERATIONS = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'upsert',
]);

// Result-level backstop. Nested relation reads cannot always be pre-filtered
// (Prisma does not allow `where` on every to-one include), so every returned
// graph is walked and any tenant-bearing object carrying a foreign
// institutionId fails closed.
const TENANT_RESULT_CHECK_OPERATIONS = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'create',
  'createMany',
  'update',
  'updateMany',
  'upsert',
  'delete',
]);

// Nested Prisma relation filters and nested write operators.
const RELATION_FILTER_KEYS = new Set(['some', 'every', 'none', 'is', 'isNot']);
const NESTED_WRITE_KEYS = new Set([
  'create',
  'createMany',
  'update',
  'updateMany',
  'deleteMany',
  'upsert',
]);
const LOGICAL_FILTER_KEYS = new Set(['AND', 'OR', 'NOT']);
// These relation operators cannot be pinned to the authenticated tenant by
// injecting institutionId. Reject them instead of relying on parent scoping.
const FORBIDDEN_RELATION_OPERATORS = new Set([
  'connect',
  'disconnect',
  'set',
  'delete',
  'connectOrCreate',
  'isNot',
]);
const MAX_NESTING_DEPTH = 12;

interface RelationInfo {
  name: string;
  targetModel: string;
  isList: boolean;
}

const RELATIONS_BY_MODEL = new Map<string, Map<string, RelationInfo>>();
const TENANT_MODELS = new Set<string>();

/**
 * Relation metadata is derived from the generated Prisma DMMF so new models do
 * not require changes here. Models without a verified generated client simply
 * fall back to top-level scoping (no untrusted inference of relation targets).
 */
(function buildRelationMetadata(): void {
  let models: any[] = [];
  try {
    models = (Prisma as any)?.dmmf?.datamodel?.models ?? [];
  } catch {
    models = [];
  }

  for (const model of models) {
    if (!model || typeof model.name !== 'string') continue;
    const relations = new Map<string, RelationInfo>();
    const hasInstitutionId = (model.fields ?? []).some(
      (field: any) => field.name === 'institutionId',
    );
    if (hasInstitutionId && !GLOBAL_EXEMPT_MODELS.has(model.name)) {
      TENANT_MODELS.add(model.name);
    }
    for (const field of model.fields ?? []) {
      if (field?.kind !== 'object' || typeof field.name !== 'string') continue;
      relations.set(field.name, {
        name: field.name,
        targetModel: field.type,
        isList: field.isList === true,
      });
    }
    RELATIONS_BY_MODEL.set(model.name, relations);
  }
})();

/**
 * Returns relation metadata only when the target is a tenant-bearing model.
 * Institution and RateLimitCounter are global and must never be scoped.
 */
function tenantRelation(
  model: string | undefined,
  field: string,
): RelationInfo | undefined {
  if (!model) return undefined;
  const relation = RELATIONS_BY_MODEL.get(model)?.get(field);
  if (!relation || !TENANT_MODELS.has(relation.targetModel)) return undefined;
  return relation;
}

/**
 * Enforces that every model defined in schema.prisma (except global exempt models)
 * contains a mandatory `institutionId` field.
 */
export function validateSchemaTenancy(dmmf: any): void {
  const models = dmmf.datamodel?.models || [];
  const invalidModels: string[] = [];

  for (const model of models) {
    if (GLOBAL_EXEMPT_MODELS.has(model.name)) {
      continue;
    }

    const hasInstitutionId = model.fields.some(
      (field: any) => field.name === 'institutionId',
    );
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

function assertTenantOwnership(
  result: unknown,
  tenantId: string,
  seen: WeakSet<object> = new WeakSet<object>(),
  depth = 0,
): void {
  if (!result || typeof result !== 'object' || depth > MAX_NESTING_DEPTH) {
    return;
  }
  if (seen.has(result)) return;
  seen.add(result);

  if (Array.isArray(result)) {
    for (const item of result) {
      assertTenantOwnership(item, tenantId, seen, depth + 1);
    }
    return;
  }
  if (result instanceof Date || ArrayBuffer.isView(result)) return;

  const record = result as Record<string, unknown>;
  if (
    typeof record.institutionId === 'string' &&
    record.institutionId.length > 0 &&
    record.institutionId !== tenantId
  ) {
    // Fail closed for nested includes as well as top-level unique results.
    throw new ForbiddenException('تعذر الوصول إلى بيانات مؤسسة أخرى');
  }
  for (const value of Object.values(record)) {
    if (value && typeof value === 'object') {
      assertTenantOwnership(value, tenantId, seen, depth + 1);
    }
  }
}

/**
 * Adds the verified tenant to every nested relation filter in a `where`
 * clause. Relation targets are resolved from DMMF; unknown fields are left
 * untouched so ordinary scalar filters keep working.
 */
function scopeNestedWhere(
  model: string | undefined,
  where: unknown,
  tenantId: string,
  depth = 0,
): void {
  if (!where || typeof where !== 'object' || depth > MAX_NESTING_DEPTH) return;

  if (Array.isArray(where)) {
    for (const clause of where) {
      scopeNestedWhere(model, clause, tenantId, depth + 1);
    }
    return;
  }

  for (const [key, value] of Object.entries(where as Record<string, unknown>)) {
    if (LOGICAL_FILTER_KEYS.has(key)) {
      scopeNestedWhere(model, value, tenantId, depth + 1);
      continue;
    }
    const relation = tenantRelation(model, key);
    if (!relation || !value || typeof value !== 'object' || Array.isArray(value)) {
      continue;
    }

    const filter = value as Record<string, unknown>;
    const wrapped = Object.keys(filter).some((operator) =>
      RELATION_FILTER_KEYS.has(operator),
    );
    if (wrapped) {
      for (const [operator, clause] of Object.entries(filter)) {
        if (!RELATION_FILTER_KEYS.has(operator)) continue;
        if (FORBIDDEN_RELATION_OPERATORS.has(operator)) {
          throw new ForbiddenException(
            `Relation operator '${operator}' is not permitted in tenant-scoped queries`,
          );
        }
        if (!clause || typeof clause !== 'object' || Array.isArray(clause)) {
          continue;
        }
        (clause as Record<string, unknown>).institutionId = tenantId;
        scopeNestedWhere(relation.targetModel, clause, tenantId, depth + 1);
      }
    } else if (!relation.isList) {
      // Prisma also accepts a shorthand to-one relation filter.
      filter.institutionId = tenantId;
      scopeNestedWhere(relation.targetModel, filter, tenantId, depth + 1);
    }
  }
}

/**
 * Scopes to-many relation reads in `include`/`select`. To-one includes cannot
 * take a `where` in Prisma; those are covered by the result-level check.
 */
function scopeNestedReads(
  model: string | undefined,
  args: Record<string, unknown>,
  tenantId: string,
  depth = 0,
): void {
  if (depth > MAX_NESTING_DEPTH) return;

  for (const branch of ['include', 'select']) {
    const node = args[branch];
    if (!node || typeof node !== 'object' || Array.isArray(node)) continue;
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      const relation = tenantRelation(model, key);
      if (!relation) continue;
      if (value === true) {
        if (relation.isList) {
          (node as Record<string, unknown>)[key] = {
            where: { institutionId: tenantId },
          };
        }
        continue;
      }
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const nested = value as Record<string, unknown>;
      if (relation.isList) {
        nested.where = { ...(nested.where as object), institutionId: tenantId };
        scopeNestedWhere(
          relation.targetModel,
          nested.where,
          tenantId,
          depth + 1,
        );
      } else if (
        nested.select &&
        typeof nested.select === 'object' &&
        !Array.isArray(nested.select)
      ) {
        // Prisma cannot filter to-one includes; expose the owning tenant so the
        // result-level backstop can reject a foreign related row.
        (nested.select as Record<string, unknown>).institutionId = true;
      }
      scopeNestedReads(relation.targetModel, nested, tenantId, depth + 1);
    }
  }
}

/**
 * Pins institutionId in nested writes and scopes nested bulk filters. This
 * prevents `data: { ...: { updateMany: { data: { institutionId: 'x' } } } }`
 * from moving related rows out of the authenticated tenant.
 */
function sanitizeNestedWrites(
  model: string | undefined,
  value: unknown,
  tenantId: string,
  depth = 0,
): void {
  if (!value || typeof value !== 'object' || depth > MAX_NESTING_DEPTH) return;
  if (Array.isArray(value)) {
    for (const item of value) {
      sanitizeNestedWrites(model, item, tenantId, depth + 1);
    }
    return;
  }

  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const relation = tenantRelation(model, key);
    if (!relation || !nested || typeof nested !== 'object' || Array.isArray(nested)) {
      continue;
    }

    const branch = nested as Record<string, unknown>;
    for (const operator of Object.keys(branch)) {
      if (FORBIDDEN_RELATION_OPERATORS.has(operator)) {
        throw new ForbiddenException(
          `Nested relation operator '${operator}' is not permitted for tenant-scoped writes`,
        );
      }
      if (!NESTED_WRITE_KEYS.has(operator)) continue;
      const payload = branch[operator];
      if (!payload || typeof payload !== 'object') continue;
      const payloadRecord = payload as Record<string, unknown>;

      if (operator === 'createMany') {
        const data = payloadRecord.data;
        const rows = Array.isArray(data) ? data : [data];
        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          (row as Record<string, unknown>).institutionId = tenantId;
          sanitizeNestedWrites(relation.targetModel, row, tenantId, depth + 1);
        }
        continue;
      }

      if (operator === 'updateMany' || operator === 'deleteMany') {
        const bulk = payload as Record<string, unknown>;
        if (bulk.where && typeof bulk.where === 'object') {
          (bulk.where as Record<string, unknown>).institutionId = tenantId;
          scopeNestedWhere(
            relation.targetModel,
            bulk.where,
            tenantId,
            depth + 1,
          );
        }
        if (operator === 'updateMany' && bulk.data && typeof bulk.data === 'object') {
          (bulk.data as Record<string, unknown>).institutionId = tenantId;
          sanitizeNestedWrites(
            relation.targetModel,
            bulk.data,
            tenantId,
            depth + 1,
          );
        }
        continue;
      }

      if (operator === 'upsert' || operator === 'connectOrCreate') {
        const combined = payload as Record<string, unknown>;
        for (const part of ['create', 'update']) {
          const branchData = combined[part];
          if (!branchData || typeof branchData !== 'object') continue;
          (branchData as Record<string, unknown>).institutionId = tenantId;
          sanitizeNestedWrites(
            relation.targetModel,
            branchData,
            tenantId,
            depth + 1,
          );
        }
        continue;
      }

      // `create` and `update` take the related model's data directly.
      const items = Array.isArray(payload) ? payload : [payload];
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        (item as Record<string, unknown>).institutionId = tenantId;
        sanitizeNestedWrites(relation.targetModel, item, tenantId, depth + 1);
      }
    }
  }
}

/**
 * Creates a tenant-aware Prisma client.
 *
 * Top-level and nested relation filters are scoped before execution, and all
 * write payloads have `institutionId` pinned to the verified context (including
 * `updateMany` and nested bulk writes). Returned object graphs are walked so
 * nested/to-one relations that Prisma cannot pre-filter fail closed.
 *
 * Relation operators that cannot be tenant-pinned (`connect`, `disconnect`,
 * `set`, `delete`, `connectOrCreate`, `isNot`) are rejected outright. To-one
 * includes expose `institutionId` so the result-level backstop can reject a
 * foreign related row. Tagged raw APIs (`$queryRaw`/`$executeRaw`) remain
 * reachable through the injected Prisma service and do not automatically
 * receive tenant predicates from this extension. Callers that query
 * tenant-bearing tables must scope the SQL explicitly. `prisma.system` remains
 * the audited cross-tenant/system-scope escape hatch and is gated.
 */
export function createTenantPrismaClient(prisma: PrismaClient) {
  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (GLOBAL_EXEMPT_MODELS.has(model)) {
            return query(args);
          }

          if (TenantContextService.isSystemScope()) {
            // Explicit, audited public/system flows derive their own scope.
            return query(args);
          }
          const tenantId = TenantContextService.getTenantId();
          if (!tenantId) {
            throw new ForbiddenException('Tenant scope missing: query rejected');
          }

          const queryArgs = args as Record<string, any>;

          if (TENANT_FILTER_OPERATIONS.has(operation)) {
            queryArgs.where = { ...queryArgs.where, institutionId: tenantId };
            scopeNestedWhere(
              model,
              queryArgs.where,
              tenantId,
            );
          }

          // Reads: scope nested relation filters and to-many includes/selects.
          scopeNestedReads(model, queryArgs, tenantId);

          // Writes: a tenant actor must never change ownership, including in
          // nested bulk writes. The value is taken from the verified context,
          // never from the caller's data.
          if (operation === 'update' || operation === 'updateMany') {
            queryArgs.data = { ...queryArgs.data, institutionId: tenantId };
            sanitizeNestedWrites(model, queryArgs.data, tenantId);
          }
          if (operation === 'upsert') {
            queryArgs.update = {
              ...queryArgs.update,
              institutionId: tenantId,
            };
            queryArgs.create = {
              ...queryArgs.create,
              institutionId: tenantId,
            };
            sanitizeNestedWrites(model, queryArgs.update, tenantId);
            sanitizeNestedWrites(model, queryArgs.create, tenantId);
          }

          if (operation === 'create') {
            queryArgs.data = { ...queryArgs.data, institutionId: tenantId };
            sanitizeNestedWrites(model, queryArgs.data, tenantId);
          }

          if (operation === 'createMany') {
            const rows = Array.isArray(queryArgs.data)
              ? queryArgs.data
              : [queryArgs.data];
            queryArgs.data = rows.map((row: any) => ({
              ...row,
              institutionId: tenantId,
            }));
            for (const row of queryArgs.data) {
              sanitizeNestedWrites(model, row, tenantId);
            }
          }

          const result = await query(queryArgs);

          if (TENANT_RESULT_CHECK_OPERATIONS.has(operation)) {
            assertTenantOwnership(result, tenantId);
          }

          return result;
        },
      },
    },
  });
}
