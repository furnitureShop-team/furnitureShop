import { NotificationType, Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import { RealtimeEvent } from '../realtime/realtime.events.js';
import { NotificationsService } from './notifications.service.js';

describe('NotificationsService', () => {
  const prisma = {
    $transaction: vi.fn(),
    user: { findMany: vi.fn() },
    notification: {
      findMany: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
      createManyAndReturn: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  const realtime = { toUser: vi.fn() };
  let service: NotificationsService;

  const row = (id: string, userId: string) => ({
    id,
    userId,
    type: NotificationType.ORDER_CREATED,
    entityId: 'order-1',
    data: {},
    readAt: null,
    createdAt: new Date('2026-12-22T10:00:00Z'),
  });

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation((work) => work(prisma));
    service = new NotificationsService(
      prisma as unknown as PrismaService,
      realtime as unknown as RealtimeService,
    );
  });

  it('creates one notification per admin and manager and pushes each to its owner', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'a' }, { id: 'm' }]);
    prisma.notification.createManyAndReturn.mockResolvedValue([
      row('n1', 'a'),
      row('n2', 'm'),
    ]);

    await service.notify(NotificationType.ORDER_CREATED, 'order-1', {
      customerName: 'Айбек',
    });

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { role: { in: [Role.ADMIN, Role.MANAGER] } },
      select: { id: true },
    });
    expect(prisma.notification.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({ userId: 'a', entityId: 'order-1' }),
          expect.objectContaining({ userId: 'm', entityId: 'order-1' }),
        ],
      }),
    );
    expect(realtime.toUser).toHaveBeenCalledWith(
      'a',
      RealtimeEvent.NotificationNew,
      expect.objectContaining({ id: 'n1' }),
    );
    // The recipient id is not part of the pushed payload.
    expect(realtime.toUser.mock.calls[0][2]).not.toHaveProperty('userId');
    expect(realtime.toUser).toHaveBeenCalledTimes(2);
  });

  it('never throws when storing a notification fails', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'a' }]);
    prisma.notification.createManyAndReturn.mockRejectedValue(new Error('db'));

    await expect(
      service.notify(NotificationType.ORDER_CREATED, 'order-1', {}),
    ).resolves.toBeUndefined();
    expect(realtime.toUser).not.toHaveBeenCalled();
  });

  it('refreshes an unread chat notification instead of adding another one', async () => {
    prisma.notification.findMany
      .mockResolvedValueOnce([{ id: 'old', userId: 'a' }])
      .mockResolvedValueOnce([row('old', 'a'), row('new', 'm')]);
    prisma.notification.createManyAndReturn.mockResolvedValue([{ id: 'new' }]);

    await service.notifyLatest(
      NotificationType.SUPPORT_MESSAGE,
      'conversation-1',
      { preview: 'Здравствуйте' },
      ['a', 'm'],
    );

    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['old'] } },
      data: { data: { preview: 'Здравствуйте' }, createdAt: expect.any(Date) },
    });
    expect(prisma.notification.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ userId: 'm' })],
      }),
    );
    expect(realtime.toUser).toHaveBeenCalledTimes(2);
  });

  it('lists the caller’s notifications with a cursor and the unread count', async () => {
    prisma.notification.findMany.mockResolvedValue([
      row('n3', 'a'),
      row('n2', 'a'),
      row('n1', 'a'),
    ]);
    prisma.notification.count.mockResolvedValue(2);

    const page = await service.list('a', { limit: 2 });

    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'a' }, take: 3 }),
    );
    expect(page.items.map(({ id }) => id)).toEqual(['n3', 'n2']);
    expect(page.nextCursor).toBe('n2');
    expect(page.unreadCount).toBe(2);
  });

  it('marks only the caller’s own notification read and syncs other tabs', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 1 });

    await service.markRead('a', 'n1');

    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'n1', userId: 'a', readAt: null },
      data: { readAt: expect.any(Date) },
    });
    expect(realtime.toUser).toHaveBeenCalledWith(
      'a',
      RealtimeEvent.NotificationRead,
      { ids: ['n1'] },
    );
  });

  it('does not broadcast when nothing changed', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 0 });
    await service.markRead('a', 'someone-elses');
    await service.markAllRead('a');
    expect(realtime.toUser).not.toHaveBeenCalled();
  });

  it('lists the new and the history tabs separately', async () => {
    prisma.notification.findMany.mockResolvedValue([]);
    prisma.notification.count.mockResolvedValue(0);

    await service.list('a', { status: 'unread' });
    expect(prisma.notification.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { userId: 'a', readAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );

    await service.list('a', { status: 'read', cursor: 'n1' });
    expect(prisma.notification.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { userId: 'a', readAt: { not: null } },
        orderBy: [{ readAt: 'desc' }, { id: 'desc' }],
        cursor: { id: 'n1' },
        skip: 1,
      }),
    );
  });

  it('deletes only the caller’s read notification and syncs other tabs', async () => {
    prisma.notification.deleteMany.mockResolvedValue({ count: 1 });

    await service.remove('a', 'n1');

    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { id: 'n1', userId: 'a', readAt: { not: null } },
    });
    expect(realtime.toUser).toHaveBeenCalledWith(
      'a',
      RealtimeEvent.NotificationDeleted,
      { ids: ['n1'] },
    );
  });

  it('clears the history but keeps unread notifications', async () => {
    prisma.notification.deleteMany.mockResolvedValue({ count: 4 });

    await expect(service.clearRead('a')).resolves.toEqual({ count: 4 });

    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'a', readAt: { not: null } },
    });
    expect(realtime.toUser).toHaveBeenCalledWith(
      'a',
      RealtimeEvent.NotificationDeleted,
      { read: true },
    );
  });

  it('does not broadcast a delete that removed nothing', async () => {
    prisma.notification.deleteMany.mockResolvedValue({ count: 0 });
    await service.remove('a', 'unread-or-foreign');
    await service.clearRead('a');
    expect(realtime.toUser).not.toHaveBeenCalled();
  });
});
