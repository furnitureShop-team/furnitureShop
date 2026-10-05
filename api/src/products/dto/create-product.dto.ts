import type { Prisma } from '@prisma/client';
import { IsBoolean, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

export class CreateProductDto {
  @IsString({ message: 'Product name must be a string' })
  @IsNotEmpty({ message: 'Product name is required' })
  @MaxLength(255, { message: 'Product name must not exceed 255 characters' })
  name!: string;

  @IsString({ message: 'Product slug must be a string' })
  @IsNotEmpty({ message: 'Product slug is required' })
  @MaxLength(255, { message: 'Product slug must not exceed 255 characters' })
  slug!: string;

  @IsOptional()
  @IsString({ message: 'Product description must be a string' })
  description?: string;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Product price must be a number with up to 2 decimal places' },
  )
  @Min(0, { message: 'Product price must be greater than or equal to 0' })
  price!: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Old price must be a number with up to 2 decimal places' },
  )
  @Min(0, { message: 'Old price must be greater than or equal to 0' })
  oldPrice?: number;

  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Wholesale price must be a number with up to 2 decimal places' },
  )
  @Min(0, { message: 'Wholesale price must be greater than or equal to 0' })
  wholesalePrice?: number;

  @IsOptional()
  @IsString({ message: 'Currency must be a string' })
  @MaxLength(10, { message: 'Currency must not exceed 10 characters' })
  currency?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Stock must be a number' })
  @Min(0, { message: 'Stock must be greater than or equal to 0' })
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
  categoryId!: string;
}
