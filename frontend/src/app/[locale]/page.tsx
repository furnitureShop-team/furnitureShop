import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ProductCard } from "@/components/ProductCard";
import type { Product } from "@/types/product";
import type { Category } from "@/types/category";
import axiosApi from "@/axios";
import Banner from "@/widgets/Banner/Banner";
import { getActiveBanners } from "@/lib/api";
import CategorySection from "@/widgets/CategorySection/CategorySection";

async function getProducts(): Promise<Product[]> {
  try {
    const { data } = await axiosApi.get("/products");
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error("Failed to fetch products:", e);
    return [];
  }
}

async function getCategories(): Promise<Category[]> {
  try {
    const { data } = await axiosApi.get("/categories");
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error("Failed to fetch categories:", e);
    return [];
  }
}

export default async function Home() {
  const t = await getTranslations();

  const [products, categories, banners] = await Promise.all([
    getProducts(),
    getCategories(),
    getActiveBanners(),
  ]);

  const newProducts = products.filter((p) => p.isNew);
  const popularProducts = products.filter((p) => p.isHit).slice(0, 4);

  return (
    <div className="bg-bone text-charcoal min-h-screen">
      <section className="relative h-[85vh] flex items-center justify-center overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?q=80&w=2000"
          alt={t("Hero.title")}
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="relative z-10 text-center text-white px-4 max-w-3xl mx-auto">
          <h1 className="text-5xl md:text-7xl font-bold leading-tight mb-6">
            {t("Hero.title")}
          </h1>
          <p className="text-lg md:text-xl mb-10 text-gray-200 font-light">
            {t("Hero.subtitle")}
          </p>
          <Link
            href="/#catalog"
            className="inline-block bg-brand hover:bg-brand-hover text-charcoal px-8 py-4 rounded-full font-medium transition-all transform hover:scale-105 shadow-lg"
          >
            {t("Hero.cta")}
          </Link>
        </div>
      </section>

      <Banner banners={banners} />

      {popularProducts.length > 0 && (
        <section
          id="popular-products"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 bg-white rounded-3xl my-10 shadow-sm"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:justify-between sm:items-end mb-10">
            <div>
              <h2 className="text-3xl font-bold mb-2">
                {t("PopularProducts.title")}
              </h2>
              <p className="text-gray-500">{t("PopularProducts.subtitle")}</p>
            </div>
            <Link
              href="/#catalog"
              className="text-brand font-medium hover:text-brand-dark"
            >
              {t("PopularProducts.viewAll")}
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {popularProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {categories.length > 0 && (
        <CategorySection
          categories={categories}
          title={t("Categories.title")}
        />
      )}

      {newProducts.length > 0 && (
        <section
          id="new-arrivals"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 bg-white rounded-3xl my-10 shadow-sm"
        >
          <div className="flex justify-between items-end mb-10">
            <div>
              <h2 className="text-3xl font-bold mb-2">
                {t("NewArrivals.title")}
              </h2>
              <p className="text-gray-500">{t("NewArrivals.subtitle")}</p>
            </div>
            <Link
              href="/catalog"
              className="text-brand font-medium hover:text-brand-dark hidden md:block"
            >
              {t("NewArrivals.viewAll")}
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {newProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {products.length > 0 && (
        <section
          id="catalog"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20"
        >
          <div className="mb-10">
            <h2 className="text-3xl font-bold mb-2">{t("Catalog.title")}</h2>
            <p className="text-gray-500">{t("Catalog.subtitle")}</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {products.length === 0 && categories.length === 0 && (
        <section className="max-w-7xl mx-auto px-4 py-20 text-center">
          <p className="text-gray-500 text-lg">{t("Empty.message")}</p>
        </section>
      )}
    </div>
  );
}
