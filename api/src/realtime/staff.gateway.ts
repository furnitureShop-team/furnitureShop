import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Role } from '@prisma/client';
import type { Namespace, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service.js';
import { resolveAccessTokenUser, type TokenUser } from './access-token.js';
import { RealtimeService } from './realtime.service.js';
import { STAFF_NAMESPACE, roleRoom, userRoom } from './realtime.events.js';

export const STAFF_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.MANAGER,
  Role.WAREHOUSE,
];

/** Several admin tabs are normal; more is a leak or abuse. */
export const MAX_SOCKETS_PER_USER = 10;

type StaffSocket = Socket & {
  data: { user?: TokenUser; counted?: boolean; expiry?: NodeJS.Timeout };
};

/**
 * Staff connections: notifications and support chat updates. The client
 * sends its access token in the handshake (`auth.token`). The socket is
 * closed when that token expires; the client then reconnects with a fresh
 * one, so a revoked session cannot keep listening for long.
 */
@WebSocketGateway({ namespace: STAFF_NAMESPACE })
export class StaffGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(StaffGateway.name);
  private readonly socketsPerUser = new Map<string, number>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(namespace: Namespace) {
    this.realtime.attachStaff(namespace);
    // Middleware: a refused handshake reaches the client as connect_error
    // with the reason as its message, before any room is joined.
    namespace.use((socket, next) => {
      void this.authenticate(socket as StaffSocket).then(
        () => next(),
        (error: unknown) =>
          next(error instanceof Error ? error : new Error('unavailable')),
      );
    });
  }

  private async authenticate(socket: StaffSocket) {
    let user;
    try {
      user = await resolveAccessTokenUser(
        this.jwtService,
        this.prisma,
        (socket.handshake.auth as { token?: unknown } | undefined)?.token,
      );
    } catch (error) {
      this.logger.warn(
        `Staff handshake failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new Error('unavailable');
    }

    if (!user || !STAFF_ROLES.includes(user.role)) {
      throw new Error('unauthorized');
    }
    if ((this.socketsPerUser.get(user.id) ?? 0) >= MAX_SOCKETS_PER_USER) {
      throw new Error('too_many_connections');
    }
    socket.data.user = user;
  }

  async handleConnection(socket: StaffSocket) {
    const user = socket.data.user;
    if (!user) return socket.disconnect(true);

    this.socketsPerUser.set(
      user.id,
      (this.socketsPerUser.get(user.id) ?? 0) + 1,
    );
    socket.data.counted = true;
    await socket.join([userRoom(user.id), roleRoom(user.role)]);

    // Close the socket when the access token expires; the client reconnects
    // with a fresh token (see docs/realtime.md).
    const expiry = setTimeout(
      () => socket.disconnect(true),
      Math.max(user.expiresAt - Date.now(), 0),
    );
    expiry.unref?.();
    socket.data.expiry = expiry;
  }

  handleDisconnect(socket: StaffSocket) {
    if (socket.data.expiry) clearTimeout(socket.data.expiry);
    const userId = socket.data.user?.id;
    if (!userId || !socket.data.counted) return;
    const open = (this.socketsPerUser.get(userId) ?? 1) - 1;
    if (open > 0) this.socketsPerUser.set(userId, open);
    else this.socketsPerUser.delete(userId);
  }
}
