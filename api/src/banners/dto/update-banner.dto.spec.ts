import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { UpdateBannerDto } from './update-banner.dto.js';

describe('UpdateBannerDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validate = (body: Record<string, unknown>) =>
    pipe.transform(body, {
      type: 'body',
      metatype: UpdateBannerDto,
    });

  it('accepts an empty partial update and an internal link update', async () => {
    await expect(validate({})).resolves.toBeInstanceOf(UpdateBannerDto);
    await expect(
      validate({ link: '/catalog/new-arrivals' }),
    ).resolves.toMatchObject({
      link: '/catalog/new-arrivals',
    });
  });

  it.each([
    '/image.webp',
    'ftp://example.com/image.webp',
    'javascript:alert(1)',
  ])('rejects invalid or non-HTTP image updates: %s', async (image) => {
    await expect(validate({ image })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each(['ftp://example.com', 'javascript:alert(1)', '//evil.example/path'])(
    'rejects invalid or unsafe link updates: %s',
    async (link) => {
      await expect(validate({ link })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it('rejects whitespace-only title and image updates after trimming', async () => {
    await expect(validate({ title: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(validate({ image: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
