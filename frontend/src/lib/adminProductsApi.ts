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