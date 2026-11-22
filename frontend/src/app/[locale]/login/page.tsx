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
    <div className="flex min-h-[calc(100vh-80px)] items-center justify-center bg-bone px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-charcoal">{t('title')}</h1>
          <p className="text-sm text-gray-500 mt-2">
            {t('noAccount')}{' '}
            <Link
              href="/register"
              className="text-charcoal font-bold hover:underline"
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
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm text-charcoal focus:border-brand focus:ring-1 focus:ring-brand outline-none transition-all placeholder:text-gray-400"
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
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm text-charcoal focus:border-brand focus:ring-1 focus:ring-brand outline-none transition-all placeholder:text-gray-400"
              placeholder="••••••••"
            />
          </Field>

          {apiError && (
            <div
              role="alert"
              className="p-3 bg-red-50 text-red-600 text-sm rounded-lg border border-red-100"
            >
              {apiError}
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-brand text-charcoal font-bold rounded-lg px-4 py-3 text-sm hover:bg-brand-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            {isLoading ? t('submitting') : t('submit')}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-80px)] items-center justify-center bg-bone">
          Загрузка...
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
