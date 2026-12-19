import { ArrayMaxSize, IsArray } from 'class-validator';

export class MergeWishlistDto {
  @IsArray()
  @ArrayMaxSize(100)
  productIds: unknown[];
}
