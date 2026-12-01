import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AxiosResponse } from 'axios';
import axiosApi from '@/axios';
import { useAuthStore } from '@/store/useAuthStore';
import { useCartStore } from '@/store/useCartStore';
import type { AuthUser, LoginResponse, RefreshResponse } from '@/types/auth';

vi.mock('@/axios', () => ({
  default: {
    post: vi.fn(),
    get: vi.fn(),
  },
}));

const user = { id: 'user-1', role: 'USER' } as AuthUser;
const loginData = { user, accessToken: 'valid-access-token' } as LoginResponse;

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({
    user: null,
    accessToken: null,
    isLoading: false,
    isInitialized: false,
    error: null,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('auth survives cart initialization errors (F-12)', () => {
  it('keeps the successful login session', async () => {
    vi.mocked(axiosApi.post).mockResolvedValueOnce({
      data: loginData,
    } as AxiosResponse<LoginResponse>);
    vi.spyOn(useCartStore.getState(), 'setMode').mockRejectedValueOnce(
      new Error('merge failed'),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const success = await useAuthStore.getState().login({
      username: 'test-user',
      password: 'test-password',
    });

    expect(success).toBe(true);
    expect(useAuthStore.getState().user).toEqual(user);
    expect(useAuthStore.getState().accessToken).toBe('valid-access-token');
  });

  it('keeps the restored session after a cart merge failure', async () => {
    vi.mocked(axiosApi.post).mockResolvedValueOnce({
      data: { accessToken: 'restored-token' } as RefreshResponse,
    } as AxiosResponse<RefreshResponse>);
    vi.mocked(axiosApi.get).mockResolvedValueOnce({
      data: user,
    } as AxiosResponse<AuthUser>);
    vi.spyOn(useCartStore.getState(), 'setMode').mockRejectedValueOnce(
      new Error('merge failed'),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await useAuthStore.getState().restoreSession();

    expect(useAuthStore.getState().user).toEqual(user);
    expect(useAuthStore.getState().accessToken).toBe('restored-token');
    expect(useAuthStore.getState().isInitialized).toBe(true);
  });
});
