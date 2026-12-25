import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  acquireRealtimeSocket,
  releaseRealtimeSocket,
} from '../../lib/realtime-socket';
import { clearMessages, pushMessage } from '../messages/message-store';
import {
  chatKeys,
  listChatChannels,
  listChatNotices,
  markChatNoticeRead,
  type ChatChannelSummary,
  type ChatMessage,
  type ChatNotice,
} from './chat-api';
import {
  cachedMessageText,
  countUnreadMessages,
  latestUnreadText,
  saveDecryptedMessages,
  useChatCacheRevision,
} from './chat-cache';
import {
  applyPresenceSnapshot,
  applyPresenceUpdate,
  markAllPresenceOffline,
  resetPresence,
} from './chat-presence';
import { ensureChatDevice, type ChatDeviceHandle } from './chat-device';
import {
  chatDeviceKey,
  chatErrorMessage,
  fetchChatLatestSnapshot,
} from './use-chat';

/** The signed in user's approved team chats. */
export function useChatChannels(userId: string | null) {
  return useQuery({
    queryKey: chatKeys.channels(userId ?? ''),
    queryFn: () => listChatChannels(),
    enabled: userId !== null,
    staleTime: 10_000,
    retry: false,
  });
}

/** Unread chat-only notices for the chat icon and inbox. */
export function useChatNotices(userId: string | null) {
  return useQuery({
    queryKey: chatKeys.notices(userId ?? ''),
    queryFn: () => listChatNotices(),
    enabled: userId !== null,
    staleTime: 10_000,
    retry: false,
  });
}

export function useMarkChatNoticeRead(userId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (noticeId: string) => markChatNoticeRead(noticeId),
    onSuccess: () => {
      if (userId !== null) {
        void queryClient.invalidateQueries({
          queryKey: chatKeys.notices(userId),
        });
      }
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not open chat notice',
        body: chatErrorMessage(error),
      });
    },
  });
}

export type ChatChannelPreview = {
  text: string | null;
  unreadCount: number;
  unreadText: string | null;
};

/**
 * Decrypt the latest page for an inbox row when it is not already cached. A
 * member without the latest epoch key still gets the read-state count from
 * cached text; the row falls back to its generic unseen copy.
 */
export function useChatChannelPreview(
  userId: string,
  channel: ChatChannelSummary,
  device: ChatDeviceHandle | null,
): ChatChannelPreview {
  useChatCacheRevision();
  const lastMessage = channel.lastMessage;
  const lastMessageId = lastMessage?.id ?? null;
  const cached =
    lastMessageId === null
      ? null
      : cachedMessageText(userId, channel.id, lastMessageId);
  const query = useQuery({
    queryKey: chatKeys.preview(userId, channel.id, lastMessageId ?? ''),
    queryFn: async () => {
      if (device === null || lastMessageId === null) {
        return null;
      }
      const snapshot = await fetchChatLatestSnapshot({
        eventId: channel.eventId,
        teamId: channel.teamId,
        channelId: channel.id,
        device,
      });
      if (snapshot.messages.length > 0) {
        saveDecryptedMessages(userId, channel.id, snapshot.messages);
      }
      if (snapshot.lastMessageId !== lastMessageId) {
        return null;
      }
      return snapshot.lastText;
    },
    enabled:
      userId.length > 0 &&
      device !== null &&
      lastMessageId !== null &&
      cached === null,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const unreadCount = countUnreadMessages(userId, channel.id, lastMessage);
  const unreadText = unreadCount > 0 ? latestUnreadText(userId, channel.id) : null;
  return {
    text: cached ?? query.data ?? null,
    unreadCount,
    unreadText,
  };
}

/**
 * Realtime updates for the chat inbox: incoming ciphertext refreshes the
 * channel list, chat notices refresh the notice list, and read marks update
 * every open tab. Chat traffic never touches the normal notification inbox.
 */
export function useChatInboxSocket(userId: string | null) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (userId === null) {
      return;
    }
    const socket = acquireRealtimeSocket();
    const refreshChannels = () => {
      void queryClient.invalidateQueries({
        queryKey: chatKeys.channels(userId),
      });
    };
    const refreshNotices = () => {
      void queryClient.invalidateQueries({
        queryKey: chatKeys.notices(userId),
      });
    };
    let active = true;
    let toastChain = Promise.resolve();

    const buildMessageToast = async (
      message: ChatMessage,
    ): Promise<{
      tone: 'message';
      title: string;
      body: string;
      sound: 'message';
    }> => {
      let channel = queryClient
        .getQueryData<ChatChannelSummary[]>(chatKeys.channels(userId))
        ?.find((row) => row.id === message.channelId);
      if (channel === undefined) {
        try {
          const channels = await queryClient.fetchQuery({
            queryKey: chatKeys.channels(userId),
            queryFn: listChatChannels,
          });
          channel = channels.find((row) => row.id === message.channelId);
        } catch {
          channel = undefined;
        }
      }
      const fallback = {
        tone: 'message' as const,
        title: message.sender.name,
        body: 'New encrypted message in team chat.',
        sound: 'message' as const,
      };
      if (channel === undefined) {
        return fallback;
      }
      try {
        const device = await queryClient.fetchQuery({
          queryKey: chatDeviceKey(userId),
          queryFn: () => ensureChatDevice(userId),
          staleTime: Number.POSITIVE_INFINITY,
          gcTime: 0,
          retry: false,
        });
        const snapshot = await fetchChatLatestSnapshot({
          eventId: channel.eventId,
          teamId: channel.teamId,
          channelId: channel.id,
          device,
        });
        if (snapshot.messages.length > 0) {
          saveDecryptedMessages(userId, channel.id, snapshot.messages);
        }
        const match = snapshot.messages.find(
          (item) => item.message.id === message.id,
        );
        return {
          tone: 'message',
          title: `${message.sender.name} · ${channel.teamName}`,
          body: match?.text ?? fallback.body,
          sound: 'message',
        };
      } catch {
        return {
          ...fallback,
          title: `${message.sender.name} · ${channel.teamName}`,
        };
      }
    };

    const onMessage = (message: ChatMessage) => {
      refreshChannels();
      if (message.senderId === userId) {
        return;
      }
      // Decrypt and enqueue in arrival order so a burst keeps its sequence.
      toastChain = toastChain
        .then(async () => {
          const toast = await buildMessageToast(message);
          if (active) {
            pushMessage(toast);
          }
        })
        .catch(() => {
          if (active) {
            pushMessage({
              tone: 'message',
              title: message.sender.name,
              body: 'New encrypted message in team chat.',
              sound: 'message',
            });
          }
        });
    };
    const onNotice = (notice: ChatNotice) => {
      refreshNotices();
      refreshChannels();
      pushMessage({
        tone: 'message',
        title: `${notice.teamName} · Chat notice`,
        body: notice.message,
        sound: 'message',
      });
    };
    const onNoticeRead = () => {
      refreshNotices();
    };
    const onEpoch = () => {
      refreshChannels();
    };
    const onPresenceSnapshot = (payload: unknown) => {
      applyPresenceSnapshot(payload);
    };
    const onPresenceUpdate = (payload: unknown) => {
      applyPresenceUpdate(payload);
    };
    const onPresenceDisconnect = () => {
      markAllPresenceOffline();
    };
    const onConnect = () => {
      refreshChannels();
      refreshNotices();
    };
    socket.on('chat:message', onMessage);
    socket.on('chat:notice', onNotice);
    socket.on('chat:noticeRead', onNoticeRead);
    socket.on('chat:epoch', onEpoch);
    socket.on('presence:snapshot', onPresenceSnapshot);
    socket.on('presence:update', onPresenceUpdate);
    socket.on('disconnect', onPresenceDisconnect);
    socket.on('connect', onConnect);
    return () => {
      active = false;
      socket.off('chat:message', onMessage);
      socket.off('chat:notice', onNotice);
      socket.off('chat:noticeRead', onNoticeRead);
      socket.off('chat:epoch', onEpoch);
      socket.off('presence:snapshot', onPresenceSnapshot);
      socket.off('presence:update', onPresenceUpdate);
      socket.off('disconnect', onPresenceDisconnect);
      socket.off('connect', onConnect);
      releaseRealtimeSocket();
      resetPresence();
      clearMessages();
    };
  }, [queryClient, userId]);
}
