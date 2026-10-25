import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class TransferUnitsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  barcodes: string[];

  @IsUUID()
  destinationWarehouseId: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
