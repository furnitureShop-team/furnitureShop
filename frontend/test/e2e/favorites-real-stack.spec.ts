import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import en from '../../src/messages/en.json';

// Point the suite at an isolated Next.js/NestJS/PostgreSQL stack and supply
// three active catalog products named Review delayed/uncertain/storage chair.
const origin = process.env.TASK212_REAL_STACK_URL;
const products = process.env.TASK212_REAL_STACK_PRODUCTS?.split(',') ?? [];
const storageKey = 'furniture_favorites';
const password = 'task212-fixture-password';

test.skip(
  !origin || products.length !== 3,
  'Requires the isolated real-stack fixtures',
);

async function prepare(context: BrowserContext, productId: string) {
  const username = `wishlist-${crypto.randomUUID()}`;
  const result = await context.request.post('/api/auth/register', {
    data: { username, email: `${username}@example.test`, password },
  });
  expect(result.ok()).toBe(true);
  const { accessToken } = await result.json();
  await context.clearCookies();
  await context.addInitScript(
    ({ productId, storageKey }) => {
      if (localStorage.getItem('wishlist-test-seeded')) return;
      localStorage.setItem(
        storageKey,
        JSON.stringify({ state: { productIds: [productId] }, version: 1 }),
      );
      localStorage.setItem('wishlist-test-seeded', 'true');
    },
    { productId, storageKey },
  );
  return { username, accessToken: accessToken as string };
}

async function signIn(page: Page, username: string) {
  await page.goto('/en/login?returnTo=/en/favorites');
  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/en\/favorites$/);
}

const deleteButton = (page: Page, name: string) =>
  page.getByRole('button', {
    name: en.Favorites.removeNamed.replace('{name}', name),
  });

async function expectSaved(
  context: BrowserContext,
  accessToken: string,
  id: string,
  saved: boolean,
) {
  const request = await context.request.get('/api/wishlist?limit=100', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  expect(request.ok()).toBe(true);
  const { data } = await request.json();
  expect(data.some((product: { id: string }) => product.id === id)).toBe(saved);
}

test('serializes a delayed same-account merge across tabs before deleting', async ({
  context,
  page,
}) => {
  const [id] = products;
  const name = 'Review delayed chair';
  const { username, accessToken } = await prepare(context, id);
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  await page.route('**/api/wishlist/merge', async (route) => {
    started.resolve();
    await release.promise;
    await route.continue();
  });
  try {
    await signIn(page, username);
    await started.promise;
    const second = await context.newPage();
    await second.goto('/en/favorites');
    await expect
      .poll(() =>
        second.evaluate(async () =>
          (await navigator.locks.query()).pending?.some(
            (lock) => lock.name === 'furniture_favorites',
          ),
        ),
      )
      .toBe(true);
    await expect(deleteButton(second, name)).toHaveCount(0);
    release.resolve();

    const removed = second.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' && response.url().includes(id),
    );
    await deleteButton(second, name).click();
    expect((await removed).ok()).toBe(true);
    await expectSaved(context, accessToken, id, false);
    await page.reload();
    await expect(page.getByText(en.Favorites.empty)).toBeVisible();
    await expectSaved(context, accessToken, id, false);
  } finally {
    release.resolve();
  }
});

test('fences a merge that might reach the API after its browser request aborted', async ({
  context,
  page,
}) => {
  const [, id] = products;
  const name = 'Review uncertain chair';
  const { username, accessToken } = await prepare(context, id);
  // A shorter valid deadline keeps the real server-clock regression quick.
  await page.clock.setFixedTime(new Date(Date.now() - 5_000));
  const intercepted = Promise.withResolvers<{
    productIds: string[];
    deadline: number;
  }>();
  await page.route('**/api/wishlist/merge', async (route) => {
    intercepted.resolve(route.request().postDataJSON());
    await route.abort();
  });
  await signIn(page, username);
  const delayed = await intercepted.promise;
  await expect(
    page.getByText(en.Favorites.mergeError, { exact: true }),
  ).toBeVisible();
  const second = await context.newPage();
  await second.goto('/en/favorites');
  await expect(deleteButton(second, name)).toBeEnabled();
  // The second tab may have merged successfully, but the older attempt is
  // still uncertain. Retry the explicit delete once its server fence passes.
  const fenced = second.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' && response.url().includes(id),
  );
  await deleteButton(second, name).click();
  expect((await fenced).status()).toBe(409);
  await expect(
    second.getByText(en.Favorites.removeError, { exact: true }),
  ).toBeVisible();
  await expectSaved(context, accessToken, id, true);
  await expect
    .poll(() => Date.now(), { timeout: 18_000 })
    .toBeGreaterThan(delayed.deadline);
  await second.getByRole('button', { name: en.Favorites.retry }).click();
  await expect(second.getByText(en.Favorites.empty)).toBeVisible();
  const replay = await context.request.post('/api/wishlist/merge', {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: delayed,
  });
  expect(replay.status()).toBe(409);
  await expectSaved(context, accessToken, id, false);
});

test('can delete after correcting a fast clock whose merge deadline was rejected', async ({
  context,
  page,
}) => {
  const [id] = products;
  const { username, accessToken } = await prepare(context, id);
  const existing = await context.request.put(`/api/wishlist/${id}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  expect(existing.ok()).toBe(true);
  await page.clock.setFixedTime(new Date(Date.now() + 3_600_000));
  const rejectedMerge = page.waitForResponse((response) =>
    response.url().endsWith('/api/wishlist/merge'),
  );
  await signIn(page, username);
  expect((await rejectedMerge).status()).toBe(409);
  await expect(
    page.getByText(en.Favorites.mergeError, { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).state.mergeDeadlines,
      storageKey,
    ),
  ).toBeUndefined();

  await page.clock.setFixedTime(new Date());
  await page.reload();
  const deletion = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' && response.url().includes(id),
  );
  await deleteButton(page, 'Review delayed chair').click();
  const response = await deletion;
  expect(new URL(response.url()).searchParams.has('mergeDeadline')).toBe(false);
  expect(response.ok()).toBe(true);
  await expectSaved(context, accessToken, id, false);
});

test('blocks deletion when cleanup cannot persist and recovers without replay on reload', async ({
  context,
  page,
}) => {
  const [, , id] = products;
  const name = 'Review storage chair';
  const { username, accessToken } = await prepare(context, id);
  await page.clock.setFixedTime(new Date(Date.now() - 12_000));
  const started = Promise.withResolvers<number>();
  const release = Promise.withResolvers<void>();
  await page.route('**/api/wishlist/merge', async (route) => {
    started.resolve(route.request().postDataJSON().deadline);
    await release.promise;
    await route.continue();
  });
  try {
    await signIn(page, username);
    const deadline = await started.promise;
    await page.evaluate((key) => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key)
          throw new DOMException('Test write failed', 'QuotaExceededError');
        setItem.call(this, name, value);
      };
      window.addEventListener(
        'restore-wishlist-storage',
        () => {
          Storage.prototype.setItem = setItem;
        },
        { once: true },
      );
    }, storageKey);
    release.resolve();
    await expect(
      page.getByText(en.Favorites.mergeError, { exact: true }),
    ).toBeVisible();
    await deleteButton(page, name).click();
    await expect(
      page.getByText(en.Favorites.removeError, { exact: true }),
    ).toBeVisible();
    await expectSaved(context, accessToken, id, true);
    await page.evaluate(() =>
      window.dispatchEvent(new Event('restore-wishlist-storage')),
    );
    await expect
      .poll(() => Date.now(), { timeout: 15_000 })
      .toBeGreaterThan(deadline);
    await page.getByRole('button', { name: en.Favorites.retry }).click();
    await expect(page.getByText(en.Favorites.empty)).toBeVisible();
    await page.reload();
    await expect(page.getByText(en.Favorites.empty)).toBeVisible();
    await expectSaved(context, accessToken, id, false);
  } finally {
    release.resolve();
  }
});
