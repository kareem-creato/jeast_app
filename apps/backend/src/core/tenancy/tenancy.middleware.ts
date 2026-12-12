import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { TenantContextService } from './tenant-context.service';

/**
 * Establishes an empty async tenant scope for each request.
 *
 * Tenant identity is never derived from unverified JWT claims, client headers,
 * or a default tenant. JwtAuthGuard populates the scope from the database-backed
 * identity only after successful authentication.
 */
@Injectable()
export class TenancyMiddleware implements NestMiddleware {
  use(_req: Request, _res: Response, next: NextFunction) {
    TenantContextService.runWithTenant({ system: false }, () => {
      next();
    });
  }
}
