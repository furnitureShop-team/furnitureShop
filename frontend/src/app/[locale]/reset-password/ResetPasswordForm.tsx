'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from '@/i18n/navigation';
import { resetPassword } from '@/lib/authRecoveryApi';

export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations('auth.resetPassword');
  const tv = useTranslations('auth.validation');
  const [success, setSuccess] = useState(false);
  const [requestError, setRequestError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const schema = z
    .object({
      password: z.string().min(8, tv('passwordMin')).max(72),
      confirmPassword: z.string(),
    })
    .refine((values) => values.password === values.confirmPassword, {
      path: ['confirmPassword'],
      message: tv('passwordMismatch'),
    });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setIsSubmitting(true);
    setRequestError(false);
    try {
      await resetPassword(token, password);
      setSuccess(true);
    } catch {
      setRequestError(true);
    } finally {
      setIsSubmitting(false);
    }
  });

  if (success) {
    return (
      <div role="status" className="space-y-5 text-center">
        <p className="rounded-lg border border-green-100 bg-green-50 p-3 text-sm text-green-800">
          {t('success')}
        </p>
        <Link
          href="/login"
          className="inline-block font-bold text-charcoal hover:underline"
        >
          {t('backToLogin')}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <PasswordField
        id="new-password"
        label={t('password')}
        autoComplete="new-password"
        error={form.formState.errors.password?.message}
        register={form.register('password')}
      />
      <PasswordField
        id="confirm-password"
        label={t('confirmPassword')}
        autoComplete="new-password"
        error={form.formState.errors.confirmPassword?.message}
        register={form.register('confirmPassword')}
      />

      {requestError && (
        <p
          role="alert"
          className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-600"
        >
          {t('invalidLink')}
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
          href="/forgot-password"
          className="text-sm font-semibold text-charcoal hover:underline"
        >
          {t('requestNewLink')}
        </Link>
      </p>
    </form>
  );
}

function PasswordField({
  id,
  label,
  autoComplete,
  error,
  register,
}: {
  id: string;
  label: string;
  autoComplete: string;
  error?: string;
  register: UseFormRegisterReturn;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-sm font-semibold text-charcoal"
      >
        {label}
      </label>
      <input
        id={id}
        type="password"
        autoComplete={autoComplete}
        {...register}
        className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
      />
      {error && (
        <p role="alert" className="mt-1.5 text-xs font-medium text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
