import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
import { createTenantPrismaClient, validateSchemaTenancy } from '../tenancy/tenant.extension';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  public tenantClient: ReturnType<typeof createTenantPrismaClient>;

  constructor() {
    super();
    this.tenantClient = createTenantPrismaClient(this);
  }

  async onModuleInit() {
    // Assert multi-tenancy rules against Prisma schema DMMF on startup
    validateSchemaTenancy(Prisma.dmmf);
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
