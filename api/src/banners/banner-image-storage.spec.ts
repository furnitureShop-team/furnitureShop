import { randomUUID } from 'node:crypto';
import { access, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteStoredBannerImage,
  getManagedBannerFilename,
  getManagedBannerFileKey,
  assertStoredBannerImageExists,
} from './banner-image-storage.js';
import { resolvePublicAssetPath } from '../common/utils/public-assets.js';

describe('Banner image storage', () => {
  it('compares Windows filenames without case and preserves case on Linux', () => {
    const lower =
      'http://localhost:3001/static/uploads/banners/12345678-abcd-1234-1234-123456789abc.webp';
    const upper = lower.replace(
      '12345678-abcd-1234-1234-123456789abc.webp',
      '12345678-ABCD-1234-1234-123456789ABC.WEBP',
    );
    expect(getManagedBannerFileKey(upper, 'win32')).toBe(
      getManagedBannerFileKey(lower, 'win32'),
    );
    expect(getManagedBannerFileKey(upper, 'linux')).not.toBe(
      getManagedBannerFileKey(lower, 'linux'),
    );
  });

  it('rejects a new reference to an already removed managed file', async () => {
    await expect(
      assertStoredBannerImageExists(
        `http://localhost:3001/static/uploads/banners/${randomUUID()}.png`,
      ),
    ).rejects.toThrow('no longer exists');
  });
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

  it.each(['', '?v=1', '#preview'])(
    'recognizes a managed file with suffix %s',
    (suffix) => {
      const filename = '12345678-1234-1234-1234-123456789abc.webp';
      expect(
        getManagedBannerFilename(
          `${trustedOrigin}/static/uploads/banners/${filename}${suffix}`,
        ),
      ).toBe(filename);
    },
  );

  it('recognizes an encoded filename referring to the same file', () => {
    expect(
      getManagedBannerFilename(
        `${trustedOrigin}/static/uploads/banners/%312345678-1234-1234-1234-123456789abc.webp`,
      ),
    ).toBe('12345678-1234-1234-1234-123456789abc.webp');
  });

  it.each([
    undefined,
    '',
    'not a URL',
    'http://user:password@localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp',
    'http://localhost:3001/static/uploads/banners/%ZZ.webp',
    'http://localhost:3001/static/uploads/banners/../../demo/banner.webp',
    'http://localhost:3001/static/uploads/banners/not-a-uuid.webp',
    'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.html',
  ])('does not manage unsafe or unrelated URLs: %s', (url) => {
    expect(getManagedBannerFilename(url)).toBeUndefined();
  });

  it('does not delete anything if the public origin is invalid', async () => {
    const { filename, filePath } = await createTestImage();
    try {
      vi.stubEnv('PUBLIC_API_URL', 'not a URL');
      await deleteStoredBannerImage(
        `${trustedOrigin}/static/uploads/banners/${filename}`,
      );
      await expect(access(filePath)).resolves.toBeUndefined();
    } finally {
      await rm(filePath, { force: true });
    }
  });
});
