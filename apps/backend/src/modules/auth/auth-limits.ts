export interface AuthLimits {
  loginWindowMs: number;
  accountFailureLimit: number;
  ipFailureLimit: number;
  minLoginResponseMs: number;
  changePasswordFailureLimit: number;
  jwtExpiresIn: string;
  loginEventRetentionMonths: number;
}

function positiveInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

export function getAuthLimits(): AuthLimits {
  const windowMinutes = positiveInteger('LOGIN_WINDOW_MINUTES', 15);
  return {
    loginWindowMs: windowMinutes * 60_000,
    accountFailureLimit: positiveInteger('LOGIN_IDENTITY_FAILURE_LIMIT', 5),
    ipFailureLimit: positiveInteger('LOGIN_IP_FAILURE_LIMIT', 20),
    minLoginResponseMs: positiveInteger('LOGIN_MIN_RESPONSE_MS', 500),
    changePasswordFailureLimit: positiveInteger(
      'CHANGE_PASSWORD_FAILURE_LIMIT',
      5,
    ),
    jwtExpiresIn: process.env.JWT_EXPIRES_IN?.trim() || '30m',
    loginEventRetentionMonths: positiveInteger(
      'LOGIN_EVENT_RETENTION_MONTHS',
      12,
    ),
  };
}
