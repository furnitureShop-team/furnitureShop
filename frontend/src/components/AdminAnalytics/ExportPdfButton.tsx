'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  AnalyticsLowStock,
  AnalyticsOverview,
  AnalyticsTopProducts,
} from '@/lib/adminAnalyticsApi';
import { buildReportModel } from './pdf/reportModel';
import type { AnalyticsFormat } from './useAnalyticsFormat';
import { Spinner } from './WidgetCard';

interface ExportPdfButtonProps {
  overview: AnalyticsOverview | undefined;
  topProducts: AnalyticsTopProducts | undefined;
  lowStock: AnalyticsLowStock | undefined;
  format: AnalyticsFormat;
  disabled?: boolean;
}

/**
 * Builds the PDF report in the browser from the data already on the page.
 * Nothing is stored on the server; the PDF library loads on first use.
 */
export function ExportPdfButton({
  overview,
  topProducts,
  lowStock,
  format,
  disabled = false,
}: ExportPdfButtonProps) {
  const t = useTranslations('AdminAnalytics');
  const [isExporting, setIsExporting] = useState(false);
  const [hasError, setHasError] = useState(false);

  const handleExport = async () => {
    if (!overview) return;

    setIsExporting(true);
    setHasError(false);

    try {
      const model = buildReportModel({
        overview,
        topProducts,
        lowStock,
        generatedAt: new Date(),
        t: (key, values) => t(key, values),
        format,
      });
      const { renderReportPdf, downloadBlob } =
        await import('./pdf/renderReport');
      const blob = await renderReportPdf(model);
      downloadBlob(blob, model.fileName);
    } catch (error) {
      console.error('Failed to export analytics PDF:', error);
      setHasError(true);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="flex flex-col items-stretch gap-1 sm:items-end">
      <button
        type="button"
        onClick={handleExport}
        disabled={disabled || !overview || isExporting}
        className="analytics-primary-button inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isExporting ? (
          <Spinner />
        ) : (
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
        )}
        {isExporting ? t('pdf.exporting') : t('pdf.export')}
      </button>
      {hasError ? (
        <p role="alert" className="text-sm text-red-700">
          {t('pdf.error')}
        </p>
      ) : null}
    </div>
  );
}
