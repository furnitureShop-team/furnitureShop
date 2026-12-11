import 'reflect-metadata';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CategoriesService } from './categories.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('CategoriesService parent validation', () => {
  const createPrismaMock = () => {
    const categories = [
      {
        id: 'root',
        slug: 'root',
        parentId: null,
        name: 'Root',
        nameKy: null,
        nameEn: null,
        parent: null,
        children: [],
      },
      { id: 'child', slug: 'child', parentId: 'root' },
      { id: 'grandchild', slug: 'grandchild', parentId: 'child' },
      { id: 'other', slug: 'other', parentId: null },
    ];

    return {
      category: {
        findUnique: vi.fn(
          async ({ where }: { where: { id: string } }) =>
            categories.find((category) => category.id === where.id) ?? null,
        ),
        update: vi.fn().mockResolvedValue({ id: 'root' }),
        count: vi.fn().mockResolvedValue(0),
        delete: vi.fn().mockResolvedValue({ id: 'root' }),
      },
      product: {
        count: vi.fn().mockResolvedValue(0),
      },
    };
  };

  let prisma: ReturnType<typeof createPrismaMock>;
  let service: CategoriesService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new CategoriesService(prisma as unknown as PrismaService);
  });

  it('returns an existing category', async () => {
    await expect(service.findOne('root')).resolves.toMatchObject({
      id: 'root',
      slug: 'root',
    });
  });

  it('returns 404 when the category does not exist', async () => {
    await expect(service.findOne('missing')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('returns 400 for self-parent assignment without updating the tree', async () => {
    await expect(
      service.update('root', { parentId: 'root' }),
    ).rejects.toMatchObject({
      status: 400,
      message: 'Category cannot be its own parent',
    });

    expect(prisma.category.update).not.toHaveBeenCalled();
    expect(prisma.category.findUnique).toHaveBeenCalledTimes(1);
  });

  it.each(['child', 'grandchild'])(
    'rejects descendant %s as parent without updating the tree',
    async (parentId) => {
      await expect(service.update('root', { parentId })).rejects.toMatchObject({
        status: 400,
        message:
          'Cannot set a descendant category as parent (cyclic dependency detected)',
      });

      expect(prisma.category.update).not.toHaveBeenCalled();
    },
  );

  it('preserves deletion protection for a category with children', async () => {
    prisma.category.count.mockResolvedValue(1);

    await expect(service.remove('root')).rejects.toMatchObject({
      status: 409,
    });

    expect(prisma.category.count).toHaveBeenCalledWith({
      where: { parentId: 'root' },
    });
    expect(prisma.category.delete).not.toHaveBeenCalled();
    expect(prisma.product.count).not.toHaveBeenCalled();
  });

  it('preserves deletion protection for a category with products', async () => {
    prisma.product.count.mockResolvedValue(1);

    await expect(service.remove('root')).rejects.toMatchObject({
      status: 409,
    });

    expect(prisma.product.count).toHaveBeenCalledWith({
      where: { categoryId: 'root' },
    });
    expect(prisma.category.delete).not.toHaveBeenCalled();
  });

  it('allows assigning an unrelated category as parent', async () => {
    await service.update('root', { parentId: 'other' });

    expect(prisma.category.update).toHaveBeenCalledWith({
      where: { id: 'root' },
      data: expect.objectContaining({
        parent: {
          connect: { id: 'other' },
        },
      }),
    });
  });

  it('allows removing the parent with null', async () => {
    await service.update('child', { parentId: null });

    expect(prisma.category.update).toHaveBeenCalledWith({
      where: { id: 'child' },
      data: expect.objectContaining({
        parent: {
          disconnect: true,
        },
      }),
    });
  });

  it('does not change the parent when parentId is omitted', async () => {
    await service.update('root', { name: 'Updated category' });

    expect(prisma.category.update).toHaveBeenCalledOnce();

    const [query] = prisma.category.update.mock.calls[0]!;

    expect(query.data).not.toHaveProperty('parent');
    expect(query.data.name).toBe('Updated category');
  });

  it('allows deleting a category without children or products', async () => {
    await service.remove('other');

    expect(prisma.category.delete).toHaveBeenCalledWith({
      where: { id: 'other' },
    });
  });
});
