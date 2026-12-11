import axiosApi from '@/axios';
import { buildAdminCategoryTree } from './adminCategoryTree';

export type CategorySegment = 'HOME' | 'OFFICE' | 'COMMON';

export interface AdminCategory {
  id: string;
  name: string;
  nameKy?: string | null;
  nameEn?: string | null;
  slug: string;
  image?: string | null;
  segment?: CategorySegment;
  parentId: string | null;
  children?: AdminCategory[];
}

export interface CreateCategoryPayload {
  name: string;
  nameKy?: string | null;
  nameEn?: string | null;
  slug: string;
  image?: string;
  segment?: CategorySegment;
  parentId?: string | null;
}

export const getAdminCategories = async () => {
  const response = await axiosApi.get<AdminCategory[]>('/categories');

  return buildAdminCategoryTree(response.data);
};

export const createAdminCategory = async (payload: CreateCategoryPayload) => {
  const response = await axiosApi.post<AdminCategory>('/categories', payload);

  return response.data;
};

export type UpdateCategoryPayload = Partial<CreateCategoryPayload>;

export const updateAdminCategory = async (
  id: string,
  payload: UpdateCategoryPayload,
) => {
  const response = await axiosApi.patch<AdminCategory>(
    `/categories/${id}`,
    payload,
  );

  return response.data;
};

export const deleteAdminCategory = async (id: string) => {
  await axiosApi.delete(`/categories/${id}`);
};
