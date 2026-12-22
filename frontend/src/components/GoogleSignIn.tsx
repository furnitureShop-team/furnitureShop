'use client';

import Script from 'next/script';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';

import { useAuthStore } from '@/store/useAuthStore';
import { useStorefrontTheme } from '@/providers/StorefrontThemeProvider';
import { getSafeReturnPath } from '@/lib/safeAuthRedirect';
import { getGoogleClientId } from '@/lib/googleConfig';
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
  const { theme } = useStorefrontTheme();

  const loginWithGoogle = useAuthStore((state) => state.loginWithGoogle);

  const buttonRef = useRef<HTMLDivElement>(null);
  const credentialHandlerRef = useRef<CredentialHandler>(() => {});
  const busyRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GoogleError | null>(null);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');

  const submitGoogle = useCallback(
    async (idToken: string, accountPassword?: string) => {
      if (busyRef.current) return;

      busyRef.current = true;
      setBusy(true);
      setError(null);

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

        if (result === 'unauthorized') {
          setPendingToken(idToken);
          setPassword('');
        }

        setError(result);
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
      const width = Math.min(
        320,
        Math.floor(element.getBoundingClientRect().width) || 280,
      );

      if (width === lastWidth) return;

      lastWidth = width;
      element.replaceChildren();

      sdk.renderButton(element, {
        type: 'standard',
        theme: theme === 'dark' ? 'filled_black' : 'outline',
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
  }, [ready, clientId, locale, theme, pendingToken]);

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
        <div ref={buttonRef} className="mx-auto w-full max-w-[320px]" />
      )}

      {pendingToken && (
        <form onSubmit={confirmPassword} className="space-y-3">
          <p className="text-sm text-charcoal">{t('passwordRequired')}</p>

          <label className="block text-sm font-semibold">
            {t('password')}

            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-4 py-2.5"
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-brand px-4 py-3 font-bold disabled:opacity-50"
          >
            {t('confirm')}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setPendingToken(null);
              setPassword('');
              setError(null);
            }}
            className="w-full text-sm underline"
          >
            {t('cancel')}
          </button>
        </form>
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
