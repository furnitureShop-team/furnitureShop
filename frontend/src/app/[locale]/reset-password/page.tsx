import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ResetPasswordForm } from './ResetPasswordForm';

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const resetToken = typeof token === 'string' ? token : undefined;

  return <ResetPasswordContent token={resetToken} />;
}

async function ResetPasswordContent({ token }: { token?: string }) {
  const t = await getTranslations('auth.resetPassword');

  return (
    <main className="flex min-h-[calc(100vh-80px)] items-center justify-center bg-bone px-4 py-12">
      <section className="w-full max-w-md rounded-2xl border border-gray-100 bg-white p-8 shadow-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-charcoal">{t('title')}</h1>
          <p className="mt-2 text-sm text-gray-500">{t('description')}</p>
        </div>

        {token ? (
          <ResetPasswordForm token={token} />
        ) : (
          <div role="alert" className="space-y-5 text-center">
            <p className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-600">
              {t('invalidLink')}
            </p>
            <Link
              href="/forgot-password"
              className="inline-block font-bold text-charcoal hover:underline"
            >
              {t('requestNewLink')}
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
