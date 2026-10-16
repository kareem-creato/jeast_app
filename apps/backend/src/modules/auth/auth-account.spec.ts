import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { BadRequestException } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { PrismaService } from '../../core/database/prisma.service';

describe('AuthService account identities', () => {
  let auth: AuthService;
  const institution = {
    id: 'institution-1',
    slug: 'jeasr-demo',
    name: 'Jeasr Demo',
    organizationEmail: null,
    organizationEmailVerified: false,
  };
  const user = {
    id: 'student-1',
    email: 'student@example.com',
    accountCode: 'STU-AB12CD34EF',
    passwordHash: '',
    name: 'Test Student',
    role: Role.STUDENT,
    status: UserStatus.ACTIVE,
    emailVerified: true,
    googleId: null,
    avatarUrl: null,
    institutionId: institution.id,
    departmentId: null,
    academicLevelId: null,
  };
  const prisma = {
    institution: {
      findUnique: jest.fn().mockResolvedValue(institution),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    user: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  };
  const emailService = { sendOtpEmail: jest.fn().mockResolvedValue(true) };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.institution.findFirst.mockResolvedValue(null);
    user.passwordHash = await bcrypt.hash('correct-password', 4);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: { sign: jest.fn().mockReturnValue('test-token') } },
        { provide: EmailService, useValue: emailService },
      ],
    }).compile();
    auth = module.get(AuthService);
  });

  it('allows login with the generated account code and enforces the selected role', async () => {
    prisma.user.findFirst.mockResolvedValue(user);
    const result = await auth.login({
      institutionSlug: institution.slug,
      email: user.accountCode,
      password: 'correct-password',
      role: Role.STUDENT,
    });

    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: {
        institutionId: institution.id,
        OR: [
          { email: user.accountCode.toLowerCase() },
          { accountCode: user.accountCode },
          { institutionalEmail: user.accountCode.toLowerCase(), institutionalEmailVerified: true },
        ],
      },
    });
    expect(result.user.accountCode).toBe(user.accountCode);

    await expect(auth.login({
      institutionSlug: institution.slug,
      email: user.accountCode,
      password: 'correct-password',
      role: Role.FACULTY,
    })).rejects.toThrow('نوع الحساب المحدد لا يطابق هذا الحساب');
  });

  it('does not allow the legacy registration route to create elevated roles', async () => {
    const previousFlag = process.env.SELF_REGISTRATION_ENABLED;
    process.env.SELF_REGISTRATION_ENABLED = 'true';
    try {
    await expect(auth.register({
      institutionSlug: institution.slug,
      name: 'Unexpected Admin',
      email: 'admin@example.com',
      password: 'correct-password',
      role: Role.ADMIN,
    })).rejects.toThrow(BadRequestException);
    await expect(auth.register({
      institutionSlug: institution.slug,
      name: 'Unexpected Faculty',
      email: 'faculty@example.com',
      password: 'correct-password',
      role: Role.FACULTY,
    })).rejects.toThrow(BadRequestException);
    } finally {
      if (previousFlag === undefined) delete process.env.SELF_REGISTRATION_ENABLED;
      else process.env.SELF_REGISTRATION_ENABLED = previousFlag;
    }
  });

  it('generates distinct role-prefixed codes for student and faculty accounts', () => {
    const studentCode = (auth as any).createAccountCode(Role.STUDENT);
    const facultyCode = (auth as any).createAccountCode(Role.FACULTY);
    expect(studentCode).toMatch(/^STU-[A-F0-9]{10}$/);
    expect(facultyCode).toMatch(/^FAC-[A-F0-9]{10}$/);
    expect((auth as any).createAccountCode(Role.ADMIN)).toBeNull();
  });

  it('sends a separate verification code before linking a campus email', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...user, institution });
    prisma.user.update.mockResolvedValue({});
    const result = await auth.sendInstitutionalEmailOtp('student-1', { email: 'Student@university.edu' });

    expect(result.success).toBe(true);
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: user.id },
      data: expect.objectContaining({
        institutionalEmailPending: 'student@university.edu',
        institutionalEmailOtpHash: expect.any(String),
        institutionalEmailOtpExpires: expect.any(Date),
      }),
    }));
    expect(emailService.sendOtpEmail).toHaveBeenCalledWith('student@university.edu', expect.any(String), user.name);
  });
});
