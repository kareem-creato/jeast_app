import * as bcrypt from 'bcryptjs';
import { UnauthorizedException } from '@nestjs/common';
import { FacultyDashboardService } from './faculty-dashboard.service';

describe('Faculty application status FC-01', () => {
  const passwordHash = bcrypt.hashSync('CorrectPassword123!', 4);
  const institution = { id: 'institution-1' };
  const faculty = {
    id: 'faculty-user-1',
    passwordHash,
    status: 'INACTIVE',
    institutionId: institution.id,
  };
  const submittedAt = new Date('2026-11-01T10:00:00.000Z');
  const rejectedAt = new Date('2026-11-02T10:00:00.000Z');

  let prisma: any;
  let service: FacultyDashboardService;

  beforeEach(() => {
    prisma = {
      institution: { findUnique: jest.fn().mockResolvedValue(institution) },
      user: { findFirst: jest.fn().mockResolvedValue(faculty) },
      facultyJoinRequest: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'request-1',
            status: 'REJECTED',
            createdAt: submittedAt,
            updatedAt: rejectedAt,
          },
        ]),
      },
      institutionAuditLog: {
        findMany: jest.fn().mockResolvedValue([
          {
            action: 'FACULTY_REJECTED',
            createdAt: rejectedAt,
            metadata: {
              targetFacultyId: faculty.id,
              joinRequestId: 'request-1',
              reason: 'المستندات غير مكتملة',
            },
          },
        ]),
      },
    };
    service = new FacultyDashboardService(prisma);
  });

  it('returns only the credential-proven account history and server reapply eligibility', async () => {
    const result = await service.getOwnApplicationHistory({
      institutionSlug: 'campus-one',
      accountCode: 'FACULTY-1',
      password: 'CorrectPassword123!',
    });

    expect(prisma.institution.findUnique).toHaveBeenCalledWith({
      where: { slug: 'campus-one' },
      select: { id: true },
    });
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          accountCode: { equals: 'FACULTY-1', mode: 'insensitive' },
          institutionId: institution.id,
          role: 'FACULTY',
        }),
      }),
    );
    expect(result).toEqual({
      currentStatus: 'INACTIVE',
      canReapply: true,
      applications: [
        {
          id: 'request-1',
          status: 'REJECTED',
          submittedAt,
          decidedAt: rejectedAt,
          rejectionReason: 'المستندات غير مكتملة',
        },
      ],
    });
  });

  it('does not reveal history when credential proof fails', async () => {
    await expect(
      service.getOwnApplicationHistory({
        institutionSlug: 'campus-one',
        accountCode: 'FACULTY-1',
        password: 'incorrect',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.facultyJoinRequest.findMany).not.toHaveBeenCalled();
    expect(prisma.institutionAuditLog.findMany).not.toHaveBeenCalled();
  });

  it('does not allow reapplication while the account or latest request is pending', async () => {
    prisma.user.findFirst.mockResolvedValue({ ...faculty, status: 'PENDING_APPROVAL' });
    prisma.facultyJoinRequest.findMany.mockResolvedValue([
      {
        id: 'request-2',
        status: 'PENDING',
        createdAt: submittedAt,
        updatedAt: submittedAt,
      },
    ]);

    const result = await service.getOwnApplicationHistory({
      institutionSlug: 'campus-one',
      accountCode: 'FACULTY-1',
      password: 'CorrectPassword123!',
    });
    expect(result.canReapply).toBe(false);
  });

  it('rejects a tenant mismatch before reading application history', async () => {
    prisma.institution.findUnique.mockResolvedValue(null);
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      service.getOwnApplicationHistory({
        institutionSlug: 'other-campus',
        accountCode: 'FACULTY-1',
        password: 'CorrectPassword123!',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.facultyJoinRequest.findMany).not.toHaveBeenCalled();
  });
});
