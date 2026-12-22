import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axiosApi from '@/axios';
import { useAuthStore } from '@/store/useAuthStore';

vi.mock('@/axios', () => ({ default: { post: vi.fn(), get: vi.fn() } }));
vi.mock('@/store/useCartStore', () => ({
  useCartStore: { getState: () => ({}) },
}));

const apiError = (status: number, data: unknown) =>
  new AxiosError('failed', undefined, undefined, undefined, {
    status,
    data,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

describe('Google sign-in result from the API', () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([
    [{ code: 'GOOGLE_LINK_PASSWORD_REQUIRED' }, 'passwordRequired'],
    [{ code: 'GOOGLE_LINK_PASSWORD_INVALID' }, 'passwordInvalid'],
    [{ message: 'Google sign-in failed' }, 'unauthorized'],
  ])('maps a 401 with %o to %s', async (data, expected) => {
    vi.mocked(axiosApi.post).mockRejectedValue(apiError(401, data));
    await expect(
      useAuthStore.getState().loginWithGoogle({ idToken: 'token' }),
    ).resolves.toBe(expected);
  });

  it('keeps rate limits and server errors apart', async () => {
    vi.mocked(axiosApi.post).mockRejectedValueOnce(apiError(429, {}));
    await expect(
      useAuthStore.getState().loginWithGoogle({ idToken: 'token' }),
    ).resolves.toBe('rateLimit');

    vi.mocked(axiosApi.post).mockRejectedValueOnce(apiError(500, {}));
    await expect(
      useAuthStore.getState().loginWithGoogle({ idToken: 'token' }),
    ).resolves.toBe('error');
  });
});
