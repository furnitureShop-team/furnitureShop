import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { configureApp } from '../configure-app.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

describe('Admin orders pagination HTTP API', () => {
  let app: INestApplication;
  let jwt: JwtService;

  const ordersService = {
    findAll: vi.fn(),
  };

  const prisma = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        if (where.id === 'manager') {
          return {
            id: 'manager',
            role: Role.MANAGER,
            authVersion: 0,
          };
        }

        if (where.id === 'admin') {
          return {
            id: 'admin',
            role: Role.ADMIN,
            authVersion: 0,
          };
        }

        if (where.id === 'user') {
          return {
            id: 'user',
            role: Role.USER,
            authVersion: 0,
          };
        }

        return null;
      }),
    },
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: 'orders-pagination-test-secret',
          signOptions: { expiresIn: '5m' },
        }),
      ],
      controllers: [OrdersController],
      providers: [
        JwtAuthGuard,
        RolesGuard,
        { provide: OrdersService, useValue: ordersService },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    jwt = module.get(JwtService);
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();

    ordersService.findAll.mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  const token = (userId: string) =>
    jwt.sign({ sub: userId, tokenUse: 'access' });

  const getAdminOrders = (userId: string) =>
    request(app.getHttpServer())
      .get('/orders')
      .set('Authorization', `Bearer ${token(userId)}`);

  it('returns 401 without a token', async () => {
    const response = await request(app.getHttpServer())
      .get('/orders')
      .expect(401);

    expect(response.body).not.toHaveProperty('data');
    expect(ordersService.findAll).not.toHaveBeenCalled();
  });

  it('returns 403 for a signed-in user without staff permission', async () => {
    const response = await getAdminOrders('user').expect(403);

    expect(response.body).not.toHaveProperty('data');
    expect(ordersService.findAll).not.toHaveBeenCalled();
  });

  it.each(['?page=0', '?limit=101', '?startDate=2026-02-31'])(
    'returns 400 for invalid query %s',
    async (query) => {
      await request(app.getHttpServer())
        .get(`/orders${query}`)
        .set('Authorization', `Bearer ${token('manager')}`)
        .expect(400);

      expect(ordersService.findAll).not.toHaveBeenCalled();
    },
  );

  it('allows a manager and uses the default page and limit', async () => {
    const response = await getAdminOrders('manager').expect(200);

    expect(response.body).toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });

    expect(ordersService.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 1,
        limit: 25,
      }),
    );
  });
});
