import { cache } from "react";
import type { Product } from "@/types/product";
import type { Category } from "@/types/category";
import type { Banner } from "@/types/banner";

const serverApiUrl = process.env.API_URL_SERVER || "http://localhost:3001";

async function fetchApi<T>(url: string): Promise<T> {
  try {
    const response = await fetch(url, {
      next: { revalidate: 60 },
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status} at ${url}`);
    }

    const data = await response.json();
    return data as T;
  } catch (error) {
    console.error(`[API Error] Failed to fetch: ${url}`, error);

    throw error;
  }
}


export const getProducts = cache(async (filters?: {
  sale?: boolean;
  new?: boolean;
  hit?: boolean;
  categoryId?: string;
  categorySlug?: string;
}): Promise<Product[]> => {
  const params = new URLSearchParams();
  if (filters?.sale) params.append("sale", "true");
  if (filters?.new) params.append("new", "true");
  if (filters?.hit) params.append("hit", "true");
  if (filters?.categoryId) params.append("categoryId", filters.categoryId);
  if (filters?.categorySlug) params.append("categorySlug", filters.categorySlug);

  const queryString = params.toString();
  const url = `${serverApiUrl}/products${queryString ? `?${queryString}` : ''}`;

  const data = await fetchApi<Product[]>(url);
  return Array.isArray(data) ? data : [];
});

export const getCategories = cache(async (): Promise<Category[]> => {
  const data = await fetchApi<Category[]>(`${serverApiUrl}/categories`);
  return Array.isArray(data) ? data : [];
});

export const getActiveBanners = cache(async (): Promise<Banner[]> => {
  const data = await fetchApi<Banner[]>(`${serverApiUrl}/banners`);
  return Array.isArray(data) ? data : [];
});

export const getProductById = cache(async (id: string): Promise<Product | null> => {
  const url = `${serverApiUrl}/products/${encodeURIComponent(id)}`;

  const response = await fetch(url, { next: { revalidate: 60 } });
  if (response.status === 404) return null;

  if (!response.ok) {
    throw new Error(`Failed to fetch product with id ${id}: HTTP ${response.status}`);
  }

  return response.json();
});