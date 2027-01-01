import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsGateway } from '../notifications/notifications.gateway.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import type { CreateChatEpochDto } from './dto/create-chat-epoch.dto.js';
import type { RegisterChatDeviceDto } from './dto/register-chat-device.dto.js';
import type { SendChatMessageDto } from './dto/send-chat-message.dto.js';
import type { ChatPublicKey } from './chat.types.js';

const TEAM_ROLE_ORDER = { LEADER: 0, MEMBER: 1 } as const;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 50;
const MAX_MESSAGE_FILE_PATHS = 16;
const CHAT_ATTACHMENT_PATH = /^\/bucket\/chat_attachments\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

const CHANNEL_SELECT = {
  id: true,
  teamId: true,
  chatImage: true,
  createdAt: true,
} satisfies Prisma.ChatChannelSelect;

const DEVICE_SELECT = {
  id: true,
  userId: true,
  publicKeyJwk: true,
  createdAt: true,
} satisfies Prisma.ChatDeviceSelect;

const EPOCH_SELECT = {
  id: true,
  channelId: true,
  creatorUserId: true,
  creatorDeviceId: true,
  createdAt: true,
} satisfies Prisma.ChatKeyEpochSelect;

const ENVELOPE_SELECT = {
  epochId: true,
  recipientDeviceId: true,
  iv: true,
  ciphertext: true,
} satisfies Prisma.ChatKeyEnvelopeSelect;

const MESSAGE_SELECT = {
  id: true,
  channelId: true,
  senderId: true,
  senderDeviceId: true,
  epochId: true,
  iv: true,
  ciphertext: true,
  filePath: true,
  createdAt: true,
  sender: { select: { id: true, name: true, image: true } },
} satisfies Prisma.ChatMessageSelect;

const MEMBER_SELECT = {
  userId: true,
  role: true,
  user: { select: { id: true, name: true, image: true } },
} satisfies Prisma.TeamMemberSelect;

const NOTICE_SELECT = {
  id: true,
  userId: true,
  channelId: true,
  actorId: true,
  kind: true,
  message: true,
  read: true,
  createdAt: true,
  actor: { select: { id: true, name: true, image: true } },
  channel: {
    select: {
      teamId: true,
      team: {
        select: {
          name: true,
          eventId: true,
          event: { select: { status: true } },
        },
      },
    },
  },
} satisfies Prisma.ChatNoticeSelect;

const CHANNEL_SUMMARY_SELECT = {
  id: true,
  teamId: true,
  createdAt: true,
  team: {
    select: {
      name: true,
      eventId: true,
      event: { select: { title: true, status: true } },
    },
  },
  messages: {
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 1,
    select: {
      id: true,
      senderId: true,
      createdAt: true,
      sender: { select: { id: true, name: true, image: true } },
    },
  },
} satisfies Prisma.ChatChannelSelect;

type MemberRow = Prisma.TeamMemberGetPayload<{ select: typeof MEMBER_SELECT }>;
type NoticeRow = Prisma.ChatNoticeGetPayload<{ select: typeof NOTICE_SELECT }>;
type ChannelSummaryRow = Prisma.ChatChannelGetPayload<{
  select: typeof CHANNEL_SUMMARY_SELECT;
}>;

export type ChatChannelView = {
  id: string;
  teamId: string;
  chatImage: string | null;
  createdAt: Date;
};

export type ChatDeviceView = {
  id: string;
  userId: string;
  publicKey: ChatPublicKey;
  createdAt: Date;
};

export type ChatEpochView = {
  id: string;
  channelId: string;
  creatorUserId: string;
  creatorDeviceId: string;
  createdAt: Date;
};

export type ChatEnvelopeView = {
  epochId: string;
  recipientDeviceId: string;
  iv: string;
  ciphertext: string;
};

export type ChatMemberView = {
  id: string;
  name: string;
  image: string | null;
  role: 'LEADER' | 'MEMBER';
};

export type ChatMessageView = {
  id: string;
  channelId: string;
  senderId: string;
  senderDeviceId: string;
  epochId: string;
  iv: string;
  ciphertext: string;
  filePath: string[];
  createdAt: Date;
  sender: { id: string; name: string; image: string | null };
};

export type ChatUploadedAttachmentView = {
  path: string;
  name: string;
  type: string;
  size: number;
};

export type ChatAttachmentsView = {
  images: ChatUploadedAttachmentView[];
  files: ChatUploadedAttachmentView[];
};

export type ChatMessagesPage = {
  messages: ChatMessageView[];
  /** Oldest message id in this page when older history exists. */
  nextCursor: string | null;
};

export type ChatStateView = {
  channel: ChatChannelView;
  members: ChatMemberView[];
  devices: ChatDeviceView[];
  epochs: ChatEpochView[];
  envelopes: ChatEnvelopeView[];
  messages: ChatMessageView[];
  nextCursor: string | null;
};

export type ChatNoticeView = {
  id: string;
  channelId: string;
  teamId: string;
  teamName: string;
  eventId: string;
  canWrite: boolean;
  actorId: string | null;
  actor: { id: string; name: string; image: string | null } | null;
  kind: 'CHANNEL_CREATED' | 'ADDED_TO_CHANNEL';
  message: string;
  read: boolean;
  createdAt: Date;
};

export type ChatNoticesPage = {
  items: ChatNoticeView[];
  unreadCount: number;
};

export type ChatChannelSummary = {
  id: string;
  teamId: string;
  teamName: string;
  eventId: string;
  eventTitle: string;
  canWrite: boolean;
  lastMessage: {
    id: string;
    senderId: string;
    senderName: string;
    senderImage: string | null;
    createdAt: Date;
  } | null;
};

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function normalizePublicKey(input: {
  kty: string;
  crv: string;
  x: string;
  y: string;
}): ChatPublicKey {
  const coordinate = /^[A-Za-z0-9_-]{16,200}$/;
  if (
    input.kty !== 'EC' ||
    input.crv !== 'P-256' ||
    !coordinate.test(input.x) ||
    !coordinate.test(input.y)
  ) {
    throw new BadRequestException('A valid P-256 public key is required.');
  }
  return { kty: 'EC', crv: 'P-256', x: input.x, y: input.y };
}

function readStoredPublicKey(value: Prisma.JsonValue): ChatPublicKey {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const record = value as Record<string, Prisma.JsonValue>;
    if (
      record.kty === 'EC' &&
      record.crv === 'P-256' &&
      typeof record.x === 'string' &&
      typeof record.y === 'string'
    ) {
      return { kty: 'EC', crv: 'P-256', x: record.x, y: record.y };
    }
  }
  throw new Error('Stored chat public key is invalid.');
}

function samePublicKey(left: ChatPublicKey, right: ChatPublicKey): boolean {
  return left.x === right.x && left.y === right.y;
}

function nonBlank(value: string, message: string): string {
  const result = value.trim();
  if (result.length === 0) {
    throw new BadRequestException(message);
  }
  return result;
}

function safeOriginalName(value: string): string {
  const base = value.split(/[\\/]/).pop() ?? '';
  const cleaned = Array.from(base)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('')
    .trim()
    .slice(0, 180);
  return cleaned.length > 0 ? cleaned : 'attachment';
}

function normalizeMessageFilePaths(value: string[] | undefined): string[] {
  if (value === undefined || value.length === 0) {
    return [];
  }
  if (value.length > MAX_MESSAGE_FILE_PATHS) {
    throw new BadRequestException('Too many attachments on one message.');
  }
  const seen = new Set<string>();
  const paths: string[] = [];
  for (const raw of value) {
    const candidate = nonBlank(raw, 'Attachment paths cannot be empty.');
    if (
      !CHAT_ATTACHMENT_PATH.test(candidate) ||
      candidate.includes('..')
    ) {
      throw new BadRequestException(
        'Attachment paths must point at chat uploads.',
      );
    }
    if (seen.has(candidate)) {
      throw new BadRequestException('Each attachment can appear only once.');
    }
    seen.add(candidate);
    paths.push(candidate);
  }
  return paths;
}

function mapChannel(row: {
  id: string;
  teamId: string;
  chatImage: string | null;
  createdAt: Date;
}): ChatChannelView {
  return {
    id: row.id,
    teamId: row.teamId,
    chatImage: row.chatImage,
    createdAt: row.createdAt,
  };
}

function mapEpoch(row: {
  id: string;
  channelId: string;
  creatorUserId: string;
  creatorDeviceId: string;
  createdAt: Date;
}): ChatEpochView {
  return {
    id: row.id,
    channelId: row.channelId,
    creatorUserId: row.creatorUserId,
    creatorDeviceId: row.creatorDeviceId,
    createdAt: row.createdAt,
  };
}

function mapMessage(row: {
  id: string;
  channelId: string;
  senderId: string;
  senderDeviceId: string;
  epochId: string;
  iv: string;
  ciphertext: string;
  filePath: string[];
  createdAt: Date;
  sender: { id: string; name: string; image: string | null };
}): ChatMessageView {
  return row;
}

function mapMember(row: MemberRow): ChatMemberView {
  return {
    id: row.user.id,
    name: row.user.name,
    image: row.user.image,
    role: row.role,
  };
}

function mapNotice(row: NoticeRow): ChatNoticeView {
  return {
    id: row.id,
    channelId: row.channelId,
    teamId: row.channel.teamId,
    teamName: row.channel.team.name,
    eventId: row.channel.team.eventId,
    canWrite: row.channel.team.event.status === 'PUBLISHED',
    actorId: row.actorId,
    actor: row.actor,
    kind: row.kind,
    message: row.message,
    read: row.read,
    createdAt: row.createdAt,
  };
}

function mapChannelSummary(row: ChannelSummaryRow): ChatChannelSummary {
  const last = row.messages[0] ?? null;
  return {
    id: row.id,
    teamId: row.teamId,
    teamName: row.team.name,
    eventId: row.team.eventId,
    eventTitle: row.team.event.title,
    canWrite: row.team.event.status === 'PUBLISHED',
    lastMessage:
      last === null
        ? null
        : {
            id: last.id,
            senderId: last.senderId,
            senderName: last.sender.name,
            senderImage: last.sender.image,
            createdAt: last.createdAt,
          },
  };
}

/**
 * Team chat rules and encrypted payload persistence. The server never holds a
 * plaintext message or an unwrapped group key: clients exchange public device
 * keys, wrap each epoch's AES key per device, and send only AES-GCM ciphertext.
 */
@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: NotificationsGateway,
    private readonly uploads: UploadsService,
  ) {}

  /** Register or refresh the caller's browser device public key. */
  async registerDevice(
    userId: string,
    input: RegisterChatDeviceDto,
  ): Promise<{ id: string }> {
    const id = nonBlank(input.id, 'A chat device id is required.');
    const publicKey = normalizePublicKey(input.publicKey);

    const existing = await this.prisma.chatDevice.findUnique({
      where: { id },
      select: { userId: true, publicKeyJwk: true },
    });
    if (existing !== null) {
      if (existing.userId !== userId) {
        throw new ConflictException('That chat device id is already registered.');
      }
      if (!samePublicKey(readStoredPublicKey(existing.publicKeyJwk), publicKey)) {
        throw new ConflictException(
          'A chat device key cannot be changed. Register a new device id.',
        );
      }
      await this.prisma.chatDevice.update({
        where: { id },
        data: { lastSeenAt: new Date() },
        select: { id: true },
      });
      return { id };
    }

    try {
      await this.prisma.chatDevice.create({
        data: {
          id,
          userId,
          publicKeyJwk: { ...publicKey },
        },
        select: { id: true },
      });
      return { id };
    } catch (error) {
      if (isUniqueViolation(error)) {
        const raced = await this.prisma.chatDevice.findUnique({
          where: { id },
          select: { userId: true },
        });
        if (raced?.userId === userId) {
          return { id };
        }
        throw new ConflictException('That chat device id is already registered.');
      }
      throw error;
    }
  }

  /** A team leader opens the one chat channel their team can have. */
  async createChannel(
    eventId: string,
    teamId: string,
    userId: string,
  ): Promise<ChatChannelView> {
    await this.requireOpenEvent(eventId);
    const team = await this.requireTeam(eventId, teamId);

    const membership = await this.prisma.teamMember.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { teamId: true, role: true, status: true },
    });
    if (
      membership === null ||
      membership.teamId !== teamId ||
      membership.role !== 'LEADER' ||
      membership.status !== 'APPROVED'
    ) {
      throw new ForbiddenException(
        'Only the team leader can create this team’s chat channel.',
      );
    }

    const existing = await this.prisma.chatChannel.findUnique({
      where: { teamId },
      select: { id: true },
    });
    if (existing !== null) {
      throw new ConflictException('This team already has a chat channel.');
    }

    try {
      const created = await this.prisma.chatChannel.create({
        data: { teamId, createdById: userId },
        select: CHANNEL_SELECT,
      });
      await this.announceChannelCreated({
        channelId: created.id,
        teamId,
        teamName: team.name,
        actorId: userId,
      });
      return mapChannel(created);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('This team already has a chat channel.');
      }
      throw error;
    }
  }

  /**
   * Upload an avatar image for the team's chat channel. Leader only.
   */
  async uploadChannelAvatar(
    eventId: string,
    teamId: string,
    userId: string,
    filename: string,
  ): Promise<ChatChannelView> {
    await this.requireTeam(eventId, teamId);
    const channel = await this.requireChannel(teamId);
    await this.requireLeader(eventId, teamId, userId);
    const url = this.uploads.avatarPublicUrl(filename);
    const updated = await this.prisma.chatChannel.update({
      where: { id: channel.id },
      data: { chatImage: url },
      select: CHANNEL_SELECT,
    });
    return mapChannel(updated);
  }

  /**
   * Store chat attachment files in the bucket and return their public paths
   * plus display metadata. Both fields are uploaded in one multipart request;
   * the client sends the returned paths with one encrypted message.
   */
  async uploadAttachments(
    eventId: string,
    teamId: string,
    userId: string,
    files: {
      images: Express.Multer.File[];
      files: Express.Multer.File[];
    },
  ): Promise<ChatAttachmentsView> {
    await this.requireOpenEvent(eventId);
    await this.requireTeam(eventId, teamId);
    await this.requireApprovedMember(eventId, teamId, userId);
    await this.requireChannel(teamId);
    if (files.images.length + files.files.length === 0) {
      throw new BadRequestException('Attach at least one image or file.');
    }
    const mapFile = (
      file: Express.Multer.File,
    ): ChatUploadedAttachmentView => ({
      path: this.uploads.chatAttachmentPublicUrl(file.filename),
      name: safeOriginalName(file.originalname),
      type: file.mimetype,
      size: file.size,
    });
    return {
      images: files.images.map(mapFile),
      files: files.files.map(mapFile),
    };
  }

  /**
   * Alert every other approved member that their team chat is open. This is a
   * chat notice, not a normal inbox notification, and a notice failure must not
   * undo a channel that was already created.
   */
  private async announceChannelCreated(input: {
    channelId: string;
    teamId: string;
    teamName: string;
    actorId: string;
  }): Promise<void> {
    try {
      const members = await this.approvedMembers(input.teamId);
      const recipients = members.filter((member) => member.userId !== input.actorId);
      const message = `Team chat is now open for ${input.teamName}.`;
      const notices = await Promise.all(
        recipients.map((member) =>
          this.prisma.chatNotice.create({
            data: {
              userId: member.userId,
              channelId: input.channelId,
              actorId: input.actorId,
              kind: 'CHANNEL_CREATED',
              message,
            },
            select: NOTICE_SELECT,
          }),
        ),
      );
      for (const row of notices) {
        this.gateway.emitToUsers([row.userId], 'chat:notice', mapNotice(row));
      }
    } catch (error) {
      this.logger.error(
        `Could not create chat notices for channel ${input.channelId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Called after a leader accepts a join request. If the team already has a
   * channel, the newly approved member gets a chat-only notice so the chat icon
   * leads them to the conversation; membership itself already grants access.
   */
  async notifyMemberAddedToChannel(
    eventId: string,
    teamId: string,
    targetUserId: string,
    actor: { id: string; name: string },
  ): Promise<void> {
    const channel = await this.prisma.chatChannel.findUnique({
      where: { teamId },
      select: {
        id: true,
        team: { select: { name: true, eventId: true } },
      },
    });
    if (channel === null || channel.team.eventId !== eventId) {
      return;
    }
    const row = await this.prisma.chatNotice.create({
      data: {
        userId: targetUserId,
        channelId: channel.id,
        actorId: actor.id,
        kind: 'ADDED_TO_CHANNEL',
        message: `${actor.name} added you to ${channel.team.name} team chat.`,
      },
      select: NOTICE_SELECT,
    });
    this.gateway.emitToUsers([targetUserId], 'chat:notice', mapNotice(row));
  }

  /** The signed in user's approved team chats, with their latest message. */
  async listChannels(userId: string): Promise<ChatChannelSummary[]> {
    const rows = await this.prisma.chatChannel.findMany({
      where: {
        team: {
          members: {
            some: { userId, status: 'APPROVED' },
          },
          event: { status: { in: ['PUBLISHED', 'COMPLETED'] } },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: CHANNEL_SUMMARY_SELECT,
    });
    return rows.map(mapChannelSummary);
  }

  /** Unread chat-only notices, newest first, plus the unread total. */
  async listNotices(userId: string): Promise<ChatNoticesPage> {
    const where = { userId, read: false };
    const [rows, unreadCount] = await Promise.all([
      this.prisma.chatNotice.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
        select: NOTICE_SELECT,
      }),
      this.prisma.chatNotice.count({ where }),
    ]);
    return { items: rows.map(mapNotice), unreadCount };
  }

  /** Mark one chat notice read and broadcast the new unread total. */
  async markNoticeRead(
    userId: string,
    noticeId: string,
  ): Promise<{ id: string; read: true; unreadCount: number }> {
    const notice = await this.prisma.chatNotice.findFirst({
      where: { id: noticeId, userId },
      select: { id: true, read: true },
    });
    if (notice === null) {
      throw new NotFoundException('No chat notice with that id.');
    }
    if (!notice.read) {
      await this.prisma.chatNotice.update({
        where: { id: notice.id },
        data: { read: true },
        select: { id: true },
      });
    }
    const unreadCount = await this.prisma.chatNotice.count({
      where: { userId, read: false },
    });
    this.gateway.emitToUsers([userId], 'chat:noticeRead', {
      ids: [notice.id],
      unreadCount,
    });
    return { id: notice.id, read: true, unreadCount };
  }

  /**
   * The approved member's view of the channel: roster, public device keys,
   * epoch metadata, the envelopes addressed to this device, and the latest
   * page of ciphertexts. Older pages are fetched with the returned cursor.
   */
  async getState(
    eventId: string,
    teamId: string,
    userId: string,
    rawDeviceId: string,
  ): Promise<ChatStateView> {
    await this.requireTeam(eventId, teamId);
    const { createdAt: joinedAt } = await this.requireApprovedMember(
      eventId,
      teamId,
      userId,
    );
    const channel = await this.requireChannel(teamId);
    const deviceId = nonBlank(rawDeviceId, 'A chat device id is required.');
    await this.requireDeviceOwner(userId, deviceId);

    const memberRows = await this.approvedMembers(teamId);
    const memberIds = memberRows.map((row) => row.userId);
    const envelopes = await this.prisma.chatKeyEnvelope.findMany({
      where: {
        recipientDeviceId: deviceId,
        epoch: { channelId: channel.id },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: ENVELOPE_SELECT,
    });
    const [devices, epochs, page] = await Promise.all([
      this.prisma.chatDevice.findMany({
        where: { userId: { in: memberIds } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: DEVICE_SELECT,
      }),
      this.prisma.chatKeyEpoch.findMany({
        where: { channelId: channel.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: EPOCH_SELECT,
      }),
      this.loadMessagePage(
        channel.id,
        null,
        DEFAULT_PAGE_SIZE,
        joinedAt,
        envelopes.map((envelope) => envelope.epochId),
      ),
    ]);

    return {
      channel: mapChannel(channel),
      members: memberRows
        .map(mapMember)
        .sort((left, right) => TEAM_ROLE_ORDER[left.role] - TEAM_ROLE_ORDER[right.role]),
      devices: devices.map((device) => ({
        id: device.id,
        userId: device.userId,
        publicKey: readStoredPublicKey(device.publicKeyJwk),
        createdAt: device.createdAt,
      })),
      epochs: epochs.map(mapEpoch),
      envelopes,
      messages: page.messages,
      nextCursor: page.nextCursor,
    };
  }

  /** One older page of ciphertext, addressed by the oldest loaded message id. */
  async listMessages(
    eventId: string,
    teamId: string,
    userId: string,
    rawDeviceId: string,
    before?: string,
    limit?: number,
  ): Promise<ChatMessagesPage> {
    await this.requireTeam(eventId, teamId);
    const { createdAt: joinedAt } = await this.requireApprovedMember(
      eventId,
      teamId,
      userId,
    );
    const channel = await this.requireChannel(teamId);
    const deviceId = nonBlank(rawDeviceId, 'A chat device id is required.');
    await this.requireDeviceOwner(userId, deviceId);
    // Only page messages from epochs this device can decrypt.
    const envelopes = await this.prisma.chatKeyEnvelope.findMany({
      where: {
        recipientDeviceId: deviceId,
        epoch: { channelId: channel.id },
      },
      select: { epochId: true },
    });
    return this.loadMessagePage(
      channel.id,
      before ?? null,
      limit ?? DEFAULT_PAGE_SIZE,
      joinedAt,
      envelopes.map((envelope) => envelope.epochId),
    );
  }

  /**
   * Publish a fresh group key wrapped once for every registered device of the
   * approved team. Every member's browser can create one; coverage is checked
   * so a new epoch cannot silently lock another member's device out.
   */
  async createEpoch(
    eventId: string,
    teamId: string,
    userId: string,
    input: CreateChatEpochDto,
  ): Promise<ChatEpochView> {
    await this.requireOpenEvent(eventId);
    await this.requireTeam(eventId, teamId);
    await this.requireApprovedMember(eventId, teamId, userId);
    const channel = await this.requireChannel(teamId);
    const deviceId = nonBlank(input.deviceId, 'A chat device id is required.');
    await this.requireDeviceOwner(userId, deviceId);

    const memberRows = await this.approvedMembers(teamId);
    const memberIds = memberRows.map((row) => row.userId);
    const devices = await this.prisma.chatDevice.findMany({
      where: { userId: { in: memberIds } },
      select: { id: true, userId: true },
    });
    const ownerByDevice = new Map(devices.map((device) => [device.id, device.userId]));

    const seen = new Set<string>();
    const envelopes = input.envelopes.map((envelope) => {
      const recipientDeviceId = nonBlank(
        envelope.recipientDeviceId,
        'Each key envelope needs a recipient device.',
      );
      const recipientUserId = ownerByDevice.get(recipientDeviceId);
      if (recipientUserId === undefined) {
        throw new BadRequestException(
          'Key envelopes can only target devices of approved team members.',
        );
      }
      if (seen.has(recipientDeviceId)) {
        throw new BadRequestException(
          'Each recipient device can have only one key envelope.',
        );
      }
      seen.add(recipientDeviceId);
      return {
        recipientUserId,
        recipientDeviceId,
        iv: nonBlank(envelope.iv, 'Each key envelope needs an IV.'),
        ciphertext: nonBlank(
          envelope.ciphertext,
          'Each key envelope needs a wrapped key.',
        ),
      };
    });

    if (!seen.has(deviceId)) {
      throw new BadRequestException(
        'The new epoch must include a key envelope for the creating device.',
      );
    }
    if (seen.size !== ownerByDevice.size) {
      throw new BadRequestException(
        'Key envelopes must cover every registered device of the approved team.',
      );
    }

    const created = await this.prisma.$transaction((tx) =>
      tx.chatKeyEpoch.create({
        data: {
          channelId: channel.id,
          creatorUserId: userId,
          creatorDeviceId: deviceId,
          envelopes: { create: envelopes },
        },
        select: EPOCH_SELECT,
      }),
    );
    const epoch = mapEpoch(created);
    this.gateway.emitToUsers(memberIds, 'chat:epoch', epoch);
    return epoch;
  }

  /** Store one encrypted message under the channel's latest epoch. */
  async createMessage(
    eventId: string,
    teamId: string,
    userId: string,
    input: SendChatMessageDto,
  ): Promise<ChatMessageView> {
    await this.requireOpenEvent(eventId);
    await this.requireTeam(eventId, teamId);
    await this.requireApprovedMember(eventId, teamId, userId);
    const channel = await this.requireChannel(teamId);
    const deviceId = nonBlank(input.deviceId, 'A chat device id is required.');
    await this.requireDeviceOwner(userId, deviceId);

    const epoch = await this.prisma.chatKeyEpoch.findFirst({
      where: { id: input.epochId, channelId: channel.id },
      select: EPOCH_SELECT,
    });
    if (epoch === null) {
      throw new BadRequestException(
        'That chat key epoch does not belong to this channel.',
      );
    }
    const latest = await this.prisma.chatKeyEpoch.findFirst({
      where: { channelId: channel.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    if (latest !== null && latest.id !== epoch.id) {
      throw new ConflictException(
        'Chat keys changed. Refresh the chat and try again.',
      );
    }
    const envelope = await this.prisma.chatKeyEnvelope.findUnique({
      where: {
        epochId_recipientDeviceId: {
          epochId: epoch.id,
          recipientDeviceId: deviceId,
        },
      },
      select: { id: true },
    });
    if (envelope === null) {
      throw new ForbiddenException(
        'This device has no key for the current chat epoch. Refresh the chat first.',
      );
    }

    const created = await this.prisma.chatMessage.create({
      data: {
        channelId: channel.id,
        senderId: userId,
        senderDeviceId: deviceId,
        epochId: epoch.id,
        iv: nonBlank(input.iv, 'A chat message needs an IV.'),
        ciphertext: nonBlank(input.ciphertext, 'A chat message needs ciphertext.'),
        filePath: normalizeMessageFilePaths(input.filePath),
      },
      select: MESSAGE_SELECT,
    });
    const message = mapMessage(created);
    const memberRows = await this.approvedMembers(teamId);
    this.gateway.emitToUsers(
      memberRows.map((row) => row.userId),
      'chat:message',
      message,
    );
    return message;
  }

  private async requireOpenEvent(eventId: string): Promise<void> {
    const event = await this.prisma.hackathonEvent.findUnique({
      where: { id: eventId },
      select: { status: true },
    });
    if (event === null) {
      throw new NotFoundException('No event with that id.');
    }
    if (event.status !== 'PUBLISHED') {
      throw new BadRequestException(
        'Team chat is read-only after the event closes.',
      );
    }
  }

  private async requireTeam(
    eventId: string,
    teamId: string,
  ): Promise<{ id: string; name: string }> {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, eventId },
      select: { id: true, name: true },
    });
    if (team === null) {
      throw new NotFoundException('No team with that id on this event.');
    }
    return team;
  }

  private async requireApprovedMember(
    eventId: string,
    teamId: string,
    userId: string,
  ): Promise<{ createdAt: Date }> {
    const membership = await this.prisma.teamMember.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { teamId: true, status: true, createdAt: true },
    });
    if (
      membership === null ||
      membership.teamId !== teamId ||
      membership.status !== 'APPROVED'
    ) {
      throw new ForbiddenException(
        'Only approved members of this team can use its chat.',
      );
    }
    return { createdAt: membership.createdAt };
  }

  /** Only the team leader may upload the chat avatar. */
  private async requireLeader(
    eventId: string,
    teamId: string,
    userId: string,
  ): Promise<void> {
    const membership = await this.prisma.teamMember.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { teamId: true, role: true, status: true },
    });
    if (
      membership === null ||
      membership.teamId !== teamId ||
      membership.role !== 'LEADER' ||
      membership.status !== 'APPROVED'
    ) {
      throw new ForbiddenException(
        'Only the team leader can upload the chat avatar.',
      );
    }
  }

  private async requireChannel(teamId: string): Promise<ChatChannelView> {
    const channel = await this.prisma.chatChannel.findUnique({
      where: { teamId },
      select: CHANNEL_SELECT,
    });
    if (channel === null) {
      throw new NotFoundException('This team does not have a chat channel yet.');
    }
    return mapChannel(channel);
  }

  private async requireDeviceOwner(
    userId: string,
    deviceId: string,
  ): Promise<{ id: string }> {
    const device = await this.prisma.chatDevice.findUnique({
      where: { id: deviceId },
      select: { id: true, userId: true },
    });
    if (device === null || device.userId !== userId) {
      throw new ForbiddenException(
        'This chat device is not registered to your account.',
      );
    }
    return { id: device.id };
  }

  private approvedMembers(teamId: string): Promise<MemberRow[]> {
    return this.prisma.teamMember.findMany({
      where: { teamId, status: 'APPROVED' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: MEMBER_SELECT,
    });
  }

  private async loadMessagePage(
    channelId: string,
    before: string | null,
    limit: number,
    joinedAt?: Date,
    epochIds?: string[],
  ): Promise<ChatMessagesPage> {
    const pageSize = Math.min(Math.max(limit, 1), MAX_PAGE_SIZE);
    let olderThan: { createdAt: Date; id: string } | null = null;
    if (before !== null) {
      const cursorId = nonBlank(before, 'A chat message cursor is required.');
      const cursor = await this.prisma.chatMessage.findFirst({
        where: { id: cursorId, channelId },
        select: { id: true, createdAt: true },
      });
      if (cursor === null) {
        throw new BadRequestException(
          'That chat message cursor does not belong to this channel.',
        );
      }
      olderThan = cursor;
    }

    const rows = await this.prisma.chatMessage.findMany({
      where: {
        channelId,
        ...(joinedAt === null || joinedAt === undefined
          ? {}
          : { createdAt: { gte: joinedAt } }),
        ...(epochIds === undefined || epochIds.length === 0
          ? {}
          : { epochId: { in: epochIds } }),
        ...(olderThan === null
          ? {}
          : {
              OR: [
                { createdAt: { lt: olderThan.createdAt } },
                {
                  createdAt: olderThan.createdAt,
                  id: { lt: olderThan.id },
                },
              ],
            }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: pageSize + 1,
      select: MESSAGE_SELECT,
    });

    const hasMore = rows.length > pageSize;
    const pageRows = hasMore ? rows.slice(0, pageSize) : rows;
    const nextCursor = hasMore ? pageRows[pageRows.length - 1].id : null;
    return {
      messages: pageRows.reverse().map(mapMessage),
      nextCursor,
    };
  }
}
