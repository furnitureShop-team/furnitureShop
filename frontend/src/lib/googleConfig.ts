import axiosApi from '@/axios';

// The API owns GOOGLE_CLIENT_ID and verifies tokens against it, so the
// storefront asks it at runtime: the button shows exactly when sign-in works,
// and no rebuild is needed when the id changes.
let pending: Promise<string | null> | null = null;

export function getGoogleClientId(): Promise<string | null> {
  pending ??= axiosApi
    .get<{ clientId: string | null }>('/auth/google/config')
    .then(({ data }) => data.clientId?.trim() || null)
    .catch(() => {
      pending = null; // try again on the next visit
      return null;
    });
  return pending;
}

/** Tests only. */
export function resetGoogleClientIdCache() {
  pending = null;
}
