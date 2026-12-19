import axios, { CanceledError, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/store/useAuthStore';
import { redirectToLocalizedLogin } from '@/lib/authRecoveryNavigation';
import {
  assertAuthSession,
  authRequestTimeout,
  getAuthSession,
  runAuthCookieRequest,
} from '@/lib/authSession';
import type { RefreshResponse } from '@/types/auth';

const axiosApi = axios.create({ baseURL: '/api', withCredentials: true });

type SessionRequest = InternalAxiosRequestConfig & {
  authSession?: AbortSignal;
  sentToken?: string | null;
  _retry?: boolean;
};

let refresh: { owner: AbortSignal; promise: Promise<void> } | undefined;

export function refreshSession(owner: AbortSignal): Promise<void> {
  assertAuthSession(owner);
  if (refresh?.owner === owner) return refresh.promise;
  const expectedAccount = useAuthStore.getState().user?.id;

  let onSessionEnd!: () => void;
  const canceled = new Promise<never>((_resolve, reject) => {
    onSessionEnd = () =>
      reject(new CanceledError('Authentication session changed'));
    owner.addEventListener('abort', onSessionEnd, { once: true });
  });

  const operation = runAuthCookieRequest(async () => {
    assertAuthSession(owner);
    try {
      const { data } = await axios.post<RefreshResponse>(
        '/api/auth/refresh',
        {},
        {
          withCredentials: true,
          timeout: authRequestTimeout,
          headers: { 'X-Auth-Account': expectedAccount },
        },
      );
      assertAuthSession(owner);
      const auth = useAuthStore.getState();
      if (!data.user || !data.accessToken || data.user.id !== auth.user?.id) {
        throw new CanceledError('Refresh did not match the current account');
      }
      // Keep the wishlist session identity stable across a verified token rotation.
      if (auth.wishlistSession?.user === auth.user) {
        auth.wishlistSession.accessToken = data.accessToken;
      }
      auth.updateToken(data.accessToken);
    } catch (error) {
      assertAuthSession(owner);
      // The current session's own refresh failure should reach its callers.
      owner.removeEventListener('abort', onSessionEnd);
      const expiredSession = useAuthStore.getState().expireSession();
      if (expiredSession === getAuthSession()) redirectToLocalizedLogin();
      throw error;
    }
  });

  const promise = Promise.race([operation, canceled]).finally(() => {
    owner.removeEventListener('abort', onSessionEnd);
    if (refresh?.owner === owner) refresh = undefined;
  });
  refresh = { owner, promise };
  return promise;
}

axiosApi.interceptors.request.use(
  (request: SessionRequest) => {
    // Axios runs this interceptor in the invocation stack, before dispatch.
    const owner = request.authSession ?? getAuthSession();
    assertAuthSession(owner);
    request.authSession = owner;
    const token = useAuthStore.getState().accessToken;
    request.sentToken = token;
    if (token) request.headers.set('Authorization', `Bearer ${token}`);
    else request.headers.delete('Authorization');
    return request;
  },
  (error: unknown) => {
    throw error;
  },
  { synchronous: true },
);

axiosApi.interceptors.response.use(
  (response) => {
    const { authSession } = response.config as SessionRequest;
    if (authSession) assertAuthSession(authSession);
    return response;
  },
  async (error: unknown) => {
    if (!axios.isAxiosError(error)) throw error;
    const request = error.config as SessionRequest | undefined;
    const owner = request?.authSession;
    if (!owner) throw error;
    assertAuthSession(owner);

    if (
      error.response?.status !== 401 ||
      request._retry ||
      !request.sentToken ||
      request.url?.includes('/auth/')
    ) {
      throw error;
    }

    request._retry = true;
    if (useAuthStore.getState().accessToken === request.sentToken) {
      await refreshSession(owner);
    }
    assertAuthSession(owner);
    return axiosApi(request);
  },
);

export default axiosApi;
