// frontend/src/components/ProductCard.tsx
import { Product } from "@/types/product";

interface ProductProps {
  product: Product;
}

export const ProductCard = ({ product }: ProductProps) => {
  const { title, category, price, image } = product;

  const categoryTitle =
    typeof category === "string" ? category : category?.title;

  return (
    <div className="group flex flex-col justify-between">
      <div>
        <div className="w-full h-64 bg-gray-100 rounded-2xl overflow-hidden mb-4 relative">
          <img
            src={image || "/demo/chair.png"}
            alt={title}
            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
          />
        </div>
        <h3 className="font-semibold text-gray-900 text-lg">{title}</h3>
        <p className="text-xs text-gray-400 mt-0.5">{categoryTitle}</p>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <span className="font-bold text-gray-900 text-lg">
          {price.toLocaleString()} сом
        </span>
        <button className="text-xs font-semibold text-gray-500 hover:text-emerald-800 transition py-1 px-2 cursor-pointer">
          В корзину
        </button>
      </div>
    </div>
  );
};
