'use client';

import { useEffect, useRef, useState } from 'react';
import type { ProductPage } from '@/types/product';
import {
  fetchPublicProductsPage,
  PublicProductsApiError,
} from './publicProductsApi';
import type {
  PublicProductFilters,
  SearchTextIssue,
} from './storefrontSearchQuery';

export type StorefrontSearchState =
  | { status: 'idle' }
  | { status: 'invalid'; issue: SearchTextIssue }
  | { status: 'loading' }
  | { status: 'success'; data: ProductPage }
  | { status: 'error'; error: PublicProductsApiError; retryAt: number };

export function useStorefrontSearch(
  filters: PublicProductFilters,
  issue: SearchTextIssue | null,
  delay = 0,
) {
  const serialized = JSON.stringify(filters);
  const [attempt, setAttempt] = useState(0);
  const key = `${serialized}:${attempt}`;
  const [result, setResult] = useState<{
    key: string;
    state: StorefrontSearchState;
  }>();
  const blockedUntil = useRef(0);
  const [now, setNow] = useState(Date.now);
  const enabled = Boolean(filters.search?.trim()) && !issue;
  const retryAt = result?.state.status === 'error' ? result.state.retryAt : 0;

  useEffect(() => {
    if (retryAt <= Date.now()) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= retryAt) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [retryAt]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(async () => {
      if (blockedUntil.current > Date.now()) {
        setResult({
          key,
          state: {
            status: 'error',
            error: new PublicProductsApiError(429),
            retryAt: blockedUntil.current,
          },
        });
        return;
      }
      setResult({ key, state: { status: 'loading' } });
      timeout = setTimeout(() => controller.abort(), 15_000);
      try {
        const data = await fetchPublicProductsPage(JSON.parse(serialized), {
          signal: controller.signal,
        });
        if (active) setResult({ key, state: { status: 'success', data } });
      } catch (error) {
        if (!active) return;
        const apiError =
          error instanceof PublicProductsApiError
            ? error
            : new PublicProductsApiError(0);
        const retryAt =
          apiError.status === 429
            ? Date.now() + (apiError.retryAfterMs ?? 60_000)
            : 0;
        if (apiError.status === 429) blockedUntil.current = retryAt;
        setResult({
          key,
          state: { status: 'error', error: apiError, retryAt },
        });
      } finally {
        clearTimeout(timeout);
      }
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [serialized, enabled, key, delay]);

  const state: StorefrontSearchState = issue
    ? { status: 'invalid', issue }
    : !enabled
      ? { status: 'idle' }
      : result?.key === key
        ? result.state
        : { status: 'loading' };

  return {
    state,
    rateLimited:
      state.status === 'error' &&
      state.error.status === 429 &&
      state.retryAt > now,
    retry: () => {
      if (Date.now() >= blockedUntil.current) setAttempt((value) => value + 1);
    },
  };
}
