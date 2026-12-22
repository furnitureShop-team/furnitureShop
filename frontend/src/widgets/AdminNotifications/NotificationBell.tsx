'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { useNotificationsStore } from '@/store/useNotificationsStore';
import {
  notificationHref,
  type StaffNotification,
} from '@/lib/notificationsApi';

function NotificationText({ item }: { item: StaffNotification }) {
  const t = useTranslations('AdminNotifications');
  const locale = useLocale();

  if (item.type === 'ORDER_CREATED') {
    const amount = Number(item.data.totalAmount);
    const total = Number.isFinite(amount)
      ? new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: item.data.currency || 'KGS',
          maximumFractionDigits: 2,
        }).format(amount)
      : '';
    return (
      <>
        <span className="block font-medium text-gray-900">
          {t('orderCreated')}
        </span>
        <span className="block text-gray-600">
          {t('orderDetails', {
            customer: item.data.customerName ?? '—',
            total,
          })}
        </span>
      </>
    );
  }

  return (
    <>
      <span className="block font-medium text-gray-900">
        {t(
          item.type === 'SUPPORT_CONVERSATION_CREATED'
            ? 'supportConversation'
            : 'supportMessage',
          { name: item.data.visitorName ?? '—' },
        )}
      </span>
      {item.data.preview && (
        <span className="block truncate text-gray-600">
          {item.data.preview}
        </span>
      )}
    </>
  );
}

export default function NotificationBell() {
  const t = useTranslations('AdminNotifications');
  const format = useFormatter();
  const router = useRouter();
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const items = useNotificationsStore((state) => state.items);
  const unreadCount = useNotificationsStore((state) => state.unreadCount);
  const nextCursor = useNotificationsStore((state) => state.nextCursor);
  const isLoading = useNotificationsStore((state) => state.isLoading);
  const hasError = useNotificationsStore((state) => state.hasError);
  const { markRead, markAllRead, loadMore, load } =
    useNotificationsStore.getState();

  useEffect(() => {
    if (!isOpen) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') setIsOpen(false);
        return;
      }
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [isOpen]);

  const open = (item: StaffNotification) => {
    void markRead(item.id);
    const href = notificationHref(item);
    if (href) {
      setIsOpen(false);
      router.push(href as never);
    }
  };

  const badge = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={
          unreadCount > 0
            ? t('openWithUnread', { count: unreadCount })
            : t('open')
        }
        className="relative flex size-10 items-center justify-center rounded-lg border border-gray-200 text-gray-700 hover:border-gray-400"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
        >
          <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-semibold leading-5 text-white">
            {badge}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          id={panelId}
          role="dialog"
          aria-label={t('title')}
          className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <p className="font-semibold text-gray-900">{t('title')}</p>
            <button
              type="button"
              onClick={() => void markAllRead()}
              disabled={unreadCount === 0}
              className="text-sm font-medium text-gray-600 hover:text-gray-900 disabled:opacity-40"
            >
              {t('markAllRead')}
            </button>
          </div>

          <ul className="max-h-96 overflow-y-auto">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => open(item)}
                  className={`flex w-full gap-3 px-4 py-3 text-left text-sm hover:bg-gray-50 ${
                    item.readAt ? '' : 'bg-blue-50/60'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      item.readAt ? 'bg-transparent' : 'bg-blue-600'
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <NotificationText item={item} />
                    <span className="mt-1 block text-xs text-gray-500">
                      {format.relativeTime(new Date(item.createdAt))}
                    </span>
                  </span>
                  {!item.readAt && (
                    <span className="sr-only">{t('unread')}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>

          {items.length === 0 && !isLoading && !hasError && (
            <p className="px-4 py-6 text-center text-sm text-gray-500">
              {t('empty')}
            </p>
          )}
          {hasError && (
            <div className="px-4 py-4 text-center text-sm text-red-600">
              <p role="alert">{t('loadError')}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-2 font-medium underline"
              >
                {t('retry')}
              </button>
            </div>
          )}
          {nextCursor && (
            <button
              type="button"
              onClick={() => void loadMore()}
              disabled={isLoading}
              className="w-full border-t border-gray-100 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {isLoading ? t('loading') : t('loadMore')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
