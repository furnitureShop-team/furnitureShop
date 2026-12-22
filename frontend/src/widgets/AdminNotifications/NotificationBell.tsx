'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { useNotificationsStore } from '@/store/useNotificationsStore';
import {
  notificationHref,
  type StaffNotification,
} from '@/lib/notificationsApi';

type View = 'new' | 'history';

function NotificationIcon({ type }: { type: StaffNotification['type'] }) {
  return (
    <span
      aria-hidden="true"
      className="notification-icon flex size-9 shrink-0 items-center justify-center rounded-full"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-[18px]"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {type === 'ORDER_CREATED' ? (
          <>
            <path d="M6 7h12l-1 13H7L6 7Z" />
            <path d="M9 7a3 3 0 0 1 6 0" />
          </>
        ) : (
          <path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12Z" />
        )}
      </svg>
    </span>
  );
}

function NotificationText({
  item,
  isUnread,
}: {
  item: StaffNotification;
  isUnread: boolean;
}) {
  const t = useTranslations('AdminNotifications');
  const locale = useLocale();
  const titleClass = `block truncate text-gray-900 ${
    isUnread ? 'font-semibold' : 'font-medium'
  }`;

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
        <span className={titleClass}>{t('orderCreated')}</span>
        <span className="block truncate text-gray-600">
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
      <span className={titleClass}>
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

const iconButtonClass =
  'flex size-8 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900';

export default function NotificationBell() {
  const t = useTranslations('AdminNotifications');
  const format = useFormatter();
  const router = useRouter();
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<View>('new');
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const unread = useNotificationsStore((state) => state.unread);
  const history = useNotificationsStore((state) => state.history);
  const unreadCount = useNotificationsStore((state) => state.unreadCount);
  const {
    markRead,
    markAllRead,
    loadMore,
    load,
    openHistory,
    deleteFromHistory,
    clearHistory,
  } = useNotificationsStore.getState();

  const list = view === 'new' ? unread : history;
  const isNew = view === 'new';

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

  // The bell always opens on the new notifications.
  const toggle = () => {
    setIsOpen((current) => !current);
    setView('new');
    setIsConfirmingClear(false);
  };

  const showView = (next: View) => {
    setView(next);
    setIsConfirmingClear(false);
    if (next === 'history') void openHistory();
  };

  const open = (item: StaffNotification) => {
    if (!item.readAt) void markRead(item.id);
    const href = notificationHref(item);
    if (href) {
      setIsOpen(false);
      router.push(href as never);
    }
  };

  const confirmClear = () => {
    setIsConfirmingClear(false);
    void clearHistory();
  };

  const retry = () => void (isNew ? load() : openHistory());
  const badge = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={toggle}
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
          className="absolute right-0 z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl"
        >
          <div className="flex min-h-14 items-center justify-between gap-2 border-b border-gray-100 py-2 pl-4 pr-2">
            {isNew ? (
              <>
                <p className="font-semibold text-gray-900">{t('title')}</p>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void markAllRead()}
                    disabled={unreadCount === 0}
                    className="rounded-md px-2 py-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 disabled:opacity-40"
                  >
                    {t('markAllRead')}
                  </button>
                  <button
                    type="button"
                    onClick={() => showView('history')}
                    aria-label={t('openHistory')}
                    title={t('openHistory')}
                    className={iconButtonClass}
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="size-[18px]"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                      <path d="M3 3v5h5" />
                      <path d="M12 7v5l3 2" />
                    </svg>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex min-w-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => showView('new')}
                    aria-label={t('back')}
                    title={t('back')}
                    className={`-ml-2 ${iconButtonClass}`}
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="size-[18px]"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                  </button>
                  <p className="truncate font-semibold text-gray-900">
                    {t('historyTitle')}
                  </p>
                </div>
                {isConfirmingClear ? (
                  <span className="flex shrink-0 items-center gap-1 text-sm">
                    <span className="text-gray-600">{t('clearConfirm')}</span>
                    <button
                      type="button"
                      onClick={confirmClear}
                      className="rounded-md px-2 py-1.5 font-semibold text-red-600"
                    >
                      {t('clearYes')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsConfirmingClear(false)}
                      className="rounded-md px-2 py-1.5 font-medium text-gray-600 hover:text-gray-900"
                    >
                      {t('clearNo')}
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsConfirmingClear(true)}
                    disabled={history.items.length === 0}
                    className="shrink-0 rounded-md px-2 py-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 disabled:opacity-40"
                  >
                    {t('clearHistory')}
                  </button>
                )}
              </>
            )}
          </div>

          <ul
            aria-label={isNew ? t('title') : t('historyTitle')}
            className="max-h-[26rem] overflow-y-auto"
          >
            {list.items.map((item) => (
              <li
                key={item.id}
                className={`group relative flex items-center gap-1 border-b border-gray-100 pr-2 last:border-b-0 ${
                  isNew ? 'notification-unread' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => open(item)}
                  className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-4 text-left text-sm hover:bg-gray-50"
                >
                  <NotificationIcon type={item.type} />
                  <span className="min-w-0 flex-1">
                    <NotificationText item={item} isUnread={isNew} />
                    <span className="mt-1 block text-xs text-gray-500">
                      {format.relativeTime(new Date(item.createdAt))}
                    </span>
                  </span>
                  {isNew && <span className="sr-only">{t('unread')}</span>}
                </button>
                {isNew ? (
                  <button
                    type="button"
                    onClick={() => void markRead(item.id)}
                    aria-label={t('markRead')}
                    title={t('markRead')}
                    className={iconButtonClass}
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="size-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m5 12 5 5 9-10" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void deleteFromHistory(item.id)}
                    aria-label={t('delete')}
                    title={t('delete')}
                    className={iconButtonClass}
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="size-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                    >
                      <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                  </button>
                )}
              </li>
            ))}
          </ul>

          {list.items.length === 0 && !list.isLoading && !list.hasError && (
            <p className="px-4 py-8 text-center text-sm text-gray-500">
              {isNew ? t('emptyNew') : t('emptyHistory')}
            </p>
          )}
          {list.items.length === 0 && list.isLoading && (
            <p className="px-4 py-8 text-center text-sm text-gray-500">
              {t('loading')}
            </p>
          )}
          {list.hasError && (
            <div className="px-4 py-4 text-center text-sm text-red-600">
              <p role="alert">{t('loadError')}</p>
              <button
                type="button"
                onClick={retry}
                className="mt-2 font-medium underline"
              >
                {t('retry')}
              </button>
            </div>
          )}
          {list.nextCursor && (
            <button
              type="button"
              onClick={() => void loadMore(isNew ? 'unread' : 'read')}
              disabled={list.isLoading}
              className="w-full border-t border-gray-100 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {list.isLoading ? t('loading') : t('loadMore')}
            </button>
          )}
          {isNew ? (
            <button
              type="button"
              onClick={() => showView('history')}
              className="w-full border-t border-gray-100 px-4 py-2.5 text-center text-sm font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900"
            >
              {t('openHistory')}
            </button>
          ) : (
            <p className="border-t border-gray-100 px-4 py-2 text-center text-xs text-gray-500">
              {t('historyHint')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
