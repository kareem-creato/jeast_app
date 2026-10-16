import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { TenantContextService } from './tenant-context.service';
import * as jwt from 'jsonwebtoken';

@Injectable()
export class TenancyMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    let tenantId: string | undefined = undefined;
    let userId: string | undefined = undefined;

    // 1. Try extracting tenant from JWT token if Bearer authorization header is present
    const authHeader = req.headers['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      try {
        const decoded = jwt.decode(token) as any;
        if (decoded && decoded.institutionId) {
          tenantId = decoded.institutionId;
          userId = decoded.sub;
        }
      } catch (err) {
        // Fallback if token decoding fails
      }
    }

    // 2. Fallback to x-institution-id header if JWT not present
    if (!tenantId) {
      tenantId = req.headers['x-institution-id'] as string;
    }

    // 3. Fallback to default demo tenant if unauthenticated public access
    if (!tenantId) {
      tenantId = 'inst_default_1001';
    }

    TenantContextService.runWithTenant({ institutionId: tenantId, userId }, () => {
      next();
    });
  }
}
