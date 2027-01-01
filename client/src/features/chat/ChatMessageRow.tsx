import { useState } from 'react';
import { FileIcon } from 'lucide-react';
import { UserAvatar } from '../../components/UserAvatar';
import { apiAssetUrl } from '../../lib/api-config';
import { ChatImageCarousel } from './ChatImageCarousel';
import type { DecryptedChatMessage } from './use-chat';

const MESSAGE_TIME = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});

function messageTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : MESSAGE_TIME.format(date);
}

function fileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type ChatMessageRowProps = {
  item: DecryptedChatMessage;
  isOwn: boolean;
  senderOnline: boolean;
  /** Optimistic message still waiting for the server to confirm. */
  isSending?: boolean;
};

/**
 * One row of the encrypted transcript. A null plaintext is intentional: the
 * device either has no key for that epoch or the AES-GCM tag did not verify,
 * and both cases are shown as locked rather than as an empty message.
 */
export function ChatMessageRow({
  item,
  isOwn,
  senderOnline,
  isSending = false,
}: ChatMessageRowProps) {
  const { message, text, gif, images, files, decryptionFailed } = item;
  const [activeImage, setActiveImage] = useState<number | null>(null);
  const hasAttachments = images.length > 0 || files.length > 0;
  const lockedCopy = decryptionFailed
    ? 'This message could not be decrypted on this device.'
    : 'Encrypted with a key from before this device joined.';
  const sending = isOwn && isSending;
  const bubbleClass = sending
    ? 'chat-message__bubble chat-message__bubble--sending'
    : decryptionFailed
      ? 'chat-message__bubble chat-message__bubble--locked'
      : 'chat-message__bubble';

  return (
    <li
      id={item.message.id}
      className={
        isOwn ? 'chat-message chat-message--own' : 'chat-message'
      }
    >
      <span className="chat-message__avatar-wrap">
        <UserAvatar
          name={message.sender.name}
          image={message.sender.image}
          className="chat-message__avatar"
        />
        {!sending && senderOnline ? (
          <span
            className="chat-presence-dot chat-presence-dot--online chat-message__presence"
            title={`${message.sender.name} is online`}
            aria-hidden="true"
          />
        ) : null}
      </span>
      <div className="chat-message__content">
        <p className="chat-message__byline">
          <span className="chat-message__author">
            {isOwn ? 'You' : message.sender.name}
          </span>
          {sending ? (
            <span className="chat-message__status">Sending…</span>
          ) : null}
          <time className="chat-message__time" dateTime={message.createdAt}>
            {messageTime(message.createdAt)}
          </time>
        </p>
        {gif !== null ? (
          <div className={`${bubbleClass} chat-message__bubble--gif`}>
            <img
              className="chat-message__gif"
              src={gif.url}
              alt={gif.title}
              width={gif.width}
              height={gif.height}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
            />
          </div>
        ) : hasAttachments ? (
          <div className={`${bubbleClass} chat-message__bubble--attachments`}>
            {images.length > 0 ? (
              <div
                className={
                  images.length === 1
                    ? 'chat-message__images chat-message__images--single'
                    : 'chat-message__images'
                }
              >
                {images.map((image, imageIndex) => (
                  <button
                    key={image.path}
                    className="chat-message__image-link"
                    type="button"
                    title={`View ${image.name}`}
                    aria-label={`View ${image.name}`}
                    onClick={() => setActiveImage(imageIndex)}
                  >
                    <img
                      className="chat-message__image"
                      src={apiAssetUrl(image.path)}
                      alt={image.name}
                      loading="lazy"
                      decoding="async"
                    />
                  </button>
                ))}
              </div>
            ) : null}
            {files.length > 0 ? (
              <ul className="chat-message__files" aria-label="Attached files">
                {files.map((file) => (
                  <li key={file.path}>
                    <a
                      className="chat-message__file"
                      href={apiAssetUrl(file.path)}
                      target="_blank"
                      rel="noreferrer"
                      download={file.name}
                    >
                      <FileIcon aria-hidden="true" />
                      <span className="chat-message__file-text">
                        <span className="chat-message__file-name">
                          {file.name}
                        </span>
                        <span className="chat-message__file-meta">
                          {fileSize(file.size)}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : text !== null ? (
          <p className={bubbleClass}>
            {sending ? text : decryptionFailed ? lockedCopy : text}
          </p>
        ) : (
          <p className="chat-message__bubble chat-message__bubble--locked">
            {lockedCopy}
          </p>
        )}
      </div>

      {activeImage !== null && activeImage < images.length ? (
        <ChatImageCarousel
          images={images}
          index={activeImage}
          title={isOwn ? 'you' : message.sender.name}
          onClose={() => setActiveImage(null)}
          onNavigate={setActiveImage}
        />
      ) : null}
    </li>
  );
}
