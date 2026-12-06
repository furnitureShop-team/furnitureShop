import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES, normalizeUploadedImage } from './uploaded-image.js';
import { animatedPngFixture } from '../../../test/fixtures/animated-png.js';

async function fixture(format: 'jpeg' | 'png' | 'webp' | 'avif' | 'gif') {
  return sharp({
    create: { width: 4, height: 4, channels: 3, background: '#123456' },
  })
    .toFormat(format)
    .toBuffer();
}

describe('uploaded image content', () => {
  it('rejects APNG even when the decoder exposes only its default frame', async () => {
    const buffer = await animatedPngFixture();
    await expect(sharp(buffer).raw().toBuffer()).resolves.toBeDefined();
    await expect(normalizeUploadedImage({ buffer })).rejects.toThrow('APNG');
  });
  it.each([
    ['jpeg', '.jpg'],
    ['png', '.png'],
    ['webp', '.webp'],
    ['avif', '.avif'],
  ] as const)('accepts and re-encodes %s', async (format, extension) => {
    const result = await normalizeUploadedImage({
      buffer: await fixture(format),
    });
    expect(result.extension).toBe(extension);
    await expect(sharp(result.buffer).raw().toBuffer()).resolves.toBeDefined();
  });

  it.each([
    Buffer.from('<!doctype html><html>not an image</html>'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    Buffer.from('unknown content'),
    Buffer.alloc(0),
  ])('rejects unsupported content', async (buffer) => {
    await expect(normalizeUploadedImage({ buffer })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('requires a file', async () => {
    await expect(normalizeUploadedImage(undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a truncated PNG', async () => {
    const buffer = await fixture('png');
    await expect(
      normalizeUploadedImage({
        buffer: buffer.subarray(0, Math.floor(buffer.length / 2)),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a valid GIF', async () => {
    await expect(
      normalizeUploadedImage({ buffer: await fixture('gif') }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects images over the byte limit', async () => {
    await expect(
      normalizeUploadedImage({ buffer: Buffer.alloc(MAX_IMAGE_BYTES + 1) }),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('rejects images over the pixel limit', async () => {
    const buffer = await sharp({
      create: { width: 5001, height: 5000, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();

    await expect(normalizeUploadedImage({ buffer })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('does not retain an appended payload', async () => {
    const payload = Buffer.from('<html>task-171-appended-content</html>');
    const result = await normalizeUploadedImage({
      buffer: Buffer.concat([await fixture('png'), payload]),
    });

    expect(result.buffer.includes(payload)).toBe(false);
    await expect(sharp(result.buffer).raw().toBuffer()).resolves.toBeDefined();
  });
});
