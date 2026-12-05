import {
  BadRequestException,
  Logger,
  PayloadTooLargeException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, open, unlink } from 'node:fs/promises';
import sharp from 'sharp';
import { resolvePublicAssetPath } from './public-assets.js';
import { getPublicApiOrigin } from './public-api-url.js';

export interface UploadedImageFile {
  buffer: Buffer;
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const MAX_IMAGE_PIXELS = 25_000_000;
const logger = new Logger('UploadedImageStorage');

function hasPngAnimation(buffer: Buffer): boolean {
  if (!buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    return false;
  for (let offset = 8; offset + 12 <= buffer.length;) {
    const length = buffer.readUInt32BE(offset);
    if (length > buffer.length - offset - 12) return false;
    if (buffer.toString('ascii', offset + 4, offset + 8) === 'acTL')
      return true;
    offset += length + 12;
  }
  return false;
}

export async function normalizeUploadedImage(
  file: UploadedImageFile | undefined,
): Promise<{ buffer: Buffer; extension: string }> {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new BadRequestException('Image file is required');
  }

  if (file.buffer.length > MAX_IMAGE_BYTES) {
    throw new PayloadTooLargeException('Image exceeds the 5 MiB limit');
  }

  // libvips can report only the default frame of APNG as an ordinary PNG.
  if (hasPngAnimation(file.buffer)) {
    throw new BadRequestException(
      'Animated images, including APNG, are not supported',
    );
  }

  try {
    const image = sharp(file.buffer, {
      failOn: 'warning',
      limitInputPixels: MAX_IMAGE_PIXELS,
    });

    const metadata = await image.metadata();

    if ((metadata.pages ?? 1) !== 1) {
      throw new BadRequestException('Animated images are not supported');
    }

    const format =
      metadata.format === 'heif' && metadata.compression === 'av1'
        ? 'avif'
        : metadata.format;

    if (
      format !== 'jpeg' &&
      format !== 'png' &&
      format !== 'webp' &&
      format !== 'avif'
    ) {
      throw new BadRequestException(
        'Only JPEG, PNG, WebP and AVIF images are allowed',
      );
    }

    const buffer = await image
      .rotate()
      .toFormat(format)
      .timeout({ seconds: 5 })
      .toBuffer();

    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new PayloadTooLargeException(
        'Processed image exceeds the 5 MiB limit',
      );
    }

    return {
      buffer,
      extension: format === 'jpeg' ? '.jpg' : `.${format}`,
    };
  } catch (error) {
    if (
      error instanceof BadRequestException ||
      error instanceof PayloadTooLargeException
    ) {
      throw error;
    }

    throw new BadRequestException('Invalid or corrupted image content');
  }
}

export async function withStoredImage<T>(
  folder: 'products' | 'banners',
  file: UploadedImageFile | undefined,
  saveReference: (url: string) => Promise<T>,
): Promise<T> {
  const image = await normalizeUploadedImage(file);
  const origin = getPublicApiOrigin();
  const filename = `${randomUUID()}${image.extension}`;
  const directory = resolvePublicAssetPath('uploads', folder);
  const filePath = resolvePublicAssetPath('uploads', folder, filename);
  const url = `${origin}/static/uploads/${folder}/${filename}`;

  await mkdir(directory, { recursive: true });

  let created = false;

  try {
    const handle = await open(filePath, 'wx');
    created = true;

    try {
      await handle.writeFile(image.buffer);
    } finally {
      await handle.close();
    }

    return await saveReference(url);
  } catch (error) {
    if (created) {
      await unlink(filePath).catch((cleanupError: NodeJS.ErrnoException) => {
        if (cleanupError.code !== 'ENOENT') {
          logger.error(`Failed to roll back uploaded image: ${filename}`);
        }
      });
    }

    throw error;
  }
}
