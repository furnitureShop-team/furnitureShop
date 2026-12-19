import type { AnchorHTMLAttributes } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser, UserRole } from '@/types/auth';
import { AuthButtons } from '@/components/AuthButtons';
import AdminSidebar from '@/widgets/AdminSidebar/AdminSidebar';
import en from '../src/messages/en.json';
import ru from '../src/messages/ru.json';
import ky from '../src/messages/ky.json';

const state = vi.hoisted(() => ({
  user: null as AuthUser | null,
  initialized: true,
  pathname: '/ru/admin',
  logout: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a
      {...props}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
    />
  ),
}));

vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: (
    selector?: (auth: {
      user: AuthUser | null;
      isInitialized: boolean;
      logout: typeof state.logout;
    }) => unknown,
  ) => {
    const auth = {
      user: state.user,
      isInitialized: state.initialized,
      logout: state.logout,
    };
    return selector ? selector(auth) : auth;
  },
}));

function account(role: UserRole): AuthUser {
  return {
    id: 'staff-208',
    email: 'staff@example.test',
    username: 'staff',
    displayName: 'Staff member',
    phone: null,
    role,
    userType: 'INDIVIDUAL',
    companyName: null,
    inn: null,
    okpo: null,
    createdAt: '2026-12-09T00:00:00Z',
    updatedAt: '2026-12-09T00:00:00Z',
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.user = null;
  state.initialized = true;
  state.pathname = '/ru/admin';
  state.logout.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe.each([
  { locale: 'ru', messages: ru },
  { locale: 'ky', messages: ky },
  { locale: 'en', messages: en },
])('staff navigation in $locale', ({ locale, messages }) => {
  for (const mobile of [false, true]) {
    it.each(['USER', 'MANAGER', 'WAREHOUSE', 'ADMIN'] as const)(
      `renders the correct entry for %s, mobile=${mobile}`,
      (role) => {
        state.user = account(role);
        const { container } = render(
          <NextIntlClientProvider locale={locale} messages={messages}>
            <AuthButtons mobile={mobile} />
          </NextIntlClientProvider>,
        );

        const entries = screen.queryAllByRole('link', {
          name: messages.Auth.admin,
        });

        expect(entries).toHaveLength(role === 'USER' ? 0 : 1);
        if (role !== 'USER') {
          expect(entries[0].getAttribute('href')).toBe(
            role === 'WAREHOUSE' ? '/admin/warehouse' : '/admin',
          );
        }
        expect(container.querySelectorAll('a[href^="/admin"]')).toHaveLength(
          entries.length,
        );
      },
    );

    it(`preserves guest actions, mobile=${mobile}`, () => {
      render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AuthButtons mobile={mobile} />
        </NextIntlClientProvider>,
      );

      expect(
        screen
          .getByRole('link', { name: messages.Auth.login })
          .getAttribute('href'),
      ).toBe('/login');
      expect(
        screen
          .getByRole('link', { name: messages.Auth.register })
          .getAttribute('href'),
      ).toBe('/register');
      expect(
        screen.queryByRole('link', { name: messages.Auth.admin }),
      ).toBeNull();
      expect(
        screen.queryByRole('button', {
          name: messages.Auth.logout,
        }),
      ).toBeNull();
    });

    it(`hides entries before session initialization, mobile=${mobile}`, () => {
      state.user = account('ADMIN');
      state.initialized = false;
      const { container } = render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AuthButtons mobile={mobile} />
        </NextIntlClientProvider>,
      );

      expect(screen.queryAllByRole('link')).toHaveLength(0);
      expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    });
  }

  it.each(['ADMIN', 'MANAGER', 'WAREHOUSE'] as const)(
    'offers store navigation for %s without signing out',
    async (role) => {
      state.user = account(role);
      state.pathname =
        role === 'WAREHOUSE'
          ? `/${locale}/admin/warehouse`
          : `/${locale}/admin`;
      const onClose = vi.fn();
      render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AdminSidebar role={role} isOpen onClose={onClose} />
        </NextIntlClientProvider>,
      );

      const link = screen.getByRole('link', {
        name: messages.AdminNavigation.goToStore,
      });
      expect(link.getAttribute('href')).toBe('/');

      await userEvent.setup().click(link);

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(state.logout).not.toHaveBeenCalled();
    },
  );
});
