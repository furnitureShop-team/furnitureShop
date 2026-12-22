'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

// Value format of <input type="datetime-local" step="1">: local time,
// "YYYY-MM-DDTHH:mm:ss", or '' for "not set".
const pad = (value: number) => String(value).padStart(2, '0');

function toValue(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds(),
  )}`;
}

function parseValue(value: string): Date | null {
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/,
  );
  if (!match) return null;
  const [, y, m, d, h, min, s] = match.map(Number);
  return new Date(y, m - 1, d, h, min, s || 0);
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

interface DateTimePickerProps {
  id: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  describedBy?: string;
  invalid?: boolean;
}

/**
 * Date and time field: the input accepts typing (keyboard users, tests) and
 * the calendar button opens a picker in the admin style. Localized month and
 * weekday names; the week starts on Monday.
 */
export function DateTimePicker({
  id,
  name,
  value,
  onChange,
  describedBy,
  invalid,
}: DateTimePickerProps) {
  const t = useTranslations('DateTimePicker');
  const locale = useLocale();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const selected = parseValue(value);
  const [month, setMonth] = useState(() => {
    const base = selected ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  useEffect(() => {
    if (!isOpen) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') setIsOpen(false);
      } else if (!rootRef.current?.contains(event.target as Node)) {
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

  const weekdays = useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    // 2024-01-01 was a Monday
    return Array.from({ length: 7 }, (_, index) =>
      format.format(new Date(2024, 0, 1 + index)),
    );
  }, [locale]);

  const days = useMemo(() => {
    const first = new Date(month);
    const offset = (first.getDay() + 6) % 7; // Monday first
    return Array.from(
      { length: 42 },
      (_, index) =>
        new Date(month.getFullYear(), month.getMonth(), 1 - offset + index),
    );
  }, [month]);

  const open = () => {
    const base = selected ?? new Date();
    setMonth(new Date(base.getFullYear(), base.getMonth(), 1));
    setIsOpen((current) => !current);
  };

  const pickDay = (day: Date) => {
    const next = new Date(day);
    if (selected) {
      next.setHours(
        selected.getHours(),
        selected.getMinutes(),
        selected.getSeconds(),
      );
    } else {
      next.setHours(0, 0, 0);
    }
    onChange(toValue(next));
  };

  const setTime = (part: 'hours' | 'minutes', amount: number) => {
    const next = selected ? new Date(selected) : new Date();
    if (!selected) next.setSeconds(0);
    if (part === 'hours') next.setHours(amount);
    else next.setMinutes(amount);
    onChange(toValue(next));
  };

  const today = new Date();
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(month);

  const timeSelectClass =
    'min-h-9 rounded-lg border border-gray-300 bg-white px-2 text-sm';

  return (
    <div ref={rootRef} className="relative">
      <div
        className={`flex items-center rounded-xl border bg-white ${
          invalid ? 'border-red-500' : 'border-gray-300'
        }`}
      >
        <input
          id={id}
          name={name}
          type="datetime-local"
          step={1}
          value={value}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded-xl border-0 bg-transparent px-4 py-2.5 text-sm [&::-webkit-calendar-picker-indicator]:hidden"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={t('clear')}
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100"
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
        )}
        <button
          type="button"
          onClick={open}
          aria-label={t('openCalendar')}
          aria-expanded={isOpen}
          aria-controls={panelId}
          className="mr-1 flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
          >
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4" />
          </svg>
        </button>
      </div>

      {isOpen && (
        <div
          id={panelId}
          role="dialog"
          aria-label={t('dialogLabel')}
          className="absolute left-0 z-40 mt-2 w-[min(20rem,calc(100vw-3rem))] rounded-2xl border border-gray-200 bg-white p-3 shadow-xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
              }
              aria-label={t('previousMonth')}
              className="flex size-8 items-center justify-center rounded-lg hover:bg-gray-100"
            >
              ‹
            </button>
            <p className="text-sm font-semibold capitalize text-gray-900">
              {monthLabel}
            </p>
            <button
              type="button"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
              }
              aria-label={t('nextMonth')}
              className="flex size-8 items-center justify-center rounded-lg hover:bg-gray-100"
            >
              ›
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs text-gray-500">
            {weekdays.map((day) => (
              <span key={day} className="py-1 capitalize">
                {day}
              </span>
            ))}
            {days.map((day) => {
              const inMonth = day.getMonth() === month.getMonth();
              const isSelected = selected ? sameDay(day, selected) : false;
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => pickDay(day)}
                  aria-pressed={isSelected}
                  aria-label={day.toLocaleDateString(locale, {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                  className={`h-9 rounded-lg text-sm ${
                    isSelected
                      ? 'admin-primary-button font-semibold'
                      : sameDay(day, today)
                        ? 'border border-gray-300 text-gray-900 hover:bg-gray-100'
                        : inMonth
                          ? 'text-gray-900 hover:bg-gray-100'
                          : 'text-gray-400 hover:bg-gray-100'
                  }`}
                >
                  {day.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-2 border-t border-gray-200 pt-3">
            <span className="text-sm text-gray-600">{t('time')}</span>
            <select
              aria-label={t('hours')}
              value={selected ? selected.getHours() : ''}
              onChange={(event) => setTime('hours', Number(event.target.value))}
              className={timeSelectClass}
            >
              {!selected && <option value="">--</option>}
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>
                  {pad(hour)}
                </option>
              ))}
            </select>
            <span aria-hidden="true">:</span>
            <select
              aria-label={t('minutes')}
              value={selected ? selected.getMinutes() : ''}
              onChange={(event) =>
                setTime('minutes', Number(event.target.value))
              }
              className={timeSelectClass}
            >
              {!selected && <option value="">--</option>}
              {Array.from({ length: 60 }, (_, minute) => (
                <option key={minute} value={minute}>
                  {pad(minute)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="ml-auto rounded-lg px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
            >
              {t('done')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
