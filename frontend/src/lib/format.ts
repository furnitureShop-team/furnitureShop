'use client';

import { useLocale } from 'next-intl';

export const usePriceFormatter = () => {
  const locale = useLocale();

  return (value: number, currency = 'KGS') => {
    const formatted = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    }).format(value);

    const label = locale === 'en' ? currency : 'сом';

    return `${formatted} ${label}`;
  };
};

export const formatCurrency = (
  value: string | number,
  currency: string,
  locale: string,
) =>
  new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value));

export const formatDateTime = (value: string | Date, locale: string) =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));

export const formatDate = (value: string | Date, locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
    new Date(value),
  );
