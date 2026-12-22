import { expect, test, type Page } from '@playwright/test';
import en from '../../src/messages/en.json';
import ru from '../../src/messages/ru.json';
import ky from '../../src/messages/ky.json';

const messagesByLocale = { ru, ky, en };

for (const locale of ['ru', 'ky', 'en'] as const) {
  for (const role of ['ADMIN', 'MANAGER', 'WAREHOUSE'] as const) {
    for (const mobile of [false, true]) {
      test(`preserves ${role} session and ${locale} during store round-trip, mobile=${mobile}`, async ({
        page,
        context,
        baseURL,
      }) => {
        const messages = messagesByLocale[locale];
        const user = {
          id: 'task-208-staff',
          username: 'task-208-staff',
          email: 'staff-208@example.test',
          displayName: 'Task 208 staff',
          role,
          userType: 'INDIVIDUAL',
        };
        let refreshes = 0;
        let sessionReads = 0;
        let logouts = 0;
        let documentRequests = 0;
        const unexpectedRequests: string[] = [];
        const pageErrors: string[] = [];
        const protectedHeaders: (string | undefined)[] = [];

        await page.setViewportSize(
          mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        );
        // Navigation does not depend on the external homepage image host.
        await page.route('**/_next/image**', (route) =>
          route.fulfill({
            path: 'public/baha_logo_dark.png',
            contentType: 'image/png',
          }),
        );
        await context.addCookies([
          {
            name: 'refresh_token',
            value: 'task-208-test-session',
            url: baseURL!,
            httpOnly: true,
            sameSite: 'Lax',
          },
        ]);

        page.on('pageerror', (error) => pageErrors.push(error.message));
        page.on('request', (request) => {
          if (
            request.isNavigationRequest() &&
            request.resourceType() === 'document'
          ) {
            documentRequests += 1;
          }
        });

        await page.route('**/api/**', async (route) => {
          const request = route.request();
          const path = new URL(request.url()).pathname;

          if (path === '/api/auth/refresh') {
            refreshes += 1;
            await route.fulfill({
              json: { accessToken: 'task-208-token', tokenType: 'Bearer' },
            });
            return;
          }
          if (path === '/api/auth/me') {
            sessionReads += 1;
            await route.fulfill({ json: user });
            return;
          }
          if (path === '/api/auth/logout') {
            logouts += 1;
            await route.fulfill({ json: {} });
            return;
          }
          if (path === '/api/contacts') {
            await route.fulfill({ json: { contacts: [], socialLinks: [] } });
            return;
          }

          protectedHeaders.push(request.headers().authorization);

          if (path === '/api/cart') {
            await route.fulfill({ json: { items: [] } });
          } else if (path === '/api/wishlist' && request.method() === 'GET') {
            await route.fulfill({
              json: { data: [], page: 1, limit: 100, total: 0, totalPages: 0 },
            });
          } else if (path === '/api/analytics/manager/summary') {
            await route.fulfill({
              json: {
                totalOrders: 0,
                newOrders: 0,
                processingOrders: 0,
                deliveredOrders: 0,
                canceledOrders: 0,
                latestOrders: [],
              },
            });
          } else if (
            path === '/api/inventory/warehouses' ||
            path === '/api/inventory/products'
          ) {
            await route.fulfill({ json: [] });
          } else if (path === '/api/notifications') {
            // The admin header loads the staff notifications.
            await route.fulfill({
              json: { items: [], nextCursor: null, unreadCount: 0 },
            });
          } else if (path === '/api/notifications/unread-count') {
            await route.fulfill({ json: { count: 0 } });
          } else {
            unexpectedRequests.push(`${request.method()} ${path}`);
            await route.fulfill({
              status: 500,
              json: { message: 'Unexpected test API request' },
            });
          }
        });

        const panelPath =
          role === 'WAREHOUSE'
            ? `/${locale}/admin/warehouse`
            : `/${locale}/admin`;

        async function openStorefrontEntry(currentPage: Page) {
          const header = currentPage.locator('.storefront > header');
          await expect(header).toBeVisible();
          await expect(header.locator('[aria-busy="true"]')).toHaveCount(0);
          if (mobile) {
            await header
              .getByRole('button', { name: messages.Nav.openMenu, exact: true })
              .click();
          }
          await expect(
            header.locator(`a[href^="/${locale}/admin"]:visible`),
          ).toHaveCount(1);
          const entry = header.getByRole('link', {
            name: messages.Auth.admin,
            exact: true,
          });
          await expect(entry).toHaveCount(1);
          await expect(entry).toHaveAttribute('href', panelPath);
          return entry;
        }

        await page.goto(`/${locale}/about`);
        await (await openStorefrontEntry(page)).click();
        await expect(page).toHaveURL(`${baseURL}${panelPath}`);

        const panel = page.locator('.admin-dark');
        if (mobile) {
          await panel
            .locator('header')
            .getByRole('button', {
              name: messages.AdminNavigation.openMenu,
              exact: true,
            })
            .click();
        }
        const goToStore = panel.locator('aside').getByRole('link', {
          name: messages.AdminNavigation.goToStore,
          exact: true,
        });
        await expect(goToStore).toBeVisible();
        await expect(goToStore).toHaveAttribute('href', `/${locale}`);
        await goToStore.click();
        await expect(page).toHaveURL(`${baseURL}/${locale}`);

        await (await openStorefrontEntry(page)).click();
        await expect(page).toHaveURL(`${baseURL}${panelPath}`);

        expect(logouts).toBe(0);
        expect(refreshes).toBe(1);
        expect(sessionReads).toBe(1);
        expect(documentRequests).toBe(1);
        expect(pageErrors).toEqual([]);
        expect(unexpectedRequests).toEqual([]);
        expect(protectedHeaders.length).toBeGreaterThan(0);
        expect(
          protectedHeaders.every(
            (header) => header === 'Bearer task-208-token',
          ),
        ).toBe(true);
        expect(
          (await context.cookies(baseURL)).find(
            (cookie) => cookie.name === 'refresh_token',
          )?.value,
        ).toBe('task-208-test-session');
      });
    }
  }
}
