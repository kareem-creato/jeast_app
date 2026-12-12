import {
  ForbiddenException,
  Injectable,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { isObservable, lastValueFrom } from 'rxjs';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';

export const IS_PUBLIC_KEY = 'isPublic';
export const ALLOW_PASSWORD_CHANGE_KEY = 'allowPasswordChange';
export const ALLOW_OTP_PENDING_KEY = 'allowOtpPending';
export const AllowPasswordChange = () =>
  SetMetadata(ALLOW_PASSWORD_CHANGE_KEY, true);
export const AllowOtpPending = () => SetMetadata(ALLOW_OTP_PENDING_KEY, true);
/** Declares a route that intentionally bypasses JwtAuthGuard. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      // Public flows have no verified actor. They must explicitly opt into the
      // unscoped client and derive their own tenant from validated inputs.
      TenantContextService.markSystem();
      return true;
    }

    const activation = super.canActivate(context);
    const authenticated = isObservable(activation)
      ? await lastValueFrom(activation)
      : await activation;
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (authenticated && user) {
      // The tenant scope is bound to the verified database-backed identity,
      // never to request headers or unverified token claims.
      TenantContextService.setActor(user);
      TenantContextService.requireActorScope(user);
    }
    const requiresPasswordChange = user?.mustChangePassword;
    const allowsOtpPending = this.reflector.getAllAndOverride<boolean>(
      ALLOW_OTP_PENDING_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (user?.tokenPurpose === 'otp_pending' && !allowsOtpPending) {
      throw new ForbiddenException('يلزم إكمال التحقق من رمز الدخول');
    }
    if (allowsOtpPending && user?.tokenPurpose !== 'otp_pending') {
      throw new ForbiddenException('رمز دخول مؤقت غير صالح');
    }
    const isPasswordChangeEndpoint = this.reflector.getAllAndOverride<boolean>(
      ALLOW_PASSWORD_CHANGE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (
      authenticated &&
      requiresPasswordChange &&
      !isPasswordChangeEndpoint &&
      user?.tokenPurpose !== 'otp_pending'
    ) {
      throw new ForbiddenException('يجب تغيير كلمة المرور قبل استخدام الحساب');
    }
    return authenticated;
  }
}
