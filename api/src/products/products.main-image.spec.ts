import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ProductsService } from './products.service.js';

describe('ProductsService main image updates', () => {
  let service: ProductsService;
  let prisma: any;

  const mainImage = {
    id: 'image-main',
    productId: 'product-1',
    type: 'IMAGE',
    isMain: true,
    sortOrder: 0,
  };

  beforeEach(() => {
    prisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'product-1' }]),
      productImage: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    };

    prisma.$transaction = vi.fn(
      async (callback: (db: typeof prisma) => Promise<unknown>) =>
        callback(prisma),
    );

    service = new ProductsService(prisma as PrismaService);
  });

  it('makes the first image main when the product has only a video', async () => {
    const video = {
      id: 'video-1',
      productId: 'product-1',
      type: 'VIDEO',
      isMain: false,
      sortOrder: 0,
    };

    const newImage = {
      id: 'image-1',
      productId: 'product-1',
      type: 'IMAGE',
      isMain: true,
      sortOrder: 1,
    };

    prisma.productImage.findMany.mockResolvedValue([video]);
    prisma.productImage.create.mockResolvedValue(newImage);

    const result = await service.addImage(
      'product-1',
      'https://example.com/image.jpg',
    );

    expect(prisma.productImage.create).toHaveBeenCalledWith({
      data: {
        productId: 'product-1',
        url: 'https://example.com/image.jpg',
        isMain: true,
        sortOrder: 1,
        type: 'IMAGE',
      },
    });

    expect(result).toEqual(newImage);
    expect(video.isMain).toBe(false);
    expect(prisma.productImage.update).not.toHaveBeenCalled();
  });

  it('assigns another image as main when the current main image is unset', async () => {
    const nextImage = {
      id: 'image-next',
      productId: 'product-1',
      type: 'IMAGE',
      isMain: false,
      sortOrder: 1,
    };

    prisma.productImage.findFirst
      .mockResolvedValueOnce(mainImage)
      .mockResolvedValueOnce(nextImage);

    prisma.productImage.update
      .mockResolvedValueOnce({ ...mainImage, isMain: false })
      .mockResolvedValueOnce({ ...nextImage, isMain: true });

    await service.updateImage('product-1', 'image-main', {
      isMain: false,
    });

    expect(prisma.productImage.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'image-main' },
      data: {
        alt: undefined,
        isMain: false,
        sortOrder: undefined,
      },
    });

    expect(prisma.productImage.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'image-next' },
      data: { isMain: true },
    });
  });

  it('does not unset the only image marked as main', async () => {
    prisma.productImage.findFirst
      .mockResolvedValueOnce(mainImage)
      .mockResolvedValueOnce(null);

    await expect(
      service.updateImage('product-1', 'image-main', {
        isMain: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.productImage.update).not.toHaveBeenCalled();
  });
});
