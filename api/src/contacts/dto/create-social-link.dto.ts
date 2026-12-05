import { SocialPlatform } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { trimString } from '../../common/utils/trim-string.transform.js';
import { IsHttpUrl } from './is-http-url.validator.js';

export class CreateSocialLinkDto {
  @IsEnum(SocialPlatform)
  platform: SocialPlatform;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  @IsHttpUrl()
  url: string;
}
