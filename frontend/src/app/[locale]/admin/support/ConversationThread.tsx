'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type SubmitEvent,
} from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { useAuthStore } from '@/store/useAuthStore';
import { useStaffRealtime } from '@/providers/StaffRealtimeProvider';
import { RealtimeEvent } from '@/lib/realtime/socket';
import { groupMessagesByDay, initials } from '@/lib/chatDays';
import { primaryButtonClass } from '@/components/adminButtonStyles';
import {
  SUPPORT_MESSAGE_MAX_LENGTH,
  getSupportConversation,
  getSupportMessages,
  markSupportConversationRead,
  mergeMessages,
  sendManagerMessage,
  updateSupportConversation,
  type SupportConversationSummary,
  type SupportMessage,
  type SupportMessagePage,
  type SupportStatus,
} from '@/lib/supportApi';

interface ConversationThreadProps {
  id: string;
  /** Latest summary pushed to the list (status, assignment). */
  summary: SupportConversationSummary | undefined;
  onSummary: (summary: SupportConversationSummary) => void;
  onBack: () => void;
}

const markRead = (id: string) => {
  if (document.visibilityState !== 'visible') return;
  void markSupportConversationRead(id).catch(() => undefined);
};

/** One conversation; remounted (fresh state) for every selected id. */
export default function ConversationThread({
  id,
  summary,
  onSummary,
  onBack,
}: ConversationThreadProps) {
  const t = useTranslations('AdminSupport');
  const format = useFormatter();
  const userId = useAuthStore((state) => state.user?.id);
  const { socket, connectionId } = useStaffRealtime();

  const [loaded, setLoaded] = useState<SupportConversationSummary | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState(false);
  const [actionError, setActionError] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const conversation = summary ?? loaded;

  const apply = useCallback(
    ([current, page]: [SupportConversationSummary, SupportMessagePage]) => {
      setLoaded(current);
      onSummary(current);
      setMessages((existing) => mergeMessages(existing, page.messages));
      setHasMore((existing) => existing || page.hasMore);
      setState('ready');
      markRead(id);
    },
    [id, onSummary],
  );

  const fetchThread = useCallback(
    () => Promise.all([getSupportConversation(id), getSupportMessages(id)]),
    [id],
  );

  // Initial load, and again after a reconnect (messages missed meanwhile).
  useEffect(() => {
    let cancelled = false;
    fetchThread().then(
      (result) => !cancelled && apply(result),
      () => !cancelled && setState('error'),
    );
    return () => {
      cancelled = true;
    };
  }, [fetchThread, apply, connectionId]);

  const retry = () => {
    setState('loading');
    fetchThread().then(apply, () => setState('error'));
  };

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    if (!socket) return;
    const onMessage = (event: {
      conversationId: string;
      message: SupportMessage;
    }) => {
      if (event.conversationId !== id) return;
      setMessages((current) => mergeMessages(current, [event.message]));
      if (event.message.sender === 'CUSTOMER') markRead(id);
    };
    socket.on(RealtimeEvent.SupportMessage, onMessage);
    return () => {
      socket.off(RealtimeEvent.SupportMessage, onMessage);
    };
  }, [socket, id]);

  const loadOlder = async () => {
    if (messages.length === 0) return;
    try {
      const page = await getSupportMessages(id, messages[0].id);
      setMessages((current) => mergeMessages(current, page.messages));
      setHasMore(page.hasMore);
    } catch {
      setState('error');
    }
  };

  const send = async (event?: SubmitEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const body = draft.trim();
    if (!body || isSending) return;
    setIsSending(true);
    setSendError(false);
    try {
      const message = await sendManagerMessage(id, body);
      setMessages((current) => mergeMessages(current, [message]));
      setDraft('');
    } catch {
      setSendError(true); // the text stays in the box for another try
    } finally {
      setIsSending(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void send();
    }
  };

  const update = async (change: {
    status?: SupportStatus;
    assignedToMe?: true;
  }) => {
    setActionError(false);
    try {
      const next = await updateSupportConversation(id, change);
      setLoaded(next);
      onSummary(next);
    } catch {
      setActionError(true);
    }
  };

  if (state === 'error') {
    return (
      <div className="m-auto p-6 text-center text-sm text-red-600">
        <p role="alert">{t('loadError')}</p>
        <button
          type="button"
          onClick={retry}
          className="mt-2 font-medium underline"
        >
          {t('retry')}
        </button>
      </div>
    );
  }

  if (!conversation || state === 'loading') {
    return <p className="m-auto p-6 text-sm text-gray-500">{t('loading')}</p>;
  }

  return (
    <>
      <header className="flex items-center gap-2 border-b border-gray-100 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('back')}
          className="flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 lg:hidden"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-sm font-semibold text-gray-700 sm:size-10"
        >
          {initials(conversation.visitorName)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-gray-900 sm:text-base">
            {conversation.visitorName}
          </h2>
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-gray-500">
            <span
              aria-hidden="true"
              className={`size-1.5 shrink-0 rounded-full ${
                conversation.status === 'OPEN' ? 'bg-green-500' : 'bg-gray-400'
              }`}
            />
            <span className="shrink-0">
              {t(
                conversation.status === 'OPEN' ? 'statusOpen' : 'statusClosed',
              )}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {conversation.assignedManager
                ? conversation.assignedManager.name
                : t('unassigned')}
            </span>
          </p>
        </div>
        {conversation.assignedManager?.id !== userId && (
          <button
            type="button"
            onClick={() => void update({ assignedToMe: true })}
            aria-label={t('takeOver')}
            title={t('takeOver')}
            className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 px-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
            <span className="hidden sm:inline">{t('takeOver')}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            void update({
              status: conversation.status === 'OPEN' ? 'CLOSED' : 'OPEN',
            })
          }
          aria-label={t(conversation.status === 'OPEN' ? 'close' : 'reopen')}
          title={t(conversation.status === 'OPEN' ? 'close' : 'reopen')}
          className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 px-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
          >
            {conversation.status === 'OPEN' ? (
              <path d="M5 12l5 5 9-11" />
            ) : (
              <path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5" />
            )}
          </svg>
          <span className="hidden sm:inline">
            {t(conversation.status === 'OPEN' ? 'close' : 'reopen')}
          </span>
        </button>
      </header>
      {actionError && (
        <p role="alert" className="px-4 pt-2 text-sm text-red-600">
          {t('actionError')}
        </p>
      )}

      <div
        className="flex-1 space-y-4 overflow-y-auto bg-gray-50 px-3 py-3 sm:px-5 sm:py-4"
        aria-live="polite"
      >
        {hasMore && (
          <div className="text-center">
            <button
              type="button"
              onClick={() => void loadOlder()}
              className="text-sm font-medium text-gray-600 underline"
            >
              {t('loadOlder')}
            </button>
          </div>
        )}
        {groupMessagesByDay(messages).map((group) => (
          <div key={group.day} className="space-y-2">
            <p className="flex justify-center">
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-500">
                {format.dateTime(group.date, { dateStyle: 'medium' })}
              </span>
            </p>
            {group.messages.map((message) => {
              const own = message.sender === 'MANAGER';
              return (
                <div
                  key={message.id}
                  className={`flex ${own ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] px-4 py-2 text-sm shadow-sm sm:max-w-[70%] ${
                      own
                        ? 'chat-bubble-own rounded-2xl rounded-br-md'
                        : 'rounded-2xl rounded-bl-md border border-gray-200 bg-white text-gray-900'
                    }`}
                  >
                    {own && (
                      <p className="text-xs font-semibold opacity-70">
                        {message.authorName || t('managerFallback')}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                      {message.body}
                    </p>
                    <time
                      dateTime={message.createdAt}
                      className="mt-0.5 block text-right text-[11px] opacity-60"
                    >
                      {format.dateTime(new Date(message.createdAt), {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(event) => void send(event)}
        className="border-t border-gray-100 p-2 sm:p-3"
      >
        {conversation.status === 'CLOSED' && (
          <p className="mb-2 text-xs text-gray-500">{t('closedNotice')}</p>
        )}
        <label htmlFor="support-reply" className="sr-only">
          {t('composerLabel')}
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="support-reply"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            maxLength={SUPPORT_MESSAGE_MAX_LENGTH}
            rows={1}
            placeholder={t('composerPlaceholder')}
            className="max-h-40 min-h-11 flex-1 resize-none rounded-2xl border border-gray-300 px-4 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={isSending || !draft.trim()}
            aria-label={isSending ? t('sending') : t('send')}
            className={`${primaryButtonClass} !px-3`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
            <span className="hidden sm:inline">
              {isSending ? t('sending') : t('send')}
            </span>
          </button>
        </div>
        <p className="mt-1.5 hidden text-[11px] text-gray-400 sm:block">
          {t('composerHint')}
        </p>
        {sendError && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {t('sendError')}
          </p>
        )}
      </form>
    </>
  );
}
