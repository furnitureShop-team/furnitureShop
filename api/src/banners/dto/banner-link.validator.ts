import { isIP } from 'node:net';
import { ValidateBy, type ValidationOptions } from 'class-validator';
import { isApprovedBannerImageUrl } from '../banner-image-policy.js';

function isPublicHttpsUrl(value: unknown): boolean {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    /[\s\\]/u.test(value)
  ) {
    return false;
  }

  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/\.$/, '');

    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      !hostname.includes('.') ||
      hostname.includes('..') ||
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      isIP(hostname.replace(/^\[|\]$/g, '')) !== 0
    ) {
      return false;
    }

    return hostname
      .split('.')
      .every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label));
  } catch {
    return false;
  }
}

function isSafeInternalPath(value: string): boolean {
  if (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\s\\]/u.test(value)
  ) {
    return false;
  }

  const pathname = value.split(/[?#]/, 1)[0];

  if (/%25(?:2e|2f|5c)/i.test(pathname)) {
    return false;
  }

  try {
    for (const segment of pathname.split('/')) {
      const decoded = decodeURIComponent(segment);

      if (
        decoded === '.' ||
        decoded === '..' ||
        decoded.includes('/') ||
        decoded.includes('\\') ||
        /[\u0000-\u001f\u007f]/u.test(decoded)
      ) {
        return false;
      }
    }

    const origin = 'https://banner-validation.invalid';
    const url = new URL(value, origin);

    return url.origin === origin;
  } catch {
    return false;
  }
}

function isValidBannerLink(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    (isSafeInternalPath(value) || isPublicHttpsUrl(value))
  );
}

export const IsHttpsUrlOrInternalPath = (
  validationOptions?: ValidationOptions,
) =>
  ValidateBy(
    {
      name: 'isHttpsUrlOrInternalPath',
      validator: {
        validate: isValidBannerLink,
        defaultMessage: () =>
          'Banner link must be a safe root-relative path or a public HTTPS URL',
      },
    },
    validationOptions,
  );

export const IsPublicBannerImageUrl = (validationOptions?: ValidationOptions) =>
  ValidateBy(
    {
      name: 'isPublicBannerImageUrl',
      validator: {
        validate: (value: unknown) =>
          isPublicHttpsUrl(value) || isApprovedBannerImageUrl(value),
        defaultMessage: () =>
          'Banner image must be a public HTTPS URL or an approved public asset URL',
      },
    },
    validationOptions,
  );
