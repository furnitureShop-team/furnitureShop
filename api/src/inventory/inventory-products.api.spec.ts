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

  const products = [{ id: 'product-1', name: 'Office chair', isActive: true }];
  const findMany = vi.fn().mockResolvedValue(products);
  const unit = {
    id: 'unit-1',
    barcode: 'FS-UNIT-1',
    status: 'IN_STOCK',
    product: { id: 'product-1', name: 'Office chair', slug: 'office-chair' },
    warehouse: { id: 'warehouse-1', code: 'MAIN', name: 'Main warehouse' },
    movements: [{ id: 'movement-1', type: 'RECEIVED' }],
  };
  const findUniqueUnit = vi.fn(
    async ({ where }: { where: { barcode: string } }) =>
      where.barcode === unit.barcode ? unit : null,
  );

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
            productUnit: { findUnique: findUniqueUnit },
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
    findUniqueUnit.mockClear();
  });

  afterAll(async () => {
    await app?.close();
  });

  const getInventory = (path: string, role?: Role) => {
    const call = request(app.getHttpServer()).get(path);
    if (!role) return call;

    const token = jwt.sign({ sub: role, tokenUse: 'access' });
    return call.set('Authorization', `Bearer ${token}`);
  };
  const getProducts = (role?: Role) =>
    getInventory('/inventory/products', role);

  it('returns 401 without an access token', async () => {
    await getProducts().expect(401);
    expect(findMany).not.toHaveBeenCalled();
  });

  it.each([Role.USER, Role.MANAGER])('returns 403 for %s', async (role) => {
    await getProducts(role).expect(403);
    expect(findMany).not.toHaveBeenCalled();
  });

  it.each([Role.WAREHOUSE, Role.ADMIN])(
    'returns only product IDs and names for %s',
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

  describe.each([
    {
      name: 'scan',
      path: '/inventory/scan/FS-UNIT-1',
      body: unit,
    },
    {
      name: 'label',
      path: '/inventory/units/FS-UNIT-1/label',
      body: {
        format: 'CODE128',
        value: unit.barcode,
        productName: unit.product.name,
        warehouseName: unit.warehouse.name,
      },
    },
  ])('$name route', ({ path, body }) => {
    it('returns 401 without an access token', async () => {
      await getInventory(path).expect(401);
      expect(findUniqueUnit).not.toHaveBeenCalled();
    });

    it.each([Role.USER, Role.MANAGER])('returns 403 for %s', async (role) => {
      await getInventory(path, role).expect(403);
      expect(findUniqueUnit).not.toHaveBeenCalled();
    });

    it.each([Role.WAREHOUSE, Role.ADMIN])(
      'preserves the response for %s',
      async (role) => {
        const response = await getInventory(path, role).expect(200);
        expect(response.body).toEqual(body);
        expect(findUniqueUnit).toHaveBeenCalledExactlyOnceWith({
          where: { barcode: unit.barcode },
          include: {
            product: { select: { id: true, name: true, slug: true } },
            warehouse: { select: { id: true, code: true, name: true } },
            movements: { orderBy: { createdAt: 'desc' }, take: 10 },
          },
        });
      },
    );

    it('returns the API error format when the exact barcode is absent', async () => {
      const missing = path.replace(unit.barcode, unit.barcode.toLowerCase());
      const response = await getInventory(missing, Role.WAREHOUSE).expect(404);
      expect(response.body).toEqual({
        statusCode: 404,
        message: expect.stringContaining(unit.barcode.toLowerCase()),
        path: missing,
        timestamp: expect.any(String),
      });
    });
  });
});
