import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from '@playwright/test';
import en from '../../src/messages/en.json';
import ky from '../../src/messages/ky.json';
import ru from '../../src/messages/ru.json';

const translations = { en, ky, ru };
const scenarios = [
  { locale: 'en', width: 320, theme: 'light' },
  { locale: 'ky', width: 320, theme: 'dark' },
  { locale: 'ru', width: 1440, theme: 'light' },
  { locale: 'en', width: 1440, theme: 'dark' },
] as const;

for (const { locale, width, theme } of scenarios.slice(0, 3)) {
  test(`authenticated favorites merge, persist and isolate accounts in ${locale} at ${width}px in ${theme} mode`, async ({
    page,
  }) => {
    const copy = translations[locale];
    const guest = product(
      '123e4567-e89b-42d3-a456-000000000001',
      2,
      {
        en: 'Guest chair',
        ky: 'Конок отургучу',
        ru: 'Гостевой стул',
      }[locale],
    );
    const second = product(
      '123e4567-e89b-42d3-a456-000000000002',
      2,
      {
        en: 'Second chair',
        ky: 'Экинчи отургуч',
        ru: 'Второй стул',
      }[locale],
    );
    const bOnly = product(
      '123e4567-e89b-42d3-a456-000000000003',
      2,
      {
        en: 'Private chair',
        ky: 'Жеке отургуч',
        ru: 'Личный стул',
      }[locale],
    );
    const catalog = new Map(
      [guest, second, bOnly].map((item) => [item.id, item]),
    );
    const saved = {
      alice: new Set<string>(),
      bob: new Set([bOnly.id]),
    };
    type Account = keyof typeof saved;
    let active: Account | undefined;
    const writes: string[] = [];

    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const bearer = request.headers().authorization;
      const account =
        bearer === 'Bearer alice-token'
          ? 'alice'
          : bearer === 'Bearer bob-token'
            ? 'bob'
            : undefined;

      switch (url.pathname) {
        case '/api/auth/refresh':
          return route.fulfill(
            active
              ? { json: { accessToken: `${active}-token` } }
              : { status: 401, json: {} },
          );
        case '/api/auth/me':
          if (!account) throw new Error('Identity lookup missing a bearer');
          return route.fulfill({
            json: { id: account, username: account, role: 'USER' },
          });
        case '/api/auth/login': {
          const username = request.postDataJSON().username;
          if (username !== 'alice' && username !== 'bob')
            throw new Error('Unexpected test account');
          active = username;
          return route.fulfill({
            json: {
              user: { id: username, username, role: 'USER' },
              accessToken: `${username}-token`,
            },
          });
        }
        case '/api/auth/logout':
          active = undefined;
          return route.fulfill({ json: { success: true } });
        case '/api/contacts':
          return route.fulfill({ json: { contacts: [], socialLinks: [] } });
        case '/api/cart':
          return route.fulfill({ json: { items: [] } });
        case '/api/products':
          return route.fulfill({
            json: {
              data: [guest, second],
              total: 2,
              page: 1,
              limit: 12,
              totalPages: 1,
            },
          });
        case '/api/wishlist':
          if (!account) throw new Error('Wishlist load missing a bearer');
          expect(url.searchParams.get('locale')).toBe(locale);
          return route.fulfill({
            json: {
              data: [...saved[account]].map((id) => catalog.get(id)),
              total: saved[account].size,
              page: 1,
              limit: 25,
              totalPages: saved[account].size ? 1 : 0,
            },
          });
        case '/api/wishlist/merge': {
          if (!account) throw new Error('Wishlist merge missing a bearer');
          const { productIds } = request.postDataJSON() as {
            productIds: string[];
          };
          let added = 0;
          for (const id of productIds) {
            if (catalog.has(id) && !saved[account].has(id)) {
              added++;
              saved[account].add(id);
            }
          }
          writes.push(`${account} merge`);
          return route.fulfill({ json: { added } });
        }
        default: {
          if (!url.pathname.startsWith('/api/wishlist/') || !account) {
            throw new Error(`Unexpected browser API request: ${url.pathname}`);
          }
          const id = url.pathname.split('/').at(-1)!;
          writes.push(`${account} ${method} ${id}`);
          if (method === 'PUT') {
            saved[account].add(id);
            return route.fulfill({ json: { productId: id } });
          }
          if (method !== 'DELETE')
            throw new Error(`Unexpected wishlist method: ${method}`);
          saved[account].delete(id);
          return route.fulfill({ json: { success: true } });
        }
      }
    });

    async function signIn(username: Account) {
      await page.goto(`/${locale}/login?returnTo=/${locale}/favorites`);
      await page.locator('input[autocomplete="username"]').fill(username);
      await page
        .locator('input[autocomplete="current-password"]')
        .fill('test-password');
      await page.locator('form button[type="submit"]').click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/favorites$`));
    }

    const search = `/${locale}/search?q=chair`;
    await page.goto(search);
    await page
      .getByRole('button', {
        name: copy.Favorites.toggle.replace('{name}', guest.name),
        exact: true,
      })
      .click();
    await signIn('alice');
    await expect(page.getByRole('heading', { name: guest.name })).toBeVisible();
    await expect(
      page.getByRole('link', { name: `${copy.Nav.favorites}: 1`, exact: true }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem('furniture_favorites') ?? '{}')
              .state?.productIds,
        ),
      )
      .toEqual([]);
    await expect(page.locator('html')).toHaveAttribute(
      'data-storefront-theme',
      theme,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);

    await page.goto(search);
    const add = page.getByRole('button', {
      name: copy.Favorites.toggle.replace('{name}', second.name),
      exact: true,
    });
    await add.click();
    await expect(add).toHaveAttribute('aria-pressed', 'true');
    await page.goto(`/${locale}/favorites`);
    await expect(
      page.getByRole('heading', { name: second.name }),
    ).toBeVisible();
    await page
      .getByRole('button', {
        name: copy.Favorites.removeNamed.replace('{name}', second.name),
      })
      .click();
    await expect(page.getByRole('heading', { name: second.name })).toHaveCount(
      0,
    );
    await page.reload();
    await expect(page.getByRole('heading', { name: guest.name })).toBeVisible();

    const header = page.getByRole('banner');
    if (width === 320)
      await header.getByRole('button', { name: copy.Nav.openMenu }).click();
    await header.getByRole('button', { name: copy.Auth.logout }).click();
    await expect(
      page.getByText(copy.Favorites.empty, { exact: true }),
    ).toBeVisible();
    await signIn('bob');
    await expect(page.getByRole('heading', { name: bOnly.name })).toBeVisible();
    await expect(page.getByRole('heading', { name: guest.name })).toHaveCount(
      0,
    );
    expect(writes).toEqual([
      'alice merge',
      `alice PUT ${second.id}`,
      `alice DELETE ${second.id}`,
    ]);
  });
}

for (const { locale, width, theme } of scenarios) {
  test(`guest favorites work in ${locale} at ${width}px in ${theme} mode`, async ({
    page,
  }) => {
    const copy = translations[locale];
    const name = { en: 'Oak chair', ky: 'Эмен отургуч', ru: 'Дубовый стул' }[
      locale
    ];
    const product = {
      id: 'oak-chair',
      name,
      slug: 'oak-chair',
      price: '1000',
      currency: 'KGS',
      stock: 1,
      images: ['/baha_logo_dark.png'],
      category: { name: 'Chairs' },
    };
    const errors: string[] = [];
    const detailLocales: Array<string | null> = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (
        message.type() === 'error' &&
        /hydrat|Minified React error/i.test(message.text())
      ) {
        errors.push(message.text());
      }
    });
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      switch (url.pathname) {
        case '/api/auth/refresh':
          await route.fulfill({ status: 401, json: {} });
          break;
        case '/api/contacts':
          await route.fulfill({ json: { contacts: [], socialLinks: [] } });
          break;
        case '/api/products':
          await route.fulfill({
            json: {
              data: [product],
              total: 1,
              page: 1,
              limit: Number(url.searchParams.get('limit') ?? 12),
              totalPages: 1,
            },
          });
          break;
        case '/api/products/oak-chair':
          detailLocales.push(url.searchParams.get('locale'));
          await route.fulfill({ json: product });
          break;
        default:
          throw new Error(`Unexpected browser API request: ${url.pathname}`);
      }
    });

    const searchUrl = `/${locale}/search?q=chair`;
    await page.goto(searchUrl);
    const header = page.getByRole('banner');
    const heart = page.getByRole('button', {
      name: copy.Favorites.toggle.replace('{name}', name),
      exact: true,
    });
    await expect(heart).toBeEnabled();
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(
      searchUrl,
    );

    const favorites = header.getByRole('link', {
      name: `${copy.Nav.favorites}: 1`,
      exact: true,
    });
    await expect(favorites).toHaveCount(1);
    const menu = header.getByRole('button', { name: copy.Nav.openMenu });
    if (width === 320) {
      await menu.click();
      await expect(favorites).toHaveCount(1);
    }
    await favorites.click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/favorites$`));
    if (width === 320)
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(
      page.getByRole('heading', { level: 1, name: copy.Favorites.title }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute(
      'data-storefront-theme',
      theme,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);

    await page.reload();
    await expect(favorites).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    await page.getByRole('button', { name: copy.Product.addToCart }).click();
    await expect(
      page.getByText(copy.Favorites.addedToCart, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: copy.Product.outOfStock }),
    ).toBeDisabled();
    await expect(
      header.getByRole('link', { name: `${copy.Nav.cart}: 1`, exact: true }),
    ).toBeVisible();
    await expect(favorites).toBeVisible();

    await page
      .getByRole('button', {
        name: copy.Favorites.removeNamed.replace('{name}', name),
      })
      .click();
    await expect(page.getByText(copy.Favorites.empty)).toBeVisible();
    await page.reload();
    await expect(page.getByText(copy.Favorites.empty)).toBeVisible();
    await expect(
      header.getByRole('link', { name: copy.Nav.favorites, exact: true }),
    ).toBeVisible();
    expect(detailLocales).toEqual([locale, locale, locale]);
    expect(errors).toEqual([]);
  });
}

function product(id: string, stock = 2, name = id) {
  return {
    id,
    name,
    slug: id,
    price: '1000',
    currency: 'KGS',
    stock,
    images: ['/baha_logo_dark.png'],
    category: { name: 'Chairs' },
  };
}

async function mockProducts(
  page: Page,
  lookup: (route: Route, id: string) => Promise<void>,
  searchIds: string[] = [],
) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/api/auth/refresh':
        return route.fulfill({ status: 401, json: {} });
      case '/api/contacts':
        return route.fulfill({ json: { contacts: [], socialLinks: [] } });
      case '/api/products':
        return route.fulfill({
          json: {
            data: searchIds.map((id) => product(id)),
            total: searchIds.length,
            page: 1,
            limit: Number(url.searchParams.get('limit') ?? 12),
            totalPages: 1,
          },
        });
      default:
        if (url.pathname.startsWith('/api/products/')) {
          return lookup(route, url.pathname.slice('/api/products/'.length));
        }
        throw new Error(`Unexpected browser API request: ${url.pathname}`);
    }
  });
}

async function seedFavorites(page: Page, productIds: string[]) {
  await page.addInitScript((ids) => {
    if (sessionStorage.getItem('favorites-fixture')) return;
    localStorage.setItem(
      'furniture_favorites',
      JSON.stringify({ state: { productIds: ids }, version: 1 }),
    );
    sessionStorage.setItem('favorites-fixture', 'true');
  }, productIds);
}

const searchPath = '/en/search?q=chair';
const favoritesPath = '/en/favorites';
const openFavorites = (page: Page) => page.goto(favoritesPath);
const heartFor = (page: Page, id: string) =>
  page.getByRole('button', { name: `Favorite ${id}`, exact: true });
const removeFor = (page: Page, name: string) =>
  page.getByRole('button', {
    name: `Remove ${name} from favorites`,
    exact: true,
  });

test('preserves sequential and near-concurrent edits in two tabs and after reload', async ({
  page: first,
  context,
}) => {
  const second = await context.newPage();
  const searchIds = ['oak', 'pine', 'birch', 'ash'];
  for (const page of [first, second]) {
    await mockProducts(
      page,
      (route, id) => route.fulfill({ json: product(id) }),
      searchIds,
    );
    await page.goto(searchPath);
    await expect(heartFor(page, 'oak')).toBeEnabled();
  }

  await heartFor(first, 'oak').click();
  await expect(heartFor(second, 'oak')).toHaveAttribute('aria-pressed', 'true');
  await heartFor(second, 'pine').click();
  await expect(heartFor(first, 'pine')).toHaveAttribute('aria-pressed', 'true');

  await Promise.all([openFavorites(first), openFavorites(second)]);
  await expect(removeFor(first, 'oak')).toBeEnabled();
  await expect(removeFor(second, 'pine')).toBeEnabled();
  await removeFor(first, 'oak').click();
  await removeFor(second, 'pine').click();
  for (const page of [first, second]) {
    await expect(page.getByText(en.Favorites.empty)).toBeVisible();
    await page.reload();
    await expect(page.getByText(en.Favorites.empty)).toBeVisible();
    await page.goto(searchPath);
  }

  const releaseLock = await first.evaluateHandle(() => {
    const { promise, resolve } = Promise.withResolvers<void>();
    void navigator.locks.request('furniture_favorites', () => promise);
    return resolve;
  });
  await expect
    .poll(() =>
      first.evaluate(async () =>
        (await navigator.locks.query()).held?.some(
          (lock) => lock.name === 'furniture_favorites',
        ),
      ),
    )
    .toBe(true);
  try {
    await Promise.all([
      heartFor(first, 'birch').click(),
      heartFor(second, 'ash').click(),
    ]);
    await expect
      .poll(() =>
        first.evaluate(
          async () =>
            (await navigator.locks.query()).pending?.filter(
              (lock) => lock.name === 'furniture_favorites',
            ).length,
        ),
      )
      .toBe(2);
  } finally {
    await releaseLock.evaluate((release) => release());
    await releaseLock.dispose();
  }
  for (const page of [first, second]) {
    await expect(heartFor(page, 'birch')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(heartFor(page, 'ash')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(heartFor(page, 'birch')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(heartFor(page, 'ash')).toHaveAttribute('aria-pressed', 'true');
  }

  await Promise.all([openFavorites(first), openFavorites(second)]);
  await Promise.all([
    removeFor(first, 'birch').click(),
    removeFor(second, 'ash').click(),
  ]);
  for (const page of [first, second]) {
    await expect(page.getByText(en.Favorites.empty)).toBeVisible();
    await page.reload();
    await expect(page.getByText(en.Favorites.empty)).toBeVisible();
  }
});

test('honors Retry-After and refetches only the one failed product out of 61', async ({
  page,
}) => {
  const ids = Array.from({ length: 61 }, (_, index) => `product-${index + 1}`);
  const requests: string[] = [];
  let quota = 60;
  let limitedId: string | undefined;
  let completeRetry!: () => void;
  const retryResponse = new Promise<void>((resolve) => {
    completeRetry = resolve;
  });
  await seedFavorites(page, ids);
  await mockProducts(page, async (route, id) => {
    requests.push(id);
    if (quota-- <= 0) {
      limitedId = id;
      return route.fulfill({
        status: 429,
        headers: { 'Retry-After': '2' },
        json: {},
      });
    }
    if (limitedId === id) await retryResponse;
    return route.fulfill({ json: product(id) });
  });

  await openFavorites(page);
  const retry = page.getByRole('button', { name: en.Favorites.retry });
  await expect(page.getByText(en.Favorites.rateLimited)).toBeVisible();
  await expect(retry).toBeDisabled();
  const headings = page.getByRole('main').getByRole('heading', { level: 2 });
  await expect(headings).toHaveCount(60);
  expect(requests).toHaveLength(61);
  quota = 60;
  await expect(retry).toBeEnabled();
  expect(requests).toHaveLength(61);
  await retry.click();
  await expect.poll(() => requests.length).toBe(62);
  try {
    expect(requests[61]).toBe(limitedId);
    await expect(headings).toHaveCount(60);
    const readyId = ids.find((id) => id !== limitedId)!;
    await expect(removeFor(page, readyId)).toBeEnabled();
    const readyRow = page
      .getByRole('listitem')
      .filter({ has: removeFor(page, readyId) });
    await expect(
      readyRow.getByRole('button', { name: en.Product.addToCart }),
    ).toBeEnabled();
  } finally {
    completeRetry();
  }
  await expect(headings).toHaveCount(61);
  expect(requests).toHaveLength(62);
});

for (const width of [320, 360]) {
  test(`wraps a 95-character name and keeps both actions visible at ${width}px`, async ({
    page,
  }) => {
    const name = 'FurnitureCollection'.repeat(5);
    await page.setViewportSize({ width, height: 900 });
    await seedFavorites(page, ['long-name']);
    await mockProducts(page, (route, id) =>
      route.fulfill({ json: product(id, 2, name) }),
    );
    await openFavorites(page);
    const heading = page.getByRole('heading', { name, exact: true });
    await expect(heading).toBeVisible();
    const row = page.getByRole('listitem').filter({ has: heading });
    const remove = removeFor(page, name);
    const add = row.getByRole('button', { name: en.Product.addToCart });
    for (const control of [row, remove, add]) {
      await expect(control).toBeVisible();
      await expect(control).toBeInViewport({ ratio: 1 });
      const box = (await control.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await expect(remove).toBeEnabled();
    await expect(add).toBeEnabled();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}

async function tabTo(page: Page, control: Locator) {
  for (let index = 0; index < 50; index++) {
    if (await control.evaluate((element) => document.activeElement === element))
      return;
    await page.keyboard.press('Tab');
  }
  await expect(control).toBeFocused();
}

test('keeps loaded rows and moves keyboard focus after removing first, middle and last favorites', async ({
  page,
}) => {
  const ids = ['oak', 'pine', 'birch', 'ash', 'elm'];
  const requests: string[] = [];
  await seedFavorites(page, ids);
  await mockProducts(page, (route, id) => {
    requests.push(id);
    return route.fulfill({ json: product(id) });
  });
  await openFavorites(page);
  await expect(
    page.getByRole('main').getByRole('heading', { level: 2 }),
  ).toHaveCount(5);

  for (const [removed, next] of [
    ['oak', 'pine'],
    ['birch', 'ash'],
    ['elm', 'ash'],
    ['ash', 'pine'],
    ['pine', null],
  ] as const) {
    await tabTo(page, removeFor(page, removed));
    await page.keyboard.press('Enter');
    if (next) {
      await expect(removeFor(page, next)).toBeFocused();
      await expect(
        page.getByRole('heading', { name: next, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(en.Favorites.loading, { exact: true }),
      ).toHaveCount(0);
    } else {
      await expect(
        page.getByRole('link', { name: en.Favorites.browseCatalog }),
      ).toBeFocused();
    }
  }
  expect(requests.toSorted()).toEqual(ids.toSorted());
});

test('refreshes one restocked favorite in place and checks stock again on add', async ({
  page,
}) => {
  let oakStock = 0;
  const requests: string[] = [];
  await seedFavorites(page, ['oak', 'pine']);
  await mockProducts(page, (route, id) => {
    requests.push(id);
    return route.fulfill({ json: product(id, id === 'oak' ? oakStock : 2) });
  });
  await openFavorites(page);
  const oak = page
    .getByRole('listitem')
    .filter({ has: removeFor(page, 'oak') });
  await expect(
    oak.getByRole('button', { name: en.Product.outOfStock }),
  ).toBeDisabled();
  await expect(removeFor(page, 'pine')).toBeVisible();
  const navigationCount = await page.evaluate(() => performance.timeOrigin);
  oakStock = 2;
  await oak
    .getByRole('button', { name: en.Favorites.refreshAvailability })
    .click();
  const add = oak.getByRole('button', { name: en.Product.addToCart });
  await expect(add).toBeEnabled();
  expect(requests.filter((id) => id === 'oak')).toHaveLength(2);
  await add.click();
  await expect(
    oak.getByText(en.Favorites.addedToCart, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Cart: 1', exact: true }),
  ).toBeVisible();
  expect(requests.filter((id) => id === 'oak')).toHaveLength(3);
  expect(requests.filter((id) => id === 'pine')).toHaveLength(1);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(
    navigationCount,
  );
});

test('a timed-out lookup frees its worker and can be retried in place', async ({
  page,
}) => {
  const ids = ['oak', 'pine', 'birch', 'ash', 'elm'];
  const requests: string[] = [];
  const releaseStalled = Promise.withResolvers<void>();
  await seedFavorites(page, ids);
  await mockProducts(page, async (route, id) => {
    const firstAttempt = !requests.includes(id);
    requests.push(id);
    if (id !== 'elm' && firstAttempt) {
      await releaseStalled.promise;
      await route.abort().catch(() => {});
      return;
    }
    return route.fulfill({ json: product(id) });
  });

  try {
    await openFavorites(page);
    await expect.poll(() => requests.length).toBe(4);
    expect(requests).not.toContain('elm');
    await expect(
      page.getByRole('heading', { name: 'elm', exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(en.Favorites.productLoadError, { exact: true }),
    ).toHaveCount(4);
    await page
      .getByRole('button', { name: en.Favorites.retry, exact: true })
      .click();
    await expect(
      page.getByRole('main').getByRole('heading', { level: 2 }),
    ).toHaveCount(5);
    expect(requests.filter((id) => id === 'elm')).toHaveLength(1);
    expect(requests).toHaveLength(9);
  } finally {
    releaseStalled.resolve();
  }
});
