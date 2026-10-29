"use client";

import { usePathname } from "next/navigation";
import { Link } from "@/i18n/navigation";
import type { UserRole } from "@/types/auth";

interface AdminSidebarProps {
  role: UserRole;
  isOpen: boolean;
  onClose: () => void;
}

interface NavigationItem {
  href: string;
  label: string;
  roles: UserRole[];
}

const navigationItems: NavigationItem[] = [
  {
    href: "/admin",
    label: "Dashboard",
    roles: ["ADMIN", "MANAGER"],
  },
  {
    href: "/admin/warehouse",
    label: "Warehouse",
    roles: ["ADMIN", "WAREHOUSE"],
  },
  {
    href: "/admin/products",
    label: "Products",
    roles: ["ADMIN"],
  },
  {
    href: "/admin/categories",
    label: "Categories",
    roles: ["ADMIN"],
  },
  {
    href: "/admin/orders",
    label: "Orders",
    roles: ["ADMIN", "MANAGER"],
  },
  {
    href: "/admin/users",
    label: "Users",
    roles: ["ADMIN"],
  },
  {
    href: "/admin/banners",
    label: "Banners",
    roles: ["ADMIN"],
  },
  {
    href: "/admin/analytics",
    label: "Analytics",
    roles: ["ADMIN"],
  },
];

export default function AdminSidebar({ role, isOpen, onClose }: AdminSidebarProps) {
  const pathname = usePathname();

  const availableItems = navigationItems.filter((item) =>
    item.roles.includes(role),
  );

  const isActive = (href: string) => {
    if (href === "/admin") {
      return /\/admin\/?$/.test(pathname);
    }

    return pathname.includes(href);
  };

  return (
    <>
      {isOpen && (
        <button
          type="button"
          aria-label="Close menu"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-gray-950 text-white transition-transform duration-300 lg:static lg:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-20 items-center border-b border-white/10 px-6">
          <Link
            href="/admin"
            onClick={onClose}
            className="text-xl font-bold"
          >
            Furniture Admin
          </Link>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-4">
          {availableItems.map((item) => {
            const active = isActive(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`block rounded-xl px-4 py-3 text-sm font-medium transition ${
                  active
                    ? "bg-white text-gray-950"
                    : "text-gray-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <p className="text-xs uppercase tracking-wider text-gray-500">
            Role
          </p>

          <p className="mt-1 text-sm font-medium">
            {role}
          </p>
        </div>
      </aside>
    </>
  );
}
