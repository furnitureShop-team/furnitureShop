import axios from 'axios';
import { create } from 'zustand';
import axiosApi from '@/axios';
import {
  advanceAuthSession,
  assertAuthSession,
  authRequestTimeout,
  getAuthSession,
  runAuthCookieRequest,
} from '@/lib/authSession';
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
  expireSession: () => AbortSignal;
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

export const useAuthStore = create<AuthState>((set, get) => {
  function beginTransition(isLoading: boolean): AbortSignal {
    const owner = advanceAuthSession();
    set({
      user: null,
      accessToken: null,
      isLoading,
      isInitialized: !isLoading || get().isInitialized,
      error: null,
    });
    const cart = useCartStore.getState();
    if (cart.mode === 'authed') void cart.setMode('guest');
    return owner;
  }

  async function authenticate(
    path: '/auth/login' | '/auth/register' | '/auth/refresh',
    credentials?: LoginCredentials | RegisterCredentials,
  ): Promise<boolean> {
    const owner = beginTransition(true);
    try {
      const { data } = await runAuthCookieRequest(() => {
        assertAuthSession(owner);
        return axiosApi.post<LoginResponse | RefreshResponse>(
          path,
          credentials,
          {
            timeout: authRequestTimeout,
          },
        );
      });
      assertAuthSession(owner);
      if (!data.user || !data.accessToken)
        throw new Error('Invalid session response');

      const authenticated = advanceAuthSession();
      set({
        user: data.user,
        accessToken: data.accessToken,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
      if (authenticated === getAuthSession())
        await initializeAuthenticatedCart();
      return authenticated === getAuthSession();
    } catch (error) {
      if (owner === getAuthSession()) {
        set({
          isLoading: false,
          isInitialized: true,
          error: path === '/auth/refresh' ? null : getErrorMessage(error),
        });
      }
      return false;
    }
  }

  return {
    user: null,
    accessToken: null,
    isLoading: false,
    isInitialized: false,
    error: null,
    updateToken: (token) => set({ accessToken: token }),
    login: (credentials) => authenticate('/auth/login', credentials),
    register: (credentials) => authenticate('/auth/register', credentials),
    restoreSession: async () => {
      if (get().isInitialized || get().isLoading) return;
      await authenticate('/auth/refresh');
    },
    expireSession: () => beginTransition(false),
    logout: async () => {
      const owner = beginTransition(false);
      try {
        await runAuthCookieRequest(() =>
          axiosApi.post('/auth/logout', undefined, {
            timeout: authRequestTimeout,
          }),
        );
      } catch (error) {
        if (owner === getAuthSession()) throw error;
      }
    },
    clearError: () => set({ error: null }),
  };
});
