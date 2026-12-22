import type { Category } from '@/types/category';

export type MediaType = 'IMAGE' | 'VIDEO' | 'PDF';

export interface ProductImage {
  id: string;
  url: string;
  alt: string | null;
  isMain: boolean;
  sortOrder: number;
  type: MediaType;
  productId: string;
  createdAt: string;
}

export interface Product {
  id: string;
  name: string;
  nameKy?: string | null;
  nameEn?: string | null;
  slug: string;
  description: string | null;

  price: string;
  oldPrice: string | null;
  currency: string;

  stock: number;

  characteristics: Record<string, unknown> | null;

  isNew: boolean;
  isHit: boolean;
  isSale: boolean;

  categoryId: string;

  createdAt: string;
  updatedAt: string;

  category: Category;
  images: ProductImage[];
}

export interface ProductPage {
  data: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
