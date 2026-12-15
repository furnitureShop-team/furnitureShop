import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AdminHeader from '@/widgets/AdminHeader/AdminHeader';
import type { AuthUser } from '@/types/auth';
import en from '../src/messages/en.json';
import ru from '../src/messages/ru.json';
import ky from '../src/messages/ky.json';

const state = vi.hoisted(() => ({
  pathname: '/admin/orders',
  replace: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ replace: state.replace }),
}));

vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: (
    selector: (auth: {
      user: AuthUser | null;
      logout: typeof state.logout;
    }) => unknown,
  ) => selector({ user: null, logout: state.logout }),
}));

const messages = { ru, ky, en };
const localeChanges = [
  { from: 'ru', to: 'en' },
  { from: 'en', to: 'ky' },
  { from: 'ky', to: 'ru' },
] as const;

const destinations = [
  {
    pathname: '/admin/orders',
    search:
      '?status=NEW&page=2&limit=10&search=desk&startDate=2026-11-01&endDate=2026-11-28',
  },
  {
    pathname: '/admin/products',
    search: '?status=inactive&page=2&limit=10',
  },
  {
    pathname: '/admin/orders',
    search:
      '?search=%D1%81%D1%82%D0%BE%D0%BB+%26+desk%2Bchair&tag=oak&tag=white&sort=createdAt&direction=desc',
  },
  { pathname: '/admin', search: '' },
  {
    pathname: '/admin/orders/order-123',
    search: '?returnTo=%2Fadmin%2Forders%3Fstatus%3DNEW%26page%3D2',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  state.pathname = '/admin/orders';
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe.each(localeChanges)('admin locale: $from -> $to', ({ from, to }) => {
  it.each(destinations)(
    'preserves $pathname with query $search',
    async ({ pathname, search }) => {
      const user = userEvent.setup();
      state.pathname = pathname;
      window.history.replaceState(null, '', `/${from}${pathname}${search}`);

      render(
        <NextIntlClientProvider locale={from} messages={messages[from]}>
          <AdminHeader onMenuClick={vi.fn()} />
        </NextIntlClientProvider>,
      );

      await user.click(screen.getByRole('combobox'));
      await user.click(screen.getByRole('option', { name: to.toUpperCase() }));

      expect(state.replace).toHaveBeenCalledTimes(1);
      expect(state.replace).toHaveBeenCalledWith(`${pathname}${search}`, {
        locale: to,
      });
    },
  );
});
