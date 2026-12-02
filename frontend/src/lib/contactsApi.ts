import axiosApi from '@/axios';

export type StoreContactType = 'PHONE' | 'EMAIL' | 'ADDRESS' | 'BUSINESS_HOURS';

export type SocialPlatform = 'INSTAGRAM' | 'WHATSAPP' | 'TELEGRAM';

export interface StoreContact {
  id: string;
  type: StoreContactType;
  value: string;
  sortOrder: number;
}

export interface StoreSocialLink {
  id: string;
  platform: SocialPlatform;
  url: string;
}

export interface StoreContactsResponse {
  contacts: StoreContact[];
  socialLinks: StoreSocialLink[];
}

export interface CreateStoreContactPayload {
  type: StoreContactType;
  value: string;
  sortOrder?: number;
}

export type UpdateStoreContactPayload = Partial<CreateStoreContactPayload>;

export interface CreateSocialLinkPayload {
  platform: SocialPlatform;
  url: string;
}

export type UpdateSocialLinkPayload = Partial<CreateSocialLinkPayload>;

export async function getPublicContacts(): Promise<StoreContactsResponse> {
  const { data } = await axiosApi.get<StoreContactsResponse>('/contacts');

  return data;
}

export async function getAdminContacts(): Promise<StoreContactsResponse> {
  const { data } = await axiosApi.get<StoreContactsResponse>('/contacts/admin');

  return data;
}

export async function createStoreContact(
  payload: CreateStoreContactPayload,
): Promise<StoreContact> {
  const { data } = await axiosApi.post<StoreContact>(
    '/contacts/admin',
    payload,
  );

  return data;
}

export async function updateStoreContact(
  id: string,
  payload: UpdateStoreContactPayload,
): Promise<StoreContact> {
  const { data } = await axiosApi.patch<StoreContact>(
    `/contacts/admin/${encodeURIComponent(id)}`,
    payload,
  );

  return data;
}

export async function deleteStoreContact(id: string): Promise<void> {
  await axiosApi.delete(`/contacts/admin/${encodeURIComponent(id)}`);
}

export async function createSocialLink(
  payload: CreateSocialLinkPayload,
): Promise<StoreSocialLink> {
  const { data } = await axiosApi.post<StoreSocialLink>(
    '/contacts/admin/social-links',
    payload,
  );

  return data;
}

export async function updateSocialLink(
  id: string,
  payload: UpdateSocialLinkPayload,
): Promise<StoreSocialLink> {
  const { data } = await axiosApi.patch<StoreSocialLink>(
    `/contacts/admin/social-links/${encodeURIComponent(id)}`,
    payload,
  );

  return data;
}

export async function deleteSocialLink(id: string): Promise<void> {
  await axiosApi.delete(
    `/contacts/admin/social-links/${encodeURIComponent(id)}`,
  );
}
