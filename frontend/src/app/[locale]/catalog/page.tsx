import { getProducts } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { Link } from "@/i18n/navigation";

interface CatalogPageProps {
  searchParams: Promise<{ category?: string; sale?: string }>;
}

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const { category, sale } = await searchParams;

  const products = await getProducts({
    category,
    sale: sale === "true",
  });

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-charcoal sm:text-4xl">
          {sale === "true"
            ? "Акции"
            : category
              ? "Товары категории"
              : "Каталог мебели"}
        </h1>
        {(category || sale === "true") && (
          <Link
            href="/catalog"
            className="mt-3 inline-block text-sm text-gray-500 underline hover:text-charcoal"
          >
            Показать весь каталог
          </Link>
        )}
      </div>
      {products.length === 0 ? (
        <p className="text-gray-500">
          {sale === "true"
            ? "Товаров со скидкой нет."
            : category
              ? "В этой категории пока нет товаров."
              : "Товары пока отсутствуют."}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </main>
  );
}