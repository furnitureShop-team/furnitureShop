import type { Prisma } from '@prisma/client';
import { id } from './helpers.ts';

export async function seedWishlist(
  db: Prisma.TransactionClient,
): Promise<void> {
  const wishlist = [
    ['user', 'sofa'],
    ['user', 'bed'],
    ['company', 'office-sofa'],
  ] as const;

  for (const [userId, productId] of wishlist) {
    await (db as any).wishlist.upsert({
      where: {
        userId_productId: {
          userId: id(userId),
          productId: id(productId),
        },
      },
      update: {},
      create: {
        userId: id(userId),
        productId: id(productId),
      },
    });
  }
}
