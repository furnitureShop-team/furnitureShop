import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ProductUnitStatus, Role } from '@prisma/client';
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
import { InventoryController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';

describe('Warehouse inventory HTTP API', () => {
  let app: INestApplication;
  let jwt: JwtService;

  const products = [
    { id: 'product-1', name: 'Office chair', isActive: true },
    { id: 'product-2', name: 'Hidden chair', isActive: false },
  ];

  const findMany = vi.fn().mockResolvedValue(products);

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: 'task-120-test-only-secret',
          signOptions: { expiresIn: '5m' },
        }),
      ],
      controllers: [InventoryController],
      providers: [
        InventoryService,
        JwtAuthGuard,
        RolesGuard,
        {
          provide: PrismaService,
          useValue: {
            product: { findMany },
            user: {
              findUnique: async ({ where }: { where: { id: string } }) => {
                const role = Object.values(Role).find(
                  (value) => value === where.id,
                );
                return role ? { id: where.id, role, authVersion: 0 } : null;
              },
            },
          },
        },
      ],
    }).compile();

    jwt = module.get(JwtService);
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    findMany.mockClear();
  });

  afterAll(async () => {
    await app?.close();
  });

  const getProducts = (role?: Role) => {
    const call = request(app.getHttpServer()).get('/inventory/products');

    if (!role) return call;

    const token = jwt.sign({ sub: role, tokenUse: 'access' });
    return call.set('Authorization', `Bearer ${token}`);
  };

  it('returns 401 without an access token', async () => {
    await getProducts().expect(401);
    expect(findMany).not.toHaveBeenCalled();
  });

  it.each([Role.USER, Role.MANAGER])('returns 403 for %s', async (role) => {
    await getProducts(role).expect(403);
    expect(findMany).not.toHaveBeenCalled();
  });

  it.each([Role.WAREHOUSE, Role.ADMIN])(
    'returns active products and hidden products with available stock for %s',
    async (role) => {
      const response = await getProducts(role).expect(200);

      expect(response.body).toEqual(products);

      expect(findMany).toHaveBeenCalledExactlyOnceWith({
        where: {
          OR: [
            { isActive: true },
            {
              isActive: false,
              units: {
                some: {
                  status: ProductUnitStatus.IN_STOCK,
                  warehouse: {
                    is: { isActive: true },
                  },
                },
              },
            },
          ],
        },
        select: { id: true, name: true, isActive: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      });
    },
  );
});
