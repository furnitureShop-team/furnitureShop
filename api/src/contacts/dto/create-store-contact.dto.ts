import { StoreContactType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { trimString } from '../../common/utils/trim-string.transform.js';

export class CreateStoreContactDto {
  @IsEnum(StoreContactType)
  type: StoreContactType;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  value: string;

  @ValidateIf((_, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  sortOrder?: number;
}
