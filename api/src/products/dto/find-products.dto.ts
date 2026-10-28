import { IsBooleanString, IsOptional, IsString } from 'class-validator';

export class FindProductsDto {
  @IsOptional()
  @IsBooleanString({ message: 'sale must be a boolean string' })
  sale?: string;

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
