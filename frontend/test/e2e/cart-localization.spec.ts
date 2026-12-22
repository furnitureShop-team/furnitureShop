import { expect, test } from '@playwright/test';

const names = { ru: 'Русский диван', ky: 'Кыргызча диван', en: 'English sofa' };
const product = {
  id: 'localized-sofa',
  slug: 'localized-sofa',
  name: names.ru,
  nameKy: names.ky,
  nameEn: names.en,
  price: '100',
  currency: 'KGS',
  stock: 10,
  images: [],
  category: { id: 'sofas', name: 'Sofas' },
};

for (const authed of [false, true]) {
  test(`${authed ? 'authenticated' : 'guest'} cart follows RU/KY/EN and retains quantities`, async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        'furniture_cart',
        JSON.stringify({
          version: 2,
          state: { items: [{ productId: 'localized-sofa', quantity: 2 }] },
        }),
      ),
    );
    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/auth/refresh') {
        await route.fulfill({
          status: authed ? 200 : 401,
          json: { accessToken: 'test' },
        });
      } else if (url.pathname === '/api/auth/me') {
        await route.fulfill({
          json: {
            id: 'customer',
            username: 'customer',
            role: 'USER',
            userType: 'INDIVIDUAL',
          },
        });
      } else if (url.pathname.startsWith('/api/cart')) {
        await route.fulfill({
          json: { items: [{ productId: product.id, quantity: 2, product }] },
        });
      } else if (url.pathname === '/api/products/localized-sofa') {
        const locale = url.searchParams.get('locale') as keyof typeof names;
        expect(names[locale]).toBeTruthy();
        await route.fulfill({
          json: {
            ...product,
            name: names[locale],
            nameKy: undefined,
            nameEn: undefined,
          },
        });
      } else if (url.pathname === '/api/contacts') {
        await route.fulfill({ json: { contacts: [], socialLinks: [] } });
      } else {
        await route.fulfill({
          json: url.pathname === '/api/wishlist' ? { items: [] } : [],
        });
      }
    });
    for (const locale of ['ru', 'ky', 'en'] as const) {
      await page.goto(`/${locale}/cart`);
      await expect(
        page.getByRole('heading', { name: names[locale], exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('img', { name: names[locale], exact: true }),
      ).toBeVisible();
      await expect(
        page.locator('section').getByText('2', { exact: true }),
      ).toBeVisible();
    }
  });
}
