'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Modal, primaryButtonClass, secondaryButtonClass } from './Modal';
import {
  REPORT_TYPES,
  buildReportModel,
  type ReportData,
  type ReportType,
} from './pdf/reportModel';
import type { AnalyticsFormat } from './useAnalyticsFormat';
import { Spinner } from './WidgetCard';

interface ExportPdfButtonProps {
  /** Loads what the chosen report needs (uses data already on the page). */
  loadReportData: (type: ReportType) => Promise<ReportData>;
  format: AnalyticsFormat;
  disabled?: boolean;
  className?: string;
}

const icons: Record<ReportType, string> = {
  sales: 'M4 19V9m6 10V5m6 14v-7m4 7H2',
  products: 'M4 7l8-4 8 4-8 4-8-4Zm0 0v10l8 4 8-4V7',
  finance: 'M12 3v18m4-14H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7',
  customers:
    'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1m17 0v-1a4 4 0 0 0-3-3.87M14 3.13a4 4 0 0 1 0 7.75M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  full: 'M7 3h7l5 5v13H7V3Zm7 0v5h5M10 13h6m-6 4h6',
};

/**
 * Picks a report (sales, products, finance, customers or full) and builds the
 * PDF in the browser for the selected period. Nothing is stored on the server.
 */
export function ExportPdfButton({
  loadReportData,
  format,
  disabled = false,
  className = '',
}: ExportPdfButtonProps) {
  const t = useTranslations('AdminAnalytics');
  const [isOpen, setIsOpen] = useState(false);
  const [type, setType] = useState<ReportType>('sales');
  const [isExporting, setIsExporting] = useState(false);
  const [hasError, setHasError] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);
    setHasError(false);

    try {
      const data = await loadReportData(type);
      const model = buildReportModel({
        ...data,
        type,
        generatedAt: new Date(),
        t: (key, values) => t(key, values),
        format,
      });
      const { renderReportPdf, downloadBlob } =
        await import('./pdf/renderReport');
      const blob = await renderReportPdf(model);
      downloadBlob(blob, model.fileName);
      setIsOpen(false);
    } catch (error) {
      console.error('Failed to export analytics PDF:', error);
      setHasError(true);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setHasError(false);
          setIsOpen(true);
        }}
        disabled={disabled}
        className={`${primaryButtonClass} ${className}`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="size-4"
        >
          <path
            d="M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {t('pdf.export')}
      </button>

      {isOpen ? (
        <Modal
          title={t('pdf.chooseTitle')}
          onClose={() => setIsOpen(false)}
          closeLabel={t('customize.cancel')}
          footer={
            <>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className={secondaryButtonClass}
              >
                {t('customize.cancel')}
              </button>
              <button
                type="button"
                onClick={handleExport}
                disabled={isExporting}
                className={primaryButtonClass}
              >
                {isExporting ? <Spinner /> : null}
                {isExporting ? t('pdf.exporting') : t('pdf.download')}
              </button>
            </>
          }
        >
          <fieldset>
            <legend className="mb-3 text-sm text-gray-600">
              {t('pdf.chooseHint')}
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {REPORT_TYPES.map((reportType) => {
                const isActive = reportType === type;
                return (
                  <label
                    key={reportType}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-amber-400 ${
                      isActive
                        ? 'analytics-chip-active'
                        : 'border-gray-200 hover:border-gray-300'
                    } ${reportType === 'full' ? 'sm:col-span-2' : ''}`}
                  >
                    <input
                      type="radio"
                      name="report-type"
                      value={reportType}
                      checked={isActive}
                      onChange={() => setType(reportType)}
                      className="sr-only"
                    />
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0"
                    >
                      <path
                        d={icons[reportType]}
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-gray-900">
                        {t(`reports.${reportType}.title`)}
                      </span>
                      <span className="block text-xs text-gray-500">
                        {t(`reports.${reportType}.description`)}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          {hasError ? (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {t('pdf.error')}
            </p>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}
