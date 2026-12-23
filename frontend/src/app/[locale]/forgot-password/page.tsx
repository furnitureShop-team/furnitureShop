'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import axios from 'axios';
import { useLocale, useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from '@/i18n/navigation';
import {
  requestPasswordReset,
  verifyPasswordResetCode,
} from '@/lib/authRecoveryApi';
import { ResetPasswordForm } from '../reset-password/ResetPasswordForm';

export default function ForgotPasswordPage() {
  const locale = useLocale();
  const t = useTranslations('auth.forgotPassword');
  const tv = useTranslations('auth.validation');
  const [sent, setSent] = useState(false);
  const [requestedEmail, setRequestedEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeVerified, setCodeVerified] = useState(false);
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [codeError, setCodeError] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [requestError, setRequestError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const schema = z.object({ email: z.string().email(tv('email')).max(320) });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
  });

  useEffect(() => {
    if (secondsLeft <= 0) return;

    const timeout = window.setTimeout(
      () => setSecondsLeft((remaining) => Math.max(0, remaining - 1)),
      1000,
    );
    return () => window.clearTimeout(timeout);
  }, [secondsLeft]);

  const sendResetInstructions = async (email: string) => {
    setIsSubmitting(true);
    setRequestError(false);
    try {
      const result = await requestPasswordReset(email.trim(), locale);
      setRequestedEmail(email.trim());
      setCode('');
      setCodeVerified(false);
      setSent(true);
      setIsLocked(false);
      setSecondsLeft(result.resendAfterSeconds);
    } catch {
      setRequestError(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const onSubmit = form.handleSubmit(({ email }) =>
    sendResetInstructions(email),
  );
  const onResend = () => {
    const email = requestedEmail || form.getValues('email');
    if (email) void sendResetInstructions(email);
  };
  const onVerifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (code.length !== 8 || !requestedEmail) return;
    setIsVerifyingCode(true);
    setCodeError(false);
    setIsLocked(false);
    try {
      await verifyPasswordResetCode(requestedEmail, code);
      setCodeVerified(true);
    } catch (error) {
      setCodeError(true);
      setIsLocked(axios.isAxiosError(error) && error.response?.status === 429);
    } finally {
      setIsVerifyingCode(false);
    }
  };
  const formattedTime = `${Math.floor(secondsLeft / 60)}:${String(
    secondsLeft % 60,
  ).padStart(2, '0')}`;

  return (
    <main className="flex min-h-[calc(100vh-80px)] items-center justify-center bg-bone px-4 py-12">
      <section className="w-full max-w-md rounded-2xl border border-gray-100 bg-white p-8 shadow-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-charcoal">{t('title')}</h1>
          <p className="mt-2 text-sm text-gray-500">{t('description')}</p>
        </div>

        {sent ? (
          <div role="status" className="space-y-5 text-center">
            <p className="rounded-lg border border-green-100 bg-green-50 p-3 text-sm text-green-800">
              {t('sent')}
            </p>
            {requestError && (
              <p
                role="alert"
                className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-600"
              >
                {t('error')}
              </p>
            )}
            {codeVerified ? (
              <ResetPasswordForm email={requestedEmail} code={code} />
            ) : (
              <>
                <form onSubmit={onVerifyCode} className="space-y-4">
                  <div>
                    <label
                      htmlFor="reset-code"
                      className="mb-1.5 block text-sm font-semibold text-charcoal"
                    >
                      {t('code')}
                    </label>
                    <input
                      id="reset-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={8}
                      value={code}
                      onChange={(event) =>
                        setCode(
                          event.target.value.replace(/\D/g, '').slice(0, 8),
                        )
                      }
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-xl tracking-[0.4em] text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
                    />
                  </div>
                  {codeError && (
                    <p role="alert" className="text-sm text-red-600">
                      {isLocked ? t('locked') : t('invalidCode')}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={code.length !== 8 || isVerifyingCode}
                    className="w-full rounded-lg bg-brand px-4 py-3 text-sm font-bold text-charcoal shadow-sm transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isVerifyingCode ? t('checkingCode') : t('verifyCode')}
                  </button>
                </form>
                <p aria-live="polite" className="text-sm text-gray-600">
                  {secondsLeft > 0
                    ? t('resendIn', { time: formattedTime })
                    : t('resendReady')}
                </p>
                <button
                  type="button"
                  disabled={secondsLeft > 0 || isSubmitting}
                  onClick={onResend}
                  className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm font-bold text-charcoal transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? t('submitting') : t('resend')}
                </button>
              </>
            )}
            <Link
              href="/login"
              className="inline-block text-sm font-semibold text-charcoal hover:underline"
            >
              {t('backToLogin')}
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            <div>
              <label
                htmlFor="reset-email"
                className="mb-1.5 block text-sm font-semibold text-charcoal"
              >
                {t('email')}
              </label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                placeholder={t('emailPlaceholder')}
                {...form.register('email')}
                className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
              />
              {form.formState.errors.email && (
                <p
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-red-500"
                >
                  {form.formState.errors.email.message}
                </p>
              )}
            </div>

            {requestError && (
              <p
                role="alert"
                className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-600"
              >
                {t('error')}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-brand px-4 py-3 text-sm font-bold text-charcoal shadow-sm transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? t('submitting') : t('submit')}
            </button>
            <p className="text-center">
              <Link
                href="/login"
                className="text-sm font-semibold text-charcoal hover:underline"
              >
                {t('backToLogin')}
              </Link>
            </p>
          </form>
        )}
      </section>
    </main>
  );
}
