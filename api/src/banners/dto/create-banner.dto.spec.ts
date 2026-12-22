import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CreateBannerDto } from './create-banner.dto.js';

describe('CreateBannerDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validBanner = {
    title: 'Cozy living room',
    image: 'https://cdn.example.com/banner.webp',
    link: '/catalog/warmth-sofa',
  };

  const validate = (body: Record<string, unknown>) =>
    pipe.transform(body, {
      type: 'body',
      metatype: CreateBannerDto,
    });

  it('accepts a configured development asset URL', async () => {
    vi.stubEnv('PUBLIC_API_URL', 'http://localhost:3001');
    try {
      await expect(
        validate({
          ...validBanner,
          image: 'http://localhost:3001/static/demo/banner.webp',
        }),
      ).resolves.toBeInstanceOf(CreateBannerDto);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('accepts HTTPS image URLs and safe root-relative catalog links', async () => {
    await expect(validate(validBanner)).resolves.toBeInstanceOf(
      CreateBannerDto,
    );
    await expect(
      validate({
        ...validBanner,
        image: 'https://cdn.example.com/banner.webp',
        link: 'https://example.com/catalog',
      }),
    ).resolves.toBeDefined();
  });

  it('rejects a missing title', async () => {
    const body: Record<string, unknown> = { ...validBanner };
    delete body.title;

    await expect(validate(body)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allows missing image URL for multipart uploads', async () => {
    const body: Record<string, unknown> = { ...validBanner };
    delete body.image;

    await expect(validate(body)).resolves.toBeInstanceOf(CreateBannerDto);
  });

  it.each(['title', 'image'])(
    'rejects a whitespace-only required field: %s',
    async (field) => {
      await expect(
        validate({ ...validBanner, [field]: '   ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each([
    '/banner.webp',
    'ftp://example.com/banner.webp',
    'javascript:alert(1)',
    'http://',
  ])('rejects an invalid or non-HTTP banner image URL: %s', async (image) => {
    await expect(validate({ ...validBanner, image })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each([
    'ftp://example.com/catalog',
    'javascript:alert(1)',
    '//evil.example/catalog',
    'https://bad host/catalog',
  ])('rejects an invalid or unsafe banner link: %s', async (link) => {
    await expect(validate({ ...validBanner, link })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('trims banner text and URL input', async () => {
    await expect(
      validate({
        ...validBanner,
        title: '  Sale  ',
        image: ' https://example.com/banner.webp ',
        link: ' /catalog/sale ',
      }),
    ).resolves.toMatchObject({
      title: 'Sale',
      image: 'https://example.com/banner.webp',
      link: '/catalog/sale',
    });
  });

  it('enforces banner text and URL length limits', async () => {
    await expect(
      validate({
        ...validBanner,
        title: 't'.repeat(255),
        alt: 'a'.repeat(255),
      }),
    ).resolves.toBeDefined();
    await expect(
      validate({ ...validBanner, title: 't'.repeat(256) }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      validate({ ...validBanner, alt: 'a'.repeat(256) }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      validate({ ...validBanner, link: `/${'a'.repeat(2047)}` }),
    ).resolves.toBeDefined();
    await expect(
      validate({ ...validBanner, link: `/${'a'.repeat(2048)}` }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it.each([
    'http://localhost:3001/banner.webp',
    'http://example.com/banner.webp',
    'https://localhost:3001/banner.webp',
    'https://127.0.0.1/banner.webp',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
  ])('rejects unsupported banner image: %s', async (image) => {
    await expect(validate({ ...validBanner, image })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each([
    'http://example.com/catalog',
    '//evil.com/catalog',
    'javascript:alert(1)',
    '/../admin',
    '/%2e%2e/admin',
    '/%2f%2fevil.com',
  ])('rejects unsafe banner link: %s', async (link) => {
    await expect(validate({ ...validBanner, link })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each([
    '/catalog',
    '/catalog?category=sofas',
    'https://example.com/catalog',
  ])('accepts safe banner link: %s', async (link) => {
    await expect(validate({ ...validBanner, link })).resolves.toBeInstanceOf(
      CreateBannerDto,
    );
  });
  it.each(['', '   ', '\t\n'])('rejects blank banner alt: %j', async (alt) => {
    await expect(validate({ ...validBanner, alt })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('accepts alt at maximum length', async () => {
    await expect(
      validate({ ...validBanner, alt: 'a'.repeat(255) }),
    ).resolves.toBeInstanceOf(CreateBannerDto);
  });

  it('rejects alt exceeding maximum length', async () => {
    await expect(
      validate({ ...validBanner, alt: 'a'.repeat(256) }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a hero placement with optional translations and clears blank ones', async () => {
    const dto = (await validate({
      ...validBanner,
      placement: 'HERO',
      titleKy: '  Ыңгайлуу үй  ',
      titleEn: '   ',
      subtitle: 'Мебель для дома',
      buttonText: 'В каталог',
    })) as CreateBannerDto;

    expect(dto.placement).toBe('HERO');
    expect(dto.titleKy).toBe('Ыңгайлуу үй');
    expect(dto.titleEn).toBeNull();
    expect(dto.subtitle).toBe('Мебель для дома');
  });

  it('rejects an unknown placement and overlong translations', async () => {
    await expect(
      validate({ ...validBanner, placement: 'FOOTER' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      validate({ ...validBanner, buttonTextEn: 'x'.repeat(61) }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
