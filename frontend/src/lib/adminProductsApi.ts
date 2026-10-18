import axiosApi from "@/axios";

export interface AdminProductCategory {
  id: string;
  name: string;
  slug: string;
}

export interface AdminProductImage {
  id: string;
  url: string;
  alt: string | null;
  sortOrder: number;
}

export interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  characteristics: Record<string, unknown> | null;

  price: string;
  oldPrice: string | null;
  wholesalePrice: string | null;
  currency: string;

  stock: number;

  isNew: boolean;
  isHit: boolean;
  isSale: boolean;

  categoryId: string;

  category?: AdminProductCategory;
  images?: AdminProductImage[];

  createdAt: string;
  updatedAt: string;
}

export const getAdminProducts = async () => {
  const response =
    await axiosApi.get<AdminProduct[]>("/products");

  return response.data;
};

export const deleteAdminProduct = async (
  productId: string,
) => {
  await axiosApi.delete(`/products/${productId}`);
};

export interface AdminProductPayload {
  name: string;
  slug: string;
  description?: string;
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

export const getAdminProduct = async (
  productId: string,
) => {
  const response = await axiosApi.get<AdminProduct>(
    `/products/${productId}`,
  );

  return response.data;
};

export const createAdminProduct = async (
  payload: AdminProductPayload,
) => {
  const response = await axiosApi.post<AdminProduct>(
    "/products",
    payload,
  );

  return response.data;
};

export const updateAdminProduct = async (
  productId: string,
  payload: AdminProductPayload,
) => {
  const response = await axiosApi.patch<AdminProduct>(
    `/products/${productId}`,
    payload,
  );

  return response.data;
};