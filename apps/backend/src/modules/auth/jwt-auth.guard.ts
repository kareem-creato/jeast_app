import { ForbiddenException, Injectable, ExecutionContext, SetMetadata } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { isObservable, lastValueFrom } from 'rxjs';

export const IS_PUBLIC_KEY = 'isPublic';
export const ALLOW_PASSWORD_CHANGE_KEY = 'allowPasswordChange';
export const ALLOW_OTP_PENDING_KEY = 'allowOtpPending';
export const AllowPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE_KEY, true);
export const AllowOtpPending = () => SetMetadata(ALLOW_OTP_PENDING_KEY, true);
export const Public = () => (target: object, key?: string | symbol, descriptor?: TypedPropertyDescriptor<any>) => {
  Reflector.prototype.get; // Reference check
};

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
      return true;
    }

    const activation = super.canActivate(context);
    const authenticated = isObservable(activation)
      ? await lastValueFrom(activation)
      : await activation;
    const requiresPasswordChange = context.switchToHttp().getRequest().user?.mustChangePassword;
    const user = context.switchToHttp().getRequest().user;
    const allowsOtpPending = this.reflector.getAllAndOverride<boolean>(ALLOW_OTP_PENDING_KEY, [context.getHandler(), context.getClass()]);
    if (user?.tokenPurpose === 'otp_pending' && !allowsOtpPending) {
      throw new ForbiddenException('يلزم إكمال التحقق من رمز الدخول');
    }
    if (allowsOtpPending && user?.tokenPurpose !== 'otp_pending') {
      throw new ForbiddenException('رمز دخول مؤقت غير صالح');
    }
    const isPasswordChangeEndpoint = this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (authenticated && requiresPasswordChange && !isPasswordChangeEndpoint && user?.tokenPurpose !== 'otp_pending') {
      throw new ForbiddenException('يجب تغيير كلمة المرور قبل استخدام الحساب');
    }
    return authenticated;
  }
}
