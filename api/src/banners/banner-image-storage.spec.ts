import { randomUUID } from 'node:crypto';
import { access, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deleteStoredBannerImage } from './banner-image-storage.js';

describe('Banner image storage', () => {
  const uploadsDirectory = join(process.cwd(), 'public', 'uploads', 'banners');

  const trustedOrigin = new URL(
    process.env.PUBLIC_API_URL || 'http://localhost:3001',
  ).origin;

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
