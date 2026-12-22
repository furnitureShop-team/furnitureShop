import { Injectable, Logger } from '@nestjs/common';
import type { Role } from '@prisma/client';
import type { Namespace } from 'socket.io';
import {
  conversationRoom,
  roleRoom,
  userRoom,
  type RealtimeEventName,
} from './realtime.events.js';

/**
 * Publishes events to connected clients. Emitting is fire-and-forget: a
 * failed or missing socket never fails the REST request that caused it, and
 * clients resynchronise over REST after reconnecting.
 *
 * Rooms live in this process. The API runs as a single instance (see
 * docs/realtime.md); several instances would need a Socket.IO adapter.
 */
@Injectable()
export class RealtimeService {
  private readonly logger = new Logger(RealtimeService.name);
  private staff?: Namespace;
  private support?: Namespace;

  attachStaff(namespace: Namespace) {
    this.staff = namespace;
  }

  attachSupport(namespace: Namespace) {
    this.support = namespace;
  }

  toUser(userId: string, event: RealtimeEventName, payload: unknown) {
    this.emit(this.staff, userRoom(userId), event, payload);
  }

  toRoles(roles: readonly Role[], event: RealtimeEventName, payload: unknown) {
    if (!this.staff || roles.length === 0) return;
    this.emit(this.staff, roles.map(roleRoom), event, payload);
  }

  /** The customer side of a support conversation. */
  toConversation(
    conversationId: string,
    event: RealtimeEventName,
    payload: unknown,
  ) {
    this.emit(this.support, conversationRoom(conversationId), event, payload);
  }

  private emit(
    namespace: Namespace | undefined,
    rooms: string | string[],
    event: RealtimeEventName,
    payload: unknown,
  ) {
    if (!namespace) return;
    try {
      namespace.to(rooms).emit(event, payload);
    } catch (error) {
      this.logger.warn(
        `Failed to emit ${event}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
