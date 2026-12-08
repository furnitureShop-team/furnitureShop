import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { InventoryService } from './inventory.service.js';
import { ProductUnitStatus, StockMovementType } from '@prisma/client';

describe('InventoryService', () => {
  let service: InventoryService;
  let prisma: any;
  let tx: any;

  beforeEach(() => {
    tx = {
      warehouse: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      product: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      productUnit: {
        createMany: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn(),
        updateMany: vi.fn(),
      },
      stockMovement: {
        create: vi.fn(),
        createMany: vi.fn(),
      },
      $queryRaw: vi.fn(),
    };
    prisma = {
      ...tx,
      $transaction: vi.fn((operation: any) =>
        typeof operation === 'function'
          ? operation(tx)
          : Promise.all(operation),
      ),
    };
    service = new InventoryService(prisma as PrismaService);
  });

  it('converts legacy aggregate stock and receives inventory units atomically', async () => {
    tx.$queryRaw.mockResolvedValue([{ id: 'product-1' }]);
    tx.warehouse.findFirst.mockResolvedValue({ id: 'warehouse-1' });
    tx.product.findUnique.mockResolvedValue({
      id: 'product-1',
      isActive: true,
      inventoryManaged: false,
      stock: 2,
    });
    tx.product.updateMany.mockResolvedValue({ count: 1 });
    tx.product.update.mockResolvedValue({});
    tx.productUnit.createMany.mockResolvedValue({ count: 2 });
    tx.stockMovement.createMany.mockResolvedValue({ count: 2 });

    const result = await service.receive(
      {
        productId: 'product-1',
        warehouseId: 'warehouse-1',
        quantity: 2,
        note: 'Shipment',
      },
      'warehouse-user',
    );

    expect(result.received).toBe(2);
    expect(result.units).toHaveLength(2);
    expect(new Set(result.units.map((unit) => unit.id)).size).toBe(2);
    expect(result.units.every((unit) => unit.id.length > 0)).toBe(true);
    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'product-1', inventoryManaged: false },
      data: { inventoryManaged: true },
    });
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 'product-1' },
      data: { stock: { increment: 2 } },
    });
    expect(tx.stockMovement.createMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ type: StockMovementType.OPENING_BALANCE }),
        ]),
      }),
    );
    expect(tx.stockMovement.createMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({
            type: StockMovementType.RECEIVED,
            actorId: 'warehouse-user',
            note: 'Shipment',
          }),
        ]),
      }),
    );
  });

  it('does not create a second opening balance if another receipt enabled tracking first', async () => {
    tx.$queryRaw.mockResolvedValue([{ id: 'product-1' }]);
    tx.warehouse.findFirst.mockResolvedValue({ id: 'warehouse-1' });
    tx.product.findUnique
      .mockResolvedValueOnce({
        id: 'product-1',
        isActive: true,
        inventoryManaged: false,
        stock: 4,
      })
      .mockResolvedValueOnce({
        id: 'product-1',
        isActive: true,
        inventoryManaged: true,
        stock: 4,
      });
    tx.product.updateMany.mockResolvedValue({ count: 0 });
    tx.product.update.mockResolvedValue({});
    tx.productUnit.createMany.mockResolvedValue({ count: 1 });
    tx.stockMovement.createMany.mockResolvedValue({ count: 1 });

    await service.receive(
      { productId: 'product-1', warehouseId: 'warehouse-1', quantity: 1 },
      'warehouse-user',
    );

    expect(tx.productUnit.createMany).toHaveBeenCalledTimes(1);
    expect(tx.stockMovement.createMany).toHaveBeenCalledTimes(1);
    expect(tx.stockMovement.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ type: StockMovementType.RECEIVED })],
    });
  });

  it('moves selected units from the source warehouse and records each movement', async () => {
    tx.product.findUnique.mockResolvedValue({ id: 'product-1' });

    tx.warehouse.findFirst
      .mockResolvedValueOnce({ id: 'source' })
      .mockResolvedValueOnce({ id: 'destination' });

    tx.$queryRaw.mockResolvedValue([{ id: 'unit-1' }, { id: 'unit-2' }]);

    tx.productUnit.updateMany.mockResolvedValue({ count: 2 });
    tx.stockMovement.createMany.mockResolvedValue({ count: 2 });

    const result = await service.transferByQuantity(
      {
        productId: 'product-1',
        sourceWarehouseId: 'source',
        destinationWarehouseId: 'destination',
        quantity: 2,
        note: 'Warehouse transfer',
      },
      'warehouse-user',
    );

    expect(result.transferred).toBe(2);
    expect(tx.$queryRaw).toHaveBeenCalledOnce();

    expect(tx.productUnit.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['unit-1', 'unit-2'] },
        productId: 'product-1',
        warehouseId: 'source',
        status: ProductUnitStatus.IN_STOCK,
      },
      data: { warehouseId: 'destination' },
    });

    expect(tx.stockMovement.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          productUnitId: 'unit-1',
          type: StockMovementType.TRANSFERRED,
          fromWarehouseId: 'source',
          toWarehouseId: 'destination',
          actorId: 'warehouse-user',
          note: 'Warehouse transfer',
        }),
        expect.objectContaining({
          productUnitId: 'unit-2',
          type: StockMovementType.TRANSFERRED,
          fromWarehouseId: 'source',
          toWarehouseId: 'destination',
          actorId: 'warehouse-user',
          note: 'Warehouse transfer',
        }),
      ]),
    });
  });

  it('rejects a transfer if the inventory changed during the transaction', async () => {
    tx.product.findUnique.mockResolvedValue({ id: 'product-1' });

    tx.warehouse.findFirst
      .mockResolvedValueOnce({ id: 'source' })
      .mockResolvedValueOnce({ id: 'destination' });

    tx.$queryRaw.mockResolvedValue([{ id: 'unit-1' }]);
    tx.productUnit.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.transferByQuantity(
        {
          productId: 'product-1',
          sourceWarehouseId: 'source',
          destinationWarehouseId: 'destination',
          quantity: 1,
        },
        'user',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.stockMovement.createMany).not.toHaveBeenCalled();
  });

  it('reserves individually tracked units and appends order history', async () => {
    tx.$queryRaw.mockResolvedValue([{ id: 'unit-1' }]);
    tx.productUnit.updateMany.mockResolvedValue({ count: 1 });
    tx.stockMovement.createMany.mockResolvedValue({ count: 1 });

    await service.reserveForOrder(tx, 'product-1', 1, 'order-1', 'customer-1');

    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.productUnit.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['unit-1'] }, status: ProductUnitStatus.IN_STOCK },
      data: { status: ProductUnitStatus.RESERVED, reservedOrderId: 'order-1' },
    });
    expect(tx.stockMovement.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          productUnitId: 'unit-1',
          type: StockMovementType.RESERVED,
          actorId: 'customer-1',
          orderId: 'order-1',
        }),
      ],
    });
  });

  it('rejects a write-off when aggregate stock cannot be decremented', async () => {
    tx.productUnit.findUnique.mockResolvedValue({
      id: 'unit-1',
      productId: 'product-1',
      warehouseId: 'warehouse-1',
      status: ProductUnitStatus.IN_STOCK,
    });
    tx.product.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateUnitStatus('unit-1', { status: 'LOST' }, 'warehouse-user'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.productUnit.updateMany).not.toHaveBeenCalled();
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('includes hidden products only when in-stock units are on active warehouses', async () => {
    tx.product.findMany.mockResolvedValue([]);

    await service.findProducts();

    expect(tx.product.findMany).toHaveBeenCalledWith({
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
  });

  it('transfers the requested quantity and records every unit movement', async () => {
    const dto = {
      productId: 'product-1',
      sourceWarehouseId: 'warehouse-source',
      destinationWarehouseId: 'warehouse-destination',
      quantity: 2,
      note: 'Move to the second warehouse',
    };

    tx.product.findUnique.mockResolvedValue({ id: dto.productId });
    tx.warehouse.findFirst
      .mockResolvedValueOnce({ id: dto.sourceWarehouseId })
      .mockResolvedValueOnce({ id: dto.destinationWarehouseId });
    tx.$queryRaw.mockResolvedValue([{ id: 'unit-1' }, { id: 'unit-2' }]);
    tx.productUnit.updateMany.mockResolvedValue({ count: 2 });
    tx.stockMovement.createMany.mockResolvedValue({ count: 2 });

    const result = await service.transferByQuantity(dto, 'warehouse-user');

    expect(result.transferred).toBe(2);
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.productUnit.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['unit-1', 'unit-2'] },
        productId: dto.productId,
        warehouseId: dto.sourceWarehouseId,
        status: ProductUnitStatus.IN_STOCK,
      },
      data: { warehouseId: dto.destinationWarehouseId },
    });
    expect(tx.stockMovement.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          productUnitId: 'unit-1',
          type: StockMovementType.TRANSFERRED,
          actorId: 'warehouse-user',
          fromWarehouseId: dto.sourceWarehouseId,
          toWarehouseId: dto.destinationWarehouseId,
          note: dto.note,
        }),
        expect.objectContaining({
          productUnitId: 'unit-2',
          type: StockMovementType.TRANSFERRED,
        }),
      ]),
    });
  });

  it('does not update units or movements when stock is insufficient', async () => {
    const dto = {
      productId: 'product-1',
      sourceWarehouseId: 'warehouse-source',
      destinationWarehouseId: 'warehouse-destination',
      quantity: 2,
    };

    tx.product.findUnique.mockResolvedValue({ id: dto.productId });
    tx.warehouse.findFirst
      .mockResolvedValueOnce({ id: dto.sourceWarehouseId })
      .mockResolvedValueOnce({ id: dto.destinationWarehouseId });
    tx.$queryRaw.mockResolvedValue([{ id: 'unit-1' }]);

    await expect(
      service.transferByQuantity(dto, 'warehouse-user'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.productUnit.updateMany).not.toHaveBeenCalled();
    expect(tx.stockMovement.createMany).not.toHaveBeenCalled();
  });

  it('rejects transfers between the same warehouse', async () => {
    await expect(
      service.transferByQuantity(
        {
          productId: 'product-1',
          sourceWarehouseId: 'same-warehouse',
          destinationWarehouseId: 'same-warehouse',
          quantity: 1,
        },
        'warehouse-user',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
