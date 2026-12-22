import { Injectable, Logger } from '@nestjs/common';
import {
  NotificationType,
  Prisma,
  Role,
  type Notification,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { RealtimeEvent } from '../realtime/realtime.events.js';

/** Who is told about new orders and support requests. */
export const NOTIFIED_ROLES: readonly Role[] = [Role.ADMIN, Role.MANAGER];

const DEFAULT_PAGE_SIZE = 20;

/**
 * unread: the "New" list, newest first. read: the history, most recently
 * read first, so an item just read lands on top of the loaded page.
 */
export type NotificationStatus = 'unread' | 'read';

export interface ListNotificationsOptions {
  status?: NotificationStatus;
  cursor?: string;
  limit?: number;
}

export type NotificationView = Pick<
  Notification,
  'id' | 'type' | 'entityId' | 'data' | 'readAt' | 'createdAt'
>;

const notificationSelect = {
  id: true,
  type: true,
  entityId: true,
  data: true,
  readAt: true,
  createdAt: true,
} as const;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  async list(
    userId: string,
    {
      status,
      cursor,
      limit = DEFAULT_PAGE_SIZE,
    }: ListNotificationsOptions = {},
  ) {
    const where: Prisma.NotificationWhereInput = { userId };
    if (status === 'unread') where.readAt = null;
    if (status === 'read') where.readAt = { not: null };
    const orderBy: Prisma.NotificationOrderByWithRelationInput[] =
      status === 'read'
        ? [{ readAt: 'desc' }, { id: 'desc' }]
        : [{ createdAt: 'desc' }, { id: 'desc' }];

    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy,
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: notificationSelect,
      }),
      this.unreadCount(userId),
    ]);

    const items = rows.slice(0, limit);
    return {
      items,
      nextCursor: rows.length > limit ? items[items.length - 1].id : null,
      unreadCount,
    };
  }

  unreadCount(userId: string) {
    return this.prisma.notification.count({
      where: { userId, readAt: null },
    });
  }

  async markRead(userId: string, id: string) {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    // Other open tabs of the same user update their counter.
    if (count > 0) {
      this.realtime.toUser(userId, RealtimeEvent.NotificationRead, {
        ids: [id],
      });
    }
  }

  async markAllRead(userId: string) {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (count > 0) {
      this.realtime.toUser(userId, RealtimeEvent.NotificationRead, {
        all: true,
      });
    }
  }

  /** Marks the user's notifications about one order or conversation read. */
  async markEntityRead(userId: string, entityId: string) {
    const unread = await this.prisma.notification.findMany({
      where: { userId, entityId, readAt: null },
      select: { id: true },
    });
    if (unread.length === 0) return;
    const ids = unread.map(({ id }) => id);
    await this.prisma.notification.updateMany({
      where: { id: { in: ids }, readAt: null },
      data: { readAt: new Date() },
    });
    this.realtime.toUser(userId, RealtimeEvent.NotificationRead, { ids });
  }

  /** Deletes one notification from the user's history (read ones only). */
  async remove(userId: string, id: string) {
    const { count } = await this.prisma.notification.deleteMany({
      where: { id, userId, readAt: { not: null } },
    });
    if (count > 0) {
      this.realtime.toUser(userId, RealtimeEvent.NotificationDeleted, {
        ids: [id],
      });
    }
  }

  /** Clears the user's history; unread notifications stay. */
  async clearRead(userId: string) {
    const { count } = await this.prisma.notification.deleteMany({
      where: { userId, readAt: { not: null } },
    });
    if (count > 0) {
      this.realtime.toUser(userId, RealtimeEvent.NotificationDeleted, {
        read: true,
      });
    }
    return { count };
  }

  /**
   * One notification per recipient. Never throws: a notification must not
   * fail the order or message that caused it.
   */
  async notify(
    type: NotificationType,
    entityId: string,
    data: Prisma.InputJsonObject,
    recipientIds?: readonly string[],
  ): Promise<void> {
    try {
      const userIds = recipientIds ?? (await this.recipients());
      if (userIds.length === 0) return;

      const created = await this.prisma.notification.createManyAndReturn({
        data: userIds.map((userId) => ({ userId, type, entityId, data })),
        select: { ...notificationSelect, userId: true },
      });
      this.publish(created);
    } catch (error) {
      this.logFailure(type, error);
    }
  }

  /**
   * Chat messages: each recipient keeps at most one unread notification per
   * conversation, refreshed with the latest message, so a talkative customer
   * does not flood the list.
   */
  async notifyLatest(
    type: NotificationType,
    entityId: string,
    data: Prisma.InputJsonObject,
    recipientIds?: readonly string[],
  ): Promise<void> {
    try {
      const userIds = recipientIds ?? (await this.recipients());
      if (userIds.length === 0) return;

      const now = new Date();
      const rows = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.notification.findMany({
          where: { type, entityId, readAt: null, userId: { in: [...userIds] } },
          select: { id: true, userId: true },
        });
        const refreshed = new Set(existing.map(({ userId }) => userId));

        if (existing.length > 0) {
          await tx.notification.updateMany({
            where: { id: { in: existing.map(({ id }) => id) } },
            data: { data, createdAt: now },
          });
        }
        const created = await tx.notification.createManyAndReturn({
          data: userIds
            .filter((userId) => !refreshed.has(userId))
            .map((userId) => ({ userId, type, entityId, data })),
          select: { id: true },
        });

        return tx.notification.findMany({
          where: {
            id: { in: [...existing, ...created].map(({ id }) => id) },
          },
          select: { ...notificationSelect, userId: true },
        });
      });
      this.publish(rows);
    } catch (error) {
      this.logFailure(type, error);
    }
  }

  private async recipients(): Promise<string[]> {
    const users = await this.prisma.user.findMany({
      where: { role: { in: [...NOTIFIED_ROLES] } },
      select: { id: true },
    });
    return users.map(({ id }) => id);
  }

  private publish(rows: (NotificationView & { userId: string })[]) {
    for (const { userId, ...notification } of rows) {
      this.realtime.toUser(userId, RealtimeEvent.NotificationNew, notification);
    }
  }

  private logFailure(type: NotificationType, error: unknown) {
    this.logger.error(
      `Failed to create ${type} notification: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}
