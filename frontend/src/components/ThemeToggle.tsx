'use client';

import { useTranslations } from 'next-intl';
import { useStorefrontTheme } from '@/providers/StorefrontThemeProvider';

interface ThemeToggleProps {
  showLabel?: boolean;
}

export function ThemeToggle({ showLabel = false }: ThemeToggleProps) {
  const t = useTranslations('Nav');
  const { theme, toggleTheme } = useStorefrontTheme();

  const label = theme === 'dark' ? t('switchToLight') : t('switchToDark');

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={theme === 'dark'}
      title={label}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg text-gray-700 transition hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
        showLabel
          ? 'min-h-10 w-full min-w-0 border border-gray-200 bg-white px-2 py-1.5 text-xs font-semibold hover:border-brand'
          : 'size-10'
      }`}
    >
      <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 24 24">
        <g className="storefront-theme-icon-dark">
          <path
            fill="currentColor"
            d="M20.2 15.7A8.6 8.6 0 0 1 8.3 3.8a8.7 8.7 0 1 0 11.9 11.9Z"
          />
        </g>

        <g className="storefront-theme-icon-light">
          <circle cx="12" cy="12" r="4" fill="currentColor" />

          <g
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="2.5"
          >
            <path d="M12 2v2" />
            <path d="M12 20v2" />
            <path d="m4.93 4.93 1.42 1.42" />
            <path d="m17.65 17.65 1.42 1.42" />
            <path d="M2 12h2" />
            <path d="M20 12h2" />
            <path d="m4.93 19.07 1.42-1.42" />
            <path d="m17.65 6.35 1.42-1.42" />
          </g>
        </g>
      </svg>

      {showLabel && <span className="min-w-0">{label}</span>}
    </button>
  );
}
