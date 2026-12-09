'use client';

import { useMemo } from 'react';
import { useLocale } from 'next-intl';
import { usePriceFormatter } from '@/lib/format';

/** Number and money formatters for the analytics widgets in the current locale. */
export function useAnalyticsFormat() {
  const locale = useLocale();
  const formatPrice = usePriceFormatter();

  return useMemo(() => {
    const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    const compact = new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    const percent = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 1,
      signDisplay: 'exceptZero',
    });

    return {
      locale,
      money: (value: string | number) => formatPrice(Number(value)),
      compactMoney: (value: number) => compact.format(value),
      number: (value: number) => integer.format(value),
      percent: (value: number) => `${percent.format(value)}%`,
    };
  }, [formatPrice, locale]);
}

export type AnalyticsFormat = ReturnType<typeof useAnalyticsFormat>;
