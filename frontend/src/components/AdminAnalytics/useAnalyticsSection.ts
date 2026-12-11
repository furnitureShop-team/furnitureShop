'use client';

import { useCallback, useEffect, useState } from 'react';

export type SectionStatus = 'loading' | 'error' | 'success';

export interface AnalyticsSection<T> {
  status: SectionStatus;
  /** Data of the current request, or of the previous one while it loads. */
  data: T | undefined;
  isStale: boolean;
  retry: () => void;
}

interface SectionResult<T> {
  key: string;
  data?: T;
  failed?: boolean;
}

/**
 * Loads one dashboard section. Each section has its own request, so a failed
 * request only affects its widget. `key` changes when the parameters change.
 */
export function useAnalyticsSection<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
): AnalyticsSection<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<SectionResult<T> | null>(null);
  const [lastData, setLastData] = useState<T | undefined>(undefined);
  const requestKey = key === null ? null : `${key}#${attempt}`;

  useEffect(() => {
    if (requestKey === null) return;

    const controller = new AbortController();

    load(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult({ key: requestKey, data });
        setLastData(data);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('Failed to load analytics section:', error);
        setResult({ key: requestKey, failed: true });
      });

    return () => controller.abort();
  }, [requestKey, load]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  if (requestKey === null || !result || result.key !== requestKey) {
    return { status: 'loading', data: lastData, isStale: true, retry };
  }

  if (result.failed) {
    return { status: 'error', data: undefined, isStale: false, retry };
  }

  return { status: 'success', data: result.data, isStale: false, retry };
}
