import { CanceledError } from 'axios';

let session = new AbortController();
let cookieRequest: Promise<unknown> = Promise.resolve();

export const authRequestTimeout = 30_000;

export function getAuthSession(): AbortSignal {
  return session.signal;
}

export function advanceAuthSession(): AbortSignal {
  const previous = session;
  const next = new AbortController();
  session = next;
  previous.abort();
  return next.signal;
}

export function assertAuthSession(owner: AbortSignal): void {
  if (owner !== session.signal) {
    throw new CanceledError('Authentication session changed');
  }
}

// The browser applies Set-Cookie separately from the store update. Keep cookie
// writers in order, even after their original caller cancels. Web Locks also
// serialize cookie requests among tabs sharing the browser cookie jar.
export function runAuthCookieRequest<T>(request: () => Promise<T>): Promise<T> {
  const result = cookieRequest.then(async (): Promise<T> => {
    if (typeof navigator !== 'undefined' && navigator.locks) {
      return await navigator.locks.request('furniture_auth_cookie', request);
    }
    return request();
  });
  cookieRequest = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
