import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import SiteLayout from '@/providers/SiteLayout';

const state = vi.hoisted(() => ({
  pathname: '/ru/catalog',
}));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
}));

vi.mock('@/widgets/Header/Header', () => ({
  Header: () => <header>Storefront header</header>,
}));

vi.mock('@/widgets/SupportChat/SupportChat', () => ({
  default: () => null,
}));

vi.mock('@/widgets/Footer/Footer', () => ({
  Footer: () => <footer>Storefront footer</footer>,
}));

vi.mock('@/providers/StoreContactsProvider', () => ({
  StoreContactsProvider: ({ children }: { children: ReactNode }) => (
    <>{children}</>
  ),
}));

vi.mock('@/providers/StorefrontThemeProvider', () => ({
  StorefrontThemeProvider: ({ children }: { children: ReactNode }) => (
    <>{children}</>
  ),
}));

afterEach(cleanup);

it.each(['ru', 'ky', 'en'])('uses the storefront layout in %s', (locale) => {
  state.pathname = `/${locale}/catalog`;

  const { container } = render(
    <SiteLayout>
      <h1>Storefront page</h1>
    </SiteLayout>,
  );

  expect(container.querySelector('.storefront')).toBeTruthy();
  expect(screen.getByRole('banner')).toBeTruthy();
  expect(screen.getByRole('contentinfo')).toBeTruthy();
  expect(screen.getByRole('main').id).toBe('main-content');
  expect(container.querySelectorAll('main')).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'Storefront page' })).toBeTruthy();
});

it.each(['ru', 'ky', 'en'])(
  'preserves the admin warehouse layout in %s',
  (locale) => {
    state.pathname = `/${locale}/admin/warehouse`;

    const { container } = render(
      <SiteLayout>
        <main>
          <h1>Warehouse page</h1>
        </main>
      </SiteLayout>,
    );

    expect(container.querySelector('.storefront')).toBeNull();
    expect(screen.queryByRole('banner')).toBeNull();
    expect(screen.queryByRole('contentinfo')).toBeNull();
    expect(container.querySelectorAll('main')).toHaveLength(1);
    expect(
      screen.getByRole('heading', { name: 'Warehouse page' }),
    ).toBeTruthy();
  },
);
