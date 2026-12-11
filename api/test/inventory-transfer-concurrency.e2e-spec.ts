import { BadRequestException } from '@nestjs/common';
import {
  DeliveryMethod,
  PaymentMethod,
  Prisma,
  ProductUnitStatus,
  Role,
  StockMovementType,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { InventoryService } from '../src/inventory/inventory.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function pauseAfterFirstRawQuery(client: PrismaService) {
  const selectionLocked = deferred<void>();
  const continueTransaction = deferred<void>();
  let paused = false;

  const interceptedClient = {
    $transaction: (
      callback: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) =>
      client.$transaction((tx) => {
        const interceptedTx = new Proxy(tx, {
          get(target, property) {
            if (property !== '$queryRaw') {
              return Reflect.get(target, property, target);
            }

            return async (...args: unknown[]) => {
              const queryRaw = Reflect.get(target, property, target) as (
                ...queryArgs: unknown[]
              ) => Promise<unknown>;

              const result = await queryRaw.apply(target, args);

              if (!paused) {
                paused = true;
                selectionLocked.resolve();
                await continueTransaction.promise;
              }

              return result;
            };
          },
        });

        return callback(interceptedTx);
      }),
  } as unknown as PrismaService;

  return {
    client: interceptedClient,
    selectionLocked: selectionLocked.promise,
    continueTransaction: () => continueTransaction.resolve(),
  };
}

describe('inventory transfer and order reservation concurrency in PostgreSQL', () => {
  let prisma: PrismaService;
  let secondPrisma: PrismaService;
  let inventory: InventoryService;
  let secondInventory: InventoryService;

  let categoryId: string | undefined;
  let productId: string | undefined;
  let sourceWarehouseId: string | undefined;
  let destinationWarehouseId: string | undefined;
  let actorId: string | undefined;
  let orderId: string | undefined;
  let unitId: string | undefined;

  beforeAll(async () => {
    prisma = new PrismaService();
    secondPrisma = new PrismaService();

    await Promise.all([prisma.$connect(), secondPrisma.$connect()]);

    inventory = new InventoryService(prisma);
    secondInventory = new InventoryService(secondPrisma);
  });

  afterEach(async () => {
    if (unitId) {
      await prisma.stockMovement.deleteMany({
        where: { productUnitId: unitId },
      });
      await prisma.productUnit.deleteMany({ where: { id: unitId } });
    }

    if (orderId) {
      await prisma.order.deleteMany({ where: { id: orderId } });
    }

    if (productId) {
      await prisma.product.deleteMany({ where: { id: productId } });
    }

    if (sourceWarehouseId) {
      await prisma.warehouse.deleteMany({
        where: { id: sourceWarehouseId },
      });
    }

    if (destinationWarehouseId) {
      await prisma.warehouse.deleteMany({
        where: { id: destinationWarehouseId },
      });
    }

    if (categoryId) {
      await prisma.category.deleteMany({ where: { id: categoryId } });
    }

    if (actorId) {
      await prisma.user.deleteMany({ where: { id: actorId } });
    }

    categoryId = undefined;
    productId = undefined;
    sourceWarehouseId = undefined;
    destinationWarehouseId = undefined;
    actorId = undefined;
    orderId = undefined;
    unitId = undefined;
  });

  afterAll(async () => {
    await Promise.all([prisma?.$disconnect(), secondPrisma?.$disconnect()]);
  });

  async function createFixture() {
    const suffix = randomUUID();

    const category = await prisma.category.create({
      data: {
        name: `Task 172 concurrency ${suffix}`,
        slug: `task-172-concurrency-${suffix}`,
      },
    });
    categoryId = category.id;

    const source = await prisma.warehouse.create({
      data: {
        code: `T172-S-${suffix}`,
        name: `Task 172 source ${suffix}`,
      },
    });
    sourceWarehouseId = source.id;

    const destination = await prisma.warehouse.create({
      data: {
        code: `T172-D-${suffix}`,
        name: `Task 172 destination ${suffix}`,
      },
    });
    destinationWarehouseId = destination.id;

    const product = await prisma.product.create({
      data: {
        name: `Task 172 product ${suffix}`,
        slug: `task-172-product-${suffix}`,
        price: '100.00',
        categoryId: category.id,
        inventoryManaged: true,
        stock: 1,
      },
    });
    productId = product.id;

    const actor = await prisma.user.create({
      data: {
        email: `task-172-${suffix}@example.test`,
        username: `task-172-${suffix}`,
        password: 'integration-test-only',
        role: Role.WAREHOUSE,
      },
    });
    actorId = actor.id;

    const order = await prisma.order.create({
      data: {
        paymentMethod: PaymentMethod.CASH_ON_DELIVERY,
        deliveryMethod: DeliveryMethod.PICKUP,
        customerName: 'Task 172 integration test',
        customerPhone: '+996700000000',
        totalAmount: '100.00',
      },
    });
    orderId = order.id;

    const unit = await prisma.productUnit.create({
      data: {
        barcode: `FS-T172-${suffix}`,
        productId: product.id,
        warehouseId: source.id,
        status: ProductUnitStatus.IN_STOCK,
      },
    });
    unitId = unit.id;

    return {
      productId: product.id,
      sourceWarehouseId: source.id,
      destinationWarehouseId: destination.id,
      actorId: actor.id,
      orderId: order.id,
      unitId: unit.id,
    };
  }

  it.each(['transfer', 'reservation'] as const)(
    'does not let transfer and reservation claim the same unit when %s locks it first',
    async (winner) => {
      const fixture = await createFixture();
      const paused = pauseAfterFirstRawQuery(prisma);
      const pausedInventory = new InventoryService(paused.client);

      const transferDto = {
        productId: fixture.productId,
        sourceWarehouseId: fixture.sourceWarehouseId,
        destinationWarehouseId: fixture.destinationWarehouseId,
        quantity: 1,
      };

      const runTransfer = (service: InventoryService) =>
        service.transferByQuantity(transferDto, fixture.actorId);

      const runReservation = (client: PrismaService) =>
        client.$transaction((tx) =>
          inventory.reserveForOrder(
            tx,
            fixture.productId,
            1,
            fixture.orderId,
            fixture.actorId,
          ),
        );

      const winningOperation =
        winner === 'transfer'
          ? runTransfer(pausedInventory)
          : paused.client.$transaction((tx) =>
              inventory.reserveForOrder(
                tx,
                fixture.productId,
                1,
                fixture.orderId,
                fixture.actorId,
              ),
            );

      await paused.selectionLocked;

      let losingError: unknown;

      try {
        if (winner === 'transfer') {
          await runReservation(secondPrisma);
        } else {
          await runTransfer(secondInventory);
        }
      } catch (error) {
        losingError = error;
      } finally {
        paused.continueTransaction();
      }

      await winningOperation;

      expect(losingError).toBeInstanceOf(BadRequestException);

      const unit = await prisma.productUnit.findUniqueOrThrow({
        where: { id: fixture.unitId },
      });
      const movements = await prisma.stockMovement.findMany({
        where: { productUnitId: fixture.unitId },
      });

      expect(movements).toHaveLength(1);

      if (winner === 'transfer') {
        expect(unit).toMatchObject({
          warehouseId: fixture.destinationWarehouseId,
          status: ProductUnitStatus.IN_STOCK,
          reservedOrderId: null,
        });
        expect(movements[0]).toMatchObject({
          type: StockMovementType.TRANSFERRED,
          fromWarehouseId: fixture.sourceWarehouseId,
          toWarehouseId: fixture.destinationWarehouseId,
        });
      } else {
        expect(unit).toMatchObject({
          warehouseId: fixture.sourceWarehouseId,
          status: ProductUnitStatus.RESERVED,
          reservedOrderId: fixture.orderId,
        });
        expect(movements[0]).toMatchObject({
          type: StockMovementType.RESERVED,
          orderId: fixture.orderId,
        });
      }
    },
    30_000,
  );

  it('does not change units or movements when the source has insufficient stock', async () => {
    const fixture = await createFixture();

    await expect(
      inventory.transferByQuantity(
        {
          productId: fixture.productId,
          sourceWarehouseId: fixture.sourceWarehouseId,
          destinationWarehouseId: fixture.destinationWarehouseId,
          quantity: 2,
        },
        fixture.actorId,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const unit = await prisma.productUnit.findUniqueOrThrow({
      where: { id: fixture.unitId },
    });
    const movements = await prisma.stockMovement.findMany({
      where: { productUnitId: fixture.unitId },
    });

    expect(unit).toMatchObject({
      warehouseId: fixture.sourceWarehouseId,
      status: ProductUnitStatus.IN_STOCK,
      reservedOrderId: null,
    });
    expect(movements).toHaveLength(0);
  });
});
