import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsBooleanString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class FindProductsDto {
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

  @Transform(
    ({ value }) => {
      if (value === 'true' || value === '1') {
        return true;
      }

      if (value === 'false' || value === '0') {
        return false;
      }

      return value;
    },
    { toClassOnly: true },
  )
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean({ message: 'sale must be one of: true, false, 1, 0' })
  sale?: boolean;

  @IsOptional()
  @IsBooleanString({ message: 'new must be a boolean string' })
  new?: string;

  @IsOptional()
  @IsBooleanString({ message: 'hit must be a boolean string' })
  hit?: string;

  @IsOptional()
  @IsString({ message: 'categoryId must be a string' })
  categoryId?: string;

  @IsOptional()
  @IsString({ message: 'categorySlug must be a string' })
  categorySlug?: string;
}
