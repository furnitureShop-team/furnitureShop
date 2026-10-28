"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useCartStore } from "@/store/useCartStore";
import { usePriceFormatter } from "@/lib/format";
import { getProductMainImage, calculateProductDiscount } from "@/lib/product";
import type { Product } from "@/types/product";
import Image from "next/image";
import { useState } from "react";

interface ProductCardProps {
  product: Product;
}

export const ProductCard = ({ product }: ProductCardProps) => {
  const t = useTranslations("Product");
  const td = useTranslations("ProductDetails");
  const tc = useTranslations("ProductCard");
  const formatPrice = usePriceFormatter();

  const addToCart = useCartStore((state) => state.addToCart);

  const cartQuantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === product.id)?.quantity ?? 0,
  );

  const stockReached = cartQuantity >= product.stock;

  const [isAdding, setIsAdding] = useState(false);
  const [hasError, setHasError] = useState(false);

  const handleAddToCart = async () => {
    setIsAdding(true);
    setHasError(false);

    try {
      await addToCart(product);
    } catch (err) {
      console.error("Failed to add to cart:", err);
      setHasError(true);
      setTimeout(() => setHasError(false), 3000);
    } finally {
      setIsAdding(false);
    }
  };

  const mainImage = getProductMainImage(product);
  const { hasDiscount, discountPercent, numPrice, numOldPrice } =
    calculateProductDiscount(product.price, product.oldPrice);

  return (
    <div className="group flex flex-col justify-between bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 p-4 border border-gray-100">
      <div>
        <div className="w-full h-64 bg-gray-100 rounded-xl overflow-hidden mb-4 relative">
          <Link
            href={`/catalog/${product.id}`}
            className="block h-full w-full"
          >
            <Image
              src={mainImage}
              alt={product.name}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              className="object-cover transition duration-500 group-hover:scale-105"
            />
          </Link>

          <div className="absolute top-3 left-3 flex flex-col gap-1">
            {product.isNew && (
              <span className="bg-brand text-charcoal text-[10px] font-bold px-2 py-1 rounded shadow">
                {tc("newBadge")}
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
          <h3 className="font-semibold text-charcoal text-lg hover:text-brand-dark transition">
            {product.name}
          </h3>
        </Link>
        {product.category?.name && (
          <p className="mt-0.5 text-xs text-gray-400">
            {product.category.name}
          </p>
        )}
        <p
          className={`mt-2 text-xs font-medium ${
            product.stock > 0 ? "text-green-700" : "text-red-600"
          }`}
        >
          {product.stock > 0
            ? td("inStock", { count: product.stock })
            : t("outOfStock")}
        </p>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-gray-50 pt-3">
        <div className="flex flex-col">
          {hasDiscount && numOldPrice && (
            <span className="text-xs text-gray-400 line-through">
              {formatPrice(numOldPrice)}
            </span>
          )}
          <span className="font-bold text-charcoal text-lg">
            {formatPrice(numPrice)}
          </span>
        </div>

        <button
          onClick={handleAddToCart}
          disabled={product.stock <= 0 || stockReached || isAdding}
          className={`text-xs font-medium px-4 py-2.5 rounded-xl transition shadow-md active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
            hasError
              ? "bg-red-500 text-white hover:bg-red-600"
              : "bg-brand hover:bg-brand-hover text-charcoal"
          }`}
        >
          {isAdding ? (
            "..."
          ) : hasError ? (
            "Ошибка"
          ) : product.stock <= 0 ? (
            t("outOfStock")
          ) : stockReached ? (
            td("cartLimit")
          ) : (
            t("addToCart")
          )}
        </button>
      </div>
    </div>
  );
};
