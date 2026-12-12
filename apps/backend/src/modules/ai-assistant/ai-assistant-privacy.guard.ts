import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Role } from '@prisma/client';

@Injectable()
export class AiAssistantPrivacyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('يتطلب الوصول توثيق حساب الطالب أولاً');
    }

    // The assistant stores each user's own session; institution admins never interact with student sessions.
    if (![Role.STUDENT, Role.FACULTY].includes(user.role)) {
      throw new ForbiddenException(
        'حماية الخصوصية: المساعد متاح للطلاب وأعضاء هيئة التدريس فقط.',
      );
    }

    return true;
  }
}
