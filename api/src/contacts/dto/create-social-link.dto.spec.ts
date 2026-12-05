import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { SocialPlatform } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { CreateSocialLinkDto } from './create-social-link.dto.js';

describe('CreateSocialLinkDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validSocialLink = {
    platform: SocialPlatform.INSTAGRAM,
    url: 'https://www.instagram.com/store',
  };

  const validate = (body: Record<string, unknown>) =>
    pipe.transform(body, {
      type: 'body',
      metatype: CreateSocialLinkDto,
    });

  it('accepts a complete HTTPS URL', async () => {
    await expect(validate(validSocialLink)).resolves.toBeInstanceOf(
      CreateSocialLinkDto,
    );
  });

  it.each([
    'httpsinstagram.com/review189',
    'https:/instagram.com/review189',
    'https:instagram.com/review189',
    'instagram.com/review189',
    '//instagram.com/review189',
  ])('rejects a URL without a complete HTTP(S) prefix: %s', async (url) => {
    await expect(validate({ ...validSocialLink, url })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
