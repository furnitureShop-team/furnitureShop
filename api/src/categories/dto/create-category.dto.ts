import { CategorySegment } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  ValidateIf,
} from 'class-validator';
import { trimString } from '../../common/utils/trim-string.transform.js';

export class CreateCategoryDto {
  @Transform(trimString)
  @IsString({ message: 'Category name must be a string' })
  @IsNotEmpty({ message: 'Category name is required' })
  @MaxLength(255, { message: 'Category name must not exceed 255 characters' })
  name: string;

  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'Kyrgyz category name must be a string' })
  @MaxLength(255, {
    message: 'Kyrgyz category name must not exceed 255 characters',
  })
  nameKy?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'English category name must be a string' })
  @MaxLength(255, {
    message: 'English category name must not exceed 255 characters',
  })
  nameEn?: string;

  @Transform(trimString)
  @IsString({ message: 'Category slug must be a string' })
  @IsNotEmpty({ message: 'Category slug is required' })
  @MaxLength(255, { message: 'Category slug must not exceed 255 characters' })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'Category slug must contain lowercase letters or numbers separated by single hyphens',
  })
  slug: string;

  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'Category image must be a string' })
  @IsNotEmpty({
    message: 'Category image must not be blank',
  })
  @MaxLength(2048, {
    message: 'Category image must not exceed 2048 characters',
  })
  image?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsEnum(CategorySegment, {
    message: 'Category segment must be HOME, OFFICE or COMMON',
  })
  segment?: CategorySegment;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Transform(trimString)
  @IsString({ message: 'Parent ID must be a string' })
  @IsNotEmpty({ message: 'Parent ID cannot be empty' })
  parentId?: string | null;
}
