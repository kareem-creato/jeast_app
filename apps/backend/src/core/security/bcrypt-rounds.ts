export function getBcryptRounds(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.BCRYPT_ROUNDS?.trim();
  const rounds = raw ? Number(raw) : 12;
  if (!Number.isInteger(rounds) || rounds < 4 || rounds > 31) {
    throw new Error('BCRYPT_ROUNDS must be an integer between 4 and 31.');
  }
  if (env.NODE_ENV !== 'test' && rounds < 10) {
    throw new Error('BCRYPT_ROUNDS must be at least 10 outside NODE_ENV=test.');
  }
  return rounds;
}
