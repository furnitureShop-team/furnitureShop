import { chromium, expect, test, type Page } from '@playwright/test';
import en from '../../src/messages/en.json';
import ru from '../../src/messages/ru.json';
import ky from '../../src/messages/ky.json';

const messages = { en, ru, ky };

for (const reducedMotion of [false, true]) {
  test(`hides the empty-search action and ${reducedMotion ? 'disables' : 'plays'} dialog animations`, async ({
    page,
  }) => {
    await mockApi(page);
    await page.emulateMedia({
      reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
    });
    await page.goto('/en/search');
    await page.evaluate(() => {
      document.documentElement.dataset.searchTransitions = '[]';
      document.addEventListener('transitionrun', (event) => {
        if (
          !(event.target instanceof HTMLDialogElement) ||
          event.propertyName !== 'opacity'
        )
          return;
        const transitions = JSON.parse(
          document.documentElement.dataset.searchTransitions!,
        );
        transitions.push({
          closing: event.target.dataset.closing === 'true',
          backdrop: event.pseudoElement === '::backdrop',
          duration:
            Number.parseFloat(
              getComputedStyle(event.target, event.pseudoElement || null)
                .transitionDuration,
            ) * 1000,
        });
        document.documentElement.dataset.searchTransitions =
          JSON.stringify(transitions);
      });
    });
    const trigger = page
      .locator('header')
      .getByRole('button', { name: en.Nav.search, exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('searchbox')).toBeFocused();
    await dialog.getByRole('searchbox').fill('missing');
    await expect(
      dialog.getByText(en.StorefrontSearch.emptyTitle, { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole('link', {
        name: en.StorefrontSearch.allResults,
        exact: true,
      }),
    ).toHaveCount(0);
    await dialog.getByRole('searchbox').fill('chair');
    await expect(
      dialog.getByRole('link', {
        name: en.StorefrontSearch.allResults,
        exact: true,
      }),
    ).toBeVisible();
    await dialog.getByRole('searchbox').fill('missing');
    await expect(
      dialog.getByText(en.StorefrontSearch.emptyTitle, { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole('link', {
        name: en.StorefrontSearch.allResults,
        exact: true,
      }),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
    const transitions = await page.evaluate(() =>
      JSON.parse(document.documentElement.dataset.searchTransitions!),
    );
    if (reducedMotion) expect(transitions).toEqual([]);
    else {
      expect(transitions).toEqual(
        expect.arrayContaining([
          { closing: false, backdrop: false, duration: 50 },
          { closing: false, backdrop: true, duration: 50 },
          { closing: true, backdrop: false, duration: 80 },
          { closing: true, backdrop: true, duration: 80 },
        ]),
      );
    }
  });
}

test.describe('search dialog scrollbar stability', () => {
  for (const longPage of [true, false]) {
    test(`keeps the ${longPage ? 'scrolling' : 'short'} page in place when opening and closing search`, async ({
      baseURL,
    }) => {
      // Headless Chromium normally hides scrollbars, masking the Windows layout shift.
      const browser = await chromium.launch({
        channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL,
        ignoreDefaultArgs: ['--hide-scrollbars'],
      });
      try {
        const page = await browser.newPage({
          baseURL,
          viewport: { width: 1440, height: 1000 },
        });
        await mockApi(page);
        await page.goto('/en/search');
        await page.addStyleTag({
          content: `body { min-height: ${longPage ? 3000 : 0}px; } .storefront { min-height: 0; } footer { display: none; }`,
        });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollHeight > innerHeight,
          ),
        ).toBe(longPage);
        if (longPage)
          await page.evaluate(() =>
            window.scrollTo({ top: 400, behavior: 'instant' }),
          );
        const position = await page.evaluate(() => scrollY);
        const content = page.locator('.sf-search-page h1');
        const before = await content.boundingBox();
        const headerBefore = await page.locator('header').boundingBox();
        const trigger = page
          .locator('header')
          .getByRole('button', { name: en.Nav.search, exact: true });
        for (const closeWithEscape of [true, false]) {
          await trigger.click();
          await expect(page.getByRole('dialog')).toBeVisible();
          const during = await content.boundingBox();
          const headerDuring = await page.locator('header').boundingBox();
          expect(during!.x).toBeCloseTo(before!.x, 1);
          expect(during!.width).toBeCloseTo(before!.width, 1);
          expect(headerDuring!.width).toBeCloseTo(headerBefore!.width, 1);
          expect(await page.evaluate(() => scrollY)).toBe(position);
          expect(await page.evaluate(() => document.body.style.overflow)).toBe(
            'hidden',
          );
          if (closeWithEscape) await page.keyboard.press('Escape');
          else
            await page
              .getByRole('dialog')
              .getByRole('button', {
                name: en.StorefrontSearch.close,
                exact: true,
              })
              .click();
          await expect(page.getByRole('dialog')).toHaveCount(0);
          await expect(trigger).toBeFocused();
          const after = await content.boundingBox();
          expect(after!.x).toBeCloseTo(before!.x, 1);
          expect(after!.width).toBeCloseTo(before!.width, 1);
          expect(await page.evaluate(() => scrollY)).toBe(position);
          expect(await page.evaluate(() => document.body.style.overflow)).toBe(
            '',
          );
        }
        expect(
          await page.evaluate(
            () => getComputedStyle(document.documentElement).scrollbarGutter,
          ),
        ).toBe('stable');
      } finally {
        await browser.close();
      }
    });
  }
});

async function mockApi(page: Page) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/refresh') {
      await route.fulfill({ status: 401, json: { message: 'Guest' } });
    } else if (url.pathname === '/api/products') {
      const search = url.searchParams.get('search') ?? '';
      const pageNumber = Number(url.searchParams.get('page') ?? 1);
      const limit = Number(url.searchParams.get('limit') ?? 12);
      const total = search === 'missing' ? 0 : 13;
      const count = Math.max(
        0,
        Math.min(limit, total - (pageNumber - 1) * limit),
      );
      await route.fulfill({
        json: {
          data: Array.from({ length: count }, (_, index) => ({
            id: `chair-${pageNumber}-${index}`,
            name: `Oak chair ${index + 1}`,
            slug: `oak-chair-${index}`,
            description: null,
            price: '15000',
            oldPrice: null,
            currency: 'KGS',
            stock: 3,
            characteristics: null,
            categoryId: 'chairs',
            images: [],
            isNew: false,
            isSale: false,
            isHit: false,
            category: {
              id: 'chairs',
              name: 'Chairs',
              slug: 'chairs',
              segment: 'COMMON',
            },
          })),
          total,
          page: pageNumber,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      });
    } else {
      await route.fulfill({ json: { contacts: [], socialLinks: [] } });
    }
  });
}

for (const locale of ['ru', 'ky', 'en'] as const) {
  for (const mobile of [false, true]) {
    test(`${locale} search on ${mobile ? 'mobile' : 'desktop'} preserves filters and history`, async ({
      page,
    }, testInfo) => {
      const t = messages[locale];
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.setViewportSize({
        width: mobile ? 390 : 1440,
        height: mobile ? 844 : 1000,
      });
      await page.emulateMedia({ colorScheme: mobile ? 'dark' : 'light' });
      await mockApi(page);
      const requests: URL[] = [];
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/products')
          requests.push(new URL(request.url()));
      });
      await page.goto(
        `/${locale}/search?categorySlug=chairs&sale=false&page=4&limit=12`,
      );
      await expect(page.locator('header [aria-busy="true"]')).toHaveCount(0);
      const trigger = page
        .locator('header')
        .getByRole('button', { name: t.Nav.search, exact: true });
      await trigger.click();
      const dialog = page.getByRole('dialog', {
        name: t.StorefrontSearch.title,
      });
      const input = dialog.getByRole('searchbox');
      await expect(input).toBeFocused();
      await input.fill('c');
      await expect(input).toHaveAttribute('aria-invalid', 'true');
      await expect(dialog.locator('.sf-search-hint')).toHaveText(
        t.StorefrontSearch.tooShort,
      );
      expect(requests).toHaveLength(0);
      await input.fill('chair');
      await expect(dialog.locator('.sf-search-preview-row')).toHaveCount(5);
      expect(requests.at(-1)?.searchParams.get('locale')).toBe(locale);
      expect(requests.at(-1)?.searchParams.get('sale')).toBe('false');
      expect(requests.at(-1)?.searchParams.get('page')).toBe('1');
      await expect(dialog.locator('mark').first()).toHaveText('chair');
      const box = await dialog.boundingBox();
      const availableWidth = await page.evaluate(
        () => document.documentElement.getBoundingClientRect().width,
      );
      expect(box?.width).toBeCloseTo(mobile ? availableWidth : 760, 0);
      if (mobile) expect(box!.y + box!.height).toBeCloseTo(844, 0);
      const allResults = dialog.getByRole('link', {
        name: t.StorefrontSearch.allResults,
        exact: true,
      });
      const actionBox = await allResults.boundingBox();
      expect(actionBox!.y + actionBox!.height).toBeLessThanOrEqual(
        mobile ? 844 : 1000,
      );
      await page.screenshot({ path: testInfo.outputPath('search-dialog.png') });
      // Native dialog keeps keyboard focus within the modal.
      await page.keyboard.press('Shift+Tab');
      expect(
        await dialog.evaluate((element) =>
          element.contains(document.activeElement),
        ),
      ).toBe(true);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.getByRole('dialog').getByRole('searchbox').fill('chair');
      if (mobile) {
        await page
          .getByRole('dialog')
          .getByRole('link', {
            name: t.StorefrontSearch.allResults,
            exact: true,
          })
          .click();
      } else {
        await page.getByRole('dialog').getByRole('searchbox').press('Enter');
      }
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === `/${locale}/search` &&
          url.searchParams.get('q') === 'chair' &&
          url.searchParams.get('page') === '1',
      );
      let url = new URL(page.url());
      expect(url.searchParams.get('q')).toBe('chair');
      expect(url.searchParams.get('page')).toBe('1');
      expect(url.searchParams.get('categorySlug')).toBe('chairs');
      expect(url.searchParams.get('sale')).toBe('false');
      const results = page.locator(
        '.sf-search-page [data-search-state="success"]',
      );
      await expect(results.locator('mark')).toHaveCount(12);
      await page.screenshot({
        path: testInfo.outputPath('search-results.png'),
        fullPage: true,
      });
      const pagination = page.getByRole('navigation', {
        name: t.StorefrontSearch.pagination,
      });
      await pagination
        .getByRole('link', {
          name: t.StorefrontSearch.page.replace('{page}', '2'),
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/page=2/);
      await expect(results.locator('mark')).toHaveCount(1);
      await page.goBack();
      await expect(page).toHaveURL(/page=1/);
      await expect(results.locator('mark')).toHaveCount(12);
      await page.goForward();
      await expect(page).toHaveURL(/page=2/);
      await page.reload();
      await expect(
        page.locator('.sf-search-page').getByRole('searchbox'),
      ).toHaveValue('chair');
      await expect(results.locator('mark')).toHaveCount(1);
      if (mobile)
        await page
          .getByRole('button', { name: t.Nav.openMenu, exact: true })
          .click();
      await page
        .getByRole('combobox', { name: t.Nav.language, exact: true })
        .filter({ visible: true })
        .click();

      await page
        .getByRole('option', {
          name: locale === 'en' ? 'RU' : 'EN',
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(
        new RegExp(`/${locale === 'en' ? 'ru' : 'en'}/search\\?`),
      );
      url = new URL(page.url());
      expect(url.searchParams.get('q')).toBe('chair');
      expect(url.searchParams.get('page')).toBe('2');
      const nextMessages = messages[locale === 'en' ? 'ru' : 'en'];
      await page
        .locator('.sf-search-page form')
        .getByRole('button', {
          name: nextMessages.StorefrontSearch.clear,
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/catalog\?/);
      url = new URL(page.url());
      expect(url.searchParams.has('q')).toBe(false);
      expect(url.searchParams.has('search')).toBe(false);
      expect(url.searchParams.get('page')).toBe('1');
      expect(url.searchParams.get('sale')).toBe('false');
      expect(errors).toEqual([]);
    });
  }
}

for (const status of [400, 429, 500, 0]) {
  test(`distinguishes ${status || 'network'} errors from empty results and can retry`, async ({
    page,
  }) => {
    await mockApi(page);
    let fail = true;
    await page.route('**/api/products?**', async (route) => {
      if (!fail) return route.fallback();
      if (!status) await route.abort('failed');
      else
        await route.fulfill({
          status,
          headers: { 'Retry-After': '1' },
          json: { message: 'Failure' },
        });
    });
    await page.goto('/en/search?q=chair');
    const alert = page.locator('.sf-search-page').getByRole('alert');
    const kind =
      status === 400
        ? 'validation'
        : status === 429
          ? 'rateLimit'
          : status === 0
            ? 'network'
            : 'server';
    await expect(alert).toContainText(en.StorefrontSearch[kind]);
    await expect(
      page.getByText(en.StorefrontSearch.emptyTitle, { exact: true }),
    ).toHaveCount(0);
    fail = false;
    await alert
      .getByRole('button', { name: en.StorefrontSearch.retry, exact: true })
      .click();
    await expect(
      page.locator('.sf-search-page [data-search-state="success"]'),
    ).toBeVisible();
  });
}

test('supports old catalog search links, empty results and out-of-range pages', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(
    '/en/catalog?search=missing&categorySlug=chairs&sale=false&page=1',
  );
  await expect(page).toHaveURL(/\/en\/search\?/);
  expect(new URL(page.url()).searchParams.get('q')).toBe('missing');
  expect(new URL(page.url()).searchParams.get('sale')).toBe('false');
  await expect(
    page.getByText(en.StorefrontSearch.emptyTitle, { exact: true }),
  ).toBeVisible();
  await page.goto('/en/search?q=chair&page=99');
  await expect(
    page.getByText(en.StorefrontSearch.outOfRange, { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('link', { name: en.StorefrontSearch.firstPage, exact: true })
    .click();
  await expect(
    page.locator('.sf-search-page [data-search-state="success"]'),
  ).toBeVisible();
});
