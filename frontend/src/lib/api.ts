import { Category, Product } from "@/types/product";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

export async function fetcher<T>(
  endpoint: string,
  options?: RequestInit,
): Promise<T> {
  const res = await fetch(`${API_URL}${endpoint}`, {
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
    ...options,
  });

  if (!res.ok) {
    throw new Error(`Ошибка запроса к API (${res.status}): ${res.statusText}`);
  }

  return res.json();
}

export const getProducts = () => fetcher<Product[]>("/products");
export const getProductById = (id: string) =>
  fetcher<Product>(`/products/${id}`);
export const getCategories = () => fetcher<Category[]>("/categories");
