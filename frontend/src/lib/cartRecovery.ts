// A pending receipt must survive another tab writing its own Zustand cart
// snapshot. Store each account-owned operation separately before dispatch.
type RecoveryKind = 'merge' | 'mutation';
type RecoveryRecord = { key: string };

function prefix(accountId: string, kind: RecoveryKind) {
  return `furniture_cart_recovery:${encodeURIComponent(accountId)}:${kind}:`;
}

export function saveCartRecovery<T extends RecoveryRecord>(
  accountId: string,
  kind: RecoveryKind,
  record: T,
) {
  localStorage.setItem(
    prefix(accountId, kind) + record.key,
    JSON.stringify(record),
  );
}

export function readCartRecovery<T extends RecoveryRecord>(
  accountId: string,
  kind: RecoveryKind,
): T[] {
  const start = prefix(accountId, kind);
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(start))
    .flatMap((key) => {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const record = JSON.parse(raw) as T;
      if (!record || record.key !== key.slice(start.length))
        throw new Error('Invalid saved cart recovery');
      return [record];
    });
}

export function removeCartRecovery(
  accountId: string,
  kind: RecoveryKind,
  key: string,
) {
  localStorage.removeItem(prefix(accountId, kind) + key);
}

// Import older persisted account snapshots once. A marker prevents a stale
// tab's older root snapshot from recreating an already settled receipt.
export function initializeCartRecovery(
  accountId: string,
  merges: RecoveryRecord[],
  mutation?: RecoveryRecord,
) {
  const marker = `furniture_cart_recovery:${encodeURIComponent(accountId)}:initialized`;
  if (localStorage.getItem(marker)) return;
  for (const merge of merges) saveCartRecovery(accountId, 'merge', merge);
  if (mutation) saveCartRecovery(accountId, 'mutation', mutation);
  localStorage.setItem(marker, '1');
}

export async function withCartAccountLock<T>(
  accountId: string,
  work: () => Promise<T>,
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return await navigator.locks.request(
      `furniture_cart_account:${accountId}`,
      work,
    );
  }
  return work();
}

export function newCartDraftKey() {
  return 'draft:' + crypto.randomUUID();
}

// The guest snapshot and claim must be atomic across tabs even in a browser
// without Web Locks. IndexedDB read/write transactions serialize the short
// synchronous localStorage operation on one shared object store.
export async function withGuestCartLock<T>(work: () => T): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks)
    return navigator.locks.request('furniture_cart_account:guest-claim', work);
  if (typeof indexedDB === 'undefined') {
    // jsdom has no cross-tab storage. Actual browsers must have a lock.
    if (
      typeof navigator !== 'undefined' &&
      navigator.userAgent.includes('jsdom')
    )
      return work();
    throw new Error('Guest cart synchronization is unavailable');
  }
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('furniture-cart-lock', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('guest');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('guest', 'readwrite');
      const request = tx.objectStore('guest').get('lock');
      let result: T;
      request.onsuccess = () => {
        try {
          result = work();
        } catch (error) {
          reject(error);
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () =>
        reject(tx.error ?? new Error('Guest cart lock aborted'));
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
