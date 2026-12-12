import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { EmailService } from './email.service';
import { ResendConfigService } from './resend.config';
import { ResendEmailAdapter } from './resend-email.adapter';
import { JwtStrategy } from './jwt.strategy';
import { PrismaService } from '../../core/database/prisma.service';
import { getAuthLimits } from './auth-limits';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from './jwt-config';
import { OtpLoginService } from './otp-login.service';
import { OtpRateLimits } from './otp-rate-limits';
import { OtpSendLifecycleService } from './otp-send-lifecycle';
import {
  OtpProofIngestionPrismaService,
  OtpRecoveryExecutionPrismaService,
} from './otp-recovery-database.service';
import { OtpRecoveryProofService } from './otp-recovery-proof.service';

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret === 'super-secret-jwt-key-jeasr-2026') {
  throw new Error(
    'JWT_SECRET must be configured with a private, high-entropy value before starting the backend.',
  );
}

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({
      secret: jwtSecret,
      signOptions: {
        algorithm: JWT_ALGORITHM,
        expiresIn: getAuthLimits().jwtExpiresIn as any,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    EmailService,
    ResendConfigService,
    ResendEmailAdapter,
    JwtStrategy,
    PrismaService,
    OtpLoginService,
    OtpRateLimits,
    OtpSendLifecycleService,
    OtpProofIngestionPrismaService,
    OtpRecoveryExecutionPrismaService,
    OtpRecoveryProofService,
  ],
  exports: [AuthService, EmailService, JwtModule, PassportModule],
})
export class AuthModule {}
