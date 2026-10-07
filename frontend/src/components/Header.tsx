"use client";

import { useEffect, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useCartStore } from "@/store/useCartStore";
import { routing } from "@/i18n/routing";

export const Header = () => {
  const t = useTranslations("Nav");
  const totalCount = useCartStore((state) => state.getTotalCount());
  const [mounted, setMounted] = useState(false);

  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <header className="w-full bg-white border-b border-gray-100 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
        {/* Логотип */}
        <Link href="/" className="flex items-center gap-3">
          <img
            src="/baha_logo_dark.png"
            alt="Баха"
            className="h-14 w-14 rounded-full object-cover"
          />
          <div className="flex flex-col leading-tight">
            <span className="text-xl font-extrabold text-gray-900 tracking-tight">
              Баха
            </span>
            <span className="text-[11px] font-bold uppercase tracking-widest text-gray-600">
              {t("logoSubtitle")}
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-gray-900">
          <Link href="/catalog" className="hover:text-brand transition">
            {t("catalog")}
          </Link>
          <Link href="/about" className="hover:text-brand transition">
            {t("about")}
          </Link>
          <Link href="/delivery" className="hover:text-brand transition">
            {t("delivery")}
          </Link>
          <Link href="/contacts" className="hover:text-brand transition">
            {t("contacts")}
          </Link>
        </nav>

        <div className="flex items-center gap-4 text-gray-700">
          {/* Переключатель языка */}
          <select
            value={locale}
            onChange={(e) =>
              router.replace(pathname, {
                locale: e.target.value as "ru" | "ky" | "en",
              })
            }
            className="text-sm border border-gray-200 rounded-lg px-2 py-1 bg-white hover:border-brand focus:outline-none cursor-pointer"
            aria-label="Language"
          >
            {routing.locales.map((loc) => (
              <option key={loc} value={loc}>
                {loc.toUpperCase()}
              </option>
            ))}
          </select>

          {/* Поиск */}
          <button
            className="hover:text-brand transition"
            aria-label={t("search")}
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </button>

          {/* Избранное */}
          <button
            className="hover:text-brand transition"
            aria-label={t("favorites")}
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
              />
            </svg>
          </button>

          {/* Корзина */}
          <Link
            href="/cart"
            className="relative hover:text-brand transition"
            aria-label={t("cart")}
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
              />
            </svg>
            {mounted && totalCount > 0 && (
              <span className="absolute -top-2 -right-2 bg-brand text-charcoal text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                {totalCount}
              </span>
            )}
          </Link>
        </div>
      </div>
    </header>
  );
};