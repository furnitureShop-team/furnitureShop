import { expect, test } from '@playwright/test';
import en from '../../src/messages/en.json';
import ru from '../../src/messages/ru.json';
import ky from '../../src/messages/ky.json';

for (const { locale, messages, width, reducedMotion = false } of [
  { locale: 'ru', messages: ru, width: 1280 },
  { locale: 'ru', messages: ru, width: 390 },
  { locale: 'ky', messages: ky, width: 390 },
  { locale: 'en', messages: en, width: 1280 },
  { locale: 'en', messages: en, width: 390, reducedMotion: true },
]) {
  test(`contact confirmation in ${locale} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({
      reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
    });
    let deletes = 0;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const contact = {
      id: 'contact-1',
      type: 'PHONE',
      value: '+996 555 123 456',
      sortOrder: 0,
    };
    const nativeDialogs: string[] = [];
    page.on('dialog', (dialog) => {
      nativeDialogs.push(dialog.type());
      void dialog.dismiss();
    });
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/auth/refresh')
        return route.fulfill({ json: { accessToken: 'test-token' } });
      if (path === '/api/auth/me')
        return route.fulfill({
          json: {
            id: 'admin-1',
            role: 'ADMIN',
            username: 'admin',
            displayName: 'Test Admin',
            email: 'admin@example.test',
          },
        });
      if (path === '/api/cart') return route.fulfill({ json: { items: [] } });
      if (
        route.request().method() === 'DELETE' &&
        path === '/api/contacts/admin/contact-1'
      ) {
        deletes += 1;
        await pending;
        return route.fulfill({ status: 204 });
      }
      if (path === '/api/contacts/admin' || path === '/api/contacts')
        return route.fulfill({
          json: { contacts: [contact], socialLinks: [] },
        });
      return route.fulfill({ json: [] });
    });
    await page.goto(`/${locale}/admin/contacts`);
    const trigger = page.getByRole('button', {
      name: messages.AdminContacts.delete,
      exact: true,
    });
    await trigger.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await trigger.click();
    const dialog = page.getByRole('dialog', {
      name: messages.ConfirmationDialog.title,
    });
    await expect(dialog).toBeVisible();
    if (reducedMotion)
      await expect(dialog).toHaveCSS('transition-property', 'none');
    else await expect(dialog).toHaveCSS('transition-duration', '0.05s');
    await expect(dialog).toHaveAccessibleDescription(
      new RegExp('996 555 123 456'),
    );
    const cancel = dialog
      .getByRole('button', {
        name: messages.ConfirmationDialog.cancel,
        exact: true,
      })
      .last();
    await expect(cancel).toBeFocused();
    const confirm = dialog.getByRole('button', {
      name: messages.ConfirmationDialog.confirm,
      exact: true,
    });
    await confirm.focus();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    expect(deletes).toBe(0);
    await trigger.click();
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await confirm.click();
    await expect(
      dialog.getByRole('button', {
        name: messages.ConfirmationDialog.pending,
        exact: true,
      }),
    ).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    await expect.poll(() => deletes).toBe(1);
    release();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveText(
      messages.AdminContacts.deleteSuccess,
    );
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    expect(nativeDialogs).toEqual([]);
  });
}
