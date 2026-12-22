import { expect, test, type Page, type Route } from '@playwright/test';
import en from '../../src/messages/en.json';

const chair = {
  id: 'chair',
  name: 'Oak chair',
  slug: 'oak-chair',
  description: null,
  price: '100',
  oldPrice: null,
  currency: 'KGS',
  stock: 4,
  characteristics: null,
  isNew: false,
  isHit: false,
  isSale: false,
  categoryId: 'chairs',
  category: { id: 'chairs', name: 'Chairs', slug: 'chairs', segment: 'COMMON' },
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  images: [],
};

const user = {
  id: 'a',
  username: 'sample',
  email: 'sample@example.test',
  displayName: 'Sample',
  phone: null,
  role: 'USER',
  userType: 'INDIVIDUAL',
};

function wishlistPage(saved: boolean) {
  return {
    data: saved ? [chair] : [],
    page: 1,
    limit: 100,
    total: saved ? 1 : 0,
    totalPages: saved ? 1 : 0,
  };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

async function mockApi(
  page: Page,
  handler: (
    route: Route,
    path: string,
    method: string,
    token: string | undefined,
  ) => Promise<boolean>,
) {
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (
      await handler(
        route,
        path,
        request.method(),
        request.headers().authorization,
      )
    )
      return;
    if (path === '/api/auth/me') return route.fulfill({ json: user });
    if (path === '/api/contacts')
      return route.fulfill({ json: { contacts: [], socialLinks: [] } });
    if (path === '/api/cart') return route.fulfill({ json: { items: [] } });
    if (path === '/api/products')
      return route.fulfill({
        json: { data: [chair], page: 1, limit: 12, total: 1, totalPages: 1 },
      });
    if (path === '/api/products/chair') return route.fulfill({ json: chair });
    throw new Error(`Unexpected request: ${request.method()} ${path}`);
  });
}

test('retains the failed PUT and retries it after navigating from search to favorites', async ({
  page,
}) => {
  let putAttempts = 0;
  let saved = false;
  const reads: boolean[] = [];
  await mockApi(page, async (route, path, method) => {
    if (path === '/api/auth/refresh') {
      await route.fulfill({
        json: { accessToken: 'old', tokenType: 'Bearer', user },
      });
      return true;
    }
    if (path === '/api/wishlist' && method === 'GET') {
      reads.push(saved);
      await route.fulfill({ json: wishlistPage(saved) });
      return true;
    }
    if (path === '/api/wishlist/chair' && method === 'PUT') {
      putAttempts += 1;
      if (putAttempts === 1) {
        await route.fulfill({ status: 503, json: { message: 'Unavailable' } });
      } else {
        saved = true;
        await route.fulfill({ status: 200, json: { productId: chair.id } });
      }
      return true;
    }
    return false;
  });

  await page.goto('/en/search?q=chair');
  const favorite = page.getByRole('button', { name: 'Favorite Oak chair' });
  await expect(favorite).toBeEnabled();
  await favorite.click();
  await expect(favorite).toHaveAttribute('title', en.Favorites.saveError);
  expect(putAttempts).toBe(1);
  expect(saved).toBe(false);

  await page
    .locator('header')
    .getByRole('link', { name: en.Nav.favorites, exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: en.Favorites.title }),
  ).toBeVisible();
  const alert = page
    .getByRole('alert')
    .filter({ hasText: en.Favorites.saveError });
  const retry = page.getByRole('button', { name: en.Favorites.retry });
  await expect
    .soft(alert, `GET snapshots: ${JSON.stringify(reads)}`)
    .toBeVisible({ timeout: 3000 });
  await expect(retry).toBeEnabled({ timeout: 3000 });
  await retry.click();

  await expect(page.getByRole('heading', { name: chair.name })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Remove Oak chair from favorites' }),
  ).toBeEnabled();
  await expect(alert).toHaveCount(0);
  expect(putAttempts).toBe(2);
  expect(saved).toBe(true);
  expect(reads.at(-1)).toBe(true);
});

test('shows committed wishlist after token refresh during a delayed DELETE', async ({
  page,
}) => {
  let saved = true;
  let refreshes = 0;
  let cartAdds = 0;
  let deleteAttempts = 0;
  let deleteCommitted = false;
  const reads: string[] = [];
  const pending = deferred();

  await mockApi(page, async (route, path, method, token) => {
    if (path === '/api/auth/refresh') {
      refreshes += 1;
      await route.fulfill({
        json: {
          accessToken: refreshes === 1 ? 'old' : 'new',
          tokenType: 'Bearer',
          user,
        },
      });
      return true;
    }
    if (path === '/api/wishlist' && method === 'GET') {
      reads.push(`${token}:${saved}`);
      await route.fulfill({ json: wishlistPage(saved) });
      return true;
    }
    if (path === '/api/wishlist/chair' && method === 'DELETE') {
      deleteAttempts += 1;
      await pending.promise;
      saved = false;
      deleteCommitted = true;
      // A server can finish a request even if its browser connection was aborted.
      await route.fulfill({ status: 204 }).catch(() => {});
      return true;
    }
    if (path === '/api/cart/items' && method === 'POST') {
      cartAdds += 1;
      await route.fulfill(
        cartAdds === 1
          ? { status: 401, json: { message: 'Expired' } }
          : { json: { productId: chair.id, quantity: 1, product: chair } },
      );
      return true;
    }
    return false;
  });

  await page.goto('/en/favorites');
  const remove = page.getByRole('button', {
    name: 'Remove Oak chair from favorites',
  });
  await expect(remove).toBeEnabled();
  await remove.click();
  await expect.poll(() => deleteAttempts).toBe(1);
  try {
    // As in the independent reproduction, another protected request rotates the
    // token while the wishlist mutation remains pending on the mock server.
    await page
      .getByRole('button', { name: en.Product.addToCart, exact: true })
      .click();
    await expect.poll(() => refreshes).toBe(2);
    await expect.poll(() => cartAdds).toBe(2);
    await expect.soft(remove).toBeDisabled();
  } finally {
    pending.resolve();
  }
  await expect.poll(() => deleteCommitted).toBe(true);

  expect(saved).toBe(false);
  expect(deleteAttempts).toBe(1);
  expect(refreshes).toBe(2);
  await expect(
    page.getByRole('heading', { name: chair.name }),
    `GET snapshots: ${JSON.stringify(reads)}`,
  ).toHaveCount(0, { timeout: 3000 });
  await expect(
    page.getByRole('link', { name: en.Favorites.browseCatalog }),
  ).toBeEnabled();
  await expect(
    page.getByRole('alert').filter({ hasText: en.Favorites.removeError }),
  ).toHaveCount(0);
});
