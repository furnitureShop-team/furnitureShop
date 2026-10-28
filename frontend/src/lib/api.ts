import axiosApi from "@/axios";
import type { Product } from "@/types/product";
import type { Category } from "@/types/category";
import { Banner } from "@/types/banner";

export const getProducts = async (filters?: {
  sale?: boolean;
  new?: boolean;
  hit?: boolean;
  categoryId?: string;
  categorySlug?: string;
}): Promise<Product[]> => {
  try {
    const params: Record<string, string> = {};

    if (filters?.sale) params.sale = "true";
    if (filters?.new) params.new = "true";
    if (filters?.hit) params.hit = "true";
    if (filters?.categoryId) params.categoryId = filters.categoryId;
    if (filters?.categorySlug) params.categorySlug = filters.categorySlug;

    const { data } = await axiosApi.get<Product[]>("/products", { params });
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("Failed to fetch products:", error);
    return [];
  }
};

export const getProductById = async (id: string): Promise<Product> => {
  const { data } = await axiosApi.get<Product>(`/products/${id}`);
  return data;
};

export const getCategories = async (): Promise<Category[]> => {
  try {
    const { data } = await axiosApi.get<Category[]>("/categories");
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("Failed to fetch categories:", error);
    return [];
  }
};

export const getActiveBanners = async (): Promise<Banner[]> => {
  try {
    const { data } = await axiosApi.get<Banner[]>("/banners");
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("Failed to fetch banners:", error);
    return [];
  }
};