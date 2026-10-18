import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../core/database/prisma.service';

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
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload || !payload.sub || !payload.institutionId) {
      throw new UnauthorizedException(
        'Invalid token payload or missing tenant context',
      );
    }

    const account = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { tokenVersion: true, mustChangePassword: true, status: true },
    });
    if (
      !account ||
      account.status !== 'ACTIVE' ||
      (payload.tokenVersion ?? 0) !== account.tokenVersion
    ) {
      throw new UnauthorizedException('Session expired. Please sign in again.');
    }

    return {
      id: payload.sub,
      userId: payload.sub,
      email: payload.email,
      role: payload.role,
      institutionId: payload.institutionId,
      institutionSlug: payload.institutionSlug,
      tokenVersion: account.tokenVersion,
      mustChangePassword: account.mustChangePassword,
      tokenPurpose: payload.purpose ?? 'access',
      otpChallengeId: payload.otpChallengeId,
    };
  }
}
