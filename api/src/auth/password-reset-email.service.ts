import { Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';

type ResetLocale = 'ru' | 'ky' | 'en';

const EMAIL_COPY: Record<
  ResetLocale,
  { subject: string; body: (url: string) => string }
> = {
  ru: {
    subject: 'Восстановление пароля Furniture Shop',
    body: (url) =>
      `Чтобы задать новый пароль, откройте ссылку:\n${url}\n\nСсылка действительна 10 минут. Если вы не запрашивали восстановление пароля, просто проигнорируйте это письмо.`,
  },
  ky: {
    subject: 'Furniture Shop сырсөзүн калыбына келтирүү',
    body: (url) =>
      `Жаңы сырсөз коюу үчүн бул шилтемени ачыңыз:\n${url}\n\nШилтеме 10 мүнөткө чейин жарактуу. Эгер сырсөздү калыбына келтирүүнү сурабасаңыз, бул катты этибарга албаңыз.`,
  },
  en: {
    subject: 'Reset your Furniture Shop password',
    body: (url) =>
      `To choose a new password, open this link:\n${url}\n\nThis link expires in 10 minutes. If you did not request a password reset, you can ignore this email.`,
  },
};

@Injectable()
export class PasswordResetEmailService {
  async sendPasswordResetEmail(
    email: string,
    resetUrl: string,
    locale: ResetLocale,
  ): Promise<void> {
    const host = process.env.SMTP_HOST?.trim();
    const port = Number(process.env.SMTP_PORT || 1025);
    const from = process.env.SMTP_FROM?.trim();
    const secureValue = process.env.SMTP_SECURE?.trim().toLowerCase();
    const username = process.env.SMTP_USER?.trim();
    const password = process.env.SMTP_PASSWORD;

    if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('SMTP_HOST, SMTP_PORT, and SMTP_FROM must be configured');
    }
    if (secureValue && secureValue !== 'true' && secureValue !== 'false') {
      throw new Error('SMTP_SECURE must be true or false');
    }
    if (Boolean(username) !== Boolean(password)) {
      throw new Error(
        'SMTP_USER and SMTP_PASSWORD must be configured together',
      );
    }

    const copy = EMAIL_COPY[locale];
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: secureValue === 'true',
      ...(username && password
        ? { auth: { user: username, pass: password } }
        : {}),
    });

    await transport.sendMail({
      from,
      to: email,
      subject: copy.subject,
      text: copy.body(resetUrl),
    });
  }
}
