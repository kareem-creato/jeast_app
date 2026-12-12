import { ForbiddenException, RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { Role } from '@prisma/client';
import { InstitutionAdminController } from './institution-admin.controller';
import { InstitutionAdminService } from './institution-admin.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { ROLES_KEY } from '../auth/roles.decorator';
import { TenantScopeGuard } from '../../core/tenancy/tenant-scope.guard';

describe('FC-02 institution identity endpoint', () => {
  const admin = {
    userId: 'admin-a',
    institutionId: 'institution-a',
    role: Role.ADMIN,
  };
  const institution = {
    id: 'institution-a',
    name: 'Campus A',
    slug: 'campus-a',
  };
  const prisma = { user: { findUnique: jest.fn() } };
  let service: InstitutionAdminService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue({
      role: Role.ADMIN,
      institutionId: 'institution-a',
      institution,
    });
    service = new InstitutionAdminService(prisma as any);
  });

  it('returns only the authenticated admin institution identity', async () => {
    await expect(service.getInstitutionIdentity(admin)).resolves.toEqual({
      id: 'institution-a',
      name: 'Campus A',
      slug: 'campus-a',
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'admin-a' },
      select: {
        role: true,
        institutionId: true,
        institution: { select: { id: true, name: true, slug: true } },
      },
    });
  });

  it.each([Role.STUDENT, Role.FACULTY])(
    'rejects %s before loading institution identity',
    async (role) => {
      await expect(
        service.getInstitutionIdentity({ ...admin, role }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    },
  );

  it('rejects a database membership that differs from the authenticated tenant', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      role: Role.ADMIN,
      institutionId: 'institution-b',
      institution: { ...institution, id: 'institution-b' },
    });
    await expect(
      service.getInstitutionIdentity(admin),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects missing or incomplete institution membership', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.getInstitutionIdentity(admin),
    ).rejects.toBeInstanceOf(ForbiddenException);

    prisma.user.findUnique.mockResolvedValueOnce({
      role: Role.ADMIN,
      institutionId: 'institution-a',
      institution: null,
    });
    await expect(
      service.getInstitutionIdentity(admin),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires authentication, tenant scope, and ADMIN role at the controller route', () => {
    const handler = InstitutionAdminController.prototype.getInstitutionIdentity;
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('identity');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
      JwtAuthGuard,
      TenantScopeGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([Role.ADMIN]);
  });
});
