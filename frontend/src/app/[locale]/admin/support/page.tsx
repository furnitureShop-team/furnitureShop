'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { useStaffRealtime } from '@/providers/StaffRealtimeProvider';
import { RealtimeEvent } from '@/lib/realtime/socket';
import {
  getSupportConversation,
  getSupportConversations,
  upsertConversation,
  type SupportConversationSummary,
  type SupportMessage,
  type SupportStatus,
} from '@/lib/supportApi';
import ConversationThread from './ConversationThread';
import { initials } from '@/lib/chatDays';

export default function AdminSupportPage() {
  const t = useTranslations('AdminSupport');
  const format = useFormatter();
  const router = useRouter();
  const selectedId = useSearchParams().get('conversation');
  const { socket, connectionId } = useStaffRealtime();

  const [status, setStatus] = useState<SupportStatus>('OPEN');
  const [conversations, setConversations] = useState<
    SupportConversationSummary[]
  >([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const selectedIdRef = useRef(selectedId);
  const statusRef = useRef(status);
  const conversationsRef = useRef(conversations);
  useEffect(() => {
    selectedIdRef.current = selectedId;
    statusRef.current = status;
    conversationsRef.current = conversations;
  });

  const applyList = (page: {
    items: SupportConversationSummary[];
    nextCursor: string | null;
  }) => {
    setConversations(page.items);
    setNextCursor(page.nextCursor);
    setListState('ready');
  };

  // On start, on a status change and after a reconnect.
  useEffect(() => {
    let cancelled = false;
    getSupportConversations(status).then(
      (page) => {
        if (cancelled) return;
        setConversations(page.items);
        setNextCursor(page.nextCursor);
        setListState('ready');
      },
      () => !cancelled && setListState('error'),
    );
    return () => {
      cancelled = true;
    };
  }, [status, connectionId]);

  const retryList = () => {
    setListState('loading');
    getSupportConversations(status).then(applyList, () =>
      setListState('error'),
    );
  };

  const showStatus = (next: SupportStatus) => {
    if (next === status) return;
    setListState('loading');
    setConversations([]);
    setNextCursor(null);
    setStatus(next);
  };

  const loadMore = async () => {
    if (!nextCursor) return;
    try {
      const page = await getSupportConversations(status, nextCursor);
      setConversations((current) =>
        page.items.reduce(
          (list, item) => upsertConversation(list, item, status),
          current,
        ),
      );
      setNextCursor(page.nextCursor);
    } catch {
      setListState('error');
    }
  };

  const onSummary = useCallback((summary: SupportConversationSummary) => {
    setConversations((current) =>
      upsertConversation(current, summary, statusRef.current),
    );
  }, []);

  useEffect(() => {
    if (!socket) return;

    const onMessage = ({
      conversationId,
      message,
    }: {
      conversationId: string;
      message: SupportMessage;
    }) => {
      const existing = conversationsRef.current.find(
        ({ id }) => id === conversationId,
      );
      if (!existing) {
        // Outside the loaded page (or the other status): fetch its summary.
        void getSupportConversation(conversationId)
          .then(onSummary)
          .catch(() => undefined);
        return;
      }
      onSummary({
        ...existing,
        lastMessageAt: message.createdAt,
        lastMessage: {
          body: message.body,
          sender: message.sender,
          createdAt: message.createdAt,
        },
        unread:
          message.sender === 'CUSTOMER' &&
          conversationId !== selectedIdRef.current,
      });
    };

    socket.on(RealtimeEvent.SupportConversation, onSummary);
    socket.on(RealtimeEvent.SupportMessage, onMessage);
    return () => {
      socket.off(RealtimeEvent.SupportConversation, onSummary);
      socket.off(RealtimeEvent.SupportMessage, onMessage);
    };
  }, [socket, onSummary]);

  const select = (id: string | null) =>
    router.replace(
      (id
        ? `/admin/support?conversation=${encodeURIComponent(id)}`
        : '/admin/support') as never,
    );

  return (
    <div>
      <div className="grid h-[calc(100svh-7rem)] min-h-[26rem] overflow-hidden rounded-2xl border border-gray-200 bg-white sm:h-[calc(100svh-8rem)] lg:h-[calc(100svh-9rem)] lg:grid-cols-[21rem_1fr]">
        <section
          aria-label={t('listLabel')}
          className={`min-h-0 flex-col border-gray-200 lg:flex lg:border-r ${
            selectedId ? 'hidden' : 'flex'
          }`}
        >
          <div className="border-b border-gray-100 px-4 pb-3 pt-4">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-gray-900">
                {t('title')}
              </h1>
              <button
                type="button"
                onClick={() => setShowInfo((current) => !current)}
                aria-expanded={showInfo}
                aria-controls="support-info"
                aria-label={t('aboutLabel')}
                className={`flex size-7 items-center justify-center rounded-full border text-xs font-semibold transition ${
                  showInfo
                    ? 'border-gray-400 bg-gray-100 text-gray-900'
                    : 'border-gray-200 text-gray-500 hover:text-gray-900'
                }`}
              >
                i
              </button>
            </div>
            {showInfo && (
              <p
                id="support-info"
                className="mt-2 rounded-xl bg-gray-50 px-3 py-2 text-xs leading-snug text-gray-600"
              >
                {t('description')}
              </p>
            )}
            <div
              role="tablist"
              aria-label={t('filterLabel')}
              className="mt-3 flex gap-1 rounded-xl bg-gray-50 p-1"
            >
              {(['OPEN', 'CLOSED'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="tab"
                  aria-selected={status === option}
                  onClick={() => showStatus(option)}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    status === option
                      ? 'analytics-segment-active shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {t(option === 'OPEN' ? 'filterOpen' : 'filterClosed')}
                </button>
              ))}
            </div>
          </div>

          <ul className="flex-1 overflow-y-auto">
            {conversations.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => select(item.id)}
                  aria-current={item.id === selectedId || undefined}
                  className={`flex w-full gap-3 border-b border-gray-100 px-4 py-3 text-left hover:bg-gray-50 ${
                    item.id === selectedId ? 'bg-gray-100' : ''
                  }`}
                >
                  <span className="relative shrink-0" aria-hidden="true">
                    <span className="flex size-10 items-center justify-center rounded-full bg-gray-100 text-sm font-semibold text-gray-700">
                      {initials(item.visitorName)}
                    </span>
                    {item.unread && (
                      <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full border-2 border-white bg-blue-600" />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-gray-900">
                        {item.visitorName}
                      </span>
                      <span className="shrink-0 text-xs text-gray-500">
                        {format.dateTime(new Date(item.lastMessageAt), {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </span>
                    {item.lastMessage && (
                      <span className="line-clamp-2 text-sm text-gray-600">
                        {item.lastMessage.sender === 'MANAGER' &&
                          `${t('managerPrefix')} `}
                        {item.lastMessage.body}
                      </span>
                    )}
                    <span className="flex items-center gap-2 text-xs text-gray-500">
                      {item.unread && (
                        <span className="rounded-full bg-blue-600 px-2 py-0.5 font-semibold text-white">
                          {t('unread')}
                        </span>
                      )}
                      {item.assignedManager
                        ? t('assignedTo', { name: item.assignedManager.name })
                        : t('unassigned')}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {listState === 'ready' && conversations.length === 0 && (
            <p className="p-6 text-center text-sm text-gray-500">
              {t(status === 'OPEN' ? 'emptyOpen' : 'emptyClosed')}
            </p>
          )}
          {listState === 'loading' && conversations.length === 0 && (
            <p className="p-6 text-center text-sm text-gray-500">
              {t('loading')}
            </p>
          )}
          {listState === 'error' && (
            <div className="p-4 text-center text-sm text-red-600">
              <p role="alert">{t('loadError')}</p>
              <button
                type="button"
                onClick={retryList}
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
              className="border-t border-gray-100 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {t('loadMore')}
            </button>
          )}
        </section>

        <section
          aria-label={t('threadLabel')}
          className={`min-h-0 flex-col lg:flex ${selectedId ? 'flex' : 'hidden'}`}
        >
          {selectedId ? (
            <ConversationThread
              key={selectedId}
              id={selectedId}
              summary={conversations.find(({ id }) => id === selectedId)}
              onSummary={onSummary}
              onBack={() => select(null)}
            />
          ) : (
            <p className="m-auto p-6 text-sm text-gray-500">{t('select')}</p>
          )}
        </section>
      </div>
    </div>
  );
}
