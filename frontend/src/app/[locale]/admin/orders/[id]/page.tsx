'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useTranslations, useLocale } from 'next-intl';
import { Link } from '@/i18n/navigation';
import {
  getAdminOrder,
  updateAdminOrderDeliveryFee,
} from '@/lib/adminOrdersApi';
import type { AdminOrder } from '@/types/order';
import { formatCurrency, formatDateTime } from '@/lib/format';

function safeReturnPath(value: string | null): string {
  if (value?.startsWith('/admin/orders?')) {
    return value;
  }

  return '/admin/orders';
}

export default function AdminOrderDetailsPage() {
  const t = useTranslations('AdminOrders');

  return (
    <Suspense fallback={<p role="status">{t('loading')}</p>}>
      <AdminOrderDetails />
    </Suspense>
  );
}

function AdminOrderDetails() {
  const t = useTranslations('AdminOrders');
  const locale = useLocale();
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();

  const orderId = params.id;
  const returnTo = safeReturnPath(searchParams.get('returnTo'));

  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('');
  const [isSavingDeliveryFee, setIsSavingDeliveryFee] = useState(false);
  const [deliveryFeeError, setDeliveryFeeError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    getAdminOrder(orderId)
      .then((result) => {
        if (!cancelled) {
          setOrder(result);
          setDeliveryFeeInput(result.deliveryFee);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const handleDeliveryFeeSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!order) return;

    setIsSavingDeliveryFee(true);
    setDeliveryFeeError(false);

    try {
      const updatedOrder = await updateAdminOrderDeliveryFee(
        order.id,
        deliveryFeeInput,
      );

      setOrder(updatedOrder);
      setDeliveryFeeInput(updatedOrder.deliveryFee);
    } catch {
      setDeliveryFeeError(true);
    } finally {
      setIsSavingDeliveryFee(false);
    }
  };

  return (
    <div>
      <Link
        href={returnTo}
        className="inline-flex rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
      >
        ← {t('backToOrders')}
      </Link>

      <h1 className="mt-6 text-3xl font-bold text-gray-900">
        {t('detailTitle')}
      </h1>

      {isLoading ? (
        <p role="status" className="mt-6 text-gray-600">
          {t('loading')}
        </p>
      ) : error || !order ? (
        <p role="alert" className="mt-6 text-red-700">
          {t('detailLoadError')}
        </p>
      ) : (
        <>
          <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-6">
            <h2 className="text-xl font-semibold">{t('customerInfo')}</h2>

            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-gray-500">{t('customer')}</dt>
                <dd className="mt-1">{order.customerName}</dd>
              </div>

              <div>
                <dt className="text-sm text-gray-500">{t('phone')}</dt>
                <dd className="mt-1">{order.customerPhone}</dd>
              </div>

              {order.customerEmail && (
                <div>
                  <dt className="text-sm text-gray-500">{t('email')}</dt>
                  <dd className="mt-1">{order.customerEmail}</dd>
                </div>
              )}

              {order.deliveryAddress && (
                <div>
                  <dt className="text-sm text-gray-500">
                    {t('deliveryAddress')}
                  </dt>
                  <dd className="mt-1">{order.deliveryAddress}</dd>
                </div>
              )}

              {order.comment && (
                <div>
                  <dt className="text-sm text-gray-500">{t('comment')}</dt>
                  <dd className="mt-1">{order.comment}</dd>
                </div>
              )}

              <div>
                <dt className="text-sm text-gray-500">{t('status')}</dt>
                <dd className="mt-1">{t(`statuses.${order.status}`)}</dd>
              </div>

              <div>
                <dt className="text-sm text-gray-500">{t('date')}</dt>
                <dd className="mt-1">
                  {formatDateTime(order.createdAt, locale)}
                </dd>
              </div>
            </dl>
          </section>

          {order.deliveryMethod === 'COURIER' && (
            <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-6">
              <h2 className="text-xl font-semibold">{t('deliveryFeeTitle')}</h2>

              <p className="mt-2 text-sm text-gray-600">
                {t(`deliveryFeeStatuses.${order.deliveryFeeStatus}`)}
              </p>

              <p className="mt-2">
                {t('deliveryFee')}:{' '}
                {formatCurrency(order.deliveryFee, order.currency, locale)}
              </p>

              {order.status !== 'DELIVERED' && order.status !== 'CANCELED' && (
                <form
                  className="mt-4 flex flex-wrap items-end gap-3"
                  onSubmit={handleDeliveryFeeSubmit}
                >
                  <div>
                    <label
                      htmlFor="delivery-fee"
                      className="mb-1 block text-sm font-medium"
                    >
                      {t('deliveryFeeInputLabel')}
                    </label>
                    <input
                      id="delivery-fee"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={deliveryFeeInput}
                      onChange={(event) =>
                        setDeliveryFeeInput(event.target.value)
                      }
                      className="w-48 rounded-lg border border-gray-300 px-3 py-2"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSavingDeliveryFee}
                    className="rounded-lg bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
                  >
                    {isSavingDeliveryFee
                      ? t('savingDeliveryFee')
                      : t('saveDeliveryFee')}
                  </button>
                </form>
              )}

              {deliveryFeeError && (
                <p role="alert" className="mt-3 text-sm text-red-700">
                  {t('deliveryFeeUpdateError')}
                </p>
              )}
            </section>
          )}

          <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-6">
            <h2 className="text-xl font-semibold">{t('items')}</h2>

            <div className="mt-4 divide-y divide-gray-200">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-4"
                >
                  <div>
                    <p className="font-medium">{item.productName}</p>
                    <p className="mt-1 text-sm text-gray-500">
                      {item.quantity} ×{' '}
                      {formatCurrency(item.unitPrice, order.currency, locale)}
                    </p>
                  </div>

                  <p className="font-semibold">
                    {formatCurrency(
                      Number(item.unitPrice) * item.quantity,
                      order.currency,
                      locale,
                    )}
                  </p>
                </div>
              ))}
            </div>

            <p className="mt-4 text-right text-lg font-bold">
              {t('total')}:{' '}
              {formatCurrency(order.totalAmount, order.currency, locale)}
            </p>
          </section>
        </>
      )}
    </div>
  );
}
