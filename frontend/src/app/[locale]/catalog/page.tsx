import { getTranslations } from "next-intl/server";
import { getProducts } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { Link } from "@/i18n/navigation";

interface CatalogPageProps {
  searchParams: Promise<{
    categorySlug?: string;
    categoryId?: string;
    sale?: string;
    new?: string;
    hit?: string
  }>;
}

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const { categorySlug, categoryId, sale, new: isNew, hit } = await searchParams;
  const t = await getTranslations("Catalog");

  const isSale = sale === "true";
  const isNewParam = isNew === "true";
  const isHit = hit === "true";

  const products = await getProducts({
    categoryId,
    categorySlug,
    sale: isSale,
    new: isNewParam,
    hit: isHit,
  });

  const hasCategory = categoryId || categorySlug;

  const title = isSale
    ? t("saleTitle")
    : hasCategory
      ? t("categoryTitle")
      : t("title");

  const emptyText = isSale
    ? t("emptySale")
    : hasCategory
      ? t("emptyCategory")
      : t("emptyCatalog");

  const hasActiveFilters = Boolean(categorySlug || categoryId || isSale || isNewParam || isHit);

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-charcoal sm:text-4xl">
          {title}
        </h1>

        {hasActiveFilters && (
          <Link
            href="/catalog"
            className="mt-3 inline-block text-sm text-gray-500 underline hover:text-charcoal"
          >
            {t("showAll")}
          </Link>
        )}

      </div>
      {products.length === 0 ? (
        <p className="text-gray-500">{emptyText}</p>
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