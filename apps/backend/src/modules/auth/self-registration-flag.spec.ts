import { ForbiddenException, GoneException, NotFoundException } from '@nestjs/common';
import { AuthService } from './auth.service';

describe('AuthService self-registration feature flag', () => {
  const previousFlag = process.env.SELF_REGISTRATION_ENABLED;
  const prisma = {
    institution: { findUnique: jest.fn() },
  } as any;
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(prisma, {} as any, {} as any);
  });

  afterAll(() => {
    if (previousFlag === undefined)
      delete process.env.SELF_REGISTRATION_ENABLED;
    else process.env.SELF_REGISTRATION_ENABLED = previousFlag;
  });

  it('blocks faculty, student, and legacy student self-registration by default before database access', async () => {
    delete process.env.SELF_REGISTRATION_ENABLED;

    await expect(service.registerFaculty({} as any)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.registerStudent({} as any)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.register({} as any)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.registerInstitution({} as any)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.institution.findUnique).not.toHaveBeenCalled();
  });

  it('allows only the dedicated registration paths when explicitly enabled and keeps the legacy path retired', async () => {
    process.env.SELF_REGISTRATION_ENABLED = 'true';
    prisma.institution.findUnique.mockResolvedValue(null);

    await expect(
      service.registerFaculty({ institutionSlug: 'missing' } as any),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.registerStudent({ institutionSlug: 'missing' } as any),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.register({ institutionSlug: 'missing' } as any),
    ).rejects.toThrow(GoneException);
    expect(prisma.institution.findUnique).toHaveBeenCalledTimes(2);
  });
});
