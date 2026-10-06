"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCartStore } from "@/store/useCartStore";

export const Header = () => {
  const totalCount = useCartStore((state) => state.getTotalCount());
  const [mounted, setMounted] = useState(false);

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
            alt="Баха — мебельный магазин"
            className="h-14 w-14 rounded-full object-cover"
          />
          <div className="flex flex-col leading-tight">
            <span className="text-xl font-extrabold text-gray-900 tracking-tight">
              Баха
            </span>
            <span className="text-[11px] font-bold uppercase tracking-widest text-gray-600">
              Мебельный магазин
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-gray-900">
          <Link href="/catalog" className="hover:text-yellow-500 transition">
            Каталог
          </Link>
          <Link href="/about" className="hover:text-yellow-500 transition">
            О компании
          </Link>
          <Link href="/delivery" className="hover:text-yellow-500 transition">
            Доставка
          </Link>
          <Link href="/contacts" className="hover:text-yellow-500 transition">
            Контакты
          </Link>
        </nav>

        <div className="flex items-center gap-5 text-gray-700">
          <button
            className="hover:text-yellow-500 transition"
            aria-label="Поиск"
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

          <button
            className="hover:text-yellow-500 transition"
            aria-label="Избранное"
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

          <Link
            href="/cart"
            className="relative hover:text-yellow-500 transition"
            aria-label="Корзина"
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
              <span className="absolute -top-2 -right-2 bg-yellow-500 text-black text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center animate-in fade-in zoom-in">
                {totalCount}
              </span>
            )}
          </Link>
        </div>
      </div>
    </header>
  );
};
