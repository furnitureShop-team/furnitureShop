import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NotificationBell from '@/widgets/AdminNotifications/NotificationBell';
import { useNotificationsStore } from '@/store/useNotificationsStore';
import * as api from '@/lib/notificationsApi';
import enMessages from '../src/messages/en.json';

const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/notificationsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notificationsApi')>()),
  getNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  deleteNotification: vi.fn(),
  clearNotificationHistory: vi.fn(),
}));

function renderBell() {
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={enMessages}
      timeZone="UTC"
      now={new Date('2026-12-22T10:05:00Z')}
    >
      <NotificationBell />
    </NextIntlClientProvider>,
  );
}

const readItem: api.StaffNotification = {
  id: 'old',
  type: 'SUPPORT_CONVERSATION_CREATED',
  entityId: 'conv-0',
  data: { visitorName: 'Bakyt', preview: 'Earlier question' },
  readAt: '2026-12-21T10:00:00Z',
  createdAt: '2026-12-21T09:00:00Z',
};

async function openBell() {
  const user = userEvent.setup();
  renderBell();
  await user.click(screen.getByRole('button', { name: /Notifications/ }));
  return user;
}

describe('admin notification bell', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useNotificationsStore.getState().reset();
    useNotificationsStore.setState((state) => ({
      unreadCount: 2,
      unread: {
        ...state.unread,
        isLoaded: true,
        items: [
          {
            id: 'n1',
            type: 'ORDER_CREATED',
            entityId: 'order-1',
            data: {
              customerName: 'Aidar',
              totalAmount: '1500',
              currency: 'KGS',
            },
            readAt: null,
            createdAt: '2026-12-22T10:00:00Z',
          },
          {
            id: 'n2',
            type: 'SUPPORT_MESSAGE',
            entityId: 'conv-1',
            data: { visitorName: 'Aigul', preview: 'Hello' },
            readAt: null,
            createdAt: '2026-12-22T09:00:00Z',
          },
        ],
      },
    }));
    vi.mocked(api.markNotificationRead).mockResolvedValue(undefined);
    vi.mocked(api.getNotifications).mockResolvedValue({
      items: [readItem],
      nextCursor: null,
      unreadCount: 2,
    });
  });

  afterEach(cleanup);

  it('shows the unread counter and the new notifications', async () => {
    const user = userEvent.setup();
    renderBell();
    await user.click(
      screen.getByRole('button', { name: 'Notifications, 2 unread' }),
    );
    expect(screen.getByRole('list', { name: 'Notifications' })).toBeTruthy();
    expect(screen.getByText('New order')).toBeTruthy();
    expect(screen.getByText('Message from Aigul')).toBeTruthy();
    expect(screen.getByText('Hello')).toBeTruthy();
  });

  it('marks a notification read and opens what it is about', async () => {
    const user = await openBell();
    await user.click(screen.getByText('Message from Aigul'));

    expect(api.markNotificationRead).toHaveBeenCalledWith('n2');
    expect(push).toHaveBeenCalledWith('/admin/support?conversation=conv-1');
    expect(useNotificationsStore.getState().unreadCount).toBe(1);
  });

  it('hides a notification marked read without leaving the page', async () => {
    const user = await openBell();
    const [first] = screen.getAllByRole('button', { name: 'Mark as read' });
    await user.click(first);

    expect(api.markNotificationRead).toHaveBeenCalledWith('n1');
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByText('New order')).toBeNull();
  });

  it('keeps read notifications in the history and deletes them', async () => {
    const user = await openBell();
    await user.click(
      screen.getAllByRole('button', { name: 'Notification history' })[0],
    );

    expect(api.getNotifications).toHaveBeenCalledWith('read');
    const panel = screen.getByRole('list', { name: 'History' });
    expect(await within(panel).findByText('New chat: Bakyt')).toBeTruthy();

    await user.click(
      within(panel).getByRole('button', { name: 'Delete from history' }),
    );
    expect(api.deleteNotification).toHaveBeenCalledWith('old');
    expect(screen.getByText('History is empty.')).toBeTruthy();
  });

  it('asks before clearing the whole history', async () => {
    const user = await openBell();
    await user.click(
      screen.getAllByRole('button', { name: 'Notification history' })[0],
    );
    await screen.findByText('New chat: Bakyt');

    await user.click(screen.getByRole('button', { name: 'Clear history' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.clearNotificationHistory).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Clear history' }));
    await user.click(screen.getByRole('button', { name: 'Yes' }));
    expect(api.clearNotificationHistory).toHaveBeenCalled();
    expect(screen.getByText('History is empty.')).toBeTruthy();
    // Unread notifications are not touched.
    expect(useNotificationsStore.getState().unreadCount).toBe(2);

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('New order')).toBeTruthy();
  });
});
