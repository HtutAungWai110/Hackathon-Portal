import { io, type Socket } from 'socket.io-client';
import { currentAccessToken, refreshSession } from './api-client';
import { API_URL } from './api-config';

let socket: Socket | null = null;
let references = 0;
let lastHeartbeatAt: number | null = null;
const heartbeatListeners = new Set<() => void>();

function setLastHeartbeatAt(value: number | null): void {
  if (lastHeartbeatAt === value) {
    return;
  }
  lastHeartbeatAt = value;
  for (const listener of heartbeatListeners) {
    listener();
  }
}

function readHeartbeatAt(payload: unknown): number {
  if (typeof payload === 'object' && payload !== null) {
    const at = (payload as { at?: unknown }).at;
    if (typeof at === 'string') {
      const parsed = Date.parse(at);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return Date.now();
}

/**
 * One authenticated realtime connection per tab, shared by the notification
 * inbox and team chat. The handshake token is read fresh on every reconnect
 * attempt so a rotated access token is picked up without a reload.
 */
export function acquireRealtimeSocket(): Socket {
  if (socket === null) {
    const created = io(API_URL, {
      withCredentials: true,
      auth: (cb) => {
        void (async () => {
          let token = currentAccessToken();
          if (token === null) {
            await refreshSession();
            token = currentAccessToken();
          }
          cb({ token });
        })();
      },
    });
    created.on('heartbeat', (payload: unknown) => {
      setLastHeartbeatAt(readHeartbeatAt(payload));
      // Acknowledge the server heartbeat so presence stays online and dead
      // sockets are expired by the server watchdog.
      created.emit('heartbeat:ack');
    });
    created.on('disconnect', () => {
      setLastHeartbeatAt(null);
    });
    socket = created;
  }
  references += 1;
  return socket;
}

export function releaseRealtimeSocket(): void {
  references = Math.max(0, references - 1);
  if (references === 0 && socket !== null) {
    socket.disconnect();
    socket = null;
    setLastHeartbeatAt(null);
  }
}

export function subscribeHeartbeat(listener: () => void): () => void {
  heartbeatListeners.add(listener);
  return () => {
    heartbeatListeners.delete(listener);
  };
}

export function getLastHeartbeatAt(): number | null {
  return lastHeartbeatAt;
}
