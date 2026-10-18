import { CategorySegment } from '@prisma/client';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  ValidateIf,
} from 'class-validator';

export class CreateCategoryDto {
  @IsString({ message: 'Category name must be a string' })
  @IsNotEmpty({ message: 'Category name is required' })
  @MaxLength(255, { message: 'Category name must not exceed 255 characters' })
  name: string;

  @IsString({ message: 'Category slug must be a string' })
  @IsNotEmpty({ message: 'Category slug is required' })
  @MaxLength(255, { message: 'Category slug must not exceed 255 characters' })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'Category slug must contain lowercase letters or numbers separated by single hyphens',
  })
  slug: string;

  @IsOptional()
  @IsString({ message: 'Category image must be a string' })
  image?: string;

  @IsOptional()
  @IsEnum(CategorySegment, {
    message: 'Category segment must be HOME, OFFICE or COMMON',
  })
  segment?: CategorySegment;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString({ message: 'Parent ID must be a string' })
  @IsNotEmpty({ message: 'Parent ID cannot be empty' })
  parentId?: string | null;
}
