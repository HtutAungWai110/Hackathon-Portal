import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export type PresenceStatus = {
  userId: string;
  online: boolean;
  lastSeenAt: string | null;
};

type UserPresence = {
  sockets: Set<string>;
  lastSeenAt: Date | null;
};

type SocketPresence = {
  userId: string;
  lastAckAt: Date;
};

export type PresenceChange = {
  userId: string;
  becameOnline?: boolean;
  becameOffline?: boolean;
  status: PresenceStatus;
};

/**
 * In-memory online presence built from authenticated WebSocket connections and
 * their heartbeat acknowledgements. One user can have several tabs or
 * devices connected; the user stays online until the last socket disconnects,
 * and then `lastSeenAt` records the disconnect time. Presence is broadcast only
 * to approved teammates, never to every connected account.
 */
@Injectable()
export class PresenceService {
  private readonly users = new Map<string, UserPresence>();
  private readonly sockets = new Map<string, SocketPresence>();

  constructor(private readonly prisma: PrismaService) {}

  connect(
    userId: string,
    socketId: string,
    now = new Date(),
  ): PresenceChange {
    this.sockets.set(socketId, { userId, lastAckAt: now });
    const record = this.users.get(userId);
    if (record === undefined) {
      this.users.set(userId, {
        sockets: new Set([socketId]),
        lastSeenAt: now,
      });
      return {
        userId,
        becameOnline: true,
        status: {
          userId,
          online: true,
          lastSeenAt: now.toISOString(),
        },
      };
    }
    const wasOnline = record.sockets.size > 0;
    record.sockets.add(socketId);
    record.lastSeenAt = now;
    return {
      userId,
      becameOnline: !wasOnline,
      status: {
        userId,
        online: true,
        lastSeenAt: now.toISOString(),
      },
    };
  }

  acknowledge(socketId: string, now = new Date()): PresenceStatus | null {
    const socket = this.sockets.get(socketId);
    if (socket === undefined) {
      return null;
    }
    socket.lastAckAt = now;
    const record = this.users.get(socket.userId);
    if (record === undefined || record.sockets.size === 0) {
      return null;
    }
    record.lastSeenAt = now;
    return {
      userId: socket.userId,
      online: true,
      lastSeenAt: now.toISOString(),
    };
  }

  disconnect(
    socketId: string,
    now = new Date(),
    lastSeenAt = now,
  ): PresenceChange | null {
    const socket = this.sockets.get(socketId);
    if (socket === undefined) {
      return null;
    }
    this.sockets.delete(socketId);
    const record = this.users.get(socket.userId);
    if (record === undefined) {
      return null;
    }
    record.sockets.delete(socketId);
    const becameOffline = record.sockets.size === 0;
    const seenAt = becameOffline ? lastSeenAt : (record.lastSeenAt ?? lastSeenAt);
    record.lastSeenAt = seenAt;
    return {
      userId: socket.userId,
      becameOffline,
      status: {
        userId: socket.userId,
        online: !becameOffline,
        lastSeenAt: seenAt.toISOString(),
      },
    };
  }

  /**
   * Drop a socket that stopped acknowledging heartbeats. Its last seen time is
   * the last acknowledgement, not the moment the watchdog noticed.
   */
  expireIfStale(
    socketId: string,
    now: Date,
    timeoutMs: number,
  ): PresenceChange | null {
    const socket = this.sockets.get(socketId);
    if (socket === undefined) {
      return null;
    }
    if (now.getTime() - socket.lastAckAt.getTime() < timeoutMs) {
      return null;
    }
    return this.disconnect(socketId, now, socket.lastAckAt);
  }

  get(userId: string): PresenceStatus {
    const record = this.users.get(userId);
    if (record === undefined) {
      return { userId, online: false, lastSeenAt: null };
    }
    return {
      userId,
      online: record.sockets.size > 0,
      lastSeenAt: record.lastSeenAt?.toISOString() ?? null,
    };
  }

  snapshot(userIds: readonly string[]): PresenceStatus[] {
    return [...new Set(userIds)].map((userId) => this.get(userId));
  }

  /** Approved members of every team the user belongs to, including the user. */
  async sharedTeamUserIds(userId: string): Promise<string[]> {
    const memberships = await this.prisma.teamMember.findMany({
      where: { userId, status: 'APPROVED' },
      select: { teamId: true },
    });
    if (memberships.length === 0) {
      return [];
    }
    const peers = await this.prisma.teamMember.findMany({
      where: {
        teamId: { in: memberships.map((row) => row.teamId) },
        status: 'APPROVED',
      },
      select: { userId: true },
      distinct: ['userId'],
    });
    return peers.map((row) => row.userId);
  }
}
