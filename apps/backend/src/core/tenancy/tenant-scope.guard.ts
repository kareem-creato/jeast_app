import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { TenantContextService } from './tenant-context.service';

/**
 * Requires a JWT-verified actor and the matching tenant context established by
 * TenancyMiddleware. Controllers never select a tenant from request data.
 */
@Injectable()
export class TenantScopeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    TenantContextService.requireActorScope(request.user ?? {});
    return true;
  }
}
