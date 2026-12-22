import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { trimString } from '../../common/utils/trim-string.transform.js';

export class LocalizedTextDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  ru: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  ky: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  en: string;
}

export class PartialLocalizedTextDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  ru?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  ky?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(3000)
  en?: string;
}
