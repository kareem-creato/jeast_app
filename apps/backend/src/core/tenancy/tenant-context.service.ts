import { ForbiddenException, Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface TenantStore {
  institutionId?: string;
  userId?: string;
  /** Explicit opt-in for public/system flows; never derived from client input. */
  system?: boolean;
}

export interface AuthenticatedTenantActor {
  userId: string;
  institutionId: string;
  role: string;
}

@Injectable()
export class TenantContextService {
  private static readonly asyncLocalStorage =
    new AsyncLocalStorage<TenantStore>();

  static runWithTenant<T>(store: TenantStore, callback: () => T): T {
    return this.asyncLocalStorage.run(store, callback);
  }

  /** Runs a lookup that must precede any authenticated tenant identity. */
  static runAsSystem<T>(callback: () => T): T {
    return this.asyncLocalStorage.run({ system: true }, callback);
  }

  /** Marks an already-initialized request store as an explicit system flow. */
  static markSystem(): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      throw new ForbiddenException('No tenant scope initialized');
    }
    store.system = true;
  }

  static isSystemScope(): boolean {
    return this.asyncLocalStorage.getStore()?.system === true;
  }

  static getTenantId(): string | undefined {
    const store = this.asyncLocalStorage.getStore();
    return store?.institutionId;
  }

  static getUserId(): string | undefined {
    return this.asyncLocalStorage.getStore()?.userId;
  }

  static requireActorScope(actor: Partial<AuthenticatedTenantActor>): {
    institutionId: string;
    actorId: string;
  } {
    const context = this.asyncLocalStorage.getStore();
    if (
      !context?.institutionId ||
      !context.userId ||
      !actor.userId ||
      !actor.institutionId ||
      context.institutionId !== actor.institutionId ||
      context.userId !== actor.userId
    ) {
      throw new ForbiddenException('تعذر التحقق من نطاق المؤسسة للحساب الحالي');
    }

    return { institutionId: context.institutionId, actorId: context.userId };
  }

  static setTenantId(institutionId: string): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      throw new ForbiddenException('No tenant scope initialized');
    }
    store.institutionId = institutionId;
  }

  /** Binds the request scope to a JWT-verified actor. */
  static setActor(actor: Partial<AuthenticatedTenantActor>): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      throw new ForbiddenException('No tenant scope initialized');
    }
    if (actor.userId) store.userId = actor.userId;
    if (actor.institutionId) store.institutionId = actor.institutionId;
  }
}
