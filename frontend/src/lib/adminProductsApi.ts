import axiosApi from '@/axios';
import type { AdminProductsQuery } from '@/lib/adminProductsQuery';

export interface AdminProductCategory {
  id: string;
  name: string;
  slug: string;
}

export interface AdminProductImage {
  id: string;
  url: string;
  alt: string | null;
  isMain: boolean;
  sortOrder: number;
  type: 'IMAGE' | 'VIDEO';
  productId: string;
  createdAt: string;
}

export interface AdminProduct {
  id: string;
  name: string;
  nameKy: string | null;
  nameEn: string | null;
  slug: string;
  description: string | null;
  descriptionKy: string | null;
  descriptionEn: string | null;
  characteristics: Record<string, unknown> | null;

  price: string;
  oldPrice: string | null;
  wholesalePrice: string | null;
  currency: string;

  stock: number;
  inventoryManaged: boolean;
  isActive: boolean;

  isNew: boolean;
  isHit: boolean;
  isSale: boolean;

  categoryId: string;

  category?: AdminProductCategory;
  images?: AdminProductImage[];

  createdAt: string;
  updatedAt: string;
}

export interface AdminProductsPageResponse {
  data: AdminProduct[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AdminProductCharacteristicsOptions {
  material: string[];
  assemblyRequired: boolean[];
}

export const getAdminProducts = async (
  query: AdminProductsQuery,
  signal?: AbortSignal,
): Promise<AdminProductsPageResponse> => {
  const { page, limit, status } = query;

  const response = await axiosApi.get<AdminProductsPageResponse>(
    '/products/admin/list',
    {
      params: {
        page,
        limit,
        status: status === 'all' ? undefined : status,
      },
      signal,
    },
  );

  return response.data;
};

export const getAdminProductCharacteristics =
  async (): Promise<AdminProductCharacteristicsOptions> => {
    const response = await axiosApi.get<AdminProductCharacteristicsOptions>(
      '/products/admin/characteristics',
    );

    return response.data;
  };

export const deleteAdminProduct = async (productId: string) => {
  await axiosApi.delete(`/products/${productId}`);
};

export const restoreAdminProduct = async (productId: string) => {
  const response = await axiosApi.patch<AdminProduct>(
    `/products/${productId}/restore`,
  );

  return response.data;
};

export interface AdminProductPayload {
  name: string;
  nameKy?: string | null;
  nameEn?: string | null;
  slug: string;
  description?: string;
  descriptionKy?: string | null;
  descriptionEn?: string | null;
  price: number;
  oldPrice?: number | null;
  wholesalePrice?: number | null;
  currency: string;
  stock: number;
  characteristics?: Record<string, unknown>;
  isNew: boolean;
  isHit: boolean;
  isSale: boolean;
  categoryId: string;
}

export type AdminProductUpdatePayload = Partial<AdminProductPayload>;

export const getAdminProduct = async (productId: string) => {
  const response = await axiosApi.get<AdminProduct>(
    `/products/admin/${productId}`,
  );

  return response.data;
};

export const createAdminProduct = async (payload: AdminProductPayload) => {
  const response = await axiosApi.post<AdminProduct>('/products', payload);

  return response.data;
};

export const updateAdminProduct = async (
  productId: string,
  payload: AdminProductUpdatePayload,
) => {
  const response = await axiosApi.patch<AdminProduct>(
    `/products/${productId}`,
    payload,
  );

  return response.data;
};
export interface UpdateProductImagePayload {
  alt?: string;
  isMain?: boolean;
  sortOrder?: number;
}

export const uploadAdminProductImage = async (
  productId: string,
  file: File,
) => {
  const formData = new FormData();
  formData.append('image', file);

  const response = await axiosApi.post<AdminProductImage>(
    `/products/${productId}/images`,
    formData,
    {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    },
  );

  return response.data;
};

export const updateAdminProductImage = async (
  productId: string,
  imageId: string,
  payload: UpdateProductImagePayload,
) => {
  const response = await axiosApi.patch<AdminProductImage>(
    `/products/${productId}/images/${imageId}`,
    payload,
  );

  return response.data;
};

export const deleteAdminProductImage = async (
  productId: string,
  imageId: string,
) => {
  await axiosApi.delete(`/products/${productId}/images/${imageId}`);
};
