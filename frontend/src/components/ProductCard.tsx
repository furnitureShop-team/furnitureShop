import Link from "next/link";

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price: string;
  oldPrice: string | null;
  wholesalePrice: string | null;
  currency: string;
  stock: number;
  isNew: boolean;
  isHit: boolean;
  isSale: boolean;
  images: {
    id: string;
    url: string;
    alt: string | null;
    isMain: boolean;
    sortOrder: number;
    type: string;
  }[];
  category: {
    id: string;
    name: string;
    slug: string;
  };
}

interface ProductCardProps {
  product: Product;
}

export const ProductCard = ({ product }: ProductCardProps) => {
  const mainImage =
    product.images?.find((img) => img.isMain)?.url ||
    product.images?.[0]?.url ||
    "/demo/chair.png";

  const price = Number(product.price);
  const oldPrice = product.oldPrice ? Number(product.oldPrice) : null;
  const hasDiscount = Boolean(oldPrice && oldPrice > price);
  const discountPercent =
    hasDiscount && oldPrice ? Math.round((1 - price / oldPrice) * 100) : 0;

  return (
    <div className="group flex flex-col justify-between">
      <div>
        <div className="w-full h-64 bg-gray-100 rounded-2xl overflow-hidden mb-4 relative">
          <Link href={`/catalog/${product.id}`}>
            <img
              src={mainImage}
              alt={product.name}
              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
            />
          </Link>

          <div className="absolute top-3 left-3 flex flex-col gap-1">
            {product.isNew && (
              <span className="bg-yellow-500 text-black text-[10px] font-bold px-2 py-1 rounded">
                NEW
              </span>
            )}
            {hasDiscount && (
              <span className="bg-red-500 text-white text-[10px] font-bold px-2 py-1 rounded">
                -{discountPercent}%
              </span>
            )}
          </div>
        </div>

        <Link href={`/catalog/${product.id}`}>
          <h3 className="font-semibold text-gray-900 text-lg hover:text-yellow-600 transition">
            {product.name}
          </h3>
        </Link>
        <p className="text-xs text-gray-400 mt-0.5">{product.category?.name}</p>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div className="flex flex-col">
          {hasDiscount && oldPrice && (
            <span className="text-xs text-gray-400 line-through">
              {oldPrice.toLocaleString("ru-RU")} сом
            </span>
          )}
          <span className="font-bold text-gray-900 text-lg">
            {price.toLocaleString("ru-RU")} сом
          </span>
        </div>
        <button
          disabled={product.stock === 0}
          className="text-xs font-semibold bg-yellow-500 hover:bg-yellow-600 text-black px-4 py-2 rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {product.stock === 0 ? "Нет в наличии" : "В корзину"}
        </button>
      </div>
    </div>
  );
};
