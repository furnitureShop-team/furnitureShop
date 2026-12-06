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

  it('keeps recognized category errors when another message is unknown', () => {
    expect(
      getAdminCategoryMutationErrorMessage(
        axiosError(400, [
          'Category slug must contain lowercase letters or numbers separated by single hyphens',
          'Unknown server validation failure',
        ]),
        ruMessages.AdminCategories.saveError,
        (slug) =>
          ruMessages.AdminCategories.slugConflict.replace('{slug}', slug),
        (key) => ruMessages.AdminCategories[key],
      ),
    ).toBe(ruMessages.AdminCategories.invalidSlug);
  });

  it('does not treat inherited object properties as known category errors', () => {
    const fallback = ruMessages.AdminCategories.saveError;

    expect(
      getAdminCategoryMutationErrorMessage(
        axiosError(400, 'constructor'),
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

  it.each([
    [
      'Banner link must be a safe root-relative path or a public HTTPS URL',
      'invalidLink',
    ],
    [
      'Banner image must be a public HTTPS URL or an approved public asset URL',
      'invalidImageUrl',
    ],
    [
      'Banner image must use PUBLIC_API_URL and an approved static image path',
      'imageNotApproved',
    ],
    ['Banner alt must not be blank', 'altBlank'],
    ['Animated images, including APNG, are not supported', 'animatedImage'],
    ['Animated images are not supported', 'animatedImage'],
    ['Invalid or corrupted image content', 'corruptedImage'],
    ['Banner image no longer exists; upload it again', 'imageUnavailable'],
    ['Banner image is being removed; upload it again', 'imageUnavailable'],
  ] as const)('maps the current backend message "%s"', (message, key) => {
    expect(
      getAdminBannerMutationErrorMessage(
        axiosError(400, message),
        ruMessages.AdminBanners.saveError,
        (validationKey) => ruMessages.AdminBanners[validationKey],
      ),
    ).toBe(ruMessages.AdminBanners[key]);
  });

  it.each(localeMessages)(
    'explains the HTTPS requirement for links in %s',
    (_locale, messages) => {
      expect(messages.AdminBanners.invalidLink).toContain('HTTPS');
      expect(messages.AdminBanners.invalidImageUrl).toContain('HTTPS');
    },
  );

  it('maps oversized uploads (HTTP 413) to the image size message', () => {
    expect(
      getAdminBannerMutationErrorMessage(
        axiosError(413, 'Image exceeds the 5 MiB limit'),
        enMessages.AdminBanners.saveError,
        (key) => enMessages.AdminBanners[key],
      ),
    ).toBe(enMessages.AdminBanners.imageTooLarge);
  });

  it('keeps recognized banner errors when another message is unknown', () => {
    const result = getAdminBannerMutationErrorMessage(
      axiosError(400, [
        'Invalid or corrupted image content',
        'Internal banner validation failure',
      ]),
      ruMessages.AdminBanners.saveError,
      (key) => ruMessages.AdminBanners[key],
    );

    expect(result).toBe(ruMessages.AdminBanners.corruptedImage);
  });

  it('does not treat inherited object properties as known banner errors', () => {
    const fallback = ruMessages.AdminBanners.saveError;

    expect(
      getAdminBannerMutationErrorMessage(
        axiosError(400, ['constructor', 'toString']),
        fallback,
        (key) => ruMessages.AdminBanners[key],
      ),
    ).toBe(fallback);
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
