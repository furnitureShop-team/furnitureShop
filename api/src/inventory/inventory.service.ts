import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateWarehouseDto } from './dto/create-warehouse.dto.js';
import { ProductUnitStatus, Prisma, StockMovementType } from '@prisma/client';
import { ResourceConflictException } from '../common/exceptions/resource-conflict.exception.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import {
  FindInventoryDto,
  FindMovementsDto,
} from './dto/find-inventory.dto.js';
import { ReceiveInventoryDto } from './dto/receive-inventory.dto.js';
import { TransferUnitsDto } from './dto/transfer-units.dto.js';
import { UpdateUnitStatusDto } from './dto/update-unit-status.dto.js';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto.js';
import {
  createPaginatedResult,
  getPaginationArgs,
} from '../common/utils/pagination.util.js';
import { TransferQuantityDto } from './dto/transfer-quantity.dto.js';

type OrderItemForInventory = { productId: string | null; quantity: number };

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  findProducts() {
    return this.prisma.product.findMany({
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
  }

  findWarehouses() {
    return this.prisma.warehouse.findMany({
      where: { isActive: true },
      orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }],
    });
  }

  async createWarehouse(dto: CreateWarehouseDto) {
    const existing = await this.prisma.warehouse.findUnique({
      where: { code: dto.code },
      select: { id: true },
    });
    if (existing) {
      throw new ResourceConflictException('Warehouse', 'code', dto.code);
    }

    return this.prisma.warehouse.create({
      data: { code: dto.code, name: dto.name, address: dto.address },
    });
  }

  async updateWarehouse(id: string, dto: UpdateWarehouseDto) {
    const warehouse = await this.prisma.warehouse.findUnique({ where: { id } });
    if (!warehouse) {
      throw new ResourceNotFoundException('Warehouse', id);
    }
    if (warehouse.isPrimary && dto.isActive === false) {
      throw new BadRequestException(
        'The primary warehouse cannot be deactivated',
      );
    }

    return this.prisma.warehouse.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async findUnits(query: FindInventoryDto) {
    const dateFilter = this.getDateFilter(query.dateFrom, query.dateTo);
    const where: Prisma.ProductUnitWhereInput = {
      ...(query.productId && { productId: query.productId }),
      ...(query.warehouseId && { warehouseId: query.warehouseId }),
      ...(query.status && { status: query.status }),
      ...(query.barcode && {
        barcode: { contains: query.barcode, mode: 'insensitive' },
      }),
      ...(query.search && {
        OR: [
          { barcode: { contains: query.search, mode: 'insensitive' } },
          {
            product: { name: { contains: query.search, mode: 'insensitive' } },
          },
        ],
      }),
      ...(dateFilter && { createdAt: dateFilter }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.productUnit.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, slug: true } },
          warehouse: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...getPaginationArgs(query),
      }),
      this.prisma.productUnit.count({ where }),
    ]);
    return createPaginatedResult(data, total, query);
  }

  async scan(barcode: string) {
    const unit = await this.prisma.productUnit.findUnique({
      where: { barcode },
      include: {
        product: { select: { id: true, name: true, slug: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        movements: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    if (!unit) {
      throw new ResourceNotFoundException('Inventory unit', barcode);
    }
    return unit;
  }

  async getLabel(barcode: string) {
    const unit = await this.scan(barcode);
    return {
      format: 'CODE128' as const,
      value: unit.barcode,
      productName: unit.product.name,
      warehouseName: unit.warehouse.name,
    };
  }

  async receive(dto: ReceiveInventoryDto, actorId: string) {
    if (dto.barcodes && dto.barcodes.length !== dto.quantity) {
      throw new BadRequestException(
        'Barcode count must match the received quantity',
      );
    }
    if (
      dto.barcodes &&
      new Set(dto.barcodes.map((barcode) => barcode.toUpperCase())).size !==
        dto.barcodes.length
    ) {
      throw new BadRequestException('Duplicate barcodes are not allowed');
    }

    return this.prisma.$transaction(async (tx) => {
      const lockedProduct = await tx.$queryRaw<
        Array<{ id: string }>
      >(Prisma.sql`
        SELECT "id" FROM "Product" WHERE "id" = ${dto.productId} FOR UPDATE
      `);
      if (!lockedProduct.length) {
        throw new ResourceNotFoundException('Active product', dto.productId);
      }
      const warehouse = await tx.warehouse.findFirst({
        where: { id: dto.warehouseId, isActive: true },
      });
      if (!warehouse) {
        throw new ResourceNotFoundException(
          'Active warehouse',
          dto.warehouseId,
        );
      }

      let product = await tx.product.findUnique({
        where: { id: dto.productId },
      });
      if (!product || !product.isActive) {
        throw new ResourceNotFoundException('Active product', dto.productId);
      }

      if (!product.inventoryManaged) {
        const claimed = await tx.product.updateMany({
          where: { id: product.id, inventoryManaged: false },
          data: { inventoryManaged: true },
        });
        if (claimed.count === 1) {
          if (product.stock > 0) {
            await this.createUnitsWithMovements(tx, {
              productId: product.id,
              warehouseId: warehouse.id,
              quantity: product.stock,
              type: StockMovementType.OPENING_BALANCE,
              actorId,
              note: 'Opening balance captured when unit tracking was enabled',
            });
          }
        } else {
          product = await tx.product.findUnique({ where: { id: product.id } });
          if (!product || !product.isActive) {
            throw new ResourceNotFoundException(
              'Active product',
              dto.productId,
            );
          }
        }
      }

      const requestedBarcodes = dto.barcodes?.map((barcode) =>
        barcode.toUpperCase(),
      );
      if (requestedBarcodes?.length) {
        const existingBarcode = await tx.productUnit.findFirst({
          where: { barcode: { in: requestedBarcodes } },
          select: { barcode: true },
        });
        if (existingBarcode) {
          throw new BadRequestException(
            `Barcode ${existingBarcode.barcode} has already been registered`,
          );
        }
      }

      await tx.product.update({
        where: { id: product.id },
        data: { stock: { increment: dto.quantity } },
      });
      const units = await this.createUnitsWithMovements(tx, {
        productId: product.id,
        warehouseId: warehouse.id,
        quantity: dto.quantity,
        type: StockMovementType.RECEIVED,
        actorId,
        note: dto.note,
        barcodes: requestedBarcodes,
      });

      return { received: units.length, units };
    });
  }

  async transferByQuantity(dto: TransferQuantityDto, actorId: string) {
    if (dto.sourceWarehouseId === dto.destinationWarehouseId) {
      throw new BadRequestException(
        'Source and destination warehouses must be different',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: dto.productId },
        select: { id: true },
      });

      if (!product) {
        throw new ResourceNotFoundException('Product', dto.productId);
      }

      const source = await tx.warehouse.findFirst({
        where: { id: dto.sourceWarehouseId, isActive: true },
      });

      if (!source) {
        throw new ResourceNotFoundException(
          'Active warehouse',
          dto.sourceWarehouseId,
        );
      }

      const destination = await tx.warehouse.findFirst({
        where: { id: dto.destinationWarehouseId, isActive: true },
      });

      if (!destination) {
        throw new ResourceNotFoundException(
          'Active warehouse',
          dto.destinationWarehouseId,
        );
      }

      const units = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id"
      FROM "ProductUnit"
      WHERE "productId" = ${dto.productId}
        AND "warehouseId" = ${source.id}
        AND "status" = 'IN_STOCK'::"ProductUnitStatus"
      ORDER BY "createdAt", "id"
      LIMIT ${dto.quantity}
      FOR UPDATE SKIP LOCKED
    `);

      if (units.length !== dto.quantity) {
        throw new BadRequestException('INSUFFICIENT_STOCK');
      }

      const unitIds = units.map((unit) => unit.id);

      const updated = await tx.productUnit.updateMany({
        where: {
          id: { in: unitIds },
          productId: dto.productId,
          warehouseId: source.id,
          status: ProductUnitStatus.IN_STOCK,
        },
        data: { warehouseId: destination.id },
      });

      if (updated.count !== dto.quantity) {
        throw new BadRequestException(
          'Inventory changed during transfer; retry the operation',
        );
      }

      await tx.stockMovement.createMany({
        data: unitIds.map((productUnitId) => ({
          productUnitId,
          type: StockMovementType.TRANSFERRED,
          actorId,
          fromWarehouseId: source.id,
          toWarehouseId: destination.id,
          note: dto.note,
        })),
      });

      return {
        transferred: updated.count,
        destinationWarehouse: destination,
      };
    });
  }

  async transfer(dto: TransferUnitsDto, actorId: string) {
    if (new Set(dto.barcodes).size !== dto.barcodes.length) {
      throw new BadRequestException('Duplicate barcodes are not allowed');
    }

    return this.prisma.$transaction(async (tx) => {
      const destination = await tx.warehouse.findFirst({
        where: { id: dto.destinationWarehouseId, isActive: true },
      });
      if (!destination) {
        throw new ResourceNotFoundException(
          'Active warehouse',
          dto.destinationWarehouseId,
        );
      }
      const units = await tx.productUnit.findMany({
        where: { barcode: { in: dto.barcodes } },
        select: { id: true, barcode: true, warehouseId: true, status: true },
      });
      if (units.length !== dto.barcodes.length) {
        throw new ResourceNotFoundException('One or more inventory units');
      }
      if (units.some((unit) => unit.status !== ProductUnitStatus.IN_STOCK)) {
        throw new BadRequestException('Only in-stock units can be transferred');
      }
      if (units.some((unit) => unit.warehouseId === destination.id)) {
        throw new BadRequestException(
          'A unit is already at the destination warehouse',
        );
      }

      for (const unit of units) {
        const changed = await tx.productUnit.updateMany({
          where: {
            id: unit.id,
            warehouseId: unit.warehouseId,
            status: ProductUnitStatus.IN_STOCK,
          },
          data: { warehouseId: destination.id },
        });
        if (changed.count !== 1) {
          throw new BadRequestException(
            'Inventory changed during transfer; retry the operation',
          );
        }
      }

      await tx.stockMovement.createMany({
        data: units.map((unit) => ({
          productUnitId: unit.id,
          type: StockMovementType.TRANSFERRED,
          actorId,
          fromWarehouseId: unit.warehouseId,
          toWarehouseId: destination.id,
          note: dto.note,
        })),
      });
      return { transferred: units.length, destinationWarehouse: destination };
    });
  }

  async updateUnitStatus(
    id: string,
    dto: UpdateUnitStatusDto,
    actorId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const unit = await tx.productUnit.findUnique({ where: { id } });
      if (!unit) {
        throw new ResourceNotFoundException('Inventory unit', id);
      }
      if (unit.status !== ProductUnitStatus.IN_STOCK) {
        throw new BadRequestException(
          'Only in-stock units can be written off or marked lost',
        );
      }

      const stockUpdate = await tx.product.updateMany({
        where: { id: unit.productId, stock: { gte: 1 } },
        data: { stock: { decrement: 1 } },
      });
      if (stockUpdate.count !== 1) {
        throw new BadRequestException(
          'Product stock is inconsistent with inventory units',
        );
      }
      const unitUpdate = await tx.productUnit.updateMany({
        where: { id, status: ProductUnitStatus.IN_STOCK },
        data: { status: dto.status },
      });
      if (unitUpdate.count !== 1) {
        throw new BadRequestException(
          'Inventory unit changed during the operation; retry',
        );
      }
      await tx.stockMovement.create({
        data: {
          productUnitId: id,
          type:
            dto.status === 'LOST'
              ? StockMovementType.LOST
              : StockMovementType.WRITTEN_OFF,
          actorId,
          fromWarehouseId: unit.warehouseId,
          note: dto.note,
        },
      });
      return tx.productUnit.findUnique({
        where: { id },
        include: {
          product: { select: { id: true, name: true, slug: true } },
          warehouse: { select: { id: true, code: true, name: true } },
        },
      });
    });
  }

  async findMovements(query: FindMovementsDto) {
    const dateFilter = this.getDateFilter(query.dateFrom, query.dateTo);
    const where: Prisma.StockMovementWhereInput = {
      ...(query.productId || query.barcode || query.search
        ? {
            productUnit: {
              ...(query.productId && { productId: query.productId }),
              ...(query.barcode && {
                barcode: { contains: query.barcode, mode: 'insensitive' },
              }),
              ...(query.search && {
                OR: [
                  { barcode: { contains: query.search, mode: 'insensitive' } },
                  {
                    product: {
                      name: { contains: query.search, mode: 'insensitive' },
                    },
                  },
                ],
              }),
            },
          }
        : {}),
      ...(query.type && { type: query.type }),
      ...(dateFilter && { createdAt: dateFilter }),
      ...(query.warehouseId && {
        OR: [
          { fromWarehouseId: query.warehouseId },
          { toWarehouseId: query.warehouseId },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        include: {
          productUnit: {
            include: {
              product: { select: { id: true, name: true, slug: true } },
            },
          },
          actor: { select: { id: true, username: true, displayName: true } },
          order: { select: { id: true, status: true } },
          fromWarehouse: { select: { id: true, code: true, name: true } },
          toWarehouse: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...getPaginationArgs(query),
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return createPaginatedResult(data, total, query);
  }

  async reserveForOrder(
    tx: Prisma.TransactionClient,
    productId: string,
    quantity: number,
    orderId: string,
    actorId?: string,
  ) {
    const units = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id"
      FROM "ProductUnit"
      WHERE "productId" = ${productId}
        AND "status" = 'IN_STOCK'::"ProductUnitStatus"
      ORDER BY "createdAt", "id"
      LIMIT ${quantity}
      FOR UPDATE SKIP LOCKED
    `);
    if (units.length !== quantity) {
      throw new BadRequestException(
        'Not enough individually tracked stock for this product',
      );
    }

    await tx.productUnit.updateMany({
      where: {
        id: { in: units.map((unit) => unit.id) },
        status: ProductUnitStatus.IN_STOCK,
      },
      data: { status: ProductUnitStatus.RESERVED, reservedOrderId: orderId },
    });
    await tx.stockMovement.createMany({
      data: units.map((unit) => ({
        productUnitId: unit.id,
        type: StockMovementType.RESERVED,
        actorId,
        orderId,
      })),
    });
  }

  async restoreCanceledOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
    items: OrderItemForInventory[],
    actorId?: string,
  ) {
    const quantities = new Map<string, number>();
    for (const { productId, quantity } of items) {
      if (!productId) continue;

      const totalQuantity = (quantities.get(productId) ?? 0) + quantity;
      if (
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        totalQuantity > 2_147_483_647
      ) {
        throw new BadRequestException(
          'Invalid order quantity for inventory restoration',
        );
      }
      quantities.set(productId, totalQuantity);
    }
    if (!quantities.size) return;

    const productIds = [...quantities.keys()].sort();
    for (const productId of productIds) {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "Product" WHERE "id" = ${productId} FOR UPDATE
      `);
    }

    const previousReleases = await tx.$queryRaw<{ productId: string }[]>(
      Prisma.sql`
        SELECT DISTINCT unit."productId"
        FROM "StockMovement" AS movement
        JOIN "ProductUnit" AS unit ON unit."id" = movement."productUnitId"
        WHERE movement."orderId" = ${orderId}
          AND movement."type" = ${StockMovementType.RELEASED}::"StockMovementType"
          AND unit."productId" IN (${Prisma.join(productIds)})
      `,
    );
    const productsWithPreviousReleases = new Set(
      previousReleases.map(({ productId }) => productId),
    );

    for (const productId of productIds) {
      if (productsWithPreviousReleases.has(productId)) continue;

      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true, inventoryManaged: true },
      });
      if (!product) continue;

      const quantity = quantities.get(productId)!;
      if (product.inventoryManaged) {
        const reserved = await tx.productUnit.findMany({
          where: {
            productId: product.id,
            reservedOrderId: orderId,
            status: ProductUnitStatus.RESERVED,
          },
          select: { id: true },
        });
        if (reserved.length > quantity) {
          throw new BadRequestException(
            'Reserved inventory exceeds the order quantity',
          );
        }
        if (reserved.length) {
          await tx.productUnit.updateMany({
            where: {
              id: { in: reserved.map((unit) => unit.id) },
              status: ProductUnitStatus.RESERVED,
            },
            data: { status: ProductUnitStatus.IN_STOCK, reservedOrderId: null },
          });
          await tx.stockMovement.createMany({
            data: reserved.map((unit) => ({
              productUnitId: unit.id,
              type: StockMovementType.RELEASED,
              actorId,
              orderId,
            })),
          });
        }

        const missingUnits = quantity - reserved.length;
        if (missingUnits > 0) {
          const primaryWarehouse = await tx.warehouse.findFirst({
            where: { isPrimary: true, isActive: true },
            select: { id: true },
          });
          if (!primaryWarehouse) {
            throw new BadRequestException(
              'No active primary warehouse is configured',
            );
          }
          await this.createUnitsWithMovements(tx, {
            productId: product.id,
            warehouseId: primaryWarehouse.id,
            quantity: missingUnits,
            type: StockMovementType.RELEASED,
            actorId,
            orderId,
            note: 'Restored from an order created before unit tracking was enabled',
          });
        }
      }

      await tx.product.update({
        where: { id: product.id },
        data: { stock: { increment: quantity } },
      });
    }
  }

  async sellReservedOrderUnits(
    tx: Prisma.TransactionClient,
    orderId: string,
    items: OrderItemForInventory[],
    actorId?: string,
  ) {
    for (const item of items) {
      if (!item.productId) continue;
      const units = await tx.productUnit.findMany({
        where: {
          productId: item.productId,
          reservedOrderId: orderId,
          status: ProductUnitStatus.RESERVED,
        },
        select: { id: true },
      });
      if (!units.length) continue;
      if (units.length !== item.quantity) {
        throw new BadRequestException(
          'Reserved inventory does not match the order quantity',
        );
      }
      await tx.productUnit.updateMany({
        where: {
          id: { in: units.map((unit) => unit.id) },
          status: ProductUnitStatus.RESERVED,
        },
        data: { status: ProductUnitStatus.SOLD, reservedOrderId: null },
      });
      await tx.stockMovement.createMany({
        data: units.map((unit) => ({
          productUnitId: unit.id,
          type: StockMovementType.SOLD,
          actorId,
          orderId,
        })),
      });
    }
  }

  private async createUnitsWithMovements(
    tx: Prisma.TransactionClient,
    input: {
      productId: string;
      warehouseId: string;
      quantity: number;
      type: StockMovementType;
      actorId?: string;
      orderId?: string;
      note?: string;
      barcodes?: string[];
    },
  ) {
    const created: Array<{ id: string; barcode: string }> = [];
    const batchSize = 1000;
    for (let offset = 0; offset < input.quantity; offset += batchSize) {
      const count = Math.min(batchSize, input.quantity - offset);
      const units = Array.from({ length: count }, (_, index) => ({
        id: randomUUID(),
        barcode:
          input.barcodes?.[offset + index] ??
          `FS-${randomUUID().replaceAll('-', '').toUpperCase()}`,
        productId: input.productId,
        warehouseId: input.warehouseId,
      }));
      await tx.productUnit.createMany({ data: units });
      await tx.stockMovement.createMany({
        data: units.map((unit) => ({
          productUnitId: unit.id,
          type: input.type,
          actorId: input.actorId,
          orderId: input.orderId,
          toWarehouseId: input.warehouseId,
          note: input.note,
        })),
      });
      created.push(...units.map(({ id, barcode }) => ({ id, barcode })));
    }
    return created;
  }

  private getDateFilter(dateFrom?: string, dateTo?: string) {
    if (!dateFrom && !dateTo) return undefined;

    const gte = dateFrom ? new Date(dateFrom) : undefined;
    const lte = dateTo ? new Date(dateTo) : undefined;
    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      lte!.setUTCHours(23, 59, 59, 999);
    }

    if (gte && lte && gte > lte) {
      throw new BadRequestException('dateFrom must not be after dateTo');
    }

    return { ...(gte && { gte }), ...(lte && { lte }) };
  }
}
