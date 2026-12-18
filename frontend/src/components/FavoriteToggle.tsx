'use client';

import { useTranslations } from 'next-intl';
import { useAccountFavorites } from '@/store/useAccountFavorites';
import {
  useFavoritesStore,
  useGuestFavoritesStatus,
} from '@/store/useFavoritesStore';

export function FavoriteIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="h-5 w-5"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
    >
      <path d="M20.8 8.6c0 4.1-5.1 7.7-8.8 10.4-3.7-2.7-8.8-6.3-8.8-10.4a4.6 4.6 0 0 1 8.8-2 4.6 4.6 0 0 1 8.8 2Z" />
    </svg>
  );
}

export function FavoriteToggle({
  productId,
  productName,
}: {
  productId: string;
  productName: string;
}) {
  const t = useTranslations('Favorites');
  const status = useGuestFavoritesStatus();
  const saved = useFavoritesStore((state) =>
    state.productIds.includes(productId),
  );
  const account = useAccountFavorites(status === 'accountUnavailable');
  const selected =
    status === 'guest'
      ? saved
      : account.products?.some((product) => product.id === productId)
        ? true
        : account.complete || status === 'loading'
          ? false
          : undefined;
  const canChangeAccount =
    account.complete &&
    !account.busy &&
    !account.coolingDown &&
    (!account.error || account.error === 'mergeError');
  const label = t('toggle', { name: productName });
  const title = account.error
    ? t(account.error)
    : status === 'accountUnavailable' && !account.userId
      ? t('accountUnavailable')
      : label;

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      title={title}
      disabled={status !== 'guest' && !canChangeAccount}
      onClick={() => {
        if (status === 'guest') useFavoritesStore.getState().toggle(productId);
        else account.change(productId, selected ? 'DELETE' : 'PUT');
      }}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm transition enabled:cursor-pointer enabled:hover:border-brand enabled:hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-45 ${selected ? 'text-red-600' : 'text-charcoal'}`}
    >
      <FavoriteIcon filled={selected} />
    </button>
  );
}
