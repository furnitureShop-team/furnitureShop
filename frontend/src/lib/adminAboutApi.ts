import axiosApi from '@/axios';
import type {
  AdminAboutPage,
  AdminAboutHighlight,
  LocalizedText,
} from '@/types/about';

export interface UpdateAboutPayload {
  title?: Partial<LocalizedText>;
  description?: Partial<LocalizedText>;
}

export interface CreateAboutHighlightPayload {
  title: LocalizedText;
  description: LocalizedText;
  sortOrder?: number;
}

export interface UpdateAboutHighlightPayload {
  title?: Partial<LocalizedText>;
  description?: Partial<LocalizedText>;
  sortOrder?: number;
}

export const getAdminAbout = async (): Promise<AdminAboutPage> => {
  const response = await axiosApi.get<AdminAboutPage>('/about/admin');

  return response.data;
};

export const updateAdminAbout = async (
  payload: UpdateAboutPayload,
): Promise<void> => {
  await axiosApi.patch('/about/admin', payload);
};

export const createAdminAboutHighlight = async (
  payload: CreateAboutHighlightPayload,
): Promise<AdminAboutHighlight> => {
  const response = await axiosApi.post<AdminAboutHighlight>(
    '/about/admin/highlights',
    payload,
  );

  return response.data;
};

export const updateAdminAboutHighlight = async (
  id: string,
  payload: UpdateAboutHighlightPayload,
): Promise<AdminAboutHighlight> => {
  const response = await axiosApi.patch<AdminAboutHighlight>(
    `/about/admin/highlights/${id}`,
    payload,
  );

  return response.data;
};

export const deleteAdminAboutHighlight = async (id: string): Promise<void> => {
  await axiosApi.delete(`/about/admin/highlights/${id}`);
};
