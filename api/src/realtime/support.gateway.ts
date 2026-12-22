import { Logger } from '@nestjs/common';
import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import type { Namespace, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service.js';
import { resolveAccessTokenUser } from './access-token.js';
import {
  hashSupportSessionToken,
  readSupportSessionToken,
} from '../support/support-session.js';
import { RealtimeService } from './realtime.service.js';
import { SUPPORT_NAMESPACE, conversationRoom } from './realtime.events.js';

/** A visitor with several tabs; more is a leak or abuse. */
export const MAX_SOCKETS_PER_CONVERSATION = 5;

type SupportSocket = Socket & {
  data: {
    conversationId?: string;
    counted?: boolean;
    /** Signed-in sockets: when the access token expires (ms). */
    expiresAt?: number;
    expiry?: ReturnType<typeof setTimeout>;
  };
};

/**
 * Storefront visitors. The handshake is accepted only for an existing
 * conversation: a signed-in customer's (access token in `auth.token`) or a
 * guest's (httpOnly support session cookie), so anonymous page views never
 * hold a socket open.
 */
@WebSocketGateway({ namespace: SUPPORT_NAMESPACE })
export class SupportGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(SupportGateway.name);
  private readonly socketsPerConversation = new Map<string, number>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(namespace: Namespace) {
    this.realtime.attachSupport(namespace);
    namespace.use((socket, next) => {
      void this.authenticate(socket as SupportSocket).then(
        () => next(),
        (error: unknown) =>
          next(error instanceof Error ? error : new Error('unavailable')),
      );
    });
  }

  private async authenticate(socket: SupportSocket) {
    const accessToken: unknown = socket.handshake.auth?.token;
    const sessionToken = readSupportSessionToken(
      socket.handshake.headers.cookie,
    );

    let conversation;
    try {
      if (accessToken !== undefined) {
        const user = await resolveAccessTokenUser(
          this.jwtService,
          this.prisma,
          accessToken,
        );
        // The storefront refreshes the token and reconnects.
        if (!user) throw new Error('unauthorized');
        socket.data.expiresAt = user.expiresAt;
        conversation = await this.prisma.supportConversation.findFirst({
          where: { userId: user.id },
          orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
          select: { id: true },
        });
      } else if (sessionToken) {
        conversation = await this.prisma.supportConversation.findFirst({
          where: {
            sessionTokenHash: hashSupportSessionToken(sessionToken),
            userId: null,
          },
          select: { id: true },
        });
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'unauthorized') {
        throw error;
      }
      this.logger.warn(
        `Support handshake failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new Error('unavailable');
    }
    if (!conversation) throw new Error('no_conversation');

    const open = this.socketsPerConversation.get(conversation.id) ?? 0;
    if (open >= MAX_SOCKETS_PER_CONVERSATION) {
      throw new Error('too_many_connections');
    }
    socket.data.conversationId = conversation.id;
  }

  async handleConnection(socket: SupportSocket) {
    const id = socket.data.conversationId;
    if (!id) return socket.disconnect(true);
    this.socketsPerConversation.set(
      id,
      (this.socketsPerConversation.get(id) ?? 0) + 1,
    );
    socket.data.counted = true;
    await socket.join(conversationRoom(id));

    // An account's chat is private: like the staff socket, it is closed
    // when the access token expires, and the storefront reconnects with a
    // fresh one. Guest sockets (cookie) have no token to expire.
    if (socket.data.expiresAt !== undefined) {
      const expiry = setTimeout(
        () => socket.disconnect(true),
        Math.max(socket.data.expiresAt - Date.now(), 0),
      );
      expiry.unref?.();
      socket.data.expiry = expiry;
    }
  }

  handleDisconnect(socket: SupportSocket) {
    if (socket.data.expiry) clearTimeout(socket.data.expiry);
    const id = socket.data.conversationId;
    if (!id || !socket.data.counted) return;
    const open = (this.socketsPerConversation.get(id) ?? 1) - 1;
    if (open > 0) this.socketsPerConversation.set(id, open);
    else this.socketsPerConversation.delete(id);
  }
}
