import { useSyncExternalStore } from 'react';
import type { ChatMessage } from './chat-api';
import { decodeEmojiShortcodes } from './chat-emoji';
import {
  normalizeChatAttachments,
  normalizeChatGif,
  type ChatAttachment,
  type ChatGif,
} from './chat-payload';

export type DecryptedChatMessage = {
  message: ChatMessage;
  text: string | null;
  gif: ChatGif | null;
  images: ChatAttachment[];
  files: ChatAttachment[];
  decryptionFailed: boolean;
};

type ChatReadMarker = {
  messageId: string;
  createdAt: string;
};

type ChatLocalState = {
  readByChannel: Record<string, ChatReadMarker>;
  messagesByChannel: Record<string, DecryptedChatMessage[]>;
};

const STORAGE_PREFIX = 'team-chat:local:v1:';
const MAX_CACHED_MESSAGES = 400;

let revision = 0;
const listeners = new Set<() => void>();

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function emptyState(): ChatLocalState {
  return { readByChannel: {}, messagesByChannel: {} };
}

function readState(userId: string): ChatLocalState {
  if (typeof window === 'undefined') {
    return emptyState();
  }
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (raw === null) {
      return emptyState();
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return emptyState();
    }
    const record = parsed as Partial<ChatLocalState>;
    return {
      readByChannel:
        typeof record.readByChannel === 'object' &&
        record.readByChannel !== null
          ? record.readByChannel
          : {},
      messagesByChannel:
        typeof record.messagesByChannel === 'object' &&
        record.messagesByChannel !== null
          ? record.messagesByChannel
          : {},
    };
  } catch {
    return emptyState();
  }
}

function writeState(userId: string, state: ChatLocalState): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(state));
  } catch {
    // Storage can be full or disabled; the live query still works.
  }
  revision += 1;
  for (const listener of listeners) {
    listener();
  }
}

function compareMessages(left: ChatMessage, right: ChatMessage): number {
  if (left.createdAt !== right.createdAt) {
    return left.createdAt < right.createdAt ? -1 : 1;
  }
  if (left.id === right.id) {
    return 0;
  }
  return left.id < right.id ? -1 : 1;
}

export function isAfterMarker(
  message: { id: string; createdAt: string },
  marker: ChatReadMarker | null,
): boolean {
  if (marker === null) {
    return true;
  }
  if (message.createdAt !== marker.createdAt) {
    return message.createdAt > marker.createdAt;
  }
  return message.id > marker.messageId;
}

function isDecryptedMessage(value: unknown): value is DecryptedChatMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Partial<DecryptedChatMessage>;
  return (
    typeof record.message === 'object' &&
    record.message !== null &&
    typeof record.message.id === 'string' &&
    typeof record.message.channelId === 'string' &&
    typeof record.message.createdAt === 'string'
  );
}

/** Merge fresh server rows with older local rows, keeping cached text if a key is unavailable. */
export function mergeDecryptedMessages(
  cached: DecryptedChatMessage[],
  fresh: DecryptedChatMessage[],
): DecryptedChatMessage[] {
  const byId = new Map<string, DecryptedChatMessage>();
  for (const item of cached) {
    byId.set(item.message.id, item);
  }
  for (const item of fresh) {
    const previous = byId.get(item.message.id);
    if (
      previous !== undefined &&
      previous.text !== null &&
      item.text === null &&
      !item.decryptionFailed
    ) {
      byId.set(item.message.id, {
        ...item,
        text: previous.text,
        gif: previous.gif,
        images: previous.images,
        files: previous.files,
      });
    } else {
      byId.set(item.message.id, item);
    }
  }
  return [...byId.values()].sort((left, right) =>
    compareMessages(left.message, right.message),
  );
}

export function readCachedMessages(
  userId: string,
  channelId: string,
): DecryptedChatMessage[] {
  const rows = readState(userId).messagesByChannel[channelId];
  if (!Array.isArray(rows)) {
    return [];
  }
  return rows.filter(isDecryptedMessage).map((row) => {
    const attachments = normalizeChatAttachments({
      images: Array.isArray(row.images) ? row.images : [],
      files: Array.isArray(row.files) ? row.files : [],
    });
    return {
      ...row,
      text: row.text === null ? null : decodeEmojiShortcodes(row.text),
      gif: normalizeChatGif(row.gif),
      images: attachments?.images ?? [],
      files: attachments?.files ?? [],
    };
  });
}

export function cachedMessageText(
  userId: string,
  channelId: string,
  messageId: string,
): string | null {
  const row = readCachedMessages(userId, channelId).find(
    (item) => item.message.id === messageId,
  );
  return row?.text ?? null;
}

export function saveDecryptedMessages(
  userId: string,
  channelId: string,
  fresh: DecryptedChatMessage[],
): DecryptedChatMessage[] {
  if (fresh.length === 0) {
    return readCachedMessages(userId, channelId);
  }
  const state = readState(userId);
  const cached = readCachedMessages(userId, channelId);
  const merged = mergeDecryptedMessages(cached, fresh).slice(
    -MAX_CACHED_MESSAGES,
  );
  state.messagesByChannel[channelId] = merged;
  writeState(userId, state);
  return merged;
}

function isNewerMessage(
  candidate: ChatReadMarker,
  current: ChatReadMarker | undefined,
): boolean {
  if (current === undefined) {
    return true;
  }
  if (candidate.createdAt !== current.createdAt) {
    return candidate.createdAt > current.createdAt;
  }
  return candidate.messageId > current.messageId;
}

export function readChannelMarker(
  userId: string,
  channelId: string,
): ChatReadMarker | null {
  return readState(userId).readByChannel[channelId] ?? null;
}

export function markChannelRead(
  userId: string,
  channelId: string,
  message: { id: string; createdAt: string },
): void {
  const state = readState(userId);
  const next: ChatReadMarker = {
    messageId: message.id,
    createdAt: message.createdAt,
  };
  if (!isNewerMessage(next, state.readByChannel[channelId])) {
    return;
  }
  state.readByChannel[channelId] = next;
  writeState(userId, state);
}

/**
 * How many incoming messages in the cached transcript are newer than this
 * browser's read marker. At most the latest page is cached for an unread chat,
 * which is enough for the inbox to show its text for 1-3 messages and "4+ new
 * messages" beyond that.
 */
export function countUnreadMessages(
  userId: string,
  channelId: string,
  lastMessage: {
    id: string;
    senderId: string;
    createdAt: string;
  } | null,
): number {
  if (lastMessage === null || lastMessage.senderId === userId) {
    return 0;
  }
  const marker = readChannelMarker(userId, channelId);
  if (!isAfterMarker(lastMessage, marker)) {
    return 0;
  }
  const cached = readCachedMessages(userId, channelId);
  let count = cached.filter(
    (item) =>
      item.message.senderId !== userId &&
      isAfterMarker(item.message, marker),
  ).length;
  if (!cached.some((item) => item.message.id === lastMessage.id)) {
    count += 1;
  }
  return Math.max(1, count);
}

/** The newest incoming cached message still after the read marker. */
export function latestUnreadText(
  userId: string,
  channelId: string,
): string | null {
  const marker = readChannelMarker(userId, channelId);
  const cached = readCachedMessages(userId, channelId);
  for (let index = cached.length - 1; index >= 0; index -= 1) {
    const item = cached[index];
    if (
      item.message.senderId !== userId &&
      item.text !== null &&
      isAfterMarker(item.message, marker)
    ) {
      return item.text;
    }
  }
  return null;
}

export function isChannelUnread(input: {
  userId: string;
  channelId: string;
  lastMessage: { id: string; senderId: string; createdAt: string } | null;
}): boolean {
  const { userId, channelId, lastMessage } = input;
  if (lastMessage === null || lastMessage.senderId === userId) {
    return false;
  }
  return isAfterMarker(lastMessage, readChannelMarker(userId, channelId));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key.startsWith(STORAGE_PREFIX)) {
      revision += 1;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function getRevision(): number {
  return revision;
}

/** Re-render inbox rows when a chat is read or a preview is cached. */
export function useChatCacheRevision(): number {
  return useSyncExternalStore(subscribe, getRevision, getRevision);
}
