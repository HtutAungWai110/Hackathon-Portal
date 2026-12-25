import { useSyncExternalStore } from 'react';

export type ChatPresenceStatus = {
  userId: string;
  online: boolean;
  lastSeenAt: string | null;
};

export type ChatPresenceMap = ReadonlyMap<string, ChatPresenceStatus>;

let snapshot: ChatPresenceMap = new Map();
const listeners = new Set<() => void>();

function normalizeEntry(value: unknown): ChatPresenceStatus | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.userId !== 'string' || record.userId.length === 0) {
    return null;
  }
  if (typeof record.online !== 'boolean') {
    return null;
  }
  return {
    userId: record.userId,
    online: record.online,
    lastSeenAt: typeof record.lastSeenAt === 'string' ? record.lastSeenAt : null,
  };
}

function publish(next: ChatPresenceMap): void {
  snapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

/** Replace the known presence from the server's connect snapshot. */
export function applyPresenceSnapshot(payload: unknown): void {
  const users = (payload as { users?: unknown } | null)?.users;
  if (!Array.isArray(users)) {
    return;
  }
  const next = new Map<string, ChatPresenceStatus>();
  for (const raw of users) {
    const entry = normalizeEntry(raw);
    if (entry !== null) {
      next.set(entry.userId, entry);
    }
  }
  publish(next);
}

/** Apply one user's online/offline transition. */
export function applyPresenceUpdate(payload: unknown): void {
  const entry = normalizeEntry(payload);
  if (entry === null) {
    return;
  }
  const previous = snapshot.get(entry.userId);
  if (
    previous !== undefined &&
    previous.online === entry.online &&
    previous.lastSeenAt === entry.lastSeenAt
  ) {
    return;
  }
  const next = new Map(snapshot);
  next.set(entry.userId, entry);
  publish(next);
}

/** A dropped socket means nobody's live status can be trusted until reconnect. */
export function markAllPresenceOffline(): void {
  const now = new Date().toISOString();
  let changed = false;
  const next = new Map(snapshot);
  for (const [userId, entry] of next) {
    if (entry.online) {
      next.set(userId, { ...entry, online: false, lastSeenAt: now });
      changed = true;
    }
  }
  if (changed) {
    publish(next);
  }
}

/** Clear presence when signing out or switching accounts. */
export function resetPresence(): void {
  if (snapshot.size === 0) {
    return;
  }
  publish(new Map());
}

const getSnapshot = (): ChatPresenceMap => snapshot;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useChatPresence(): ChatPresenceMap {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Human readable status for a roster row and avatar tooltip. */
export function presenceLabel(status: ChatPresenceStatus | undefined): string {
  if (status?.online === true) {
    return 'Online';
  }
  if (status?.lastSeenAt === null || status?.lastSeenAt === undefined) {
    return 'Offline';
  }
  const seen = Date.parse(status.lastSeenAt);
  if (!Number.isFinite(seen)) {
    return 'Offline';
  }
  const elapsed = Math.max(0, Date.now() - seen);
  if (elapsed < 60_000) {
    return 'Last seen just now';
  }
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) {
    return `Last seen ${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `Last seen ${hours}h ago`;
  }
  const date = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(new Date(seen));
  return `Last seen ${date}`;
}
