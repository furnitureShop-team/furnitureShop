import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CreateCategoryDto } from './create-category.dto.js';

describe('CreateCategoryDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validCategory = {
    name: 'Office',
    slug: 'office-chairs',
  };

  const validate = (body: Record<string, unknown>) =>
    pipe.transform(body, {
      type: 'body',
      metatype: CreateCategoryDto,
    });

  it('accepts a category without optional fields', async () => {
    await expect(validate(validCategory)).resolves.toBeInstanceOf(
      CreateCategoryDto,
    );
  });

  it.each(['name', 'slug'])(
    'rejects a missing required field: %s',
    async (field) => {
      const body: Record<string, unknown> = { ...validCategory };
      delete body[field];

      await expect(validate(body)).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each(['', null, 123, 'a'.repeat(256)])(
    'rejects an invalid name: %j',
    async (name) => {
      await expect(validate({ ...validCategory, name })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it('rejects whitespace-only required category fields', async () => {
    await expect(
      validate({ ...validCategory, name: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      validate({ ...validCategory, slug: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('trims category names, slugs and parent IDs', async () => {
    await expect(
      validate({
        ...validCategory,
        name: '  Office  ',
        slug: ' office-chairs ',
        parentId: ' parent-id ',
      }),
    ).resolves.toMatchObject({
      name: 'Office',
      slug: 'office-chairs',
      parentId: 'parent-id',
    });
  });

  it('rejects a whitespace-only parent ID when provided', async () => {
    await expect(
      validate({ ...validCategory, parentId: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    '',
    'office chairs',
    'Office',
    'office/chairs',
    'мебель',
    '-office',
    'office-',
    'office--chairs',
    'a'.repeat(256),
    null,
    123,
  ])('rejects an invalid slug: %j', async (slug) => {
    await expect(validate({ ...validCategory, slug })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each(['office', 'office-123', 'office-chairs-123'])(
    'accepts a valid slug: %s',
    async (slug) => {
      await expect(validate({ ...validCategory, slug })).resolves.toBeDefined();
    },
  );

  it('accepts an image URL without applying slug restrictions to it', async () => {
    await expect(
      validate({
        ...validCategory,
        image: 'https://example.com/images/office.jpg',
      }),
    ).resolves.toBeDefined();
  });

  it.each(['HOME', 'OFFICE', 'COMMON'])(
    'accepts a valid segment: %s',
    async (segment) => {
      await expect(
        validate({ ...validCategory, segment }),
      ).resolves.toBeDefined();
    },
  );

  it('rejects an invalid segment', async () => {
    await expect(
      validate({ ...validCategory, segment: 'UNKNOWN' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unknown fields', async () => {
    await expect(
      validate({ ...validCategory, unknownField: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
