'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type SubmitEvent,
} from 'react';
import axios from 'axios';
import { useFormatter, useTranslations } from 'next-intl';
import { useAuthStore } from '@/store/useAuthStore';
import {
  SUPPORT_MESSAGE_MAX_LENGTH,
  SUPPORT_NAME_LIMITS,
} from '@/lib/supportApi';
import { useSupportChat } from './useSupportChat';
import { groupMessagesByDay } from '@/lib/chatDays';

function StartForm({
  onStart,
}: {
  onStart: (name: string | undefined, message: string) => Promise<void>;
}) {
  const t = useTranslations('SupportChat');
  // Signed in: the chat belongs to the account and uses its name.
  const signedInName = useAuthStore((state) =>
    state.user
      ? state.user.displayName?.trim() || state.user.username || ''
      : null,
  );
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (signedInName === null && trimmedName.length < SUPPORT_NAME_LIMITS.min) {
      setError(t('nameRequired'));
      return;
    }
    if (!message.trim()) {
      setError(t('messageRequired'));
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await onStart(
        signedInName === null ? trimmedName : undefined,
        message.trim(),
      );
    } catch (requestError) {
      const status = axios.isAxiosError(requestError)
        ? requestError.response?.status
        : undefined;
      setError(t(status === 429 ? 'tooManyRequests' : 'startError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4 p-5">
      <div className="chat-glass-card rounded-2xl p-4">
        <p className="text-sm leading-relaxed text-gray-600">{t('intro')}</p>
      </div>
      {signedInName === null ? (
        <div>
          <label
            htmlFor="support-name"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-600"
          >
            {t('nameLabel')}
          </label>
          <input
            id="support-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={SUPPORT_NAME_LIMITS.max}
            autoComplete="name"
            aria-required="true"
            className="chat-glass-input w-full rounded-2xl px-4 py-3 text-sm"
          />
        </div>
      ) : (
        <p className="text-sm text-gray-600">
          {t.rich('writingAs', {
            name: signedInName,
            strong: (chunks) => (
              <strong className="font-semibold text-gray-900">{chunks}</strong>
            ),
          })}
        </p>
      )}
      <div>
        <label
          htmlFor="support-first-message"
          className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-600"
        >
          {t('messageLabel')}
        </label>
        <textarea
          id="support-first-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={SUPPORT_MESSAGE_MAX_LENGTH}
          rows={4}
          aria-required="true"
          className="chat-glass-input w-full resize-none rounded-2xl px-4 py-3 text-sm"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting}
        className="chat-bubble-own chat-glow w-full rounded-2xl px-4 py-3 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50"
      >
        {isSubmitting ? t('sending') : t('start')}
      </button>
    </form>
  );
}

/**
 * Signed in, the chat is the account's (on any device, under its name);
 * signed out, it is this browser's guest chat. A new identity remounts the
 * chat, so nothing of one leaks into the other.
 */
export default function SupportChat() {
  const isInitialized = useAuthStore((state) => state.isInitialized);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const identity = userId ?? 'guest';
  return (
    <SupportChatPanel
      key={identity}
      identity={identity}
      enabled={isInitialized}
    />
  );
}

function SupportChatPanel({
  identity,
  enabled,
}: {
  identity: string;
  enabled: boolean;
}) {
  const t = useTranslations('SupportChat');
  const format = useFormatter();
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const chat = useSupportChat(isOpen, { identity, enabled });
  const endRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen) endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [isOpen, chat.messages.length, chat.pending.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        launcherRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen]);

  const submit = (event?: SubmitEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const body = draft.trim();
    if (!body) return;
    chat.send(body);
    setDraft('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    }
  };

  const lastOwn = [...chat.messages]
    .reverse()
    .find((message) => message.sender === 'CUSTOMER');
  const seenByManager =
    lastOwn &&
    chat.conversation?.managerLastReadAt &&
    chat.conversation.managerLastReadAt >= lastOwn.createdAt;

  return (
    <>
      <button
        ref={launcherRef}
        type="button"
        onClick={() => {
          if (!isOpen) chat.markSeen();
          setIsOpen((current) => !current);
        }}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={
          chat.unread > 0
            ? t('openWithUnread', { count: chat.unread })
            : t(isOpen ? 'close' : 'open')
        }
        className={`chat-launcher fixed bottom-5 right-5 z-40 size-14 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
          isOpen ? 'hidden sm:flex' : 'flex'
        }`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-6"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
        >
          {isOpen ? (
            <path d="M6 6l12 12M18 6L6 18" />
          ) : (
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z" />
          )}
        </svg>
        {chat.unread > 0 && !isOpen && (
          <span className="chat-unread-badge absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-semibold leading-5 text-white">
            {chat.unread > 9 ? '9+' : chat.unread}
          </span>
        )}
      </button>

      {isOpen && (
        <section
          id={panelId}
          role="dialog"
          aria-label={t('title')}
          className="chat-glass chat-panel-enter fixed inset-0 z-50 flex flex-col overflow-hidden sm:inset-auto sm:bottom-24 sm:right-5 sm:h-[36rem] sm:max-h-[calc(100svh-8rem)] sm:w-[24rem] sm:rounded-[28px]"
        >
          <header className="relative flex items-center gap-3 px-5 py-4">
            <span
              aria-hidden="true"
              className="chat-bubble-own chat-glow relative flex size-11 shrink-0 items-center justify-center rounded-2xl"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
              >
                <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z" />
              </svg>
              {chat.connection === 'online' && (
                <span className="chat-online-dot absolute -bottom-1 -right-1 size-3.5 rounded-full" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold tracking-tight">
                {t('title')}
              </h2>
              <p className="text-xs text-gray-600">
                {chat.conversation?.status === 'CLOSED'
                  ? t('closedStatus')
                  : t('subtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={t('close')}
              className="chat-glass-chip flex size-9 items-center justify-center rounded-full text-gray-600 transition hover:scale-105"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
            <span
              aria-hidden="true"
              className="chat-divider absolute inset-x-5 bottom-0 h-px"
            />
          </header>

          {chat.state === 'idle' && (
            <div className="m-auto flex items-center gap-2 text-sm text-gray-600">
              <span className="chat-typing" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {t('loading')}
            </div>
          )}

          {chat.state === 'error' && (
            <div className="m-auto p-4 text-center text-sm">
              <p role="alert" className="text-red-600">
                {t('loadError')}
              </p>
              <button
                type="button"
                onClick={chat.reload}
                className="chat-glass-chip mt-3 rounded-full px-4 py-1.5 font-medium"
              >
                {t('retry')}
              </button>
            </div>
          )}

          {chat.state === 'ready' && !chat.conversation && (
            <div className="flex-1 overflow-y-auto">
              <StartForm onStart={chat.start} />
            </div>
          )}

          {chat.state === 'ready' && chat.conversation && (
            <>
              <div
                className="chat-scroll flex-1 space-y-4 overflow-y-auto px-4 py-4"
                aria-live="polite"
              >
                {chat.hasMore && (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() =>
                        void chat.loadOlder().catch(() => undefined)
                      }
                      className="chat-glass-chip rounded-full px-3 py-1 text-xs font-medium text-gray-600"
                    >
                      {t('loadOlder')}
                    </button>
                  </div>
                )}
                {groupMessagesByDay(chat.messages).map((group) => (
                  <div key={group.day} className="space-y-2">
                    <p className="flex justify-center">
                      <span className="chat-glass-chip rounded-full px-3 py-0.5 text-[11px] font-medium text-gray-600">
                        {format.dateTime(group.date, { dateStyle: 'medium' })}
                      </span>
                    </p>
                    {group.messages.map((message) => {
                      const own = message.sender === 'CUSTOMER';
                      return (
                        <div
                          key={message.id}
                          className={`chat-message-in flex ${own ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[82%] px-3.5 py-2 text-sm ${
                              own
                                ? 'chat-bubble-own chat-glow rounded-[20px] rounded-br-md'
                                : 'chat-glass-bubble rounded-[20px] rounded-bl-md'
                            }`}
                          >
                            {!own && (
                              <p className="text-xs font-semibold text-gray-600">
                                {message.authorName || t('manager')}
                              </p>
                            )}
                            <p className="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">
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
                {chat.pending.map((item) => (
                  <div key={item.tempId} className="flex justify-end">
                    <div className="chat-bubble-own max-w-[82%] rounded-[20px] rounded-br-md px-3.5 py-2 text-sm opacity-70">
                      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                        {item.body}
                      </p>
                      {item.failed ? (
                        <p className="mt-1 text-[11px]">
                          <span role="alert">{t('notSent')}</span>{' '}
                          <button
                            type="button"
                            onClick={() => chat.retry(item.tempId)}
                            className="font-semibold underline"
                          >
                            {t('retry')}
                          </button>{' '}
                          <button
                            type="button"
                            onClick={() => chat.discard(item.tempId)}
                            className="underline"
                          >
                            {t('discard')}
                          </button>
                        </p>
                      ) : (
                        <p className="mt-1 text-right text-[11px] opacity-70">
                          {t('sending')}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
                {seenByManager && chat.pending.length === 0 && (
                  <p className="text-right text-[11px] text-gray-600">
                    ✓✓ {t('seen')}
                  </p>
                )}
                <div ref={endRef} />
              </div>

              <form onSubmit={submit} className="px-4 pb-4 pt-2">
                {chat.conversation.status === 'CLOSED' && (
                  <p className="mb-2 text-center text-xs text-gray-600">
                    {t('closedNotice')}
                  </p>
                )}
                <label htmlFor="support-message" className="sr-only">
                  {t('messageLabel')}
                </label>
                <div className="chat-glass-input flex items-end gap-2 rounded-[24px] p-1.5 pl-4">
                  <textarea
                    id="support-message"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={onKeyDown}
                    maxLength={SUPPORT_MESSAGE_MAX_LENGTH}
                    rows={1}
                    placeholder={t('placeholder')}
                    className="max-h-32 min-h-10 flex-1 resize-none border-0 bg-transparent py-2 text-sm outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    aria-label={t('send')}
                    className="chat-bubble-own chat-glow flex size-10 shrink-0 items-center justify-center rounded-full transition hover:scale-105 active:scale-95 disabled:scale-100 disabled:opacity-40"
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
                  </button>
                </div>
                {chat.connection === 'offline' && (
                  <p className="mt-1.5 text-center text-[11px] text-gray-600">
                    {t('offline')}
                  </p>
                )}
              </form>
            </>
          )}
        </section>
      )}
    </>
  );
}
