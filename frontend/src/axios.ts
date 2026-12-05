import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/store/useAuthStore';
import { getLocaleFromPath, getSafeReturnPath } from '@/lib/safeAuthRedirect';

const axiosApi = axios.create({
  baseURL: '/api',
  withCredentials: true,
});

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}> = [];

type QueueResult = { ok: true; token: string } | { ok: false; reason: unknown };

const processQueue = (result: QueueResult) => {
  failedQueue.forEach((prom) => {
    if (result.ok) {
      prom.resolve(result.token);
    } else {
      prom.reject(result.reason);
    }
  });
  failedQueue = [];
};

axiosApi.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

axiosApi.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    if (error.response?.status !== 401 || originalRequest._retry) {
      return Promise.reject(error);
    }

    if (originalRequest.url?.includes('/auth/')) {
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      })
        .then((token) => {
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${token}`;
          }
          return axiosApi(originalRequest);
        })
        .catch((err) => Promise.reject(err));
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      const { data } = await axios.post(
        '/api/auth/refresh',
        {},
        { withCredentials: true },
      );

      const newAccessToken = data.accessToken;

      useAuthStore.getState().updateToken(newAccessToken);

      if (originalRequest.headers) {
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      }

      processQueue({ ok: true, token: newAccessToken });

      return axiosApi(originalRequest);
    } catch (refreshError: unknown) {
      processQueue({ ok: false, reason: refreshError });

      await useAuthStore.getState().expireSession();

      if (typeof window !== 'undefined') {
        const { pathname, search, hash } = window.location;

        const locale = getLocaleFromPath(pathname);

        const returnTo = getSafeReturnPath(
          `${pathname}${search}${hash}`,
          locale,
        );

        const params = new URLSearchParams({ returnTo });

        const loginUrl = `/${locale}/login?${params.toString()}`;

        window.location.replace(loginUrl);
      }

      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  },
);

export default axiosApi;
