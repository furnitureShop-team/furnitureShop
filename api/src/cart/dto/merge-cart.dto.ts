import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsObject,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

class MergeCartEntryDto {
  @IsUUID('4', { message: 'Invalid product ID format' })
  productId: string;

  @IsInt({ message: 'Quantity must be an integer' })
  @Min(1, { message: 'Quantity must be at least 1' })
  @Max(1000, { message: 'Quantity must not exceed 1000' })
  quantity: number;
}

export class MergeCartDto {
  @IsArray({ message: 'Items must be an array' })
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => MergeCartEntryDto)
  items: MergeCartEntryDto[];
}
