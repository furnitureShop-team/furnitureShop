import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotificationsStore } from '@/store/useNotificationsStore';
import type { StaffNotification } from '@/lib/notificationsApi';
import * as api from '@/lib/notificationsApi';

vi.mock('@/lib/notificationsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notificationsApi')>()),
  getNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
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

describe('notifications store', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useNotificationsStore.getState().reset();
  });

  it('loads the first page and the unread counter', async () => {
    vi.mocked(api.getNotifications).mockResolvedValue({
      items: [item('a', '2026-12-22T10:00:00Z')],
      nextCursor: 'a',
      unreadCount: 7,
    });
    await useNotificationsStore.getState().load();
    expect(useNotificationsStore.getState()).toMatchObject({
      unreadCount: 7,
      nextCursor: 'a',
    });
  });

  it('adds pushed notifications on top and counts them once', () => {
    const { receive } = useNotificationsStore.getState();
    receive(item('a', '2026-12-22T10:00:00Z'));
    receive(item('b', '2026-12-22T11:00:00Z'));
    receive(item('a', '2026-12-22T10:00:00Z')); // duplicate after reconnect
    const state = useNotificationsStore.getState();
    expect(state.items.map(({ id }) => id)).toEqual(['b', 'a']);
    expect(state.unreadCount).toBe(2);
  });

  it('moves a refreshed chat notification to the top without counting it again', () => {
    const { receive } = useNotificationsStore.getState();
    receive(item('chat', '2026-12-22T10:00:00Z'));
    receive(item('order', '2026-12-22T11:00:00Z'));
    receive(item('chat', '2026-12-22T12:00:00Z'));
    const state = useNotificationsStore.getState();
    expect(state.items.map(({ id }) => id)).toEqual(['chat', 'order']);
    expect(state.unreadCount).toBe(2);
  });

  it('applies reads from other tabs, also for items not loaded', () => {
    useNotificationsStore.setState({
      items: [item('a', '2026-12-22T10:00:00Z')],
      unreadCount: 3,
    });
    useNotificationsStore.getState().applyRead({ ids: ['a', 'not-loaded'] });
    expect(useNotificationsStore.getState().unreadCount).toBe(1);
    expect(useNotificationsStore.getState().items[0].readAt).not.toBeNull();

    useNotificationsStore.getState().applyRead({ all: true });
    expect(useNotificationsStore.getState().unreadCount).toBe(0);
  });

  it('marks read optimistically and reloads the true state on failure', async () => {
    useNotificationsStore.setState({
      items: [item('a', '2026-12-22T10:00:00Z')],
      unreadCount: 1,
    });
    vi.mocked(api.markNotificationRead).mockRejectedValue(new Error('offline'));
    vi.mocked(api.getNotifications).mockResolvedValue({
      items: [item('a', '2026-12-22T10:00:00Z')],
      nextCursor: null,
      unreadCount: 1,
    });

    const pending = useNotificationsStore.getState().markRead('a');
    expect(useNotificationsStore.getState().unreadCount).toBe(0);
    await pending;
    await vi.waitFor(() =>
      expect(useNotificationsStore.getState().unreadCount).toBe(1),
    );
  });

  it('ignores a response of a load that was reset (logout)', async () => {
    let resolve!: (value: api.NotificationPage) => void;
    vi.mocked(api.getNotifications).mockReturnValue(
      new Promise((done) => (resolve = done)),
    );
    const pending = useNotificationsStore.getState().load();
    useNotificationsStore.getState().reset();
    resolve({
      items: [item('a', '2026-12-22T10:00:00Z')],
      nextCursor: null,
      unreadCount: 1,
    });
    await pending;
    expect(useNotificationsStore.getState().items).toEqual([]);
  });
});
