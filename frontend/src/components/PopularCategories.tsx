import Link from 'next/link';
import { getCategories } from '@/lib/serverApi.ts';

export const PopularCategories = async () => {
  const categories = await getCategories();

  if (!categories || categories.length === 0) {
    return null;
  }

  const displayCategories = categories.slice(0, 4);

  const fallbackImages = [
    '/images/categories/sofas.jpg',
    '/images/categories/tables.jpg',
    '/images/categories/wardrobes.jpg',
    '/images/categories/office.jpg',
  ];

  return (
    <section className="my-12 w-full max-w-7xl mx-auto px-4">
      <h2 className="text-2xl md:text-3xl font-bold text-center mb-8">
        Популярные категории
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {displayCategories.map((cat, index) => {
          const imageUrl =
            cat.image || fallbackImages[index % fallbackImages.length];

          return (
            <Link
              key={cat.id}
              href={`/catalog?categorySlug=${cat.slug}`}
              className="group relative h-64 rounded-2xl overflow-hidden bg-gray-200 shadow-md transition-transform hover:-translate-y-1"
            >
              <div
                className="absolute inset-0 bg-cover bg-center transition-transform duration-300 group-hover:scale-105"
                style={{ backgroundImage: `url(${imageUrl})` }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

              <div className="absolute bottom-4 left-4 right-4">
                <span className="text-white text-lg font-semibold tracking-wide">
                  {cat.name}
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
};
