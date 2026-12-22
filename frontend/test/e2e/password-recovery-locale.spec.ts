import { expect, test } from '@playwright/test';
import ru from '../../src/messages/ru.json';
import ky from '../../src/messages/ky.json';
import en from '../../src/messages/en.json';

for (const [locale, messages] of Object.entries({ ru, ky, en })) {
  test(`recovery uses selected ${locale} locale and treats 429 as a temporary request limit`, async ({
    page,
  }) => {
    let submitted: unknown;
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/auth/refresh')
        return route.fulfill({ status: 401, json: {} });
      if (path === '/api/contacts')
        return route.fulfill({ json: { contacts: [], socialLinks: [] } });
      if (path === '/api/auth/forgot-password') {
        submitted = route.request().postDataJSON();
        return route.fulfill({
          json: {
            message: 'Generic recovery response',
            resendAfterSeconds: 120,
          },
        });
      }
      if (path === '/api/auth/verify-reset-code')
        return route.fulfill({
          status: 429,
          json: { message: 'Too many requests' },
        });
      return route.fulfill({ json: [] });
    });
    await page.goto(`/${locale}/forgot-password`);
    const copy = messages.auth.forgotPassword;
    await page
      .getByLabel(copy.email, { exact: true })
      .fill('person@example.test');
    await page.getByRole('button', { name: copy.submit, exact: true }).click();
    await expect(page.getByText(copy.sent, { exact: true })).toBeVisible();
    expect(submitted).toEqual({ email: 'person@example.test', locale });
    await page.getByLabel(copy.code, { exact: true }).fill('12345678');
    await page
      .getByRole('button', { name: copy.verifyCode, exact: true })
      .click();
    await expect(page.getByText(copy.locked, { exact: true })).toBeVisible();
  });
}
