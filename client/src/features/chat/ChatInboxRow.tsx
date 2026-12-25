import { formatMoment } from '../../lib/event-display';
import type { ChatChannelSummary } from './chat-api';
import type { ChatDeviceHandle } from './chat-device';
import { useChatChannelPreview } from './use-chat-inbox';

type ChatInboxRowProps = {
  userId: string;
  channel: ChatChannelSummary;
  device: ChatDeviceHandle | null;
  onOpen: (channel: ChatChannelSummary) => void;
};

/**
 * One approved team chat in the inbox. The latest server page is decrypted
 * into the local cache so the row can show the latest unread message, or
 * "4+ new messages" once more than three are waiting.
 */
export function ChatInboxRow({
  userId,
  channel,
  device,
  onOpen,
}: ChatInboxRowProps) {
  const preview = useChatChannelPreview(userId, channel, device);
  const unread = preview.unreadCount > 0;
  const copy =
    channel.lastMessage === null
      ? 'No messages yet.'
      : unread && preview.unreadCount >= 4
        ? '4+ new messages'
        : unread
          ? (preview.unreadText ?? preview.text ?? 'New message')
          : (preview.text ?? 'Encrypted message');
  const when =
    channel.lastMessage === null
      ? null
      : formatMoment(channel.lastMessage.createdAt);

  return (
    <li className="chat-bell__item">
      <button
        className={
          unread
            ? 'chat-bell__row chat-bell__row--unread'
            : 'chat-bell__row'
        }
        type="button"
        onClick={() => onOpen(channel)}
      >
        <span className="chat-bell__row-top">
          <span className="chat-bell__team">{channel.teamName}</span>
          {unread ? (
            <span
              className="chat-bell__badge"
              aria-label={`${preview.unreadCount} unread ${
                preview.unreadCount === 1 ? 'message' : 'messages'
              }`}
            >
              {preview.unreadCount >= 4 ? '4+' : preview.unreadCount}
            </span>
          ) : null}
        </span>
        <span className="chat-bell__event">{channel.eventTitle}</span>
        <span className="chat-bell__preview">{copy}</span>
        <span className="chat-bell__meta">
          {channel.lastMessage === null
            ? 'Open team chat'
            : channel.lastMessage.senderId === userId
              ? 'You'
              : channel.lastMessage.senderName}
          {when === null ? '' : ` · ${when}`}
        </span>
      </button>
    </li>
  );
}
