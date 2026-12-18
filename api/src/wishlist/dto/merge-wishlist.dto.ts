import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class MergeWishlistDto {
  @IsArray()
  @ArrayMaxSize(100)
  productIds: unknown[];

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  deadline?: number;
}
