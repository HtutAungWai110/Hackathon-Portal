import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquareIcon } from 'lucide-react';
import { authErrorMessage } from '../../lib/auth-error';
import { isChannelUnread, useChatCacheRevision } from './chat-cache';
import type { ChatChannelSummary, ChatNotice } from './chat-api';
import { ChatInboxRow } from './ChatInboxRow';
import { ChatNoticeRow } from './ChatNoticeRow';
import { useChatWindowStore } from './chat-window-store';
import { useChatDevice } from './use-chat';
import {
  useChatChannels,
  useChatNotices,
  useMarkChatNoticeRead,
} from './use-chat-inbox';
import './ChatBell.css';

type ChatBellProps = {
  userId: string | null;
};

function messageTime(channel: ChatChannelSummary): number {
  const value = channel.lastMessage?.createdAt;
  if (value === undefined) {
    return 0;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * The chat icon beside the notification bell. This is a separate inbox: it
 * lists approved team chats and chat-only notices, never normal notification
 * rows. Clicking an item opens (or focuses) a floating chat window.
 */
export function ChatBell({ userId }: ChatBellProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; right: number } | null>(
    null,
  );
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const openWindow = useChatWindowStore((state) => state.open);
  const channelsQuery = useChatChannels(userId);
  const noticesQuery = useChatNotices(userId);
  const markNoticeRead = useMarkChatNoticeRead(userId);
  // Opening the panel is the first moment an inbox preview needs the device.
  const deviceQuery = useChatDevice(open ? userId : null);
  const device = deviceQuery.data ?? null;
  useChatCacheRevision();

  const channels = (channelsQuery.data ?? [])
    .slice()
    .sort((left, right) => messageTime(right) - messageTime(left));
  const notices = noticesQuery.data?.items ?? [];
  const noticeUnread = noticesQuery.data?.unreadCount ?? 0;
  const unreadChannels =
    userId === null
      ? 0
      : channels.filter((channel) =>
          isChannelUnread({
            userId,
            channelId: channel.id,
            lastMessage: channel.lastMessage,
          }),
        ).length;
  const totalUnread = noticeUnread + unreadChannels;
  const badge = totalUnread >= 4 ? '4+' : String(totalUnread);
  const loading = channelsQuery.isPending || noticesQuery.isPending;
  const error = channelsQuery.error ?? noticesQuery.error;

  function close(): void {
    setOpen(false);
  }

  function openChat(input: {
    eventId: string;
    teamId: string;
    teamName: string;
    channelId: string;
    canWrite: boolean;
  }): void {
    if (userId === null) {
      return;
    }
    openWindow({
      ownerId: userId,
      eventId: input.eventId,
      teamId: input.teamId,
      teamName: input.teamName,
      channelId: input.channelId,
      canWrite: input.canWrite,
    });
    close();
  }

  function openChannel(channel: ChatChannelSummary): void {
    openChat({
      eventId: channel.eventId,
      teamId: channel.teamId,
      teamName: channel.teamName,
      channelId: channel.id,
      canWrite: channel.canWrite,
    });
  }

  function openNotice(notice: ChatNotice): void {
    markNoticeRead.mutate(notice.id);
    openChat({
      eventId: notice.eventId,
      teamId: notice.teamId,
      teamName: notice.teamName,
      channelId: notice.channelId,
      canWrite: notice.canWrite,
    });
  }

  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    const button = buttonRef.current;
    if (button === null) {
      return;
    }

    function updatePosition(): void {
      if (button === null) {
        return;
      }
      const rect = button.getBoundingClientRect();
      setPosition({
        top: rect.bottom + 8,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    }

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    function onPointerDown(event: PointerEvent): void {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div className="chat-bell">
      <button
        ref={buttonRef}
        className="chat-bell__button"
        type="button"
        aria-label={
          totalUnread > 0 ? `Team chats, ${totalUnread} unread` : 'Team chats'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (open) {
            close();
          } else {
            setOpen(true);
          }
        }}
      >
        <MessageSquareIcon className="chat-bell__icon" aria-hidden="true" />
        {totalUnread > 0 ? (
          <span className="chat-bell__dot" aria-hidden="true">
            {badge}
          </span>
        ) : null}
      </button>

      {open && position !== null
        ? createPortal(
            <div
              ref={panelRef}
              className="chat-bell__menu"
              role="dialog"
              aria-label="Team chats"
              style={{ top: position.top, right: position.right }}
            >
              {error !== null ? (
                <div className="chat-bell__error" role="alert">
                  <p>{authErrorMessage(error)}</p>
                  <button
                    className="chat-bell__retry"
                    type="button"
                    onClick={() => {
                      if (channelsQuery.isError) {
                        void channelsQuery.refetch();
                      }
                      if (noticesQuery.isError) {
                        void noticesQuery.refetch();
                      }
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : loading ? (
                <p className="chat-bell__empty" role="status">
                  Loading chats…
                </p>
              ) : channels.length === 0 && notices.length === 0 ? (
                <p className="chat-bell__empty">
                  No team chats yet. Team leaders can open one from the event
                  page.
                </p>
              ) : (
                <>
                  {notices.length > 0 ? (
                    <section className="chat-bell__section">
                      <p className="chat-bell__menu-label">Chat notices</p>
                      <ul className="chat-bell__items">
                        {notices.map((notice) => (
                          <ChatNoticeRow
                            key={notice.id}
                            notice={notice}
                            onOpen={openNotice}
                          />
                        ))}
                      </ul>
                    </section>
                  ) : null}

                  {channels.length > 0 ? (
                    <section className="chat-bell__section">
                      <p className="chat-bell__menu-label">Team chats</p>
                      <ul className="chat-bell__items">
                        {channels.map((channel) => (
                          <ChatInboxRow
                            key={channel.id}
                            userId={userId ?? ''}
                            channel={channel}
                            device={device}
                            onOpen={openChannel}
                          />
                        ))}
                      </ul>
                    </section>
                  ) : null}
                </>
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
