"use client";

import { useLocale } from "next-intl";

export const usePriceFormatter = () => {
  const locale = useLocale();

  return (value: number, currency = "KGS") => {
    const formatted = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    }).format(value);

    const label = locale === "en" ? currency : "сом";

    return `${formatted} ${label}`;
  };
};