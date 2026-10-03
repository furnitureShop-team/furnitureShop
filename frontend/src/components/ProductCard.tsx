interface ProductProps {
  title: string;
  category: string;
  price: number;
  image: string;
}

export const ProductCard = ({
  title,
  category,
  price,
  image,
}: ProductProps) => {
  return (
    <div className="group flex flex-col justify-between">
      <div>
        {/* Картинка с скруглением */}
        <div className="w-full h-64 bg-gray-100 rounded-2xl overflow-hidden mb-4 relative">
          <img
            src={image}
            alt={title}
            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
          />
        </div>
        {/* Инфо */}
        <h3 className="font-semibold text-gray-900 text-lg">{title}</h3>
        <p className="text-xs text-gray-400 mt-0.5">{category}</p>
      </div>

      {/* Цена и Кнопка */}
      <div className="mt-4 flex items-center justify-between">
        <span className="font-bold text-gray-900 text-lg">
          {price.toLocaleString()} ₽
        </span>
        <button className="text-xs font-semibold text-gray-500 hover:text-emerald-800 transition py-1 px-2">
          В корзину
        </button>
      </div>
    </div>
  );
};
