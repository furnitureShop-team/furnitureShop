import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { FindProductsDto } from './find-products.dto.js';

describe('FindProductsDto search', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validate = (query: Record<string, unknown>): Promise<FindProductsDto> =>
    pipe.transform(query, { type: 'query', metatype: FindProductsDto });

  it('keeps search optional', async () => {
    expect((await validate({})).search).toBeUndefined();
  });

  it('trims surrounding whitespace', async () => {
    expect((await validate({ search: '  Диван  ' })).search).toBe('Диван');
  });

  it.each(['ab', 'a'.repeat(100), '%_', '\\x', 'Өрүк', 'Sofa'])(
    'accepts a valid search value: %s',
    async (search) => {
      expect((await validate({ search })).search).toBe(search);
    },
  );

  it('validates length after trimming', async () => {
    expect(
      (await validate({ search: `  ${'a'.repeat(100)}  ` })).search,
    ).toHaveLength(100);
  });

  it.each([
    { position: 'start', search: '\u0000sofa' },
    { position: 'middle', search: 'so\u0000fa' },
    { position: 'end', search: 'sofa\u0000' },
  ])('rejects a NUL character at the $position', async ({ search }) => {
    await expect(validate({ search })).rejects.toMatchObject({ status: 400 });
  });

  it('accepts literal escape text without an actual NUL character', async () => {
    const search = String.raw`so\u0000fa`;
    expect((await validate({ search })).search).toBe(search);
  });

  it.each(
    [
      '',
      ' ',
      'a',
      ' a ',
      'a'.repeat(101),
      null,
      12,
      ['chair', 'table'],
      {},
    ].map((search) => ({ search })),
  )('rejects invalid search: $search', async ({ search }) => {
    await expect(validate({ search })).rejects.toMatchObject({ status: 400 });
  });
});
