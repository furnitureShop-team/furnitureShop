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

let wishlistSessionVersion = 0;

// Shared Axios refreshes cannot publish or replace a wishlist session.
function wishlistSessionFor(
  version: number,
  user: AuthUser,
  accessToken: string,
) {
  return version === wishlistSessionVersion
    ? { wishlistSession: { user, accessToken } }
    : {};
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  wishlistSession: null,
  isLoading: false,
  isInitialized: false,
  error: null,

  updateToken: (token) => set({ accessToken: token }),

  login: async (credentials) => {
    const wishlistVersion = ++wishlistSessionVersion;
    set({ isLoading: true, error: null, wishlistSession: null });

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
      ...wishlistSessionFor(wishlistVersion, data.user, data.accessToken),
      isLoading: false,
      isInitialized: true,
      error: null,
    });

    await initializeAuthenticatedCart();
    return true;
  },

  loginWithGoogle: async (credentials) => {
    const wishlistVersion = ++wishlistSessionVersion;
    set({ isLoading: true, error: null, wishlistSession: null });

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
      ...wishlistSessionFor(wishlistVersion, data.user, data.accessToken),
      isLoading: false,
      isInitialized: true,
      error: null,
    });

    await initializeAuthenticatedCart();

    return 'success';
  },

  register: async (credentials) => {
    const wishlistVersion = ++wishlistSessionVersion;
    set({ isLoading: true, error: null, wishlistSession: null });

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
      ...wishlistSessionFor(wishlistVersion, data.user, data.accessToken),
      isLoading: false,
      isInitialized: true,
      error: null,
    });

    await initializeAuthenticatedCart();
    return true;
  },

  restoreSession: async () => {
    if (get().isInitialized || get().isLoading) return;

    const wishlistVersion = ++wishlistSessionVersion;
    set({ isLoading: true, error: null, wishlistSession: null });

    let user: AuthUser;
    let accessToken: string;
    try {
      const refreshResponse =
        await axiosApi.post<RefreshResponse>('/auth/refresh');

      accessToken = refreshResponse.data.accessToken;
      get().updateToken(accessToken);
      // The identity must come from this restore's bearer token.
      const userResponse = await axios.get<AuthUser>('/api/auth/me', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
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
      ...wishlistSessionFor(wishlistVersion, user, accessToken),
      isLoading: false,
      isInitialized: true,
      error: null,
    });

    await initializeAuthenticatedCart();
  },

  expireSession: async () => {
    ++wishlistSessionVersion;
    set({
      wishlistSession: null,
      user: null,
      accessToken: null,
      isLoading: false,
      isInitialized: true,
      error: null,
    });
    await useCartStore.getState().setMode('guest');
  },

  logout: async () => {
    ++wishlistSessionVersion;
    set({ wishlistSession: null });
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
