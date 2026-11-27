import { Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';

type ResetLocale = 'ru' | 'ky' | 'en';

type EmailCopy = {
  subject: string;
  heading: string;
  intro: string;
  codeLabel: string;
  linkLabel: string;
  fallbackLabel: string;
  expiry: string;
  ignore: string;
};

const EMAIL_COPY: Record<ResetLocale, EmailCopy> = {
  ru: {
    subject: 'Восстановление пароля Furniture Shop',
    heading: 'Сброс пароля',
    intro: 'Используйте одноразовый код или перейдите по кнопке ниже.',
    codeLabel: 'Ваш код подтверждения',
    linkLabel: 'Создать новый пароль',
    fallbackLabel: 'Если кнопка не открывается, скопируйте эту ссылку:',
    expiry: 'Код и ссылка действуют 2 минуты.',
    ignore:
      'Если вы не запрашивали сброс пароля, просто проигнорируйте это письмо.',
  },
  ky: {
    subject: 'Furniture Shop сырсөзүн калыбына келтирүү',
    heading: 'Сырсөздү жаңылоо',
    intro: 'Бир жолку кодду колдонуңуз же төмөнкү баскыч аркылуу өтүңүз.',
    codeLabel: 'Ырастоо кодуңуз',
    linkLabel: 'Жаңы сырсөз түзүү',
    fallbackLabel: 'Баскыч ачылбаса, бул шилтемени көчүрүңүз:',
    expiry: 'Код жана шилтеме 2 мүнөт жарактуу.',
    ignore: 'Эгер сырсөздү жаңылоону сурабасаңыз, бул катты этибарга албаңыз.',
  },
  en: {
    subject: 'Reset your Furniture Shop password',
    heading: 'Reset your password',
    intro: 'Use your one-time code or continue with the button below.',
    codeLabel: 'Your verification code',
    linkLabel: 'Create a new password',
    fallbackLabel: 'If the button does not work, copy this link:',
    expiry: 'The code and link expire in 2 minutes.',
    ignore:
      'If you did not request a password reset, you can ignore this email.',
  },
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });

@Injectable()
export class PasswordResetEmailService {
  async sendPasswordResetEmail(
    email: string,
    resetUrl: string,
    code: string,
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
    const safeUrl = escapeHtml(resetUrl);
    const safeCode = escapeHtml(code);
    const text = [
      copy.heading,
      '',
      copy.intro,
      `${copy.codeLabel}: ${code}`,
      `${copy.linkLabel}: ${resetUrl}`,
      copy.expiry,
      copy.ignore,
    ].join('\n');
    const html = `<!doctype html>
<html lang="${locale}">
  <body style="margin:0;background:#f3f1ec;color:#252a27;font-family:Arial,Helvetica,sans-serif;padding:32px 12px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;">
      <tr><td style="background:#26352e;padding:22px 32px;color:#ffffff;font-size:14px;font-weight:700;letter-spacing:2px;">FURNITURE SHOP</td></tr>
      <tr><td style="padding:36px 32px 16px;">
        <h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;color:#202923;">${escapeHtml(copy.heading)}</h1>
        <p style="margin:0;color:#66716b;font-size:15px;line-height:1.6;">${escapeHtml(copy.intro)}</p>
      </td></tr>
      <tr><td style="padding:12px 32px 24px;">
        <p style="margin:0 0 10px;color:#66716b;font-size:13px;">${escapeHtml(copy.codeLabel)}</p>
        <div style="border:1px solid #e5e8e3;border-radius:12px;background:#f7f8f5;padding:18px 12px;text-align:center;color:#26352e;font-size:30px;font-weight:700;letter-spacing:8px;font-variant-numeric:tabular-nums;">${safeCode}</div>
      </td></tr>
      <tr><td style="padding:0 32px 28px;text-align:center;">
        <a href="${safeUrl}" style="display:inline-block;border-radius:10px;background:#b7d1a7;padding:14px 24px;color:#202923;text-decoration:none;font-size:15px;font-weight:700;">${escapeHtml(copy.linkLabel)}</a>
      </td></tr>
      <tr><td style="padding:0 32px 28px;color:#66716b;font-size:13px;line-height:1.6;">
        <p style="margin:0 0 12px;">${escapeHtml(copy.expiry)}</p>
        <p style="margin:0 0 8px;">${escapeHtml(copy.fallbackLabel)}</p>
        <p style="margin:0 0 18px;word-break:break-all;"><a href="${safeUrl}" style="color:#526b4f;">${safeUrl}</a></p>
        <p style="margin:0;border-top:1px solid #eceeea;padding-top:16px;">${escapeHtml(copy.ignore)}</p>
      </td></tr>
    </table>
    <p style="max-width:560px;margin:16px auto 0;text-align:center;color:#89918c;font-size:12px;">Furniture Shop</p>
  </body>
</html>`;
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
      text,
      html,
    });
  }
}
