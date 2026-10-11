import Link from "next/link";

const products = [
  {
    id: 1,
    title: 'Диван "Scandi"',
    category: "Диваны",
    price: 72000,
    oldPrice: 90000,
    image: "/images/products/scandi.jpg",
    href: "/products/1",
  },
  {
    id: 2,
    title: 'Стол "Minimal"',
    category: "Столы",
    price: 28000,
    oldPrice: 35000,
    image: "/images/products/minimal.jpg",
    href: "/products/2",
  },
  {
    id: 3,
    title: 'Кресло "Lounge"',
    category: "Стулья",
    price: 24000,
    oldPrice: 30000,
    image: "/images/products/lounge.jpg",
    href: "/products/3",
  },
  {
    id: 4,
    title: 'Шкаф "Loft"',
    category: "Столы",
    price: 45000,
    oldPrice: 55000,
    image: "/images/products/loft.jpg",
    href: "/products/4",
  },
];

export const NewArrivals = () => {
  return (
    <section id="new-arrivals" className="my-12 w-full max-w-7xl mx-auto px-4">
      <div className="flex justify-between items-end mb-6">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold">Новинки</h2>
          <p className="text-gray-500 text-sm mt-1">
            Только что поступило на склад
          </p>
        </div>
        <Link
          href="/catalog?sort=newest"
          className="text-brand hover:text-brand-dark hover:underline text-sm font-semibold"
        >
          Смотреть все
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {products.map((item) => (
          <div
            key={item.id}
            className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
          >
            <div>
              <div className="relative h-48 rounded-xl bg-gray-100 overflow-hidden mb-4">
                <span className="absolute top-3 left-3 bg-brand text-charcoal text-[10px] font-bold px-2 py-0.5 rounded uppercase z-10">
                  NEW
                </span>
                <div
                  className="w-full h-full bg-cover bg-center"
                  style={{ backgroundImage: `url(${item.image})` }}
                />
              </div>

              <Link
                href={item.href}
                className="hover:text-brand transition-colors"
              >
                <h3 className="font-semibold text-charcoal text-base">
                  {item.title}
                </h3>
              </Link>
              <p className="text-xs text-gray-400 mt-0.5 mb-3">
                {item.category}
              </p>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-gray-50">
              <div>
                <span className="text-xs text-gray-400 line-through block">
                  {item.oldPrice.toLocaleString()} KGS
                </span>
                <span className="text-lg font-bold text-brand-dark">
                  {item.price.toLocaleString()} KGS
                </span>
              </div>
              <button className="bg-brand hover:bg-brand-hover text-charcoal text-xs font-semibold px-3 py-2 rounded-lg transition-colors">
                В корзину
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};