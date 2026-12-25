import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  acquireRealtimeSocket,
  releaseRealtimeSocket,
} from '../../lib/realtime-socket';
import {
  notificationKeys,
  type Notification,
  type NotificationsPage,
} from './notifications-api';
import {
  clearNotificationToasts,
  dismissNotificationToasts,
  pushNotificationToast,
} from './notification-toast-store';
import { readNotificationIds, saveReadIds } from './read-marks';
import { markCachedNotificationsRead, saveNotificationsToCache } from './notification-cache';
import { markRowsRead } from './use-notifications';

/**
 * The realtime half of the inbox: while the user is online, new rows arrive
 * here the moment the server creates them, and marking them read on one tab
 * marks them read on every tab (the server broadcasts the change back).
 *
 * While there is no user the effect is off; the REST query in
 * `useUnreadNotifications` is the backstop. The token for the handshake is
 * read fresh from the cookie on every reconnect attempt, and a stale one is
 * refreshed through the normal rotation path first.
 */
export function useNotificationSocket(userId: string | null) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (userId === null) {
      return;
    }

    const socket = acquireRealtimeSocket();

    const onNew = (row: Notification) => {
      const alreadyRead = readNotificationIds().has(row.id);
      const normalized = { ...row, read: alreadyRead || row.read };
      saveNotificationsToCache([normalized]);
      if (!alreadyRead && document.visibilityState === 'visible') {
        pushNotificationToast(row);
      }
      queryClient.setQueriesData<NotificationsPage>(
        { queryKey: notificationKeys.unread() },
        (old) => {
          if (old === undefined) {
            void queryClient.invalidateQueries({
              queryKey: notificationKeys.unread(),
            });
            return old;
          }
          return {
            ...old,
            items: [{ ...normalized, read: alreadyRead || row.read }, ...old.items],
            unreadCount: alreadyRead ? old.unreadCount : old.unreadCount + 1,
          };
        },
      );
    };

    const onRead = ({
      ids,
      unreadCount,
    }: {
      ids: string[];
      unreadCount: number;
    }) => {
      saveReadIds(ids);
      markCachedNotificationsRead(ids);
      dismissNotificationToasts(ids);
      queryClient.setQueriesData<NotificationsPage>(
        { queryKey: notificationKeys.unread() },
        (old) =>
          old === undefined
            ? old
            : { ...old, items: markRowsRead(old.items, ids), unreadCount },
      );
    };

    const onUnreadCount = ({ count }: { count: number }) => {
      queryClient.setQueriesData<NotificationsPage>(
        { queryKey: notificationKeys.unread() },
        (old) => (old === undefined ? old : { ...old, unreadCount: count }),
      );
    };

    socket.on('notification:new', onNew);
    socket.on('notification:read', onRead);
    socket.on('notification:unreadCount', onUnreadCount);

    return () => {
      socket.off('notification:new', onNew);
      socket.off('notification:read', onRead);
      socket.off('notification:unreadCount', onUnreadCount);
      releaseRealtimeSocket();
      // The next connection may belong to another account; its notices are
      // not this one's, so nothing from this session stays on screen.
      clearNotificationToasts();
    };
  }, [userId, queryClient]);
}
