import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';
import { trimString } from '../../common/utils/trim-string.transform.js';
import { IsHttpUrlOrInternalPath } from './banner-link.validator.js';

export class CreateBannerDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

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
  image: string;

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
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
