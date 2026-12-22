import {
  BadRequestException,
  ConflictException,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  OrderStatus,
  Prisma,
  PrismaClient,
  ProductUnitStatus,
  StockMovementType,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { CreateOrderDto } from '../src/orders/dto/create-order.dto.js';
import { OrdersModule } from '../src/orders/orders.module.js';
import { OrdersService } from '../src/orders/orders.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';

type OrderKind = 'tracked' | 'untracked' | 'legacy';
type StatusUpdate = Awaited<ReturnType<OrdersService['updateStatus']>>;

describe('Order status transitions in PostgreSQL (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const queries: string[] = [];
  let orders: OrdersService;
  const productIds: string[] = [];
  const categoryIds: string[] = [];
  const orderIds: string[] = [];

  beforeAll(async () => {
    const queryClient = new PrismaClient({
      log: [{ emit: 'event', level: 'query' }],
    });
    queryClient.$on('query', ({ query }) => queries.push(query.trim()));
    prisma = queryClient;
    const moduleFixture = await Test.createTestingModule({
      imports: [OrdersModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      // A new order notifies staff in the background; those queries would
      // land in the transaction counts these tests measure.
      .overrideProvider(NotificationsService)
      .useValue({ notify: vi.fn().mockResolvedValue(undefined) })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    orders = app.get(OrdersService);
  });

  afterEach(async () => {
    const movementFilters: Prisma.StockMovementWhereInput[] = [];
    if (orderIds.length) movementFilters.push({ orderId: { in: orderIds } });
    if (productIds.length) {
      movementFilters.push({ productUnit: { productId: { in: productIds } } });
    }
    if (movementFilters.length) {
      await prisma.stockMovement.deleteMany({ where: { OR: movementFilters } });
    }
    if (productIds.length) {
      await prisma.productUnit.deleteMany({
        where: { productId: { in: productIds } },
      });
    }
    if (orderIds.length) {
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    if (productIds.length) {
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({
        where: { id: { in: categoryIds } },
      });
    }
    productIds.length = 0;
    categoryIds.length = 0;
    orderIds.length = 0;
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await prisma?.$disconnect();
    }
  });

  async function createProduct({
    inventoryManaged = false,
    stock = 3,
  }: { inventoryManaged?: boolean; stock?: number } = {}) {
    const id = randomUUID();
    const categoryId = randomUUID();
    productIds.push(id);
    categoryIds.push(categoryId);

    await prisma.category.create({
      data: {
        id: categoryId,
        name: 'Task 140 category',
        slug: `task140-${randomUUID()}`,
      },
    });
    await prisma.product.create({
      data: {
        id,
        name: 'Task 140 product',
        slug: `task140-${randomUUID()}`,
        categoryId,
        price: new Prisma.Decimal('100.00'),
        stock,
        inventoryManaged,
      },
    });

    return id;
  }

  async function getPrimaryWarehouse() {
    const warehouse = await prisma.warehouse.findFirst({
      where: { isPrimary: true, isActive: true },
      select: { id: true },
    });

    if (!warehouse) {
      throw new Error(
        'The test database must have an active primary warehouse',
      );
    }

    return warehouse.id;
  }

  async function createUnits(
    productId: string,
    warehouseId: string,
    quantity: number,
    status: ProductUnitStatus = ProductUnitStatus.IN_STOCK,
    reservedOrderId?: string,
  ) {
    await prisma.productUnit.createMany({
      data: Array.from({ length: quantity }, () => ({
        barcode: `T140-${randomUUID().replaceAll('-', '').toUpperCase()}`,
        productId,
        warehouseId,
        status,
        reservedOrderId,
      })),
    });
  }

  async function createOrder(productId: string, quantity: number) {
    const order = await orders.create({
      customerName: 'Task 140 test customer',
      customerPhone: '+996700000140',
      customerEmail: `task140-${randomUUID()}@example.test`,
      paymentMethod: 'CASH_ON_DELIVERY',
      deliveryMethod: 'PICKUP',
      items: [{ productId, quantity }],
    } satisfies CreateOrderDto);
    orderIds.push(order.id);
    return order;
  }

  async function createStoredOrder(
    items: { productId: string | null; quantity: number }[],
  ) {
    const order = await prisma.order.create({
      data: {
        customerName: 'Stored cancellation test order',
        customerPhone: '+996700000180',
        paymentMethod: 'CASH_ON_DELIVERY',
        deliveryMethod: 'PICKUP',
        totalAmount: 0,
        items: {
          create: items.map((item) => ({
            ...item,
            productName: 'Stored product',
            productSlug: 'stored-product',
            unitPrice: 0,
          })),
        },
      },
    });
    orderIds.push(order.id);
    return order;
  }

  async function inventorySnapshot(orderId: string, products: string[]) {
    const [order, stock, units, movements] = await Promise.all([
      prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { status: true },
      }),
      prisma.product.findMany({
        where: { id: { in: products } },
        select: { id: true, stock: true },
      }),
      prisma.productUnit.findMany({
        where: { productId: { in: products } },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          productId: true,
          warehouseId: true,
          status: true,
          reservedOrderId: true,
        },
      }),
      prisma.stockMovement.findMany({
        where: { orderId },
        orderBy: { id: 'asc' },
        select: { productUnitId: true, type: true, toWarehouseId: true },
      }),
    ]);
    return {
      status: order.status,
      stock: Object.fromEntries(
        stock.map((product) => [product.id, product.stock]),
      ),
      units,
      movements,
    };
  }

  function cancel(orderId: string) {
    return orders.updateStatus(orderId, { status: OrderStatus.CANCELED });
  }

  function expectReleases(
    snapshot: Awaited<ReturnType<typeof inventorySnapshot>>,
  ) {
    const releasedUnitIds = snapshot.movements
      .filter((movement) => movement.type === StockMovementType.RELEASED)
      .map((movement) => movement.productUnitId)
      .sort();
    expect(releasedUnitIds).toEqual(
      snapshot.units.map((unit) => unit.id).sort(),
    );
  }

  function expectUnitState(
    { units }: Awaited<ReturnType<typeof inventorySnapshot>>,
    status: ProductUnitStatus,
  ) {
    for (const unit of units) {
      expect(unit).toMatchObject({ status, reservedOrderId: null });
    }
  }

  async function createDuplicateOrder(kind: OrderKind) {
    const inventoryManaged = kind !== 'untracked';
    const productA = await createProduct({ stock: 0, inventoryManaged });
    const productB = await createProduct({ stock: 0, inventoryManaged });
    const products = [productA, productB];
    const order = await createStoredOrder([
      { productId: productA, quantity: 2 },
      { productId: productA, quantity: 3 },
      { productId: productB, quantity: 1 },
    ]);
    const warehouseId = await getPrimaryWarehouse();
    if (kind === 'tracked') {
      await createUnits(
        productA,
        warehouseId,
        5,
        ProductUnitStatus.RESERVED,
        order.id,
      );
      await createUnits(
        productB,
        warehouseId,
        1,
        ProductUnitStatus.RESERVED,
        order.id,
      );
    }
    return { order, productA, productB, products, warehouseId };
  }

  async function createOrderForKind(kind: OrderKind) {
    const productId = await createProduct({
      stock: 2,
      inventoryManaged: kind === 'tracked',
    });
    if (kind === 'tracked') {
      await createUnits(productId, await getPrimaryWarehouse(), 2);
    }
    const order = await createOrder(productId, 2);
    if (kind === 'legacy') {
      await prisma.product.update({
        where: { id: productId },
        data: { inventoryManaged: true },
      });
    }
    return { order, productId };
  }

  async function waitForBlockedTransitions(
    tx: Prisma.TransactionClient,
    blockerPid: number,
    expected: number,
  ) {
    await expect
      .poll(
        async () => {
          await tx.$queryRaw`SELECT pg_stat_clear_snapshot()::text`;
          const [waiting] = await tx.$queryRaw<{ count: number }[]>`
            WITH RECURSIVE waiters(pid) AS (
              SELECT ${blockerPid}::int
              UNION
              SELECT activity.pid
              FROM pg_stat_activity AS activity
              JOIN waiters ON waiters.pid = ANY(pg_blocking_pids(activity.pid))
              WHERE activity.wait_event_type = 'Lock'
            )
            SELECT count(*)::int AS count FROM waiters WHERE pid <> ${blockerPid}
          `;
          return waiting.count;
        },
        { timeout: 3_000 },
      )
      .toBe(expected);
  }

  async function runConcurrentTransitions(
    orderId: string,
    statuses: OrderStatus[],
    observe = waitForBlockedTransitions,
  ) {
    const updates: Promise<PromiseSettledResult<StatusUpdate>>[] = [];
    let results: PromiseSettledResult<StatusUpdate>[];
    try {
      await prisma.$transaction(async (tx) => {
        const [blocker] = await tx.$queryRaw<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid FROM "Order" WHERE "id" = ${orderId} FOR UPDATE
        `;
        for (const status of statuses) {
          const update = orders.updateStatus(orderId, { status }).then(
            (value) => ({ status: 'fulfilled', value }) as const,
            (reason: unknown) => ({ status: 'rejected', reason }) as const,
          );
          updates.push(update);
          await observe(tx, blocker.pid, updates.length);
        }
      });
    } finally {
      results = await Promise.all(updates);
    }
    return results;
  }

  function expectOneTransition(results: PromiseSettledResult<StatusUpdate>[]) {
    const winner = results.find((result) => result.status === 'fulfilled');
    const conflicts = results.filter((result) => result.status === 'rejected');
    expect(winner).toBeDefined();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].reason).toBeInstanceOf(ConflictException);
    expect(conflicts[0].reason.getStatus()).toBe(409);
    return winner!.value.status;
  }

  function releaseLookups(statements: readonly string[]) {
    return statements.filter(
      (query) =>
        query.startsWith('SELECT') && query.includes('"StockMovement"'),
    );
  }

  it.each(['tracked', 'untracked', 'legacy'] as const)(
    'restores duplicate product lines in a %s order',
    async (kind) => {
      const { order, productA, productB, products, warehouseId } =
        await createDuplicateOrder(kind);
      const before = await inventorySnapshot(order.id, products);
      queries.length = 0;

      await expect(cancel(order.id)).resolves.toMatchObject({
        status: OrderStatus.CANCELED,
      });

      const cancellationQueries = queries.slice();
      const after = await inventorySnapshot(order.id, products);
      expect(after.status).toBe(OrderStatus.CANCELED);
      expect(after.stock).toEqual({ [productA]: 5, [productB]: 1 });
      if (kind === 'untracked') {
        expect(after.units).toEqual([]);
        expect(after.movements).toEqual([]);
      } else {
        expect(
          after.units.filter((unit) => unit.productId === productA),
        ).toHaveLength(5);
        expect(
          after.units.filter((unit) => unit.productId === productB),
        ).toHaveLength(1);
        expectUnitState(after, ProductUnitStatus.IN_STOCK);
        expect(
          after.units.every((unit) => unit.warehouseId === warehouseId),
        ).toBe(true);
        if (kind === 'tracked') {
          expect(after.units.map((unit) => unit.id)).toEqual(
            before.units.map((unit) => unit.id),
          );
        }
        expect(after.movements).toHaveLength(6);
        expectReleases(after);
      }

      const lookups = releaseLookups(cancellationQueries);
      expect(lookups).toHaveLength(1);
      const beforeLookup = cancellationQueries.slice(
        0,
        cancellationQueries.indexOf(lookups[0]),
      );
      expect(
        beforeLookup.filter(
          (query) =>
            query.includes('FROM "Product"') && query.endsWith('FOR UPDATE'),
        ),
      ).toHaveLength(2);
    },
  );

  it('rejects DELIVERED -> CANCELED without changing stock, units, or movements', async () => {
    const productId = await createProduct({ inventoryManaged: true, stock: 2 });
    const warehouseId = await getPrimaryWarehouse();
    await createUnits(productId, warehouseId, 2);
    const order = await createOrder(productId, 1);

    await orders.updateStatus(order.id, { status: OrderStatus.PROCESSING });
    await orders.updateStatus(order.id, { status: OrderStatus.DELIVERED });

    const stockBefore = await prisma.product.findUniqueOrThrow({
      where: { id: productId },
      select: { stock: true },
    });
    const unitsBefore = await prisma.productUnit.findMany({
      where: { productId },
      orderBy: { barcode: 'asc' },
      select: { barcode: true, status: true, reservedOrderId: true },
    });
    const movementsBefore = await prisma.stockMovement.count({
      where: { orderId: order.id },
    });

    await expect(
      orders.updateStatus(order.id, { status: OrderStatus.CANCELED }),
    ).rejects.toBeInstanceOf(ConflictException);

    await expect(
      prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { status: true },
      }),
    ).resolves.toEqual({ status: OrderStatus.DELIVERED });
    await expect(
      prisma.product.findUniqueOrThrow({
        where: { id: productId },
        select: { stock: true },
      }),
    ).resolves.toEqual(stockBefore);
    await expect(
      prisma.productUnit.findMany({
        where: { productId },
        orderBy: { barcode: 'asc' },
        select: { barcode: true, status: true, reservedOrderId: true },
      }),
    ).resolves.toEqual(unitsBefore);
    await expect(
      prisma.stockMovement.count({ where: { orderId: order.id } }),
    ).resolves.toBe(movementsBefore);
  });

  it.each(['tracked', 'untracked', 'legacy'] as const)(
    'restores a %s order once with concurrent cancellation and a later retry',
    async (kind) => {
      const { order, productId } = await createOrderForKind(kind);
      const before = await inventorySnapshot(order.id, [productId]);

      const results = await runConcurrentTransitions(order.id, [
        OrderStatus.CANCELED,
        OrderStatus.CANCELED,
      ]);
      expect(expectOneTransition(results)).toBe(OrderStatus.CANCELED);

      const after = await inventorySnapshot(order.id, [productId]);
      expect(after.status).toBe(OrderStatus.CANCELED);
      expect(after.stock).toEqual({ [productId]: 2 });
      expect(after.units).toHaveLength(kind === 'untracked' ? 0 : 2);
      expectUnitState(after, ProductUnitStatus.IN_STOCK);
      if (kind === 'tracked') {
        expect(after.units.map((unit) => unit.id)).toEqual(
          before.units.map((unit) => unit.id),
        );
      }
      expectReleases(after);

      await expect(cancel(order.id)).rejects.toBeInstanceOf(ConflictException);
      await expect(inventorySnapshot(order.id, [productId])).resolves.toEqual(
        after,
      );
    },
  );

  it('restores duplicate lines once under competing cancellations', async () => {
    const { order, productA, productB, products } =
      await createDuplicateOrder('tracked');
    const before = await inventorySnapshot(order.id, products);

    const results = await runConcurrentTransitions(order.id, [
      OrderStatus.CANCELED,
      OrderStatus.CANCELED,
    ]);
    expect(expectOneTransition(results)).toBe(OrderStatus.CANCELED);
    const after = await inventorySnapshot(order.id, products);

    expect(after.stock).toEqual({ [productA]: 5, [productB]: 1 });
    expect(after.units).toEqual(
      before.units.map((unit) => ({
        ...unit,
        status: ProductUnitStatus.IN_STOCK,
        reservedOrderId: null,
      })),
    );
    expectReleases(after);
  });

  it.each([
    {
      first: OrderStatus.CANCELED,
      second: OrderStatus.DELIVERED,
      stock: 2,
      unitStatus: ProductUnitStatus.IN_STOCK,
      movementType: StockMovementType.RELEASED,
    },
    {
      first: OrderStatus.DELIVERED,
      second: OrderStatus.CANCELED,
      stock: 0,
      unitStatus: ProductUnitStatus.SOLD,
      movementType: StockMovementType.SOLD,
    },
  ])(
    'commits $first when it reaches the order lock before $second',
    async ({ first, second, stock, unitStatus, movementType }) => {
      const { order, productId } = await createOrderForKind('tracked');
      await orders.updateStatus(order.id, { status: OrderStatus.PROCESSING });
      const before = await inventorySnapshot(order.id, [productId]);

      const results = await runConcurrentTransitions(order.id, [first, second]);
      expect(expectOneTransition(results)).toBe(first);
      expect(results[0]).toMatchObject({
        status: 'fulfilled',
        value: { status: first },
      });
      expect(results[1].status).toBe('rejected');

      const after = await inventorySnapshot(order.id, [productId]);
      expect(after.status).toBe(first);
      expect(after.stock).toEqual({ [productId]: stock });
      expect(after.units).toHaveLength(2);
      expect(after.units).toEqual(
        before.units.map((unit) => ({
          ...unit,
          status: unitStatus,
          reservedOrderId: null,
        })),
      );
      const finalMovements = after.movements.filter(
        (movement) => movement.type !== StockMovementType.RESERVED,
      );
      expect(finalMovements).toHaveLength(2);
      expect(finalMovements).toEqual(
        finalMovements.map((movement) => ({
          ...movement,
          type: movementType,
        })),
      );
      expect(
        finalMovements.map((movement) => movement.productUnitId).sort(),
      ).toEqual(after.units.map((unit) => unit.id));
    },
  );

  it('settles both updates before propagating a lock observer failure', async () => {
    const { order, productId } = await createOrderForKind('tracked');
    const observerError = new Error('Lock observer failed');
    queries.length = 0;

    await expect(
      runConcurrentTransitions(
        order.id,
        [OrderStatus.CANCELED, OrderStatus.CANCELED],
        async (tx, blockerPid, expected) => {
          await waitForBlockedTransitions(tx, blockerPid, expected);
          if (expected === 2) throw observerError;
        },
      ),
    ).rejects.toBe(observerError);

    expect(queries.filter((query) => query === 'COMMIT')).toHaveLength(1);
    expect(queries.filter((query) => query === 'ROLLBACK')).toHaveLength(2);
    const after = await inventorySnapshot(order.id, [productId]);
    expect(after.status).toBe(OrderStatus.CANCELED);
    expect(after.stock).toEqual({ [productId]: 2 });
    expectUnitState(after, ProductUnitStatus.IN_STOCK);
    expectReleases(after);
  });

  it.each(['tracked', 'legacy'] as const)(
    'preserves the existing release of a historically reopened %s order',
    async (kind) => {
      const { order, productId } = await createOrderForKind(kind);
      await cancel(order.id);
      const restored = await inventorySnapshot(order.id, [productId]);
      expectReleases(restored);

      await prisma.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.NEW },
      });

      await expect(cancel(order.id)).resolves.toMatchObject({
        status: OrderStatus.CANCELED,
      });
      await expect(inventorySnapshot(order.id, [productId])).resolves.toEqual(
        restored,
      );
    },
  );

  it('preserves a partial historical release and still restores the other product', async () => {
    const productA = await createProduct({ stock: 1, inventoryManaged: true });
    const productB = await createProduct({ stock: 0 });
    const order = await createStoredOrder([
      { productId: productA, quantity: 2 },
      { productId: productA, quantity: 3 },
      { productId: productB, quantity: 1 },
    ]);
    await createUnits(productA, await getPrimaryWarehouse(), 1);
    const before = await inventorySnapshot(order.id, [productA, productB]);
    await prisma.stockMovement.create({
      data: {
        orderId: order.id,
        productUnitId: before.units[0].id,
        type: StockMovementType.RELEASED,
      },
    });

    await expect(cancel(order.id)).resolves.toMatchObject({
      status: OrderStatus.CANCELED,
    });
    const after = await inventorySnapshot(order.id, [productA, productB]);

    expect(after.stock).toEqual({ [productA]: 1, [productB]: 1 });
    expect(after.units).toEqual(before.units);
    expectReleases(after);
  });

  it('releases original reservations and creates only the legacy shortfall', async () => {
    const productId = await createProduct({ stock: 0, inventoryManaged: true });
    const order = await createStoredOrder([
      { productId, quantity: 2 },
      { productId, quantity: 3 },
      { productId: null, quantity: 7 },
    ]);
    const warehouseId = await getPrimaryWarehouse();
    await createUnits(
      productId,
      warehouseId,
      3,
      ProductUnitStatus.RESERVED,
      order.id,
    );
    const before = await inventorySnapshot(order.id, [productId]);

    await expect(cancel(order.id)).resolves.toMatchObject({
      status: OrderStatus.CANCELED,
    });
    const after = await inventorySnapshot(order.id, [productId]);

    expect(after.stock).toEqual({ [productId]: 5 });
    expect(after.units).toHaveLength(5);
    expectUnitState(after, ProductUnitStatus.IN_STOCK);
    expect(after.units.every((unit) => unit.warehouseId === warehouseId)).toBe(
      true,
    );
    expect(after.units.map((unit) => unit.id)).toEqual(
      expect.arrayContaining(before.units.map((unit) => unit.id)),
    );
    expectReleases(after);
    expect(
      after.movements.filter(
        (movement) => movement.toWarehouseId === warehouseId,
      ),
    ).toHaveLength(2);
  });

  it('cancels a stored order without linked products without a release lookup', async () => {
    const order = await createStoredOrder([{ productId: null, quantity: 2 }]);
    queries.length = 0;

    await expect(cancel(order.id)).resolves.toMatchObject({
      status: OrderStatus.CANCELED,
    });
    expect(releaseLookups(queries)).toHaveLength(0);
  });

  it('rejects an aggregate quantity above the database integer range', async () => {
    const productId = await createProduct({ stock: 0 });
    const order = await createStoredOrder([
      { productId, quantity: 2_147_483_647 },
      { productId, quantity: 1 },
    ]);
    const before = await inventorySnapshot(order.id, [productId]);

    await expect(cancel(order.id)).rejects.toThrow(
      'Invalid order quantity for inventory restoration',
    );
    await expect(inventorySnapshot(order.id, [productId])).resolves.toEqual(
      before,
    );
  });

  it('rolls back stock, units and release movements written before a later item fails', async () => {
    const products = [
      await createProduct({ stock: 0, inventoryManaged: true }),
      await createProduct({ stock: 0, inventoryManaged: true }),
    ].sort();
    const order = await createStoredOrder(
      products.map((productId) => ({ productId, quantity: 1 })),
    );
    const warehouseId = await getPrimaryWarehouse();
    await createUnits(
      products[0],
      warehouseId,
      1,
      ProductUnitStatus.RESERVED,
      order.id,
    );
    await createUnits(
      products[1],
      warehouseId,
      2,
      ProductUnitStatus.RESERVED,
      order.id,
    );
    const before = await inventorySnapshot(order.id, products);
    queries.length = 0;

    await expect(cancel(order.id)).rejects.toThrow(
      'Reserved inventory exceeds the order quantity',
    );

    expect(
      queries.some((query) => query.startsWith('UPDATE "public"."Product"')),
    ).toBe(true);
    expect(
      queries.some((query) =>
        query.startsWith('INSERT INTO "public"."StockMovement"'),
      ),
    ).toBe(true);
    expect(queries).toContain('ROLLBACK');
    await expect(inventorySnapshot(order.id, products)).resolves.toEqual(
      before,
    );
  });

  it('rolls back the status and inventory when restoration fails', async () => {
    const productId = await createProduct({ inventoryManaged: true, stock: 2 });
    const warehouseId = await getPrimaryWarehouse();
    await createUnits(productId, warehouseId, 1);
    const order = await createOrder(productId, 1);
    await createUnits(
      productId,
      warehouseId,
      1,
      ProductUnitStatus.RESERVED,
      order.id,
    );

    await expect(
      orders.updateStatus(order.id, { status: OrderStatus.CANCELED }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { status: true },
      }),
    ).resolves.toEqual({ status: OrderStatus.NEW });
    await expect(
      prisma.product.findUniqueOrThrow({
        where: { id: productId },
        select: { stock: true },
      }),
    ).resolves.toEqual({ stock: 1 });
    await expect(
      prisma.productUnit.findMany({
        where: { productId },
        select: { status: true, reservedOrderId: true },
      }),
    ).resolves.toEqual([
      { status: ProductUnitStatus.RESERVED, reservedOrderId: order.id },
      { status: ProductUnitStatus.RESERVED, reservedOrderId: order.id },
    ]);
    expect(
      await prisma.stockMovement.count({
        where: { orderId: order.id, type: StockMovementType.RELEASED },
      }),
    ).toBe(0);
  });
});
