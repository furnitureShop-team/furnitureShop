import { getProducts } from "@/lib/api";
import { ProductCard } from "@/components/ProductCard";

export default async function CatalogPage() {
  const products = await getProducts();

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="mb-8 text-3xl font-bold text-charcoal sm:text-4xl">
        Каталог мебели
      </h1>

      {products.length === 0 ? (
        <p className="text-gray-500">
          Товары пока отсутствуют.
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