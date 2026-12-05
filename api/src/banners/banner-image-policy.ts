import { BadRequestException } from '@nestjs/common';
import { getPublicApiOrigin } from '../common/utils/public-api-url.js';

const approvedPath =
  /^\/static\/(?:demo|uploads\/banners)\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp|avif)$/;

export function isApprovedBannerImageUrl(value: unknown): value is string {
  if (typeof value !== 'string' || /[\s\\?#]/u.test(value)) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.origin === getPublicApiOrigin() &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.href === value &&
      approvedPath.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function assertApprovedBannerImageUrl(value: unknown): void {
  if (!isApprovedBannerImageUrl(value)) {
    throw new BadRequestException(
      'Banner image must use PUBLIC_API_URL and an approved static image path',
    );
  }
}
