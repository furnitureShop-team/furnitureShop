"use client";

import { useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/useAuthStore";

interface AdminHeaderProps {
  onMenuClick: () => void;
}

export default function AdminHeader({ onMenuClick }: AdminHeaderProps) {
  const router = useRouter();

  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  const handleLogout = async () => {
    await logout();
    router.replace("/admin/login");
  };

  return (
    <header className="flex min-h-20 items-center justify-between border-b border-gray-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label="Open menu"
          className="flex size-10 items-center justify-center rounded-lg border border-gray-200 text-xl lg:hidden"
        >
          ☰
        </button>

        <div>
          <p className="font-semibold text-gray-900">
            {user?.displayName || user?.username}
          </p>

          <p className="text-xs text-gray-500">
            {user?.role}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={handleLogout}
        className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-100"
      >
        Logout
      </button>
    </header>
  );
}