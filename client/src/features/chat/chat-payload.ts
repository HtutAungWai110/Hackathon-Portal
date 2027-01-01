/**
 * Chat messages are encrypted as plain strings. GIF and file attachment
 * messages are prefixed JSON descriptors inside that ciphertext, so the server
 * still sees only opaque ciphertext and legacy text messages need no migration.
 */
import { decodeEmojiShortcodes } from './chat-emoji';

export type ChatGif = {
  id: string;
  url: string;
  width: number;
  height: number;
  title: string;
};

export type ChatAttachment = {
  path: string;
  name: string;
  type: string;
  size: number;
};

export type ChatAttachments = {
  images: ChatAttachment[];
  files: ChatAttachment[];
};

export const MAX_CHAT_IMAGES = 8;
export const MAX_CHAT_FILES = 8;
export const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024;

export const CHAT_IMAGE_ACCEPT =
  'image/jpeg,image/png,image/webp,image/avif,image/gif';

export const CHAT_FILE_ACCEPT = [
  '.pdf',
  '.txt',
  '.csv',
  '.json',
  '.zip',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.mp3',
  '.wav',
  '.ogg',
  '.mp4',
  '.webm',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'application/zip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'video/mp4',
  'video/webm',
].join(',');

export type OutgoingChatMessage =
  | { kind: 'text'; text: string }
  | { kind: 'gif'; gif: ChatGif }
  | { kind: 'attachments'; attachments: ChatAttachments };

export type DecodedChatPayload = {
  /** Human-readable preview used by bubbles, inbox rows, and toasts. */
  text: string | null;
  gif: ChatGif | null;
  images: ChatAttachment[];
  files: ChatAttachment[];
};

const GIF_PAYLOAD_PREFIX = 'chat-gif:v1:';
const FILES_PAYLOAD_PREFIX = 'chat-files:v1:';
const GIPHY_HOST = /^media[0-9]*\.giphy\.com$/;
const GIPHY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_GIF_DIMENSION = 4_096;
const MAX_GIF_TITLE = 120;
const MAX_ATTACHMENT_NAME = 180;
const MAX_ATTACHMENT_TYPE = 100;
const MAX_ATTACHMENT_SIZE = 50 * 1024 * 1024;
const CHAT_ATTACHMENT_PATH =
  /^\/bucket\/chat_attachments\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * Only HTTPS media from GIPHY's CDN may be rendered from a decrypted message.
 * GIPHY serves both `/media/<id>/file.gif` and newer
 * `/media/v1.<base64url-token>/<id>/file.gif` paths.
 */
export function isAllowedGiphyUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      GIPHY_HOST.test(url.hostname) &&
      /^\/media\/[A-Za-z0-9._~-]+\/[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*\/?$/.test(
        url.pathname,
      )
    );
  } catch {
    return false;
  }
}

export function normalizeChatGif(value: unknown): ChatGif | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Partial<ChatGif>;
  if (
    typeof record.id !== 'string' ||
    !GIPHY_ID.test(record.id) ||
    typeof record.url !== 'string' ||
    !isAllowedGiphyUrl(record.url)
  ) {
    return null;
  }
  const width = Number(record.width);
  const height = Number(record.height);
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > MAX_GIF_DIMENSION ||
    height > MAX_GIF_DIMENSION
  ) {
    return null;
  }
  const rawTitle = typeof record.title === 'string' ? record.title.trim() : '';
  return {
    id: record.id,
    url: record.url,
    width: Math.round(width),
    height: Math.round(height),
    title: rawTitle.length > 0 ? rawTitle.slice(0, MAX_GIF_TITLE) : 'GIF',
  };
}

/** Validate a GIPHY SDK result before it can become an outgoing GIF message. */
export function makeChatGif(input: {
  id: string;
  url: string;
  width: number;
  height: number;
  title: string;
}): ChatGif | null {
  return normalizeChatGif(input);
}

function normalizeAttachment(value: unknown): ChatAttachment | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Partial<ChatAttachment>;
  if (
    typeof record.path !== 'string' ||
    !CHAT_ATTACHMENT_PATH.test(record.path) ||
    record.path.includes('..') ||
    typeof record.name !== 'string'
  ) {
    return null;
  }
  const name = record.name.trim().slice(0, MAX_ATTACHMENT_NAME);
  if (name.length === 0) {
    return null;
  }
  const type =
    typeof record.type === 'string' && record.type.trim().length > 0
      ? record.type.trim().slice(0, MAX_ATTACHMENT_TYPE)
      : 'application/octet-stream';
  const size = Number(record.size);
  if (!Number.isFinite(size) || size < 0 || size > MAX_ATTACHMENT_SIZE) {
    return null;
  }
  return {
    path: record.path,
    name,
    type,
    size: Math.round(size),
  };
}

function normalizeAttachmentList(
  value: unknown,
  max: number,
): ChatAttachment[] | null {
  if (!Array.isArray(value) || value.length > max) {
    return null;
  }
  const result: ChatAttachment[] = [];
  for (const item of value) {
    const normalized = normalizeAttachment(item);
    if (normalized === null) {
      return null;
    }
    result.push(normalized);
  }
  return result;
}

export function normalizeChatAttachments(
  value: unknown,
): ChatAttachments | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Partial<ChatAttachments>;
  const images = normalizeAttachmentList(record.images, MAX_CHAT_IMAGES);
  const files = normalizeAttachmentList(record.files, MAX_CHAT_FILES);
  if (images === null || files === null) {
    return null;
  }
  return { images, files };
}

export function summarizeChatAttachments(
  images: ChatAttachment[],
  files: ChatAttachment[],
): string {
  const parts: string[] = [];
  if (images.length > 0) {
    parts.push(images.length === 1 ? '1 photo' : `${images.length} photos`);
  }
  if (files.length > 0) {
    parts.push(
      files.length === 1 ? files[0].name : `${files.length} files`,
    );
  }
  return parts.join(' · ').slice(0, 200) || 'Attachment';
}

export function attachmentPathsOf(message: OutgoingChatMessage): string[] {
  if (message.kind !== 'attachments') {
    return [];
  }
  return [...message.attachments.images, ...message.attachments.files].map(
    (attachment) => attachment.path,
  );
}

export function encodeOutgoingMessage(message: OutgoingChatMessage): string {
  if (message.kind === 'text') {
    return message.text;
  }
  if (message.kind === 'gif') {
    const gif = normalizeChatGif(message.gif);
    if (gif === null) {
      throw new Error('That GIF is not a valid GIPHY image.');
    }
    return `${GIF_PAYLOAD_PREFIX}${JSON.stringify(gif)}`;
  }
  const attachments = normalizeChatAttachments(message.attachments);
  if (
    attachments === null ||
    attachments.images.length + attachments.files.length === 0
  ) {
    throw new Error('Those attachments are not valid chat uploads.');
  }
  return `${FILES_PAYLOAD_PREFIX}${JSON.stringify(attachments)}`;
}

export function decodeChatPayload(raw: string): DecodedChatPayload {
  if (raw.startsWith(GIF_PAYLOAD_PREFIX)) {
    try {
      const parsed: unknown = JSON.parse(raw.slice(GIF_PAYLOAD_PREFIX.length));
      const gif = normalizeChatGif(parsed);
      if (gif !== null) {
        return { text: 'GIF', gif, images: [], files: [] };
      }
    } catch {
      // Fall through and treat an unreadable payload as plain text.
    }
  }
  if (raw.startsWith(FILES_PAYLOAD_PREFIX)) {
    try {
      const parsed: unknown = JSON.parse(
        raw.slice(FILES_PAYLOAD_PREFIX.length),
      );
      const attachments = normalizeChatAttachments(parsed);
      if (
        attachments !== null &&
        attachments.images.length + attachments.files.length > 0
      ) {
        return {
          text: summarizeChatAttachments(
            attachments.images,
            attachments.files,
          ),
          gif: null,
          images: attachments.images,
          files: attachments.files,
        };
      }
    } catch {
      // Fall through and treat an unreadable payload as plain text.
    }
  }
  return {
    text: decodeEmojiShortcodes(raw),
    gif: null,
    images: [],
    files: [],
  };
}
