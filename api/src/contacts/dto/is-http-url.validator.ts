import { ValidateBy, type ValidationOptions } from 'class-validator';

function isHttpUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length === 0) {
    return false;
  }

  if (!/^https?:\/\//iu.test(value)) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.hostname.length > 0 &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function IsHttpUrl(validationOptions?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isHttpUrl',
      validator: {
        validate: isHttpUrl,
        defaultMessage: () => 'URL must use HTTP or HTTPS',
      },
    },
    validationOptions,
  );
}
