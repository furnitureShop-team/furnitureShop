'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import { registerAuthRecoveryNavigation } from '@/lib/authRecoveryNavigation';

interface AuthProviderProps {
  children: ReactNode;
}

export default function AuthProvider({ children }: AuthProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const pendingReturn = useRef<{ loginPath: string; returnTo: string } | null>(
    null,
  );
  const restoreSession = useAuthStore((state) => state.restoreSession);

  useEffect(() => {
    const unregister = registerAuthRecoveryNavigation((href, returnTo) => {
      pendingReturn.current = {
        loginPath: new URL(href, window.location.origin).pathname,
        returnTo,
      };
      router.replace(href);
    });

    void restoreSession();

    return () => {
      unregister();
      pendingReturn.current = null;
    };
  }, [restoreSession, router]);

  useEffect(() => {
    const pending = pendingReturn.current;
    if (!pending || pathname === pending.loginPath) return;

    pendingReturn.current = null;
    const destination = new URL(pending.returnTo, window.location.origin);
    if (
      window.location.pathname !== destination.pathname ||
      window.location.search !== destination.search ||
      window.location.hash === destination.hash
    ) {
      return;
    }

    // Next 16 can append a fragment already present in the cached initial URL.
    // Reconcile only this recovery destination after the client route commits.
    window.history.replaceState(window.history.state, '', pending.returnTo);
    if (destination.hash) {
      try {
        document
          .getElementById(decodeURIComponent(destination.hash.slice(1)))
          ?.scrollIntoView();
      } catch {
        // Keep malformed percent escapes in a fragment without decoding them.
      }
    }
  }, [pathname]);

  return <>{children}</>;
}
