import axiosApi from "@/axios";
import type { Product } from "@/types/product";
import type { Category } from "@/types/category";
import { Banner } from "@/types/banner";

export const getProducts = async (): Promise<Product[]> => {
  try {
    const { data } = await axiosApi.get<Product[]>("/products");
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