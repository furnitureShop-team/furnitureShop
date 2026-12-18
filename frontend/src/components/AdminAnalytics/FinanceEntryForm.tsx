'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import {
  createFinanceEntry,
  updateFinanceEntry,
  type FinanceEntry,
  type FinanceEntryType,
} from '@/lib/adminAnalyticsApi';
import { Modal, primaryButtonClass, secondaryButtonClass } from './Modal';
import { SegmentedControl } from './SegmentedControl';
import { Spinner } from './WidgetCard';

const AMOUNT = /^(?!0+(?:\.0{1,2})?$)\d{1,10}(?:\.\d{1,2})?$/;
const MAX_DESCRIPTION = 300;

/** "12 500,5" -> "12500.5" */
export function normalizeAmount(value: string) {
  return value.replace(/[\s ]/g, '').replace(',', '.');
}

interface FinanceEntryFormProps {
  entry?: FinanceEntry;
  today: string;
  onClose: () => void;
  onSaved: (entry: FinanceEntry) => void;
}

/** Add or edit a manual income / expense. */
export function FinanceEntryForm({
  entry,
  today,
  onClose,
  onSaved,
}: FinanceEntryFormProps) {
  const t = useTranslations('AdminAnalytics.finance');
  const formId = useId();
  const [type, setType] = useState<FinanceEntryType>(entry?.type ?? 'EXPENSE');
  const [amount, setAmount] = useState(entry?.amount ?? '');
  const [occurredOn, setOccurredOn] = useState(entry?.occurredOn ?? today);
  const [description, setDescription] = useState(entry?.description ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedAmount = normalizeAmount(amount);
    const nextErrors: Record<string, string> = {};

    if (!AMOUNT.test(normalizedAmount)) nextErrors.amount = t('errorAmount');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn))
      nextErrors.date = t('errorDate');
    if (!description.trim()) nextErrors.description = t('errorDescription');

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const input = {
      type,
      amount: normalizedAmount,
      occurredOn,
      description: description.trim(),
    };

    setIsSaving(true);
    setSaveError(false);
    try {
      const saved = entry
        ? await updateFinanceEntry(entry.id, input)
        : await createFinanceEntry(input);
      onSaved(saved);
    } catch (error) {
      console.error('Failed to save finance entry:', error);
      setSaveError(true);
      setIsSaving(false);
    }
  };

  const fieldClass = (hasError: boolean) =>
    `min-h-11 w-full rounded-xl border bg-white px-3 py-2.5 text-gray-900 ${
      hasError ? 'border-red-300' : 'border-gray-300'
    }`;

  return (
    <Modal
      title={entry ? t('editTitle') : t('addTitle')}
      onClose={onClose}
      closeLabel={t('cancel')}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className={secondaryButtonClass}
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            form={formId}
            disabled={isSaving}
            className={primaryButtonClass}
          >
            {isSaving ? <Spinner /> : null}
            {t('save')}
          </button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        <SegmentedControl
          label={t('type')}
          value={type}
          onChange={setType}
          options={[
            { value: 'EXPENSE', label: t('typeExpense') },
            { value: 'INCOME', label: t('typeIncome') },
          ]}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-gray-700">
            {t('amount')}
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0"
              aria-invalid={Boolean(errors.amount)}
              className={fieldClass(Boolean(errors.amount))}
            />
            {errors.amount ? (
              <span className="text-xs text-red-700">{errors.amount}</span>
            ) : null}
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-700">
            {t('date')}
            <input
              type="date"
              value={occurredOn}
              onChange={(event) => setOccurredOn(event.target.value)}
              aria-invalid={Boolean(errors.date)}
              className={fieldClass(Boolean(errors.date))}
            />
            {errors.date ? (
              <span className="text-xs text-red-700">{errors.date}</span>
            ) : null}
          </label>
        </div>

        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('description')}
          <textarea
            value={description}
            maxLength={MAX_DESCRIPTION}
            rows={3}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={t('descriptionPlaceholder')}
            aria-invalid={Boolean(errors.description)}
            className={`${fieldClass(Boolean(errors.description))} resize-y`}
          />
          <span className="flex justify-between gap-3 text-xs">
            <span className="text-red-700">{errors.description ?? ''}</span>
            <span className="text-gray-400 tabular-nums">
              {description.length}/{MAX_DESCRIPTION}
            </span>
          </span>
        </label>

        {saveError ? (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {t('saveError')}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
