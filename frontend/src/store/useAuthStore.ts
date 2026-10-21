import axios from "axios";
import { create } from "zustand";
import axiosApi, { setAccessToken } from "@/axios";
import type {
  AuthUser,
  LoginCredentials,
  LoginResponse,
  RefreshResponse,
  RegisterCredentials,
} from "@/types/auth";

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
}

const getErrorMessage = (error: unknown): string => {
  if (
    axios.isAxiosError<{
      message?: string | string[];
    }>(error)
  ) {
    const message = error.response?.data?.message;

    if (Array.isArray(message)) {
      return message.join(", ");
    }

    if (typeof message === "string") {
      return message;
    }
  }

  return "Authentication request failed";
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  isLoading: false,
  isInitialized: false,
  error: null,

  login: async (credentials) => {
    set({
      isLoading: true,
      error: null,
    });

    try {
      const response = await axiosApi.post<LoginResponse>(
        "/auth/login",
        credentials,
      );

      setAccessToken(response.data.accessToken);

      set({
        user: response.data.user,
        accessToken: response.data.accessToken,
        isLoading: false,
        isInitialized: true,
        error: null,
      });

      return true;
    } catch (error) {
      setAccessToken(null);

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
        "/auth/register",
        credentials,
      );

      setAccessToken(response.data.accessToken);

      set({
        user: response.data.user,
        accessToken: response.data.accessToken,
        isLoading: false,
        isInitialized: true,
        error: null,
      });

      return true;
    } catch (error) {
      setAccessToken(null);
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
        await axiosApi.post<RefreshResponse>("/auth/refresh");

      setAccessToken(refreshResponse.data.accessToken);

      const userResponse = await axiosApi.get<AuthUser>("/auth/me");

      set({
        user: userResponse.data,
        accessToken: refreshResponse.data.accessToken,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
    } catch {
      setAccessToken(null);

      set({
        user: null,
        accessToken: null,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
    }
  },

  logout: async () => {
    try {
      await axiosApi.post("/auth/logout");
    } finally {
      setAccessToken(null);

      set({
        user: null,
        accessToken: null,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
    }
  },

  clearError: () => {
    set({ error: null });
  },
}));