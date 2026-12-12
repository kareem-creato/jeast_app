import {
  AccountCodeCollisionError,
  createAccountCodeWithRetry,
  generateAccountCode,
  isValidAccountCode,
} from './account-code';

describe('account code generation and validation', () => {
  it('generates 10,000 distinct codes matching the required format', () => {
    const codes = Array.from({ length: 10_000 }, () => generateAccountCode());

    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.every((code) => isValidAccountCode(code))).toBe(true);
  });

  it.each([
    ['9 characters', 'Abc12D345'],
    ['11 characters', 'Abcd12E3456'],
    ['all lowercase letters', 'abcde12345'],
    ['special characters', 'Abcd!12345'],
    ['leading/trailing spaces', ' Abcd12345 '],
    ['wrong letter/digit counts', 'Abcdef1234'],
  ])('rejects %s', (_description, code) => {
    expect(isValidAccountCode(code)).toBe(false);
  });

  it('accepts five letters and five digits in mixed order with uppercase present', () => {
    expect(isValidAccountCode('A1b2C3d4E5')).toBe(true);
  });

  it('retries a unique collision and succeeds using the transaction client', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'code-row-1', code: 'B2c3D4e5F6' }]);
    const tx = { $queryRaw: query };
    const generate = jest
      .fn()
      .mockReturnValueOnce('A1b2C3d4E5')
      .mockReturnValueOnce('B2c3D4e5F6');

    await expect(
      createAccountCodeWithRetry(
        tx,
        {
          accountType: 'student',
          accountId: 'user-1',
          institutionId: 'inst-1',
        },
        { generate },
      ),
    ).resolves.toEqual({ id: 'code-row-1', code: 'B2c3D4e5F6' });

    expect(query).toHaveBeenCalledTimes(2);
  });

  it('stops after the retry limit with an explicit collision error', async () => {
    const query = jest.fn().mockResolvedValue([]);
    const generate = jest.fn().mockReturnValue('A1b2C3d4E5');
    const tx = { $queryRaw: query };

    await expect(
      createAccountCodeWithRetry(
        tx,
        {
          accountType: 'faculty',
          accountId: 'user-2',
          institutionId: 'inst-1',
        },
        { generate, maxAttempts: 3 },
      ),
    ).rejects.toBeInstanceOf(AccountCodeCollisionError);

    expect(query).toHaveBeenCalledTimes(3);
  });

  it('does not retry non-unique database errors', async () => {
    const query = jest
      .fn()
      .mockRejectedValue(new Error('database unavailable'));
    const tx = { $queryRaw: query };

    await expect(
      createAccountCodeWithRetry(tx, {
        accountType: 'student',
        accountId: 'user-3',
        institutionId: 'inst-1',
      }),
    ).rejects.toThrow('database unavailable');
    expect(query).toHaveBeenCalledTimes(1);
  });
});
