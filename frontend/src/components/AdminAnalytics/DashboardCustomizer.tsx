'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ANALYTICS_KPI_IDS,
  ANALYTICS_WIDGET_IDS,
  DEFAULT_DASHBOARD,
  type DashboardLayout,
} from './dashboardCatalog';
import { Modal, primaryButtonClass, secondaryButtonClass } from './Modal';
import { Spinner } from './WidgetCard';

interface DashboardCustomizerProps {
  layout: DashboardLayout;
  onClose: () => void;
  onSave: (layout: DashboardLayout) => Promise<void>;
}

/** Selected items first (in their order), then the rest of the catalog. */
function orderedItems<T extends string>(catalog: readonly T[], selected: T[]) {
  return [...selected, ...catalog.filter((id) => !selected.includes(id))];
}

function move<T>(list: T[], index: number, offset: -1 | 1) {
  const next = [...list];
  const target = index + offset;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function ChoiceList<T extends string>({
  title,
  hint,
  catalog,
  selected,
  labelOf,
  descriptionOf,
  onChange,
}: {
  title: string;
  hint: string;
  catalog: readonly T[];
  selected: T[];
  labelOf: (id: T) => string;
  descriptionOf?: (id: T) => string;
  onChange: (selected: T[]) => void;
}) {
  const t = useTranslations('AdminAnalytics.customize');
  const baseId = useId();

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-gray-900">{title}</legend>
      <p className="text-xs text-gray-500">{hint}</p>
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
        {orderedItems(catalog, selected).map((id) => {
          const index = selected.indexOf(id);
          const isOn = index !== -1;
          const label = labelOf(id);
          const labelId = `${baseId}-${id}-label`;
          const descriptionId = `${baseId}-${id}-description`;

          return (
            <li key={id} className="flex items-center gap-2 px-3 py-2">
              <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={isOn}
                  aria-labelledby={labelId}
                  aria-describedby={descriptionOf ? descriptionId : undefined}
                  onChange={() =>
                    onChange(
                      isOn
                        ? selected.filter((item) => item !== id)
                        : [...selected, id],
                    )
                  }
                  className="size-4 shrink-0 accent-amber-500"
                />
                <span className="min-w-0">
                  <span id={labelId} className="block text-sm text-gray-800">
                    {label}
                  </span>
                  {descriptionOf ? (
                    <span
                      id={descriptionId}
                      className="block text-xs text-gray-500"
                    >
                      {descriptionOf(id)}
                    </span>
                  ) : null}
                </span>
              </label>
              {isOn ? (
                <span className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => onChange(move(selected, index, -1))}
                    aria-label={t('moveUp', { name: label })}
                    className="flex size-9 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:opacity-30"
                  >
                    <span aria-hidden="true">↑</span>
                  </button>
                  <button
                    type="button"
                    disabled={index === selected.length - 1}
                    onClick={() => onChange(move(selected, index, 1))}
                    aria-label={t('moveDown', { name: label })}
                    className="flex size-9 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 disabled:opacity-30"
                  >
                    <span aria-hidden="true">↓</span>
                  </button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** Choose and order the dashboard metrics and widgets; saved to the profile. */
export function DashboardCustomizer({
  layout,
  onClose,
  onSave,
}: DashboardCustomizerProps) {
  const t = useTranslations('AdminAnalytics');
  const [draft, setDraft] = useState<DashboardLayout>(layout);
  const [isSaving, setIsSaving] = useState(false);
  const [hasError, setHasError] = useState(false);

  const save = async () => {
    setIsSaving(true);
    setHasError(false);
    try {
      await onSave(draft);
      onClose();
    } catch (error) {
      console.error('Failed to save dashboard settings:', error);
      setHasError(true);
      setIsSaving(false);
    }
  };

  return (
    <Modal
      title={t('customize.title')}
      onClose={onClose}
      closeLabel={t('customize.cancel')}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={() => setDraft(DEFAULT_DASHBOARD)}
            className={`${secondaryButtonClass} sm:mr-auto`}
          >
            {t('customize.reset')}
          </button>
          <button
            type="button"
            onClick={onClose}
            className={secondaryButtonClass}
          >
            {t('customize.cancel')}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={isSaving}
            className={primaryButtonClass}
          >
            {isSaving ? <Spinner /> : null}
            {t('customize.save')}
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-gray-600">{t('customize.description')}</p>
      <div className="grid gap-6 md:grid-cols-2">
        <ChoiceList
          title={t('customize.metrics')}
          hint={t('customize.metricsHint', { count: draft.kpis.length })}
          catalog={ANALYTICS_KPI_IDS}
          selected={draft.kpis}
          labelOf={(id) => t(`kpi.${id}`)}
          descriptionOf={(id) => t(`kpiHelp.${id}`)}
          onChange={(kpis) => setDraft((current) => ({ ...current, kpis }))}
        />
        <ChoiceList
          title={t('customize.widgets')}
          hint={t('customize.widgetsHint', { count: draft.widgets.length })}
          catalog={ANALYTICS_WIDGET_IDS}
          selected={draft.widgets}
          labelOf={(id) => t(`widgets.${id}`)}
          onChange={(widgets) =>
            setDraft((current) => ({ ...current, widgets }))
          }
        />
      </div>
      {hasError ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {t('customize.saveError')}
        </p>
      ) : null}
    </Modal>
  );
}
