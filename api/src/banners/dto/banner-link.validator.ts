import { ValidateBy, type ValidationOptions } from 'class-validator';

const isValidBannerLink = (value: unknown): boolean => {
  if (typeof value !== 'string' || value.length === 0) {
    return false;
  }

  if (value.startsWith('/')) {
    return /^\/(?!\/)[^\s\\]*$/.test(value);
  }

  try {
    const url = new URL(value);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.hostname.length > 0
    );
  } catch {
    return false;
  }
};

export const IsHttpUrlOrInternalPath = (
  validationOptions?: ValidationOptions,
) =>
  ValidateBy(
    {
      name: 'isHttpUrlOrInternalPath',
      validator: {
        validate: isValidBannerLink,
        defaultMessage: () =>
          'Banner link must be an HTTP(S) URL or a root-relative path',
      },
    },
    validationOptions,
  );
