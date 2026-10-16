import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface TenantStore {
  institutionId?: string;
  userId?: string;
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

  static setTenantId(institutionId: string): void {
    const store = this.asyncLocalStorage.getStore();
    if (store) {
      store.institutionId = institutionId;
    }
  }
}
