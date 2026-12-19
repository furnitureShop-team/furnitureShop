'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import {
  CartItem,
  retryCartHydration,
  useCartHydrated,
  useCartStore,
} from '@/store/useCartStore';
import { selectWishlistSession, useAuthStore } from '@/store/useAuthStore';
import { CartItemRow } from '@/components/CartItemRow';
import { getMyOrders } from '@/services/orders.service';
import { usePriceFormatter } from '@/lib/format';
import {
  getFiniteOrderAmount,
  getOrderLineTotal,
} from '@/lib/checkoutContract';
import type { CustomerOrder, OrderStatus } from '@/types/order';

export default function CartPage() {
  const t = useTranslations('Cart');
  const ordersT = useTranslations('MyOrders');
  const locale = useLocale();
  const formatPrice = usePriceFormatter();
  const user = useAuthStore((state) => state.user);
  const session = useAuthStore(selectWishlistSession);

  const entries = useCartStore((state) => state.items);
  const products = useCartStore((state) => state.products);
  const status = useCartStore((state) => state.status);
  const mode = useCartStore((state) => state.mode);
  const isMergeCompleted = useCartStore((state) => state.isMergeCompleted);
  const isMergePending = useCartStore((state) => state.isMergePending);
  const mergeError = useCartStore((state) => state.mergeError);
  const retryMerge = useCartStore((state) => state.retryMerge);
  const expiredMergeKey = useCartStore((state) => state.expiredMergeKey);
  const retryExpiredMerge = useCartStore((state) => state.retryExpiredMerge);
  const refreshCart = useCartStore((state) => state.refreshCart);
  const clearCart = useCartStore((state) => state.clearCart);
  const getTotalPrice = useCartStore((state) => state.getTotalPrice);
  const getTotalCount = useCartStore((state) => state.getTotalCount);

  const hydrated = useCartHydrated();
  const hydrationError = useCartStore((state) => state.hydrationError);
  const legacyRecoveryPending = useCartStore(
    (state) => state.legacyRecoveryPending,
  );
  const restoreLegacyCart = useCartStore((state) => state.restoreLegacyCart);
  const cartOperationPending = useCartStore(
    (state) => state.cartOperationPending,
  );
  const authInitialized = useAuthStore((state) => state.isInitialized);
  const authLoading = useAuthStore((state) => state.isLoading);

  const [activeSection, setActiveSection] = useState<'cart' | 'orders'>('cart');
  const [myOrders, setMyOrders] = useState<CustomerOrder[]>([]);
  const [ordersOwnerId, setOrdersOwnerId] = useState<string | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState(false);

  const focusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

  useEffect(() => {
    if (hydrated && authInitialized && !authLoading) {
      void refreshCart();
    }
  }, [hydrated, authInitialized, authLoading, refreshCart]);

  useEffect(() => {
    if (!user || activeSection !== 'orders') return;

    let cancelled = false;

    getMyOrders()
      .then((orders) => {
        if (cancelled) return;

        setMyOrders(orders);
        setOrdersOwnerId(user.id);
        setOrdersError(false);
      })
      .catch((error) => {
        if (cancelled) return;

        console.error('Failed to load customer orders:', error);
        setOrdersOwnerId(user.id);
        setOrdersError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [user, activeSection]);

  if (!hydrated && hydrationError) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert">{t('loadError')}</p>
        <button
          type="button"
          onClick={() => void retryCartHydration()}
          className={`rounded-xl bg-brand px-6 py-3 hover:bg-brand-hover ${focusClass}`}
        >
          {t('retry')}
        </button>
      </div>
    );
  }

  if (!hydrated) {
    return (
      <div
        className="flex min-h-[70vh] items-center justify-center px-4"
        role="status"
      >
        <div className="animate-pulse font-medium text-gray-400">
          {t('loading')}
        </div>
      </div>
    );
  }

  if (mode === 'authed' && !isMergeCompleted && mergeError) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert" className="max-w-md text-red-600">
          {t(expiredMergeKey ? 'expiredMerge' : 'mergeError')}
        </p>
        <button
          type="button"
          onClick={() =>
            void (expiredMergeKey ? retryExpiredMerge() : retryMerge())
          }
          disabled={isMergePending}
          className={`bg-brand hover:bg-brand-hover px-6 py-3 rounded-xl disabled:opacity-50 ${focusClass}`}
        >
          {t(expiredMergeKey ? 'applySavedAgain' : 'retry')}
        </button>
      </div>
    );
  }

  if (
    (mode === 'authed' && !isMergeCompleted) ||
    (entries.length > 0 && (status === 'idle' || status === 'loading'))
  ) {
    return (
      <div
        className="flex min-h-[70vh] items-center justify-center px-4"
        role="status"
      >
        {t('loading')}
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert">{t('loadError')}</p>

        <button
          type="button"
          onClick={() => void refreshCart()}
          className={`rounded-xl bg-brand px-6 py-3 hover:bg-brand-hover ${focusClass}`}
        >
          {t('retry')}
        </button>
      </div>
    );
  }

  const items: CartItem[] = entries.flatMap((entry) => {
    const product = products[entry.productId];

    return product ? [{ ...product, quantity: entry.quantity }] : [];
  });

  const totalPrice = getTotalPrice();
  const totalCount = getTotalCount();

  const loadMyOrders = async () => {
    if (!user) return;

    const userId = user.id;

    setOrdersLoading(true);
    setOrdersError(false);
    setOrdersOwnerId(null);

    try {
      setMyOrders(await getMyOrders());
      setOrdersOwnerId(userId);
    } catch (error) {
      console.error('Failed to load customer orders:', error);
      setOrdersError(true);
      setOrdersOwnerId(userId);
    } finally {
      setOrdersLoading(false);
    }
  };

  const statusLabels: Record<OrderStatus, string> = {
    NEW: ordersT('statusNew'),
    PROCESSING: ordersT('statusProcessing'),
    DELIVERED: ordersT('statusDelivered'),
    CANCELED: ordersT('statusCanceled'),
  };

  const sectionTabs = user && (
    <div
      className="mb-6 flex gap-2 border-b border-gray-200"
      role="tablist"
      aria-label={t('sectionsLabel')}
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeSection === 'cart'}
        onClick={() => setActiveSection('cart')}
        className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${focusClass} ${
          activeSection === 'cart'
            ? 'border-brand text-charcoal'
            : 'border-transparent text-gray-500 hover:text-charcoal'
        }`}
      >
        {t('cartTab')}
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeSection === 'orders'}
        onClick={() => {
          if (activeSection === 'orders') {
            void loadMyOrders();
          } else {
            setOrdersOwnerId(null);
            setActiveSection('orders');
          }
        }}
        className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${focusClass} ${
          activeSection === 'orders'
            ? 'border-brand text-charcoal'
            : 'border-transparent text-gray-500 hover:text-charcoal'
        }`}
      >
        {t('ordersTab')}
      </button>
    </div>
  );

  if (activeSection === 'orders' && user) {
    return (
      <div className="min-h-screen bg-bone py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h1 className="mb-6 text-3xl font-bold text-charcoal">
            {ordersT('title')}
          </h1>

          {sectionTabs}

          {ordersLoading || ordersOwnerId !== user.id ? (
            <p className="py-12 text-center text-gray-500" role="status">
              {ordersT('loading')}
            </p>
          ) : ordersError ? (
            <div className="py-12 text-center">
              <p role="alert" className="mb-4 text-red-600">
                {ordersT('error')}
              </p>

              <button
                type="button"
                onClick={() => void loadMyOrders()}
                className={`rounded-xl bg-brand px-5 py-3 font-semibold text-charcoal ${focusClass}`}
              >
                {ordersT('retry')}
              </button>
            </div>
          ) : myOrders.length === 0 ? (
            <div className="rounded-3xl bg-white px-6 py-14 text-center shadow-sm">
              <p className="text-gray-500">{ordersT('empty')}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {myOrders.map((order) => {
                const total = getFiniteOrderAmount(order.totalAmount);

                return (
                  <article
                    key={order.id}
                    className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
                      <div>
                        <p className="font-semibold text-charcoal">
                          {ordersT('orderNumber', { id: order.id })}
                        </p>

                        <p className="mt-1 text-sm text-gray-500">
                          {new Intl.DateTimeFormat(locale, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }).format(new Date(order.createdAt))}
                        </p>
                      </div>

                      <span className="rounded-full bg-brand/20 px-3 py-1 text-sm font-semibold text-charcoal">
                        {statusLabels[order.status]}
                      </span>
                    </div>

                    <ul className="space-y-2 py-4 text-sm text-gray-600">
                      {order.items.map((item) => {
                        const lineTotal = getOrderLineTotal(item);

                        return (
                          <li
                            key={`${order.id}-${item.productSlug}`}
                            className="flex justify-between gap-4"
                          >
                            <span>
                              {item.productName} × {item.quantity}
                            </span>

                            <span className="shrink-0">
                              {lineTotal === null
                                ? ordersT('priceUnavailable')
                                : formatPrice(lineTotal)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>

                    <div className="flex justify-between border-t border-gray-100 pt-4 font-bold text-charcoal">
                      <span>{ordersT('total')}</span>
                      <span>
                        {total === null
                          ? ordersT('priceUnavailable')
                          : formatPrice(total)}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const legacyRecovery = legacyRecoveryPending && (
    <section className="mb-6 w-full rounded-xl border border-gray-200 bg-white p-4 text-center">
      <p className="font-semibold text-charcoal">{t('legacySavedCart')}</p>
      <p className="mt-2 text-sm text-gray-600">
        {session
          ? t('legacyRestoreHint', { account: session.user.username })
          : t('legacySignIn')}
      </p>
      {session &&
        authInitialized &&
        !authLoading &&
        mode === 'authed' &&
        isMergeCompleted && (
          <button
            type="button"
            className={`mt-3 rounded-xl bg-brand px-4 py-2 disabled:opacity-50 ${focusClass}`}
            disabled={isMergePending || cartOperationPending}
            onClick={() => void restoreLegacyCart(session)}
          >
            {t('legacyRestore', { account: session.user.username })}
          </button>
        )}
    </section>
  );

  if (items.length === 0) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 text-center">
        {user && <div className="mb-8 w-full max-w-3xl">{sectionTabs}</div>}
        {legacyRecovery}

        <div
          aria-hidden="true"
          className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-gray-100 text-3xl"
        >
          🛒
        </div>

        <h1 className="mb-2 text-3xl font-bold text-charcoal">
          {t('emptyTitle')}
        </h1>

        <p className="mb-8 max-w-md text-gray-500">{t('emptyText')}</p>

        <Link
          href="/catalog"
          className={`rounded-full bg-brand px-8 py-3.5 font-medium text-charcoal shadow-lg transition hover:bg-brand-hover ${focusClass}`}
        >
          {t('emptyCta')}
        </Link>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-bone py-8 sm:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {sectionTabs}
        {legacyRecovery}

        <div className="mb-6 flex items-center justify-between gap-4 sm:mb-8">
          <h1 className="text-2xl font-bold text-charcoal sm:text-3xl">
            {t('title')}{' '}
            <span className="text-lg font-normal text-gray-500 sm:text-xl">
              ({totalCount})
            </span>
          </h1>

          <button
            type="button"
            onClick={() => void clearCart()}
            className={`min-h-11 rounded-lg px-3 text-sm font-medium text-red-600 transition hover:bg-red-50 hover:underline ${focusClass}`}
          >
            {t('clear')}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
          <section
            aria-label={t('title')}
            className="rounded-3xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6 lg:col-span-2"
          >
            {items.map((item) => (
              <CartItemRow key={item.id} item={item} />
            ))}
          </section>

          <aside className="h-fit space-y-6 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="border-b border-gray-100 pb-4 text-xl font-bold text-charcoal">
              {t('orderDetails')}
            </h2>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-4 text-gray-600">
                <span>
                  {t('items')} ({totalCount}):
                </span>
                <span className="shrink-0 font-semibold text-charcoal">
                  {formatPrice(totalPrice)}
                </span>
              </div>

              <div className="flex justify-between gap-4 text-gray-600">
                <span>{t('delivery')}:</span>
                <span className="font-medium text-emerald-600">
                  {t('free')}
                </span>
              </div>
            </div>

            <div className="flex items-end justify-between gap-4 border-t border-gray-100 pt-4">
              <span className="text-sm text-gray-500">{t('total')}:</span>
              <span className="text-xl font-bold text-brand-dark sm:text-2xl">
                {formatPrice(totalPrice)}
              </span>
            </div>

            <Link
              href="/checkout"
              className={`flex min-h-12 w-full items-center justify-center rounded-2xl bg-brand px-4 py-3 text-center font-bold text-charcoal shadow-md transition hover:bg-brand-hover active:scale-[0.98] ${focusClass}`}
            >
              {t('checkout')}
            </Link>
          </aside>
        </div>
      </div>
    </div>
  );
}
