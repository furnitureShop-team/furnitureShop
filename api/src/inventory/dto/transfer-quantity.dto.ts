import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class TransferQuantityDto {
  @IsUUID()
  productId: string;

  @IsUUID()
  sourceWarehouseId: string;

  @IsUUID()
  destinationWarehouseId: string;

  @IsInt()
  @Min(1)
  @Max(500)
  quantity: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
