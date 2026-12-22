import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { ResetPasswordForm } from './ResetPasswordForm';
import { privateSegmentMetadata } from '@/lib/seo/metadata';

export const generateMetadata = privateSegmentMetadata('resetPassword');

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const resetToken = typeof token === 'string' ? token : undefined;
  if (!resetToken) {
    const locale = await getLocale();
    redirect({ href: '/forgot-password', locale });
  }

  return <ResetPasswordContent token={resetToken!} />;
}

async function ResetPasswordContent({ token }: { token: string }) {
  const t = await getTranslations('auth.resetPassword');

  return (
    <main className="flex min-h-[calc(100vh-80px)] items-center justify-center bg-bone px-4 py-12">
      <section className="w-full max-w-md rounded-2xl border border-gray-100 bg-white p-8 shadow-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-charcoal">{t('title')}</h1>
          <p className="mt-2 text-sm text-gray-500">{t('description')}</p>
        </div>

        <ResetPasswordForm token={token} />
      </section>
    </main>
  );
}
