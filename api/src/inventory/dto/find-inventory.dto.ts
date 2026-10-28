import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

const unitStatuses = [
  'IN_STOCK',
  'RESERVED',
  'SOLD',
  'WRITTEN_OFF',
  'LOST',
] as const;
const movementTypes = [
  'OPENING_BALANCE',
  'RECEIVED',
  'TRANSFERRED',
  'RESERVED',
  'RELEASED',
  'SOLD',
  'WRITTEN_OFF',
  'LOST',
] as const;

export class FindInventoryDto {
  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsOptional()
  @IsIn(unitStatuses)
  status?: (typeof unitStatuses)[number];

  @IsOptional()
  @IsString()
  barcode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}

export class FindMovementsDto {
  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsOptional()
  @IsString()
  barcode?: string;

  @IsOptional()
  @IsIn(movementTypes)
  type?: (typeof movementTypes)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}
