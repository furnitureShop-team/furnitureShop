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
} from '@/types/auth';

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;

  login: (credentials: LoginCredentials) => Promise<boolean>;
  register: (credentials: RegisterCredentials) => Promise<boolean>;
  restoreSession: () => Promise<void>;
  logout: () => Promise<void>;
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

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  isLoading: false,
  isInitialized: false,
  error: null,

  updateToken: (token) => set({ accessToken: token }),

  login: async (credentials) => {
    set({
      isLoading: true,
      error: null,
    });

    try {
      const response = await axiosApi.post<LoginResponse>(
        '/auth/login',
        credentials,
      );

      set({
        user: response.data.user,
        accessToken: response.data.accessToken,
        isLoading: false,
        isInitialized: true,
        error: null,
      });

      await useCartStore.getState().setMode('authed');
      return true;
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
  },

  register: async (credentials) => {
    set({ isLoading: true, error: null });

    try {
      const response = await axiosApi.post<LoginResponse>(
        '/auth/register',
        credentials,
      );

      set({
        user: response.data.user,
        accessToken: response.data.accessToken,
        isLoading: false,
        isInitialized: true,
        error: null,
      });

      await useCartStore.getState().setMode('authed');
      return true;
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
  },

  restoreSession: async () => {
    if (get().isInitialized || get().isLoading) {
      return;
    }

    set({
      isLoading: true,
      error: null,
    });

    try {
      const refreshResponse =
        await axiosApi.post<RefreshResponse>('/auth/refresh');

      get().updateToken(refreshResponse.data.accessToken);

      const userResponse = await axiosApi.get<AuthUser>('/auth/me');

      set({
        user: userResponse.data,
        isLoading: false,
        isInitialized: true,
        error: null,
      });

      await useCartStore.getState().setMode('authed');
    } catch {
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
      await useCartStore.getState().clearCart();
      useCartStore.getState().setMode('guest');
    }
  },

  clearError: () => {
    set({ error: null });
  },
}));
