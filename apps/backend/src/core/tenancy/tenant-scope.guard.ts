import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { TenantContextService } from './tenant-context.service';

/**
 * Requires a JWT-verified actor from JwtAuthGuard and binds the request tenant
 * scope to that actor before services read tenant context.
 */
@Injectable()
export class TenantScopeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const actor = request.user ?? {};
    TenantContextService.setActor(actor);
    TenantContextService.requireActorScope(actor);
    return true;
  }
}
