import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsBooleanString,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';

export class FindProductsDto {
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
