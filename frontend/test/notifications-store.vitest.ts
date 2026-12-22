import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotificationsStore } from '@/store/useNotificationsStore';
import type { StaffNotification } from '@/lib/notificationsApi';
import * as api from '@/lib/notificationsApi';

vi.mock('@/lib/notificationsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notificationsApi')>()),
  getNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  deleteNotification: vi.fn(),
  clearNotificationHistory: vi.fn(),
}));

const item = (
  id: string,
  createdAt: string,
  readAt: string | null = null,
): StaffNotification => ({
  id,
  type: 'ORDER_CREATED',
  entityId: `order-${id}`,
  data: {},
  readAt,
  createdAt,
});

const page = (items: StaffNotification[], unreadCount = 0) => ({
  items,
  nextCursor: null,
  unreadCount,
});

const store = () => useNotificationsStore.getState();
const ids = (items: StaffNotification[]) => items.map(({ id }) => id);

describe('notifications store', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    store().reset();
  });

  it('loads the new tab and the unread counter', async () => {
    vi.mocked(api.getNotifications).mockResolvedValue({
      items: [item('a', '2026-12-22T10:00:00Z')],
      nextCursor: 'a',
      unreadCount: 7,
    });
    await store().load();
    expect(api.getNotifications).toHaveBeenCalledWith('unread');
    expect(store().unreadCount).toBe(7);
    expect(store().unread).toMatchObject({ nextCursor: 'a', isLoaded: true });
    // The history is loaded only when its tab is opened.
    expect(store().history.isLoaded).toBe(false);
  });

  it('loads the history once, when its tab is opened', async () => {
    vi.mocked(api.getNotifications).mockResolvedValue(
      page([item('old', '2026-12-20T10:00:00Z', '2026-12-21T10:00:00Z')]),
    );
    await store().openHistory();
    await store().openHistory();
    expect(api.getNotifications).toHaveBeenCalledTimes(1);
    expect(api.getNotifications).toHaveBeenCalledWith('read');
    expect(ids(store().history.items)).toEqual(['old']);
  });

  it('adds pushed notifications on top and counts them once', () => {
    store().receive(item('a', '2026-12-22T10:00:00Z'));
    store().receive(item('b', '2026-12-22T11:00:00Z'));
    store().receive(item('a', '2026-12-22T10:00:00Z')); // after reconnect
    expect(ids(store().unread.items)).toEqual(['b', 'a']);
    expect(store().unreadCount).toBe(2);
  });

  it('moves a refreshed chat notification to the top without counting it again', () => {
    store().receive(item('chat', '2026-12-22T10:00:00Z'));
    store().receive(item('order', '2026-12-22T11:00:00Z'));
    store().receive(item('chat', '2026-12-22T12:00:00Z'));
    expect(ids(store().unread.items)).toEqual(['chat', 'order']);
    expect(store().unreadCount).toBe(2);
  });

  it('moves read notifications from the new tab to the top of the history', async () => {
    vi.mocked(api.getNotifications).mockResolvedValue(
      page([item('old', '2026-12-20T10:00:00Z', '2026-12-21T10:00:00Z')]),
    );
    await store().openHistory();
    useNotificationsStore.setState({
      unread: {
        ...store().unread,
        items: [item('a', '2026-12-22T10:00:00Z')],
      },
      unreadCount: 3,
    });

    store().applyRead({ ids: ['a', 'not-loaded'] });

    expect(store().unread.items).toEqual([]);
    expect(store().unreadCount).toBe(1);
    expect(ids(store().history.items)).toEqual(['a', 'old']);
    expect(store().history.items[0].readAt).not.toBeNull();

    store().applyRead({ all: true });
    expect(store().unreadCount).toBe(0);
  });

  it('marks read optimistically and reloads the true state on failure', async () => {
    useNotificationsStore.setState({
      unread: {
        ...store().unread,
        items: [item('a', '2026-12-22T10:00:00Z')],
      },
      unreadCount: 1,
    });
    vi.mocked(api.markNotificationRead).mockRejectedValue(new Error('offline'));
    vi.mocked(api.getNotifications).mockResolvedValue(
      page([item('a', '2026-12-22T10:00:00Z')], 1),
    );

    const pending = store().markRead('a');
    expect(store().unreadCount).toBe(0);
    await pending;
    await vi.waitFor(() => expect(store().unreadCount).toBe(1));
    expect(ids(store().unread.items)).toEqual(['a']);
  });

  it('deletes one notification from the history', async () => {
    vi.mocked(api.getNotifications).mockResolvedValue(
      page([
        item('x', '2026-12-20T10:00:00Z', '2026-12-21T10:00:00Z'),
        item('y', '2026-12-19T10:00:00Z', '2026-12-20T10:00:00Z'),
      ]),
    );
    await store().openHistory();
    vi.mocked(api.deleteNotification).mockResolvedValue(undefined);

    await store().deleteFromHistory('x');

    expect(api.deleteNotification).toHaveBeenCalledWith('x');
    expect(ids(store().history.items)).toEqual(['y']);
  });

  it('clears the history and keeps the new tab', async () => {
    vi.mocked(api.getNotifications).mockResolvedValue(
      page([item('x', '2026-12-20T10:00:00Z', '2026-12-21T10:00:00Z')]),
    );
    await store().openHistory();
    store().receive(item('fresh', '2026-12-22T10:00:00Z'));
    vi.mocked(api.clearNotificationHistory).mockResolvedValue(undefined);

    await store().clearHistory();

    expect(store().history.items).toEqual([]);
    expect(ids(store().unread.items)).toEqual(['fresh']);
    expect(store().unreadCount).toBe(1);
  });

  it('applies a history cleared in another tab', async () => {
    vi.mocked(api.getNotifications).mockResolvedValue(
      page([item('x', '2026-12-20T10:00:00Z', '2026-12-21T10:00:00Z')]),
    );
    await store().openHistory();
    store().applyDeleted({ read: true });
    expect(store().history.items).toEqual([]);
  });

  it('ignores a response of a load that was reset (logout)', async () => {
    let resolve!: (value: api.NotificationPage) => void;
    vi.mocked(api.getNotifications).mockReturnValue(
      new Promise((done) => (resolve = done)),
    );
    const pending = store().load();
    store().reset();
    resolve(page([item('a', '2026-12-22T10:00:00Z')], 1));
    await pending;
    expect(store().unread.items).toEqual([]);
    expect(store().unreadCount).toBe(0);
  });

  it('counts a read once when the server confirms it to the same tab', async () => {
    useNotificationsStore.setState({
      unread: {
        ...store().unread,
        items: [
          item('a', '2026-12-22T10:00:00Z'),
          item('b', '2026-12-22T09:00:00Z'),
          item('c', '2026-12-22T08:00:00Z'),
        ],
      },
      unreadCount: 3,
    });
    vi.mocked(api.markNotificationRead).mockResolvedValue(undefined);

    await store().markRead('a');
    // notification:read is broadcast to every tab of the user, this one too.
    store().applyRead({ ids: ['a'] });

    expect(store().unreadCount).toBe(2);
    expect(ids(store().unread.items)).toEqual(['b', 'c']);
  });

  it('still counts reads from another tab of items not loaded here', () => {
    useNotificationsStore.setState({ unreadCount: 5 });
    store().applyRead({ ids: ['elsewhere'] });
    expect(store().unreadCount).toBe(4);
    store().applyRead({ ids: ['elsewhere'] }); // repeated confirmation
    expect(store().unreadCount).toBe(4);
  });
});
