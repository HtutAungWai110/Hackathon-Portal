/**
 * Chat messages are encrypted as plain strings. A GIF message is a prefixed
 * JSON descriptor inside that ciphertext, so the server still sees only
 * opaque ciphertext and legacy text messages need no migration.
 */
import { decodeEmojiShortcodes } from './chat-emoji';

export type ChatGif = {
  id: string;
  url: string;
  width: number;
  height: number;
  title: string;
};

export type OutgoingChatMessage =
  | { kind: 'text'; text: string }
  | { kind: 'gif'; gif: ChatGif };

export type DecodedChatPayload = {
  /** Human-readable preview used by bubbles, inbox rows, and toasts. */
  text: string | null;
  gif: ChatGif | null;
};

const GIF_PAYLOAD_PREFIX = 'chat-gif:v1:';
const GIPHY_HOST = /^media[0-9]*\.giphy\.com$/;
const GIPHY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_GIF_DIMENSION = 4_096;
const MAX_GIF_TITLE = 120;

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

export function encodeOutgoingMessage(message: OutgoingChatMessage): string {
  if (message.kind === 'text') {
    return message.text;
  }
  const gif = normalizeChatGif(message.gif);
  if (gif === null) {
    throw new Error('That GIF is not a valid GIPHY image.');
  }
  return `${GIF_PAYLOAD_PREFIX}${JSON.stringify(gif)}`;
}

export function decodeChatPayload(raw: string): DecodedChatPayload {
  if (raw.startsWith(GIF_PAYLOAD_PREFIX)) {
    try {
      const parsed: unknown = JSON.parse(raw.slice(GIF_PAYLOAD_PREFIX.length));
      const gif = normalizeChatGif(parsed);
      if (gif !== null) {
        return { text: 'GIF', gif };
      }
    } catch {
      // Fall through and treat an unreadable payload as plain text.
    }
  }
  return { text: decodeEmojiShortcodes(raw), gif: null };
}
