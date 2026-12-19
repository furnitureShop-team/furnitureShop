'use client';

import { useEffect, useRef, useState } from 'react';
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
}

export function useConfirmationDialog() {
  const t = useTranslations('ConfirmationDialog');
  const activeRequest = useRef<ConfirmationRequest | null>(null);
  const [request, setRequest] = useState<ConfirmationRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(
    () => () => {
      activeRequest.current = null;
    },
    [],
  );

  const ask = (description: string, action: () => Promise<void>) => {
    // Lock synchronously, before React renders the dialog.
    if (activeRequest.current) return;
    const nextRequest = { description, action, running: false };
    activeRequest.current = nextRequest;
    setError('');
    setBusy(false);
    setRequest(nextRequest);
  };

  const cancel = () => {
    const current = activeRequest.current;
    if (!current || current.running) return;
    activeRequest.current = null;
    setRequest(null);
    setError('');
  };

  const confirm = async () => {
    const current = activeRequest.current;
    if (!current || current.running) return;
    current.running = true;
    setBusy(true);
    setError('');

    try {
      await current.action();
      if (activeRequest.current !== current) return;
      activeRequest.current = null;
      setRequest(null);
    } catch {
      // Callers may retain their existing, more specific page-level feedback.
      if (activeRequest.current === current) setError(t('error'));
    } finally {
      // Ignore completion after the owner has unmounted.
      if (activeRequest.current === current) {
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
      busy={busy}
      footer={
        <>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={busy}
            onClick={cancel}
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            className={dangerButtonClass}
            disabled={busy}
            onClick={() => void confirm()}
          >
            {busy ? t('pending') : t('confirm')}
          </button>
        </>
      }
    >
      <p className="whitespace-pre-line break-words text-sm text-gray-700">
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
