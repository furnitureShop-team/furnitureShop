import type { Prisma } from '@prisma/client';

export const adminProductSelect = {
  id: true,
  name: true,
  nameKy: true,
  nameEn: true,
  slug: true,
  description: true,
  descriptionKy: true,
  descriptionEn: true,
  price: true,
  oldPrice: true,
  wholesalePrice: true,
  currency: true,
  stock: true,
  inventoryManaged: true,
  characteristics: true,
  isNew: true,
  isHit: true,
  isSale: true,
  isActive: true,
  categoryId: true,
  createdAt: true,
  updatedAt: true,
  category: {
    select: {
      id: true,
      name: true,
      slug: true,
    },
  },
  images: {
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ProductSelect;
