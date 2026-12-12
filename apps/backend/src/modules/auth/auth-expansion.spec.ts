import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { PrismaService } from '../../core/database/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { getBcryptRounds } from '../../core/security/bcrypt-rounds';
import { OtpRateLimits } from './otp-rate-limits';
import { OtpSendLifecycleService } from './otp-send-lifecycle';

describe('AuthService Expansion (Email OTP & Security)', () => {
  let authService: AuthService;
  let prismaService: any;
  let emailService: any;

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
      user: {
        findFirst: jest.fn(),
        findUnique: jest.fn().mockResolvedValue(mockUser),
        update: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ ...mockUser, ...data }),
          ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    emailService = {
      sendOtpEmail: jest.fn().mockResolvedValue('ACCEPTED'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaService },
        {
          provide: JwtService,
          useValue: { sign: jest.fn().mockReturnValue('mock-jwt-token') },
        },
        { provide: EmailService, useValue: emailService },
        {
          provide: OtpRateLimits,
          useValue: {
            assertVerificationAllowed: jest.fn().mockResolvedValue(undefined),
            clearVerification: jest.fn().mockResolvedValue(undefined),
            reserveSend: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: OtpSendLifecycleService,
          useValue: {
            begin: jest.fn(async (input: any) => {
              await input.persist?.({ user: prismaService.user });
              return {
                attemptId: 'attempt-1',
                ownerId: 'owner-1',
                generation: 2,
                state: 'SENDING',
                purpose: input.purpose,
                subject: input.subject,
                recipient: input.recipient,
                aggregateKey: `otp-send:${input.subject}`,
                messageId: 'message-1@otp.jeasr.local',
              };
            }),
            finalize: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  it('sendOtp generates a 6-digit random code, hashes it before storing, and sends email', async () => {
    const res = await authService.sendOtp('user-1');

    expect(res.success).toBe(true);
    expect(prismaService.user.updateMany).toHaveBeenCalled();
    const updateData = prismaService.user.updateMany.mock.calls[0][0].data;
    expect(updateData.emailOtpHash).toBeDefined();
    expect(updateData.emailOtpExpires).toBeInstanceOf(Date);
    expect(emailService.sendOtpEmail).toHaveBeenCalledWith(
      'test@jeasr.edu',
      expect.any(String),
      'Test User',
      expect.objectContaining({
        attemptId: expect.any(String),
        ownerId: expect.any(String),
        generation: 2,
        state: 'SENDING',
        purpose: 'email',
        recipient: 'test@jeasr.edu',
      }),
    );
  });

  it('verifyOtp marks email as verified and purges OTP hash to prevent replay attacks', async () => {
    const rawOtp = '123456';
    const otpHash = await bcrypt.hash(rawOtp, getBcryptRounds());
    const validExpiry = new Date(Date.now() + 5 * 60 * 1000); // 5 mins in future

    prismaService.user.findUnique.mockResolvedValueOnce({
      ...mockUser,
      emailOtpHash: otpHash,
      emailOtpExpires: validExpiry,
    });

    const res = await authService.verifyOtp('user-1', { otp: '123456' });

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
    const otpHash = await bcrypt.hash('123456', getBcryptRounds());
    const expiredTime = new Date(Date.now() - 60 * 1000); // 1 min in past

    prismaService.user.findUnique.mockResolvedValueOnce({
      ...mockUser,
      emailOtpHash: otpHash,
      emailOtpExpires: expiredTime,
    });

    await expect(
      authService.verifyOtp('user-1', { otp: '123456' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('sends and verifies OTP for the authenticated account ID even when another account has the same email', async () => {
    const secondAccount = { ...mockUser, id: 'user-2', email: mockUser.email };
    prismaService.user.findUnique.mockImplementation(({ where }) =>
      Promise.resolve(where.id === 'user-2' ? secondAccount : mockUser),
    );
    await authService.sendOtp('user-2');
    expect(prismaService.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'user-2' },
    });
    expect(emailService.sendOtpEmail).toHaveBeenCalledWith(
      secondAccount.email,
      expect.any(String),
      secondAccount.name,
      expect.objectContaining({
        attemptId: expect.any(String),
        ownerId: expect.any(String),
        generation: 2,
        state: 'SENDING',
        purpose: 'email',
        recipient: secondAccount.email,
      }),
    );
    const sentOtp = emailService.sendOtpEmail.mock.calls[0][1];
    prismaService.user.findUnique.mockResolvedValueOnce({
      ...secondAccount,
      emailOtpHash: await bcrypt.hash(sentOtp, getBcryptRounds()),
      emailOtpExpires: new Date(Date.now() + 5 * 60 * 1000),
    });
    await authService.verifyOtp('user-2', { otp: sentOtp });
    expect(prismaService.user.update).toHaveBeenLastCalledWith({
      where: { id: 'user-2' },
      data: { emailVerified: true, emailOtpHash: null, emailOtpExpires: null },
    });
    expect(prismaService.user.findFirst).not.toHaveBeenCalled();
  });
});
