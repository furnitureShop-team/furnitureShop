import { Type } from 'class-transformer';
import { IsObject, ValidateIf, ValidateNested } from 'class-validator';
import { PartialLocalizedTextDto } from './localized-text.dto.js';

export class UpdateAboutDto {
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
}
