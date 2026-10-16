import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';

@Injectable()
export class AiAssistantPrivacyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('يتطلب الوصول توثيق حساب الطالب أولاً');
    }

    // Least Privilege Student Privacy Protection:
    // Faculty & Institution Admin tokens are STRICTLY FORBIDDEN from reading or interacting with Student Private AI Data.
    if (user.role !== Role.STUDENT) {
      throw new ForbiddenException(
        'حماية الخصوصية: غير مصرح لحساب الإدارة أو الدكتور بالوصول لبيانات تفاعلات المساعد الذكي الخاصة بالطالب',
      );
    }

    return true;
  }
}
