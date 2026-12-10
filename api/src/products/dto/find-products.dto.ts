import { Transform, Type, type TransformFnParams } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  NotContains,
  ValidateIf,
} from 'class-validator';
import { LocaleQueryDto } from '../../common/dto/locale-query.dto.js';

function normalizeBooleanQuery({ value }: TransformFnParams): unknown {
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
}

export class FindProductsDto extends LocaleQueryDto {
  @Transform(
    ({ value }: TransformFnParams) =>
      typeof value === 'string' ? value.trim() : value,
    { toClassOnly: true },
  )
  @ValidateIf((_, value) => value !== undefined)
  @IsString({ message: 'search must be a string' })
  @NotContains('\u0000', { message: 'search must not contain a NUL character' })
  @Length(2, 100, {
    message: 'search must contain between 2 and 100 characters',
  })
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page must be an integer' })
  @Min(1, { message: 'page must be at least 1' })
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit must be an integer' })
  @Min(1, { message: 'limit must be at least 1' })
  @Max(100, { message: 'limit must not exceed 100' })
  limit?: number = 25;

  @Transform(normalizeBooleanQuery, { toClassOnly: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean({ message: 'sale must be one of: true, false, 1, 0' })
  sale?: boolean;

  @Transform(normalizeBooleanQuery, { toClassOnly: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean({ message: 'new must be one of: true, false, 1, 0' })
  new?: boolean;

  @Transform(normalizeBooleanQuery, { toClassOnly: true })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean({ message: 'hit must be one of: true, false, 1, 0' })
  hit?: boolean;

  @IsOptional()
  @IsString({ message: 'categoryId must be a string' })
  categoryId?: string;

  @IsOptional()
  @IsString({ message: 'categorySlug must be a string' })
  categorySlug?: string;
}
