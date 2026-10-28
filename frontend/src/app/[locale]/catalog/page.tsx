import { getTranslations } from "next-intl/server";
import { getProducts } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";
import { Link } from "@/i18n/navigation";
import type { Product } from "@/types/product";

interface CatalogPageProps {
  searchParams: Promise<{
    categorySlug?: string;
    category?: string;
    categoryId?: string;
    sale?: string;
    new?: string;
    hit?: string;
  }>;
}

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const params = await searchParams;
  const t = await getTranslations("Catalog");

  const activeCategorySlug = params.categorySlug || params.category;
  const categoryId = params.categoryId;

  const isSale = params.sale === "true" || params.sale === "1";
  const isNewParam = params.new === "true" || params.new === "1";
  const isHit = params.hit === "true" || params.hit === "1";

  let products: Product[] = [];
  let hasError = false;

  try {
    products = await getProducts({
      categoryId,
      categorySlug: activeCategorySlug,
      sale: isSale,
      new: isNewParam,
      hit: isHit,
    });
  } catch (error) {
    console.error("Failed to load catalog products:", error);
    hasError = true;
  }

  const hasCategory = Boolean(categoryId || activeCategorySlug);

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

  const hasActiveFilters = Boolean(
    activeCategorySlug || categoryId || isSale || isNewParam || isHit,
  );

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

      {hasError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-red-700">
          <p className="font-medium">Не удалось загрузить товары каталога.</p>
          <p className="mt-1 text-sm text-red-600">
            Пожалуйста, проверьте подключение к API или повторите попытку позже.
          </p>
        </div>
      ) : products.length === 0 ? (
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
