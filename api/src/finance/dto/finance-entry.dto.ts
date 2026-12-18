import { PartialType } from '@nestjs/mapped-types';
import { FinanceEntryType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trimString } from '../../common/utils/trim-string.transform.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
// Positive amount with up to 10 integer digits and 2 decimals (DECIMAL(12, 2)).
const AMOUNT = /^(?!0+(?:\.0{1,2})?$)\d{1,10}(?:\.\d{1,2})?$/;

const toAmountString = ({ value }: { value: unknown }) =>
  typeof value === 'number' ? String(value) : value;

export class CreateFinanceEntryDto {
  @IsEnum(FinanceEntryType, { message: 'type must be one of: INCOME, EXPENSE' })
  type: FinanceEntryType;

  @Transform(toAmountString)
  @IsString({ message: 'amount must be a number' })
  @Matches(AMOUNT, {
    message:
      'amount must be greater than 0, with up to 10 digits and 2 decimal places',
  })
  amount: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'description must not be empty' })
  @MaxLength(300)
  description: string;

  @Matches(DATE_ONLY, {
    message: 'occurredOn must be a date in YYYY-MM-DD format',
  })
  @IsDateString(
    { strict: true },
    { message: 'occurredOn must be a valid date' },
  )
  occurredOn: string;
}

export class UpdateFinanceEntryDto extends PartialType(CreateFinanceEntryDto, {
  skipNullProperties: false,
}) {}

export class FinanceEntriesQueryDto {
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'from must be a date in YYYY-MM-DD format' })
  @IsDateString({ strict: true }, { message: 'from must be a valid date' })
  from?: string;

  @IsOptional()
  @Matches(DATE_ONLY, { message: 'to must be a date in YYYY-MM-DD format' })
  @IsDateString({ strict: true }, { message: 'to must be a valid date' })
  to?: string;

  @IsOptional()
  @IsEnum(FinanceEntryType, { message: 'type must be one of: INCOME, EXPENSE' })
  type?: FinanceEntryType;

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
