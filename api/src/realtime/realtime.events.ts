// Event names and payloads sent to clients. Clients never emit events: every
// change goes through the REST API, which then broadcasts the result.
// The full protocol is documented in api/docs/realtime.md.

export const STAFF_NAMESPACE = '/staff';
export const SUPPORT_NAMESPACE = '/support';

export const RealtimeEvent = {
  NotificationNew: 'notification:new',
  NotificationRead: 'notification:read',
  NotificationDeleted: 'notification:deleted',
  SupportMessage: 'support:message',
  SupportConversation: 'support:conversation',
  SupportRead: 'support:read',
} as const;

export type RealtimeEventName =
  (typeof RealtimeEvent)[keyof typeof RealtimeEvent];

export const userRoom = (userId: string) => `user:${userId}`;
export const roleRoom = (role: string) => `role:${role}`;
export const conversationRoom = (conversationId: string) =>
  `conversation:${conversationId}`;
