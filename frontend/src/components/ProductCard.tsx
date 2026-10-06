"use client";

import Link from "next/link";
import { useCartStore } from "@/store/useCartStore";

export interface ProductImage {
  id?: string;
  url: string;
  alt?: string | null;
  isMain?: boolean;
  sortOrder?: number;
  type?: string;
}

export interface Product {
  id: string;
  name: string;
  slug?: string;
  description?: string | null;
  price: string | number;
  oldPrice?: string | number | null;
  wholesalePrice?: string | number | null;
  currency?: string;
  stock: number;
  isNew?: boolean;
  isHit?: boolean;
  isSale?: boolean;
  images?: (ProductImage | string)[];
  category?: {
    id: string;
    name: string;
    slug?: string;
  };
}

export const ProductCard = ({ product }: { product: Product }) => {
  const addToCart = useCartStore((state) => state.addToCart);

  const mainImage =
    product.images
      ?.map((img) =>
        typeof img === "string" ? { url: img, isMain: false } : img,
      )
      .find((img) => img.isMain)?.url ||
    (typeof product.images?.[0] === "string"
      ? product.images[0]
      : product.images?.[0]?.url) ||
    "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?q=80&w=600&auto=format&fit=crop";

  const price = Number(product.price) || 0;
  const oldPrice = product.oldPrice ? Number(product.oldPrice) : null;
  const hasDiscount = Boolean(oldPrice && oldPrice > price);
  const discountPercent =
    hasDiscount && oldPrice ? Math.round((1 - price / oldPrice) * 100) : 0;

  return (
    <div className="group flex flex-col justify-between bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 p-4 border border-gray-100">
      <div>
        <div className="w-full h-64 bg-gray-100 rounded-xl overflow-hidden mb-4 relative">
          <Link href={`/catalog/${product.id}`}>
            <img
              src={mainImage}
              alt={product.name}
              className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
            />
          </Link>

          <div className="absolute top-3 left-3 flex flex-col gap-1">
            {product.isNew && (
              <span className="bg-gold-500 text-white text-[10px] font-bold px-2 py-1 rounded shadow">
                NEW
              </span>
            )}
            {hasDiscount && (
              <span className="bg-red-500 text-white text-[10px] font-bold px-2 py-1 rounded shadow">
                -{discountPercent}%
              </span>
            )}
          </div>
        </div>

        <Link href={`/catalog/${product.id}`}>
          <h3 className="font-semibold text-charcoal text-lg hover:text-gold-600 transition">
            {product.name}
          </h3>
        </Link>
        {product.category?.name && (
          <p className="text-xs text-gray-400 mt-0.5">
            {product.category.name}
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-gray-50 pt-3">
        <div className="flex flex-col">
          {hasDiscount && oldPrice && (
            <span className="text-xs text-gray-400 line-through">
              {oldPrice.toLocaleString("ru-RU")} сом
            </span>
          )}
          <span className="font-bold text-charcoal text-lg">
            {price.toLocaleString("ru-RU")} сом
          </span>
        </div>
        <button
          onClick={() => addToCart(product)}
          disabled={product.stock === 0}
          className="text-xs font-medium bg-gold-500 hover:bg-gold-600 text-white px-4 py-2.5 rounded-xl transition shadow-md shadow-gold-500/20 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {product.stock === 0 ? "Нет в наличии" : "В корзину"}
        </button>
      </div>
    </div>
  );
};
