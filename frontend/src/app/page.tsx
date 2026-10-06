import Link from "next/link";
import { ProductCard, type Product } from "@/components/ProductCard";
import { CountdownTimer } from "@/components/CountdownTimer";
import axiosApi from "@/axios";

export interface Category {
  id: string;
  name?: string;
  title?: string;
  slug?: string;
  image?: string;
}

const DEFAULT_CATEGORY_IMAGES = [
  "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?q=80&w=800&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1595515106969-1ce29566ff1c?q=80&w=800&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1503602642458-232111445657?q=80&w=800&auto=format&fit=crop",
  "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?q=80&w=800&auto=format&fit=crop",
];

const FALLBACK_CATEGORIES: Category[] = [
  { id: "sofas", name: "Диваны", image: DEFAULT_CATEGORY_IMAGES[0] },
  { id: "tables", name: "Столы", image: DEFAULT_CATEGORY_IMAGES[1] },
  { id: "chairs", name: "Стулья", image: DEFAULT_CATEGORY_IMAGES[2] },
  { id: "beds", name: "Кровати", image: DEFAULT_CATEGORY_IMAGES[3] },
];

const FALLBACK_PRODUCTS: Product[] = [
  {
    id: "1",
    name: 'Диван "Oslo"',
    price: "85000",
    stock: 5,
    images: [
      "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?q=80&w=600&auto=format&fit=crop",
    ],
    isNew: false,
    isSale: false,
  },
  {
    id: "2",
    name: 'Стол "Dining"',
    price: "42000",
    stock: 3,
    images: [
      "https://images.unsplash.com/photo-1595515106969-1ce29566ff1c?q=80&w=600&auto=format&fit=crop",
    ],
    isNew: false,
    isSale: false,
  },
  {
    id: "3",
    name: 'Стул "Nordic"',
    price: "12000",
    stock: 10,
    images: [
      "https://images.unsplash.com/photo-1503602642458-232111445657?q=80&w=600&auto=format&fit=crop",
    ],
    isNew: false,
    isSale: false,
  },
  {
    id: "4",
    name: 'Кровать "Luxe"',
    price: "95000",
    oldPrice: "115000",
    stock: 2,
    images: [
      "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?q=80&w=600&auto=format&fit=crop",
    ],
    isNew: true,
    isSale: true,
  },
];

async function getProducts(): Promise<Product[]> {
  try {
    const { data } = await axiosApi.get("/products");
    return Array.isArray(data) && data.length > 0 ? data : FALLBACK_PRODUCTS;
  } catch (e) {
    console.error("Failed to fetch products, using fallbacks:", e);
    return FALLBACK_PRODUCTS;
  }
}

async function getCategories(): Promise<Category[]> {
  try {
    const { data } = await axiosApi.get("/categories");
    return Array.isArray(data) && data.length > 0 ? data : FALLBACK_CATEGORIES;
  } catch (e) {
    console.error("Failed to fetch categories, using fallbacks:", e);
    return FALLBACK_CATEGORIES;
  }
}

export default async function Home() {
  const [products, categories] = await Promise.all([
    getProducts(),
    getCategories(),
  ]);

  const newProducts = products.filter((p) => p.isNew);

  return (
    <div className="bg-bone text-charcoal min-h-screen">
      <section className="relative h-[85vh] flex items-center justify-center overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?q=80&w=2000&auto=format&fit=crop"
          alt="Интерьер"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="relative z-10 text-center text-white px-4 max-w-3xl mx-auto">
          <h1 className="text-5xl md:text-7xl font-bold leading-tight mb-6">
            Мебель, которая создает пространство
          </h1>
          <p className="text-lg md:text-xl mb-10 text-gray-200 font-light">
            Современные решения для дома и офиса. Премиальные материалы,
            безупречный дизайн.
          </p>
          <Link
            href="#catalog"
            className="inline-block bg-gold-500 hover:bg-gold-600 text-white px-8 py-4 rounded-full font-medium transition-all transform hover:scale-105 shadow-lg shadow-gold-500/30"
          >
            Смотреть каталог
          </Link>
        </div>
      </section>

      <section
        id="sale"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16"
      >
        <div className="bg-charcoal rounded-3xl p-8 md:p-12 flex flex-col md:flex-row items-center justify-between text-white shadow-2xl border-2 border-gold-500/40 relative overflow-hidden">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-gold-500/10 rounded-full blur-3xl" />
          <div className="relative z-10 mb-6 md:mb-0 md:mr-8 space-y-3">
            <span className="bg-gold-500/20 text-gold-400 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider border border-gold-500/30 inline-block">
              Ограниченное предложение
            </span>
            <h2 className="text-3xl md:text-4xl font-bold text-white">
              Скидка 20% на все диваны
            </h2>
            <p className="text-gray-300 text-lg">
              Успейте обновить интерьер. Промокод:{" "}
              <span className="font-bold text-gold-400">SOFA20</span>
            </p>

            <CountdownTimer />
          </div>

          <Link
            href="#catalog"
            className="relative z-10 bg-gold-500 hover:bg-gold-600 text-white px-8 py-4 rounded-full font-bold transition-all transform hover:scale-105 whitespace-nowrap shadow-lg shadow-gold-500/30"
          >
            Смотреть акции
          </Link>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <h2 className="text-3xl font-bold mb-10 text-center">
          Популярные категории
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
          {categories.slice(0, 4).map((cat, index) => {
            const categoryTitle = cat.name || cat.title || "Категория";
            const categoryImage =
              cat.image ||
              DEFAULT_CATEGORY_IMAGES[index % DEFAULT_CATEGORY_IMAGES.length];

            return (
              <Link
                key={cat.id}
                href={`/catalog?category=${cat.id}`}
                className="group relative h-64 rounded-2xl overflow-hidden cursor-pointer shadow-sm hover:shadow-xl transition-all duration-300"
              >
                <img
                  src={categoryImage}
                  alt={categoryTitle}
                  className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                <span className="absolute bottom-4 left-4 text-white font-semibold text-xl tracking-wide">
                  {categoryTitle}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {newProducts.length > 0 && (
        <section
          id="new"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 bg-white rounded-3xl my-10 shadow-sm"
        >
          <div className="flex justify-between items-end mb-10">
            <div>
              <h2 className="text-3xl font-bold mb-2">Новинки</h2>
              <p className="text-gray-500">Только что поступило на склад</p>
            </div>
            <Link
              href="/catalog?sort=newest"
              className="text-gold-500 font-medium hover:text-gold-600 hidden md:block"
            >
              Смотреть все
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {newProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      )}

      <section
        id="catalog"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20"
      >
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-10">
          <div>
            <h2 className="text-3xl font-bold mb-2">Каталог товаров</h2>
            <p className="text-gray-500">
              Выберите идеальную мебель для вашего интерьера
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>
    </div>
  );
}
