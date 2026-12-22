import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeEvent } from '../realtime/realtime.events.js';
import { SupportService } from './support.service.js';
import { hashSupportSessionToken } from './support-session.js';

const TOKEN = 'a'.repeat(43);

describe('SupportService', () => {
  const prisma = {
    $transaction: vi.fn(),
    get user() {
      return user;
    },
    supportConversation: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    supportMessage: {
      count: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
    },
  };
  const realtime = {
    toRoles: vi.fn(),
    toConversation: vi.fn(),
    toUser: vi.fn(),
  };
  const user = { findUnique: vi.fn() };
  const notifications = {
    notify: vi.fn(),
    notifyLatest: vi.fn(),
    markEntityRead: vi.fn(),
  };
  let service: SupportService;

  const createdAt = new Date('2026-12-22T10:00:00Z');
  const messageRow = (sender: 'CUSTOMER' | 'MANAGER', body = 'Привет') => ({
    id: 'msg-1',
    conversationId: 'conv-1',
    sender,
    body,
    createdAt,
    author: sender === 'MANAGER' ? { displayName: 'Айгуль' } : null,
  });
  const summaryRow = {
    id: 'conv-1',
    visitorName: 'Азамат',
    status: 'OPEN',
    lastMessageAt: createdAt,
    managerLastReadAt: null,
    createdAt,
    assignedManager: null,
    messages: [{ body: 'Привет', sender: 'CUSTOMER', createdAt }],
  };

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation((operations: Promise<unknown>[]) =>
      Promise.all(operations),
    );
    prisma.supportMessage.create.mockResolvedValue(messageRow('CUSTOMER'));
    prisma.supportMessage.findMany.mockResolvedValue([]);
    prisma.supportMessage.count.mockResolvedValue(0);
    prisma.supportConversation.update.mockResolvedValue({ id: 'conv-1' });
    prisma.supportConversation.findUniqueOrThrow.mockResolvedValue(summaryRow);
    notifications.notify.mockResolvedValue(undefined);
    notifications.notifyLatest.mockResolvedValue(undefined);
    notifications.markEntityRead.mockResolvedValue(undefined);
    service = new SupportService(
      prisma as unknown as PrismaService,
      realtime as unknown as RealtimeService,
      notifications as unknown as NotificationsService,
    );
  });

  it('starts a guest conversation, storing only the hash of the new session token', async () => {
    prisma.supportConversation.findFirst.mockResolvedValueOnce(null);
    prisma.supportConversation.create.mockResolvedValue({ id: 'conv-1' });
    prisma.supportConversation.findFirst.mockResolvedValueOnce({
      id: 'conv-1',
      status: 'OPEN',
      visitorName: 'Азамат',
      customerLastReadAt: createdAt,
      managerLastReadAt: null,
    });

    const result = await service.start({ token: null }, 'Азамат', 'Привет');

    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const { data } = prisma.supportConversation.create.mock.calls[0][0];
    expect(data.sessionTokenHash).toBe(hashSupportSessionToken(result.token!));
    expect(JSON.stringify(data)).not.toContain(result.token);
    expect(data).toMatchObject({ visitorName: 'Азамат', userId: null });
    expect(realtime.toRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      RealtimeEvent.SupportConversation,
      expect.objectContaining({ id: 'conv-1', unread: true }),
    );
    expect(notifications.notify).toHaveBeenCalledWith(
      'SUPPORT_CONVERSATION_CREATED',
      'conv-1',
      { visitorName: 'Азамат', preview: 'Привет' },
    );
  });

  it('starts a signed-in conversation under the account name, without a cookie token', async () => {
    prisma.supportConversation.findFirst.mockResolvedValueOnce(null);
    user.findUnique.mockResolvedValue({
      displayName: 'Руслан',
      username: 'ruslan',
    });
    prisma.supportConversation.create.mockResolvedValue({ id: 'conv-2' });
    prisma.supportConversation.findFirst.mockResolvedValueOnce(null);

    const result = await service.start(
      { token: TOKEN, userId: 'user-1' },
      undefined,
      'Привет',
    );

    expect(result.token).toBeNull();
    expect(
      prisma.supportConversation.create.mock.calls[0][0].data,
    ).toMatchObject({ visitorName: 'Руслан', userId: 'user-1' });
    // The account's conversation is looked up by the account, not the cookie.
    expect(prisma.supportConversation.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { userId: 'user-1' } }),
    );
  });

  it('uses the username when the account has no display name', async () => {
    prisma.supportConversation.findFirst.mockResolvedValue(null);
    user.findUnique.mockResolvedValue({ displayName: ' ', username: 'ruslan' });
    prisma.supportConversation.create.mockResolvedValue({ id: 'conv-2' });

    await service.start({ token: null, userId: 'user-1' }, undefined, 'Привет');

    expect(
      prisma.supportConversation.create.mock.calls[0][0].data.visitorName,
    ).toBe('ruslan');
  });

  it('requires a name from guests', async () => {
    prisma.supportConversation.findFirst.mockResolvedValue(null);
    await expect(
      service.start({ token: null }, undefined, 'Привет'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.supportConversation.create).not.toHaveBeenCalled();
  });

  it('refuses a second conversation for the same visitor', async () => {
    prisma.supportConversation.findFirst.mockResolvedValue({ id: 'conv-1' });
    await expect(
      service.start({ token: TOKEN }, 'Азамат', 'Ещё'),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.start({ token: null, userId: 'user-1' }, undefined, 'Ещё'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.supportConversation.create).not.toHaveBeenCalled();
  });

  it('shows a guest only a guest conversation of its own cookie', async () => {
    prisma.supportConversation.findFirst.mockResolvedValue(null);
    await expect(
      service.getVisitorConversation({ token: TOKEN }),
    ).resolves.toEqual({ conversation: null });
    expect(prisma.supportConversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          sessionTokenHash: hashSupportSessionToken(TOKEN),
          userId: null,
        },
      }),
    );
    await expect(
      service.getVisitorConversation({ token: null }),
    ).resolves.toEqual({ conversation: null });
  });

  it('shows a signed-in customer the account conversation, ignoring the cookie', async () => {
    prisma.supportConversation.findFirst.mockResolvedValue(null);
    await service.getVisitorConversation({ token: TOKEN, userId: 'user-1' });
    expect(prisma.supportConversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1' },
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it('rejects visitor actions without a conversation', async () => {
    prisma.supportConversation.findFirst.mockResolvedValue(null);
    await expect(
      service.sendCustomerMessage({ token: TOKEN }, 'x'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.visitorMessages({ token: null }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('delivers a customer message to the conversation and to agents', async () => {
    prisma.supportConversation.findFirst.mockResolvedValue({
      id: 'conv-1',
      status: 'OPEN',
      visitorName: 'Азамат',
      assignedManagerId: 'manager-1',
    });

    const message = await service.sendCustomerMessage(
      { token: TOKEN },
      'Привет',
    );

    expect(message).toMatchObject({ sender: 'CUSTOMER', authorName: null });
    expect(message).not.toHaveProperty('author');
    expect(realtime.toConversation).toHaveBeenCalledWith(
      'conv-1',
      RealtimeEvent.SupportMessage,
      { conversationId: 'conv-1', message },
    );
    expect(realtime.toRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      RealtimeEvent.SupportMessage,
      { conversationId: 'conv-1', message },
    );
    // Only the responsible manager is notified once assigned.
    expect(notifications.notifyLatest).toHaveBeenCalledWith(
      'SUPPORT_MESSAGE',
      'conv-1',
      { visitorName: 'Азамат', preview: 'Привет' },
      ['manager-1'],
    );
  });

  it('limits customer messages per conversation', async () => {
    prisma.supportConversation.findFirst.mockResolvedValue({
      id: 'conv-1',
      status: 'OPEN',
    });
    prisma.supportMessage.count.mockResolvedValue(20);

    const error = await service
      .sendCustomerMessage({ token: TOKEN }, 'spam')
      .catch((e) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect(prisma.supportMessage.create).not.toHaveBeenCalled();
  });

  it('reopens a closed conversation when the customer writes again', async () => {
    prisma.supportConversation.findFirst.mockResolvedValue({
      id: 'conv-1',
      status: 'CLOSED',
      visitorName: 'Азамат',
      assignedManagerId: null,
    });

    await service.sendCustomerMessage({ token: TOKEN }, 'Снова я');

    expect(prisma.supportConversation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'OPEN' }),
      }),
    );
    expect(realtime.toConversation).toHaveBeenCalledWith(
      'conv-1',
      RealtimeEvent.SupportConversation,
      { id: 'conv-1', status: 'OPEN' },
    );
    expect(notifications.notifyLatest.mock.calls[0][3]).toBeUndefined();
  });

  it('assigns an unassigned conversation to the first manager who replies', async () => {
    prisma.supportConversation.findUnique.mockResolvedValue({
      id: 'conv-1',
      status: 'OPEN',
      assignedManagerId: null,
    });
    prisma.supportMessage.create.mockResolvedValue(messageRow('MANAGER'));

    const message = await service.sendManagerMessage(
      'conv-1',
      'manager-1',
      'Здравствуйте',
    );

    expect(message.authorName).toBe('Айгуль');
    expect(prisma.supportConversation.updateMany).toHaveBeenCalledWith({
      where: { id: 'conv-1', assignedManagerId: null },
      data: { assignedManagerId: 'manager-1' },
    });
    expect(realtime.toRoles).toHaveBeenCalledWith(
      ['ADMIN', 'MANAGER'],
      RealtimeEvent.SupportConversation,
      expect.anything(),
    );
    expect(notifications.markEntityRead).toHaveBeenCalledWith(
      'manager-1',
      'conv-1',
    );
  });

  it('marks a conversation read for the customer and the manager’s notifications', async () => {
    prisma.supportConversation.findUnique.mockResolvedValue({
      id: 'conv-1',
      status: 'OPEN',
      assignedManagerId: null,
    });

    await service.markReadByManager('conv-1', 'manager-1');

    expect(realtime.toConversation).toHaveBeenCalledWith(
      'conv-1',
      RealtimeEvent.SupportRead,
      { conversationId: 'conv-1', managerLastReadAt: expect.any(Date) },
    );
    expect(notifications.markEntityRead).toHaveBeenCalledWith(
      'manager-1',
      'conv-1',
    );
  });

  it('lists conversations with unread flags and previews', async () => {
    prisma.supportConversation.findMany.mockResolvedValue([
      summaryRow,
      {
        ...summaryRow,
        id: 'conv-2',
        managerLastReadAt: new Date('2026-12-22T11:00:00Z'),
        messages: [{ body: 'x'.repeat(200), sender: 'CUSTOMER', createdAt }],
      },
    ]);

    const { items, nextCursor } = await service.listConversations('OPEN');

    expect(items[0]).toMatchObject({ id: 'conv-1', unread: true });
    expect(items[1]).toMatchObject({ id: 'conv-2', unread: false });
    expect(items[1].lastMessage?.body).toHaveLength(120);
    expect(nextCursor).toBeNull();
    expect(prisma.supportConversation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'OPEN' }, take: 31 }),
    );
  });

  it('returns messages oldest first with a flag for older history', async () => {
    prisma.supportConversation.findUnique.mockResolvedValue({ id: 'conv-1' });
    prisma.supportMessage.findMany.mockResolvedValue(
      Array.from({ length: 51 }, (_, index) => ({
        ...messageRow('CUSTOMER'),
        id: `m${50 - index}`,
      })),
    );

    const page = await service.staffMessages('conv-1');

    expect(page.hasMore).toBe(true);
    expect(page.messages).toHaveLength(50);
    expect(page.messages[0].id).toBe('m1');
    expect(page.messages[49].id).toBe('m50');
  });
});
