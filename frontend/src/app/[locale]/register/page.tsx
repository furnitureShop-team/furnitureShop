'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuthStore } from '@/store/useAuthStore';
import { useRouter, Link } from '@/i18n/navigation';
import GoogleSignIn from '@/components/GoogleSignIn';

function RegisterForm() {
  const t = useTranslations('auth.register');
  const tv = useTranslations('auth.validation');
  const router = useRouter();
  const searchParams = useSearchParams();

  const registerUser = useAuthStore((s) => s.register);
  const isLoading = useAuthStore((s) => s.isLoading);
  const apiError = useAuthStore((s) => s.error);
  const clearError = useAuthStore((s) => s.clearError);

  const schema = z
    .object({
      email: z.string().email(tv('email')).max(320),
      username: z.string().min(3, tv('usernameMin')).max(64, tv('usernameMax')),
      displayName: z.string().max(120).optional().or(z.literal('')),
      password: z.string().min(8, tv('passwordMin')).max(72),
      confirmPassword: z.string(),
    })
    .refine((d) => d.password === d.confirmPassword, {
      path: ['confirmPassword'],
      message: tv('passwordMismatch'),
    });

  type FormValues = z.infer<typeof schema>;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: '',
      username: '',
      displayName: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    clearError();
    const success = await registerUser({
      email: values.email.trim(),
      username: values.username.trim(),
      password: values.password,
      ...(values.displayName?.trim()
        ? { displayName: values.displayName.trim() }
        : {}),
    });

    if (success) {
      const redirect = searchParams.get('redirect');
      router.replace(redirect && redirect.startsWith('/') ? redirect : '/');
    }
  });

  return (
    <div className="flex min-h-[calc(100vh-80px)] items-center justify-center bg-bone px-4 py-8 sm:py-12">
      <div className="w-full max-w-md rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-8">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-charcoal">{t('title')}</h1>
          <p className="mt-2 text-sm text-gray-500">
            {t('hasAccount')}{' '}
            <Link
              href="/login"
              className="font-bold text-charcoal hover:underline"
            >
              {t('loginLink')}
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
            label={t('email')}
            error={form.formState.errors.email?.message}
          >
            <input
              type="email"
              autoComplete="email"
              {...form.register('email')}
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
              placeholder={t('emailPlaceholder')}
            />
          </Field>

          <Field
            label={t('username')}
            error={form.formState.errors.username?.message}
          >
            <input
              type="text"
              autoComplete="username"
              {...form.register('username')}
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
              placeholder={t('usernamePlaceholder')}
            />
          </Field>

          <Field
            label={t('displayName')}
            error={form.formState.errors.displayName?.message}
          >
            <input
              type="text"
              autoComplete="name"
              {...form.register('displayName')}
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
              placeholder={t('displayNamePlaceholder')}
            />
          </Field>

          <Field
            label={t('password')}
            error={form.formState.errors.password?.message}
          >
            <input
              type="password"
              autoComplete="new-password"
              {...form.register('password')}
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
              placeholder="••••••••"
            />
          </Field>

          <Field
            label={t('confirmPassword')}
            error={form.formState.errors.confirmPassword?.message}
          >
            <input
              type="password"
              autoComplete="new-password"
              {...form.register('confirmPassword')}
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-charcoal outline-none transition-all placeholder:text-gray-400 focus:border-brand focus:ring-1 focus:ring-brand"
              placeholder="••••••••"
            />
          </Field>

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

export default function RegisterPage() {
  const t = useTranslations('auth');

  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-80px)] items-center justify-center bg-bone">
          {t('loading')}
        </div>
      }
    >
      <RegisterForm />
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
