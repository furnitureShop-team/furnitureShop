import { getProducts } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { Link } from "@/i18n/navigation";

interface CatalogPageProps {
  searchParams: Promise<{ category?: string }>
}

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const { category } = await searchParams;
  const products = await getProducts();

  const filteredProducts = category
    ? products.filter((product) => product.category?.slug === category)
    : products;

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-charcoal sm:text-4xl">
          {category ? "Товары категории" : "Каталог мебели"}
        </h1>
        {category && (
          <Link
            href="/catalog"
            className="mt-3 inline-block text-sm text-gray-500 underline hover:text-charcoal"
          >
            Показать весь каталог
          </Link>
        )}
      </div>
      {filteredProducts.length === 0
        ? (<p className="text-gray-500">
        {category
          ? "В этой категории пока нет товаров."
          : "Товары пока отсутствуют."}
      </p>)
        : (<div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filteredProducts.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>)
      }
  </main>
);
}