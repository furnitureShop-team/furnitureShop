'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getAnalyticsPreferences,
  resetAnalyticsPreferences,
  saveAnalyticsPreferences,
} from '@/lib/adminAnalyticsApi';
import {
  ANALYTICS_KPI_IDS,
  ANALYTICS_WIDGET_IDS,
  DEFAULT_DASHBOARD,
  type DashboardLayout,
} from './dashboardCatalog';

const known = <T extends string>(ids: readonly T[], values: string[]) =>
  values.filter((value): value is T => ids.includes(value as T));

/**
 * Dashboard settings from the admin profile. Until they load (or if loading
 * fails) the default dashboard is shown.
 */
export function useDashboardLayout() {
  const [layout, setLayout] = useState<DashboardLayout>(DEFAULT_DASHBOARD);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    getAnalyticsPreferences(controller.signal)
      .then((preferences) => {
        if (controller.signal.aborted) return;
        setLayout({
          kpis: known(ANALYTICS_KPI_IDS, preferences.kpis),
          widgets: known(ANALYTICS_WIDGET_IDS, preferences.widgets),
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('Failed to load dashboard settings:', error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoaded(true);
      });

    return () => controller.abort();
  }, []);

  const save = useCallback(async (next: DashboardLayout) => {
    const isDefault =
      JSON.stringify(next) === JSON.stringify(DEFAULT_DASHBOARD);
    // The default dashboard is not stored, so later defaults apply to it.
    if (isDefault) {
      await resetAnalyticsPreferences();
    } else {
      await saveAnalyticsPreferences(next);
    }
    setLayout(next);
  }, []);

  return { layout, isLoaded, save };
}
