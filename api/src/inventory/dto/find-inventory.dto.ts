import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  IsDateString,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto.js';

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

export class FindInventoryDto extends PaginationQueryDto {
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
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

}

export class FindMovementsDto extends PaginationQueryDto {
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
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;

}
