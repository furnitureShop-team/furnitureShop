import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  SendSupportMessageDto,
  StartConversationDto,
  UpdateSupportConversationDto,
} from './support.dto.js';

const pipe = new ValidationPipe({
  whitelist: true,
  transform: true,
  forbidNonWhitelisted: true,
});
const validate = (metatype: new () => object, body: unknown) =>
  pipe.transform(body, { type: 'body', metatype });

describe('support DTOs', () => {
  it('lets signed-in customers start without a name but refuses a blank one', async () => {
    await expect(
      validate(StartConversationDto, { message: 'Здравствуйте' }),
    ).resolves.toEqual({ message: 'Здравствуйте' });
    await expect(
      validate(StartConversationDto, { name: '   ', message: 'Здравствуйте' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('trims the name and the message', async () => {
    await expect(
      validate(StartConversationDto, {
        name: '  Азамат ',
        message: '  Есть диван?\nСерый  ',
      }),
    ).resolves.toEqual({ name: 'Азамат', message: 'Есть диван?\nСерый' });
  });

  it.each([
    ['a name with a line break', { name: 'А\nБ', message: 'x' }],
    ['a name longer than 60', { name: 'я'.repeat(61), message: 'x' }],
    ['a control character', { name: 'Азамат', message: 'x\u0007' }],
    [
      'a message longer than 2000',
      { name: 'Азамат', message: 'x'.repeat(2001) },
    ],
    ['an unknown field', { name: 'Азамат', message: 'x', userId: 'u' }],
  ])('rejects %s', async (_name, body) => {
    await expect(validate(StartConversationDto, body)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects an empty message', async () => {
    await expect(
      validate(SendSupportMessageDto, { body: ' \n ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts only known statuses and assignedToMe: true', async () => {
    await expect(
      validate(UpdateSupportConversationDto, { status: 'CLOSED' }),
    ).resolves.toEqual({ status: 'CLOSED' });
    await expect(
      validate(UpdateSupportConversationDto, { status: 'SPAM' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      validate(UpdateSupportConversationDto, { assignedToMe: false }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
