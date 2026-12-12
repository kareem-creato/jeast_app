import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../core/database/prisma.service';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';
import { hasPendingEmailVerification } from './email-verification-state';
import {
  JWT_ALGORITHM,
  JWT_AUDIENCE,
  JWT_ISSUER,
} from './jwt-config';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  institutionId: string;
  institutionSlug: string;
  tokenVersion?: number;
  purpose?: string;
  otpChallengeId?: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret || jwtSecret === 'super-secret-jwt-key-jeasr-2026') {
      throw new Error(
        'JWT_SECRET must be configured with a private, high-entropy value before starting the backend.',
      );
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret,
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload || !payload.sub || !payload.institutionId) {
      throw new UnauthorizedException(
        'Invalid token payload or missing tenant context',
      );
    }

    if (payload.purpose && payload.purpose !== 'otp_pending') {
      throw new UnauthorizedException('Invalid token purpose');
    }
    if (payload.purpose === 'otp_pending' && !payload.otpChallengeId) {
      throw new UnauthorizedException('Invalid pending token');
    }

    // The account lookup predates any verified request actor. It must run in an
    // explicit system scope; the tenant is still proven by comparing the row
    // returned from the database with the signed claim below.
    const account = await TenantContextService.runAsSystem(() =>
      this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          tokenVersion: true,
          mustChangePassword: true,
          status: true,
          role: true,
          institutionId: true,
          emailVerified: true,
          emailOtpHash: true,
          emailOtpExpires: true,
          institution: { select: { slug: true } },
        },
      }),
    );
    if (
      !account ||
      account.status !== 'ACTIVE' ||
      (payload.tokenVersion ?? 0) !== account.tokenVersion ||
      account.role !== payload.role ||
      account.institutionId !== payload.institutionId
    ) {
      throw new UnauthorizedException('Session expired. Please sign in again.');
    }
    if (hasPendingEmailVerification(account)) {
      throw new UnauthorizedException('Email verification required.');
    }

    return {
      id: payload.sub,
      userId: payload.sub,
      email: payload.email,
      role: account.role,
      institutionId: account.institutionId,
      institutionSlug: account.institution?.slug ?? payload.institutionSlug,
      tokenVersion: account.tokenVersion,
      mustChangePassword: account.mustChangePassword,
      tokenPurpose: payload.purpose === 'otp_pending' ? 'otp_pending' : 'access',
      otpChallengeId: payload.otpChallengeId,
    };
  }
}
