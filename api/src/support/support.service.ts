import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  NotificationType,
  Prisma,
  Role,
  SupportConversationStatus,
  SupportMessageSender,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { RealtimeEvent } from '../realtime/realtime.events.js';
import {
  createSupportSessionToken,
  hashSupportSessionToken,
} from './support-session.js';

/** Staff who read and answer support conversations. */
export const SUPPORT_AGENT_ROLES: readonly Role[] = [Role.ADMIN, Role.MANAGER];

export const MESSAGES_PAGE_SIZE = 50;
export const CONVERSATIONS_PAGE_SIZE = 30;
/** Customer messages per conversation per minute (also limited per IP). */
export const CUSTOMER_MESSAGES_PER_MINUTE = 20;
const PREVIEW_LENGTH = 120;

const messageSelect = {
  id: true,
  conversationId: true,
  sender: true,
  body: true,
  createdAt: true,
  author: { select: { displayName: true } },
} satisfies Prisma.SupportMessageSelect;

type MessageRow = Prisma.SupportMessageGetPayload<{
  select: typeof messageSelect;
}>;

export type SupportMessageView = {
  id: string;
  conversationId: string;
  sender: SupportMessageSender;
  authorName: string | null;
  body: string;
  createdAt: Date;
};

const conversationSummarySelect = {
  id: true,
  visitorName: true,
  status: true,
  lastMessageAt: true,
  managerLastReadAt: true,
  createdAt: true,
  assignedManager: { select: { id: true, displayName: true, username: true } },
  messages: {
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 1,
    select: { body: true, sender: true, createdAt: true },
  },
} satisfies Prisma.SupportConversationSelect;

type ConversationRow = Prisma.SupportConversationGetPayload<{
  select: typeof conversationSummarySelect;
}>;

function toMessageView({ author, ...message }: MessageRow): SupportMessageView {
  return { ...message, authorName: author?.displayName ?? null };
}

function preview(body: string) {
  return body.length > PREVIEW_LENGTH
    ? `${body.slice(0, PREVIEW_LENGTH - 1)}…`
    : body;
}

function toConversationSummary(row: ConversationRow) {
  const [lastMessage] = row.messages;
  return {
    id: row.id,
    visitorName: row.visitorName,
    status: row.status,
    createdAt: row.createdAt,
    lastMessageAt: row.lastMessageAt,
    assignedManager: row.assignedManager
      ? {
          id: row.assignedManager.id,
          name: row.assignedManager.displayName ?? row.assignedManager.username,
        }
      : null,
    lastMessage: lastMessage
      ? { ...lastMessage, body: preview(lastMessage.body) }
      : null,
    // Waiting for a manager: the last word is the customer's and nobody has
    // read the conversation since.
    unread:
      lastMessage?.sender === SupportMessageSender.CUSTOMER &&
      (!row.managerLastReadAt || row.managerLastReadAt < lastMessage.createdAt),
  };
}

export type SupportConversationSummary = ReturnType<
  typeof toConversationSummary
>;

/** Who is asking: the guest session cookie and, when signed in, the user. */
export interface SupportVisitor {
  token: string | null;
  userId?: string | null;
}

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- visitor side (identified by the session cookie) ----------

  /**
   * The visitor's own conversation. Signed in: the account's latest one,
   * on any device. A guest: the one of the browser's session cookie, never
   * one that belongs to an account (that stays private after sign-out).
   */
  findForVisitor({ token, userId }: SupportVisitor) {
    const select = {
      id: true,
      status: true,
      visitorName: true,
      assignedManagerId: true,
      customerLastReadAt: true,
      managerLastReadAt: true,
    } as const;

    if (userId) {
      return this.prisma.supportConversation.findFirst({
        where: { userId },
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
        select,
      });
    }
    if (!token) return Promise.resolve(null);
    return this.prisma.supportConversation.findFirst({
      where: { sessionTokenHash: hashSupportSessionToken(token), userId: null },
      select,
    });
  }

  async getVisitorConversation(visitor: SupportVisitor) {
    const conversation = await this.findForVisitor(visitor);
    if (!conversation) return { conversation: null };

    const [messages, unreadCount] = await Promise.all([
      this.messages(conversation.id),
      this.prisma.supportMessage.count({
        where: {
          conversationId: conversation.id,
          sender: SupportMessageSender.MANAGER,
          ...(conversation.customerLastReadAt
            ? { createdAt: { gt: conversation.customerLastReadAt } }
            : {}),
        },
      }),
    ]);

    return {
      conversation: {
        id: conversation.id,
        visitorName: conversation.visitorName,
        status: conversation.status,
        managerLastReadAt: conversation.managerLastReadAt,
        unreadCount,
        ...messages,
      },
    };
  }

  /**
   * Starts a conversation. A guest gets a new session token for the cookie;
   * a signed-in customer writes under the account's name and needs none.
   */
  async start(visitor: SupportVisitor, name: string | undefined, body: string) {
    if (await this.findForVisitor(visitor)) {
      throw new ConflictException('A support conversation already exists');
    }

    let visitorName = name;
    if (visitor.userId) {
      const user = await this.prisma.user.findUnique({
        where: { id: visitor.userId },
        select: { displayName: true, username: true },
      });
      visitorName = user?.displayName?.trim() || user?.username || name;
    }
    if (!visitorName) throw new BadRequestException('name is required');

    // Account conversations get a token too (the column is unique and
    // required), but it is never handed out.
    const token = createSupportSessionToken();
    const now = new Date();
    const conversation = await this.prisma.supportConversation.create({
      data: {
        sessionTokenHash: hashSupportSessionToken(token),
        visitorName,
        userId: visitor.userId ?? null,
        lastMessageAt: now,
        customerLastReadAt: now,
        messages: {
          create: {
            sender: SupportMessageSender.CUSTOMER,
            body,
            createdAt: now,
          },
        },
      },
      select: { id: true },
    });

    const summary = await this.summary(conversation.id);
    this.realtime.toRoles(
      SUPPORT_AGENT_ROLES,
      RealtimeEvent.SupportConversation,
      summary,
    );
    void this.notifications.notify(
      NotificationType.SUPPORT_CONVERSATION_CREATED,
      conversation.id,
      { visitorName, preview: preview(body) },
    );

    return {
      token: visitor.userId ? null : token,
      ...(await this.getVisitorConversation(
        visitor.userId ? visitor : { token },
      )),
    };
  }

  async sendCustomerMessage(visitor: SupportVisitor, body: string) {
    const conversation = await this.findForVisitor(visitor);
    if (!conversation) throw new NotFoundException('Conversation not found');

    const recent = await this.prisma.supportMessage.count({
      where: {
        conversationId: conversation.id,
        sender: SupportMessageSender.CUSTOMER,
        createdAt: { gt: new Date(Date.now() - 60_000) },
      },
    });
    if (recent >= CUSTOMER_MESSAGES_PER_MINUTE) {
      throw new HttpException(
        'Too many messages, please wait a moment',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const reopened = conversation.status === SupportConversationStatus.CLOSED;
    const message = await this.addMessage(conversation.id, {
      sender: SupportMessageSender.CUSTOMER,
      body,
      reopen: reopened,
      customerRead: true,
    });

    if (reopened) {
      this.realtime.toConversation(
        conversation.id,
        RealtimeEvent.SupportConversation,
        { id: conversation.id, status: SupportConversationStatus.OPEN },
      );
      this.realtime.toRoles(
        SUPPORT_AGENT_ROLES,
        RealtimeEvent.SupportConversation,
        await this.summary(conversation.id),
      );
    }

    void this.notifications.notifyLatest(
      NotificationType.SUPPORT_MESSAGE,
      conversation.id,
      { visitorName: conversation.visitorName, preview: preview(body) },
      conversation.assignedManagerId
        ? [conversation.assignedManagerId]
        : undefined,
    );

    return message;
  }

  async visitorMessages(visitor: SupportVisitor, before?: string) {
    const conversation = await this.findForVisitor(visitor);
    if (!conversation) throw new NotFoundException('Conversation not found');
    return this.messages(conversation.id, before);
  }

  async markReadByCustomer(visitor: SupportVisitor) {
    const conversation = await this.findForVisitor(visitor);
    if (!conversation) throw new NotFoundException('Conversation not found');
    await this.prisma.supportConversation.update({
      where: { id: conversation.id },
      data: { customerLastReadAt: new Date() },
    });
  }

  // ---------- staff side ----------

  async listConversations(status?: SupportConversationStatus, cursor?: string) {
    const rows = await this.prisma.supportConversation.findMany({
      where: status ? { status } : {},
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
      take: CONVERSATIONS_PAGE_SIZE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: conversationSummarySelect,
    });
    const items = rows
      .slice(0, CONVERSATIONS_PAGE_SIZE)
      .map(toConversationSummary);
    return {
      items,
      nextCursor:
        rows.length > CONVERSATIONS_PAGE_SIZE
          ? items[items.length - 1].id
          : null,
    };
  }

  async conversationForStaff(id: string) {
    await this.assertExists(id);
    return this.summary(id);
  }

  async staffMessages(id: string, before?: string) {
    await this.assertExists(id);
    return this.messages(id, before);
  }

  async sendManagerMessage(id: string, managerId: string, body: string) {
    const conversation = await this.assertExists(id);

    const message = await this.addMessage(id, {
      sender: SupportMessageSender.MANAGER,
      authorId: managerId,
      body,
      reopen: conversation.status === SupportConversationStatus.CLOSED,
      managerRead: true,
    });

    // The first reply makes the author responsible (atomic: concurrent first
    // replies cannot both take the conversation).
    await this.prisma.supportConversation.updateMany({
      where: { id, assignedManagerId: null },
      data: { assignedManagerId: managerId },
    });
    if (
      !conversation.assignedManagerId ||
      conversation.status === SupportConversationStatus.CLOSED
    ) {
      await this.broadcastConversation(id);
    }
    void this.notifications.markEntityRead(managerId, id);

    return message;
  }

  async markReadByManager(id: string, managerId: string) {
    await this.assertExists(id);
    const now = new Date();
    await this.prisma.supportConversation.update({
      where: { id },
      data: { managerLastReadAt: now },
    });
    this.realtime.toConversation(id, RealtimeEvent.SupportRead, {
      conversationId: id,
      managerLastReadAt: now,
    });
    await this.broadcastConversation(id);
    await this.notifications.markEntityRead(managerId, id);
  }

  async updateConversation(
    id: string,
    managerId: string,
    update: { status?: SupportConversationStatus; assignedToMe?: true },
  ) {
    await this.assertExists(id);
    await this.prisma.supportConversation.update({
      where: { id },
      data: {
        ...(update.status ? { status: update.status } : {}),
        ...(update.assignedToMe ? { assignedManagerId: managerId } : {}),
      },
    });
    if (update.status) {
      this.realtime.toConversation(id, RealtimeEvent.SupportConversation, {
        id,
        status: update.status,
      });
    }
    return this.broadcastConversation(id);
  }

  // ---------- shared ----------

  private async addMessage(
    conversationId: string,
    options: {
      sender: SupportMessageSender;
      body: string;
      authorId?: string;
      reopen: boolean;
      customerRead?: boolean;
      managerRead?: boolean;
    },
  ) {
    const now = new Date();
    const [row] = await this.prisma.$transaction([
      this.prisma.supportMessage.create({
        data: {
          conversationId,
          sender: options.sender,
          authorId: options.authorId,
          body: options.body,
          createdAt: now,
        },
        select: messageSelect,
      }),
      this.prisma.supportConversation.update({
        where: { id: conversationId },
        data: {
          lastMessageAt: now,
          ...(options.reopen ? { status: SupportConversationStatus.OPEN } : {}),
          ...(options.customerRead ? { customerLastReadAt: now } : {}),
          ...(options.managerRead ? { managerLastReadAt: now } : {}),
        },
        select: { id: true },
      }),
    ]);

    const message = toMessageView(row);
    const event = { conversationId, message };
    this.realtime.toConversation(
      conversationId,
      RealtimeEvent.SupportMessage,
      event,
    );
    this.realtime.toRoles(
      SUPPORT_AGENT_ROLES,
      RealtimeEvent.SupportMessage,
      event,
    );
    return message;
  }

  /** Newest page in chronological order; `before` pages back in history. */
  private async messages(conversationId: string, before?: string) {
    const rows = await this.prisma.supportMessage.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MESSAGES_PAGE_SIZE + 1,
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      select: messageSelect,
    });
    return {
      messages: rows.slice(0, MESSAGES_PAGE_SIZE).reverse().map(toMessageView),
      hasMore: rows.length > MESSAGES_PAGE_SIZE,
    };
  }

  private async summary(id: string) {
    const row = await this.prisma.supportConversation.findUniqueOrThrow({
      where: { id },
      select: conversationSummarySelect,
    });
    return toConversationSummary(row);
  }

  private async broadcastConversation(id: string) {
    const summary = await this.summary(id);
    this.realtime.toRoles(
      SUPPORT_AGENT_ROLES,
      RealtimeEvent.SupportConversation,
      summary,
    );
    return summary;
  }

  private async assertExists(id: string) {
    const conversation = await this.prisma.supportConversation.findUnique({
      where: { id },
      select: { id: true, status: true, assignedManagerId: true },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    return conversation;
  }
}
