import { IsIn, IsOptional } from 'class-validator';
import { ABOUT_LOCALES, type AboutLocale } from '../about.types.js';

export class GetAboutQueryDto {
  @IsOptional()
  @IsIn([...ABOUT_LOCALES])
  locale?: AboutLocale;
}
