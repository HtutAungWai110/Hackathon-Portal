import { useEffect, useRef, useState } from 'react';
import { EditIcon, LockIcon, XIcon } from 'lucide-react';
import { UserAvatar } from '../../components/UserAvatar';
import { apiAssetUrl } from '../../lib/api-config';
import { ChatComposer } from './ChatComposer';
import { ChatEditDialog } from './ChatEditDialog';
import { ChatMessageRow } from './ChatMessageRow';
import {
  isAfterMarker,
  markChannelRead,
  readChannelMarker,
  type DecryptedChatMessage,
} from './chat-cache';
import { presenceLabel, useChatPresence } from './chat-presence';
import {
  summarizeChatAttachments,
  type ChatAttachment,
  type ChatAttachments,
  type ChatGif,
  type OutgoingChatMessage,
} from './chat-payload';
import { chatErrorMessage, useTeamChat } from './use-chat';
import { uploadChatAttachments, uploadChatAvatar } from './chat-api';
import { pushMessage } from '../messages/message-store';

type ChatConversationProps = {
  titleId: string;
  eventId: string;
  teamId: string;
  teamName: string;
  channelId: string;
  userId: string;
  canWrite: boolean;
  /** Embedded conversations leave focus alone so the page does not jump. */
  autoFocusComposer?: boolean;
  /** Omitted when the conversation is embedded in a page instead of a popup. */
  onClose?: () => void;
};

/**
 * The live team conversation: roster and device keys come from the REST
 * snapshot, new ciphertext and key epochs arrive over the shared socket, and
 * every message is decrypted in this browser before it reaches the screen.
 * The latest page loads first; scrolling to the top prepends older pages.
 */
export function ChatConversation({
  titleId,
  eventId,
  teamId,
  teamName,
  channelId,
  userId,
  canWrite,
  autoFocusComposer = true,
  onClose,
}: ChatConversationProps) {
  const {
    deviceQuery,
    sessionQuery,
    messagesQuery,
    lastHeartbeatAt,
    sendMessage,
    sendError,
  } = useTeamChat({ eventId, teamId, channelId, userId, canWrite });
  const presence = useChatPresence();

  const listRef = useRef<HTMLOListElement>(null);
  const pendingScrollRef = useRef<{ height: number; top: number } | null>(null);
  const [ghostMessages, setGhostMessages] = useState<{
    id: string;
    text: string;
    gif: ChatGif | null;
    images: ChatAttachment[];
    files: ChatAttachment[];
  }[]>([]);
  const ghostSeqRef = useRef(1);
  const initialScrollRef = useRef(false);
  const session = sessionQuery.data;

  const [editOpen, setEditOpen] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);

  const channelImage = session?.state.channel.chatImage ?? null;
  const isLeader =
    session?.state.members.some(
      (member) => member.id === userId && member.role === 'LEADER',
    ) ?? false;
  const channelInitials = (() => {
    const trimmed = teamName.trim();
    if (trimmed.length === 0) {
      return 'TC';
    }
    const words = trimmed.split(/\s+/);
    const fromWords =
      words.length > 1
        ? words
            .map((word) => word.charAt(0))
            .join('')
            .slice(0, 2)
        : trimmed.slice(0, 2);
    return fromWords.toUpperCase();
  })();
  async function handleSave(file: File | null): Promise<void> {
    if (savingAvatar) {
      return;
    }
    if (userId === null || file === null) {
      setEditOpen(false);
      return;
    }
    setSavingAvatar(true);
    try {
      await uploadChatAvatar(eventId, teamId, file);
      await sessionQuery.refetch();
      pushMessage({
        tone: 'success',
        title: 'Chat avatar updated',
        body: `${teamName} team chat has a new avatar.`,
      });
    } catch (error) {
      pushMessage({
        tone: 'error',
        title: 'Could not update chat avatar',
        body: chatErrorMessage(error),
      });
    } finally {
      setSavingAvatar(false);
      setEditOpen(false);
    }
  }
  const pages = messagesQuery.data?.pages ?? [];
  const byId = new Map<string, DecryptedChatMessage>();
  for (const page of pages.slice().reverse()) {
    for (const item of page.messages) {
      byId.set(item.message.id, item);
    }
  }
  const messages = [...byId.values()].sort((left, right) => {
    const leftMessage = left.message;
    const rightMessage = right.message;
    if (leftMessage.createdAt !== rightMessage.createdAt) {
      return leftMessage.createdAt < rightMessage.createdAt ? -1 : 1;
    }
    return leftMessage.id < rightMessage.id ? -1 : 1;
  });
  const latestMessage =
    messages.length > 0 ? messages[messages.length - 1].message : null;
  const latestMessageId = latestMessage?.id ?? null;
  const latestMessageCreatedAt = latestMessage?.createdAt ?? null;
  const oldestMessageId =
    messages.length > 0 ? messages[0].message.id : null;
  const hasOlder = messagesQuery.hasNextPage;
  const loadingOlder = messagesQuery.isFetchingNextPage;
  const olderError = messagesQuery.isFetchNextPageError
    ? messagesQuery.error
    : null;
  const error =
    deviceQuery.error ??
    sessionQuery.error ??
    (messagesQuery.data === undefined ? messagesQuery.error : null);
  const loading =
    error === null &&
    (deviceQuery.isPending ||
      sessionQuery.isPending ||
      (session !== undefined && messagesQuery.isPending));

  // Ghosts whose payload already arrived as a real server message are hidden
  // so they aren't shown twice. Derived during render; React Compiler memoizes.
  const activeGhosts = ghostMessages.filter((ghost) => {
    const matched = messages.some(
      (item) =>
        item.message.senderId === userId &&
        (ghost.images.length > 0 || ghost.files.length > 0
          ? item.images.length === ghost.images.length &&
            item.files.length === ghost.files.length &&
            item.images.every(
              (image, index) => image.path === ghost.images[index].path,
            ) &&
            item.files.every(
              (file, index) => file.path === ghost.files[index].path,
            )
          : ghost.gif !== null
            ? item.gif?.id === ghost.gif.id
            : item.images.length === 0 &&
              item.files.length === 0 &&
              item.gif === null &&
              item.text !== null &&
              item.text === ghost.text)
    );
    return !matched;
  });

  useEffect(() => {
    if (latestMessageId === null && activeGhosts.length === 0) {
      return;
    }
    const list = listRef.current;
    if (list !== null) {
      list.scrollTop = list.scrollHeight;
    }
  }, [latestMessageId, activeGhosts.length]);

  // On first open, scroll to the oldest unread message so the conversation
  // resumes where the reader left off. If nothing is unread, scroll to the
  // bottom like before. This runs once per window open because the component
  // remounts when a popup is opened or focused.
  useEffect(() => {
    if (initialScrollRef.current) {
      return;
    }
    if (messages.length === 0) {
      return;
    }
    const list = listRef.current;
    if (list === null) {
      return;
    }
    const marker = readChannelMarker(userId, channelId);
    const firstUnread = messages.find(
      (item) =>
        item.message.senderId !== userId &&
        isAfterMarker(item.message, marker),
    );
    if (firstUnread !== undefined) {
      const element = document.getElementById(firstUnread.message.id);
      if (element !== null) {
        element.scrollIntoView({ block: 'start' });
        initialScrollRef.current = true;
        return;
      }
    }
    list.scrollTop = list.scrollHeight;
    initialScrollRef.current = true;
  }, [messages, userId, channelId]);

  useEffect(() => {
    if (latestMessageId === null || latestMessageCreatedAt === null) {
      return;
    }
    markChannelRead(userId, channelId, {
      id: latestMessageId,
      createdAt: latestMessageCreatedAt,
    });
  }, [channelId, latestMessageCreatedAt, latestMessageId, userId]);

  useEffect(() => {
    const list = listRef.current;
    const pending = pendingScrollRef.current;
    if (list === null || pending === null || loadingOlder) {
      return;
    }
    list.scrollTop = list.scrollHeight - pending.height + pending.top;
    pendingScrollRef.current = null;
  }, [loadingOlder, oldestMessageId]);

  function requestOlder() {
    const list = listRef.current;
    if (
      list === null ||
      pendingScrollRef.current !== null ||
      !hasOlder ||
      loadingOlder
    ) {
      return;
    }
    pendingScrollRef.current = {
      height: list.scrollHeight,
      top: list.scrollTop,
    };
    void messagesQuery.fetchNextPage();
  }

  function handleScroll() {
    const list = listRef.current;
    if (list === null || list.scrollTop > 56) {
      return;
    }
    requestOlder();
  }

  function retry() {
    if (deviceQuery.isError) {
      void deviceQuery.refetch();
    } else if (sessionQuery.isError) {
      void sessionQuery.refetch();
    } else {
      void messagesQuery.refetch();
    }
  }

  function handleGhostSend(message: OutgoingChatMessage): string {
    const ghostId = `ghost-${ghostSeqRef.current}`;
    ghostSeqRef.current += 1;
    const images =
      message.kind === 'attachments' ? message.attachments.images : [];
    const files =
      message.kind === 'attachments' ? message.attachments.files : [];
    setGhostMessages((prev) => [
      ...prev,
      {
        id: ghostId,
        text:
          message.kind === 'gif'
            ? 'GIF'
            : message.kind === 'text'
              ? message.text
              : summarizeChatAttachments(images, files),
        gif: message.kind === 'gif' ? message.gif : null,
        images,
        files,
      },
    ]);
    return ghostId;
  }

  async function handleUploadAttachments(input: {
    images: File[];
    files: File[];
  }): Promise<ChatAttachments> {
    return uploadChatAttachments(eventId, teamId, input);
  }

  function handleGhostRemove(ghostId: string): void {
    setGhostMessages((prev) => prev.filter((ghost) => ghost.id !== ghostId));
  }

  const deviceId = deviceQuery.data?.id ?? null;
  const members = session?.state.members ?? [];
  const onlineCount = members.filter(
    (member) => presence.get(member.id)?.online === true,
  ).length;
  const live = lastHeartbeatAt !== null;
  const onlineCopy = live ? `${onlineCount} online` : 'Connecting…';

  const ghostSender = session?.state.members.find((m) => m.id === userId);
  /** Optimistic ghost messages rendered at the bottom while they travel to the server. */
  const ghostItems: DecryptedChatMessage[] = activeGhosts.map((ghost) => ({
    id: ghost.id,
    message: {
      id: ghost.id,
      channelId: session?.state.channel.id ?? '',
      senderId: userId,
      senderDeviceId: deviceId ?? '',
      epochId: '',
      iv: '',
      ciphertext: '',
      filePath: [...ghost.images, ...ghost.files].map((item) => item.path),
      createdAt: new Date().toISOString(),
      sender: {
        id: userId,
        name: ghostSender?.name ?? 'You',
        image: ghostSender?.image ?? null,
      },
    },
    text: ghost.text,
    gif: ghost.gif,
    images: ghost.images,
    files: ghost.files,
    decryptionFailed: false,
  }));

  return (
    <div className="chat-dialog__panel">
      <header className="chat-dialog__header">
        <div className="chat-dialog__heading">
          <div className="chat-dialog__avatar">
            {channelImage !== null ? (
              <img
                src={apiAssetUrl(channelImage)}
                alt=""
                className="chat-dialog__avatar-image"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="chat-dialog__avatar-initials">
                {channelInitials}
              </span>
            )}
          </div>
          <div className="chat-dialog__title-wrap">
            <p className="chat-dialog__eyebrow">Team chat</p>
            <h2 className="chat-dialog__title" id={titleId}>
              {teamName}
            </h2>
          </div>
          <div className="chat-dialog__meta">
            <span className="chat-dialog__pill">
              <LockIcon aria-hidden="true" />
              End-to-end encrypted
            </span>
            {session !== undefined ? (
              <span className="chat-dialog__pill">
                {session.state.members.length}{' '}
                {session.state.members.length === 1 ? 'member' : 'members'}
              </span>
            ) : null}
            <span
              className={
                live
                  ? 'chat-dialog__live chat-dialog__live--online'
                  : 'chat-dialog__live'
              }
              title="Team members currently online"
            >
              <span className="chat-dialog__live-dot" aria-hidden="true" />
              {onlineCopy}
            </span>
          </div>
        </div>

        {isLeader || onClose !== undefined ? (
          <div className="chat-dialog__actions">
            {isLeader ? (
              <button
                className="chat-dialog__edit"
                type="button"
                aria-label="Edit chat avatar"
                onClick={() => setEditOpen(true)}
              >
                <EditIcon aria-hidden="true" />
              </button>
            ) : null}
            {onClose !== undefined ? (
              <button
                className="chat-dialog__close"
                type="button"
                aria-label="Close team chat"
                onClick={onClose}
              >
                <XIcon aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

      {editOpen && isLeader ? (
        <ChatEditDialog
          open={editOpen}
          saving={savingAvatar}
          onClose={() => setEditOpen(false)}
          onSave={handleSave}
          teamName={teamName}
          image={channelImage}
          initials={channelInitials}
        />
      ) : null}

      {session !== undefined ? (
        <ul className="chat-roster" aria-label="Team members and presence">
          {session.state.members.map((member) => {
            const status = presence.get(member.id);
            const online = status?.online === true;
            const statusText = presenceLabel(status);
            return (
              <li
                key={member.id}
                className={
                  online
                    ? 'chat-roster__member chat-roster__member--online'
                    : 'chat-roster__member'
                }
              >
                <span className="chat-roster__avatar">
                  <UserAvatar
                    name={member.name}
                    image={member.image}
                    className="chat-roster__avatar-image"
                  />
                  <span
                    className={
                      online
                        ? 'chat-presence-dot chat-presence-dot--online chat-roster__dot'
                        : 'chat-presence-dot chat-roster__dot'
                    }
                    aria-hidden="true"
                  />
                </span>
                <span className="chat-roster__text">
                  <span className="chat-roster__name">
                    {member.id === userId ? `${member.name} (you)` : member.name}
                  </span>
                  <span className="chat-roster__status">{statusText}</span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {error !== null ? (
        <div className="chat-dialog__state" role="alert">
          <p className="chat-dialog__state-title">Chat could not be unlocked</p>
          <p>{chatErrorMessage(error)}</p>
          <button
            className="button button--quiet"
            type="button"
            onClick={retry}
          >
            Try again
          </button>
        </div>
      ) : loading ? (
        <div className="chat-dialog__state" role="status">
          <p className="chat-dialog__state-title">Unlocking chat…</p>
          <p>Preparing this device&apos;s key and decrypting the latest messages.</p>
        </div>
      ) : null}

      {error === null && !loading && session !== undefined ? (
        messages.length > 0 ? (
          <ol
            className="chat-messages"
            ref={listRef}
            onScroll={handleScroll}
            aria-live="polite"
            aria-label="Encrypted team messages"
          >
            {hasOlder || loadingOlder || olderError !== null || pages.length > 1 ? (
              <li className="chat-history" aria-live="polite">
                {olderError !== null ? (
                  <div className="chat-history__error" role="alert">
                    <span>{chatErrorMessage(olderError)}</span>
                    <button
                      className="chat-history__button"
                      type="button"
                      onClick={requestOlder}
                    >
                      Try again
                    </button>
                  </div>
                ) : loadingOlder ? (
                  <span className="chat-history__status">
                    Loading older messages…
                  </span>
                ) : hasOlder ? (
                  <button
                    className="chat-history__button"
                    type="button"
                    onClick={requestOlder}
                  >
                    Load older messages
                  </button>
                ) : (
                  <span className="chat-history__status">
                    Start of conversation
                  </span>
                )}
              </li>
            ) : null}
            {[...messages, ...ghostItems].map((item) => {
              const isGhost = item.message.id.startsWith('ghost-');
              return (
                <ChatMessageRow
                  key={item.message.id}
                  item={item}
                  isOwn={item.message.senderId === userId}
                  senderOnline={
                    item.message.senderId === userId
                      ? true
                      : presence.get(item.message.senderId)?.online === true
                  }
                  isSending={isGhost}
                />
              );
            })}
          </ol>
        ) : (
          <div className="chat-dialog__state">
            <p className="chat-dialog__state-title">No messages yet</p>
            <p>
              {canWrite
                ? 'Say hello to your team. Messages are encrypted in this browser.'
                : 'Nothing was sent before the event closed.'}
            </p>
          </div>
        )
      ) : null}

      {error === null && !loading && session !== undefined && !canWrite ? (
        <p className="chat-dialog__readonly">
          This event has closed. Team chat is read-only and new messages are
          disabled.
        </p>
      ) : null}

      {error === null && !loading && session !== undefined && canWrite ? (
        <ChatComposer
          autoFocus={autoFocusComposer}
          error={sendError === null ? null : chatErrorMessage(sendError)}
          onSend={sendMessage}
          onGhostSend={handleGhostSend}
          onGhostRemove={handleGhostRemove}
          onUploadAttachments={handleUploadAttachments}
        />
      ) : null}
    </div>
  );
}
