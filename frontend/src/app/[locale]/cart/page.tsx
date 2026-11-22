'use client';

import { useEffect, useState, type SubmitEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { CartItem, useCartHydrated, useCartStore } from '@/store/useCartStore';
import { useAuthStore } from '@/store/useAuthStore';
import { CartItemRow } from '@/components/CartItemRow';
import { createOrder, getMyOrders } from '@/services/orders.service';
import { usePriceFormatter } from '@/lib/format';
import {
  buildCreateOrderPayload,
  getFiniteOrderAmount,
  getOrderApiErrorMessage,
  getOrderLineTotal,
} from '@/lib/checkoutContract';
import type {
  CustomerOrder,
  DeliveryMethod,
  OrderStatus,
  PaymentMethod,
} from '@/types/order';

export default function CartPage() {
  const t = useTranslations('Cart');
  const ordersT = useTranslations('MyOrders');
  const locale = useLocale();
  const router = useRouter();
  const formatPrice = usePriceFormatter();
  const user = useAuthStore((state) => state.user);

  const entries = useCartStore((state) => state.items);
  const products = useCartStore((state) => state.products);
  const status = useCartStore((state) => state.status);
  const mode = useCartStore((state) => state.mode);
  const isMergeCompleted = useCartStore((state) => state.isMergeCompleted);
  const isMergePending = useCartStore((state) => state.isMergePending);
  const mergeError = useCartStore((state) => state.mergeError);
  const retryMerge = useCartStore((state) => state.retryMerge);
  const refreshCart = useCartStore((state) => state.refreshCart);
  const clearCart = useCartStore((state) => state.clearCart);
  const getTotalPrice = useCartStore((state) => state.getTotalPrice);
  const getTotalCount = useCartStore((state) => state.getTotalCount);

  const hydrated = useCartHydrated();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [showCheckoutForm, setShowCheckoutForm] = useState(false);
  const [activeSection, setActiveSection] = useState<'cart' | 'orders'>('cart');
  const [myOrders, setMyOrders] = useState<CustomerOrder[]>([]);
  const [ordersOwnerId, setOrdersOwnerId] = useState<string | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    address: '',
    paymentMethod: 'CASH_ON_DELIVERY' as PaymentMethod,
    deliveryMethod: 'COURIER' as DeliveryMethod,
  });

  const focusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

  useEffect(() => {
    if (hydrated) {
      void refreshCart();
    }
  }, [hydrated, refreshCart]);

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

  useEffect(() => {
    if (!showCheckoutForm) return;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) setShowCheckoutForm(false);
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showCheckoutForm, isSubmitting]);

  if (!hydrated) {
    return (
      <div
        className="min-h-[70vh] flex items-center justify-center px-4"
        role="status"
      >
        <div className="animate-pulse text-gray-400 font-medium">
          {t('loading')}
        </div>
      </div>
    );
  }

  if (mode === 'authed' && !isMergeCompleted && mergeError) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert" className="max-w-md text-red-600">
          {t('mergeError')}
        </p>
        <button
          type="button"
          onClick={() => void retryMerge()}
          disabled={isMergePending}
          className={`bg-brand hover:bg-brand-hover px-6 py-3 rounded-xl disabled:opacity-50 ${focusClass}`}
        >
          {t('retry')}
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
        className="min-h-[70vh] flex items-center justify-center px-4"
        role="status"
      >
        {t('loading')}
      </div>
    );
  }

  if (entries.length > 0 && status === 'error') {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert">{t('loadError')}</p>

        <button
          onClick={() => void refreshCart()}
          className={`bg-brand hover:bg-brand-hover px-6 py-3 rounded-xl ${focusClass}`}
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
        className={`px-4 py-3 text-sm font-semibold border-b-2 transition ${focusClass} ${activeSection === 'cart' ? 'border-brand text-charcoal' : 'border-transparent text-gray-500 hover:text-charcoal'}`}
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
        className={`px-4 py-3 text-sm font-semibold border-b-2 transition ${focusClass} ${activeSection === 'orders' ? 'border-brand text-charcoal' : 'border-transparent text-gray-500 hover:text-charcoal'}`}
      >
        {t('ordersTab')}
      </button>
    </div>
  );

  if (activeSection === 'orders' && user) {
    return (
      <div className="bg-bone min-h-screen py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h1 className="text-3xl font-bold text-charcoal mb-6">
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

  if (items.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
        {user && <div className="w-full max-w-3xl mb-8">{sectionTabs}</div>}
        <div className="w-24 h-24 bg-gray-100 rounded-full flex items-center justify-center mb-6 text-3xl">
          🛒
        </div>
        <h1 className="text-3xl font-bold text-charcoal mb-2">
          {t('emptyTitle')}
        </h1>
        <p className="text-gray-500 mb-8 max-w-md">{t('emptyText')}</p>
        <Link
          href="/catalog"
          className={`bg-brand hover:bg-brand-hover text-charcoal font-medium px-8 py-3.5 rounded-full transition shadow-lg ${focusClass}`}
        >
          {t('emptyCta')}
        </Link>
      </div>
    );
  }

  const handleCheckoutSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    const currentCart = useCartStore.getState();
    if (currentCart.mode === 'authed' && !currentCart.isMergeCompleted) {
      setCheckoutError(t('mergeError'));
      return;
    }

    if (!formData.name.trim() || !formData.phone.trim()) {
      setCheckoutError(t('validationError'));
      return;
    }
    if (formData.deliveryMethod === 'COURIER' && !formData.address.trim()) {
      setCheckoutError(t('addressRequired'));
      return;
    }

    setIsSubmitting(true);
    setCheckoutError('');

    try {
      const orderPayload = buildCreateOrderPayload({
        customerName: formData.name.trim(),
        customerPhone: formData.phone.trim(),
        deliveryAddress: formData.address,
        deliveryMethod: formData.deliveryMethod,
        paymentMethod: formData.paymentMethod,
        items: items.map((item) => ({
          productId: item.id,
          quantity: item.quantity,
        })),
      });

      const createdOrder = await createOrder(orderPayload);
      clearCart();
      setShowCheckoutForm(false);
      if (user) {
        setOrdersOwnerId(null);
        setActiveSection('orders');
      } else {
        router.push(`/order-confirmation?orderId=${createdOrder.id}`);
      }
    } catch (err: unknown) {
      console.error('Order creation failed:', err);
      setCheckoutError(getOrderApiErrorMessage(err, t('submitError')));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-bone min-h-screen py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {sectionTabs}
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-charcoal">
            {t('title')}{' '}
            <span className="text-gray-400 text-xl font-normal">
              ({totalCount})
            </span>
          </h1>
          <button
            onClick={clearCart}
            className={`text-xs text-red-500 hover:underline font-medium ${focusClass}`}
          >
            {t('clear')}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
            {items.map((item) => (
              <CartItemRow key={item.id} item={item} />
            ))}
          </div>

          <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100 h-fit space-y-6">
            <h2 className="text-xl font-bold text-charcoal border-b border-gray-100 pb-4">
              {t('orderDetails')}
            </h2>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>
                  {t('items')} ({totalCount}):
                </span>
                <span className="font-semibold text-charcoal">
                  {formatPrice(totalPrice)}
                </span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>{t('delivery')}:</span>
                <span className="text-emerald-600 font-medium">
                  {t('free')}
                </span>
              </div>
            </div>

            <div className="border-t border-gray-100 pt-4 flex justify-between items-end">
              <div>
                <span className="text-xs text-gray-400 block">
                  {t('total')}:
                </span>
                <span className="text-2xl font-bold text-brand-dark">
                  {formatPrice(totalPrice)}
                </span>
              </div>
            </div>

            <button
              onClick={() => {
                setCheckoutError('');
                setShowCheckoutForm(true);
              }}
              className={`w-full bg-brand hover:bg-brand-hover text-charcoal font-bold py-4 rounded-2xl transition shadow-lg active:scale-[0.98] ${focusClass}`}
            >
              {t('checkout')}
            </button>
          </div>
        </div>
      </div>
      {showCheckoutForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSubmitting)
              setShowCheckoutForm(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-modal-title"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
          >
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <h2
                  id="checkout-modal-title"
                  className="text-2xl font-bold text-charcoal"
                >
                  {t('checkoutModalTitle')}
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  {t('total')}: {formatPrice(totalPrice)}
                </p>
              </div>
              <button
                type="button"
                aria-label={t('closeCheckout')}
                disabled={isSubmitting}
                onClick={() => setShowCheckoutForm(false)}
                className={`rounded-full p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50 ${focusClass}`}
              >
                ✕
              </button>
            </div>
            {checkoutError && (
              <p
                id="checkout-error"
                role="alert"
                className="mb-4 text-sm font-medium text-red-600"
              >
                {checkoutError}
              </p>
            )}
            <form
              onSubmit={handleCheckoutSubmit}
              aria-busy={isSubmitting}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="checkout-name"
                  className="mb-1 block text-xs font-medium text-gray-700"
                >
                  {t('nameLabel')}
                </label>
                <input
                  id="checkout-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  aria-invalid={!!checkoutError && !formData.name.trim()}
                  aria-describedby={
                    checkoutError ? 'checkout-error' : undefined
                  }
                  className={`w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${focusClass}`}
                  placeholder={t('namePlaceholder')}
                />
              </div>
              <div>
                <label
                  htmlFor="checkout-phone"
                  className="mb-1 block text-xs font-medium text-gray-700"
                >
                  {t('phoneLabel')}
                </label>
                <input
                  id="checkout-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                  aria-invalid={!!checkoutError && !formData.phone.trim()}
                  aria-describedby={
                    checkoutError ? 'checkout-error' : undefined
                  }
                  className={`w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${focusClass}`}
                  placeholder={t('phonePlaceholder')}
                />
              </div>
              <div>
                <label
                  htmlFor="checkout-delivery-method"
                  className="mb-1 block text-xs font-medium text-gray-700"
                >
                  {t('deliveryMethodLabel')}
                </label>
                <select
                  id="checkout-delivery-method"
                  value={formData.deliveryMethod}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      deliveryMethod: e.target.value as DeliveryMethod,
                    })
                  }
                  className={`w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${focusClass}`}
                >
                  <option value="COURIER">{t('courier')}</option>
                  <option value="PICKUP">{t('pickup')}</option>
                </select>
              </div>
              {formData.deliveryMethod === 'COURIER' && (
                <div>
                  <label
                    htmlFor="checkout-address"
                    className="mb-1 block text-xs font-medium text-gray-700"
                  >
                    {t('addressLabel')} *
                  </label>
                  <input
                    id="checkout-address"
                    type="text"
                    required
                    autoComplete="street-address"
                    value={formData.address}
                    onChange={(e) =>
                      setFormData({ ...formData, address: e.target.value })
                    }
                    aria-invalid={!!checkoutError && !formData.address.trim()}
                    aria-describedby={
                      checkoutError ? 'checkout-error' : undefined
                    }
                    className={`w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${focusClass}`}
                    placeholder={t('addressPlaceholder')}
                  />
                </div>
              )}
              <div>
                <label
                  htmlFor="checkout-payment-method"
                  className="mb-1 block text-xs font-medium text-gray-700"
                >
                  {t('paymentMethodLabel')}
                </label>
                <select
                  id="checkout-payment-method"
                  value={formData.paymentMethod}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      paymentMethod: e.target.value as PaymentMethod,
                    })
                  }
                  className={`w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${focusClass}`}
                >
                  <option value="CASH_ON_DELIVERY">
                    {t('cashOnDelivery')}
                  </option>
                  <option value="MBANK">{t('mbank')}</option>
                  <option value="O_DENGI">{t('oDengi')}</option>
                  <option value="ELKART">{t('elkart')}</option>
                  <option value="BANK_TRANSFER">{t('bankTransfer')}</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`w-full rounded-2xl bg-brand py-3.5 font-bold text-charcoal shadow-md transition hover:bg-brand-hover disabled:opacity-50 ${focusClass}`}
              >
                {isSubmitting ? t('submitting') : t('submitOrder')}
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
