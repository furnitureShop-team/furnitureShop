'use client';

import { useTranslations } from 'next-intl';
import { usePriceFormatter } from '@/lib/format';
import type { OrderPriceSummaryValues } from '@/lib/checkoutContract';

interface OrderPriceSummaryProps extends OrderPriceSummaryValues {
  showCourierNotice?: boolean;
}

export function OrderPriceSummary({
  subtotal,
  deliveryFee,
  deliveryFeeStatus,
  totalAmount,
  currency = 'KGS',
  showCourierNotice = false,
}: OrderPriceSummaryProps) {
  const t = useTranslations('OrderSummary');
  const formatPrice = usePriceFormatter(2);

  const formatAmount = (amount: number | null) =>
    amount === null ? t('priceUnavailable') : formatPrice(amount, currency);

  const isConfirmed = deliveryFeeStatus === 'CONFIRMED';
  const isLegacy = deliveryFeeStatus === 'LEGACY_UNKNOWN';

  let deliveryText: string;

  switch (deliveryFeeStatus) {
    case 'CONFIRMED':
      deliveryText = t('feeConfirmed', {
        amount: formatAmount(deliveryFee),
      });
      break;

    case 'PENDING':
      deliveryText = t('feePending');
      break;

    case 'LEGACY_UNKNOWN':
      deliveryText = t('feeLegacyUnknown');
      break;

    default:
      deliveryText = t('feeDependsOnMethod');
  }

  const totalText =
    isConfirmed || isLegacy ? formatAmount(totalAmount) : t('totalPending');

  return (
    <div className="space-y-4">
      <dl className="space-y-4">
        <div className="space-y-1">
          <dt className="text-sm text-gray-600">{t('itemsSubtotal')}</dt>

          <dd className="break-words text-base font-semibold text-charcoal">
            {formatAmount(subtotal)}
          </dd>
        </div>

        <div className="space-y-1">
          <dt className="text-sm text-gray-600">{t('deliveryFee')}</dt>

          <dd className="break-words text-base font-semibold text-charcoal">
            {deliveryText}
          </dd>
        </div>

        <div className="space-y-1 border-t border-gray-100 pt-4">
          <dt className="text-sm font-medium text-gray-600">
            {isLegacy ? t('recordedTotal') : t('total')}
          </dt>

          <dd
            className={`break-words ${
              isConfirmed || isLegacy
                ? 'text-2xl font-bold text-brand-dark'
                : 'text-base font-semibold text-charcoal'
            }`}
          >
            {totalText}
          </dd>
        </div>
      </dl>

      {showCourierNotice && deliveryFeeStatus === 'PENDING' && (
        <p className="rounded-xl bg-bone p-3 text-sm leading-relaxed text-charcoal">
          {t('courierNotice')}
        </p>
      )}
    </div>
  );
}
