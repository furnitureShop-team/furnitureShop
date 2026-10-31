'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';

export default function ErrorBoundary({
                                        error,
                                        reset,
                                      }: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('Errors');

  useEffect(() => {
    console.error('Caught by ErrorBoundary:', error);
  }, [error]);

  const handleRetry = () => {
    reset();
    window.location.reload();
  };

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center bg-bone px-4 py-16 text-center">
      <h2 className="mb-4 text-3xl font-bold text-charcoal">
        {t('title')}
      </h2>

      <p className="mb-8 max-w-md text-lg text-gray-600">
        {t('message')}
      </p>

      <button
        onClick={handleRetry}
        className="rounded-full bg-brand px-8 py-3 font-semibold text-charcoal transition-all hover:bg-brand-hover hover:scale-105 active:scale-95"
      >
        {t('retry')}
      </button>
    </div>
  );
}