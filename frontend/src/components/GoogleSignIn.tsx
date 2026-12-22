'use client';

import Script from 'next/script';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react';

import { useAuthStore } from '@/store/useAuthStore';
import { getSafeReturnPath } from '@/lib/safeAuthRedirect';
import { getGoogleClientId } from '@/lib/googleConfig';
import { Link } from '@/i18n/navigation';
import { Modal, secondaryButtonClass } from '@/components/AdminAnalytics/Modal';
import { routing } from '@/i18n/routing';
import type { GoogleLoginResult } from '@/types/auth';

type CredentialResponse = {
  credential?: string;
};

type GoogleIdApi = {
  initialize: (config: {
    client_id: string;
    callback: (response: CredentialResponse) => void;
  }) => void;

  renderButton: (
    element: HTMLElement,
    config: {
      type: 'standard';
      theme: 'outline' | 'filled_black';
      size: 'large';
      text: 'continue_with';
      width: number;
      locale: string;
    },
  ) => void;
};

type GoogleWindow = Window & {
  google?: {
    accounts?: {
      id?: GoogleIdApi;
    };
  };
};

type CredentialHandler = (response: CredentialResponse) => void;

let initializedSdk: GoogleIdApi | undefined;
let activeHandler: CredentialHandler | undefined;

function getGoogleIdApi(): GoogleIdApi | undefined {
  return (window as GoogleWindow).google?.accounts?.id;
}

type GoogleError = Exclude<GoogleLoginResult, 'success'>;

/**
 * The email inside a Google ID token, only to show which account is meant.
 * Not trusted for anything: the API verifies the token itself.
 */
export function emailFromIdToken(idToken: string): string | null {
  try {
    const payload = idToken.split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const email = (JSON.parse(json) as { email?: unknown }).email;
    return typeof email === 'string' ? email : null;
  } catch {
    return null;
  }
}

export default function GoogleSignIn() {
  const [clientId, setClientId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getGoogleClientId().then((id) => {
      if (active) setClientId(id);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!clientId) return null;

  return <ConfiguredGoogleSignIn clientId={clientId} />;
}

function ConfiguredGoogleSignIn({ clientId }: { clientId: string }) {
  const t = useTranslations('auth.google');
  const locale = useLocale() as (typeof routing.locales)[number];
  const router = useRouter();
  const searchParams = useSearchParams();

  const loginWithGoogle = useAuthStore((state) => state.loginWithGoogle);

  const buttonRef = useRef<HTMLDivElement>(null);
  const credentialHandlerRef = useRef<CredentialHandler>(() => {});
  const busyRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GoogleError | null>(null);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<GoogleError | null>(null);
  const [password, setPassword] = useState('');
  const formId = useId();
  const descriptionId = useId();

  const submitGoogle = useCallback(
    async (idToken: string, accountPassword?: string) => {
      if (busyRef.current) return;

      busyRef.current = true;
      setBusy(true);
      setError(null);
      setLinkError(null);

      try {
        const result = await loginWithGoogle({
          idToken,
          ...(accountPassword ? { password: accountPassword } : {}),
        });

        if (result === 'success') {
          setPendingToken(null);
          setPassword('');

          const requestedReturn =
            searchParams.get('returnTo') ?? searchParams.get('redirect');

          router.replace(getSafeReturnPath(requestedReturn, locale));

          return;
        }

        // An account with this email exists: ask for its password in a
        // dialog. This is not an error, so the page shows none.
        if (result === 'passwordRequired' || result === 'passwordInvalid') {
          setPendingToken(idToken);
          setPassword('');
          setLinkError(result === 'passwordInvalid' ? result : null);
          return;
        }

        if (accountPassword) {
          setLinkError(result);
        } else {
          setError(result);
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [loginWithGoogle, locale, router, searchParams],
  );

  useEffect(() => {
    credentialHandlerRef.current = (response) => {
      if (!response.credential) return;

      setPendingToken(null);
      setPassword('');

      void submitGoogle(response.credential);
    };
  }, [submitGoogle]);

  useEffect(() => {
    if (!ready || pendingToken || !buttonRef.current) return;

    const sdk = getGoogleIdApi();
    const element = buttonRef.current;

    if (!sdk) return;

    const handler: CredentialHandler = (response) => {
      credentialHandlerRef.current(response);
    };

    activeHandler = handler;

    if (initializedSdk !== sdk) {
      sdk.initialize({
        client_id: clientId,
        callback: (response) => {
          activeHandler?.(response);
        },
      });

      initializedSdk = sdk;
    }

    let lastWidth = 0;

    const renderButton = () => {
      // As wide as the form fields; Google allows at most 400 px.
      const width = Math.min(
        400,
        Math.floor(element.getBoundingClientRect().width) || 280,
      );

      if (width === lastWidth) return;

      lastWidth = width;
      element.replaceChildren();

      sdk.renderButton(element, {
        type: 'standard',
        // The light button reads well on both storefront themes; Google's
        // dark one blends into the dark card.
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        width,
        locale,
      });
    };

    renderButton();

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(renderButton)
        : null;

    observer?.observe(element);

    return () => {
      observer?.disconnect();

      if (activeHandler === handler) {
        activeHandler = undefined;
      }

      element.replaceChildren();
    };
  }, [ready, clientId, locale, pendingToken]);

  const pendingEmail = pendingToken ? emailFromIdToken(pendingToken) : null;

  const cancelLink = () => {
    if (busyRef.current) return;
    setPendingToken(null);
    setPassword('');
    setLinkError(null);
  };

  const confirmPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!pendingToken || !password) return;

    void submitGoogle(pendingToken, password);
  };

  return (
    <section className="mt-6 space-y-4">
      <Script
        id="google-identity-services"
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onReady={() => {
          if (!getGoogleIdApi()) {
            setError('network');
            return;
          }

          setReady(true);
        }}
        onError={() => setError('network')}
      />

      {!pendingToken && (
        <>
          <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-gray-500">
            <span
              aria-hidden="true"
              className="flex-1 border-t border-gray-200"
            />
            {t('or')}
            <span
              aria-hidden="true"
              className="flex-1 border-t border-gray-200"
            />
          </div>
          <div
            ref={buttonRef}
            className="google-signin-button mx-auto flex min-h-11 w-full max-w-[400px] justify-center"
          />
        </>
      )}

      {pendingToken && (
        <Modal
          title={t('linkTitle')}
          closeLabel={t('cancel')}
          onClose={cancelLink}
          busy={busy}
          descriptionId={descriptionId}
          footer={
            <>
              <button
                type="button"
                disabled={busy}
                onClick={cancelLink}
                className={secondaryButtonClass}
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                form={formId}
                disabled={busy || !password}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-bold text-charcoal transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? t('loading') : t('linkSubmit')}
              </button>
            </>
          }
        >
          <form id={formId} onSubmit={confirmPassword} className="space-y-4">
            <p id={descriptionId} className="text-sm text-gray-700">
              {pendingEmail
                ? t.rich('linkDescription', {
                    email: pendingEmail,
                    strong: (chunks) => (
                      <strong className="break-all font-semibold text-gray-900">
                        {chunks}
                      </strong>
                    ),
                  })
                : t('linkDescriptionNoEmail')}
            </p>

            <label className="block text-sm font-semibold text-gray-900">
              {t('password')}
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setLinkError(null);
                }}
                aria-invalid={linkError === 'passwordInvalid' || undefined}
                className="mt-1.5 w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 font-normal"
              />
            </label>

            {linkError && (
              <p role="alert" className="text-sm text-red-600">
                {t(linkError)}
              </p>
            )}

            <Link
              href="/forgot-password"
              className="inline-block text-sm font-medium underline"
            >
              {t('forgotPassword')}
            </Link>
          </form>
        </Modal>
      )}

      {busy && (
        <p role="status" className="text-center text-sm">
          {t('loading')}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {t(error)}
        </p>
      )}
    </section>
  );
}
