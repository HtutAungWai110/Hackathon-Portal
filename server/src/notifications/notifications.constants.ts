/** The BullMQ queue name for the notifications module. */
export const NOTIFICATION_QUEUE = 'notifications';

/** The socket room a signed in user's sockets join. Rooms are joined by the
 *  gateway after its auth middleware accepts the JWT. */
export function userSocketRoom(userId: string): string {
  return `user:${userId}`;
}

/** The server heartbeat cadence for every authenticated socket connection. */
export const HEARTBEAT_INTERVAL_MS = 15_000;
export const HEARTBEAT_EVENT = 'heartbeat';
/** The client acknowledges each heartbeat so presence can expire dead sockets. */
export const HEARTBEAT_ACK_EVENT = 'heartbeat:ack';
export const HEARTBEAT_TIMEOUT_MS = HEARTBEAT_INTERVAL_MS * 3;

/** Presence snapshots and updates sent to approved teammates. */
export const PRESENCE_SNAPSHOT_EVENT = 'presence:snapshot';
export const PRESENCE_UPDATE_EVENT = 'presence:update';
