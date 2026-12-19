'use client';

import { useTranslations } from 'next-intl';
import { CartItem, useCartStore } from '@/store/useCartStore';
import { usePriceFormatter } from '@/lib/format';
import { getProductMainImage } from '@/lib/product';
import Image from 'next/image';

export const CartItemRow = ({ item }: { item: CartItem }) => {
  const t = useTranslations('CartItem');
  const td = useTranslations('ProductDetails');
  const formatPrice = usePriceFormatter();
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeFromCart = useCartStore((state) => state.removeFromCart);
  const pending = useCartStore((state) => state.cartOperationPending);

  const mainImage = getProductMainImage(item);
  const numPrice = Number(item.price) || 0;

  const focusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

  return (
    <div className="flex flex-col gap-3 border-b border-gray-100 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <Image
          src={mainImage}
          unoptimized
          alt={item.name}
          width={80}
          height={80}
          sizes="80px"
          className="h-20 w-20 shrink-0 rounded-xl bg-gray-50 object-cover"
        />

        <div className="min-w-0">
          <h4 className="break-words text-base font-semibold text-charcoal">
            {item.name}
          </h4>
          <p className="mt-1 text-xs text-gray-500">
            {formatPrice(numPrice)} / {t('perItem')}
          </p>
        </div>
      </div>

      <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:gap-4">
        <div className="flex shrink-0 items-center overflow-hidden rounded-xl border border-gray-200 bg-white">
          <button
            type="button"
            onClick={() => updateQuantity(item.id, item.quantity - 1)}
            disabled={pending}
            aria-label={td('decrease', { name: item.name })}
            className={`min-h-11 min-w-11 text-lg text-charcoal transition hover:bg-gray-100 ${focusClass}`}
          >
            −
          </button>

          <span className="min-w-9 text-center text-sm font-semibold text-charcoal">
            {item.quantity}
          </span>

          <button
            type="button"
            onClick={() => updateQuantity(item.id, item.quantity + 1)}
            disabled={pending || item.quantity >= item.stock}
            aria-label={td('increase', { name: item.name })}
            title={item.quantity >= item.stock ? td('cartLimit') : undefined}
            className={`min-h-11 min-w-11 text-lg text-charcoal transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 ${focusClass}`}
          >
            +
          </button>
        </div>

        <span className="min-w-[5rem] text-right font-bold text-charcoal">
          {formatPrice(numPrice * item.quantity)}
        </span>

        <button
          type="button"
          onClick={() => removeFromCart(item.id)}
          aria-label={t('remove', { name: item.name })}
          className={`min-h-11 min-w-11 rounded-lg text-xl text-gray-500 transition hover:bg-red-50 hover:text-red-600 ${focusClass}`}
        >
          ×
        </button>
      </div>
    </div>
  );
};
