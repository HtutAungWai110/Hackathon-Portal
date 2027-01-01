import { apiFetch } from '../../lib/api-client';
import type { ChatAttachments } from './chat-payload';

/** The normalized public half of a browser's P-256 ECDH chat key. */
export type ChatPublicKey = {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
};

export type ChatChannel = {
  id: string;
  teamId: string;
  chatImage: string | null;
  createdAt: string;
};

export type ChatEpoch = {
  id: string;
  channelId: string;
  creatorUserId: string;
  creatorDeviceId: string;
  createdAt: string;
};

export type ChatEnvelope = {
  epochId: string;
  recipientDeviceId: string;
  iv: string;
  ciphertext: string;
};

export type ChatDevice = {
  id: string;
  userId: string;
  publicKey: ChatPublicKey;
  createdAt: string;
};

export type ChatMember = {
  id: string;
  name: string;
  image: string | null;
  role: 'LEADER' | 'MEMBER';
};

export type ChatMessage = {
  id: string;
  channelId: string;
  senderId: string;
  senderDeviceId: string;
  epochId: string;
  iv: string;
  ciphertext: string;
  filePath: string[];
  createdAt: string;
  sender: {
    id: string;
    name: string;
    image: string | null;
  };
};

export type ChatMessagesPage = {
  messages: ChatMessage[];
  /** Oldest message id in the page when older history exists. */
  nextCursor: string | null;
};

export type ChatState = {
  channel: ChatChannel;
  members: ChatMember[];
  devices: ChatDevice[];
  epochs: ChatEpoch[];
  envelopes: ChatEnvelope[];
  messages: ChatMessage[];
  nextCursor: string | null;
};

export type ChatNoticeKind = 'CHANNEL_CREATED' | 'ADDED_TO_CHANNEL';

export type ChatNotice = {
  id: string;
  channelId: string;
  teamId: string;
  teamName: string;
  eventId: string;
  canWrite: boolean;
  actorId: string | null;
  actor: { id: string; name: string; image: string | null } | null;
  kind: ChatNoticeKind;
  message: string;
  read: boolean;
  createdAt: string;
};

export type ChatNoticesPage = {
  items: ChatNotice[];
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
    createdAt: string;
  } | null;
};

export type ChatEnvelopeInput = {
  recipientDeviceId: string;
  iv: string;
  ciphertext: string;
};

export type CreateEpochInput = {
  deviceId: string;
  envelopes: ChatEnvelopeInput[];
};

export type SendMessageInput = {
  deviceId: string;
  epochId: string;
  iv: string;
  ciphertext: string;
  filePath?: string[];
};

export const chatKeys = {
  all: ['team-chat'] as const,
  session: (eventId: string, teamId: string, deviceId: string) =>
    ['team-chat', 'session', eventId, teamId, deviceId] as const,
  messages: (eventId: string, teamId: string, deviceId: string) =>
    ['team-chat', 'messages', eventId, teamId, deviceId] as const,
  channels: (userId: string) =>
    ['team-chat', 'channels', userId] as const,
  notices: (userId: string) =>
    ['team-chat', 'notices', userId] as const,
  preview: (userId: string, channelId: string, messageId: string) =>
    ['team-chat', 'preview', userId, channelId, messageId] as const,
};

function chatPath(eventId: string, teamId: string): string {
  return `/events/${encodeURIComponent(eventId)}/teams/${encodeURIComponent(teamId)}/chat`;
}

export function registerChatDevice(input: {
  id: string;
  publicKey: ChatPublicKey;
}): Promise<{ id: string }> {
  return apiFetch<{ id: string }>('/chat/devices', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function createTeamChat(
  eventId: string,
  teamId: string,
): Promise<ChatChannel> {
  return apiFetch<ChatChannel>(chatPath(eventId, teamId), {
    method: 'POST',
  });
}

export function getTeamChatState(
  eventId: string,
  teamId: string,
  deviceId: string,
): Promise<ChatState> {
  return apiFetch<ChatState>(
    `${chatPath(eventId, teamId)}?deviceId=${encodeURIComponent(deviceId)}`,
  );
}

export function getTeamChatMessages(
  eventId: string,
  teamId: string,
  deviceId: string,
  options?: { before?: string; limit?: number },
): Promise<ChatMessagesPage> {
  const params = new URLSearchParams({ deviceId });
  if (options?.before !== undefined) {
    params.set('before', options.before);
  }
  if (options?.limit !== undefined) {
    params.set('limit', String(options.limit));
  }
  return apiFetch<ChatMessagesPage>(
    `${chatPath(eventId, teamId)}/messages?${params.toString()}`,
  );
}

export function createChatEpoch(
  eventId: string,
  teamId: string,
  input: CreateEpochInput,
): Promise<ChatEpoch> {
  return apiFetch<ChatEpoch>(`${chatPath(eventId, teamId)}/epochs`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function listChatChannels(): Promise<ChatChannelSummary[]> {
  return apiFetch<ChatChannelSummary[]>('/chat/channels');
}

export function listChatNotices(): Promise<ChatNoticesPage> {
  return apiFetch<ChatNoticesPage>('/chat/notices');
}

export function markChatNoticeRead(
  noticeId: string,
): Promise<{ id: string; read: true; unreadCount: number }> {
  return apiFetch<{ id: string; read: true; unreadCount: number }>(
    `/chat/notices/${encodeURIComponent(noticeId)}/read`,
    { method: 'PATCH' },
  );
}

export function sendChatMessage(
  eventId: string,
  teamId: string,
  input: SendMessageInput,
): Promise<ChatMessage> {
  return apiFetch<ChatMessage>(`${chatPath(eventId, teamId)}/messages`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Leader-only avatar upload for the team's chat channel. */
export function uploadChatAvatar(
  eventId: string,
  teamId: string,
  file: File,
): Promise<ChatChannel> {
  const formData = new FormData();
  formData.append('image', file);
  return apiFetch<ChatChannel>(`${chatPath(eventId, teamId)}/avatar`, {
    method: 'POST',
    body: formData,
  });
}

/**
 * Upload images and other files in one multipart request. Each picker group
 * has its own field so the server can validate and return them grouped.
 */
export function uploadChatAttachments(
  eventId: string,
  teamId: string,
  input: { images: File[]; files: File[] },
): Promise<ChatAttachments> {
  const formData = new FormData();
  for (const file of input.images) {
    formData.append('images', file);
  }
  for (const file of input.files) {
    formData.append('files', file);
  }
  return apiFetch<ChatAttachments>(`${chatPath(eventId, teamId)}/attachments`, {
    method: 'POST',
    body: formData,
  });
}
