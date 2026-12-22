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
    const share = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    const unit = (name: 'second' | 'minute' | 'hour', digits = 0) =>
      new Intl.NumberFormat(locale, {
        style: 'unit',
        unit: name,
        unitDisplay: 'short',
        maximumFractionDigits: digits,
      });
    const seconds = unit('second');
    const minutes = unit('minute');
    const hours = unit('hour', 1);

    return {
      locale,
      money: (value: string | number) => formatPrice(Number(value)),
      compactMoney: (value: number) => compact.format(value),
      number: (value: number) => integer.format(value),
      /** Signed change, e.g. "+12.5%" */
      percent: (value: number) => `${percent.format(value)}%`,
      /** Plain share, e.g. "12.5%" */
      share: (value: number) => `${share.format(value)}%`,
      /** Duration in seconds, e.g. "45 s", "12 min", "2.5 h"; dash for none */
      duration: (value: number) =>
        value <= 0
          ? '—'
          : value < 60
            ? seconds.format(Math.round(value))
            : value < 3600
              ? minutes.format(Math.round(value / 60))
              : hours.format(value / 3600),
    };
  }, [formatPrice, locale]);
}

export type AnalyticsFormat = ReturnType<typeof useAnalyticsFormat>;
