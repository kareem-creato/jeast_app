import { ForbiddenException, Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface TenantStore {
  institutionId?: string;
  userId?: string;
}

export interface AuthenticatedTenantActor {
  userId: string;
  institutionId: string;
  role: string;
}

@Injectable()
export class TenantContextService {
  private static readonly asyncLocalStorage = new AsyncLocalStorage<TenantStore>();

  static runWithTenant<T>(store: TenantStore, callback: () => T): T {
    return this.asyncLocalStorage.run(store, callback);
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
    if (store) {
      store.institutionId = institutionId;
    }
  }
}
