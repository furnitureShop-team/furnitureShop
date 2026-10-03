import { ProductCard } from "@/components/ProductCard";

const CATEGORIES = [
  {
    id: 1,
    title: "Диваны",
    image: "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=600",
  },
  {
    id: 2,
    title: "Столы",
    image: "https://images.unsplash.com/photo-1530018607912-eff2daa1bac4?w=600",
  },
  {
    id: 3,
    title: "Шкафы",
    image: "https://images.unsplash.com/photo-1595428774223-ef52624120d2?w=600",
  },
  {
    id: 4,
    title: "Офисная мебель",
    image: "https://images.unsplash.com/photo-1524758631624-e2822e304c36?w=600",
  },
];

const PRODUCTS = [
  {
    id: 1,
    title: 'Диван "Oslo"',
    category: "Диваны",
    price: 85000,
    image: "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=600",
  },
  {
    id: 2,
    title: 'Стол "Dining"',
    category: "Столы",
    price: 42000,
    image: "https://images.unsplash.com/photo-1530018607912-eff2daa1bac4?w=600",
  },
  {
    id: 3,
    title: 'Стул "Nordic"',
    category: "Стулья",
    price: 12000,
    image: "https://images.unsplash.com/photo-1503602642458-232111445657?w=600",
  },
  {
    id: 4,
    title: 'Диван "Velvet"',
    category: "Диваны",
    price: 110000,
    image: "https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=600",
  },
];

export default function Home() {
  return (
    <div className="space-y-20 pb-20">
      {/* 1. Hero Баннер */}
      <section className="relative h-[520px] rounded-3xl overflow-hidden max-w-7xl mx-auto mt-4 px-4 flex items-center justify-center">
        <img
          src="https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?w=1600"
          alt="Hero"
          className="absolute inset-0 w-full h-full object-cover brightness-50"
        />
        <div className="relative z-10 text-center text-white max-w-2xl px-4">
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight leading-tight">
            Мебель, которая создает пространство
          </h1>
          <p className="mt-4 text-gray-200 text-sm md:text-base">
            Современные решения для дома и офиса. Премиальные материалы,
            безупречный дизайн.
          </p>
          <button className="mt-8 px-8 py-3.5 bg-emerald-800 text-white font-medium text-sm rounded-xl hover:bg-emerald-900 transition shadow-lg">
            Смотреть каталог
          </button>
        </div>
      </section>

      {/* 2. Популярные категории */}
      <section className="max-w-7xl mx-auto px-6">
        <h2 className="text-2xl font-bold text-gray-900 mb-8">
          Популярные категории
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {CATEGORIES.map((cat) => (
            <div
              key={cat.id}
              className="relative h-64 rounded-2xl overflow-hidden group cursor-pointer"
            >
              <img
                src={cat.image}
                alt={cat.title}
                className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
              <span className="absolute bottom-6 left-6 text-white font-semibold text-lg">
                {cat.title}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Каталог товаров */}
      <section className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">
              Каталог товаров
            </h2>
            <p className="text-sm text-gray-400 mt-1">
              Выберите идеальную мебель для вашего интерьера
            </p>
          </div>
          {/* Фильтры */}
          <div className="flex gap-2">
            <button className="px-5 py-2 bg-gray-100 text-gray-900 rounded-full text-xs font-semibold hover:bg-gray-200">
              Все
            </button>
            <button className="px-5 py-2 bg-gray-50 text-gray-500 rounded-full text-xs font-semibold hover:bg-gray-100">
              Диваны
            </button>
            <button className="px-5 py-2 bg-gray-50 text-gray-500 rounded-full text-xs font-semibold hover:bg-gray-100">
              Столы
            </button>
            <button className="px-5 py-2 bg-gray-50 text-gray-500 rounded-full text-xs font-semibold hover:bg-gray-100">
              Стулья
            </button>
          </div>
        </div>

        {/* Сетка карточек */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {PRODUCTS.map((product) => (
            <ProductCard key={product.id} {...product} />
          ))}
        </div>
      </section>
    </div>
  );
}
