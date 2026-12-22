'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Modal,
  dangerButtonClass,
  secondaryButtonClass,
} from '@/components/AdminAnalytics/Modal';

interface ConfirmationRequest {
  description: string;
  action: () => Promise<void>;
  running: boolean;
  closing: boolean;
}

export function useConfirmationDialog() {
  const t = useTranslations('ConfirmationDialog');
  const descriptionId = useId();
  const activeRequest = useRef<ConfirmationRequest | null>(null);
  const [request, setRequest] = useState<ConfirmationRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [isClosing, setIsClosing] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(
    () => () => {
      activeRequest.current = null;
      clearTimeout(closeTimer.current);
    },
    [],
  );

  const ask = (description: string, action: () => Promise<void>) => {
    // Lock synchronously, before React renders the dialog.
    if (activeRequest.current) return;
    const nextRequest = { description, action, running: false, closing: false };
    activeRequest.current = nextRequest;
    setError('');
    setBusy(false);
    setIsClosing(false);
    setRequest(nextRequest);
  };

  const finishClose = () => {
    if (!activeRequest.current?.closing) return;
    clearTimeout(closeTimer.current);
    activeRequest.current = null;
    setRequest(null);
    setError('');
  };

  const close = () => {
    const current = activeRequest.current;
    if (!current || current.closing) return;
    current.closing = true;
    if (
      !window.matchMedia ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      finishClose();
      return;
    }
    setIsClosing(true);
    // Match search: 80 ms exit, with a fallback when transitionend is absent.
    closeTimer.current = setTimeout(finishClose, 150);
  };

  const cancel = () => {
    if (activeRequest.current?.running) return;
    close();
  };

  const confirm = async () => {
    const current = activeRequest.current;
    if (!current || current.running || current.closing) return;
    current.running = true;
    setBusy(true);
    setError('');

    try {
      await current.action();
      if (activeRequest.current !== current) return;
      close();
    } catch {
      // Callers may retain their existing, more specific page-level feedback.
      if (activeRequest.current === current) setError(t('error'));
    } finally {
      // Ignore completion after the owner has unmounted.
      if (activeRequest.current === current && !current.closing) {
        current.running = false;
        setBusy(false);
      }
    }
  };

  const dialog = request ? (
    <Modal
      title={t('title')}
      closeLabel={t('cancel')}
      onClose={cancel}
      busy={busy || isClosing}
      animated
      closing={isClosing}
      onExitComplete={finishClose}
      descriptionId={descriptionId}
      footer={
        <>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={busy || isClosing}
            onClick={cancel}
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            className={dangerButtonClass}
            disabled={busy || isClosing}
            onClick={() => void confirm()}
          >
            {busy ? t('pending') : t('confirm')}
          </button>
        </>
      }
    >
      <p
        id={descriptionId}
        className="whitespace-pre-line break-words text-sm text-gray-700"
      >
        {request.description}
      </p>
      {busy && (
        <p role="status" className="mt-3 text-sm text-gray-600">
          {t('pending')}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
    </Modal>
  ) : null;

  return { ask, dialog, successText: t('success') };
}
