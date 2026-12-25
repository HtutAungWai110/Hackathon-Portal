/** Wait between showing one queued notification toast and the next. */
export const TOAST_QUEUE_DELAY_MS = 2_000;

/** Message toasts move faster than notification slips. */
export const MESSAGE_TOAST_DELAY_MS = 500;

type TimerHandle = ReturnType<typeof setTimeout>;

export type ToastQueue<T> = {
  enqueue: (item: T) => void;
  remove: (predicate: (item: T) => boolean) => void;
  clear: () => void;
  isPending: (predicate: (item: T) => boolean) => boolean;
};

/**
 * A small FIFO gate for toast stores. The first toast is shown immediately so
 * an isolated arrival stays responsive; every later toast waits until the
 * configured interval has passed, even if a burst arrived at the same moment.
 * Pending items make no sound and start no lifetime timers until they are
 * shown.
 */
export function createToastQueue<T>(
  show: (item: T) => void,
  delayMs = TOAST_QUEUE_DELAY_MS,
): ToastQueue<T> {
  let pending: T[] = [];
  let timer: TimerHandle | null = null;

  function pump(): void {
    timer = null;
    const next = pending.shift();
    if (next === undefined) {
      return;
    }
    show(next);
    timer = setTimeout(pump, delayMs);
  }

  return {
    enqueue(item) {
      pending.push(item);
      if (timer === null) {
        pump();
      }
    },

    remove(predicate) {
      pending = pending.filter((item) => !predicate(item));
    },

    clear() {
      pending = [];
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },

    isPending(predicate) {
      return pending.some(predicate);
    },
  };
}
