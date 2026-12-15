import axios from 'axios';
import { create } from 'zustand';
import axiosApi from '@/axios';
import { useCartStore } from './useCartStore';
import type {
  AuthUser,
  LoginCredentials,
  LoginResponse,
  RefreshResponse,
  RegisterCredentials,
  GoogleLoginCredentials,
  GoogleLoginResult,
} from '@/types/auth';

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;

  login: (credentials: LoginCredentials) => Promise<boolean>;
  loginWithGoogle: (
    credentials: GoogleLoginCredentials,
  ) => Promise<GoogleLoginResult>;
  register: (credentials: RegisterCredentials) => Promise<boolean>;
  restoreSession: () => Promise<void>;
  logout: () => Promise<void>;
  expireSession: () => Promise<void>;
  clearError: () => void;
  updateToken: (token: string) => void;
}

const getErrorMessage = (error: unknown): string => {
  if (
    axios.isAxiosError<{
      message?: string | string[];
    }>(error)
  ) {
    const message = error.response?.data?.message;

    if (Array.isArray(message)) {
      return message.join(', ');
    }

    if (typeof message === 'string') {
      return message;
    }
  }

  return 'Authentication request failed';
};

async function initializeAuthenticatedCart(): Promise<void> {
  try {
    await useCartStore.getState().setMode('authed');
  } catch (error) {
    console.error('Cart initialization failed', error);
  }
}

function getGoogleLoginError(error: unknown): GoogleLoginResult {
  if (!axios.isAxiosError<{ message?: string }>(error)) {
    return 'network';
  }

  const status = error.response?.status;
  const message = error.response?.data?.message;

  if (!error.response) return 'network';
  if (status === 429) return 'rateLimit';

  if (status === 401) {
    if (
      message ===
      'A valid account password is required to link this Google account'
    ) {
      return 'passwordRequired';
    }

    if (message === 'Google sign-in is available only for customer accounts') {
      return 'staff';
    }

    return 'unauthorized';
  }

  return 'error';
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  isLoading: false,
  isInitialized: false,
  error: null,

  updateToken: (token) => set({ accessToken: token }),

  login: async (credentials) => {
    set({ isLoading: true, error: null });

    let data: LoginResponse;
    try {
      const response = await axiosApi.post<LoginResponse>(
        '/auth/login',
        credentials,
      );
      data = response.data;
    } catch (error) {
      set({
        user: null,
        accessToken: null,
        isLoading: false,
        isInitialized: true,
        error: getErrorMessage(error),
      });
      return false;
    }

    set({
      user: data.user,
      accessToken: data.accessToken,
      isLoading: false,
      isInitialized: true,
      error: null,
    });

    await initializeAuthenticatedCart();
    return true;
  },

  loginWithGoogle: async (credentials) => {
    set({ isLoading: true, error: null });

    let data: LoginResponse;

    try {
      const response = await axiosApi.post<LoginResponse>(
        '/auth/google',
        credentials,
      );

      data = response.data;
    } catch (error) {
      set({
        isLoading: false,
        error: null,
      });

      return getGoogleLoginError(error);
    }

    set({
      user: data.user,
      accessToken: data.accessToken,
      isLoading: false,
      isInitialized: true,
      error: null,
    });

    await initializeAuthenticatedCart();

    return 'success';
  },

  register: async (credentials) => {
    set({ isLoading: true, error: null });

    let data: LoginResponse;
    try {
      const response = await axiosApi.post<LoginResponse>(
        '/auth/register',
        credentials,
      );
      data = response.data;
    } catch (error) {
      set({
        user: null,
        accessToken: null,
        isLoading: false,
        isInitialized: true,
        error: getErrorMessage(error),
      });
      return false;
    }

    set({
      user: data.user,
      accessToken: data.accessToken,
      isLoading: false,
      isInitialized: true,
      error: null,
    });

    await initializeAuthenticatedCart();
    return true;
  },

  restoreSession: async () => {
    if (get().isInitialized || get().isLoading) return;

    set({ isLoading: true, error: null });

    let user: AuthUser;
    try {
      const refreshResponse =
        await axiosApi.post<RefreshResponse>('/auth/refresh');

      get().updateToken(refreshResponse.data.accessToken);

      const userResponse = await axiosApi.get<AuthUser>('/auth/me');
      user = userResponse.data;
    } catch {
      set({
        user: null,
        accessToken: null,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
      await useCartStore.getState().setMode('guest');
      return;
    }

    set({
      user,
      isLoading: false,
      isInitialized: true,
      error: null,
    });

    await initializeAuthenticatedCart();
  },

  expireSession: async () => {
    set({
      user: null,
      accessToken: null,
      isLoading: false,
      isInitialized: true,
      error: null,
    });
    await useCartStore.getState().setMode('guest');
  },

  logout: async () => {
    try {
      await axiosApi.post('/auth/logout');
    } finally {
      set({
        user: null,
        accessToken: null,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
      await useCartStore.getState().setMode('guest');
    }
  },

  clearError: () => {
    set({ error: null });
  },
}));
