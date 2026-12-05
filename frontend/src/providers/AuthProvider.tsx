'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import { registerAuthRecoveryNavigation } from '@/lib/authRecoveryNavigation';

interface AuthProviderProps {
  children: ReactNode;
}

export default function AuthProvider({ children }: AuthProviderProps) {
  const router = useRouter();
  const restoreSession = useAuthStore((state) => state.restoreSession);

  useEffect(() => {
    const unregister = registerAuthRecoveryNavigation((href) => {
      router.replace(href);
    });

    void restoreSession();

    return unregister;
  }, [restoreSession, router]);

  return <>{children}</>;
}
