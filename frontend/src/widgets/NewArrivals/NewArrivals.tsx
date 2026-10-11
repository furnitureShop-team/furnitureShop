import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ProductCard } from "@/components/ProductCard";
import type { Product } from "@/types/product";

interface NewArrivalsProps {
  products: Product[];
}

export default async function NewArrivals({ products }: NewArrivalsProps) {
  const t = await getTranslations();

  const newProducts = products
    .filter((product) => product.isNew)
    .slice(0, 4);

  if (newProducts.length === 0) {
    return null;
  }

  return (
    <section id="new-arrivals" className="mx-auto my-10 max-w-7xl rounded-3xl bg-white px-4 py-16 shadow-sm sm:px-6 lg:px-8">
      <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="mb-2 text-3xl font-bold">
            {t("NewArrivals.title")}
          </h2>
          <p className="text-gray-500">
            {t("NewArrivals.subtitle")}
          </p>
        </div>

        <Link
          href="/catalog"
          className="hidden font-medium text-brand hover:text-brand-dark md:block"
        >
          {t("NewArrivals.viewAll")}
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
        {newProducts.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>

      <Link
        href="/catalog"
        className="mt-8 inline-block font-medium text-brand hover:text-brand-dark md:hidden"
      >
        {t("NewArrivals.viewAll")}
      </Link>
    </section>
  );
}
