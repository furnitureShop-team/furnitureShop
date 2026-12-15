'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuthStore } from '@/store/useAuthStore';
import { Link } from '@/i18n/navigation';
import { getSafeReturnPath } from '@/lib/safeAuthRedirect';
import { routing } from '@/i18n/routing';
import GoogleSignIn from '@/components/GoogleSignIn';

function LoginForm() {
  const t = useTranslations('auth.login');
  const tv = useTranslations('auth.validation');
  const router = useRouter();
  const locale = useLocale() as (typeof routing.locales)[number];
  const searchParams = useSearchParams();

  const loginUser = useAuthStore((s) => s.login);
  const isLoading = useAuthStore((s) => s.isLoading);
  const apiError = useAuthStore((s) => s.error);
  const clearError = useAuthStore((s) => s.clearError);

  useEffect(() => {
    clearError();
  }, [clearError]);

  const schema = z.object({
    identifier: z.string().min(1, tv('required')),
    password: z.string().min(1, tv('required')),
  });

  type FormValues = z.infer<typeof schema>;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { identifier: '', password: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    clearError();
    const identifier = values.identifier.trim();
    const isEmail = identifier.includes('@');

    const success = await loginUser({
      ...(isEmail ? { email: identifier } : { username: identifier }),
      password: values.password,
    });

    if (success) {
      const user = useAuthStore.getState().user;

      const requestedReturn =
        searchParams.get('returnTo') ?? searchParams.get('redirect');

      const fallback =
        user?.role === 'WAREHOUSE'
          ? `/${locale}/admin/warehouse`
          : `/${locale}`;

      const destination = requestedReturn
        ? getSafeReturnPath(requestedReturn, locale)
        : fallback;

      router.replace(destination);
    }
  });

  return (
    <div className="flex min-h-[calc(100vh-80px)] items-center justify-center bg-bone px-4 py-8 sm:py-12">
      <div className="w-full max-w-md rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-charcoal">{t('title')}</h1>
          <p className="mt-2 text-sm text-gray-500">
            {t('noAccount')}{' '}
            <Link
              href="/register"
              className="font-bold text-charcoal hover:underline"
            >
              {t('registerLink')}
            </Link>
          </p>
        </div>

        <form
          onSubmit={onSubmit}
          noValidate
          aria-busy={isLoading}
          className="space-y-5"
        >
          <Field
            label={t('identifier')}
            error={form.formState.errors.identifier?.message}
          >
            <input
              type="text"
              autoComplete="username"
              {...form.register('identifier')}
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
              placeholder={t('identifierPlaceholder')}
            />
          </Field>

          <Field
            label={t('password')}
            error={form.formState.errors.password?.message}
          >
            <input
              type="password"
              autoComplete="current-password"
              {...form.register('password')}
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
              placeholder="••••••••"
            />
          </Field>

          <div className="-mt-2 text-right">
            <Link
              href="/forgot-password"
              className="text-sm font-semibold text-charcoal hover:underline"
            >
              {t('forgotPasswordLink')}
            </Link>
          </div>

          {apiError && (
            <div
              role="alert"
              className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-600"
            >
              {apiError}
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-lg bg-brand px-4 py-3 text-sm font-bold text-charcoal shadow-sm transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoading ? t('submitting') : t('submit')}
          </button>
        </form>

        <GoogleSignIn />
      </div>
    </div>
  );
}

export default function LoginPage() {
  const t = useTranslations('auth');

  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-80px)] items-center justify-center bg-bone">
          {t('loading')}
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-sm font-semibold text-charcoal mb-1.5">
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="text-xs text-red-500 font-medium mt-1.5">
          {error}
        </p>
      )}
    </div>
  );
}
