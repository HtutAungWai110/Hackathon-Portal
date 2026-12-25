import { Outlet } from 'react-router';
import { ChatWindows } from '../features/chat/ChatWindows';
import { useChatInboxSocket } from '../features/chat/use-chat-inbox';
import { useSession } from '../features/auth/session';
import { NotificationToaster } from '../features/notifications/NotificationToaster';
import { useNotificationSocket } from '../features/notifications/use-notification-socket';

/**
 * The frame every route renders inside. The socket lives here rather than in
 * the nav, so a navigation neither drops the connection nor cuts a toast
 * short; the bell, the chat inbox, and the toaster all read what it writes.
 * Floating chat windows also mount here so they survive navigation.
 */
export function AppShell() {
  const session = useSession();
  const userId = session.data?.user?.id ?? null;
  useNotificationSocket(userId);
  useChatInboxSocket(userId);

  return (
    <>
      <Outlet />
      <NotificationToaster />
      <ChatWindows />
    </>
  );
}
