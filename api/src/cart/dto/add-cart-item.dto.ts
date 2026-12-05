import { IsInt, IsUUID, Max, Min } from 'class-validator';

export class AddCartItemDto {
  @IsUUID('4', { message: 'Invalid product ID format' })
  productId: string;

  @IsInt({ message: 'Quantity must be an integer' })
  @Min(1, { message: 'Quantity must be at least 1' })
  @Max(99_999_999, {
    message: 'Quantity must not exceed 99999999',
  })
  quantity: number;
}
