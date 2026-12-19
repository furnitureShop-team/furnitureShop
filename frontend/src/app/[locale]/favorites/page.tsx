'use client';

import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Link } from '@/i18n/navigation';
import { isLocale, routing, type Locale } from '@/i18n/routing';
import { CartRequestError } from '@/lib/cartApi';
import { getPublicProductById } from '@/lib/cartProductApi';
import { usePriceFormatter } from '@/lib/format';
import { getProductMainImage } from '@/lib/product';
import {
  FAVORITES_PAGE_SIZE,
  useAccountFavorites,
} from '@/store/useAccountFavorites';
import { selectWishlistSession, useAuthStore } from '@/store/useAuthStore';
import { useCartHydrated, useCartStore } from '@/store/useCartStore';
import {
  canUseGuestFavorites,
  useFavoritesStore,
  useGuestFavoritesStatus,
} from '@/store/useFavoritesStore';
import {
  useFavoriteProducts,
  type FavoriteLookup,
  type LookupActions,
} from './useFavoriteProducts';

const actionClass =
  'inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50';
const primaryClass = `${actionClass} bg-brand text-charcoal enabled:hover:bg-brand-hover`;
const secondaryClass = `${actionClass} border border-gray-200 bg-white text-charcoal hover:border-brand`;
function FavoriteProduct({
  productId,
  locale,
  lookup,
  actions,
  rateLimit,
  removeRef,
  onRemove,
}: {
  productId: string;
  locale: Locale;
  lookup: FavoriteLookup | undefined;
  actions: RefObject<LookupActions | null>;
  rateLimit: ReturnType<typeof useFavoriteProducts>['rateLimit'];
  removeRef: (element: HTMLButtonElement | null) => void;
  onRemove: (origin?: HTMLButtonElement) => void;
}) {
  const t = useTranslations('Favorites');
  const productT = useTranslations('Product');
  const formatPrice = usePriceFormatter();
  const cartHydrated = useCartHydrated();
  const cartMode = useCartStore((state) => state.mode);
  const cartQuantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === productId)?.quantity ?? 0,
  );
  const addRequest = useRef<AbortController | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [feedback, setFeedback] = useState<
    'addedToCart' | 'addToCartError' | null
  >(null);
  useEffect(
    () => () => {
      const request = addRequest.current;
      addRequest.current = null;
      request?.abort();
    },
    [],
  );

  const product = lookup?.product;
  const remaining = Math.max(0, (product?.stock ?? 0) - cartQuantity);
  const canAdd =
    lookup?.status === 'ready' &&
    rateLimit !== 'waiting' &&
    cartHydrated &&
    cartMode === 'guest' &&
    remaining > 0;

  async function addToCart() {
    if (!canAdd || addRequest.current || !actions.current?.canCheckStock())
      return;
    if (!canUseGuestFavorites()) return;

    const request = new AbortController();
    addRequest.current = request;
    setIsAdding(true);
    setFeedback(null);

    function isCurrent() {
      return (
        !request.signal.aborted &&
        canUseGuestFavorites() &&
        useFavoritesStore.getState().productIds.includes(productId)
      );
    }

    function cancelIfObsolete() {
      if (!isCurrent()) request.abort();
    }
    const unsubscribeAuth = useAuthStore.subscribe(cancelIfObsolete);
    const unsubscribeFavorites = useFavoritesStore.subscribe(cancelIfObsolete);

    try {
      const fresh = await getPublicProductById(
        productId,
        locale,
        request.signal,
      );
      if (!isCurrent()) return;

      actions.current?.updateProduct(productId, fresh);
      const cart = useCartStore.getState();
      const quantity =
        cart.items.find((item) => item.productId === productId)?.quantity ?? 0;
      if (!fresh || fresh.stock <= quantity) return;
      if (!useCartStore.persist.hasHydrated() || cart.mode !== 'guest') return;

      await cart.addToCart(fresh, 1);
      if (!isCurrent()) return;
      const updatedQuantity =
        useCartStore
          .getState()
          .items.find((item) => item.productId === productId)?.quantity ?? 0;
      setFeedback(
        updatedQuantity > quantity ? 'addedToCart' : 'addToCartError',
      );
    } catch (error) {
      if (isCurrent()) {
        actions.current?.reportRateLimit(error);
        setFeedback('addToCartError');
      }
    } finally {
      unsubscribeAuth();
      unsubscribeFavorites();
      if (addRequest.current === request) {
        addRequest.current = null;
        setIsAdding(false);
      }
    }
  }

  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      {product ? (
        <Link
          href={`/catalog/${product.id}`}
          className="flex min-w-0 items-center gap-4 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <Image
            src={getProductMainImage(product)}
            width={96}
            height={96}
            alt=""
            unoptimized
            className="h-20 w-20 shrink-0 rounded-lg bg-gray-100 object-cover sm:h-24 sm:w-24"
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
        <p
          className="text-sm text-gray-600"
          role={lookup?.status === 'error' ? undefined : 'status'}
        >
          {!lookup || lookup.status === 'loading'
            ? t('loading')
            : lookup.status === 'error'
              ? t('productLoadError')
              : t('unavailable')}
        </p>
      )}
      <div className="flex min-w-0 flex-col gap-2 sm:items-end">
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <button
            type="button"
            ref={removeRef}
            className={secondaryClass}
            aria-label={
              product ? t('removeNamed', { name: product.name }) : undefined
            }
            onClick={(event) => {
              onRemove(event.detail === 0 ? event.currentTarget : undefined);
            }}
          >
            {t('remove')}
          </button>
          {product && (
            <button
              type="button"
              className={primaryClass}
              disabled={!canAdd || isAdding}
              onClick={() => void addToCart()}
            >
              {isAdding
                ? t('addingToCart')
                : remaining === 0
                  ? productT('outOfStock')
                  : productT('addToCart')}
            </button>
          )}
          {product !== undefined && remaining === 0 && (
            <button
              type="button"
              className={secondaryClass}
              disabled={
                isAdding || lookup?.status === 'loading' || rateLimit !== null
              }
              onClick={() => {
                setFeedback(null);
                actions.current?.refresh(productId);
              }}
            >
              {t('refreshAvailability')}
            </button>
          )}
        </div>
        {feedback && (
          <p
            className="text-sm"
            role={feedback === 'addToCartError' ? 'alert' : 'status'}
          >
            {t(feedback)}
          </p>
        )}
      </div>
    </li>
  );
}

function FavoritesList({ locale }: { locale: Locale }) {
  const t = useTranslations('Favorites');
  const productIds = useFavoritesStore((state) => state.productIds);
  const { entries, rateLimit, actions } = useFavoriteProducts(locale);
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());
  const browseCatalog = useRef<HTMLAnchorElement>(null);
  const pendingFocus = useRef<{
    id: string;
    index: number;
    origin: HTMLButtonElement;
  } | null>(null);

  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending || productIds.includes(pending.id)) return;
    pendingFocus.current = null;
    if (
      document.activeElement !== document.body &&
      document.activeElement !== pending.origin
    )
      return;
    const nextId = productIds[Math.min(pending.index, productIds.length - 1)];
    if (nextId) removeButtons.current.get(nextId)?.focus();
    else browseCatalog.current?.focus();
  }, [productIds]);

  if (productIds.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-gray-100 bg-white p-8 text-center">
        <p>{t('empty')}</p>
        <Link
          href="/catalog"
          ref={browseCatalog}
          className={`${primaryClass} hover:bg-brand-hover`}
        >
          {t('browseCatalog')}
        </Link>
      </div>
    );
  }

  const hasError =
    rateLimit !== null ||
    productIds.some((id) => entries.get(id)?.status === 'error');
  return (
    <>
      {hasError && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-red-600">
            {t(rateLimit === 'waiting' ? 'rateLimited' : 'loadError')}
          </p>
          <button
            type="button"
            className={secondaryClass}
            disabled={rateLimit === 'waiting'}
            onClick={() => actions.current?.retry()}
          >
            {t('retry')}
          </button>
        </div>
      )}
      <ul className="grid grid-cols-1 gap-3">
        {productIds.map((productId, index) => (
          <FavoriteProduct
            key={productId}
            productId={productId}
            locale={locale}
            lookup={entries.get(productId)}
            actions={actions}
            rateLimit={rateLimit}
            removeRef={(element) => {
              if (element) removeButtons.current.set(productId, element);
              else removeButtons.current.delete(productId);
            }}
            onRemove={(origin) => {
              if (!canUseGuestFavorites()) return;
              if (origin && document.activeElement === origin) {
                pendingFocus.current = { id: productId, index, origin };
              }
              useFavoritesStore.getState().remove(productId);
            }}
          />
        ))}
      </ul>
    </>
  );
}

function AccountFavoriteAdd({
  product,
  locale,
}: {
  product: NonNullable<
    ReturnType<typeof useAccountFavorites>['products']
  >[number];
  locale: Locale;
}) {
  const t = useTranslations('Favorites');
  const productT = useTranslations('Product');
  const session = useAuthStore(selectWishlistSession);
  const hydrated = useCartHydrated();
  const ready = useCartStore(
    (state) =>
      state.mode === 'authed' &&
      state.accountSession === session &&
      state.isMergeCompleted &&
      !state.isMergePending,
  );
  const pending = useCartStore(
    (state) => state.favoriteAddPending || state.cartOperationPending,
  );
  const uncertain = useCartStore((state) => {
    const mutation = session && state.pendingMutations[session.user.id];
    return mutation?.command.kind === 'add' &&
      mutation.command.productId === product.id &&
      mutation.command.quantity === 1
      ? mutation.key
      : null;
  });
  const quantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === product.id)?.quantity ?? 0,
  );
  const [stock, setStock] = useState(product.stock);
  const [feedback, setFeedback] = useState<
    | 'addedToCart'
    | 'addToCartError'
    | 'addToCartUncertain'
    | 'addToCartExpired'
    | null
  >(null);
  const [adding, setAdding] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const remaining = stock - quantity;
  const canRetry = Boolean(
    session && hydrated && ready && !pending && uncertain,
  );
  const canAdd =
    session && hydrated && ready && !pending && !uncertain && remaining > 0;

  async function add(retry = false) {
    if (!(retry ? canRetry : canAdd) || !session || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const isCurrent = () =>
      !controller.signal.aborted &&
      selectWishlistSession(useAuthStore.getState()) === session;
    const unsubscribe = useAuthStore.subscribe(() => {
      if (!isCurrent()) controller.abort();
    });
    setAdding(true);
    setFeedback(null);
    try {
      const fresh = retry
        ? product
        : await getPublicProductById(product.id, locale, controller.signal);
      if (!isCurrent()) return;
      setStock(fresh?.stock ?? 0);
      const result = fresh
        ? await useCartStore
            .getState()
            .addAccountFavorite(
              fresh,
              session,
              controller.signal,
              retry ? (uncertain ?? undefined) : undefined,
            )
        : { added: false };
      if (isCurrent()) {
        if (result.stock !== undefined) setStock(result.stock);
        setFeedback(result.added ? 'addedToCart' : 'addToCartError');
      }
    } catch (error) {
      if (isCurrent()) {
        const pendingCommand =
          useCartStore.getState().pendingMutations[session.user.id]?.command;
        setFeedback(
          error instanceof CartRequestError && error.status === 410
            ? 'addToCartExpired'
            : pendingCommand?.kind === 'add' &&
                pendingCommand.productId === product.id
              ? 'addToCartUncertain'
              : 'addToCartError',
        );
      }
    } finally {
      unsubscribe();
      if (request.current === controller) {
        request.current = null;
        if (!controller.signal.aborted) setAdding(false);
      }
    }
  }

  return (
    <>
      <button
        type="button"
        className={primaryClass}
        disabled={!canAdd || adding}
        onClick={() => void add()}
      >
        {adding
          ? t('addingToCart')
          : remaining <= 0
            ? productT('outOfStock')
            : productT('addToCart')}
      </button>
      {uncertain && (
        <button
          type="button"
          className={secondaryClass}
          disabled={!canRetry || adding}
          onClick={() => void add(true)}
        >
          {t('retry')}
        </button>
      )}
      {feedback && (
        <p
          className="w-full text-sm"
          role={feedback === 'addedToCart' ? 'status' : 'alert'}
        >
          {t(feedback)}
        </p>
      )}
    </>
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
  const formatPrice = usePriceFormatter();
  const [requestedPage, setPage] = useState(1);
  const { products, error, busy } = account;
  const totalPages = Math.ceil((account.total ?? 0) / FAVORITES_PAGE_SIZE);
  const loadedPages = Math.ceil((products?.length ?? 0) / FAVORITES_PAGE_SIZE);
  const page = Math.min(requestedPage, loadedPages || 1, totalPages || 1);
  const offset = (page - 1) * FAVORITES_PAGE_SIZE;
  const canRemove =
    account.complete &&
    !busy &&
    !account.coolingDown &&
    (!error || error === 'mergeError');

  return (
    <>
      {error && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-red-600">
            {t(error)}
          </p>
          <button
            type="button"
            disabled={busy || account.coolingDown}
            className={secondaryClass}
            onClick={() => {
              if (error === 'sessionExpired') window.location.reload();
              else account.retry();
            }}
          >
            {t(error === 'sessionExpired' ? 'reload' : 'retry')}
          </button>
        </div>
      )}
      {account.waitingForPage ? (
        <p role="status">{t('rateLimited')}</p>
      ) : busy && !account.complete ? (
        <p role="status">{t('loading')}</p>
      ) : null}
      {products?.length === 0 && (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-gray-100 bg-white p-8 text-center">
          <p>{t('empty')}</p>
          <Link href="/catalog" className={primaryClass}>
            {t('browseCatalog')}
          </Link>
        </div>
      )}
      {products && products.length > 0 && (
        <ul className="grid grid-cols-1 gap-3" aria-busy={busy}>
          {products
            .slice(offset, offset + FAVORITES_PAGE_SIZE)
            .map((product) => (
              <li
                key={product.id}
                className="flex min-w-0 flex-col gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <Link
                  href={`/catalog/${product.id}`}
                  className="flex min-w-0 items-center gap-4 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <Image
                    src={getProductMainImage(product)}
                    width={96}
                    height={96}
                    alt=""
                    unoptimized
                    className="h-20 w-20 shrink-0 rounded-lg bg-gray-100 object-cover sm:h-24 sm:w-24"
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
                <div className="flex min-w-0 flex-wrap gap-2 sm:justify-end">
                  <button
                    type="button"
                    className={secondaryClass}
                    aria-label={t('removeNamed', { name: product.name })}
                    disabled={!canRemove}
                    onClick={() => account.change(product.id, 'DELETE')}
                  >
                    {t('remove')}
                  </button>
                  <AccountFavoriteAdd product={product} locale={locale} />
                </div>
              </li>
            ))}
        </ul>
      )}
      {totalPages > 1 && (
        <nav
          className="mt-4 flex flex-wrap items-center justify-center gap-3"
          aria-label={t('pagination')}
        >
          <button
            type="button"
            className={secondaryClass}
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            {t('previousPage')}
          </button>
          <span aria-live="polite">
            {t('pageNumber', { page, total: totalPages })}
          </span>
          <button
            type="button"
            className={secondaryClass}
            disabled={page >= totalPages || page >= loadedPages}
            onClick={() => setPage(page + 1)}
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
  const currentLocale = useLocale();
  const locale = isLocale(currentLocale)
    ? currentLocale
    : routing.defaultLocale;
  const status = useGuestFavoritesStatus();
  const account = useAccountFavorites(status === 'accountUnavailable');

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
      <h1 className="mb-6 text-2xl font-bold text-charcoal sm:text-3xl">
        {t('title')}
      </h1>
      {status === 'guest' ? (
        <FavoritesList key={locale} locale={locale} />
      ) : account.userId ? (
        <AccountFavorites
          key={`${account.userId}:${locale}`}
          account={account}
          locale={locale}
        />
      ) : (
        <p
          role="status"
          className="rounded-2xl border border-gray-100 bg-white p-6 text-gray-600"
        >
          {t(status)}
        </p>
      )}
    </section>
  );
}
