export const PASSWORD_POLICY_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;

const COMMON_WEAK_PASSWORDS = new Set([
  '123456',
  '12345678',
  'password123!',
  'qwerty12345!',
]);

export function isStrongPassword(password: unknown): password is string {
  return (
    typeof password === 'string' &&
    PASSWORD_POLICY_REGEX.test(password) &&
    !COMMON_WEAK_PASSWORDS.has(password.toLowerCase())
  );
}
