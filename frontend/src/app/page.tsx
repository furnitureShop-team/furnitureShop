import Link from "next/link";
import { ProductCard, type Product } from "@/components/ProductCard";
import axiosApi from "@/axios";

async function getProducts(): Promise<Product[]> {
  try {
    const { data } = await axiosApi.get("/products");
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error("Failed to fetch products:", e);
    return [];
  }
}

export default async function Home() {
  const products = await getProducts();

  const newProducts = products.filter((p) => p.isNew).slice(0, 4);
  const saleProducts = products.filter((p) => p.isSale).slice(0, 4);

  return (
    <div>
      <section className="relative h-[600px] bg-[url('https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?w=1920')] bg-cover bg-center">
        <div className="absolute inset-0 bg-black/40" />
        <div className="relative h-full max-w-7xl mx-auto px-6 flex flex-col items-center justify-center text-center text-white">
          <h1 className="text-5xl md:text-7xl font-bold mb-6 max-w-4xl">
            Мебель, которая создает пространство
          </h1>
          <p className="text-lg md:text-xl mb-8 max-w-2xl opacity-90">
            Современные решения для дома и офиса. Премиальные материалы,
            безупречный дизайн.
          </p>
          <a
            href="/catalog"
            className="bg-yellow-500 hover:bg-yellow-600 text-black px-10 py-4 rounded-full font-semibold transition"
          >
            Смотреть каталог
          </a>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-6 my-16">
        <div className="bg-[#1a1a1a] rounded-3xl p-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="text-white">
            <span className="border border-yellow-600 text-yellow-500 text-xs font-semibold px-3 py-1 rounded-full">
              ОГРАНИЧЕННОЕ ПРЕДЛОЖЕНИЕ
            </span>
            <h2 className="text-4xl font-bold mt-4 mb-2">
              Скидка 20% на все диваны
            </h2>
            <p className="text-white/70">
              Успейте обновить интерьер. Промокод:{" "}
              <strong className="text-yellow-500">SOFA20</strong>
            </p>
          </div>
          <a
            href="/catalog"
            className="bg-yellow-500 hover:bg-yellow-600 text-black px-8 py-4 rounded-full font-semibold transition whitespace-nowrap"
          >
            Смотреть акции
          </a>
        </div>
      </section>

      {newProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-6 my-16">
          <div className="flex items-end justify-between mb-8">
            <div>
              <h2 className="text-3xl font-bold">Новинки</h2>
              <p className="text-gray-500 mt-1">
                Только что поступило на склад
              </p>
            </div>
            <a
              href="/catalog"
              className="text-sm text-gray-500 hover:text-yellow-600"
            >
              Смотреть все
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {newProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      {saleProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-6 my-16">
          <div className="flex items-end justify-between mb-8">
            <div>
              <h2 className="text-3xl font-bold">Распродажа</h2>
              <p className="text-gray-500 mt-1">Товары со скидкой</p>
            </div>
            <a
              href="/catalog"
              className="text-sm text-gray-500 hover:text-yellow-600"
            >
              Смотреть все
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {saleProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      <section className="max-w-7xl mx-auto px-6 my-16">
        <div className="flex items-end justify-between mb-8">
          <div>
            <h2 className="text-3xl font-bold">Каталог товаров</h2>
            <p className="text-gray-500 mt-1">
              Выберите идеальную мебель для вашего интерьера
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>
    </div>
  );
}
