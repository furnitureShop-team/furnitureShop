'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import {
  getManagerSummary,
  type ManagerSummary,
  type ManagerOrderStatus,
} from '@/lib/managerAnalyticsApi';

export default function ManagerDashboard() {
  const t = useTranslations('ManagerDashboard');
  const locale = useLocale();

  const [summary, setSummary] = useState<ManagerSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    getManagerSummary(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setSummary(data);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [reloadKey]);

  const handleRetry = () => {
    setIsLoading(true);
    setError(false);
    setSummary(null);
    setReloadKey((current) => current + 1);
  };

  const formatAmount = (amount: string) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'KGS',
    }).format(Number(amount));

  const formatDate = (date: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(date));

  const getStatusLabel = (status: ManagerOrderStatus) =>
    t(`statuses.${status}`);

  if (isLoading) {
    return (
      <div role="status" className="py-12 text-center text-gray-600">
        {t('loading')}
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6">
        <p className="text-red-700">{t('loadError')}</p>

        <button
          type="button"
          onClick={handleRetry}
          className="mt-4 rounded-lg bg-gray-900 px-4 py-2 text-white"
        >
          {t('retry')}
        </button>
      </div>
    );
  }

  const statistics = [
    { label: t('totalOrders'), value: summary.totalOrders },
    { label: t('newOrders'), value: summary.newOrders },
    { label: t('processingOrders'), value: summary.processingOrders },
    { label: t('deliveredOrders'), value: summary.deliveredOrders },
    { label: t('canceledOrders'), value: summary.canceledOrders },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          {t('title')}
        </h1>
        <p className="mt-2 text-gray-600">
          {t('description')}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {statistics.map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-gray-200 bg-white p-6"
          >
            <p className="text-sm text-gray-500">{item.label}</p>
            <p className="mt-3 text-3xl font-bold text-gray-900">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <section className="rounded-2xl border border-gray-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-xl font-semibold text-gray-900">
            {t('latestOrders')}
          </h2>

          <Link
            href="/admin/orders"
            className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
          >
            {t('allOrders')}
          </Link>
        </div>

        {summary.latestOrders.length === 0 ? (
          <p className="mt-6 text-gray-500">
            {t('emptyOrders')}
          </p>
        ) : (
          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b text-gray-500">
              <tr>
                <th className="px-4 py-3">{t('order')}</th>
                <th className="px-4 py-3">{t('status')}</th>
                <th className="px-4 py-3">{t('amount')}</th>
                <th className="px-4 py-3">{t('date')}</th>
              </tr>
              </thead>
              <tbody>
              {summary.latestOrders.map((order) => (
                <tr
                  key={order.id}
                  className="border-b border-gray-100"
                >
                  <td className="px-4 py-3 font-medium">
                    <Link
                      href={`/admin/orders/${encodeURIComponent(order.id)}`}
                      className="text-blue-600 hover:text-blue-800 hover:underline"
                      title={order.id}
                    >
                      #{order.id.slice(0, 8)}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    {getStatusLabel(order.status)}
                  </td>
                  <td className="px-4 py-3">
                    {formatAmount(order.totalAmount)}
                  </td>
                  <td className="px-4 py-3">
                    {formatDate(order.createdAt)}
                  </td>
                </tr>
              ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
