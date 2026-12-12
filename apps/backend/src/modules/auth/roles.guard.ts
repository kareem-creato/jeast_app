import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const { user, url, method } = request;

    if (!user || !user.role) {
      this.logger.warn(
        `[RolesGuard Audit] REJECTED - Missing user or role context on ${method} ${url}`,
      );
      throw new ForbiddenException('Access denied: User role not identified');
    }

    const userRoleStr = (user.role as string).toUpperCase().trim();
    const normalizedRequiredRoles = requiredRoles.map((r) =>
      (r as string).toUpperCase().trim(),
    );

    // Single Canonical Model: ADMIN, FACULTY, STUDENT
    const hasRole = normalizedRequiredRoles.includes(userRoleStr);

    if (process.env.NODE_ENV !== 'production') {
      this.logger.debug(
        `[RolesGuard Audit] User: ${user.userId || user.sub} | Token Role: "${user.role}" | Normalized Role: "${userRoleStr}" | Required Roles: [${normalizedRequiredRoles.join(', ')}] | Endpoint: ${method} ${url} | Granted: ${hasRole}`,
      );
    }

    if (!hasRole) {
      this.logger.warn(
        `[RolesGuard Audit] REJECTED - User ${user.userId || user.sub} with role "${userRoleStr}" attempted to access ${method} ${url} (Requires: [${normalizedRequiredRoles.join(', ')}])`,
      );
      throw new ForbiddenException(
        `Access denied: Requires one of [${normalizedRequiredRoles.join(', ')}] roles`,
      );
    }

    return true;
  }
}
