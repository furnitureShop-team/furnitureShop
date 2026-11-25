import { vi } from 'vitest';

const mailerMocks = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}));

vi.mock('nodemailer', () => ({
  default: { createTransport: mailerMocks.createTransport },
}));

import { PasswordResetEmailService } from './password-reset-email.service.js';

describe('PasswordResetEmailService', () => {
  let service: PasswordResetEmailService;

  beforeEach(() => {
    vi.clearAllMocks();
    mailerMocks.createTransport.mockReturnValue({
      sendMail: mailerMocks.sendMail,
    });
    vi.stubEnv('SMTP_HOST', 'localhost');
    vi.stubEnv('SMTP_PORT', '1025');
    vi.stubEnv('SMTP_SECURE', 'false');
    vi.stubEnv('SMTP_FROM', 'Furniture Shop <no-reply@example.test>');
    vi.stubEnv('SMTP_USER', '');
    vi.stubEnv('SMTP_PASSWORD', '');
    service = new PasswordResetEmailService();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('sends a localized reset link with its 10-minute expiry through the configured sandbox', async () => {
    const resetUrl =
      'http://localhost:3000/ky/reset-password?token=secure-token';
    const code = '00123456';

    await service.sendPasswordResetEmail(
      'person@example.com',
      resetUrl,
      code,
      'ky',
    );

    expect(mailerMocks.createTransport).toHaveBeenCalledWith({
      host: 'localhost',
      port: 1025,
      secure: false,
    });
    expect(mailerMocks.sendMail).toHaveBeenCalledWith({
      from: 'Furniture Shop <no-reply@example.test>',
      to: 'person@example.com',
      subject: 'Furniture Shop сырсөзүн калыбына келтирүү',
      text: expect.stringContaining(code),
      html: expect.stringContaining(resetUrl),
    });
    expect(mailerMocks.sendMail.mock.calls[0][0].text).toContain('2 мүнөт');
    expect(mailerMocks.sendMail.mock.calls[0][0].html).toContain(code);
    expect(mailerMocks.sendMail.mock.calls[0][0].html).toContain(
      'Жаңы сырсөз түзүү',
    );
  });

  it('enables SMTP authentication only when both credentials are set', async () => {
    vi.stubEnv('SMTP_USER', 'sandbox-user');
    vi.stubEnv('SMTP_PASSWORD', 'sandbox-password');

    await service.sendPasswordResetEmail(
      'person@example.com',
      'https://shop.example/ru/reset-password?token=secure-token',
      '12345678',
      'ru',
    );

    expect(mailerMocks.createTransport).toHaveBeenCalledWith({
      host: 'localhost',
      port: 1025,
      secure: false,
      auth: { user: 'sandbox-user', pass: 'sandbox-password' },
    });
  });
});
