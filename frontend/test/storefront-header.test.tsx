import type { AnchorHTMLAttributes } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AuthUser, UserRole } from '@/types/auth';
import { Header } from '@/widgets/Header/Header';
import { useFavoritesStore } from '@/store/useFavoritesStore';
import en from '../src/messages/en.json';
import ru from '../src/messages/ru.json';
import ky from '../src/messages/ky.json';

const state = vi.hoisted(() => ({
  user: null as AuthUser | null,
  initialized: true,
  count: 0,
  hydrated: true,
  path: '/catalog',
  theme: 'light' as 'light' | 'dark',
  logout: vi.fn(),
  replace: vi.fn(),
  toggleTheme: vi.fn(),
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
  usePathname: () => state.path,
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock('@/store/useAuthStore', () => ({
  selectWishlistSession: (auth: ReturnType<typeof getAuth>) =>
    auth.isInitialized &&
    auth.wishlistSession &&
    auth.user === auth.wishlistSession.user
      ? auth.wishlistSession
      : null,
  useAuthStore: Object.assign(
    (selector?: (auth: ReturnType<typeof getAuth>) => unknown) => {
      const auth = getAuth();
      return selector ? selector(auth) : auth;
    },
    { getState: getAuth, subscribe: vi.fn(() => vi.fn()) },
  ),
}));

function getAuth() {
  return {
    user: state.user,
    isInitialized: state.initialized,
    isLoading: false,
    wishlistSession:
      state.user && state.initialized
        ? { user: state.user, accessToken: 'header-test-token' }
        : null,
    logout: state.logout,
  };
}
vi.mock('@/store/useCartStore', () => ({
  useCartStore: (
    selector: (cart: { getTotalCount: () => number }) => unknown,
  ) => selector({ getTotalCount: () => state.count }),
  useCartHydrated: () => state.hydrated,
}));
vi.mock('@/providers/StorefrontThemeProvider', () => ({
  useStorefrontTheme: () => ({
    theme: state.theme,
    toggleTheme: state.toggleTheme,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  state.user = null;
  state.initialized = true;
  state.count = 0;
  state.hydrated = true;
  state.path = '/catalog';
  state.theme = 'light';
  useFavoritesStore.setState({ productIds: [] });
  state.logout.mockResolvedValue(undefined);
  window.history.replaceState(null, '', '/ru/catalog?new=true&page=2');
});
afterEach(cleanup);

function account(role: UserRole): AuthUser {
  return {
    id: 'staff-1',
    email: 'staff@example.com',
    username: 'staff',
    displayName: 'Very long employee name '.repeat(20),
    phone: null,
    role,
    userType: 'INDIVIDUAL',
    companyName: null,
    inn: null,
    okpo: null,
    createdAt: '2026-11-26T00:00:00Z',
    updatedAt: '2026-11-26T00:00:00Z',
  };
}
function setup(locale = 'en', messages = en) {
  const result = render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <a href="#before-header">Before header</a>
      <Header />
      <footer>
        <a href="#footer">Footer link</a>
      </footer>
    </NextIntlClientProvider>,
  );
  const menu =
    result.container.querySelector<HTMLElement>('#mobile-navigation')!;
  return { ...result, menu, user: userEvent.setup() };
}

it.each([
  { locale: 'en', messages: en },
  { locale: 'ru', messages: ru },
  { locale: 'ky', messages: ky },
])(
  'opens localized guest actions and closes with Escape in $locale',
  async ({ locale, messages }) => {
    const { menu, user } = setup(locale, messages);
    const trigger = screen.getByRole('button', { name: messages.Nav.openMenu });
    expect(menu.classList.contains('hidden')).toBe(true);
    await user.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(menu.classList.contains('hidden')).toBe(false);
    expect(
      within(menu)
        .getByRole('link', { name: messages.Auth.login })
        .getAttribute('href'),
    ).toBe('/login');
    expect(
      within(menu)
        .getByRole('link', { name: messages.Auth.register })
        .getAttribute('href'),
    ).toBe('/register');
    expect(
      within(menu).queryByRole('button', { name: messages.Auth.logout }),
    ).toBeNull();
    expect(
      within(menu).getByRole('combobox', { name: messages.Nav.language }),
    ).toBeTruthy();
    expect(
      within(menu).getByRole('button', { name: messages.Nav.switchToDark })
        .textContent,
    ).toBe(messages.Nav.switchToDark);
    await user.keyboard('{Escape}');
    expect(menu.classList.contains('hidden')).toBe(true);
    expect(document.activeElement).toBe(trigger);
  },
);

it.each(['USER', 'MANAGER', 'WAREHOUSE', 'ADMIN'] as const)(
  'keeps one staff entry and preserves logout for %s',
  async (role) => {
    state.user = account(role);
    const { container, menu, user } = setup();
    await user.click(screen.getByRole('button', { name: en.Nav.openMenu }));
    const adminLinks = within(menu).queryAllByRole('link', {
      name: en.Auth.admin,
    });
    expect(adminLinks).toHaveLength(role === 'USER' ? 0 : 1);
    const panelPath = role === 'WAREHOUSE' ? '/admin/warehouse' : '/admin';
    // Both desktop and mobile controls are mounted in JSDOM.
    const panelLinks = container.querySelectorAll('a[href^="/admin"]');
    expect(panelLinks).toHaveLength(role === 'USER' ? 0 : 2);
    for (const link of panelLinks) {
      expect(link.getAttribute('href')).toBe(panelPath);
      expect(link.textContent).toBe(en.Auth.admin);
    }
    expect(menu.textContent).not.toContain(state.user.displayName);
    expect(
      within(menu).queryByRole('link', { name: en.Auth.login }),
    ).toBeNull();
    await user.click(
      within(menu).getByRole('button', { name: en.Auth.logout }),
    );
    expect(state.logout).toHaveBeenCalledTimes(1);
    expect(menu.classList.contains('hidden')).toBe(true);
  },
);

it.each([0, 1, 12, 100])(
  'preserves the full accessible cart count for %s items and bounds the badge',
  (count) => {
    state.count = count;
    setup();
    const cart = screen.getByRole('link', {
      name: count ? `${en.Nav.cart}: ${count}` : en.Nav.cart,
    });
    expect(cart.getAttribute('href')).toBe('/cart');
    expect(cart.textContent).toBe(
      count ? (count > 99 ? '99+' : String(count)) : '',
    );
  },
);

it('does not render a persisted count before cart hydration', () => {
  state.count = 12;
  state.hydrated = false;
  setup();
  expect(screen.getByRole('link', { name: en.Nav.cart }).textContent).toBe('');
});

it('changes locale without losing filters and closes the menu', async () => {
  const { menu, user } = setup();
  await user.click(screen.getByRole('button', { name: en.Nav.openMenu }));
  const languageSelect = within(menu).getByRole('combobox');
  await user.click(languageSelect);
  await user.click(screen.getByRole('option', { name: 'KY' }));
  expect(state.replace).toHaveBeenCalledExactlyOnceWith(
    '/catalog?new=true&page=2',
    { locale: 'ky' },
  );
  expect(menu.classList.contains('hidden')).toBe(true);
});

it('opens the mobile language selector when clicking its label', async () => {
  const { menu, user } = setup();

  await user.click(
    screen.getByRole('button', {
      name: en.Nav.openMenu,
    }),
  );

  const languageTrigger = within(menu).getByRole('combobox', {
    name: en.Nav.language,
  });

  const languageText = within(languageTrigger).getByText(
    `${en.Nav.language}: EN`,
  );

  expect(languageTrigger.contains(languageText)).toBe(true);

  await user.click(languageText);

  expect(languageTrigger.getAttribute('aria-expanded')).toBe('true');

  expect(
    screen.getByRole('listbox', {
      name: en.Nav.language,
    }),
  ).toBeTruthy();

  await user.click(
    screen.getByRole('option', {
      name: 'KY',
    }),
  );

  expect(state.replace).toHaveBeenCalledExactlyOnceWith(
    '/catalog?new=true&page=2',
    { locale: 'ky' },
  );

  expect(menu.classList.contains('hidden')).toBe(true);
});

it('removes the language dropdown when mobile navigation closes', async () => {
  const { menu, user } = setup();

  await user.click(
    screen.getByRole('button', {
      name: en.Nav.openMenu,
    }),
  );

  const languageTrigger = within(menu).getByRole('combobox', {
    name: en.Nav.language,
  });

  await user.click(languageTrigger);

  expect(
    screen.getByRole('listbox', {
      name: en.Nav.language,
    }),
  ).toBeTruthy();

  fireEvent.click(
    screen.getByRole('button', {
      name: en.Nav.closeMenu,
    }),
  );

  expect(menu.classList.contains('hidden')).toBe(true);

  expect(
    screen.queryByRole('listbox', {
      name: en.Nav.language,
    }),
  ).toBeNull();

  await user.click(
    screen.getByRole('button', {
      name: en.Nav.openMenu,
    }),
  );

  expect(
    within(menu)
      .getByRole('combobox', {
        name: en.Nav.language,
      })
      .getAttribute('aria-expanded'),
  ).toBe('false');
});

it('keeps catalog filters in the navigation destination and closes on navigation', async () => {
  const { menu, user } = setup();
  await user.click(screen.getByRole('button', { name: en.Nav.openMenu }));
  const link = within(menu).getByRole('link', { name: en.Nav.newArrivals });
  expect(link.getAttribute('href')).toBe('/catalog?new=true');
  await user.click(link);
  expect(menu.classList.contains('hidden')).toBe(true);
});

it.each([
  { locale: 'en', messages: en },
  { locale: 'ru', messages: ru },
  { locale: 'ky', messages: ky },
])(
  'matches the visible dark-theme action to its accessible name in $locale',
  async ({ locale, messages }) => {
    state.theme = 'dark';
    const { menu, user } = setup(locale, messages);
    await user.click(
      screen.getByRole('button', { name: messages.Nav.openMenu }),
    );
    const toggle = within(menu).getByRole('button', {
      name: messages.Nav.switchToLight,
    });
    expect(toggle.textContent).toBe(messages.Nav.switchToLight);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    await user.click(toggle);
    expect(state.toggleTheme).toHaveBeenCalledTimes(1);
  },
);

it('closes on Tab out of the menu without taking focus from the footer', async () => {
  const { menu, user } = setup();
  const trigger = screen.getByRole('button', { name: en.Nav.openMenu });
  await user.click(trigger);
  const register = within(menu).getByRole('link', { name: en.Auth.register });
  act(() => register.focus());
  expect(menu.classList.contains('hidden')).toBe(false);

  await user.tab();

  const footerLink = screen.getByRole('link', { name: 'Footer link' });
  expect(document.activeElement).toBe(footerLink);
  expect(menu.classList.contains('hidden')).toBe(true);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  await user.keyboard('{Escape}');
  expect(document.activeElement).toBe(footerLink);
});

it('closes when keyboard focus leaves the start of the header', async () => {
  const { container, menu, user } = setup();
  await user.click(screen.getByRole('button', { name: en.Nav.openMenu }));
  act(() => container.querySelector<HTMLAnchorElement>('header a')!.focus());
  expect(menu.classList.contains('hidden')).toBe(false);

  await user.tab({ shift: true });

  expect(document.activeElement).toBe(
    screen.getByRole('link', { name: 'Before header' }),
  );
  expect(menu.classList.contains('hidden')).toBe(true);
});

it('keeps the menu open while tabbing between its controls', async () => {
  const { menu, user } = setup();
  await user.click(screen.getByRole('button', { name: en.Nav.openMenu }));
  act(() => within(menu).getByRole('link', { name: en.Auth.login }).focus());
  await user.tab();
  expect(document.activeElement).toBe(
    within(menu).getByRole('link', { name: en.Auth.register }),
  );
  expect(menu.classList.contains('hidden')).toBe(false);
});

it('handles Escape at document level and restores focus to the menu button', async () => {
  const { menu, user } = setup();
  const trigger = screen.getByRole('button', { name: en.Nav.openMenu });
  await user.click(trigger);
  act(() => within(menu).getByRole('link', { name: en.Auth.register }).focus());

  fireEvent.keyDown(document, { key: 'Escape' });

  expect(menu.classList.contains('hidden')).toBe(true);
  expect(document.activeElement).toBe(trigger);
});

it('removes its document keyboard handler when unmounted', async () => {
  const { unmount, user } = setup();
  await user.click(screen.getByRole('button', { name: en.Nav.openMenu }));
  unmount();
  const escape = new KeyboardEvent('keydown', {
    key: 'Escape',
    cancelable: true,
  });
  document.dispatchEvent(escape);
  expect(escape.defaultPrevented).toBe(false);
});

it.each([
  { accountState: 'guest', signedIn: false },
  { accountState: 'authenticated', signedIn: true },
])(
  'keeps search and one favorites link in the $accountState header with the mobile menu closed and open',
  async ({ signedIn }) => {
    state.user = signedIn ? account('USER') : null;

    const { menu, user } = setup();
    const header = screen.getByRole('banner');
    const trigger = within(header).getByRole('button', {
      name: en.Nav.openMenu,
    });
    const desktopNav = within(header).getByRole('navigation', { name: '' });

    const favorites = within(header).getByRole('link', {
      name: en.Nav.favorites,
    });
    expect(favorites.getAttribute('href')).toBe('/favorites');
    expect(
      within(header)
        .getByRole('button', { name: en.Nav.search })
        .getAttribute('aria-haspopup'),
    ).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(
      within(header)
        .getByRole('link', { name: en.Nav.cart })
        .getAttribute('href'),
    ).toBe('/cart');
    expect(
      within(desktopNav)
        .getByRole('link', { name: en.Nav.catalog })
        .getAttribute('href'),
    ).toBe('/catalog');

    await user.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(
      within(header).getAllByRole('link', { name: en.Nav.favorites }),
    ).toEqual([favorites]);
    expect(
      within(menu).getByRole('combobox', { name: en.Nav.language }),
    ).toBeTruthy();
    expect(
      within(menu).getByRole('button', { name: en.Nav.switchToDark }),
    ).toBeTruthy();
    if (signedIn) {
      expect(
        within(menu).getByRole('button', { name: en.Auth.logout }),
      ).toBeTruthy();
    } else {
      expect(
        within(menu).getByRole('link', { name: en.Auth.login }),
      ).toBeTruthy();
      expect(
        within(menu).getByRole('link', { name: en.Auth.register }),
      ).toBeTruthy();
    }

    await user.click(favorites);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  },
);

it('updates the favorites count and masks it when authentication is unresolved or signed in', () => {
  state.initialized = false;
  useFavoritesStore.setState({ productIds: ['chair'] });
  const view = setup();
  const rerenderHeader = () =>
    view.rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <Header />
      </NextIntlClientProvider>,
    );

  expect(screen.getByRole('link', { name: en.Nav.favorites }).textContent).toBe(
    '',
  );
  state.initialized = true;
  rerenderHeader();
  expect(screen.getByRole('link', { name: 'Favorites: 1' }).textContent).toBe(
    '1',
  );

  act(() => useFavoritesStore.getState().toggle('table'));
  expect(screen.getByRole('link', { name: 'Favorites: 2' }).textContent).toBe(
    '2',
  );

  state.user = account('USER');
  rerenderHeader();
  expect(screen.getByRole('link', { name: en.Nav.favorites }).textContent).toBe(
    '',
  );
  expect(useFavoritesStore.getState().productIds).toEqual(['chair', 'table']);
});

it('renders a full-width loading placeholder while account initialization is pending', async () => {
  state.initialized = false;
  const { menu, user } = setup();
  await user.click(screen.getByRole('button', { name: en.Nav.openMenu }));
  expect(menu.querySelector('[aria-busy="true"]')).toBeTruthy();
  expect(within(menu).queryByRole('link', { name: en.Auth.login })).toBeNull();
});
