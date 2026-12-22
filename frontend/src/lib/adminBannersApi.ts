import axiosApi from '@/axios';
import {
  BANNER_TEXT_FIELDS,
  type BannerPlacement,
  type BannerTexts,
} from './adminBannerTexts';

export interface AdminBanner extends BannerTexts {
  id: string;
  placement: BannerPlacement;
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

export interface CreateBannerPayload extends Partial<BannerTexts> {
  placement?: BannerPlacement;
  title: string;
  alt?: string;
  link?: string;
  isActive?: boolean;
  sortOrder?: number;
  startsAt?: string | null;
  endsAt?: string | null;
}

export const getAdminBanners = async () => {
  const response = await axiosApi.get<AdminBanner[]>('/banners/admin');

  return response.data;
};

export async function uploadAdminBannerImage(
  id: string,
  file: File,
): Promise<AdminBanner> {
  const formData = new FormData();

  formData.append('image', file);

  const { data } = await axiosApi.post<AdminBanner>(
    `/banners/${id}/image`,
    formData,
  );

  return data;
}

export const createAdminBanner = async (
  payload: CreateBannerPayload,
  image: File,
) => {
  const formData = new FormData();

  formData.append('title', payload.title);
  formData.append('image', image);

  if (payload.placement) {
    formData.append('placement', payload.placement);
  }

  for (const field of BANNER_TEXT_FIELDS) {
    const value = payload[field];
    if (value) formData.append(field, value);
  }

  if (payload.alt) {
    formData.append('alt', payload.alt);
  }

  if (payload.link) {
    formData.append('link', payload.link);
  }

  if (payload.isActive !== undefined) {
    formData.append('isActive', String(payload.isActive));
  }

  if (payload.sortOrder !== undefined) {
    formData.append('sortOrder', String(payload.sortOrder));
  }

  if (payload.startsAt) {
    formData.append('startsAt', payload.startsAt);
  }

  if (payload.endsAt) {
    formData.append('endsAt', payload.endsAt);
  }

  const response = await axiosApi.post<AdminBanner>('/banners', formData);

  return response.data;
};

export type UpdateBannerPayload = Omit<
  Partial<CreateBannerPayload>,
  'link' | 'alt'
> & {
  link?: string | null;
  alt?: string | null;
};

export const updateAdminBanner = async (
  id: string,
  payload: UpdateBannerPayload,
  imageFile?: File | null,
): Promise<AdminBanner> => {
  if (!imageFile) {
    const response = await axiosApi.patch<AdminBanner>(
      `/banners/${id}`,
      payload,
    );

    return response.data;
  }

  const formData = new FormData();

  Object.entries(payload).forEach(([key, value]) => {
    if (key === 'alt' && value === 'null') {
      formData.append(key, ' null ');
    } else if (value !== undefined) {
      formData.append(key, value === null ? 'null' : String(value));
    }
  });

  formData.append('image', imageFile);

  const response = await axiosApi.patch<AdminBanner>(
    `/banners/${id}`,
    formData,
  );

  return response.data;
};

export const deleteAdminBanner = async (id: string) => {
  await axiosApi.delete(`/banners/${id}`);
};
