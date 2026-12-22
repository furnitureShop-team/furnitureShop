import type { Category } from '@/types/category';
import { Link } from '@/i18n/navigation';
import {
  getImageRemotePatterns,
  prepareBannerImage,
} from '@/lib/imageRemotePatterns';
import Image from 'next/image';

interface CategorySectionProps {
  categories: Category[];
  title: string;
}

const imageRemotePatterns = getImageRemotePatterns();

const DEFAULT_CATEGORY_IMAGES = [
  'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?q=80&w=800',
  'https://images.unsplash.com/photo-1595515106969-1ce29566ff1c?q=80&w=800',
  'https://images.unsplash.com/photo-1503602642458-232111445657?q=80&w=800',
  'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?q=80&w=800',
];

export default function CategorySection({
  categories,
  title,
}: CategorySectionProps) {
  const visibleCategories = categories
    .filter((category) => category.name.trim() && category.slug.trim())
    .slice(0, 4);

  if (visibleCategories.length === 0) {
    return null;
  }

  return (
    <section
      id="categories"
      className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8"
    >
      <h2 className="mb-10 text-center text-3xl font-bold">{title}</h2>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
        {visibleCategories.map((category, index) => {
          // Category images may point to any host; next/image throws on hosts
          // outside the allowlist unless optimization is disabled.
          const { image, unoptimized } = prepareBannerImage(
            category.image ?? '',
            imageRemotePatterns,
          );

          return (
            <Link
              key={category.id}
              href={`/catalog?categorySlug=${category.slug}`}
              className="group relative h-48 cursor-pointer overflow-hidden rounded-2xl shadow-sm transition-all duration-300 hover:shadow-xl sm:h-64"
            >
              <Image
                src={
                  image ??
                  DEFAULT_CATEGORY_IMAGES[
                    index % DEFAULT_CATEGORY_IMAGES.length
                  ]
                }
                alt={category.name}
                fill
                unoptimized={unoptimized}
                sizes="(max-width: 768px) 50vw, 25vw"
                className="object-cover transition-transform duration-500 group-hover:scale-110"
              />

              <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/20 to-transparent" />
              <span className="absolute bottom-4 left-4 text-xl font-semibold tracking-wide text-white">
                {category.name}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
