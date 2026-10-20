import { getBcryptRounds } from './bcrypt-rounds';

describe('getBcryptRounds', () => {
  it('defaults to production-safe cost 12', () => {
    expect(getBcryptRounds({} as NodeJS.ProcessEnv)).toBe(12);
  });

  it('allows cost 4 only in Jest/test mode', () => {
    expect(
      getBcryptRounds({
        NODE_ENV: 'test',
        BCRYPT_ROUNDS: '4',
      } as NodeJS.ProcessEnv),
    ).toBe(4);
    expect(() =>
      getBcryptRounds({
        NODE_ENV: 'production',
        BCRYPT_ROUNDS: '4',
      } as NodeJS.ProcessEnv),
    ).toThrow('at least 10');
  });

  it('rejects invalid or unsupported costs', () => {
    for (const value of ['3', '32', '4.5', 'abc']) {
      expect(() =>
        getBcryptRounds({
          NODE_ENV: 'test',
          BCRYPT_ROUNDS: value,
        } as NodeJS.ProcessEnv),
      ).toThrow();
    }
  });
});
