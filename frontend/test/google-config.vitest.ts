import { beforeEach, describe, expect, it, vi } from 'vitest';
import axiosApi from '@/axios';
import {
  getGoogleClientId,
  resetGoogleClientIdCache,
} from '@/lib/googleConfig';

vi.mock('@/axios', () => ({ default: { get: vi.fn() } }));

describe('Google client id from the API', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resetGoogleClientIdCache();
  });

  it('asks the API once and reuses the answer', async () => {
    vi.mocked(axiosApi.get).mockResolvedValue({
      data: { clientId: ' id.apps.googleusercontent.com ' },
    });

    await expect(getGoogleClientId()).resolves.toBe(
      'id.apps.googleusercontent.com',
    );
    await expect(getGoogleClientId()).resolves.toBe(
      'id.apps.googleusercontent.com',
    );
    expect(axiosApi.get).toHaveBeenCalledOnce();
    expect(axiosApi.get).toHaveBeenCalledWith('/auth/google/config');
  });

  it('treats a missing id as sign-in turned off', async () => {
    vi.mocked(axiosApi.get).mockResolvedValue({ data: { clientId: null } });
    await expect(getGoogleClientId()).resolves.toBeNull();
  });

  it('hides the button on a network error and retries later', async () => {
    vi.mocked(axiosApi.get)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ data: { clientId: 'id' } });

    await expect(getGoogleClientId()).resolves.toBeNull();
    await expect(getGoogleClientId()).resolves.toBe('id');
  });
});
