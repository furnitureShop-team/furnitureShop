'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { isLocale, routing, type Locale } from '@/i18n/routing';
import { getPublicProductById } from '@/lib/cartProductApi';
import { usePriceFormatter } from '@/lib/format';
import { getProductMainImage } from '@/lib/product';
import {
  useAccountFavorites,
  FAVORITES_PAGE_SIZE,
} from '@/store/useAccountFavorites';
import { useAuthStore } from '@/store/useAuthStore';
import {
  isCartReadyForAdd,
  useCartHydrated,
  useCartStore,
} from '@/store/useCartStore';
import {
  useFavoritesStore,
  useGuestFavoritesStatus,
} from '@/store/useFavoritesStore';
import type { Product } from '@/types/product';

const actionClass =
  'inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50';
const primaryClass = `${actionClass} bg-brand text-charcoal enabled:hover:bg-brand-hover`;
const secondaryClass = `${actionClass} border border-gray-200 bg-white text-charcoal hover:border-brand`;

function GuestProduct({
  productId,
  locale,
}: {
  productId: string;
  locale: Locale;
}) {
  const t = useTranslations('Favorites');
  const productT = useTranslations('Product');
  const formatPrice = usePriceFormatter();
  const [product, setProduct] = useState<Product | null | undefined>(undefined);
  const [isAdding, setIsAdding] = useState(false);
  const [feedback, setFeedback] = useState<
    'addedToCart' | 'addToCartError' | 'cartNotReady' | 'unavailable' | null
  >(null);
  const request = useRef<AbortController | null>(null);
  const cartHydrated = useCartHydrated();
  const cartQuantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === productId)?.quantity ?? 0,
  );
  const cartMode = useCartStore((state) => state.mode);
  const mergeReady = useCartStore(isCartReadyForAdd);
  const cartReady = cartHydrated && cartMode === 'guest' && mergeReady;

  useEffect(() => {
    const controller = new AbortController();
    void getPublicProductById(productId, locale, controller.signal)
      .then(setProduct)
      .catch(() => {
        if (!controller.signal.aborted) setProduct(null);
      });
    return () => controller.abort();
  }, [productId, locale]);

  useEffect(
    () => () => {
      request.current?.abort();
    },
    [],
  );

  const remaining = Math.max(0, (product?.stock ?? 0) - cartQuantity);
  const canAdd = !!product && cartReady && remaining > 0 && !isAdding;

  async function addToCart() {
    if (!canAdd || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setIsAdding(true);
    setFeedback(null);
    try {
      const fresh = await getPublicProductById(
        productId,
        locale,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (!fresh) {
        if (useAuthStore.getState().user === null) setFeedback('unavailable');
        return;
      }
      const cart = useCartStore.getState();
      if (
        !useCartStore.persist.hasHydrated() ||
        cart.mode !== 'guest' ||
        !isCartReadyForAdd(cart) ||
        useAuthStore.getState().user !== null
      ) {
        setFeedback('cartNotReady');
        return;
      }
      const quantity =
        cart.items.find((item) => item.productId === productId)?.quantity ?? 0;
      if (fresh.stock <= quantity) {
        setFeedback('addToCartError');
        return;
      }
      const result = await cart.addToCart(fresh, 1);
      if (controller.signal.aborted) return;
      setFeedback(
        result.status === 'added'
          ? 'addedToCart'
          : result.status === 'not-ready'
            ? 'cartNotReady'
            : 'addToCartError',
      );
    } catch {
      if (!controller.signal.aborted) setFeedback('addToCartError');
    } finally {
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setIsAdding(false);
      }
    }
  }

  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      {product ? (
        <Link
          href={`/catalog/${product.id}`}
          className="flex min-w-0 items-center gap-4 rounded-lg"
        >
          <Image
            src={getProductMainImage(product)}
            width={96}
            height={96}
            alt=""
            unoptimized
            className="h-20 w-20 rounded-lg bg-gray-100 object-cover"
          />
          <div className="min-w-0">
            <h2 className="font-semibold text-charcoal [overflow-wrap:anywhere]">
              {product.name}
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              {formatPrice(Number(product.price), product.currency)}
            </p>
          </div>
        </Link>
      ) : (
        <p role="status" className="text-sm text-gray-600">
          {product === undefined ? t('loading') : t('unavailable')}
        </p>
      )}
      <div className="flex min-w-0 flex-col gap-2 sm:items-end">
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <button
            type="button"
            className={secondaryClass}
            aria-label={
              product ? t('removeNamed', { name: product.name }) : t('remove')
            }
            onClick={() => useFavoritesStore.getState().remove(productId)}
          >
            {t('remove')}
          </button>
          {product && (
            <button
              type="button"
              className={primaryClass}
              disabled={!canAdd}
              onClick={() => void addToCart()}
            >
              {isAdding
                ? t('addingToCart')
                : remaining <= 0
                  ? productT('outOfStock')
                  : productT('addToCart')}
            </button>
          )}
        </div>
        {product && !cartReady && feedback !== 'unavailable' ? (
          <p role="status" className="text-sm text-gray-600">
            {productT('cartNotReady')}
          </p>
        ) : (
          feedback && (
            <p
              className={
                feedback === 'addedToCart' ? 'text-sm' : 'text-sm text-red-600'
              }
              role={feedback === 'addedToCart' ? 'status' : 'alert'}
            >
              {feedback === 'cartNotReady' ? productT(feedback) : t(feedback)}
            </p>
          )
        )}
      </div>
    </li>
  );
}

function GuestFavorites({ locale }: { locale: Locale }) {
  const t = useTranslations('Favorites');
  const productIds = useFavoritesStore((state) => state.productIds);
  const [page, setPage] = useState(1);
  const totalPages = Math.ceil(productIds.length / FAVORITES_PAGE_SIZE);
  const safePage = Math.min(page, totalPages || 1);
  const entries = productIds.slice(
    (safePage - 1) * FAVORITES_PAGE_SIZE,
    safePage * FAVORITES_PAGE_SIZE,
  );

  if (safePage !== page) setPage(safePage);

  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-gray-100 bg-white p-8 text-center">
        <p>{t('empty')}</p>
        <Link href="/catalog" className={primaryClass}>
          {t('browseCatalog')}
        </Link>
      </div>
    );
  }

  return (
    <>
      <ul className="grid grid-cols-1 gap-3">
        {entries.map((productId) => (
          <GuestProduct key={productId} productId={productId} locale={locale} />
        ))}
      </ul>
      {totalPages > 1 && (
        <nav
          className="mt-4 flex items-center justify-center gap-3"
          aria-label={t('pagination')}
        >
          <button
            type="button"
            className={secondaryClass}
            disabled={safePage === 1}
            onClick={() => setPage(safePage - 1)}
          >
            {t('previousPage')}
          </button>
          <span>{t('pageNumber', { page: safePage, total: totalPages })}</span>
          <button
            type="button"
            className={secondaryClass}
            disabled={safePage === totalPages}
            onClick={() => setPage(safePage + 1)}
          >
            {t('nextPage')}
          </button>
        </nav>
      )}
    </>
  );
}

function AccountProduct({
  product,
  locale,
  account,
}: {
  product: Product;
  locale: Locale;
  account: ReturnType<typeof useAccountFavorites>;
}) {
  const t = useTranslations('Favorites');
  const productT = useTranslations('Product');
  const formatPrice = usePriceFormatter();
  const [isAdding, setIsAdding] = useState(false);
  const [feedback, setFeedback] = useState<
    'addedToCart' | 'addToCartError' | 'cartNotReady' | 'unavailable' | null
  >(null);
  const [stock, setStock] = useState(product.stock);
  const userId = useAuthStore((state) => state.user?.id);
  const cartHydrated = useCartHydrated();
  const cartMode = useCartStore((state) => state.mode);
  const mergeReady = useCartStore(isCartReadyForAdd);
  const cartReady = cartHydrated && cartMode === 'authed' && mergeReady;
  const cartQuantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === product.id)?.quantity ?? 0,
  );
  const remaining = stock - cartQuantity;
  const canAdd = !!userId && cartReady && remaining > 0 && !isAdding;

  async function addToCart() {
    if (!canAdd) return;
    const accountId = userId;
    setIsAdding(true);
    setFeedback(null);
    try {
      const fresh = await getPublicProductById(product.id, locale);
      if (useAuthStore.getState().user?.id !== accountId) {
        return;
      }
      if (!fresh) {
        setFeedback('unavailable');
        return;
      }
      setStock(fresh.stock);
      const cart = useCartStore.getState();
      if (
        !useCartStore.persist.hasHydrated() ||
        cart.mode !== 'authed' ||
        !isCartReadyForAdd(cart)
      ) {
        setFeedback('cartNotReady');
        return;
      }
      const quantity =
        cart.items.find((item) => item.productId === fresh.id)?.quantity ?? 0;
      if (fresh.stock <= quantity) {
        setFeedback('addToCartError');
        return;
      }
      const result = await cart.addToCart(fresh, 1);
      if (useAuthStore.getState().user?.id !== accountId) return;
      setFeedback(
        result.status === 'added'
          ? 'addedToCart'
          : result.status === 'not-ready'
            ? 'cartNotReady'
            : 'addToCartError',
      );
    } catch {
      if (useAuthStore.getState().user?.id === accountId) {
        setFeedback('addToCartError');
      }
    } finally {
      if (useAuthStore.getState().user?.id === accountId) setIsAdding(false);
    }
  }

  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <Link
        href={`/catalog/${product.id}`}
        className="flex min-w-0 items-center gap-4 rounded-lg"
      >
        <Image
          src={getProductMainImage(product)}
          width={96}
          height={96}
          alt=""
          unoptimized
          className="h-20 w-20 rounded-lg bg-gray-100 object-cover"
        />
        <div className="min-w-0">
          <h2 className="font-semibold text-charcoal [overflow-wrap:anywhere]">
            {product.name}
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {formatPrice(Number(product.price), product.currency)}
          </p>
        </div>
      </Link>
      <div className="flex min-w-0 flex-col gap-2 sm:items-end">
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <button
            type="button"
            className={secondaryClass}
            aria-label={t('removeNamed', { name: product.name })}
            disabled={!account.complete || account.busy}
            onClick={() => account.change(product.id, 'DELETE')}
          >
            {t('remove')}
          </button>
          <button
            type="button"
            className={primaryClass}
            disabled={!canAdd}
            onClick={() => void addToCart()}
          >
            {isAdding
              ? t('addingToCart')
              : remaining <= 0
                ? productT('outOfStock')
                : productT('addToCart')}
          </button>
        </div>
        {!cartReady && feedback !== 'unavailable' ? (
          <p role="status" className="text-sm text-gray-600">
            {productT('cartNotReady')}
          </p>
        ) : (
          feedback && (
            <p
              className={
                feedback === 'addedToCart' ? 'text-sm' : 'text-sm text-red-600'
              }
              role={feedback === 'addedToCart' ? 'status' : 'alert'}
            >
              {feedback === 'cartNotReady' ? productT(feedback) : t(feedback)}
            </p>
          )
        )}
      </div>
    </li>
  );
}

function AccountFavorites({
  account,
  locale,
}: {
  account: ReturnType<typeof useAccountFavorites>;
  locale: Locale;
}) {
  const t = useTranslations('Favorites');
  const [page, setPage] = useState(1);
  const products = account.products ?? [];
  const totalPages = Math.ceil((account.total ?? 0) / FAVORITES_PAGE_SIZE);
  const safePage = Math.min(page, totalPages || 1);
  const entries = products.slice(
    (safePage - 1) * FAVORITES_PAGE_SIZE,
    safePage * FAVORITES_PAGE_SIZE,
  );

  if (safePage !== page) setPage(safePage);

  if (account.error && !account.products) {
    return (
      <div className="flex items-center gap-3">
        <p role="alert" className="text-red-600">
          {t(account.error)}
        </p>
        <button
          type="button"
          className={secondaryClass}
          onClick={account.retry}
        >
          {t('retry')}
        </button>
      </div>
    );
  }
  if (account.busy && !account.complete) {
    return <p role="status">{t('loading')}</p>;
  }
  if (account.error && account.products) {
    return (
      <>
        <div className="mb-4 flex items-center gap-3">
          <p role="alert" className="text-red-600">
            {t(account.error)}
          </p>
          <button
            type="button"
            className={secondaryClass}
            disabled={account.busy}
            onClick={account.retry}
          >
            {t('retry')}
          </button>
        </div>
        {entries.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-gray-100 bg-white p-8 text-center">
            <p>{t('empty')}</p>
            <Link href="/catalog" className={primaryClass}>
              {t('browseCatalog')}
            </Link>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3">
            {entries.map((product) => (
              <AccountProduct
                key={product.id}
                product={product}
                locale={locale}
                account={account}
              />
            ))}
          </ul>
        )}
      </>
    );
  }
  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-gray-100 bg-white p-8 text-center">
        <p>{t('empty')}</p>
        <Link href="/catalog" className={primaryClass}>
          {t('browseCatalog')}
        </Link>
      </div>
    );
  }

  return (
    <>
      <ul className="grid grid-cols-1 gap-3">
        {entries.map((product) => (
          <AccountProduct
            key={product.id}
            product={product}
            locale={locale}
            account={account}
          />
        ))}
      </ul>
      {totalPages > 1 && (
        <nav
          className="mt-4 flex items-center justify-center gap-3"
          aria-label={t('pagination')}
        >
          <button
            type="button"
            className={secondaryClass}
            disabled={safePage === 1}
            onClick={() => setPage(safePage - 1)}
          >
            {t('previousPage')}
          </button>
          <span>{t('pageNumber', { page: safePage, total: totalPages })}</span>
          <button
            type="button"
            className={secondaryClass}
            disabled={safePage === totalPages}
            onClick={() => setPage(safePage + 1)}
          >
            {t('nextPage')}
          </button>
        </nav>
      )}
    </>
  );
}

export default function FavoritesPage() {
  const t = useTranslations('Favorites');
  const language = useLocale();
  const locale = isLocale(language) ? language : routing.defaultLocale;
  const status = useGuestFavoritesStatus();
  const account = useAccountFavorites(status === 'account');

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
      <h1 className="mb-6 text-2xl font-bold text-charcoal">{t('title')}</h1>
      {status === 'guest' ? (
        <GuestFavorites locale={locale} />
      ) : status === 'account' && account.userId ? (
        <AccountFavorites account={account} locale={locale} />
      ) : (
        <p
          role="status"
          className="rounded-2xl border border-gray-100 bg-white p-6 text-gray-600"
        >
          {t('loading')}
        </p>
      )}
    </section>
  );
}
