import { formatMoment } from '../../lib/event-display';
import type { ChatNotice } from './chat-api';

type ChatNoticeRowProps = {
  notice: ChatNotice;
  onOpen: (notice: ChatNotice) => void;
};

/**
 * One chat-only notice in the inbox. Clicking it marks the notice read and
 * opens the floating conversation at its default size.
 */
export function ChatNoticeRow({ notice, onOpen }: ChatNoticeRowProps) {
  const when = formatMoment(notice.createdAt);
  return (
    <li className="chat-bell__notice">
      <button
        className="chat-bell__row chat-bell__row--notice"
        type="button"
        onClick={() => onOpen(notice)}
      >
        <span className="chat-bell__row-top">
          <span className="chat-bell__team">{notice.teamName}</span>
          <span className="chat-bell__badge" aria-label="Unread chat notice">
            New
          </span>
        </span>
        <span className="chat-bell__preview">{notice.message}</span>
        <span className="chat-bell__meta">
          {notice.kind === 'ADDED_TO_CHANNEL'
            ? 'Added to team chat'
            : 'Team chat opened'}
          {when === null ? '' : ` · ${when}`}
        </span>
      </button>
    </li>
  );
}
