import axiosApi from "@/axios";

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  children?: AdminCategory[];
}

export const getAdminCategories = async () => {
  const response =
    await axiosApi.get<AdminCategory[]>("/categories");

  return response.data;
};