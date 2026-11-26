import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CreateCategoryDto } from './create-category.dto.js';
import { UpdateCategoryDto } from './update-category.dto.js';

const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});

const validCategory = {
  name: 'Sofas',
  slug: 'sofas',
};

const validateCreate = (data: Record<string, unknown>) =>
  pipe.transform(data, {
    type: 'body',
    metatype: CreateCategoryDto,
  });

const validateUpdate = (data: Record<string, unknown>) =>
  pipe.transform(data, {
    type: 'body',
    metatype: UpdateCategoryDto,
  });

describe('Category DTO boundary validation', () => {
  it.each([
    ['name', 'a', 255],
    ['slug', 'a', 255],
    ['image', 'a', 2048],
  ])('accepts %s at maximum length', async (field, character, length) => {
    await expect(
      validateCreate({
        ...validCategory,
        [field]: character.repeat(length),
      }),
    ).resolves.toBeDefined();
  });

  it.each([
    ['name', 'a', 256],
    ['slug', 'a', 256],
    ['image', 'a', 2049],
  ])(
    'rejects %s exceeding maximum length',
    async (field, character, length) => {
      await expect(
        validateCreate({
          ...validCategory,
          [field]: character.repeat(length),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each(['', '   ', '\t\n'])(
    'rejects blank category name: %j',
    async (name) => {
      await expect(
        validateCreate({ ...validCategory, name }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each(['', '   ', '\t\n'])(
    'rejects blank category image: %j',
    async (image) => {
      await expect(
        validateCreate({ ...validCategory, image }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('rejects whitespace-only image during update', async () => {
    await expect(validateUpdate({ image: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects oversized image during update', async () => {
    await expect(
      validateUpdate({ image: 'a'.repeat(2049) }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a valid partial update', async () => {
    await expect(
      validateUpdate({ name: 'Updated sofas' }),
    ).resolves.toBeDefined();
  });
});
