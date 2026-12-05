import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductsService } from './products.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('ProductsService admin characteristics', () => {
  const findMany = vi.fn();

  const service = new ProductsService({
    product: { findMany },
  } as unknown as PrismaService);

  beforeEach(() => {
    findMany.mockReset();
  });

  it('returns unique characteristic values from all products', async () => {
    findMany.mockResolvedValue([
      {
        characteristics: {
          material: 'Oak',
          assemblyRequired: true,
          legacy: 'preserved',
        },
      },
      {
        characteristics: {
          material: 'Oak',
          assemblyRequired: false,
        },
      },
      {
        characteristics: {
          material: ' Pine ',
          assemblyRequired: true,
        },
      },
      {
        characteristics: null,
      },
    ]);

    await expect(service.findAdminCharacteristics()).resolves.toEqual({
      material: ['Oak', 'Pine'],
      assemblyRequired: [false, true],
    });

    expect(findMany).toHaveBeenCalledOnce();
    expect(findMany).toHaveBeenCalledWith({
      select: {
        characteristics: true,
      },
    });
  });

  it('ignores invalid characteristic values and non-object data', async () => {
    findMany.mockResolvedValue([
      {
        characteristics: {
          material: 123,
          assemblyRequired: 'true',
        },
      },
      {
        characteristics: {
          material: '   ',
          assemblyRequired: null,
        },
      },
      {
        characteristics: ['not', 'an object'],
      },
      {
        characteristics: null,
      },
    ]);

    await expect(service.findAdminCharacteristics()).resolves.toEqual({
      material: [],
      assemblyRequired: [],
    });
  });
});
