import { UserAvatar } from '../../components/UserAvatar';
import type { DecryptedChatMessage } from './use-chat';

const MESSAGE_TIME = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});

function messageTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : MESSAGE_TIME.format(date);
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
  const { message, text, gif, decryptionFailed } = item;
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
    </li>
  );
}
