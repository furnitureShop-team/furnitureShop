import { expect, test } from '@playwright/test';

const user = {
  id: 'recovery-user',
  username: 'recovery-user',
  email: 'recovery@example.test',
  displayName: 'Recovery user',
  role: 'USER',
  userType: 'INDIVIDUAL',
};

for (const locale of ['ru', 'ky', 'en']) {
  test(`preserves the exact return URL after recovery and login in ${locale}`, async ({
    page,
    baseURL,
  }) => {
    let refreshes = 0;
    let loggedIn = false;
    let documentRequests = 0;
    page.on('request', (request) => {
      if (
        request.isNavigationRequest() &&
        request.resourceType() === 'document'
      ) {
        documentRequests += 1;
      }
    });

    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/auth/refresh') {
        refreshes += 1;
        await route.fulfill({
          status: refreshes === 1 ? 200 : 401,
          json: { accessToken: 'expired-token', tokenType: 'Bearer' },
        });
      } else if (path === '/api/auth/me') {
        await route.fulfill({ json: user });
      } else if (path === '/api/auth/login') {
        loggedIn = true;
        await route.fulfill({
          json: { accessToken: 'new-token', tokenType: 'Bearer', user },
        });
      } else if (path === '/api/cart') {
        await route.fulfill({
          status: loggedIn ? 200 : 401,
          json: { items: [] },
        });
      } else if (
        path === '/api/wishlist' &&
        route.request().method() === 'GET'
      ) {
        const token = route.request().headers().authorization;
        expect(['Bearer expired-token', 'Bearer new-token']).toContain(token);
        await route.fulfill({
          status: token === 'Bearer new-token' ? 200 : 401,
          json: { data: [], page: 1, limit: 100, total: 0, totalPages: 0 },
        });
      } else if (path === '/api/contacts') {
        await route.fulfill({ json: { contacts: [], socialLinks: [] } });
      } else if (path === '/api/auth/google/config') {
        // The login page asks whether Google sign-in is configured.
        await route.fulfill({ json: { clientId: null } });
      } else {
        throw new Error(`Unexpected browser API request: ${path}`);
      }
    });

    const returnPath = `/${locale}/catalog?categorySlug=chairs&page=2#results`;
    await page.goto(returnPath);
    const loginPath = `/${locale}/login?${new URLSearchParams({ returnTo: returnPath })}`;
    await expect(page).toHaveURL(`${baseURL}${loginPath}`);
    expect(refreshes).toBe(2);

    await page.locator('input[autocomplete="username"]').fill('recovery-user');
    await page
      .locator('input[autocomplete="current-password"]')
      .fill('test-password');
    await page.locator('form button[type="submit"]').click();

    await expect(page).toHaveURL(`${baseURL}${returnPath}`);
    expect(documentRequests).toBe(1);
  });
}
