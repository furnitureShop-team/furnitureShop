import Link from "next/link";

const categories = [
  {
    id: "sofas",
    name: "Диваны",
    image: "/images/categories/sofas.jpg",
    href: "/categories/sofas",
  },
  {
    id: "tables",
    name: "Столы",
    image: "/images/categories/tables.jpg",
    href: "/categories/tables",
  },
  {
    id: "wardrobes",
    name: "Шкафы",
    image: "/images/categories/wardrobes.jpg",
    href: "/categories/wardrobes",
  },
  {
    id: "office",
    name: "Офисная мебель",
    image: "/images/categories/office.jpg",
    href: "/categories/office",
  },
];

export const PopularCategories = () => {
  return (
    <section className="my-12 w-full max-w-7xl mx-auto px-4">
      <h2 className="text-2xl md:text-3xl font-bold text-center mb-8">
        Популярные категории
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {categories.map((cat) => (
          <Link
            key={cat.id}
            href={cat.href}
            className="group relative h-64 rounded-2xl overflow-hidden bg-gray-200 shadow-md transition-transform hover:-translate-y-1"
          >
            <div
              className="absolute inset-0 bg-cover bg-center transition-transform duration-300 group-hover:scale-105"
              style={{ backgroundImage: `url(${cat.image})` }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

            <div className="absolute bottom-4 left-4 right-4">
              <span className="text-white text-lg font-semibold tracking-wide">
                {cat.name}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
};
