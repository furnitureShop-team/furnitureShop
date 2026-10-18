"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/useAuthStore";

const STAFF_ROLES = ["ADMIN", "MANAGER"] as const;

export default function AdminPage() {
  const t = useTranslations("AdminAuth");
  const router = useRouter();

  const user = useAuthStore((state) => state.user);
  const isInitialized = useAuthStore((state) => state.isInitialized);

  const hasAccess =
    !!user &&
    STAFF_ROLES.includes(
      user.role as (typeof STAFF_ROLES)[number],
    );

  useEffect(() => {
    if (isInitialized && !hasAccess) {
      router.replace("/admin/login");
    }
  }, [hasAccess, isInitialized, router]);

  if (!isInitialized || !hasAccess) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-gray-600">{t("checkingSession")}</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 p-6 sm:p-10">
      <div className="mx-auto max-w-7xl">
        <p className="text-sm font-medium uppercase tracking-wider text-gray-500">
          {t("panel")}
        </p>

        <h1 className="mt-2 text-3xl font-bold text-gray-900">
          {t("dashboard")}
        </h1>

        <p className="mt-3 text-gray-600">
          {t("welcome", {
            name: user.displayName || user.username,
          })}
        </p>

        <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-6">
          <p className="font-medium text-gray-900">
            {t("dashboardPlaceholder")}
          </p>

          <p className="mt-2 text-sm text-gray-500">
            {t("role", { role: user.role })}
          </p>
        </div>
      </div>
    </main>
  );
}