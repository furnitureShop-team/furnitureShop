'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { AnalyticsLowStock } from '@/lib/adminAnalyticsApi';

export function LowStockList({ lowStock }: { lowStock: AnalyticsLowStock }) {
  const t = useTranslations('AdminAnalytics.lowStock');
  const hidden = lowStock.total - lowStock.items.length;

  return (
    <div>
      <ul className="divide-y divide-gray-100">
        {lowStock.items.map((product) => (
          <li
            key={product.id}
            className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
          >
            <Link
              href={`/admin/products/${product.id}`}
              className="min-w-0 truncate text-sm font-medium text-gray-900 hover:underline"
            >
              {product.name}
            </Link>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                product.stock === 0
                  ? 'bg-red-50 text-red-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              {product.stock === 0
                ? t('outOfStock')
                : t('left', { count: product.stock })}
            </span>
          </li>
        ))}
      </ul>
      {hidden > 0 ? (
        <Link
          href="/admin/products"
          className="mt-4 inline-block text-sm font-medium text-gray-500 hover:text-gray-900"
        >
          {t('more', { count: hidden })}
        </Link>
      ) : null}
    </div>
  );
}
