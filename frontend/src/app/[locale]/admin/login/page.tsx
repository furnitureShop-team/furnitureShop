"use client";

import { type SubmitEvent, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/useAuthStore";

const STAFF_ROLES = ["ADMIN", "MANAGER", "WAREHOUSE"] as const;

const getStaffHome = (role: (typeof STAFF_ROLES)[number]) =>
  role === "WAREHOUSE" ? "/admin/warehouse" : "/admin";

export default function AdminLoginPage() {
  const t = useTranslations("AdminAuth");
  const router = useRouter();

  const user = useAuthStore((state) => state.user);
  const isLoading = useAuthStore((state) => state.isLoading);
  const isInitialized = useAuthStore((state) => state.isInitialized);
  const error = useAuthStore((state) => state.error);
  const login = useAuthStore((state) => state.login);
  const logout = useAuthStore((state) => state.logout);
  const clearError = useAuthStore((state) => state.clearError);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accessError, setAccessError] = useState<string | null>(null);

  useEffect(() => {
    if (
      isInitialized &&
      user &&
      STAFF_ROLES.includes(user.role as (typeof STAFF_ROLES)[number])
    ) {
      router.replace(getStaffHome(user.role as (typeof STAFF_ROLES)[number]));
    }
  }, [isInitialized, router, user]);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    clearError();
    setAccessError(null);

    const success = await login({
      email,
      password,
    });

    if (!success) {
      return;
    }

    const authenticatedUser = useAuthStore.getState().user;

    if (
      !authenticatedUser ||
      !STAFF_ROLES.includes(
        authenticatedUser.role as (typeof STAFF_ROLES)[number],
      )
    ) {
      await logout();
      setAccessError(t("accessDenied"));
      return;
    }

    router.replace(
      getStaffHome(authenticatedUser.role as (typeof STAFF_ROLES)[number]),
    );
  };

  if (!isInitialized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-gray-600">{t("checkingSession")}</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg">
        <div className="mb-8">
          <p className="mb-2 text-sm font-medium uppercase tracking-wider text-gray-500">
            {t("panel")}
          </p>

          <h1 className="text-3xl font-bold text-gray-900">
            {t("title")}
          </h1>

          <p className="mt-2 text-sm text-gray-600">
            {t("description")}
          </p>
        </div>

        <form
          className="space-y-5"
          onSubmit={handleSubmit}
        >
          <div>
            <label
              htmlFor="email"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t("email")}
            </label>

            <input
              id="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoComplete="email"
              placeholder="admin@example.test"
              className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 outline-none transition focus:border-gray-900"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t("password")}
            </label>

            <input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoComplete="current-password"
              className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 outline-none transition focus:border-gray-900"
            />
          </div>

          {(error || accessError) && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {accessError || error}
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-xl bg-gray-900 px-4 py-3 font-semibold text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? t("signingIn") : t("signIn")}
          </button>
        </form>
      </div>
    </main>
  );
}
