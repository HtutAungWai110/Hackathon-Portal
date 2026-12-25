import { Logger, OnModuleDestroy } from '@nestjs/common';
import { SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { clientOrigins } from '../config/client-origins.js';
import { isBanned } from '../auth/session/public-user.js';
import { SessionService } from '../auth/session/session.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  HEARTBEAT_ACK_EVENT,
  HEARTBEAT_EVENT,
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_TIMEOUT_MS,
  PRESENCE_SNAPSHOT_EVENT,
  PRESENCE_UPDATE_EVENT,
  userSocketRoom,
} from './notifications.constants.js';
import { NotificationsService } from './notifications.service.js';
import type { NotificationRow } from './notifications.types.js';
import {
  PresenceService,
  type PresenceStatus,
} from './presence.service.js';

/**
 * The two-way channel. The server sends `notification:new`,
 * `notification:read`, and `notification:unreadCount` to the room a user
 * joined after its JWT was verified; the client can send
 * `notification:read` with `{ ids }` for the marks the REST endpoint could
 * not take.
 *
 * The JWT comes through the handshake's `auth.token`, so the websocket is
 * authenticated like an HTTP request rather than by a cookie the server can't
 * read reliably in a cross-origin handshake. Verification mirrors the JWT
 * guard: unknown or banned users are dropped before they join a room.
 *
 * Every accepted socket also receives a server heartbeat immediately and then
 * every 15 seconds until it disconnects; the client acknowledges each one so
 * `PresenceService` can expire dead sockets. Teammates receive the user's
 * online/last-seen presence. Chat events ride the same user rooms through
 * `emitToUsers`, so a client keeps one authenticated connection.
 */
@WebSocketGateway({
  cors: {
    origin: clientOrigins(),
    // The handshake is authenticated by the JWT in `auth.token`, but the
    // client still connects with credentials, so a wildcard origin would be
    // rejected by the browser. Mirror the HTTP CORS config exactly.
    credentials: true,
  },
})
export class NotificationsGateway implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationsGateway.name);
  private readonly sockets = new Map<string, string>();
  private readonly heartbeats = new Map<string, ReturnType<typeof setInterval>>();

  @WebSocketServer() private readonly server!: Server;

  constructor(
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly presence: PresenceService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    let userId: string;
    try {
      userId = await this.authenticate(client);
    } catch {
      client.disconnect(true);
      return;
    }
    this.sockets.set(client.id, userId);
    const change = this.presence.connect(userId, client.id);
    await client.join(userSocketRoom(userId));
    await this.announcePresence(client, userId, change.becameOnline === true);
    this.startHeartbeat(client);
  }

  async handleDisconnect(client: Socket): Promise<void> {
    this.stopHeartbeat(client.id);
    this.sockets.delete(client.id);
    const change = this.presence.disconnect(client.id);
    if (change?.becameOffline === true) {
      await this.broadcastPresence(change.userId, change.status);
    }
  }

  onModuleDestroy(): void {
    for (const clientId of this.heartbeats.keys()) {
      this.stopHeartbeat(clientId);
    }
  }

  /**
   * The client sends `{ ids }` with the ids it wants read (its unread set).
   * The mark is idempotent, so sending the same ids again is safe. Nothing is
   * broadcast unless a row exists for this user.
   */
  @SubscribeMessage('notification:read')
  async handleClientRead(client: Socket, payload: unknown): Promise<void> {
    const userId = this.sockets.get(client.id);
    if (userId === undefined) {
      return;
    }
    const ids = (payload as { ids?: unknown } | null)?.ids;
    const idsToMark = Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [];
    if (idsToMark.length === 0) {
      return;
    }
    const { marked, unreadCount } = await this.notifications.markReadByIds(
      userId,
      idsToMark,
    );
    if (marked.length > 0) {
      this.emitRead(userId, marked, unreadCount);
    }
  }

  /** Each heartbeat acknowledgement keeps this socket's presence fresh. */
  @SubscribeMessage(HEARTBEAT_ACK_EVENT)
  handleHeartbeatAck(client: Socket): void {
    if (!this.sockets.has(client.id)) {
      return;
    }
    this.presence.acknowledge(client.id);
  }

  emitNew(row: NotificationRow): void {
    this.server
      .to(userSocketRoom(row.receiverId))
      .emit('notification:new', row);
  }

  /**
   * The read mark and the count go together: a tab that applies the mark must
   * not have to refetch to learn the number the badge should show.
   */
  emitRead(userId: string, ids: string[], unreadCount: number): void {
    this.server
      .to(userSocketRoom(userId))
      .emit('notification:read', { ids, unreadCount });
  }

  emitUnreadCount(userId: string, count: number): void {
    this.server
      .to(userSocketRoom(userId))
      .emit('notification:unreadCount', { count });
  }

  /** Send one event to each distinct user's room on the shared socket. */
  emitToUsers(
    userIds: readonly string[],
    event: string,
    payload: unknown,
  ): void {
    for (const userId of new Set(userIds)) {
      this.server.to(userSocketRoom(userId)).emit(event, payload);
    }
  }

  private async announcePresence(
    client: Socket,
    userId: string,
    becameOnline: boolean,
  ): Promise<void> {
    try {
      const peers = await this.presence.sharedTeamUserIds(userId);
      client.emit(PRESENCE_SNAPSHOT_EVENT, {
        users: this.presence.snapshot(peers),
      });
      if (becameOnline && peers.length > 0) {
        this.emitToUsers(
          peers,
          PRESENCE_UPDATE_EVENT,
          this.presence.get(userId),
        );
      }
    } catch (error) {
      this.logger.error(
        `Could not announce presence for user ${userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async broadcastPresence(
    userId: string,
    status: PresenceStatus,
  ): Promise<void> {
    try {
      const peers = await this.presence.sharedTeamUserIds(userId);
      if (peers.length > 0) {
        this.emitToUsers(peers, PRESENCE_UPDATE_EVENT, status);
      }
    } catch (error) {
      this.logger.error(
        `Could not broadcast presence for user ${userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private startHeartbeat(client: Socket): void {
    const send = () => {
      const now = new Date();
      const stale = this.presence.expireIfStale(
        client.id,
        now,
        HEARTBEAT_TIMEOUT_MS,
      );
      if (stale !== null) {
        this.stopHeartbeat(client.id);
        this.sockets.delete(client.id);
        if (stale.becameOffline === true) {
          void this.broadcastPresence(stale.userId, stale.status);
        }
        client.disconnect(true);
        return;
      }
      client.emit(HEARTBEAT_EVENT, {
        at: now.toISOString(),
        intervalMs: HEARTBEAT_INTERVAL_MS,
      });
    };
    send();
    const timer = setInterval(send, HEARTBEAT_INTERVAL_MS);
    this.heartbeats.set(client.id, timer);
  }

  private stopHeartbeat(clientId: string): void {
    const timer = this.heartbeats.get(clientId);
    if (timer !== undefined) {
      clearInterval(timer);
      this.heartbeats.delete(clientId);
    }
  }

  private async authenticate(client: Socket): Promise<string> {
    const auth: { token?: unknown } = client.handshake.auth ?? {};
    const token = typeof auth.token === 'string' ? auth.token : null;
    if (token === null) {
      throw new Error('Unauthorized');
    }
    const claims = await this.sessions.verifyAccess(token);
    const user = await this.prisma.user.findUnique({
      where: { id: claims.userId },
      select: { id: true, banned: true, banExpires: true },
    });
    if (user === null || isBanned(user)) {
      throw new Error('Unauthorized');
    }
    return user.id;
  }
}
