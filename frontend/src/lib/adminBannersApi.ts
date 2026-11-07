import axiosApi from "@/axios";

export interface AdminBanner {
  id: string;
  title: string;
  image: string;
  alt: string | null;
  link: string | null;
  isActive: boolean;
  sortOrder: number;
  startsAt: string | null;
  endsAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateBannerPayload {
  title: string;
  image: string;
  alt?: string;
  link?: string;
  isActive?: boolean;
  sortOrder?: number;
}

export const getAdminBanners = async () => {
  const response =
    await axiosApi.get<AdminBanner[]>("/banners/admin");

  return response.data;
};

export const createAdminBanner = async (
  payload: CreateBannerPayload,
) => {
  const response =
    await axiosApi.post<AdminBanner>("/banners", payload);

  return response.data;
};

export type UpdateBannerPayload = Omit<
  Partial<CreateBannerPayload>,
  "link" | "alt"
> & {
  link?: string | null;
  alt?: string | null;
};

export const updateAdminBanner = async (
  id: string,
  payload: UpdateBannerPayload,
) => {
  const response =
    await axiosApi.patch<AdminBanner>(`/banners/${id}`, payload);

  return response.data;
};

export const deleteAdminBanner = async (
  id: string,
) => {
  await axiosApi.delete(`/banners/${id}`);
};