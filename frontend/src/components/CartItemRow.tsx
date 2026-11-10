'use client';

import { useTranslations } from 'next-intl';
import { CartItem, useCartStore } from '@/store/useCartStore';
import { usePriceFormatter } from '@/lib/format';
import Image from 'next/image';

export const CartItemRow = ({ item }: { item: CartItem }) => {
  const t = useTranslations('CartItem');
  const td = useTranslations('ProductDetails');
  const formatPrice = usePriceFormatter();
  const updateQuantity = useCartStore((state) => state.updateQuantity);
  const removeFromCart = useCartStore((state) => state.removeFromCart);

  const mainImage =
    item.images.find((img) => img.isMain)?.url ||
    item.images[0]?.url ||
    'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?q=80&w=600';

  const numPrice = Number(item.price) || 0;

  const focusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 py-4 border-b border-gray-100">
      <div className="flex items-center gap-4">
        <Image
          src={mainImage}
          alt={item.name}
          width={80}
          height={80}
          sizes="80px"
          className="h-20 w-20 rounded-xl bg-gray-50 object-cover"
        />
        <div>
          <h4 className="font-semibold text-charcoal text-base">{item.name}</h4>
          <p className="text-xs text-gray-400 mt-0.5">
            {formatPrice(numPrice)} / {t('perItem')}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between w-full sm:w-auto gap-6">
        <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden bg-white">
          <button
            type="button"
            onClick={() => updateQuantity(item.id, item.quantity - 1)}
            aria-label={td('decrease', { name: item.name })}
            className={`px-3 py-1 text-gray-600 hover:bg-gray-100 transition ${focusClass}`}
          >
            -
          </button>

          <span className="px-3 py-1 text-sm font-semibold text-charcoal min-w-8 text-center">
            {item.quantity}
          </span>

          <button
            type="button"
            onClick={() => updateQuantity(item.id, item.quantity + 1)}
            disabled={item.quantity >= item.stock}
            aria-label={td('increase', { name: item.name })}
            title={item.quantity >= item.stock ? td('cartLimit') : undefined}
            className={`px-3 py-1 text-gray-600 hover:bg-gray-100 transition disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent ${focusClass}`}
          >
            +
          </button>
        </div>

        <span className="font-bold text-charcoal min-w-25 text-right">
          {formatPrice(numPrice * item.quantity)}
        </span>

        <button
          type="button"
          onClick={() => removeFromCart(item.id)}
          aria-label={t('remove', { name: item.name })}
          className={`text-gray-400 hover:text-red-500 transition text-sm p-1 ${focusClass}`}
        >
          ✕
        </button>
      </div>
    </div>
  );
};
