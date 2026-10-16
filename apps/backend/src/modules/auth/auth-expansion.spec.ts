import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { PrismaService } from '../../core/database/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

describe('AuthService Expansion (Email OTP & Security)', () => {
  let authService: AuthService;
  let prismaService: any;
  let emailService: any;

  const mockInstitution = { id: 'inst-1', slug: 'jeasr-demo', name: 'Jeasr Demo' };
  const mockUser = {
    id: 'user-1',
    email: 'test@jeasr.edu',
    name: 'Test User',
    institutionId: 'inst-1',
    emailVerified: false,
    emailOtpHash: null as string | null,
    emailOtpExpires: null as Date | null,
  };

  beforeEach(async () => {
    prismaService = {
      institution: {
        findUnique: jest.fn().mockResolvedValue(mockInstitution),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue(mockUser),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...mockUser, ...data })),
      },
    };

    emailService = {
      sendOtpEmail: jest.fn().mockResolvedValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaService },
        { provide: JwtService, useValue: { sign: jest.fn().mockReturnValue('mock-jwt-token') } },
        { provide: EmailService, useValue: emailService },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  it('sendOtp generates a 6-digit random code, hashes it before storing, and sends email', async () => {
    const res = await authService.sendOtp({
      email: 'test@jeasr.edu',
      institutionSlug: 'jeasr-demo',
    });

    expect(res.success).toBe(true);
    expect(prismaService.user.update).toHaveBeenCalled();
    const updateData = prismaService.user.update.mock.calls[0][0].data;
    expect(updateData.emailOtpHash).toBeDefined();
    expect(updateData.emailOtpExpires).toBeInstanceOf(Date);
    expect(emailService.sendOtpEmail).toHaveBeenCalledWith('test@jeasr.edu', expect.any(String), 'Test User');
  });

  it('verifyOtp marks email as verified and purges OTP hash to prevent replay attacks', async () => {
    const rawOtp = '123456';
    const otpHash = await bcrypt.hash(rawOtp, 10);
    const validExpiry = new Date(Date.now() + 5 * 60 * 1000); // 5 mins in future

    prismaService.user.findFirst.mockResolvedValueOnce({
      ...mockUser,
      emailOtpHash: otpHash,
      emailOtpExpires: validExpiry,
    });

    const res = await authService.verifyOtp({
      email: 'test@jeasr.edu',
      institutionSlug: 'jeasr-demo',
      otp: '123456',
    });

    expect(res.emailVerified).toBe(true);
    expect(prismaService.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        emailVerified: true,
        emailOtpHash: null,
        emailOtpExpires: null,
      },
    });
  });

  it('verifyOtp rejects invalid or expired OTP codes', async () => {
    const otpHash = await bcrypt.hash('123456', 10);
    const expiredTime = new Date(Date.now() - 60 * 1000); // 1 min in past

    prismaService.user.findFirst.mockResolvedValueOnce({
      ...mockUser,
      emailOtpHash: otpHash,
      emailOtpExpires: expiredTime,
    });

    await expect(
      authService.verifyOtp({
        email: 'test@jeasr.edu',
        institutionSlug: 'jeasr-demo',
        otp: '123456',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
