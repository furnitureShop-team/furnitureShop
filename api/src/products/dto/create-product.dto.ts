import type { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { trimString } from '../../common/utils/trim-string.transform.js';

export class CreateProductDto {
  @Transform(trimString)
  @IsString({ message: 'Product name must be a string' })
  @IsNotEmpty({ message: 'Product name is required' })
  @MaxLength(255, { message: 'Product name must not exceed 255 characters' })
  name: string;

  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'Kyrgyz product name must be a string' })
  @MaxLength(255, {
    message: 'Kyrgyz product name must not exceed 255 characters',
  })
  nameKy?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'English product name must be a string' })
  @MaxLength(255, {
    message: 'English product name must not exceed 255 characters',
  })
  nameEn?: string;

  @Transform(trimString)
  @IsString({ message: 'Product slug must be a string' })
  @IsNotEmpty({ message: 'Product slug is required' })
  @MaxLength(255, { message: 'Product slug must not exceed 255 characters' })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'Product slug must contain lowercase letters or numbers separated by single hyphens',
  })
  slug: string;

  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'Product description must be a string' })
  @MaxLength(5000, {
    message: 'Product description must not exceed 5000 characters',
  })
  description?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'Kyrgyz product description must be a string' })
  @MaxLength(5000, {
    message: 'Kyrgyz product description must not exceed 5000 characters',
  })
  descriptionKy?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'English product description must be a string' })
  @MaxLength(5000, {
    message: 'English product description must not exceed 5000 characters',
  })
  descriptionEn?: string;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Product price must be a number with up to 2 decimal places' },
  )
  @IsPositive()
  @Max(99_999_999.99, {
    message: 'Product price must not exceed 99999999.99',
  })
  price: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Old price must be a number with up to 2 decimal places' },
  )
  @IsPositive()
  @Max(99_999_999.99, {
    message: 'Product old price must not exceed 99999999.99',
  })
  oldPrice?: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Wholesale price must be a number with up to 2 decimal places' },
  )
  @IsPositive()
  @Max(99_999_999.99, {
    message: 'Product Wholesale price must not exceed 99999999.99',
  })
  wholesalePrice?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString({ message: 'Currency must be a string' })
  @Matches(/^[A-Z]{3}$/, {
    message:
      'Currency must be a three-letter uppercase code (for example, KGS)',
  })
  currency?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsInt({ message: 'Stock must be an integer' })
  @Min(0, { message: 'Stock must be greater than or equal to 0' })
  @Max(99_999_999, {
    message: 'Stock must not exceed 99999999',
  })
  stock?: number;

  @IsOptional()
  @IsObject({ message: 'Characteristics must be an object' })
  characteristics?: Prisma.InputJsonObject;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean({ message: 'isNew must be a boolean' })
  isNew?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean({ message: 'isHit must be a boolean' })
  isHit?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean({ message: 'isSale must be a boolean' })
  isSale?: boolean;

  @Transform(trimString)
  @IsString({ message: 'Category ID must be a string' })
  @IsNotEmpty({ message: 'Category ID is required' })
  categoryId: string;
}
