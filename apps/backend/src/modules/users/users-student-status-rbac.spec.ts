import { INestApplication, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

const { Strategy } = require('passport-strategy');

class HeaderRoleStrategy extends Strategy {
  name = 'jwt';

  authenticate(req: any) {
    const authorization = req.headers?.authorization;
    if (
      typeof authorization !== 'string' ||
      !authorization.startsWith('Bearer ')
    ) {
      return this.fail(401);
    }

    const role = authorization.slice('Bearer '.length).trim().toUpperCase();
    if (![Role.STUDENT, Role.FACULTY, Role.ADMIN].includes(role as Role)) {
      return this.fail(401);
    }

    return this.success({
      id: `user-${role}`,
      userId: `user-${role}`,
      sub: `user-${role}`,
      role,
      institutionId: 'inst-rbac-test',
      status: 'ACTIVE',
      emailVerified: true,
    });
  }
}

@Injectable()
class TestJwtStrategy extends PassportStrategy(HeaderRoleStrategy, 'jwt') {}

describe('UsersController /users/student-status RBAC', () => {
  let app: INestApplication;
  let getStudentStatus: jest.Mock;

  const studentStatus = {
    studentId: 'user-STUDENT',
    studentName: 'Test Student',
    enrolledCoursesCount: 0,
    enrolledCourses: [],
  };

  beforeAll(async () => {
    getStudentStatus = jest.fn().mockResolvedValue(studentStatus);

    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        TestJwtStrategy,
        JwtAuthGuard,
        RolesGuard,
        { provide: UsersService, useValue: { getStudentStatus } },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use((req, _res, next) =>
      TenantContextService.runWithTenant({}, () => next()),
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  beforeEach(() => {
    getStudentStatus.mockClear();
  });

  it('allows an authenticated STUDENT and preserves the response contract', async () => {
    const response = await request(app.getHttpServer())
      .get('/users/student-status')
      .set('Authorization', `Bearer ${Role.STUDENT}`)
      .expect(200);

    expect(response.body).toEqual(studentStatus);
    expect(getStudentStatus).toHaveBeenCalledTimes(1);
    expect(getStudentStatus).toHaveBeenCalledWith(
      expect.objectContaining({ role: Role.STUDENT, userId: 'user-STUDENT' }),
    );
  });

  it.each([Role.FACULTY, Role.ADMIN])(
    'rejects an authenticated %s with the standard forbidden response',
    async (role) => {
      const response = await request(app.getHttpServer())
        .get('/users/student-status')
        .set('Authorization', `Bearer ${role}`)
        .expect(403);

      expect(response.body).toEqual(
        expect.objectContaining({
          statusCode: 403,
          error: 'Forbidden',
          message: 'Access denied: Requires one of [STUDENT] roles',
        }),
      );
      expect(getStudentStatus).not.toHaveBeenCalled();
    },
  );

  it('rejects an unauthenticated request before the service is called', async () => {
    await request(app.getHttpServer())
      .get('/users/student-status')
      .expect(401);

    expect(getStudentStatus).not.toHaveBeenCalled();
  });
});
