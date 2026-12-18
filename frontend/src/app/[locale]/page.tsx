import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ProductCard } from '@/components/ProductCard';
import Banner from '@/widgets/Banner/Banner';
import CategorySection from '@/widgets/CategorySection/CategorySection';
import NewArrivals from '@/widgets/NewArrivals/NewArrivals';
import {
  getProducts,
  getCategories,
  getActiveBanners,
} from '@/lib/serverApi.ts';
import {
  getImageRemotePatterns,
  prepareBannerImage,
} from '@/lib/imageRemotePatterns';
import Image from 'next/image';
import { buildPageMetadata, pageLocale } from '@/lib/seo/metadata';

const imageRemotePatterns = getImageRemotePatterns();

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await pageLocale(params);
  const seo = await getTranslations({ locale, namespace: 'Seo.home' });
  return buildPageMetadata({
    locale,
    path: '/',
    title: seo('title'),
    absoluteTitle: true,
    description: seo('description'),
  });
}

export default async function Home() {
  const [t, requestedLocale] = await Promise.all([
    getTranslations(),
    getLocale(),
  ]);
  const locale = requestedLocale as 'ru' | 'ky' | 'en';

  const results = await Promise.allSettled([
    getProducts({ new: true, limit: 4, locale }),
    getProducts({ sale: true, limit: 4, locale }),
    getCategories(locale),
    getActiveBanners(),
  ]);

  const [
    newProductsResult,
    saleProductsResult,
    categoriesResult,
    bannersResult,
  ] = results;

  const newProducts =
    newProductsResult.status === 'fulfilled' ? newProductsResult.value : [];
  const saleProducts =
    saleProductsResult.status === 'fulfilled' ? saleProductsResult.value : [];
  const categories =
    categoriesResult.status === 'fulfilled' ? categoriesResult.value : [];
  const banners =
    bannersResult.status === 'fulfilled'
      ? bannersResult.value.map((banner) => ({
          ...banner,
          ...prepareBannerImage(banner.image, imageRemotePatterns),
        }))
      : [];

  if (newProductsResult.status === 'rejected') {
    console.error('Failed to load new arrivals:', newProductsResult.reason);
  }
  if (saleProductsResult.status === 'rejected') {
    console.error('Failed to load sale products:', saleProductsResult.reason);
  }
  if (categoriesResult.status === 'rejected') {
    console.error('Failed to load categories:', categoriesResult.reason);
  }
  if (bannersResult.status === 'rejected') {
    console.error('Failed to load banners:', bannersResult.reason);
  }

  return (
    <div className="bg-bone text-charcoal min-h-screen">
      <section className="relative flex h-[85svh] min-h-[28rem] items-center justify-center overflow-hidden">
        <Image
          src="https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?q=80&w=2000"
          alt={t('Hero.title')}
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />

        <div className="absolute inset-0 bg-black/50" />

        <div className="relative z-10 mx-auto w-full max-w-4xl px-4 text-center text-white">
          <h1 className="mx-auto mb-5 max-w-4xl text-[clamp(2.5rem,6vw,4.5rem)] font-bold leading-[1.08] tracking-tight">
            {t('Hero.title')}
          </h1>

          <p className="mx-auto mb-7 max-w-3xl text-base font-light leading-relaxed text-gray-200 sm:text-lg lg:mb-10 lg:text-xl">
            {t('Hero.subtitle')}
          </p>

          <Link
            href="/catalog"
            className="inline-block transform rounded-full bg-brand px-6 py-3 font-medium text-charcoal shadow-lg transition-all hover:scale-105 hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 sm:px-8 sm:py-4"
          >
            {t('Hero.cta')}
          </Link>
        </div>
      </section>

      <Banner banners={banners} />

      {categories.length > 0 && (
        <CategorySection
          categories={categories}
          title={t('Categories.title')}
        />
      )}

      <NewArrivals products={newProducts} />

      {saleProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="flex flex-col gap-4 sm:flex-row sm:justify-between sm:items-end mb-10">
            <div>
              <h2 className="text-3xl font-bold mb-2">{t('Sale.title')}</h2>
              <p className="text-gray-500">{t('Sale.subtitle')}</p>
            </div>
            <Link
              href="/catalog?sale=true"
              className="text-brand font-medium hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
              {t('Sale.viewAll')}
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {saleProducts.slice(0, 4).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {newProducts.length === 0 && saleProducts.length === 0 && (
        <section className="max-w-7xl mx-auto px-4 py-20 text-center">
          <p className="text-gray-500 text-lg">{t('Empty.message')}</p>
        </section>
      )}
    </div>
  );
}
