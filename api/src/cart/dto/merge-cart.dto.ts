import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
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
  @Max(99_999_999, {
    message: 'Quantity must not exceed 99999999',
  })
  quantity: number;
}

export class MergeCartDto {
  @IsArray({ message: 'Items must be an array' })
  @ValidateNested({ each: true })
  @Type(() => MergeCartEntryDto)
  items: MergeCartEntryDto[];
}
