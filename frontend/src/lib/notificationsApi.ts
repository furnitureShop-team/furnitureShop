import axiosApi from '@/axios';

export type NotificationType =
  'ORDER_CREATED' | 'SUPPORT_CONVERSATION_CREATED' | 'SUPPORT_MESSAGE';

export interface StaffNotification {
  id: string;
  type: NotificationType;
  entityId: string | null;
  data: {
    customerName?: string;
    totalAmount?: string;
    currency?: string;
    itemsCount?: number;
    visitorName?: string;
    preview?: string;
  };
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  items: StaffNotification[];
  nextCursor: string | null;
  unreadCount: number;
}

/** unread: the "New" tab; read: the history. */
export type NotificationList = 'unread' | 'read';

export async function getNotifications(
  status: NotificationList,
  cursor?: string,
) {
  const { data } = await axiosApi.get<NotificationPage>('/notifications', {
    params: cursor ? { status, cursor } : { status },
  });
  return data;
}

export async function markNotificationRead(id: string) {
  await axiosApi.patch(`/notifications/${encodeURIComponent(id)}/read`);
}

export async function markAllNotificationsRead() {
  await axiosApi.post('/notifications/read-all');
}

/** Deletes one notification from the history. */
export async function deleteNotification(id: string) {
  await axiosApi.delete(`/notifications/${encodeURIComponent(id)}`);
}

/** Clears the history; unread notifications stay. */
export async function clearNotificationHistory() {
  await axiosApi.delete('/notifications/read');
}

/** Where a notification leads in the admin panel. */
export function notificationHref(notification: StaffNotification) {
  if (!notification.entityId) return null;
  return notification.type === 'ORDER_CREATED'
    ? `/admin/orders/${notification.entityId}`
    : `/admin/support?conversation=${encodeURIComponent(notification.entityId)}`;
}
