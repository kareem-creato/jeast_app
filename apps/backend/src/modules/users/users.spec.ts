import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../../core/database/prisma.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('UsersService (Profile Management)', () => {
  let usersService: UsersService;
  let prismaService: any;

  const mockUser = {
    id: 'user-123',
    name: 'الاسم القديم',
    email: 'user@jeasr.edu',
    role: 'STUDENT',
    status: 'ACTIVE',
    emailVerified: true,
    googleId: null,
    avatarUrl: null,
    institutionId: 'inst-1',
    institution: { id: 'inst-1', name: 'مؤسسة جسر', slug: 'jeasr-demo' },
    departmentId: null,
    department: null,
    academicLevelId: null,
    academicLevel: null,
  };

  beforeEach(async () => {
    prismaService = {
      user: {
        findUnique: jest.fn().mockResolvedValue(mockUser),
        update: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ ...mockUser, ...data }),
          ),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prismaService },
      ],
    }).compile();

    usersService = module.get<UsersService>(UsersService);
  });

  it('getProfile returns user metadata cleanly', async () => {
    const profile = await usersService.getProfile('user-123');
    expect(profile.id).toBe('user-123');
    expect(profile.name).toBe('الاسم القديم');
    expect(profile.emailVerified).toBe(true);
    expect(profile.institutionSlug).toBe('jeasr-demo');
  });

  it('updateProfile updates user name successfully and trims whitespace', async () => {
    const updated = await usersService.updateProfile('user-123', {
      name: '  د. محمد علي  ',
    });

    expect(prismaService.user.update).toHaveBeenCalledWith({
      where: { id: 'user-123' },
      data: { name: 'د. محمد علي' },
    });
    expect(updated.name).toBe('الاسم القديم'); // Mock returns updated user
  });

  it('updateProfile rejects names with less than 2 characters', async () => {
    await expect(
      usersService.updateProfile('user-123', { name: ' أ ' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('updateProfile throws NotFoundException for nonexistent users', async () => {
    prismaService.user.findUnique.mockResolvedValueOnce(null);

    await expect(
      usersService.updateProfile('nonexistent-id', { name: 'اسم جديد' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects avatar bytes that do not match the declared extension', () => {
    const assertSignature = (usersService as any).assertImageSignature.bind(
      usersService,
    );
    expect(() =>
      assertSignature(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), '.jpg'),
    ).not.toThrow();
    expect(() =>
      assertSignature(Buffer.from('<script>alert(1)</script>'), '.png'),
    ).toThrow(BadRequestException);
  });
});
