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
  onStart: (name: string, message: string) => Promise<void>;
}) {
  const t = useTranslations('SupportChat');
  const signedInName = useAuthStore(
    (state) => state.user?.displayName || state.user?.username || '',
  );
  const [name, setName] = useState(signedInName);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName.length < SUPPORT_NAME_LIMITS.min) {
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
      await onStart(trimmedName, message.trim());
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
    <form onSubmit={(event) => void submit(event)} className="space-y-3 p-4">
      <p className="text-sm text-gray-600">{t('intro')}</p>
      <div>
        <label
          htmlFor="support-name"
          className="mb-1 block text-sm font-medium text-gray-800"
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
          className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900"
        />
      </div>
      <div>
        <label
          htmlFor="support-first-message"
          className="mb-1 block text-sm font-medium text-gray-800"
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
          className="w-full resize-none rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={isSubmitting}
        className="chat-bubble-own w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition hover:opacity-90 disabled:opacity-50"
      >
        {isSubmitting ? t('sending') : t('start')}
      </button>
    </form>
  );
}

export default function SupportChat() {
  const t = useTranslations('SupportChat');
  const format = useFormatter();
  const panelId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const chat = useSupportChat(isOpen);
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
        className={`fixed bottom-5 right-5 z-40 size-14 items-center justify-center rounded-full bg-brand text-charcoal shadow-lg transition hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${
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
          <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-semibold leading-5 text-white">
            {chat.unread > 9 ? '9+' : chat.unread}
          </span>
        )}
      </button>

      {isOpen && (
        <section
          id={panelId}
          role="dialog"
          aria-label={t('title')}
          className="fixed inset-0 z-50 flex flex-col bg-white text-gray-900 shadow-2xl sm:inset-auto sm:bottom-24 sm:right-5 sm:h-[34rem] sm:max-h-[calc(100svh-8rem)] sm:w-96 sm:rounded-2xl sm:border sm:border-gray-200"
        >
          <header className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
            <span
              aria-hidden="true"
              className="chat-bubble-own relative flex size-10 shrink-0 items-center justify-center rounded-full"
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
                <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-white bg-green-500" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">{t('title')}</h2>
              <p className="text-xs text-gray-500">
                {chat.conversation?.status === 'CLOSED'
                  ? t('closedStatus')
                  : t('subtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={t('close')}
              className="flex size-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>

          {chat.state === 'idle' && (
            <p className="m-auto text-sm text-gray-500">{t('loading')}</p>
          )}

          {chat.state === 'error' && (
            <div className="m-auto p-4 text-center text-sm">
              <p role="alert" className="text-red-600">
                {t('loadError')}
              </p>
              <button
                type="button"
                onClick={chat.reload}
                className="mt-2 font-medium underline"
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
                className="flex-1 space-y-4 overflow-y-auto bg-gray-50 px-3 py-3"
                aria-live="polite"
              >
                {chat.hasMore && (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() =>
                        void chat.loadOlder().catch(() => undefined)
                      }
                      className="text-xs font-medium text-gray-600 underline"
                    >
                      {t('loadOlder')}
                    </button>
                  </div>
                )}
                {groupMessagesByDay(chat.messages).map((group) => (
                  <div key={group.day} className="space-y-2">
                    <p className="flex justify-center">
                      <span className="rounded-full bg-gray-100 px-3 py-0.5 text-[11px] text-gray-500">
                        {format.dateTime(group.date, { dateStyle: 'medium' })}
                      </span>
                    </p>
                    {group.messages.map((message) => {
                      const own = message.sender === 'CUSTOMER';
                      return (
                        <div
                          key={message.id}
                          className={`flex ${own ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] px-3 py-2 text-sm shadow-sm ${
                              own
                                ? 'chat-bubble-own rounded-2xl rounded-br-md'
                                : 'rounded-2xl rounded-bl-md border border-gray-200 bg-white'
                            }`}
                          >
                            {!own && (
                              <p className="text-xs font-semibold text-gray-500">
                                {message.authorName || t('manager')}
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
                {chat.pending.map((item) => (
                  <div key={item.tempId} className="flex justify-end">
                    <div className="chat-bubble-own max-w-[85%] rounded-2xl rounded-br-md px-3 py-2 text-sm opacity-70">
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
                  <p className="text-right text-[11px] text-gray-500">
                    {t('seen')}
                  </p>
                )}
                <div ref={endRef} />
              </div>

              <form onSubmit={submit} className="border-t border-gray-100 p-3">
                {chat.conversation.status === 'CLOSED' && (
                  <p className="mb-2 text-xs text-gray-500">
                    {t('closedNotice')}
                  </p>
                )}
                <label htmlFor="support-message" className="sr-only">
                  {t('messageLabel')}
                </label>
                <div className="flex items-end gap-2">
                  <textarea
                    id="support-message"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={onKeyDown}
                    maxLength={SUPPORT_MESSAGE_MAX_LENGTH}
                    rows={1}
                    placeholder={t('placeholder')}
                    className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    aria-label={t('send')}
                    className="chat-bubble-own flex size-11 shrink-0 items-center justify-center rounded-full transition hover:opacity-90 disabled:opacity-40"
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
                  <p className="mt-1 text-[11px] text-gray-500">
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
