import { Logger } from '@nestjs/common';
import { unlink } from 'node:fs/promises';
import { resolvePublicAssetPath } from '../common/utils/public-assets.js';

const logger = new Logger('BannerImageStorage');

const bannerPathPattern =
  /^\/static\/uploads\/banners\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp|avif))$/i;

export async function deleteStoredBannerImage(
  imageUrl: string | null | undefined,
  trustedOrigin?: string,
): Promise<void> {
  if (!imageUrl || !trustedOrigin) return;

  let filename: string | undefined;

  try {
    const image = new URL(imageUrl);
    const trusted = new URL(trustedOrigin);

    if (
      !['http:', 'https:'].includes(trusted.protocol) ||
      image.origin !== trusted.origin ||
      image.username ||
      image.password ||
      image.search ||
      image.hash
    ) {
      return;
    }

    filename = image.pathname.match(bannerPathPattern)?.[1];
  } catch {
    return;
  }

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
