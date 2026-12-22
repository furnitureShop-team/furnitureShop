import { BannerPlacement } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { trimString } from '../../common/utils/trim-string.transform.js';
import {
  IsHttpsUrlOrInternalPath,
  IsPublicBannerImageUrl,
} from './banner-link.validator.js';
import { OptionalBannerText } from './banner-text.decorator.js';

export class CreateBannerDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(BannerPlacement)
  placement?: BannerPlacement;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @OptionalBannerText(255)
  titleKy?: string | null;

  @OptionalBannerText(255)
  titleEn?: string | null;

  @OptionalBannerText(500)
  subtitle?: string | null;

  @OptionalBannerText(500)
  subtitleKy?: string | null;

  @OptionalBannerText(500)
  subtitleEn?: string | null;

  @OptionalBannerText(60)
  buttonText?: string | null;

  @OptionalBannerText(60)
  buttonTextKy?: string | null;

  @OptionalBannerText(60)
  buttonTextEn?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  @IsPublicBannerImageUrl()
  image?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({
    message: 'Banner alt must not be blank',
  })
  @MaxLength(255)
  alt?: string;

  @OptionalBannerText(255)
  altKy?: string | null;

  @OptionalBannerText(255)
  altEn?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(2048)
  @IsHttpsUrlOrInternalPath()
  link?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsBoolean()
  isActive?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  sortOrder?: number;

  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/,
    { message: 'startsAt must be a valid ISO datetime with timezone' },
  )
  startsAt?: string | null;

  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/,
    { message: 'endsAt must be a valid ISO datetime with timezone' },
  )
  endsAt?: string | null;
}
