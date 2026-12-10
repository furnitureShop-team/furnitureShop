'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { getAdminOrders, updateAdminOrderStatus } from '@/lib/adminOrdersApi';
import {
  buildAdminOrdersHref,
  changeAdminOrdersQuery,
  readAdminOrdersQuery,
} from '@/lib/adminOrdersQuery';
import type {
  AdminOrder,
  AdminOrdersResponse,
  OrderStatus,
} from '@/types/order';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { CustomSelect } from '@/components/CustomSelect';

const PAGE_SIZES = [10, 25, 50, 100];

export default function AdminOrdersPage() {
  const t = useTranslations('AdminOrders');

  return (
    <Suspense fallback={<p role="status">{t('loading')}</p>}>
      <AdminOrdersList />
    </Suspense>
  );
}

function AdminOrdersList() {
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();
  const search = readAdminOrdersQuery(queryString).search;

  return <AdminOrdersListContent key={search ?? ''} />;
}

type OrdersRequestState = {
  key: string;
  error: string | null;
};

function AdminOrdersListContent() {
  const t = useTranslations('AdminOrders');
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();

  const query = useMemo(() => readAdminOrdersQuery(queryString), [queryString]);

  const { page, limit, search, status, startDate, endDate } = query;

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [result, setResult] = useState<AdminOrdersResponse | null>(null);
  const [requestState, setRequestState] = useState<OrdersRequestState | null>(
    null,
  );
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState(search ?? '');
  const [refreshVersion, setRefreshVersion] = useState(0);

  const requestKey = `${queryString}:${refreshVersion}`;
  const isLoading = requestState?.key !== requestKey;
  const error = requestState?.key === requestKey ? requestState.error : null;

  const hasActiveFilters = Boolean(search || status || startDate || endDate);

  useEffect(() => {
    const normalizedSearch = searchInput.trim();

    if (normalizedSearch === (search ?? '')) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      const nextQuery = changeAdminOrdersQuery(query, {
        search: normalizedSearch || undefined,
      });

      router.push(buildAdminOrdersHref(nextQuery), { scroll: false });
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [searchInput, search, query, router]);

  useEffect(() => {
    let cancelled = false;

    getAdminOrders(query)
      .then((response) => {
        if (cancelled) return;

        setResult(response);
        setOrders(response.data);
        setRequestState({ key: requestKey, error: null });

        if (response.page !== page) {
          router.replace(
            buildAdminOrdersHref({
              ...query,
              page: response.page,
            }),
            { scroll: false },
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRequestState({
            key: requestKey,
            error: t('loadError'),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [query, page, requestKey, router, t]);

  const navigate = (update: Partial<typeof query>) => {
    const nextQuery = changeAdminOrdersQuery(query, update);
    router.push(buildAdminOrdersHref(nextQuery), { scroll: false });
  };

  const handleStatusChange = async (
    orderId: string,
    nextStatus: OrderStatus,
  ) => {
    setUpdatingId(orderId);
    setRequestState({ key: requestKey, error: null });

    try {
      await updateAdminOrderStatus(orderId, nextStatus);
      setRefreshVersion((version) => version + 1);
    } catch {
      setRequestState({
        key: requestKey,
        error: t('updateError'),
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const pageSizes = PAGE_SIZES.includes(limit)
    ? PAGE_SIZES
    : [...PAGE_SIZES, limit].sort((a, b) => a - b);

  const returnToParameter = new URLSearchParams({
    returnTo: buildAdminOrdersHref(query),
  }).toString();

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">{t('title')}</h1>

          <p className="mt-2 text-gray-600">
            {t('description')}
            {result &&
              ` • ${t('totalCount', {
                count: new Intl.NumberFormat(locale).format(result.total),
              })}`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRefreshVersion((version) => version + 1)}
          disabled={isLoading}
          className="self-start rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-100 disabled:opacity-50"
        >
          {t('refresh')}
        </button>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('search')}
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={t('searchPlaceholder')}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('status')}
          <CustomSelect
            value={status ?? ''}
            ariaLabel={t('status')}
            options={[
              { value: '', label: t('allStatuses') },
              { value: 'NEW', label: t('statuses.NEW') },
              { value: 'PROCESSING', label: t('statuses.PROCESSING') },
              { value: 'DELIVERED', label: t('statuses.DELIVERED') },
              { value: 'CANCELED', label: t('statuses.CANCELED') },
            ]}
            onChange={(value) =>
              navigate({
                status: (value || undefined) as OrderStatus | undefined,
              })
            }
            buttonClassName="rounded-lg border border-gray-300 bg-white px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('dateFrom')}
          <input
            type="date"
            value={startDate ?? ''}
            onChange={(event) =>
              navigate({
                startDate: event.target.value || undefined,
              })
            }
            className="rounded-lg border border-gray-300 bg-white px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('dateTo')}
          <input
            type="date"
            value={endDate ?? ''}
            onChange={(event) =>
              navigate({
                endDate: event.target.value || undefined,
              })
            }
            className="rounded-lg border border-gray-300 bg-white px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('pageSize')}
          <CustomSelect
            value={String(limit)}
            ariaLabel={t('pageSize')}
            options={pageSizes.map((size) => ({
              value: String(size),
              label: String(size),
            }))}
            onChange={(value) => navigate({ limit: Number(value) })}
            buttonClassName="rounded-lg border border-gray-300 bg-white px-3 py-2"
          />
        </label>
      </div>

      <p className="mt-2 text-xs text-gray-500">{t('timezoneHelp')}</p>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setRefreshVersion((version) => version + 1)}
            className="mt-2 underline"
          >
            {t('refresh')}
          </button>
        </div>
      )}

      {isLoading ? (
        <p role="status" className="mt-8 text-gray-600">
          {t('loading')}
        </p>
      ) : error ? null : orders.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-8 text-center">
          <p className="text-gray-600">
            {hasActiveFilters ? t('emptyFiltered') : t('empty')}
          </p>
        </div>
      ) : (
        <div className="mt-8 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('order')}
                  </th>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('customer')}
                  </th>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('date')}
                  </th>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('total')}
                  </th>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('status')}
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-200">
                {orders.map((order) => {
                  const hasTransitions =
                    (order.availableTransitions?.length ?? 0) > 0;

                  return (
                    <tr key={order.id} className="transition hover:bg-gray-50">
                      <td className="whitespace-nowrap px-5 py-4">
                        <Link
                          href={`/admin/orders/${encodeURIComponent(order.id)}?${returnToParameter}`}
                          className="font-medium text-gray-900 hover:underline"
                        >
                          #{order.id.slice(0, 8)}
                        </Link>

                        <p className="mt-1 text-xs text-gray-500">
                          {t(`deliveryMethods.${order.deliveryMethod}`)}
                        </p>
                      </td>

                      <td className="px-5 py-4">
                        <p className="font-medium text-gray-900">
                          {order.customerName}
                        </p>
                        <p className="mt-1 text-sm text-gray-500">
                          {order.customerPhone}
                        </p>

                        {order.customerEmail && (
                          <p className="mt-1 text-xs text-gray-400">
                            {order.customerEmail}
                          </p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-600">
                        {formatDateTime(order.createdAt, locale)}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 font-semibold text-gray-900">
                        {formatCurrency(
                          order.totalAmount,
                          order.currency,
                          locale,
                        )}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4">
                        <CustomSelect
                          value={order.status}
                          ariaLabel={`${t('status')} ${order.id.slice(0, 8)}`}
                          disabled={updatingId === order.id || !hasTransitions}
                          options={[
                            {
                              value: order.status,
                              label: t(`statuses.${order.status}`),
                            },
                            ...(order.availableTransitions ?? []).map(
                              (nextStatus) => ({
                                value: nextStatus,
                                label: `→ ${t(`statuses.${nextStatus}`)}`,
                              }),
                            ),
                          ]}
                          onChange={(value) =>
                            void handleStatusChange(
                              order.id,
                              value as OrderStatus,
                            )
                          }
                          buttonClassName="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none focus:border-gray-900 disabled:cursor-not-allowed disabled:opacity-60"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result && result.totalPages > 1 && (
        <nav
          aria-label={t('pagination')}
          className="mt-6 flex flex-wrap items-center gap-3"
        >
          <button
            type="button"
            disabled={result.page <= 1 || isLoading}
            onClick={() => navigate({ page: result.page - 1 })}
            className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-50"
          >
            {t('previousPage')}
          </button>

          <span className="text-sm text-gray-700">
            {t('pageIndicator', {
              page: result.page,
              total: result.totalPages,
            })}
          </span>

          <button
            type="button"
            disabled={result.page >= result.totalPages || isLoading}
            onClick={() => navigate({ page: result.page + 1 })}
            className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-50"
          >
            {t('nextPage')}
          </button>
        </nav>
      )}
    </div>
  );
}
