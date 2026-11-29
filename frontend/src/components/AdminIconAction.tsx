'use client';

import {
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from '@/i18n/navigation';

type Action = 'edit' | 'delete';

const baseClassName =
  'inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-wait disabled:opacity-50';
const actionClassNames: Record<Action, string> = {
  edit: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
  delete: 'text-red-600 hover:bg-red-50',
};

function ActionIcon({ action }: { action: Action }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      {action === 'edit' ? (
        <>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
        </>
      ) : (
        <>
          <path d="M3 6h18" />
          <path d="M8 6V4h8v2" />
          <path d="m19 6-1 14H6L5 6" />
          <path d="M10 11v5M14 11v5" />
        </>
      )}
    </svg>
  );
}

function ActionFrame({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const visible = (hovered || focused) && !dismissed;

  useLayoutEffect(() => {
    if (!visible) return;
    const positionTooltip = () => {
      const anchor = anchorRef.current;
      const tooltip = tooltipRef.current;
      if (!anchor || !tooltip) return;
      const bounds = anchor.getBoundingClientRect();
      const { width, height } = tooltip.getBoundingClientRect();
      tooltip.style.left = `${Math.max(8, Math.min(bounds.left + (bounds.width - width) / 2, window.innerWidth - width - 8))}px`;
      tooltip.style.top = `${bounds.top >= height + 8 ? bounds.top - height - 6 : bounds.bottom + 6}px`;
      tooltip.style.visibility = 'visible';
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDismissed(true);
    };
    positionTooltip();
    window.addEventListener('resize', positionTooltip);
    window.addEventListener('scroll', positionTooltip, true);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      window.removeEventListener('resize', positionTooltip);
      window.removeEventListener('scroll', positionTooltip, true);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [visible, label]);

  return (
    <span
      ref={anchorRef}
      className="inline-flex shrink-0"
      onMouseEnter={() => {
        setHovered(true);
        setDismissed(false);
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => {
        setFocused(true);
        setDismissed(false);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false);
      }}
    >
      {children}
      {visible &&
        createPortal(
          <span
            ref={tooltipRef}
            role="tooltip"
            style={{
              position: 'fixed',
              visibility: 'hidden',
              maxWidth: 'calc(100vw - 16px)',
            }}
            className="pointer-events-none z-[150] rounded-md bg-gray-900 px-2 py-1 text-xs font-medium break-words text-white shadow-sm"
          >
            {label}
          </span>,
          document.body,
        )}
    </span>
  );
}

type AdminIconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'aria-label' | 'title'
> & { action: Action; label: string };

export function AdminIconButton({
  action,
  label,
  className = '',
  type = 'button',
  ...props
}: AdminIconButtonProps) {
  return (
    <ActionFrame label={label}>
      <button
        {...props}
        type={type}
        aria-label={label}
        className={`${baseClassName} ${actionClassNames[action]} ${className}`}
      >
        <ActionIcon action={action} />
      </button>
    </ActionFrame>
  );
}

export function AdminEditLink({
  href,
  label,
}: {
  href: string;
  label: string;
}) {
  return (
    <ActionFrame label={label}>
      <Link
        href={href}
        aria-label={label}
        className={`${baseClassName} ${actionClassNames.edit}`}
      >
        <ActionIcon action="edit" />
      </Link>
    </ActionFrame>
  );
}
