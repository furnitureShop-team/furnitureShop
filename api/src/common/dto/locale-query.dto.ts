import { IsIn, IsOptional } from 'class-validator';
import {
  supportedLocales,
  type SupportedLocale,
} from '../utils/localized-catalog-text.js';

export class LocaleQueryDto {
  @IsOptional()
  @IsIn(supportedLocales, {
    message: 'locale must be one of: ru, ky, en',
  })
  locale?: SupportedLocale;
}
