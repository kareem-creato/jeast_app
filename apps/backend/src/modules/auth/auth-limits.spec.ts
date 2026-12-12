import { getAuthLimits } from './auth-limits';

describe('auth environment limits', () => {
  const names = [
    'LOGIN_IDENTITY_FAILURE_LIMIT',
    'LOGIN_IP_FAILURE_LIMIT',
    'LOGIN_WINDOW_MINUTES',
    'LOGIN_MIN_RESPONSE_MS',
    'CHANGE_PASSWORD_FAILURE_LIMIT',
    'JWT_EXPIRES_IN',
    'LOGIN_EVENT_RETENTION_MONTHS',
    'OTP_VERIFY_FAILURE_LIMIT',
    'OTP_VERIFY_WINDOW_MINUTES',
    'OTP_RESEND_COOLDOWN_SECONDS',
    'OTP_SEND_MAX_PER_HOUR',
  ];
  const old = Object.fromEntries(
    names.map((name) => [name, process.env[name]]),
  );
  afterEach(() => {
    for (const name of names) {
      if (old[name] === undefined) delete process.env[name];
      else process.env[name] = old[name]!;
    }
  });

  it('uses documented defaults', () => {
    names.forEach((name) => delete process.env[name]);
    expect(getAuthLimits()).toEqual({
      loginWindowMs: 900_000,
      accountFailureLimit: 5,
      ipFailureLimit: 20,
      minLoginResponseMs: 500,
      changePasswordFailureLimit: 5,
      jwtExpiresIn: '30m',
      loginEventRetentionMonths: 12,
      otpVerificationFailureLimit: 5,
      otpVerificationWindowMs: 900_000,
      otpSendCooldownMs: 60_000,
      otpSendMaxPerHour: 5,
    });
  });

  it('reads overrides from environment and rejects invalid numeric values', () => {
    process.env.LOGIN_IDENTITY_FAILURE_LIMIT = '7';
    process.env.LOGIN_WINDOW_MINUTES = '9';
    process.env.LOGIN_MIN_RESPONSE_MS = '750';
    process.env.CHANGE_PASSWORD_FAILURE_LIMIT = '3';
    process.env.JWT_EXPIRES_IN = '45m';
    process.env.LOGIN_EVENT_RETENTION_MONTHS = '18';
    process.env.OTP_VERIFY_FAILURE_LIMIT = '7';
    process.env.OTP_VERIFY_WINDOW_MINUTES = '20';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '90';
    process.env.OTP_SEND_MAX_PER_HOUR = '3';
    expect(getAuthLimits()).toMatchObject({
      accountFailureLimit: 7,
      loginWindowMs: 540_000,
      minLoginResponseMs: 750,
      changePasswordFailureLimit: 3,
      jwtExpiresIn: '45m',
      loginEventRetentionMonths: 18,
      otpVerificationFailureLimit: 7,
      otpVerificationWindowMs: 1_200_000,
      otpSendCooldownMs: 90_000,
      otpSendMaxPerHour: 3,
    });
    process.env.LOGIN_IP_FAILURE_LIMIT = '0';
    expect(() => getAuthLimits()).toThrow('LOGIN_IP_FAILURE_LIMIT');
    process.env.LOGIN_IP_FAILURE_LIMIT = '20';
    process.env.OTP_VERIFY_FAILURE_LIMIT = '0';
    expect(() => getAuthLimits()).toThrow('OTP_VERIFY_FAILURE_LIMIT');
  });
});
