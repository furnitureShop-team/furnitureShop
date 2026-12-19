'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  closeLabel: string;
  size?: 'md' | 'lg';
  busy?: boolean;
  descriptionId?: string;
  animated?: boolean;
  closing?: boolean;
  onExitComplete?: () => void;
}

/**
 * Dialog that slides up as a sheet on phones and is centered on larger
 * screens. Rendered in place, so the admin dark theme applies.
 */
export function Modal({
  title,
  onClose,
  children,
  footer,
  closeLabel,
  size = 'md',
  busy = false,
  descriptionId,
  animated = false,
  closing = false,
  onExitComplete,
}: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = () => {
      if (!busy) onClose();
    };
  }, [onClose, busy]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const getFocusableElements = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button, input:not([type="hidden"]), textarea, select, [tabindex]',
        ),
      ).filter((element) => {
        const style = window.getComputedStyle(element);
        return (
          element.tabIndex >= 0 &&
          !element.matches(':disabled') &&
          !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
          style.display !== 'none' &&
          style.visibility !== 'hidden'
        );
      });

    const focusable = getFocusableElements();
    const firstField = focusable.find(
      (element) => !element.hasAttribute('data-modal-close'),
    );
    (firstField ?? panel).focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const elements = getFocusableElements();
      const first = elements[0];
      const last = elements.at(-1);
      const active = document.activeElement;

      if (!first || !last) {
        event.preventDefault();
        panel.focus();
      } else if (!elements.some((element) => element === active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target)) {
        panel.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected && !previousFocus.matches(':disabled')) {
        previousFocus.focus();
      } else {
        const fallback =
          document.querySelector<HTMLElement>('main h1, main h2') ??
          document.querySelector<HTMLElement>('main');
        if (!fallback) return;
        const previousTabIndex = fallback.getAttribute('tabindex');
        fallback.setAttribute('tabindex', '-1');
        // Removing tabindex immediately can drop focus in a real browser.
        fallback.addEventListener(
          'blur',
          () => {
            if (previousTabIndex === null) fallback.removeAttribute('tabindex');
            else fallback.setAttribute('tabindex', previousTabIndex);
          },
          { once: true },
        );
        fallback.focus();
      }
    };
  }, []);

  return (
    <div
      data-closing={closing || undefined}
      className={[
        'fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4',
        animated
          ? 'opacity-100 transition-opacity duration-[50ms] ease-out starting:opacity-0 data-[closing=true]:opacity-0 data-[closing=true]:duration-[80ms] data-[closing=true]:ease-in motion-reduce:transition-none'
          : '',
      ].join(' ')}
      onTransitionEnd={(event) => {
        if (
          closing &&
          event.target === event.currentTarget &&
          event.propertyName === 'opacity' &&
          !event.pseudoElement
        )
          onExitComplete?.();
      }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black/60"
        onClick={() => onCloseRef.current()}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        data-closing={closing || undefined}
        tabIndex={-1}
        className={`relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-gray-200 bg-white shadow-2xl outline-none sm:max-h-[88vh] sm:rounded-2xl ${animated ? 'translate-y-0 transition-[translate] duration-[50ms] ease-out starting:translate-y-4 data-[closing=true]:translate-y-3 data-[closing=true]:duration-[80ms] data-[closing=true]:ease-in motion-reduce:transition-none' : ''} ${
          size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg'
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 sm:px-6 sm:py-4">
          <h2 id={titleId} className="text-lg font-semibold text-gray-900">
            {title}
          </h2>
          <button
            type="button"
            data-modal-close
            disabled={busy}
            onClick={() => onCloseRef.current()}
            aria-label={closeLabel}
            className="flex size-9 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="size-5"
            >
              <path
                d="M6 6l12 12M18 6 6 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {children}
        </div>
        {footer ? (
          <div className="flex flex-col-reverse gap-2 border-t border-gray-200 px-4 py-3 sm:flex-row sm:justify-end sm:px-6 sm:py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export const secondaryButtonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60';

export const primaryButtonClass =
  'analytics-primary-button inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60';

export const dangerButtonClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60';
