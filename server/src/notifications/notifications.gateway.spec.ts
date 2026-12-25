import { Test, type TestingModule } from '@nestjs/testing';
import type { Socket } from 'socket.io';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../auth/session/session.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_TIMEOUT_MS,
} from './notifications.constants.js';
import { NotificationsGateway } from './notifications.gateway.js';
import { NotificationsService } from './notifications.service.js';
import { PresenceService } from './presence.service.js';

function fakeSocket(id = 'socket_1') {
  const emit = vi.fn();
  const join = vi.fn().mockResolvedValue(undefined);
  const disconnect = vi.fn();
  const socket = {
    id,
    handshake: { auth: { token: 'access-token' } },
    emit,
    join,
    disconnect,
  } as unknown as Socket;
  return { socket, emit, join, disconnect };
}

describe('NotificationsGateway', () => {
  let gateway: NotificationsGateway;
  let presence: PresenceService;
  let verifyAccess: ReturnType<typeof vi.fn>;
  let findUser: ReturnType<typeof vi.fn>;
  let findTeamMembers: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T10:00:00.000Z'));
    verifyAccess = vi.fn().mockResolvedValue({
      userId: 'user_1',
      role: 'participant',
      expiresAt: new Date(),
    });
    findUser = vi.fn().mockResolvedValue({
      id: 'user_1',
      banned: false,
      banExpires: null,
    });
    findTeamMembers = vi.fn().mockResolvedValue([]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsGateway,
        PresenceService,
        { provide: SessionService, useValue: { verifyAccess } },
        {
          provide: PrismaService,
          useValue: {
            user: { findUnique: findUser },
            teamMember: { findMany: findTeamMembers },
          },
        },
        {
          provide: NotificationsService,
          useValue: { markReadByIds: vi.fn() },
        },
      ],
    }).compile();

    gateway = module.get<NotificationsGateway>(NotificationsGateway);
    presence = module.get<PresenceService>(PresenceService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('emits a heartbeat on connect and every 15 seconds until disconnect', async () => {
    const { socket, emit, join } = fakeSocket();
    const heartbeatCalls = () =>
      emit.mock.calls.filter(([event]) => event === 'heartbeat');

    await gateway.handleConnection(socket);

    expect(join).toHaveBeenCalledWith('user:user_1');
    expect(heartbeatCalls()).toHaveLength(1);
    expect(heartbeatCalls()[0]?.[1]).toEqual({
      at: expect.any(String),
      intervalMs: HEARTBEAT_INTERVAL_MS,
    });

    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
    expect(heartbeatCalls()).toHaveLength(2);

    await gateway.handleDisconnect(socket);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 2);
    expect(heartbeatCalls()).toHaveLength(2);
  });

  it('drops an unauthenticated socket before it joins a room', async () => {
    verifyAccess.mockRejectedValueOnce(new Error('bad token'));
    const { socket, disconnect, emit, join } = fakeSocket();

    await gateway.handleConnection(socket);

    expect(disconnect).toHaveBeenCalledWith(true);
    expect(join).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('sends a presence snapshot and broadcasts online and offline to teammates', async () => {
    const roomEmit = vi.fn();
    const to = vi.fn().mockReturnValue({ emit: roomEmit });
    (gateway as unknown as { server: { to: typeof to } }).server = { to };
    findTeamMembers
      .mockResolvedValueOnce([{ teamId: 'team_1' }])
      .mockResolvedValueOnce([{ userId: 'user_1' }, { userId: 'user_2' }])
      .mockResolvedValueOnce([{ teamId: 'team_1' }])
      .mockResolvedValueOnce([{ userId: 'user_1' }, { userId: 'user_2' }]);
    const { socket, emit } = fakeSocket('socket_1');

    await gateway.handleConnection(socket);

    expect(emit).toHaveBeenCalledWith('presence:snapshot', {
      users: [
        { userId: 'user_1', online: true, lastSeenAt: expect.any(String) },
        { userId: 'user_2', online: false, lastSeenAt: null },
      ],
    });
    expect(to).toHaveBeenCalledWith('user:user_1');
    expect(to).toHaveBeenCalledWith('user:user_2');
    expect(roomEmit).toHaveBeenCalledWith('presence:update', {
      userId: 'user_1',
      online: true,
      lastSeenAt: expect.any(String),
    });

    await gateway.handleDisconnect(socket);

    expect(roomEmit).toHaveBeenLastCalledWith('presence:update', {
      userId: 'user_1',
      online: false,
      lastSeenAt: expect.any(String),
    });
  });

  it('keeps a user online until the last connected socket disconnects', async () => {
    const first = fakeSocket('socket_1');
    const second = fakeSocket('socket_2');

    await gateway.handleConnection(first.socket);
    expect(presence.get('user_1').online).toBe(true);

    await gateway.handleConnection(second.socket);
    await gateway.handleDisconnect(first.socket);
    expect(presence.get('user_1').online).toBe(true);

    await gateway.handleDisconnect(second.socket);
    expect(presence.get('user_1')).toMatchObject({
      userId: 'user_1',
      online: false,
      lastSeenAt: expect.any(String),
    });
  });

  it('expires a socket that stops acknowledging heartbeats', async () => {
    const { socket, disconnect } = fakeSocket();

    await gateway.handleConnection(socket);
    await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 2);
    expect(disconnect).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(
      HEARTBEAT_TIMEOUT_MS - HEARTBEAT_INTERVAL_MS * 2,
    );
    expect(disconnect).toHaveBeenCalledWith(true);
    expect(presence.get('user_1').online).toBe(false);
  });

  it('keeps presence online while heartbeat acknowledgements arrive', async () => {
    const { socket, disconnect } = fakeSocket();

    await gateway.handleConnection(socket);
    for (let tick = 0; tick < 5; tick += 1) {
      await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);
      gateway.handleHeartbeatAck(socket);
    }

    expect(disconnect).not.toHaveBeenCalled();
    expect(presence.get('user_1').online).toBe(true);
  });

  it('emits one event per distinct user room', () => {
    const emit = vi.fn();
    const to = vi.fn().mockReturnValue({ emit });
    (gateway as unknown as { server: { to: typeof to } }).server = { to };

    gateway.emitToUsers(['user_1', 'user_1', 'user_2'], 'chat:message', {
      id: 'message_1',
    });

    expect(to).toHaveBeenCalledTimes(2);
    expect(to).toHaveBeenNthCalledWith(1, 'user:user_1');
    expect(to).toHaveBeenNthCalledWith(2, 'user:user_2');
    expect(emit).toHaveBeenCalledWith('chat:message', { id: 'message_1' });
  });
});
