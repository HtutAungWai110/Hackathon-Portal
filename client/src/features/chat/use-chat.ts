import { useEffect, useSyncExternalStore } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { ApiError } from '../../lib/api-client';
import {
  acquireRealtimeSocket,
  getLastHeartbeatAt,
  releaseRealtimeSocket,
  subscribeHeartbeat,
} from '../../lib/realtime-socket';
import { pushMessage } from '../messages/message-store';
import { teamKeys } from '../hackathon/team-api';
import {
  chatKeys,
  createChatEpoch,
  createTeamChat,
  getTeamChatMessages,
  getTeamChatState,
  sendChatMessage,
  type ChatEpoch,
  type ChatMessage,
  type ChatState,
} from './chat-api';
import { ensureChatDevice, type ChatDeviceHandle } from './chat-device';
import {
  decryptChatMessage,
  encryptChatMessage,
  generateGroupKey,
  unwrapGroupKey,
  wrapGroupKey,
} from './chat-crypto';
import {
  attachmentPathsOf,
  decodeChatPayload,
  encodeOutgoingMessage,
  type OutgoingChatMessage,
} from './chat-payload';
import {
  saveDecryptedMessages,
  type DecryptedChatMessage,
} from './chat-cache';

export type { DecryptedChatMessage } from './chat-cache';

export type ChatSession = {
  state: ChatState;
  messages: DecryptedChatMessage[];
  nextCursor: string | null;
  epochKeys: Map<string, CryptoKey>;
  latestEpochId: string | null;
  latestEpochKey: CryptoKey | null;
};

export type DecryptedChatPage = {
  messages: DecryptedChatMessage[];
  nextCursor: string | null;
};

const CHAT_PAGE_SIZE = 25;

/** Crypto and storage failures are plain Errors; surface their real message. */
export function chatErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return 'Something went wrong. Try again.';
}

export async function unlockEpochKeys(
  state: ChatState,
  device: ChatDeviceHandle,
): Promise<Map<string, CryptoKey>> {
  const keys = new Map<string, CryptoKey>();
  const devicesById = new Map(state.devices.map((row) => [row.id, row]));
  const epochsById = new Map(state.epochs.map((row) => [row.id, row]));

  for (const envelope of state.envelopes) {
    if (envelope.recipientDeviceId !== device.id) {
      continue;
    }
    const epoch = epochsById.get(envelope.epochId);
    const creator = epoch === undefined
      ? undefined
      : devicesById.get(epoch.creatorDeviceId);
    if (epoch === undefined || creator === undefined) {
      continue;
    }
    try {
      const groupKey = await unwrapGroupKey({
        recipientPrivateKey: device.privateKey,
        channelId: state.channel.id,
        senderDeviceId: epoch.creatorDeviceId,
        recipientDeviceId: device.id,
        senderPublicKey: creator.publicKey,
        iv: envelope.iv,
        ciphertext: envelope.ciphertext,
      });
      keys.set(epoch.id, groupKey);
    } catch {
      // Leave this epoch locked; the UI reports only the affected messages.
    }
  }
  return keys;
}

async function decryptMessages(
  channelId: string,
  messages: ChatMessage[],
  keys: Map<string, CryptoKey>,
): Promise<DecryptedChatMessage[]> {
  return Promise.all(
    messages.map(async (message): Promise<DecryptedChatMessage> => {
      const groupKey = keys.get(message.epochId);
      if (groupKey === undefined) {
        return {
          message,
          text: null,
          gif: null,
          images: [],
          files: [],
          decryptionFailed: false,
        };
      }
      try {
        const raw = await decryptChatMessage({
          groupKey,
          channelId,
          epochId: message.epochId,
          senderId: message.senderId,
          senderDeviceId: message.senderDeviceId,
          iv: message.iv,
          ciphertext: message.ciphertext,
        });
        const decoded = decodeChatPayload(raw);
        return {
          message,
          text: decoded.text,
          gif: decoded.gif,
          images: decoded.images,
          files: decoded.files,
          decryptionFailed: false,
        };
      } catch {
        return {
          message,
          text: null,
          gif: null,
          images: [],
          files: [],
          decryptionFailed: true,
        };
      }
    }),
  );
}

async function loadChatSession(input: {
  eventId: string;
  teamId: string;
  userId: string;
  device: ChatDeviceHandle;
  canWrite: boolean;
}): Promise<ChatSession> {
  const { eventId, teamId, userId, device, canWrite } = input;
  let state = await getTeamChatState(eventId, teamId, device.id);
  let keys = await unlockEpochKeys(state, device);

  const latest = state.epochs[0] ?? null;
  const needsNewEpoch = latest === null || !keys.has(latest.id);

  // A new member device has no key for the current epoch. Any approved member
  // can publish the next one, wrapped for every registered device, so the team
  // continues on a key the newcomer can actually use.
  if (canWrite && needsNewEpoch) {
    const groupKey = await generateGroupKey();
    const envelopes = await Promise.all(
      state.devices.map(async (row) => {
        const wrapped = await wrapGroupKey({
          groupKey,
          senderPrivateKey: device.privateKey,
          channelId: state.channel.id,
          senderDeviceId: device.id,
          recipientDeviceId: row.id,
          recipientPublicKey: row.publicKey,
        });
        return { recipientDeviceId: row.id, ...wrapped };
      }),
    );
    await createChatEpoch(eventId, teamId, {
      deviceId: device.id,
      envelopes,
    });
    state = await getTeamChatState(eventId, teamId, device.id);
    keys = await unlockEpochKeys(state, device);
  }

  const fresh = await decryptMessages(state.channel.id, state.messages, keys);
  const messages = saveDecryptedMessages(
    userId,
    state.channel.id,
    fresh,
  );
  const currentEpoch = state.epochs[0] ?? null;
  return {
    state,
    messages,
    nextCursor: state.nextCursor,
    epochKeys: keys,
    latestEpochId: currentEpoch?.id ?? null,
    latestEpochKey:
      currentEpoch === null ? null : (keys.get(currentEpoch.id) ?? null),
  };
}

export type ChatLatestSnapshot = {
  messages: DecryptedChatMessage[];
  lastMessageId: string | null;
  lastText: string | null;
};

/**
 * Pull and decrypt the latest server page for an inbox preview without
 * creating an epoch or marking anything read. Every decrypted row is cached so
 * older local history stays merged and unread counts can be computed.
 */
export async function fetchChatLatestSnapshot(input: {
  eventId: string;
  teamId: string;
  channelId: string;
  device: ChatDeviceHandle;
}): Promise<ChatLatestSnapshot> {
  const state = await getTeamChatState(
    input.eventId,
    input.teamId,
    input.device.id,
  );
  if (state.channel.id !== input.channelId) {
    return { messages: [], lastMessageId: null, lastText: null };
  }
  const keys = await unlockEpochKeys(state, input.device);
  const messages = await decryptMessages(
    state.channel.id,
    state.messages,
    keys,
  );
  const latest = messages[messages.length - 1] ?? null;
  return {
    messages,
    lastMessageId: latest?.message.id ?? null,
    lastText: latest?.text ?? null,
  };
}

/** The signed in account's browser device key, registered once per session. */
export function chatDeviceKey(userId: string) {
  return ['chat-device', userId] as const;
}

export function useChatDevice(userId: string | null) {
  return useQuery({
    queryKey: chatDeviceKey(userId ?? ''),
    queryFn: () => {
      if (userId === null) {
        throw new Error('Sign in to use team chat.');
      }
      return ensureChatDevice(userId);
    },
    enabled: userId !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  });
}

/** Leader-only creation of a team's single chat channel. */
export function useCreateTeamChat(eventId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      teamId,
    }: {
      teamId: string;
      teamName: string;
    }) => createTeamChat(eventId, teamId),
    onSuccess: (_channel, variables) => {
      pushMessage({
        tone: 'success',
        title: 'Team chat created',
        body: `${variables.teamName} now has an encrypted chat for approved members.`,
      });
      void queryClient.invalidateQueries({ queryKey: teamKeys.all });
      void queryClient.invalidateQueries({ queryKey: chatKeys.all });
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Could not create team chat',
        body: chatErrorMessage(error),
      });
    },
  });
}

async function sendEncryptedMessage(input: {
  eventId: string;
  teamId: string;
  userId: string;
  device: ChatDeviceHandle;
  session: ChatSession;
  message: OutgoingChatMessage;
}): Promise<ChatMessage> {
  const { session, device } = input;
  if (session.latestEpochId === null || session.latestEpochKey === null) {
    throw new Error(
      'This device could not unlock the current chat key. Reload the chat and try again.',
    );
  }
  const plaintext = encodeOutgoingMessage(input.message);
  const filePath = attachmentPathsOf(input.message);
  const encrypted = await encryptChatMessage({
    groupKey: session.latestEpochKey,
    plaintext,
    channelId: session.state.channel.id,
    epochId: session.latestEpochId,
    senderId: input.userId,
    senderDeviceId: device.id,
  });
  return sendChatMessage(input.eventId, input.teamId, {
    deviceId: device.id,
    epochId: session.latestEpochId,
    iv: encrypted.iv,
    ciphertext: encrypted.ciphertext,
    ...(filePath.length > 0 ? { filePath } : {}),
  });
}

export function useTeamChat(input: {
  eventId: string;
  teamId: string;
  channelId: string;
  userId: string | null;
  canWrite: boolean;
}) {
  const { eventId, teamId, channelId, userId, canWrite } = input;
  const queryClient = useQueryClient();
  const deviceQuery = useChatDevice(userId);
  const device = deviceQuery.data ?? null;
  const deviceId = device?.id ?? null;
  const sessionKey = chatKeys.session(eventId, teamId, deviceId ?? '');
  const messagesKey = chatKeys.messages(eventId, teamId, deviceId ?? '');
  const sessionQuery = useQuery({
    queryKey: sessionKey,
    queryFn: () => {
      if (device === null) {
        throw new Error('Chat device is not ready.');
      }
      if (userId === null) {
        throw new Error('Sign in to use team chat.');
      }
      return loadChatSession({
        eventId,
        teamId,
        userId,
        device,
        canWrite,
      });
    },
    enabled: device !== null && eventId.length > 0 && teamId.length > 0,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  const messagesQuery = useInfiniteQuery({
    queryKey: messagesKey,
    queryFn: async ({ pageParam }): Promise<DecryptedChatPage> => {
      const currentDevice = deviceQuery.data;
      const session = queryClient.getQueryData<ChatSession>(sessionKey);
      if (currentDevice === undefined || session === undefined) {
        throw new Error('Chat is still unlocking. Try again in a moment.');
      }
      if (userId === null) {
        throw new Error('Sign in to use team chat.');
      }
      if (pageParam === null) {
        return { messages: session.messages, nextCursor: session.nextCursor };
      }
      const page = await getTeamChatMessages(
        eventId,
        teamId,
        currentDevice.id,
        { before: pageParam, limit: CHAT_PAGE_SIZE },
      );
      const messages = await decryptMessages(
        session.state.channel.id,
        page.messages,
        session.epochKeys,
      );
      saveDecryptedMessages(userId, session.state.channel.id, messages);
      return {
        messages,
        nextCursor: page.nextCursor,
      };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled:
      device !== null &&
      sessionQuery.data !== undefined &&
      eventId.length > 0 &&
      teamId.length > 0,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (deviceId === null) {
      return;
    }
    const socket = acquireRealtimeSocket();
    const key = chatKeys.session(eventId, teamId, deviceId);
    const pagesKey = chatKeys.messages(eventId, teamId, deviceId);
    const refresh = () => {
      void queryClient
        .invalidateQueries({ queryKey: key })
        .then(() => queryClient.invalidateQueries({ queryKey: pagesKey }));
    };
    const onMessage = (message: ChatMessage) => {
      if (message.channelId === channelId) {
        refresh();
      }
    };
    const onEpoch = (epoch: ChatEpoch) => {
      if (epoch.channelId === channelId) {
        refresh();
      }
    };
    socket.on('chat:message', onMessage);
    socket.on('chat:epoch', onEpoch);
    socket.on('connect', refresh);
    return () => {
      socket.off('chat:message', onMessage);
      socket.off('chat:epoch', onEpoch);
      socket.off('connect', refresh);
      releaseRealtimeSocket();
    };
  }, [channelId, deviceId, eventId, queryClient, teamId]);

  const sendMutation = useMutation({
    mutationFn: async (outgoing: OutgoingChatMessage) => {
      const currentDevice = deviceQuery.data;
      if (currentDevice === undefined) {
        throw new Error('Chat device is not ready.');
      }
      if (userId === null) {
        throw new Error('Sign in to send messages.');
      }
      const current = sessionQuery.data;
      if (current === undefined) {
        throw new Error('Chat is still unlocking. Try again in a moment.');
      }
      try {
        return await sendEncryptedMessage({
          eventId,
          teamId,
          userId,
          device: currentDevice,
          session: current,
          message: outgoing,
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          const refreshed = await sessionQuery.refetch();
          const fresh = refreshed.data;
          if (
            fresh !== undefined &&
            fresh.latestEpochKey !== null &&
            fresh.latestEpochId !== null
          ) {
            return sendEncryptedMessage({
              eventId,
              teamId,
              userId,
              device: currentDevice,
              session: fresh,
              message: outgoing,
            });
          }
        }
        throw error;
      }
    },
    onSuccess: (message, outgoing) => {
      if (userId !== null) {
        const decoded = decodeChatPayload(encodeOutgoingMessage(outgoing));
        saveDecryptedMessages(userId, channelId, [
          {
            message,
            text: decoded.text,
            gif: decoded.gif,
            images: decoded.images,
            files: decoded.files,
            decryptionFailed: false,
          },
        ]);
      }
      if (deviceId !== null) {
        void queryClient
          .invalidateQueries({
            queryKey: chatKeys.session(eventId, teamId, deviceId),
          })
          .then(() =>
            queryClient.invalidateQueries({
              queryKey: chatKeys.messages(eventId, teamId, deviceId),
            }),
          );
      }
    },
    onError: (error) => {
      pushMessage({
        tone: 'error',
        title: 'Message not sent',
        body: chatErrorMessage(error),
      });
    },
  });

  const lastHeartbeatAt = useSyncExternalStore(
    subscribeHeartbeat,
    getLastHeartbeatAt,
    getLastHeartbeatAt,
  );

  return {
    deviceQuery,
    sessionQuery,
    messagesQuery,
    lastHeartbeatAt,
    sendMessage: sendMutation.mutateAsync,
    sending: sendMutation.isPending,
    sendError: sendMutation.error,
  };
}
