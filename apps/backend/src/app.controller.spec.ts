import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './core/database/prisma.service';

describe('AppController', () => {
  let appController: AppController;
  let prismaMock: any;

  beforeEach(async () => {
    prismaMock = { $queryRaw: jest.fn() };
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });

  describe('health probes', () => {
    it('keeps liveness independent from the database', () => {
      expect(appController.live().status).toBe('ok');
      expect(appController.health().status).toBe('ok');
    });

    it('reports readiness from a real database probe', async () => {
      prismaMock.$queryRaw.mockResolvedValueOnce([{ '?column?': 1 }]);
      await expect(appController.ready()).resolves.toEqual({
        status: 'ok',
        database: 'ok',
      });
    });

    it('fails readiness with HTTP 503 when the database is unavailable', async () => {
      prismaMock.$queryRaw.mockRejectedValueOnce(new Error('db down'));
      await expect(appController.ready()).rejects.toMatchObject({
        status: 503,
        response: { status: 'error', database: 'unavailable' },
      });
    });
  });
});
