import { expect, test, type Page } from '@playwright/test';
import { STOREFRONT_THEME_STORAGE_KEY } from '../../src/lib/storefrontTheme';
import en from '../../src/messages/en.json';
import ru from '../../src/messages/ru.json';
import ky from '../../src/messages/ky.json';

type Theme = 'light' | 'dark';

const messagesByLocale = { en, ru, ky };

function opposite(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark';
}

async function setInitialPreference(page: Page, theme: Theme) {
  await page.addInitScript(
    ({ storageKey, initialTheme }) => {
      if (localStorage.getItem(storageKey) === null) {
        localStorage.setItem(storageKey, initialTheme);
      }
    },
    {
      storageKey: STOREFRONT_THEME_STORAGE_KEY,
      initialTheme: theme,
    },
  );
}

async function expectTheme(page: Page, theme: Theme) {
  await expect(page.locator('html')).toHaveAttribute(
    'data-storefront-theme',
    theme,
  );

  await expect(
    page
      .locator(`header button:visible .storefront-theme-icon-${theme}`)
      .first(),
  ).toBeVisible();

  await expect(
    page
      .locator(
        `header button:visible .storefront-theme-icon-${opposite(theme)}`,
      )
      .first(),
  ).toBeHidden();
}

async function mockGuestApi(page: Page) {
  await page.route('**/api/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;

    if (pathname === '/api/auth/refresh') {
      await route.fulfill({
        status: 401,
        json: { message: 'No active session' },
      });
      return;
    }

    if (pathname === '/api/contacts') {
      await route.fulfill({
        json: { contacts: [], socialLinks: [] },
      });
      return;
    }

    throw new Error(`Unexpected API request: ${pathname}`);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`shows the saved ${theme} icon before React loads`, async ({ page }) => {
    await setInitialPreference(page, theme);
    await page.emulateMedia({ colorScheme: opposite(theme) });

    // Inline initialization and CSS still run; React cannot hydrate.
    await page.route(/\/_next\/.*\.js(?:\?.*)?$/, (route) => route.abort());

    await page.goto('/en/about');

    await expectTheme(page, theme);
  });

  test(`uses system ${theme} mode before React loads when no preference is saved`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.route(/\/_next\/.*\.js(?:\?.*)?$/, (route) => route.abort());

    await page.goto('/en/about');

    await expectTheme(page, theme);
    expect(
      await page.evaluate(
        (key) => localStorage.getItem(key),
        STOREFRONT_THEME_STORAGE_KEY,
      ),
    ).toBeNull();
  });
}

test('uses the system theme before React loads when storage is blocked', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    Object.defineProperty(Storage.prototype, 'getItem', {
      value() {
        throw new DOMException('Storage is blocked', 'SecurityError');
      },
    });
  });
  await page.route(/\/_next\/.*\.js(?:\?.*)?$/, (route) => route.abort());

  await page.goto('/en/about');

  await expectTheme(page, 'dark');
});

for (const locale of ['ru', 'ky', 'en'] as const) {
  for (const initialTheme of ['light', 'dark'] as const) {
    test(`toggles and preserves ${initialTheme} mode in ${locale}`, async ({
      page,
    }) => {
      const errors: string[] = [];
      const messages = messagesByLocale[locale];

      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (
          /hydration|hydrated|didn't match|server rendered|Minified React error #(?:418|423|425)/i.test(
            message.text(),
          )
        ) {
          errors.push(message.text());
        }
      });

      await setInitialPreference(page, initialTheme);
      await page.emulateMedia({
        colorScheme: opposite(initialTheme),
      });
      await mockGuestApi(page);

      await page.goto(`/${locale}/about`);

      const header = page.locator('header');
      const login = header.getByRole('link', {
        name: messages.Auth.login,
        exact: true,
      });

      // Guest actions appear after the application has hydrated.
      await expect(login).toBeVisible();
      await expectTheme(page, initialTheme);

      const action =
        initialTheme === 'dark'
          ? messages.Nav.switchToLight
          : messages.Nav.switchToDark;

      const toggle = header.getByRole('button', {
        name: action,
        exact: true,
      });

      await expect(toggle).toHaveAttribute(
        'aria-pressed',
        String(initialTheme === 'dark'),
      );
      await toggle.click();

      const nextTheme = opposite(initialTheme);
      await expectTheme(page, nextTheme);

      expect(
        await page.evaluate(
          (key) => localStorage.getItem(key),
          STOREFRONT_THEME_STORAGE_KEY,
        ),
      ).toBe(nextTheme);

      await page.reload();
      await expect(login).toBeVisible();
      await expectTheme(page, nextTheme);

      const nextAction =
        nextTheme === 'dark'
          ? messages.Nav.switchToLight
          : messages.Nav.switchToDark;

      await expect(
        header.getByRole('button', {
          name: nextAction,
          exact: true,
        }),
      ).toHaveAttribute('aria-pressed', String(nextTheme === 'dark'));

      expect(errors).toEqual([]);
    });
  }
}

test('keeps mobile and desktop theme controls synchronized', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setInitialPreference(page, 'light');
  await mockGuestApi(page);
  await page.goto('/en/about');
  await expect(page.locator('header [aria-busy="true"]')).toHaveCount(0);

  await page
    .getByRole('button', { name: en.Nav.openMenu, exact: true })
    .click();
  await page
    .locator('#mobile-navigation')
    .getByRole('button', { name: en.Nav.switchToDark, exact: true })
    .click();

  await expectTheme(page, 'dark');
  await expect(
    page
      .locator('#mobile-navigation')
      .getByRole('button', { name: en.Nav.switchToLight, exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

  await page.setViewportSize({ width: 1280, height: 900 });
  await expectTheme(page, 'dark');
  await page.reload();
  await expect(
    page
      .locator('header')
      .getByRole('link', { name: en.Auth.login, exact: true }),
  ).toBeVisible();
  await expectTheme(page, 'dark');
});

test('closes the desktop language dropdown when its trigger is hidden at a mobile breakpoint', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockGuestApi(page);
  await page.goto('/en/about');

  const desktopLanguage = page
    .locator('header')
    .getByRole('combobox', { name: en.Nav.language })
    .first();
  const languageList = page.getByRole('listbox', {
    name: en.Nav.language,
  });

  await expect(desktopLanguage).toBeVisible();
  await desktopLanguage.click();
  await expect(languageList).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });

  await expect(desktopLanguage).toBeHidden();
  await expect(languageList).toHaveCount(0);
});

test('shows the selected locale without clipping at 320px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await mockGuestApi(page);
  await page.goto('/en/about');

  await page
    .getByRole('button', { name: en.Nav.openMenu, exact: true })
    .click();

  const mobileLanguage = page
    .locator('#mobile-navigation')
    .getByRole('combobox', { name: en.Nav.language });
  const selectedLocale = mobileLanguage.locator('span').first();

  await expect(mobileLanguage).toBeVisible();
  await expect(selectedLocale).toHaveText(`${en.Nav.language}: EN`);
  await expect(selectedLocale).toBeVisible();

  const bounds = await mobileLanguage.boundingBox();

  expect(bounds).not.toBeNull();
  expect(bounds!.height).toBeGreaterThanOrEqual(44);

  const textIsNotClipped = await selectedLocale.evaluate(
    (element) =>
      element.clientWidth > 0 && element.scrollWidth <= element.clientWidth,
  );

  expect(textIsNotClipped).toBe(true);
});

test('closes the desktop language dropdown on Escape when focus is on the body', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockGuestApi(page);
  await page.goto('/en/about');

  const desktopLanguage = page
    .locator('header')
    .getByRole('combobox', { name: en.Nav.language })
    .first();
  const languageList = page.getByRole('listbox', {
    name: en.Nav.language,
  });

  await page.evaluate(() => {
    document.body.tabIndex = -1;
    document.body.focus();
  });

  await desktopLanguage.dispatchEvent('pointerdown', {
    bubbles: true,
    cancelable: true,
    pointerType: 'mouse',
    button: 0,
    buttons: 1,
  });
  await desktopLanguage.dispatchEvent('click');

  await expect(languageList).toBeVisible();
  expect(
    await page.evaluate(() => document.activeElement === document.body),
  ).toBe(true);

  await page.keyboard.press('Escape');

  await expect(languageList).toHaveCount(0);
});

test('closes the mobile language dropdown before dismissing navigation on Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockGuestApi(page);
  await page.goto('/en/about');

  const menuButton = page.getByRole('button', {
    name: en.Nav.openMenu,
    exact: true,
  });
  const mobileNavigation = page.locator('#mobile-navigation');

  await page.evaluate(() => {
    document.body.tabIndex = -1;
    document.body.focus();
  });

  await menuButton.dispatchEvent('pointerdown', {
    bubbles: true,
    cancelable: true,
    pointerType: 'mouse',
    button: 0,
    buttons: 1,
  });
  await menuButton.dispatchEvent('click');

  const languageTrigger = mobileNavigation.getByRole('combobox', {
    name: en.Nav.language,
  });

  await languageTrigger.dispatchEvent('pointerdown', {
    bubbles: true,
    cancelable: true,
    pointerType: 'mouse',
    button: 0,
    buttons: 1,
  });
  await languageTrigger.dispatchEvent('click');

  const languageList = page.getByRole('listbox', {
    name: en.Nav.language,
  });

  await expect(languageList).toBeVisible();
  expect(
    await page.evaluate(() => document.activeElement === document.body),
  ).toBe(true);

  await page.keyboard.press('Escape');

  await expect(languageList).toHaveCount(0);
  await expect(mobileNavigation).toBeVisible();
  await expect(languageTrigger).toBeFocused();

  await page.keyboard.press('Escape');

  await expect(mobileNavigation).toBeHidden();
});
