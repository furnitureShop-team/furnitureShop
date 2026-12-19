'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import {
  retryCartHydration,
  useCartHydrated,
  useCartStore,
} from '@/store/useCartStore';
import { createOrder } from '@/services/orders.service';
import { usePriceFormatter } from '@/lib/format';
import { getAuthSession } from '@/lib/authSession';
import {
  buildCreateOrderPayload,
  getOrderApiErrorMessage,
} from '@/lib/checkoutContract';
import type { DeliveryMethod, PaymentMethod } from '@/types/order';
import { CustomSelect } from '@/components/CustomSelect';

type CheckoutValues = {
  name: string;
  phone: string;
  address: string;
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
};

type CheckoutErrors = Partial<Record<keyof CheckoutValues, string>>;

export default function CheckoutPage() {
  const t = useTranslations('Cart');
  const router = useRouter();
  const formatPrice = usePriceFormatter();
  const hydrated = useCartHydrated();
  const hydrationError = useCartStore((state) => state.hydrationError);
  const authInitialized = useAuthStore((state) => state.isInitialized);
  const authLoading = useAuthStore((state) => state.isLoading);

  const entries = useCartStore((state) => state.items);
  const products = useCartStore((state) => state.products);
  const status = useCartStore((state) => state.status);
  const cartPending = useCartStore((state) => state.cartOperationPending);
  const refreshCart = useCartStore((state) => state.refreshCart);
  const clearCart = useCartStore((state) => state.clearCart);
  const getTotalPrice = useCartStore((state) => state.getTotalPrice);

  const [formData, setFormData] = useState<CheckoutValues>({
    name: '',
    phone: '',
    address: '',
    deliveryMethod: 'COURIER',
    paymentMethod: 'CASH_ON_DELIVERY',
  });
  const [errors, setErrors] = useState<CheckoutErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderCreated, setOrderCreated] = useState(false);

  useEffect(() => {
    if (hydrated && authInitialized && !authLoading) {
      void refreshCart();
    }
  }, [hydrated, authInitialized, authLoading, refreshCart]);

  const items = entries.flatMap((entry) => {
    const product = products[entry.productId];

    return product ? [{ ...product, quantity: entry.quantity }] : [];
  });

  useEffect(() => {
    if (!orderCreated && hydrated && status === 'ready' && items.length === 0) {
      router.replace('/cart');
    }
  }, [orderCreated, hydrated, status, items.length, router]);

  const updateField = <K extends keyof CheckoutValues>(
    field: K,
    value: CheckoutValues[K],
  ) => {
    setFormData((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setSubmitError('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      useCartStore.getState().cartOperationPending ||
      useCartStore.getState().status !== 'ready'
    )
      return;

    const nextErrors: CheckoutErrors = {};

    if (!formData.name.trim()) {
      nextErrors.name = t('nameRequired');
    }

    if (!formData.phone.trim()) {
      nextErrors.phone = t('phoneRequired');
    }

    if (formData.deliveryMethod === 'COURIER' && !formData.address.trim()) {
      nextErrors.address = t('addressRequired');
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    const owner = getAuthSession();
    setIsSubmitting(true);
    setSubmitError('');

    try {
      const order = await createOrder(
        buildCreateOrderPayload({
          customerName: formData.name,
          customerPhone: formData.phone,
          deliveryAddress: formData.address,
          deliveryMethod: formData.deliveryMethod,
          paymentMethod: formData.paymentMethod,
          items: items.map((item) => ({
            productId: item.id,
            quantity: item.quantity,
          })),
        }),
      );

      if (owner !== getAuthSession()) return;
      setOrderCreated(true);
      await clearCart();
      if (owner !== getAuthSession()) return;
      router.replace(
        `/order-confirmation?orderId=${encodeURIComponent(order.id)}`,
      );
    } catch (error: unknown) {
      if (owner === getAuthSession())
        setSubmitError(getOrderApiErrorMessage(error, t('submitError')));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!hydrated && hydrationError) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert">{t('loadError')}</p>
        <button
          type="button"
          onClick={() => void retryCartHydration()}
          className="rounded-xl bg-brand px-6 py-3"
        >
          {t('retry')}
        </button>
      </div>
    );
  }

  if (
    !hydrated ||
    cartPending ||
    status === 'idle' ||
    status === 'loading' ||
    (status === 'ready' && items.length === 0)
  ) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <p role="status" className="text-gray-500">
          {t('loading')}
        </p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert">{t('loadError')}</p>
        <Link
          href="/cart"
          className="rounded-xl bg-brand px-6 py-3 font-semibold text-charcoal"
        >
          {t('title')}
        </Link>
      </div>
    );
  }

  const fieldClass =
    'w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-base text-charcoal focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

  return (
    <div className="min-h-[70vh] bg-bone px-4 py-6 sm:py-10">
      <section
        aria-labelledby="checkout-title"
        className="mx-auto max-w-2xl rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8"
      >
        <Link
          href="/cart"
          className="mb-6 inline-flex min-h-11 items-center rounded-lg pr-3 font-medium text-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <span aria-hidden="true" className="mr-2">
            ←
          </span>
          {t('title')}
        </Link>

        <h1
          id="checkout-title"
          className="text-2xl font-bold text-charcoal sm:text-3xl"
        >
          {t('checkoutModalTitle')}
        </h1>

        <p className="mt-2 text-gray-600">
          {t('total')}: {formatPrice(getTotalPrice())}
        </p>

        {submitError && (
          <p
            id="checkout-submit-error"
            role="alert"
            className="mt-5 rounded-xl bg-red-50 p-3 text-sm text-red-700"
          >
            {submitError}
          </p>
        )}

        <form
          noValidate
          onSubmit={handleSubmit}
          aria-busy={isSubmitting}
          className="mt-6 space-y-5"
        >
          <div>
            <label
              htmlFor="checkout-name"
              className="mb-2 block text-sm font-medium text-charcoal"
            >
              {t('nameLabel')}
            </label>
            <input
              id="checkout-name"
              name="name"
              type="text"
              autoComplete="name"
              required
              value={formData.name}
              onChange={(event) => updateField('name', event.target.value)}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'checkout-name-error' : undefined}
              className={fieldClass}
            />
            {errors.name && (
              <p
                id="checkout-name-error"
                role="alert"
                className="mt-2 text-sm text-red-600"
              >
                {errors.name}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="checkout-phone"
              className="mb-2 block text-sm font-medium text-charcoal"
            >
              {t('phoneLabel')}
            </label>
            <input
              id="checkout-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              value={formData.phone}
              onChange={(event) => updateField('phone', event.target.value)}
              aria-invalid={Boolean(errors.phone)}
              aria-describedby={
                errors.phone ? 'checkout-phone-error' : undefined
              }
              className={fieldClass}
              placeholder={t('phonePlaceholder')}
            />
            {errors.phone && (
              <p
                id="checkout-phone-error"
                role="alert"
                className="mt-2 text-sm text-red-600"
              >
                {errors.phone}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="checkout-delivery"
              className="mb-2 block text-sm font-medium text-charcoal"
            >
              {t('deliveryMethodLabel')}
            </label>
            <CustomSelect
              id="checkout-delivery"
              variant="storefront"
              value={formData.deliveryMethod}
              options={[
                { value: 'COURIER', label: t('courier') },
                { value: 'PICKUP', label: t('pickup') },
              ]}
              ariaLabel={t('deliveryMethodLabel')}
              onChange={(value) => {
                const method = value as DeliveryMethod;
                updateField('deliveryMethod', method);

                if (method === 'PICKUP') {
                  setErrors((current) => ({ ...current, address: undefined }));
                }
              }}
              buttonClassName={fieldClass}
            />
          </div>

          {formData.deliveryMethod === 'COURIER' && (
            <div>
              <label
                htmlFor="checkout-address"
                className="mb-2 block text-sm font-medium text-charcoal"
              >
                {t('addressLabel')}
              </label>
              <input
                id="checkout-address"
                name="address"
                type="text"
                autoComplete="street-address"
                required
                value={formData.address}
                onChange={(event) => updateField('address', event.target.value)}
                aria-invalid={Boolean(errors.address)}
                aria-describedby={
                  errors.address ? 'checkout-address-error' : undefined
                }
                className={fieldClass}
                placeholder={t('addressPlaceholder')}
              />
              {errors.address && (
                <p
                  id="checkout-address-error"
                  role="alert"
                  className="mt-2 text-sm text-red-600"
                >
                  {errors.address}
                </p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="checkout-payment"
              className="mb-2 block text-sm font-medium text-charcoal"
            >
              {t('paymentMethodLabel')}
            </label>
            <CustomSelect
              id="checkout-payment"
              variant="storefront"
              value={formData.paymentMethod}
              options={[
                { value: 'CASH_ON_DELIVERY', label: t('cashOnDelivery') },
                { value: 'MBANK', label: t('mbank') },
                { value: 'O_DENGI', label: t('oDengi') },
                { value: 'ELKART', label: t('elkart') },
                { value: 'BANK_TRANSFER', label: t('bankTransfer') },
              ]}
              ariaLabel={t('paymentMethodLabel')}
              onChange={(value) =>
                updateField('paymentMethod', value as PaymentMethod)
              }
              buttonClassName={fieldClass}
            />
          </div>

          <div className="border-t border-gray-100 pt-5">
            <div className="mb-4 flex items-center justify-between gap-4">
              <span className="font-semibold text-charcoal">{t('total')}</span>
              <span className="text-xl font-bold text-brand-dark">
                {formatPrice(getTotalPrice())}
              </span>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-12 w-full rounded-2xl bg-brand px-5 py-3 font-bold text-charcoal transition hover:bg-brand-hover disabled:cursor-wait disabled:opacity-60"
            >
              {isSubmitting ? t('submitting') : t('submitOrder')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
