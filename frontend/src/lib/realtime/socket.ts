import { io, type Socket } from 'socket.io-client';

// Event names, see api/docs/realtime.md. Clients only listen; every change
// goes through the REST API.
export const RealtimeEvent = {
  NotificationNew: 'notification:new',
  NotificationRead: 'notification:read',
  NotificationDeleted: 'notification:deleted',
  SupportMessage: 'support:message',
  SupportConversation: 'support:conversation',
  SupportRead: 'support:read',
} as const;

// Through the storefront's /api proxy, like the REST API: same origin, so the
// support session cookie is sent and no CORS is involved.
const options = {
  path: '/api/socket.io',
  // Next.js redirects paths with a trailing slash (trailingSlash: false).
  addTrailingSlash: false,
  transports: ['websocket'],
  autoConnect: false,
  // Back off on outages so thousands of tabs do not reconnect in lockstep.
  reconnectionDelay: 2_000,
  reconnectionDelayMax: 30_000,
  randomizationFactor: 0.5,
  timeout: 10_000,
};

/**
 * Staff socket (`/staff`). The access token is read at every (re)connect, so
 * a refreshed token is used automatically. Namespaces share one connection.
 */
export function createStaffSocket(getToken: () => string | null): Socket {
  return io('/staff', {
    ...options,
    auth: (callback) => callback({ token: getToken() }),
  });
}

/**
 * Customer socket (`/support`). A signed-in customer is identified by the
 * access token (read at every (re)connect) and gets the account's chat; a
 * guest by the httpOnly session cookie.
 */
export function createSupportSocket(getToken?: () => string | null): Socket {
  return getToken
    ? io('/support', {
        ...options,
        auth: (callback) => callback({ token: getToken() }),
      })
    : io('/support', options);
}

/**
 * Handshake refusals that a fresh access token can fix. Server-side refusals
 * are not retried by Socket.IO itself.
 */
export function isAuthRefusal(error: Error) {
  return error.message === 'unauthorized';
}
