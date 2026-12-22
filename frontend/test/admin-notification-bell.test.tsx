import { cleanup, render, screen } from '@testing-library/react';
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

describe('admin notification bell', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useNotificationsStore.getState().reset();
    useNotificationsStore.setState({
      unreadCount: 2,
      items: [
        {
          id: 'n1',
          type: 'ORDER_CREATED',
          entityId: 'order-1',
          data: { customerName: 'Aidar', totalAmount: '1500', currency: 'KGS' },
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
    });
    vi.mocked(api.markNotificationRead).mockResolvedValue(undefined);
  });

  afterEach(cleanup);

  it('shows the unread counter and the list', async () => {
    const user = userEvent.setup();
    renderBell();
    await user.click(
      screen.getByRole('button', { name: 'Notifications, 2 unread' }),
    );
    expect(screen.getByText('New order')).toBeTruthy();
    expect(screen.getByText('Message from Aigul')).toBeTruthy();
    expect(screen.getByText('Hello')).toBeTruthy();
  });

  it('marks a notification read and opens what it is about', async () => {
    const user = userEvent.setup();
    renderBell();
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    await user.click(screen.getByText('Message from Aigul'));

    expect(api.markNotificationRead).toHaveBeenCalledWith('n2');
    expect(push).toHaveBeenCalledWith('/admin/support?conversation=conv-1');
    expect(useNotificationsStore.getState().unreadCount).toBe(1);
  });
});
