'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useCartStore } from '@/store/useCartStore';
import { usePriceFormatter } from '@/lib/format';
import { getProductMainImage, calculateProductDiscount } from '@/lib/product';
import type { Product } from '@/types/product';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { getAuthSession } from '@/lib/authSession';
import { SearchHighlight } from './SearchHighlight';
import { FavoriteToggle } from './FavoriteToggle';

interface ProductCardProps {
  product: Product;
  searchQuery?: string;
}

export const ProductCard = ({
  product,
  searchQuery = '',
}: ProductCardProps) => {
  const t = useTranslations('Product');
  const td = useTranslations('ProductDetails');
  const tc = useTranslations('ProductCard');
  const formatPrice = usePriceFormatter();

  const addToCart = useCartStore((state) => state.addToCart);

  const cartQuantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === product.id)?.quantity ?? 0,
  );

  const remaining = Math.max(0, product.stock - cartQuantity);

  const [isAdding, setIsAdding] = useState(false);
  const [hasError, setHasError] = useState(false);
  const adding = useRef(false);

  const handleAddToCart = async () => {
    if (adding.current || remaining <= 0) return;
    adding.current = true;
    const owner = getAuthSession();
    setIsAdding(true);
    setHasError(false);

    try {
      const added = await addToCart(product);
      if (owner === getAuthSession() && !added)
        throw new Error('No units added');
    } catch (err) {
      if (owner !== getAuthSession()) return;
      console.error('Failed to add to cart:', err);
      setHasError(true);
      setTimeout(() => setHasError(false), 3000);
    } finally {
      adding.current = false;
      setIsAdding(false);
    }
  };

  const mainImage = getProductMainImage(product);
  const { hasDiscount, discountPercent, numPrice, numOldPrice } =
    calculateProductDiscount(product.price, product.oldPrice);

  return (
    <div className="group flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition-all duration-300 hover:shadow-xl">
      <div>
        <div className="relative mb-4 h-64 w-full overflow-hidden rounded-xl bg-gray-100">
          <Link href={`/catalog/${product.id}`} className="block h-full w-full">
            <Image
              src={mainImage}
              unoptimized
              alt={product.name}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              className="object-cover transition duration-500 group-hover:scale-105"
            />
          </Link>

          <div className="absolute right-3 top-3">
            <FavoriteToggle productId={product.id} productName={product.name} />
          </div>

          <div className="absolute left-3 top-3 flex flex-col gap-1">
            {product.isNew && (
              <span className="rounded bg-brand px-2 py-1 text-[10px] font-bold text-charcoal shadow">
                {tc('newBadge')}
              </span>
            )}

            {hasDiscount && (
              <span className="rounded bg-red-500 px-2 py-1 text-[10px] font-bold text-white shadow">
                -{discountPercent}%
              </span>
            )}
          </div>
        </div>

        <Link href={`/catalog/${product.id}`}>
          <h3 className="break-words text-lg font-semibold text-charcoal transition hover:text-brand-dark">
            <SearchHighlight text={product.name} query={searchQuery} />
          </h3>
        </Link>

        {product.category?.name && (
          <p className="mt-0.5 text-xs text-gray-400">
            {product.category.name}
          </p>
        )}

        <p
          className={`mt-2 text-xs font-medium ${
            remaining > 0 ? 'text-green-700' : 'text-red-600'
          }`}
        >
          {remaining > 0
            ? td('inStock', { count: remaining })
            : t('outOfStock')}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-50 pt-3">
        <div className="flex min-w-0 max-w-full flex-col">
          {hasDiscount && numOldPrice && (
            <span className="break-words text-xs text-gray-400 line-through">
              {formatPrice(numOldPrice)}
            </span>
          )}

          <span className="break-words text-lg font-bold text-charcoal">
            {formatPrice(numPrice)}
          </span>
        </div>

        <button
          onClick={handleAddToCart}
          disabled={remaining === 0 || isAdding}
          className={`ml-auto min-w-0 max-w-full whitespace-normal break-words rounded-xl px-3 py-2.5 text-center text-xs font-medium shadow-md transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-4 ${
            hasError
              ? 'bg-red-500 text-white hover:bg-red-600'
              : 'bg-brand text-charcoal hover:bg-brand-hover'
          }`}
        >
          {isAdding
            ? '...'
            : hasError
              ? tc('addToCartError')
              : remaining === 0
                ? t('outOfStock')
                : t('addToCart')}
        </button>
      </div>
    </div>
  );
};
