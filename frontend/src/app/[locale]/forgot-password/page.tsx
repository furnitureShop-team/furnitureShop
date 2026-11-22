'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from '@/i18n/navigation';
import { requestPasswordReset } from '@/lib/authRecoveryApi';

export default function ForgotPasswordPage() {
  const t = useTranslations('auth.forgotPassword');
  const tv = useTranslations('auth.validation');
  const [sent, setSent] = useState(false);
  const [requestError, setRequestError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const schema = z.object({ email: z.string().email(tv('email')).max(320) });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
  });

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setIsSubmitting(true);
    setRequestError(false);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch {
      setRequestError(true);
    } finally {
      setIsSubmitting(false);
    }
  });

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
            <Link
              href="/login"
              className="inline-block font-bold text-charcoal hover:underline"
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
