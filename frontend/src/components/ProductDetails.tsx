'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { getAuthSession } from '@/lib/authSession';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useCartStore } from '@/store/useCartStore';
import { usePriceFormatter } from '@/lib/format';
import type { Product } from '@/types/product';
import { FavoriteToggle } from './FavoriteToggle';

interface ProductDetailsProps {
  product: Product;
}

export const ProductDetails = ({ product }: ProductDetailsProps) => {
  const t = useTranslations('ProductDetails');
  const tp = useTranslations('Product');
  const formatPrice = usePriceFormatter();

  const addToCart = useCartStore((state) => state.addToCart);
  const cartQuantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === product.id)?.quantity ?? 0,
  );

  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);

  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const adding = useRef(false);

  const images = product.images
    .filter(
      (image) =>
        image.type === 'IMAGE' && image.url && !failedImages.includes(image.id),
    )
    .sort(
      (a, b) =>
        Number(b.isMain) - Number(a.isMain) || a.sortOrder - b.sortOrder,
    );

  const selectedImage =
    images.find((image) => image.id === selectedImageId) ?? images[0];

  const price = Number(product.price);
  const oldPrice = product.oldPrice ? Number(product.oldPrice) : 0;
  const hasDiscount = oldPrice > price;
  const discountPercent = hasDiscount
    ? Math.round((1 - price / oldPrice) * 100)
    : 0;

  const remaining = Math.max(0, product.stock - cartQuantity);
  const selectedQuantity = Math.min(quantity, remaining);

  const labels: Record<string, string> = {
    material: t('material'),
    assemblyRequired: t('assemblyRequired'),
  };

  const formatValue = (value: unknown): string => {
    if (value === null || value === undefined) return '';

    if (typeof value === 'boolean') {
      return value ? t('yes') : t('no');
    }

    if (Array.isArray(value)) {
      return value.map(formatValue).filter(Boolean).join(', ');
    }

    if (typeof value === 'object') {
      return Object.entries(value)
        .map(([key, item]) => {
          const text = formatValue(item);
          return text ? `${labels[key] ?? key}: ${text}` : '';
        })
        .filter(Boolean)
        .join('; ');
    }

    return String(value).trim();
  };

  const characteristics = Object.entries(product.characteristics ?? {})
    .map(([key, value]) => ({
      key,
      label: labels[key] ?? key,
      value: formatValue(value),
    }))
    .filter((item) => item.value !== '');

  const handleImageError = (id: string) => {
    setFailedImages((previous) =>
      previous.includes(id) ? previous : [...previous, id],
    );
  };

  const handleAddToCart = async () => {
    if (adding.current) return;
    const currentQuantity =
      useCartStore
        .getState()
        .items.find((item) => item.productId === product.id)?.quantity ?? 0;

    const amount = Math.min(
      quantity,
      Math.max(0, product.stock - currentQuantity),
    );

    if (amount === 0) return;

    adding.current = true;
    const owner = getAuthSession();
    setIsAdding(true);
    setMessage('');
    setErrorMsg('');

    try {
      const added = await addToCart(product, amount);
      if (owner !== getAuthSession()) return;
      if (!added) throw new Error('No units added');
      setMessage(t('addedToCart', { count: added }));
    } catch (err) {
      if (owner !== getAuthSession()) return;
      console.error('Failed to add to cart:', err);
      setErrorMsg(t('addToCartError'));
    } finally {
      adding.current = false;
      setIsAdding(false);
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6 md:py-8 lg:px-8">
      <nav
        aria-label={t('breadcrumbs')}
        className="mb-5 flex flex-wrap items-center gap-2 text-sm text-gray-500 sm:mb-8"
      >
        <Link href="/" className="hover:text-brand-dark">
          {t('home')}
        </Link>
        <span aria-hidden="true">/</span>
        <Link href="/catalog" className="hover:text-brand-dark">
          {t('catalog')}
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="break-words text-charcoal">
          {product.name}
        </span>
      </nav>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="min-w-0">
          <div className="relative aspect-[4/3] overflow-hidden rounded-3xl border border-gray-100 bg-white">
            {selectedImage ? (
              <Image
                key={selectedImage.id}
                src={selectedImage.url}
                alt={selectedImage.alt || product.name}
                fill
                unoptimized
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-contain"
                onError={() => handleImageError(selectedImage.id)}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-gray-500">
                {t('noImage')}
              </div>
            )}
          </div>

          {images.length > 1 && (
            <div className="mt-4 flex flex-wrap gap-3">
              {images.map((image, index) => (
                <button
                  key={image.id}
                  type="button"
                  aria-label={t('showImage', { number: index + 1 })}
                  aria-pressed={selectedImage?.id === image.id}
                  onClick={() => setSelectedImageId(image.id)}
                  className={`relative h-20 w-20 overflow-hidden rounded-xl border-2 bg-white transition ${
                    selectedImage?.id === image.id
                      ? 'border-brand'
                      : 'border-gray-100 hover:border-gray-300'
                  }`}
                >
                  <Image
                    src={image.url}
                    alt=""
                    fill
                    unoptimized
                    sizes="80px"
                    className="object-contain p-2"
                    onError={() => handleImageError(image.id)}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap gap-2">
            {product.isHit && (
              <span className="rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-charcoal">
                {t('hit')}
              </span>
            )}
            {product.isNew && (
              <span className="rounded-lg bg-charcoal px-3 py-1 text-xs font-semibold text-white">
                {t('new')}
              </span>
            )}
            {hasDiscount && (
              <span className="rounded-lg bg-red-50 px-3 py-1 text-xs font-semibold text-red-600">
                -{discountPercent}%
              </span>
            )}
          </div>

          <div className="flex items-start justify-between gap-3">
            <h1 className="min-w-0 break-words text-2xl font-bold leading-tight text-charcoal sm:text-3xl md:text-4xl">
              {product.name}
            </h1>
            <FavoriteToggle productId={product.id} productName={product.name} />
          </div>

          {product.category?.name && (
            <p className="mt-3 break-words text-gray-500">
              {product.category.name}
            </p>
          )}

          <div className="mt-6 sm:mt-8">
            {hasDiscount && (
              <p className="mb-1 break-words text-gray-400 line-through">
                {formatPrice(oldPrice)}
              </p>
            )}

            <p className="break-words text-3xl font-bold text-charcoal md:text-4xl">
              {formatPrice(price)}
            </p>

            {hasDiscount && (
              <p className="mt-2 break-words text-sm text-red-600">
                {t('saving', {
                  amount: formatPrice(oldPrice - price),
                })}
              </p>
            )}
          </div>

          <p
            className={`mt-6 font-medium ${
              remaining > 0 ? 'text-green-700' : 'text-gray-500'
            }`}
          >
            {remaining > 0
              ? t('inStock', { count: remaining })
              : tp('outOfStock')}
          </p>

          <div className="mt-6 flex flex-col gap-4 sm:flex-row">
            {remaining > 0 && (
              <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white">
                <button
                  type="button"
                  aria-label={t('decrease', { name: product.name })}
                  disabled={selectedQuantity <= 1 || isAdding}
                  onClick={() => {
                    setQuantity(selectedQuantity - 1);
                    setMessage('');
                    setErrorMsg('');
                  }}
                  className="h-12 w-12 text-xl enabled:cursor-pointer disabled:cursor-default disabled:opacity-30"
                >
                  −
                </button>

                <output
                  aria-label={t('quantity')}
                  className="min-w-10 text-center font-medium"
                >
                  {selectedQuantity}
                </output>

                <button
                  type="button"
                  aria-label={t('increase', { name: product.name })}
                  disabled={selectedQuantity >= remaining || isAdding}
                  onClick={() => {
                    setQuantity(selectedQuantity + 1);
                    setMessage('');
                    setErrorMsg('');
                  }}
                  className="h-12 w-12 cursor-pointer text-xl disabled:opacity-30"
                >
                  +
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleAddToCart}
              disabled={remaining === 0 || isAdding}
              className="flex-1 cursor-pointer rounded-xl bg-brand px-4 py-3 font-semibold text-charcoal transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-40 sm:px-8"
            >
              {isAdding
                ? '...'
                : remaining === 0
                  ? tp('outOfStock')
                  : tp('addToCart')}
            </button>
          </div>

          <p role="status" className="mt-3 min-h-6 text-sm text-green-700">
            {message}
          </p>

          {errorMsg && (
            <p role="alert" className="mt-1 min-h-6 text-sm text-red-600">
              {errorMsg}
            </p>
          )}
        </div>
      </div>

      {(product.description?.trim() || characteristics.length > 0) && (
        <div className="mt-10 grid grid-cols-1 gap-8 border-t border-gray-200 pt-8 md:mt-12 md:grid-cols-2 md:gap-12 md:pt-10">
          {product.description?.trim() && (
            <div className="min-w-0">
              <h2 className="mb-5 text-xl font-bold sm:text-2xl">
                {t('description')}
              </h2>
              <p className="break-words whitespace-pre-line leading-relaxed text-gray-600">
                {product.description}
              </p>
            </div>
          )}

          {characteristics.length > 0 && (
            <div className="min-w-0">
              <h2 className="mb-5 text-xl font-bold sm:text-2xl">
                {t('characteristics')}
              </h2>
              <dl>
                {characteristics.map((item) => (
                  <div
                    key={item.key}
                    className="grid grid-cols-2 gap-4 border-b border-gray-200 py-3"
                  >
                    <dt className="min-w-0 break-words text-gray-500">
                      {item.label}
                    </dt>
                    <dd className="min-w-0 break-words text-right font-medium text-charcoal">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
