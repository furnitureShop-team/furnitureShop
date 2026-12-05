import { BadRequestException, Logger } from '@nestjs/common';
import { access, unlink } from 'node:fs/promises';
import { resolvePublicAssetPath } from '../common/utils/public-assets.js';
import { getPublicApiOrigin } from '../common/utils/public-api-url.js';

const logger = new Logger('BannerImageStorage');

const bannerPathPattern =
  /^\/static\/uploads\/banners\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp|avif))$/i;

function getBannerImageLocation(imageUrl: string | null | undefined) {
  if (!imageUrl) return undefined;

  try {
    const image = new URL(imageUrl);
    if (
      !['http:', 'https:'].includes(image.protocol) ||
      image.username ||
      image.password
    ) {
      return undefined;
    }

    const filename = decodeURIComponent(image.pathname).match(
      bannerPathPattern,
    )?.[1];
    return filename ? { origin: image.origin, filename } : undefined;
  } catch {
    return undefined;
  }
}

export function getManagedBannerFilename(
  imageUrl: string | null | undefined,
): string | undefined {
  try {
    const image = getBannerImageLocation(imageUrl);
    return image?.origin === getPublicApiOrigin() ? image.filename : undefined;
  } catch {
    return undefined;
  }
}

export function getManagedBannerFileKey(
  imageUrl: string | null | undefined,
  platform = process.platform,
): string | undefined {
  const filename = getManagedBannerFilename(imageUrl);
  return platform === 'win32' ? filename?.toLowerCase() : filename;
}

export function getBannerImageReferenceKey(
  imageUrl: string | null | undefined,
  platform = process.platform,
): string | undefined {
  // Legacy hosts may proxy the same upload directory. Conservatively retain
  // matching files without trusting that host for new URLs or for deletion.
  const filename = getBannerImageLocation(imageUrl)?.filename;
  return platform === 'win32' ? filename?.toLowerCase() : filename;
}

export async function assertStoredBannerImageExists(imageUrl: string) {
  const filename = getManagedBannerFilename(imageUrl);
  if (!filename) return;

  try {
    await access(resolvePublicAssetPath('uploads', 'banners', filename));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new BadRequestException(
        'Banner image no longer exists; upload it again',
      );
    }
    throw error;
  }
}

export async function deleteStoredBannerImage(
  imageUrl: string | null | undefined,
  _requestOrigin?: string,
): Promise<void> {
  const filename = getManagedBannerFilename(imageUrl);

  if (!filename) return;

  const filePath = resolvePublicAssetPath('uploads', 'banners', filename);

  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn(`Failed to remove old banner image: ${filename}`);
    }
  }
}
