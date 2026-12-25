import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSession } from '../auth/session';
import { ChatPopup } from './ChatPopup';
import { useChatWindowStore } from './chat-window-store';

/**
 * Mounts every floating team chat window at the app shell level, above the
 * router's pages, so a conversation keeps its transcript through navigation.
 */
export function ChatWindows() {
  const session = useSession();
  const userId = session.data?.user?.id ?? null;
  const windows = useChatWindowStore((state) => state.windows);
  const clearOwner = useChatWindowStore((state) => state.clearOwner);
  const previousUserId = useRef<string | null>(userId);

  // A window belongs to the account that opened it. Signing out or switching
  // accounts closes the previous account's windows instead of leaving them
  // able to resurface on a later sign in.
  useEffect(() => {
    const previous = previousUserId.current;
    if (previous !== null && previous !== userId) {
      clearOwner(previous);
    }
    previousUserId.current = userId;
  }, [clearOwner, userId]);

  const visible =
    userId === null
      ? []
      : windows.filter((window) => window.ownerId === userId);

  if (userId === null || visible.length === 0) {
    return null;
  }

  return createPortal(
    <>
      {visible.map((window) => (
        <ChatPopup key={window.id} window={window} userId={userId} />
      ))}
    </>,
    document.body,
  );
}
