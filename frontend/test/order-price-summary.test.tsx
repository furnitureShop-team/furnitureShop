import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it } from 'vitest';
import { OrderPriceSummary } from '@/components/OrderPriceSummary';
import type { OrderPriceSummaryValues } from '@/lib/checkoutContract';
import en from '@/messages/en.json';
import ky from '@/messages/ky.json';
import ru from '@/messages/ru.json';

const locales = [
  ['en', en],
  ['ky', ky],
  ['ru', ru],
] as const;

afterEach(cleanup);

describe.each(locales)('OrderPriceSummary in %s', (locale, messages) => {
  const copy = messages.OrderSummary;

  function renderSummary(
    values: OrderPriceSummaryValues,
    showCourierNotice = false,
  ) {
    return render(
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="UTC"
      >
        <OrderPriceSummary {...values} showCourierNotice={showCourierNotice} />
      </NextIntlClientProvider>,
    );
  }

  it('explains that delivery depends on the checkout method', () => {
    renderSummary({
      subtotal: 1000,
      deliveryFee: null,
      deliveryFeeStatus: null,
      totalAmount: null,
    });

    expect(screen.getByText(copy.feeDependsOnMethod)).toBeTruthy();
    expect(screen.getByText(copy.totalPending)).toBeTruthy();
    expect(screen.queryByText(copy.courierNotice)).toBeNull();
  });

  it('displays a pending fee and the checkout notice', () => {
    renderSummary(
      {
        subtotal: 1000,
        deliveryFee: 0,
        deliveryFeeStatus: 'PENDING',
        totalAmount: 1000,
      },
      true,
    );

    expect(screen.getByText(copy.feePending)).toBeTruthy();
    expect(screen.getByText(copy.totalPending)).toBeTruthy();
    expect(screen.getByText(copy.courierNotice)).toBeTruthy();
  });

  it('displays a confirmed zero delivery fee', () => {
    renderSummary({
      subtotal: 1000,
      deliveryFee: 0,
      deliveryFeeStatus: 'CONFIRMED',
      totalAmount: 1000,
    });

    const label = locale === 'en' ? 'KGS' : 'сом';
    const confirmedText = copy.feeConfirmed.replace('{amount}', `0 ${label}`);

    expect(screen.getByText(confirmedText)).toBeTruthy();
    expect(screen.queryByText(copy.totalPending)).toBeNull();
    expect(screen.queryByText(copy.courierNotice)).toBeNull();
  });

  it('displays the confirmed order total with fractional precision', () => {
    renderSummary({
      subtotal: 1000,
      deliveryFee: 250.5,
      deliveryFeeStatus: 'CONFIRMED',
      totalAmount: 1250.5,
    });

    const amount = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 2,
    }).format(1250.5);

    const label = locale === 'en' ? 'KGS' : 'сом';

    expect(screen.getByText(copy.total).nextElementSibling?.textContent).toBe(
      `${amount} ${label}`,
    );
  });

  it('displays historical orders with unknown fee confirmation', () => {
    renderSummary({
      subtotal: 1000,
      deliveryFee: 0,
      deliveryFeeStatus: 'LEGACY_UNKNOWN',
      totalAmount: 1000,
    });

    expect(screen.getByText(copy.feeLegacyUnknown)).toBeTruthy();
    expect(screen.getByText(copy.recordedTotal)).toBeTruthy();
    expect(screen.queryByText(copy.total)).toBeNull();
  });
});
