import type { Prisma } from '@prisma/client';
import { id } from './helpers.ts';

export async function seedReviews(
  db: Prisma.TransactionClient,
): Promise<void> {
  const reviews = [
    [
      'user',
      'chair',
      5,
      'Удобное кресло с хорошей поддержкой спины.',
      true,
    ],
    [
      'company',
      'table',
      4,
      'Хороший стол, но сборка заняла много времени.',
      true,
    ],
    [
      'manager',
      'sofa',
      3,
      'Мягкий диван, но цвет отличается от фотографии.',
      false,
    ],
  ] as const;

  for (const [userId, productId, rating, comment, isPublished] of reviews) {
    await db.review.upsert({
      where: {
        userId_productId: {
          userId: id(userId),
          productId: id(productId),
        },
      },
      update: {
        rating,
        comment,
        isPublished,
      },
      create: {
        userId: id(userId),
        productId: id(productId),
        rating,
        comment,
        isPublished,
      },
    });
  }
}