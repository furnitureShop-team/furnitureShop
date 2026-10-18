import type { Prisma } from '@prisma/client';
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

export class CreateProductDto {
  @IsString({ message: 'Product name must be a string' })
  @IsNotEmpty({ message: 'Product name is required' })
  @MaxLength(255, { message: 'Product name must not exceed 255 characters' })
  name: string;

  @IsString({ message: 'Product slug must be a string' })
  @IsNotEmpty({ message: 'Product slug is required' })
  @MaxLength(255, { message: 'Product slug must not exceed 255 characters' })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'Product slug must contain lowercase letters or numbers separated by single hyphens',
  })
  slug: string;

  @IsOptional()
  @IsString({ message: 'Product description must be a string' })
  description?: string;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Product price must be a number with up to 2 decimal places' },
  )
  @Min(0, { message: 'Product price must be greater than or equal to 0' })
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
  @Min(0, { message: 'Old price must be greater than or equal to 0' })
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
  @Min(0, { message: 'Wholesale price must be greater than or equal to 0' })
  @IsPositive()
  @Max(99_999_999.99, {
    message: 'Product Wholesale price must not exceed 99999999.99',
  })
  wholesalePrice?: number;

  @IsOptional()
  @IsString({ message: 'Currency must be a string' })
  @MaxLength(10, { message: 'Currency must not exceed 10 characters' })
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

  @IsOptional()
  @IsBoolean({ message: 'isNew must be a boolean' })
  isNew?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'isHit must be a boolean' })
  isHit?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'isSale must be a boolean' })
  isSale?: boolean;

  @IsString({ message: 'Category ID must be a string' })
  @IsNotEmpty({ message: 'Category ID is required' })
  categoryId: string;
}
