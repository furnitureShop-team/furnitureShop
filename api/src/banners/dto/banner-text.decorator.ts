import { applyDecorators } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * Optional banner text (subtitle, button text, translations): trimmed, and an
 * empty value is stored as null so the Russian base text is used instead.
 */
export function OptionalBannerText(maxLength: number) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => {
      if (typeof value !== 'string') return value;
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    }),
    IsOptional(),
    IsString(),
    MaxLength(maxLength),
  );
}

export const BANNER_TRANSLATION_FIELDS = [
  'titleKy',
  'titleEn',
  'subtitle',
  'subtitleKy',
  'subtitleEn',
  'buttonText',
  'buttonTextKy',
  'buttonTextEn',
  'altKy',
  'altEn',
] as const;
