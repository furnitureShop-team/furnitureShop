import { ValidationPipe } from '@nestjs/common';
import { RegisterDto } from './register.dto.js';

describe('RegisterDto', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  it('normalizes email and username before validation', async () => {
    const result = await pipe.transform(
      {
        email: ' PERSON@EXAMPLE.COM ',
        username: ' shopper ',
        password: 'password123',
      },
      { type: 'body', metatype: RegisterDto, data: '' },
    );

    expect(result.email).toBe('person@example.com');
    expect(result.username).toBe('shopper');
  });

  it('rejects caller-supplied roles', async () => {
    expect(
      pipe.transform(
        {
          email: 'person@example.com',
          username: 'shopper',
          password: 'password123',
          role: 'ADMIN',
        },
        { type: 'body', metatype: RegisterDto, data: '' },
      ),
    ).rejects.toThrow();
  });
});
