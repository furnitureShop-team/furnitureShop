import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { trimString } from '../../common/utils/trim-string.transform.js';
import { IsHttpUrlOrInternalPath } from './banner-link.validator.js';

export class CreateBannerDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  @IsUrl(
    {
      protocols: ['http', 'https'],
      require_protocol: true,
      require_tld: false,
    },
    { message: 'Banner image must be an HTTP(S) URL' },
  )
  image?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(255)
  alt?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(2048)
  @IsHttpUrlOrInternalPath()
  link?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @Transform(({ value }) => (value === 'null' ? null : value))
  @IsISO8601()
  startsAt?: string | null;

  @IsOptional()
  @Transform(({ value }) => (value === 'null' ? null : value))
  @IsISO8601()
  endsAt?: string | null;
}
