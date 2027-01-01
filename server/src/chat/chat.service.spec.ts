import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsGateway } from '../notifications/notifications.gateway.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { ChatService } from './chat.service.js';

type PrismaMock = {
  hackathonEvent: { findUnique: ReturnType<typeof vi.fn> };
  team: { findFirst: ReturnType<typeof vi.fn> };
  teamMember: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
  };
  chatChannel: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  chatNotice: {
    findFirst: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    count: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  chatDevice: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  chatKeyEpoch: {
    findFirst: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  chatKeyEnvelope: {
    findMany: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
  };
  chatMessage: {
    findFirst: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  $transaction: ReturnType<typeof vi.fn>;
};

const PUBLIC_KEY = {
  kty: 'EC',
  crv: 'P-256',
  x: 'A'.repeat(43),
  y: 'B'.repeat(43),
};
const OTHER_PUBLIC_KEY = {
  ...PUBLIC_KEY,
  x: 'C'.repeat(43),
};

const CHANNEL_ROW = {
  id: 'chat_1',
  teamId: 'team_1',
  chatImage: null,
  createdAt: new Date('2026-12-25T09:00:00.000Z'),
};

const MEMBER_ROWS = [
  {
    userId: 'user_1',
    role: 'LEADER',
    user: { id: 'user_1', name: 'Avery Jumps', image: null },
  },
  {
    userId: 'user_2',
    role: 'MEMBER',
    user: { id: 'user_2', name: 'Riley Chen', image: null },
  },
];

const EPOCH_ROW = {
  id: 'epoch_1',
  channelId: 'chat_1',
  creatorUserId: 'user_1',
  creatorDeviceId: 'device_1',
  createdAt: new Date('2026-12-25T09:05:00.000Z'),
};

const MESSAGE_ROW = {
  id: 'message_1',
  channelId: 'chat_1',
  senderId: 'user_1',
  senderDeviceId: 'device_1',
  epochId: 'epoch_1',
  iv: 'iv-value',
  ciphertext: 'cipher-value',
  filePath: [],
  createdAt: new Date('2026-12-25T09:10:00.000Z'),
  sender: { id: 'user_1', name: 'Avery Jumps', image: null },
};

const NOTICE_ROW = {
  id: 'notice_1',
  userId: 'user_2',
  channelId: 'chat_1',
  actorId: 'user_1',
  kind: 'CHANNEL_CREATED',
  message: 'Team chat is now open for Night Owls.',
  read: false,
  createdAt: new Date('2026-12-25T09:03:00.000Z'),
  actor: { id: 'user_1', name: 'Avery Jumps', image: null },
  channel: {
    teamId: 'team_1',
    team: {
      name: 'Night Owls',
      eventId: 'event_1',
      event: { status: 'PUBLISHED' },
    },
  },
};

const DEVICE_ROWS = [
  {
    id: 'device_1',
    userId: 'user_1',
    publicKeyJwk: PUBLIC_KEY,
    createdAt: new Date('2026-12-25T09:01:00.000Z'),
  },
  {
    id: 'device_2',
    userId: 'user_2',
    publicKeyJwk: OTHER_PUBLIC_KEY,
    createdAt: new Date('2026-12-25T09:02:00.000Z'),
  },
];

describe('ChatService', () => {
  let service: ChatService;
  let prisma: PrismaMock;
  let emitToUsers: ReturnType<typeof vi.fn>;
  let uploads: {
    avatarPublicUrl: ReturnType<typeof vi.fn>;
    chatAttachmentPublicUrl: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    emitToUsers = vi.fn();
    uploads = {
      avatarPublicUrl: vi.fn().mockReturnValue('http://localhost:3000/bucket/avatar/test.jpg'),
      chatAttachmentPublicUrl: vi
        .fn()
        .mockImplementation((filename: string) => `/bucket/chat_attachments/${filename}`),
    };
    prisma = {
      hackathonEvent: { findUnique: vi.fn() },
      team: { findFirst: vi.fn() },
      teamMember: { findUnique: vi.fn(), findMany: vi.fn() },
      chatChannel: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      chatNotice: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      chatDevice: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      chatKeyEpoch: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        create: vi.fn(),
      },
      chatKeyEnvelope: { findMany: vi.fn(), findUnique: vi.fn() },
      chatMessage: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
      $transaction: vi.fn(async (callback: (tx: PrismaMock) => unknown) =>
        callback(prisma),
      ),
    };

    const module = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsGateway, useValue: { emitToUsers } },
        { provide: UploadsService, useValue: uploads },
      ],
    }).compile();

    service = module.get<ChatService>(ChatService);
  });

  describe('registerDevice', () => {
    it('stores the normalized public key for a new browser device', async () => {
      prisma.chatDevice.findUnique.mockResolvedValue(null);
      prisma.chatDevice.create.mockResolvedValue({ id: 'device_1' });

      await expect(
        service.registerDevice('user_1', {
          id: '  device_1  ',
          publicKey: PUBLIC_KEY,
        }),
      ).resolves.toEqual({ id: 'device_1' });
      expect(prisma.chatDevice.create).toHaveBeenCalledWith({
        data: { id: 'device_1', userId: 'user_1', publicKeyJwk: PUBLIC_KEY },
        select: { id: true },
      });
    });

    it('refreshes a known device without changing its key', async () => {
      prisma.chatDevice.findUnique.mockResolvedValue({
        userId: 'user_1',
        publicKeyJwk: PUBLIC_KEY,
      });
      prisma.chatDevice.update.mockResolvedValue({ id: 'device_1' });

      await expect(
        service.registerDevice('user_1', {
          id: 'device_1',
          publicKey: PUBLIC_KEY,
        }),
      ).resolves.toEqual({ id: 'device_1' });
      expect(prisma.chatDevice.update).toHaveBeenCalledWith({
        where: { id: 'device_1' },
        data: { lastSeenAt: expect.any(Date) },
        select: { id: true },
      });
    });

    it('refuses another account using the id or a changed key', async () => {
      prisma.chatDevice.findUnique.mockResolvedValue({
        userId: 'user_2',
        publicKeyJwk: PUBLIC_KEY,
      });
      await expect(
        service.registerDevice('user_1', {
          id: 'device_1',
          publicKey: PUBLIC_KEY,
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      prisma.chatDevice.findUnique.mockResolvedValue({
        userId: 'user_1',
        publicKeyJwk: PUBLIC_KEY,
      });
      await expect(
        service.registerDevice('user_1', {
          id: 'device_1',
          publicKey: OTHER_PUBLIC_KEY,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects a malformed public key', async () => {
      await expect(
        service.registerDevice('user_1', {
          id: 'device_1',
          publicKey: { ...PUBLIC_KEY, crv: 'P-384' },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.chatDevice.create).not.toHaveBeenCalled();
    });
  });

  describe('createChannel', () => {
    beforeEach(() => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'PUBLISHED' });
      prisma.team.findFirst.mockResolvedValue({ id: 'team_1', name: 'Night Owls' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'LEADER',
        status: 'APPROVED',
      });
      prisma.teamMember.findMany.mockResolvedValue(MEMBER_ROWS);
      prisma.chatChannel.findUnique.mockResolvedValue(null);
      prisma.chatChannel.create.mockResolvedValue(CHANNEL_ROW);
      prisma.chatNotice.create.mockResolvedValue(NOTICE_ROW);
    });

    it('lets the team leader create the single channel and notifies other members', async () => {
      await expect(
        service.createChannel('event_1', 'team_1', 'user_1'),
      ).resolves.toEqual(CHANNEL_ROW);
      expect(prisma.chatChannel.create).toHaveBeenCalledWith({
        data: { teamId: 'team_1', createdById: 'user_1' },
        select: {
          id: true,
          teamId: true,
          chatImage: true,
          createdAt: true,
        },
      });
      expect(prisma.chatNotice.create).toHaveBeenCalledTimes(1);
      expect(prisma.chatNotice.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user_2',
            channelId: 'chat_1',
            actorId: 'user_1',
            kind: 'CHANNEL_CREATED',
          }),
        }),
      );
      expect(emitToUsers).toHaveBeenCalledWith(
        ['user_2'],
        'chat:notice',
        expect.objectContaining({
          id: 'notice_1',
          channelId: 'chat_1',
          kind: 'CHANNEL_CREATED',
        }),
      );
    });

    it('refuses a non-leader or a second channel', async () => {
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'MEMBER',
        status: 'APPROVED',
      });
      await expect(
        service.createChannel('event_1', 'team_1', 'user_2'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        role: 'LEADER',
        status: 'APPROVED',
      });
      prisma.chatChannel.findUnique.mockResolvedValue({ id: 'chat_1' });
      await expect(
        service.createChannel('event_1', 'team_1', 'user_1'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.chatChannel.create).not.toHaveBeenCalled();
    });

    it('keeps chat creation closed once the event is no longer published', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'COMPLETED' });

      await expect(
        service.createChannel('event_1', 'team_1', 'user_1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.chatChannel.create).not.toHaveBeenCalled();
    });
  });

  describe('notifyMemberAddedToChannel', () => {
    it('creates a chat notice when an approved member joins an existing channel', async () => {
      prisma.chatChannel.findUnique.mockResolvedValue({
        id: 'chat_1',
        team: { name: 'Night Owls', eventId: 'event_1' },
      });
      prisma.chatNotice.create.mockResolvedValue({
        ...NOTICE_ROW,
        userId: 'user_3',
        kind: 'ADDED_TO_CHANNEL',
        message: 'Avery Jumps added you to Night Owls team chat.',
      });

      await service.notifyMemberAddedToChannel(
        'event_1',
        'team_1',
        'user_3',
        { id: 'user_1', name: 'Avery Jumps' },
      );

      expect(prisma.chatNotice.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user_3',
            channelId: 'chat_1',
            actorId: 'user_1',
            kind: 'ADDED_TO_CHANNEL',
          }),
        }),
      );
      expect(emitToUsers).toHaveBeenCalledWith(
        ['user_3'],
        'chat:notice',
        expect.objectContaining({ kind: 'ADDED_TO_CHANNEL' }),
      );
    });

    it('does nothing when the team has no channel yet', async () => {
      prisma.chatChannel.findUnique.mockResolvedValue(null);

      await service.notifyMemberAddedToChannel(
        'event_1',
        'team_1',
        'user_3',
        { id: 'user_1', name: 'Avery Jumps' },
      );

      expect(prisma.chatNotice.create).not.toHaveBeenCalled();
      expect(emitToUsers).not.toHaveBeenCalled();
    });
  });

  describe('inbox', () => {
    it('lists approved team channels with their latest message metadata', async () => {
      prisma.chatChannel.findMany.mockResolvedValue([
        {
          id: 'chat_1',
          teamId: 'team_1',
          createdAt: CHANNEL_ROW.createdAt,
          team: {
            name: 'Night Owls',
            eventId: 'event_1',
            event: { title: 'Build Night', status: 'PUBLISHED' },
          },
          messages: [
            {
              id: 'message_1',
              senderId: 'user_1',
              createdAt: MESSAGE_ROW.createdAt,
              sender: MESSAGE_ROW.sender,
            },
          ],
        },
      ]);

      await expect(service.listChannels('user_2')).resolves.toEqual([
        {
          id: 'chat_1',
          teamId: 'team_1',
          teamName: 'Night Owls',
          eventId: 'event_1',
          eventTitle: 'Build Night',
          canWrite: true,
          lastMessage: {
            id: 'message_1',
            senderId: 'user_1',
            senderName: 'Avery Jumps',
            senderImage: null,
            createdAt: MESSAGE_ROW.createdAt,
          },
        },
      ]);
      expect(prisma.chatChannel.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            team: expect.objectContaining({
              members: { some: { userId: 'user_2', status: 'APPROVED' } },
            }),
          }),
        }),
      );
    });

    it('lists unread chat notices and marks one read', async () => {
      prisma.chatNotice.findMany.mockResolvedValue([NOTICE_ROW]);
      prisma.chatNotice.count
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(0);
      prisma.chatNotice.findFirst.mockResolvedValue({
        id: 'notice_1',
        read: false,
      });
      prisma.chatNotice.update.mockResolvedValue({ id: 'notice_1' });

      const page = await service.listNotices('user_2');
      expect(page.unreadCount).toBe(1);
      expect(page.items[0]).toMatchObject({
        id: 'notice_1',
        channelId: 'chat_1',
        teamName: 'Night Owls',
        eventId: 'event_1',
        kind: 'CHANNEL_CREATED',
      });

      await expect(service.markNoticeRead('user_2', 'notice_1')).resolves.toEqual({
        id: 'notice_1',
        read: true,
        unreadCount: 0,
      });
      expect(emitToUsers).toHaveBeenCalledWith(
        ['user_2'],
        'chat:noticeRead',
        { ids: ['notice_1'], unreadCount: 0 },
      );
    });
  });

  describe('getState', () => {
    beforeEach(() => {
      prisma.team.findFirst.mockResolvedValue({ id: 'team_1' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'APPROVED',
        createdAt: new Date('2026-12-25T09:00:00.000Z'),
      });
      prisma.chatChannel.findUnique.mockResolvedValue(CHANNEL_ROW);
      prisma.chatDevice.findUnique.mockResolvedValue({
        id: 'device_1',
        userId: 'user_1',
      });
      prisma.teamMember.findMany.mockResolvedValue(MEMBER_ROWS);
      prisma.chatDevice.findMany.mockResolvedValue(DEVICE_ROWS);
      prisma.chatKeyEpoch.findMany.mockResolvedValue([EPOCH_ROW]);
      prisma.chatKeyEnvelope.findMany.mockResolvedValue([
        {
          epochId: 'epoch_1',
          recipientDeviceId: 'device_1',
          iv: 'iv-value',
          ciphertext: 'wrapped-key',
        },
      ]);
      prisma.chatMessage.findMany.mockResolvedValue([MESSAGE_ROW]);
    });

    it('returns the channel, roster, devices, own envelopes, and ciphertexts', async () => {
      const state = await service.getState(
        'event_1',
        'team_1',
        'user_1',
        'device_1',
      );

      expect(state.channel).toEqual(CHANNEL_ROW);
      expect(state.members).toEqual([
        { id: 'user_1', name: 'Avery Jumps', image: null, role: 'LEADER' },
        { id: 'user_2', name: 'Riley Chen', image: null, role: 'MEMBER' },
      ]);
      expect(state.devices).toEqual([
        {
          id: 'device_1',
          userId: 'user_1',
          publicKey: PUBLIC_KEY,
          createdAt: DEVICE_ROWS[0].createdAt,
        },
        {
          id: 'device_2',
          userId: 'user_2',
          publicKey: OTHER_PUBLIC_KEY,
          createdAt: DEVICE_ROWS[1].createdAt,
        },
      ]);
      expect(state.epochs).toEqual([EPOCH_ROW]);
      expect(state.envelopes).toHaveLength(1);
      expect(state.messages).toEqual([MESSAGE_ROW]);
      expect(state.nextCursor).toBeNull();
      expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            channelId: 'chat_1',
            createdAt: { gte: new Date('2026-12-25T09:00:00.000Z') },
            epochId: { in: ['epoch_1'] },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 26,
        }),
      );
      expect(prisma.chatKeyEnvelope.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            recipientDeviceId: 'device_1',
            epoch: { channelId: 'chat_1' },
          },
        }),
      );
    });

    it('only lets approved members with a registered device read it', async () => {
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'PENDING',
      });
      await expect(
        service.getState('event_1', 'team_1', 'user_2', 'device_2'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'APPROVED',
      });
      prisma.chatDevice.findUnique.mockResolvedValue({
        id: 'device_2',
        userId: 'user_2',
      });
      await expect(
        service.getState('event_1', 'team_1', 'user_1', 'device_2'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('answers 404 before a channel exists', async () => {
      prisma.chatChannel.findUnique.mockResolvedValue(null);

      await expect(
        service.getState('event_1', 'team_1', 'user_1', 'device_1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('listMessages', () => {
    const joinedAt = new Date('2026-12-25T09:00:00.000Z');
    const olderAt = new Date('2026-12-25T09:10:00.000Z');
    const middleAt = new Date('2026-12-25T09:11:00.000Z');
    const newestAt = new Date('2026-12-25T09:12:00.000Z');
    const olderRow = {
      ...MESSAGE_ROW,
      id: 'message_1',
      ciphertext: 'cipher-1',
      createdAt: olderAt,
    };
    const middleRow = {
      ...MESSAGE_ROW,
      id: 'message_2',
      ciphertext: 'cipher-2',
      createdAt: middleAt,
    };
    const newestRow = {
      ...MESSAGE_ROW,
      id: 'message_3',
      ciphertext: 'cipher-3',
      createdAt: newestAt,
    };

    beforeEach(() => {
      prisma.team.findFirst.mockResolvedValue({ id: 'team_1' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'APPROVED',
        createdAt: joinedAt,
      });
      prisma.chatChannel.findUnique.mockResolvedValue(CHANNEL_ROW);
      prisma.chatDevice.findUnique.mockResolvedValue({
        id: 'device_1',
        userId: 'user_1',
      });
      prisma.chatKeyEnvelope.findMany.mockResolvedValue([
        { epochId: 'epoch_1' },
      ]);
    });

    it('returns a chronological page and the cursor for older messages', async () => {
      prisma.chatMessage.findMany.mockResolvedValue([
        newestRow,
        middleRow,
        olderRow,
      ]);

      const page = await service.listMessages(
        'event_1',
        'team_1',
        'user_1',
        'device_1',
        undefined,
        2,
      );

      expect(page).toEqual({
        messages: [middleRow, newestRow],
        nextCursor: 'message_2',
      });
      expect(prisma.chatMessage.findFirst).not.toHaveBeenCalled();
      expect(prisma.chatMessage.findMany).toHaveBeenCalledWith({
        where: {
          channelId: 'chat_1',
          createdAt: { gte: joinedAt },
          epochId: { in: ['epoch_1'] },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 3,
        select: expect.any(Object),
      });
    });

    it('loads the page strictly before the cursor message', async () => {
      prisma.chatMessage.findFirst.mockResolvedValue({
        id: 'message_2',
        createdAt: middleAt,
      });
      prisma.chatMessage.findMany.mockResolvedValue([olderRow]);

      const page = await service.listMessages(
        'event_1',
        'team_1',
        'user_1',
        'device_1',
        'message_2',
        25,
      );

      expect(page).toEqual({
        messages: [olderRow],
        nextCursor: null,
      });
      expect(prisma.chatMessage.findFirst).toHaveBeenCalledWith({
        where: { id: 'message_2', channelId: 'chat_1' },
        select: { id: true, createdAt: true },
      });
      expect(prisma.chatMessage.findMany).toHaveBeenCalledWith({
        where: {
          channelId: 'chat_1',
          createdAt: { gte: joinedAt },
          epochId: { in: ['epoch_1'] },
          OR: [
            { createdAt: { lt: middleAt } },
            { createdAt: middleAt, id: { lt: 'message_2' } },
          ],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 26,
        select: expect.any(Object),
      });
    });

    it('rejects a cursor from another channel', async () => {
      prisma.chatMessage.findFirst.mockResolvedValue(null);

      await expect(
        service.listMessages(
          'event_1',
          'team_1',
          'user_1',
          'device_1',
          'missing',
          25,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.chatMessage.findMany).not.toHaveBeenCalled();
    });

    it('limits history reads to approved members', async () => {
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'PENDING',
      });

      await expect(
        service.listMessages(
          'event_1',
          'team_1',
          'user_2',
          'device_2',
          undefined,
          25,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.chatMessage.findMany).not.toHaveBeenCalled();
    });
  });

  describe('createEpoch', () => {
    const envelopes = [
      {
        recipientDeviceId: 'device_1',
        iv: 'iv-1',
        ciphertext: 'wrapped-1',
      },
      {
        recipientDeviceId: 'device_2',
        iv: 'iv-2',
        ciphertext: 'wrapped-2',
      },
    ];

    beforeEach(() => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'PUBLISHED' });
      prisma.team.findFirst.mockResolvedValue({ id: 'team_1' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'APPROVED',
      });
      prisma.chatChannel.findUnique.mockResolvedValue(CHANNEL_ROW);
      prisma.chatDevice.findUnique.mockResolvedValue({
        id: 'device_1',
        userId: 'user_1',
      });
      prisma.teamMember.findMany.mockResolvedValue(MEMBER_ROWS);
      prisma.chatDevice.findMany.mockResolvedValue(
        DEVICE_ROWS.map((device) => ({
          id: device.id,
          userId: device.userId,
        })),
      );
      prisma.chatKeyEpoch.create.mockResolvedValue(EPOCH_ROW);
    });

    it('creates a wrapped group-key epoch for every approved member device', async () => {
      await expect(
        service.createEpoch('event_1', 'team_1', 'user_1', {
          deviceId: 'device_1',
          envelopes,
        }),
      ).resolves.toEqual(EPOCH_ROW);

      expect(prisma.chatKeyEpoch.create).toHaveBeenCalledWith({
        data: {
          channelId: 'chat_1',
          creatorUserId: 'user_1',
          creatorDeviceId: 'device_1',
          envelopes: {
            create: [
              {
                recipientUserId: 'user_1',
                recipientDeviceId: 'device_1',
                iv: 'iv-1',
                ciphertext: 'wrapped-1',
              },
              {
                recipientUserId: 'user_2',
                recipientDeviceId: 'device_2',
                iv: 'iv-2',
                ciphertext: 'wrapped-2',
              },
            ],
          },
        },
        select: {
          id: true,
          channelId: true,
          creatorUserId: true,
          creatorDeviceId: true,
          createdAt: true,
        },
      });
      expect(emitToUsers).toHaveBeenCalledWith(
        ['user_1', 'user_2'],
        'chat:epoch',
        EPOCH_ROW,
      );
    });

    it('requires coverage of every approved device and the creator device', async () => {
      await expect(
        service.createEpoch('event_1', 'team_1', 'user_1', {
          deviceId: 'device_1',
          envelopes: [envelopes[0]],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.createEpoch('event_1', 'team_1', 'user_1', {
          deviceId: 'device_1',
          envelopes: [envelopes[1]],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.createEpoch('event_1', 'team_1', 'user_1', {
          deviceId: 'device_1',
          envelopes: [
            envelopes[0],
            envelopes[0],
          ],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.chatKeyEpoch.create).not.toHaveBeenCalled();
      expect(emitToUsers).not.toHaveBeenCalled();
    });

    it('refuses envelopes addressed outside the approved team', async () => {
      await expect(
        service.createEpoch('event_1', 'team_1', 'user_1', {
          deviceId: 'device_1',
          envelopes: [
            envelopes[0],
            {
              recipientDeviceId: 'device_other',
              iv: 'iv',
              ciphertext: 'wrapped',
            },
          ],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('createMessage', () => {
    const input = {
      deviceId: 'device_1',
      epochId: 'epoch_1',
      iv: 'message-iv',
      ciphertext: 'message-ciphertext',
    };

    beforeEach(() => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'PUBLISHED' });
      prisma.team.findFirst.mockResolvedValue({ id: 'team_1' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'APPROVED',
      });
      prisma.chatChannel.findUnique.mockResolvedValue(CHANNEL_ROW);
      prisma.chatDevice.findUnique.mockResolvedValue({
        id: 'device_1',
        userId: 'user_1',
      });
      prisma.chatKeyEpoch.findFirst
        .mockResolvedValueOnce(EPOCH_ROW)
        .mockResolvedValueOnce({ id: 'epoch_1' });
      prisma.chatKeyEnvelope.findUnique.mockResolvedValue({ id: 'envelope_1' });
      prisma.chatMessage.create.mockResolvedValue(MESSAGE_ROW);
      prisma.teamMember.findMany.mockResolvedValue(MEMBER_ROWS);
    });

    it('stores the ciphertext under the latest epoch and broadcasts it', async () => {
      await expect(
        service.createMessage('event_1', 'team_1', 'user_1', input),
      ).resolves.toEqual(MESSAGE_ROW);

      expect(prisma.chatMessage.create).toHaveBeenCalledWith({
        data: {
          channelId: 'chat_1',
          senderId: 'user_1',
          senderDeviceId: 'device_1',
          epochId: 'epoch_1',
          iv: 'message-iv',
          ciphertext: 'message-ciphertext',
          filePath: [],
        },
        select: expect.any(Object),
      });
      expect(emitToUsers).toHaveBeenCalledWith(
        ['user_1', 'user_2'],
        'chat:message',
        MESSAGE_ROW,
      );
    });

    it('rejects a stale epoch, a missing envelope, and closed events', async () => {
      prisma.chatKeyEpoch.findFirst
        .mockReset()
        .mockResolvedValueOnce(EPOCH_ROW)
        .mockResolvedValueOnce({ id: 'epoch_newer' });
      await expect(
        service.createMessage('event_1', 'team_1', 'user_1', input),
      ).rejects.toBeInstanceOf(ConflictException);

      prisma.chatKeyEpoch.findFirst
        .mockReset()
        .mockResolvedValueOnce(EPOCH_ROW)
        .mockResolvedValueOnce({ id: 'epoch_1' });
      prisma.chatKeyEnvelope.findUnique.mockResolvedValue(null);
      await expect(
        service.createMessage('event_1', 'team_1', 'user_1', input),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'COMPLETED' });
      await expect(
        service.createMessage('event_1', 'team_1', 'user_1', input),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.chatMessage.create).not.toHaveBeenCalled();
      expect(emitToUsers).not.toHaveBeenCalled();
    });

    it('refuses callers who are not approved team members', async () => {
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'PENDING',
      });

      await expect(
        service.createMessage('event_1', 'team_1', 'user_2', input),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.chatMessage.create).not.toHaveBeenCalled();
    });

    it('stores grouped attachment paths on the message', async () => {
      const filePath = [
        '/bucket/chat_attachments/1-image.png',
        '/bucket/chat_attachments/2-image.jpg',
      ];
      prisma.chatMessage.create.mockResolvedValue({ ...MESSAGE_ROW, filePath });
      await service.createMessage('event_1', 'team_1', 'user_1', {
        ...input,
        filePath,
      });
      expect(prisma.chatMessage.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ filePath }),
        select: expect.any(Object),
      });
    });

    it('rejects attachment paths outside the chat folder', async () => {
      await expect(
        service.createMessage('event_1', 'team_1', 'user_1', {
          ...input,
          filePath: ['/bucket/avatar/me.png'],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.chatMessage.create).not.toHaveBeenCalled();
    });
  });

  describe('uploadAttachments', () => {
    const uploadedFile = (
      filename: string,
      originalname: string,
      mimetype: string,
    ): Express.Multer.File => ({
      fieldname: 'images',
      originalname,
      encoding: '7bit',
      mimetype,
      size: 512,
      destination: '',
      filename,
      path: '',
      buffer: Buffer.alloc(0),
      stream: Readable.from([]),
    });

    beforeEach(() => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'PUBLISHED' });
      prisma.team.findFirst.mockResolvedValue({ id: 'team_1' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team_1',
        status: 'APPROVED',
      });
      prisma.chatChannel.findUnique.mockResolvedValue(CHANNEL_ROW);
    });

    it('stores images and other files under the chat attachments folder', async () => {
      const image = uploadedFile('1-a.png', 'C:\\fakepath\\shot.png', 'image/png');
      const doc = uploadedFile('2-b.pdf', 'brief.pdf', 'application/pdf');
      await expect(
        service.uploadAttachments('event_1', 'team_1', 'user_1', {
          images: [image],
          files: [doc],
        }),
      ).resolves.toEqual({
        images: [
          {
            path: '/bucket/chat_attachments/1-a.png',
            name: 'shot.png',
            type: 'image/png',
            size: 512,
          },
        ],
        files: [
          {
            path: '/bucket/chat_attachments/2-b.pdf',
            name: 'brief.pdf',
            type: 'application/pdf',
            size: 512,
          },
        ],
      });
    });

    it('requires at least one uploaded file', async () => {
      await expect(
        service.uploadAttachments('event_1', 'team_1', 'user_1', {
          images: [],
          files: [],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects uploads to a closed event', async () => {
      prisma.hackathonEvent.findUnique.mockResolvedValue({ status: 'COMPLETED' });
      await expect(
        service.uploadAttachments('event_1', 'team_1', 'user_1', {
          images: [uploadedFile('1-a.png', 'shot.png', 'image/png')],
          files: [],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
