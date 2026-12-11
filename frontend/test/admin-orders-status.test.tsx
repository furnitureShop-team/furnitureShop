import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import AdminOrdersPage from '@/app/[locale]/admin/orders/page';
import type { AdminOrder, AdminOrdersResponse } from '@/types/order';
import enMessages from '../src/messages/en.json';

const mocks = vi.hoisted(() => ({
  getAdminOrders: vi.fn(),
  updateAdminOrderStatus: vi.fn(),
  router: {
    push: vi.fn(),
    replace: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
  useRouter: () => mocks.router,
}));

vi.mock('@/lib/adminOrdersApi', () => ({
  getAdminOrders: mocks.getAdminOrders,
  updateAdminOrderStatus: mocks.updateAdminOrderStatus,
}));

const order: AdminOrder = {
  id: '12345678-abcd-1234-abcd-123456789abc',
  status: 'NEW',
  paymentMethod: 'CASH_ON_DELIVERY',
  deliveryMethod: 'PICKUP',
  deliveryFeeStatus: 'PENDING',
  userId: null,
  customerName: 'Test Customer',
  customerPhone: '+996 555 000000',
  customerEmail: null,
  userType: 'INDIVIDUAL',
  companyName: null,
  inn: null,
  okpo: null,
  deliveryAddress: null,
  comment: null,
  totalAmount: '1000',
  deliveryFee: '0',
  currency: 'KGS',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  items: [],
  availableTransitions: ['PROCESSING', 'CANCELED'],
};

const response: AdminOrdersResponse = {
  data: [order],
  total: 1,
  page: 1,
  limit: 10,
  totalPages: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getAdminOrders.mockResolvedValue(response);
  mocks.updateAdminOrderStatus.mockRejectedValue(new Error('409 Conflict'));
});

afterEach(cleanup);

it.each(['mouse', 'Enter'] as const)(
  'does not update or hide the order when its current status is selected with %s',
  async (input) => {
    const user = userEvent.setup();

    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <AdminOrdersPage />
      </NextIntlClientProvider>,
    );

    await screen.findByRole('row', { name: /Test Customer/ });
    const statusSelect = screen.getByRole('combobox', {
      name: 'Status 12345678',
    });

    await user.click(statusSelect);

    if (input === 'mouse') {
      await user.click(screen.getByRole('option', { name: 'New' }));
    } else {
      await user.keyboard('{Enter}');
    }

    expect(mocks.updateAdminOrderStatus).not.toHaveBeenCalled();
    expect(screen.getByRole('row', { name: /Test Customer/ })).toBeTruthy();
  },
);
