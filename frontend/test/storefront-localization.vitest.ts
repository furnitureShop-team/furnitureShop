import { describe, expect, it } from 'vitest';
import { getAdminBannerMutationErrorMessage } from '../src/lib/adminBannerMutationError';
import { getAdminCategoryMutationErrorMessage } from '../src/lib/adminCategoryMutationError';
import enMessages from '../src/messages/en.json';
import kyMessages from '../src/messages/ky.json';
import ruMessages from '../src/messages/ru.json';

const localeMessages = [
  ['en', enMessages],
  ['ru', ruMessages],
  ['ky', kyMessages],
] as const;

const axiosError = (status: number, message: string | string[]) =>
  Object.assign(new Error('Request failed'), {
    isAxiosError: true,
    response: { status, data: { message } },
  });

describe('storefront locale coverage', () => {
  it.each(localeMessages)(
    'provides the required copy in locale %s',
    (_locale, messages) => {
      expect(messages.auth.loading).toBeTruthy();
      expect(messages.Catalog.pagination).toBeTruthy();
      expect(messages.ProductDetails.sale).toBeTruthy();
      expect(messages.MyOrders.statusNew).toBeTruthy();
      expect(messages.MyOrders.statusProcessing).toBeTruthy();
      expect(messages.MyOrders.statusDelivered).toBeTruthy();
      expect(messages.MyOrders.statusCanceled).toBeTruthy();
      expect(messages.AdminCategories.invalidSlug).toBeTruthy();
      expect(messages.AdminBanners.invalidLink).toBeTruthy();
    },
  );
});

describe('localized category validation errors', () => {
  it.each([
    ['en', enMessages],
    ['ru', ruMessages],
    ['ky', kyMessages],
  ] as const)('maps known HTTP 400 errors in %s', (_locale, messages) => {
    const result = getAdminCategoryMutationErrorMessage(
      axiosError(
        400,
        'Category slug must contain lowercase letters or numbers separated by single hyphens',
      ),
      messages.AdminCategories.saveError,
      (slug) => messages.AdminCategories.slugConflict.replace('{slug}', slug),
      (key) => messages.AdminCategories[key],
    );

    expect(result).toBe(messages.AdminCategories.invalidSlug);
    expect(result).not.toContain('Category slug');
  });

  it('uses a localized fallback for unknown HTTP 400 errors', () => {
    const fallback = ruMessages.AdminCategories.saveError;

    expect(
      getAdminCategoryMutationErrorMessage(
        axiosError(400, 'Unknown server validation failure'),
        fallback,
        (slug) =>
          ruMessages.AdminCategories.slugConflict.replace('{slug}', slug),
        (key) => ruMessages.AdminCategories[key],
      ),
    ).toBe(fallback);
  });

  it('keeps the known slug conflict localized', () => {
    expect(
      getAdminCategoryMutationErrorMessage(
        axiosError(409, 'Category with slug "chairs" already exists'),
        ruMessages.AdminCategories.saveError,
        (slug) =>
          ruMessages.AdminCategories.slugConflict.replace('{slug}', slug),
        (key) => ruMessages.AdminCategories[key],
      ),
    ).toBe('Категория со слагом «chairs» уже существует.');
  });
});

describe('localized banner validation errors', () => {
  it.each([
    ['en', enMessages],
    ['ru', ruMessages],
    ['ky', kyMessages],
  ] as const)('maps known HTTP 400 errors in %s', (_locale, messages) => {
    const result = getAdminBannerMutationErrorMessage(
      axiosError(400, [
        'title must be shorter than or equal to 255 characters',
        'endsAt must be later than startsAt',
      ]),
      messages.AdminBanners.saveError,
      (key) => messages.AdminBanners[key],
    );

    expect(result).toBe(
      `${messages.AdminBanners.invalidTitle} ${messages.AdminBanners.dateRangeInvalid}`,
    );
    expect(result).not.toContain('endsAt');
  });

  it('uses a localized fallback when a banner error is unknown', () => {
    const fallback = kyMessages.AdminBanners.saveError;

    expect(
      getAdminBannerMutationErrorMessage(
        axiosError(400, 'Internal banner validation failure'),
        fallback,
        (key) => kyMessages.AdminBanners[key],
      ),
    ).toBe(fallback);
  });
});
