import { randomUUID } from 'node:crypto';
import { access, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteStoredBannerImage } from './banner-image-storage.js';
import { resolvePublicAssetPath } from '../common/utils/public-assets.js';

describe('Banner image storage', () => {
  beforeEach(() => {
    vi.stubEnv('PUBLIC_API_URL', 'http://localhost:3001');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });
  const uploadsDirectory = resolvePublicAssetPath('uploads', 'banners');

  const trustedOrigin = 'http://localhost:3001';

  async function createTestImage() {
    await mkdir(uploadsDirectory, { recursive: true });

    const filename = `${randomUUID()}.webp`;
    const filePath = join(uploadsDirectory, filename);

    await writeFile(filePath, Buffer.from('test-image'));

    return { filename, filePath };
  }

  it('deletes an uploaded banner image', async () => {
    const { filename, filePath } = await createTestImage();

    try {
      const imageUrl = `${trustedOrigin}/static/uploads/banners/${filename}`;

      await deleteStoredBannerImage(imageUrl, trustedOrigin);

      await expect(access(filePath)).rejects.toMatchObject({
        code: 'ENOENT',
      });
    } finally {
      await rm(filePath, { force: true });
    }
  });

  it('does not delete an external image', async () => {
    const { filename, filePath } = await createTestImage();

    try {
      const imageUrl = `https://cdn.example.com/static/uploads/banners/${filename}`;

      await deleteStoredBannerImage(imageUrl, trustedOrigin);

      await expect(access(filePath)).resolves.toBeUndefined();
    } finally {
      await rm(filePath, { force: true });
    }
  });

  it('does not delete files outside the banner URL path', async () => {
    const { filename, filePath } = await createTestImage();

    try {
      const imageUrl = `${trustedOrigin}/static/uploads/products/${filename}`;

      await deleteStoredBannerImage(imageUrl, trustedOrigin);

      await expect(access(filePath)).resolves.toBeUndefined();
    } finally {
      await rm(filePath, { force: true });
    }
  });
});
