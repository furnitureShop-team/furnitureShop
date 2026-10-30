import type { Product } from "@/types/product";
import type { Category } from "@/types/category";
import type { Banner } from "@/types/banner";

const serverApiUrl = process.env.API_URL_SERVER || "http://localhost:3001";

export const getProducts = async (filters?: {
  sale?: boolean;
  new?: boolean;
  hit?: boolean;
  categoryId?: string;
  categorySlug?: string;
}): Promise<Product[]> => {
  try {
    const params = new URLSearchParams();

    if (filters?.sale) params.append("sale", "true");
    if (filters?.new) params.append("new", "true");
    if (filters?.hit) params.append("hit", "true");
    if (filters?.categoryId) params.append("categoryId", filters.categoryId);
    if (filters?.categorySlug) params.append("categorySlug", filters.categorySlug);

    const url = `${serverApiUrl}/products?${params.toString()}`;

    const response = await fetch(url, {
      next: { revalidate: 60 },
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("Failed to fetch products:", error);
    return [];
  }
};

export const getProductById = async (
  id: string,
): Promise<Product | null> => {
  const url = `${serverApiUrl}/products/${encodeURIComponent(id)}`;

  const response = await fetch(url, {
    next: { revalidate: 60 },
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(
      `Failed to fetch product with id ${id}: HTTP ${response.status}`,
    );
  }

  return response.json();
};

export const getCategories = async (): Promise<Category[]> => {
  try {
    const url = `${serverApiUrl}/categories`;
    const response = await fetch(url, {
      next: { revalidate: 60 },
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("Failed to fetch categories:", error);
    return [];
  }
};

export const getActiveBanners = async (): Promise<Banner[]> => {
  try {
    const url = `${serverApiUrl}/banners`;
    const response = await fetch(url, {
      next: { revalidate: 60 },
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error("Failed to fetch banners:", error);
    return [];
  }
};