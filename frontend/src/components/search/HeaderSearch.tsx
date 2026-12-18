'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import {
  buildStorefrontSearchHref,
  changeStorefrontSearchQuery,
  getSearchTextIssue,
  readStorefrontSearchQuery,
  toPublicProductFilters,
  type StorefrontSearchQuery,
  type SearchLocale,
} from '@/lib/storefrontSearchQuery';
import { useStorefrontSearch } from '@/lib/useStorefrontSearch';
import { SearchForm, SearchIcon } from './SearchForm';
import { SearchResults } from './SearchResults';

function SearchModal({
  initial,
  onClose,
}: {
  initial: StorefrontSearchQuery;
  onClose: () => void;
}) {
  const t = useTranslations('StorefrontSearch');
  const locale = useLocale() as SearchLocale;
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const closing = useRef(false);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const titleId = useId();
  const [value, setValue] = useState(initial.q);
  const [isClosing, setIsClosing] = useState(false);
  const query = changeStorefrontSearchQuery(initial, { q: value });
  const issue = getSearchTextIssue(value);
  const resource = useStorefrontSearch(
    { ...toPublicProductFilters(query, locale), page: 1, limit: 5 },
    issue,
    300,
  );
  const limited = resource.rateLimited;
  const hasResults =
    resource.state.status === 'success' && resource.state.data.total > 0;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    input.current?.focus();
    return () => {
      clearTimeout(closeTimer.current);
      element?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const finishClose = () => {
    clearTimeout(closeTimer.current);
    dialog.current?.close();
    onClose();
    afterClose.current?.();
  };
  const close = (onClosed?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    afterClose.current = onClosed;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finishClose();
      return;
    }
    setIsClosing(true);
    // Also finish if transitionend is unavailable or motion preferences change.
    closeTimer.current = setTimeout(finishClose, 150);
  };
  const submit = (q: string) => {
    if (q && (getSearchTextIssue(q) || limited)) return;
    const target = buildStorefrontSearchHref(
      changeStorefrontSearchQuery(query, { q, page: 1 }),
    );
    close(() => router.push(target));
  };

  return (
    <dialog
      ref={dialog}
      className={[
        'sf-search-dialog translate-y-0 opacity-100',
        'transition-[opacity,translate] duration-[50ms] ease-out',
        'starting:translate-y-4 starting:opacity-0',
        'data-[closing=true]:translate-y-3 data-[closing=true]:opacity-0',
        'data-[closing=true]:duration-[80ms] data-[closing=true]:ease-in',
        'backdrop:bg-black/40 backdrop:opacity-100 backdrop:transition-opacity',
        'backdrop:duration-[50ms] backdrop:ease-out starting:backdrop:opacity-0',
        'data-[closing=true]:backdrop:opacity-0',
        'data-[closing=true]:backdrop:duration-[80ms] data-[closing=true]:backdrop:ease-in',
        'motion-reduce:transition-none motion-reduce:backdrop:transition-none',
      ].join(' ')}
      data-closing={isClosing || undefined}
      aria-labelledby={titleId}
      onTransitionEnd={(event) => {
        if (
          isClosing &&
          event.target === event.currentTarget &&
          event.propertyName === 'opacity' &&
          !event.pseudoElement
        )
          finishClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="sf-search-panel">
        <div className="sf-search-dialog-title">
          <h2 id={titleId}>{t('title')}</h2>
          <button
            type="button"
            className="sf-search-icon"
            aria-label={t('close')}
            onClick={() => close()}
          >
            ×
          </button>
        </div>
        <SearchForm
          value={value}
          onChange={setValue}
          onSubmit={submit}
          inputRef={input}
          compact
          disabled={limited}
        />
        <div className="sf-search-preview">
          <SearchResults
            state={
              resource.state.status === 'invalid' &&
              resource.state.issue === 'tooShort'
                ? { status: 'idle' }
                : resource.state
            }
            query={query}
            preview
            onRetry={resource.retry}
            onNavigate={(href) => close(() => router.push(href))}
          />
        </div>
        {hasResults && (
          <Link
            href={buildStorefrontSearchHref({ ...query, page: 1 })}
            prefetch={false}
            className="sf-search-button sf-search-all"
            aria-disabled={limited}
            onClick={(event) => {
              if (limited) event.preventDefault();
              else if (
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey &&
                event.button === 0
              ) {
                event.preventDefault();
                close(() =>
                  router.push(buildStorefrontSearchHref({ ...query, page: 1 })),
                );
              }
            }}
          >
            {t('allResults')}
            <span aria-hidden="true">→</span>
          </Link>
        )}
        <p className="sf-search-keyboard">
          <span>
            <kbd>Enter</kbd> {t('enterHint')}
          </span>
          <span>
            <kbd>Esc</kbd> {t('close')}
          </span>
        </p>
      </div>
    </dialog>
  );
}

export function HeaderSearch({ onOpen }: { onOpen?: () => void }) {
  const t = useTranslations('Nav');
  const pathname = usePathname();
  const locale = useLocale();
  const route = `${locale}:${pathname}`;
  const [session, setSession] = useState<{
    route: string;
    query: StorefrontSearchQuery;
  } | null>(null);
  const close = useCallback(() => setSession(null), []);
  useEffect(() => {
    window.addEventListener('popstate', close);
    return () => window.removeEventListener('popstate', close);
  }, [close]);
  return (
    <>
      <button
        type="button"
        className="sf-search-trigger transition hover:text-brand"
        aria-label={t('search')}
        aria-haspopup="dialog"
        onClick={() => {
          onOpen?.();
          const params = new URLSearchParams(window.location.search);
          const { query } = readStorefrontSearchQuery(
            params,
            params.has('q') ? 'q' : 'search',
          );
          setSession({ route, query });
        }}
      >
        <SearchIcon />
      </button>
      {session?.route === route && (
        <SearchModal initial={session.query} onClose={close} />
      )}
    </>
  );
}
