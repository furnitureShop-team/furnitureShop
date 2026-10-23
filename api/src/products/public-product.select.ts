import type { Prisma } from '@prisma/client';

export const publicProductSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  price: true,
  oldPrice: true,
  currency: true,
  stock: true,
  characteristics: true,
  isNew: true,
  isHit: true,
  isSale: true,
  isActive: true,
  categoryId: true,
  createdAt: true,
  updatedAt: true,
  category: true,
  images: {
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ProductSelect;
