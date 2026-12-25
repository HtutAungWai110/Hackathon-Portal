import { create } from 'zustand';
import { playAlertSound, type AlertSound } from '../../lib/alert-sounds';
import {
  createToastQueue,
  MESSAGE_TOAST_DELAY_MS,
} from '../../lib/toast-queue';

export type MessageTone = 'success' | 'error' | 'message';

export type QueuedMessage = {
  id: string;
  tone: MessageTone;
  /** The headline, short enough to read at a glance. */
  title: string;
  /** The detail, usually the event that changed or the server's reason. */
  body: string | null;
  /** Milliseconds on screen before it dismisses itself. */
  duration: number;
  /** Alert played when this message reaches the visible stack. */
  sound: AlertSound | null;
};

export type MessageInput = {
  tone: MessageTone;
  title: string;
  body?: string;
  /** Overrides the tone's default lifetime. */
  duration?: number;
  /** Optional sound for an incoming chat message or notice. */
  sound?: AlertSound;
};

/** A receipt can go quickly; a failure is worth reading twice. */
const DEFAULT_DURATION: Record<MessageTone, number> = {
  success: 5_000,
  error: 9_000,
  message: 7_000,
};

/** Enough for a burst of actions without covering the page. */
const MAX_MESSAGES = 4;

let nextId = 0;

type MessageState = {
  /** Newest first, because the stack renders from the top down. */
  messages: QueuedMessage[];
  dismiss: (id: string) => void;
  clear: () => void;
};

/**
 * The global message queue. It lives in a store rather than a context so a
 * mutation hook can report its outcome without being inside a provider, which
 * is exactly where most of these messages are raised.
 *
 * Messages are not deduplicated: two saves that fail for the same reason are
 * two failures, and hiding the second one would be a lie.
 */
export const useMessageStore = create<MessageState>()((set) => ({
  messages: [],

  dismiss: (id) => {
    set((state) => ({
      messages: state.messages.filter((message) => message.id !== id),
    }));
  },

  clear: () => {
    set({ messages: [] });
  },
}));

const messageQueue = createToastQueue<QueuedMessage>(
  (message) => {
    // The oldest message leaves when the cap is reached; its card unmounts,
    // which also clears the timer it was holding.
    useMessageStore.setState((state) => ({
      messages: [message, ...state.messages].slice(0, MAX_MESSAGES),
    }));
    if (message.sound !== null) {
      playAlertSound(message.sound);
    }
  },
  MESSAGE_TOAST_DELAY_MS,
);

/**
 * The way a non component reaches the queue: `useMessageStore.getState()` is
 * stable, so a mutation callback or a plain module can push a message without
 * subscribing to the stack. Messages are released one every 0.5 seconds.
 */
export function pushMessage(input: MessageInput): string {
  const id = `message-${(nextId += 1)}`;
  const message: QueuedMessage = {
    id,
    tone: input.tone,
    title: input.title,
    body: input.body ?? null,
    duration: input.duration ?? DEFAULT_DURATION[input.tone],
    sound: input.sound ?? null,
  };
  messageQueue.enqueue(message);
  return id;
}

/** Clear waiting and visible messages when the signed in account changes. */
export function clearMessages(): void {
  messageQueue.clear();
  useMessageStore.getState().clear();
}
