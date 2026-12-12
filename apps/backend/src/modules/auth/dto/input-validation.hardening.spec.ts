import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Role } from '@prisma/client';
import {
  GoogleAuthDto,
  VerifyLinkEmailDto,
  VerifyOtpDto,
} from './auth-expansion.dto';
import { RegisterStudentDto } from './registration.dto';
import { LoginDto } from './login.dto';
import { HeartbeatDto } from '../../lecture/dto/lecture.dto';

describe('Production input validation', () => {
  it('rejects heartbeat durations outside the bounded range', () => {
    for (const durationSeconds of [0, -1, 3601, 999999]) {
      const dto = plainToInstance(HeartbeatDto, { durationSeconds });
      expect(validateSync(dto)).not.toHaveLength(0);
    }
    const valid = plainToInstance(HeartbeatDto, { durationSeconds: 60 });
    expect(validateSync(valid)).toHaveLength(0);
  });

  it('rejects arbitrary roles supplied to the public Google login endpoint', () => {
    const dto = plainToInstance(GoogleAuthDto, {
      idToken: 'token',
      institutionSlug: 'jeasr-demo',
      role: 'SUPER_ADMIN',
    });
    const errors = validateSync(dto);
    expect(errors.some((error) => error.property === 'role')).toBe(true);

    const valid = plainToInstance(GoogleAuthDto, {
      idToken: 'token',
      institutionSlug: 'jeasr-demo',
      deviceId: 'a'.repeat(43),
      role: Role.STUDENT,
    });
    expect(validateSync(valid)).toHaveLength(0);
  });

  it('treats deviceId as optional without skipping length checks when present', () => {
    const withoutDevice = plainToInstance(LoginDto, {
      institutionSlug: 'jeasr-demo',
      accountCode: 'ABC123',
      password: 'StrongPassword123!',
    });
    expect(validateSync(withoutDevice)).toHaveLength(0);

    const malformed = plainToInstance(LoginDto, {
      institutionSlug: 'jeasr-demo',
      accountCode: 'ABC123',
      password: 'StrongPassword123!',
      deviceId: 'short',
    });
    expect(validateSync(malformed).some((e) => e.property === 'deviceId')).toBe(
      true,
    );
  });

  it('requires exactly six digits for OTP codes', () => {
    for (const otp of ['12345', '1234567', 'abcdef', '12 345']) {
      expect(
        validateSync(plainToInstance(VerifyOtpDto, { otp })).length,
      ).toBeGreaterThan(0);
      expect(
        validateSync(plainToInstance(VerifyLinkEmailDto, {
          email: 'user@example.edu',
          otp,
        })).length,
      ).toBeGreaterThan(0);
    }
    expect(
      validateSync(
        plainToInstance(VerifyOtpDto, { otp: '123456' }),
      ),
    ).toHaveLength(0);
  });

  it('applies the service password policy at the DTO boundary', () => {
    const weak = plainToInstance(RegisterStudentDto, {
      institutionSlug: 'jeasr-demo',
      name: 'طالب',
      email: 'student@example.edu',
      password: 'password123',
      departmentId: 'dept',
      academicLevelId: 'level',
    });
    expect(validateSync(weak).some((e) => e.property === 'password')).toBe(
      true,
    );

    const strong = plainToInstance(RegisterStudentDto, {
      institutionSlug: 'jeasr-demo',
      name: 'طالب',
      email: 'student@example.edu',
      password: 'StrongPassword123!',
      departmentId: 'dept',
      academicLevelId: 'level',
    });
    expect(validateSync(strong)).toHaveLength(0);
  });
});
