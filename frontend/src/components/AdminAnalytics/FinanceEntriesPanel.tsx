'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  deleteFinanceEntry,
  getFinanceEntries,
  type FinanceEntry,
} from '@/lib/adminAnalyticsApi';
import { formatFullDate, type DateRange } from '@/lib/analyticsPeriod';
import { FinanceEntryForm } from './FinanceEntryForm';
import {
  Modal,
  dangerButtonClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './Modal';
import type { AnalyticsFormat } from './useAnalyticsFormat';
import { useAnalyticsSection } from './useAnalyticsSection';
import { SkeletonBlock, Spinner, WidgetCard } from './WidgetCard';

const PAGE_SIZE = 10;

type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; entry: FinanceEntry }
  | { kind: 'delete'; entry: FinanceEntry }
  | null;

interface FinanceEntriesPanelProps {
  range: DateRange;
  today: string;
  format: AnalyticsFormat;
  /** Called after an entry is added, changed or removed (to refresh totals). */
  onChanged: () => void;
  className?: string;
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-9 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
    >
      {children}
    </button>
  );
}

/** Manual income and expenses of the period: list, add, edit, delete. */
export function FinanceEntriesPanel({
  range,
  today,
  format,
  onChanged,
  className = '',
}: FinanceEntriesPanelProps) {
  const t = useTranslations('AdminAnalytics.finance');
  const rangeKey = `${range.from}:${range.to}`;
  const [shown, setShown] = useState({ key: rangeKey, limit: PAGE_SIZE });
  const limit = shown.key === rangeKey ? shown.limit : PAGE_SIZE;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);

  const load = useCallback(
    (signal: AbortSignal) =>
      getFinanceEntries({ ...range, page: 1, limit }, signal),
    [range, limit],
  );
  const section = useAnalyticsSection(`${rangeKey}:${limit}`, load);
  const page = section.data;

  const refresh = () => {
    section.retry();
    onChanged();
  };

  const confirmDelete = async (entry: FinanceEntry) => {
    setIsDeleting(true);
    setDeleteError(false);
    try {
      await deleteFinanceEntry(entry.id);
      setDialog(null);
      refresh();
    } catch (error) {
      console.error('Failed to delete finance entry:', error);
      setDeleteError(true);
    } finally {
      setIsDeleting(false);
    }
  };

  const addButton = (
    <button
      type="button"
      onClick={() => setDialog({ kind: 'create' })}
      className={`${primaryButtonClass} w-full sm:w-auto`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="size-4"
      >
        <path
          d="M12 5v14M5 12h14"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      {t('add')}
    </button>
  );

  const balance = Number(page?.totals.balance ?? 0);

  return (
    <>
      <WidgetCard
        title={t('entriesTitle')}
        subtitle={t('entriesSubtitle')}
        action={addButton}
        status={section.status}
        hasData={Boolean(page)}
        isEmpty={(page?.total ?? 0) === 0}
        emptyText={t('empty')}
        onRetry={section.retry}
        skeleton={
          <div className="space-y-3">
            {Array.from({ length: 4 }, (_, index) => (
              <SkeletonBlock key={index} className="h-12" />
            ))}
          </div>
        }
        className={className}
      >
        {page ? (
          <div>
            <dl className="mb-4 grid grid-cols-3 gap-2 text-center sm:text-left">
              {[
                {
                  label: t('typeIncome'),
                  value: page.totals.income,
                  tone: 'text-green-700',
                },
                {
                  label: t('typeExpense'),
                  value: page.totals.expenses,
                  tone: 'text-red-700',
                },
                {
                  label: t('balance'),
                  value: page.totals.balance,
                  tone: balance < 0 ? 'text-red-700' : 'text-gray-900',
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="min-w-0 rounded-xl bg-gray-50 px-2 py-2 sm:px-3"
                >
                  <dt className="truncate text-xs text-gray-500">
                    {item.label}
                  </dt>
                  <dd
                    className={`truncate text-sm font-bold tabular-nums sm:text-base ${item.tone}`}
                  >
                    {format.money(item.value)}
                  </dd>
                </div>
              ))}
            </dl>

            <ul className="divide-y divide-gray-100">
              {page.data.map((entry) => {
                const isIncome = entry.type === 'INCOME';
                return (
                  <li
                    key={entry.id}
                    className="flex items-start gap-3 py-3 first:pt-0"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        isIncome
                          ? 'bg-green-50 text-green-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {isIncome ? '+' : '−'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                        <p className="min-w-0 text-sm font-medium break-words text-gray-900">
                          {entry.description}
                        </p>
                        <p
                          className={`shrink-0 text-sm font-semibold tabular-nums ${
                            isIncome ? 'text-green-700' : 'text-red-700'
                          }`}
                        >
                          <span className="sr-only">
                            {isIncome ? t('typeIncome') : t('typeExpense')}
                            :{' '}
                          </span>
                          {isIncome ? '+' : '−'}
                          {format.money(entry.amount)}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-gray-500">
                        {formatFullDate(entry.occurredOn, format.locale)}
                        {entry.createdBy
                          ? ` · ${entry.createdBy.displayName || entry.createdBy.username}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <IconButton
                        label={t('editEntry', {
                          description: entry.description,
                        })}
                        onClick={() => setDialog({ kind: 'edit', entry })}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                          className="size-4"
                        >
                          <path
                            d="M4 20h4L19 9l-4-4L4 16v4Z"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </IconButton>
                      <IconButton
                        label={t('deleteEntry', {
                          description: entry.description,
                        })}
                        onClick={() => {
                          setDeleteError(false);
                          setDialog({ kind: 'delete', entry });
                        }}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          aria-hidden="true"
                          className="size-4"
                        >
                          <path
                            d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </IconButton>
                    </div>
                  </li>
                );
              })}
            </ul>

            {page.total > page.data.length ? (
              <button
                type="button"
                disabled={section.status === 'loading'}
                onClick={() =>
                  setShown({
                    key: rangeKey,
                    limit: Math.min(limit + PAGE_SIZE, 100),
                  })
                }
                className={`${secondaryButtonClass} mt-4 w-full`}
              >
                {section.status === 'loading' ? <Spinner /> : null}
                {t('showMore', { count: page.total - page.data.length })}
              </button>
            ) : null}
          </div>
        ) : null}
      </WidgetCard>

      {dialog?.kind === 'create' || dialog?.kind === 'edit' ? (
        <FinanceEntryForm
          entry={dialog.kind === 'edit' ? dialog.entry : undefined}
          today={today}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            refresh();
          }}
        />
      ) : null}

      {dialog?.kind === 'delete' ? (
        <Modal
          title={t('deleteTitle')}
          onClose={() => setDialog(null)}
          closeLabel={t('cancel')}
          footer={
            <>
              <button
                type="button"
                onClick={() => setDialog(null)}
                className={secondaryButtonClass}
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => confirmDelete(dialog.entry)}
                className={dangerButtonClass}
              >
                {isDeleting ? <Spinner /> : null}
                {t('delete')}
              </button>
            </>
          }
        >
          <p className="text-sm text-gray-700">
            {t('deleteConfirm', {
              description: dialog.entry.description,
              amount: format.money(dialog.entry.amount),
            })}
          </p>
          {deleteError ? (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {t('deleteError')}
            </p>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}
