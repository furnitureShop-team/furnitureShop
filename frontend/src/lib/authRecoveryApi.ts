import axiosApi from '@/axios';

export interface PasswordResetRequestResult {
  message: string;
  resendAfterSeconds: number;
}

export interface PasswordResetCredentials {
  token?: string;
  email?: string;
  code?: string;
}

export async function requestPasswordReset(
  email: string,
  locale = 'ru',
): Promise<PasswordResetRequestResult> {
  const response = await axiosApi.post<PasswordResetRequestResult>(
    '/auth/forgot-password',
    { email, locale },
  );
  return response.data;
}

export async function resetPassword(
  credentials: PasswordResetCredentials,
  password: string,
): Promise<void> {
  await axiosApi.post('/auth/reset-password', { ...credentials, password });
}

export async function verifyPasswordResetCode(
  email: string,
  code: string,
): Promise<void> {
  await axiosApi.post('/auth/verify-reset-code', { email, code });
}
