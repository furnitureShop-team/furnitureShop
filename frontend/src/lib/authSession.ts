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
// writers in order within this tab, even after their original caller cancels.
export function runAuthCookieRequest<T>(request: () => Promise<T>): Promise<T> {
  const result = cookieRequest.then(request);
  cookieRequest = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
