'use client';

import { useId, type Ref } from 'react';
import { useTranslations } from 'next-intl';
import { getSearchTextIssue } from '@/lib/storefrontSearchQuery';

export function SearchIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </svg>
  );
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onClear?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  compact?: boolean;
  disabled?: boolean;
}

export function SearchForm({
  value,
  onChange,
  onSubmit,
  onClear,
  inputRef,
  compact = false,
  disabled = false,
}: Props) {
  const t = useTranslations('StorefrontSearch');
  const id = useId();
  const issue = getSearchTextIssue(value);
  return (
    <form
      role="search"
      className="sf-search-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!issue && !disabled) onSubmit(value.trim());
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.nativeEvent.isComposing)
          event.preventDefault();
      }}
    >
      <div className="sf-search-input-wrap">
        <SearchIcon />
        <label htmlFor={id} className="sr-only">
          {t('inputLabel')}
        </label>
        <input
          ref={inputRef}
          id={id}
          type="search"
          value={value}
          placeholder={t('placeholder')}
          maxLength={200}
          enterKeyHint="search"
          autoComplete="off"
          aria-invalid={Boolean(issue)}
          aria-describedby={issue ? `${id}-hint` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        {value && (
          <button
            type="button"
            className="sf-search-icon"
            aria-label={t('clear')}
            onClick={() => {
              onChange('');
              onClear?.();
            }}
          >
            ×
          </button>
        )}
        <button
          type="submit"
          className={`sf-search-button ${compact ? 'sf-search-submit-compact' : ''}`}
          disabled={Boolean(issue) || disabled}
        >
          {t('find')}
        </button>
      </div>
      {issue && (
        <p id={`${id}-hint`} className="sf-search-hint">
          {t(issue)}
        </p>
      )}
    </form>
  );
}
