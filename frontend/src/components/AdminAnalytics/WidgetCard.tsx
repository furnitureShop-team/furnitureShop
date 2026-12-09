'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { SectionStatus } from './useAnalyticsSection';

interface WidgetCardProps {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  status: SectionStatus;
  hasData: boolean;
  isEmpty?: boolean;
  emptyText?: string;
  onRetry: () => void;
  skeleton?: ReactNode;
  /** `plain` has no frame and a visually hidden title (the content has its own cards). */
  variant?: 'card' | 'plain';
  className?: string;
  children?: ReactNode;
}

export function Spinner({ className = 'size-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`animate-spin ${className}`}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl bg-gray-100 ${className}`}
    />
  );
}

/**
 * Frame of one dashboard widget with its own loading, error and empty states.
 * While new data loads, the previous data stays visible but dimmed.
 */
export function WidgetCard({
  title,
  subtitle,
  action,
  status,
  hasData,
  isEmpty = false,
  emptyText,
  onRetry,
  skeleton,
  variant = 'card',
  className = '',
  children,
}: WidgetCardProps) {
  const isPlain = variant === 'plain';
  const t = useTranslations('AdminAnalytics.states');
  const isLoading = status === 'loading';

  let body: ReactNode;
  if (status === 'error') {
    body = (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <p className="text-sm text-red-700">{t('error')}</p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-700 transition hover:bg-red-50"
        >
          {t('retry')}
        </button>
      </div>
    );
  } else if (isLoading && !hasData) {
    body = skeleton ?? <SkeletonBlock className="h-48" />;
  } else if (isEmpty) {
    body = (
      <div className="flex min-h-32 items-center justify-center rounded-xl border border-dashed border-gray-200 p-6 text-center text-sm text-gray-500">
        {emptyText ?? t('empty')}
      </div>
    );
  } else {
    body = (
      <div
        className={`transition-opacity duration-200 ${isLoading ? 'opacity-50' : 'opacity-100'}`}
      >
        {children}
      </div>
    );
  }

  return (
    <section
      aria-busy={isLoading}
      className={`flex min-w-0 flex-col ${
        isPlain ? '' : 'rounded-2xl border border-gray-200 bg-white p-4 sm:p-6'
      } ${className}`}
    >
      <div
        className={
          isPlain
            ? 'sr-only'
            : 'mb-4 flex flex-wrap items-start justify-between gap-3'
        }
      >
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-gray-900 sm:text-lg">
            {title}
            {isLoading && hasData ? (
              <span className="text-gray-400">
                <Spinner />
                <span className="sr-only">{t('loading')}</span>
              </span>
            ) : null}
          </h2>
          {subtitle ? (
            <p className="mt-1 text-sm text-gray-500">{subtitle}</p>
          ) : null}
        </div>
        {action ? <div className="w-full sm:w-auto">{action}</div> : null}
      </div>
      {body}
    </section>
  );
}
