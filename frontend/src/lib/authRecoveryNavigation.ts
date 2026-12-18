import { getLocaleFromPath, getSafeReturnPath } from '@/lib/safeAuthRedirect';

type AuthRecoveryNavigator = (href: string, returnTo: string) => void;

let activeNavigator: AuthRecoveryNavigator | undefined;

export function registerAuthRecoveryNavigation(
  navigate: AuthRecoveryNavigator,
): () => void {
  activeNavigator = navigate;

  return () => {
    if (activeNavigator === navigate) {
      activeNavigator = undefined;
    }
  };
}

export function redirectToLocalizedLogin(): void {
  if (typeof window === 'undefined') return;

  const { pathname, search, hash } = window.location;
  const locale = getLocaleFromPath(pathname);
  const returnTo = getSafeReturnPath(`${pathname}${search}${hash}`, locale);
  const params = new URLSearchParams({ returnTo });
  const href = `/${locale}/login?${params.toString()}`;

  if (activeNavigator) {
    activeNavigator(href, returnTo);
    return;
  }

  // Preserve recovery before the React router is available.
  window.location.replace(href);
}
