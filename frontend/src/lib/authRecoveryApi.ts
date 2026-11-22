import axiosApi from '@/axios';

export async function requestPasswordReset(email: string): Promise<void> {
  await axiosApi.post('/auth/forgot-password', { email });
}

export async function resetPassword(
  token: string,
  password: string,
): Promise<void> {
  await axiosApi.post('/auth/reset-password', { token, password });
}
