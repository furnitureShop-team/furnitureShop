import axiosApi from "@/axios";
import type { Category, Product } from "@/types/product";

export const getProducts = async (): Promise<Product[]> => {
  const { data } = await axiosApi.get<Product[]>("/products");
  return data;
};

export const getProductById = async (id: string): Promise<Product> => {
  const { data } = await axiosApi.get<Product>(`/products/${id}`);
  return data;
};

export const getCategories = async (): Promise<Category[]> => {
  const { data } = await axiosApi.get<Category[]>("/categories");
  return data;
};
