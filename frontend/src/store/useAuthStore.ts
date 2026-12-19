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
  GoogleLoginCredentials,
  GoogleLoginResult,
} from '@/types/auth';

export interface WishlistSession {
  user: AuthUser;
  accessToken: string;
}

interface AuthState {
  wishlistSession: WishlistSession | null;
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
    const session = selectWishlistSession(useAuthStore.getState());
    if (session) await useCartStore.getState().setMode('authed', session);
  } catch (error) {
    console.error('Cart initialization failed', error);
  }
}

export function selectWishlistSession(state: AuthState) {
  const session = state.wishlistSession;
  return state.isInitialized && session && state.user === session.user
    ? session
    : null;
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

export const useAuthStore = create<AuthState>((set, get) => {
  function beginTransition(isLoading: boolean): AbortSignal {
    const owner = advanceAuthSession();
    // Archive any account-owned guest merge before publishing the new session.
    if (useCartStore.getState().mode === 'authed') {
      void useCartStore.getState().setMode('guest');
    }
    set({
      user: null,
      accessToken: null,
      wishlistSession: null,
      isLoading,
      isInitialized: !isLoading || get().isInitialized,
      error: null,
    });
    return owner;
  }

  async function authenticate(
    path: '/auth/login' | '/auth/register' | '/auth/google' | '/auth/refresh',
    credentials?:
      LoginCredentials | RegisterCredentials | GoogleLoginCredentials,
  ): Promise<GoogleLoginResult> {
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
      if (!data.accessToken) throw new Error('Invalid session response');
      const user =
        data.user ??
        (
          await axios.get<AuthUser>('/api/auth/me', {
            headers: { Authorization: 'Bearer ' + data.accessToken },
          })
        ).data;
      assertAuthSession(owner);
      if (!user) throw new Error('Invalid session identity');

      const authenticated = advanceAuthSession();
      set({
        user,
        accessToken: data.accessToken,
        wishlistSession: { user, accessToken: data.accessToken },
        isLoading: false,
        isInitialized: true,
        error: null,
      });
      if (authenticated === getAuthSession())
        await initializeAuthenticatedCart();
      return authenticated === getAuthSession() ? 'success' : 'error';
    } catch (error) {
      if (owner === getAuthSession()) {
        set({
          isLoading: false,
          isInitialized: true,
          error:
            path === '/auth/refresh' || path === '/auth/google'
              ? null
              : getErrorMessage(error),
        });
      }
      return path === '/auth/google' ? getGoogleLoginError(error) : 'error';
    }
  }

  return {
    user: null,
    accessToken: null,
    wishlistSession: null,
    isLoading: false,
    isInitialized: false,
    error: null,
    updateToken: (token) => set({ accessToken: token }),
    login: async (credentials) =>
      (await authenticate('/auth/login', credentials)) === 'success',
    register: async (credentials) =>
      (await authenticate('/auth/register', credentials)) === 'success',
    loginWithGoogle: (credentials) => authenticate('/auth/google', credentials),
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
