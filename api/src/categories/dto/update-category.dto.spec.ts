import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { UpdateCategoryDto } from './update-category.dto.js';

describe('UpdateCategoryDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validate = (body: Record<string, unknown>) =>
    pipe.transform(body, {
      type: 'body',
      metatype: UpdateCategoryDto,
    });

  it('accepts an empty update', async () => {
    await expect(validate({})).resolves.toBeInstanceOf(UpdateCategoryDto);
  });

  it('accepts a name update without a slug', async () => {
    await expect(
      validate({ name: 'New office category' }),
    ).resolves.toMatchObject({ name: 'New office category' });
  });

  it('accepts a slug update without a name', async () => {
    await expect(
      validate({ slug: 'office-chairs-123' }),
    ).resolves.toMatchObject({ slug: 'office-chairs-123' });
  });

  it('trims partial name and slug updates', async () => {
    await expect(
      validate({ name: '  New office  ', slug: ' office-chairs-123 ' }),
    ).resolves.toMatchObject({
      name: 'New office',
      slug: 'office-chairs-123',
    });
  });

  it.each(['name', 'slug'])('rejects null for %s', async (field) => {
    await expect(validate({ [field]: null })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each([
    '',
    'office chairs',
    'Office',
    'office/chairs',
    '-office',
    'office-',
    'office--chairs',
    'a'.repeat(256),
  ])('rejects an invalid slug: %j', async (slug) => {
    await expect(validate({ slug })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each(['', 123, 'a'.repeat(256)])(
    'rejects an invalid name: %j',
    async (name) => {
      await expect(validate({ name })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it('accepts an image-only update', async () => {
    await expect(
      validate({
        image: 'https://example.com/images/office.jpg',
      }),
    ).resolves.toBeDefined();
  });

  it('rejects an invalid segment', async () => {
    await expect(validate({ segment: 'UNKNOWN' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
