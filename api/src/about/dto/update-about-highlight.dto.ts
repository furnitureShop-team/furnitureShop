import { Type } from 'class-transformer';
import {
  IsInt,
  IsObject,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PartialLocalizedTextDto } from './localized-text.dto.js';

export class UpdateAboutHighlightDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => PartialLocalizedTextDto)
  title?: PartialLocalizedTextDto;

  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => PartialLocalizedTextDto)
  description?: PartialLocalizedTextDto;

  @ValidateIf((_, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
