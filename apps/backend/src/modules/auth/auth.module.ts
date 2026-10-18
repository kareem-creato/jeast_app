import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { EmailService } from './email.service';
import { JwtStrategy } from './jwt.strategy';
import { PrismaService } from '../../core/database/prisma.service';
import { getAuthLimits } from './auth-limits';
import { OtpLoginService } from './otp-login.service';

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret === 'super-secret-jwt-key-jeasr-2026') {
  throw new Error('JWT_SECRET must be configured with a private, high-entropy value before starting the backend.');
}

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({
      secret: jwtSecret,
      signOptions: { expiresIn: getAuthLimits().jwtExpiresIn as any },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, EmailService, JwtStrategy, PrismaService, OtpLoginService],
  exports: [AuthService, EmailService, JwtModule, PassportModule],
})
export class AuthModule {}

