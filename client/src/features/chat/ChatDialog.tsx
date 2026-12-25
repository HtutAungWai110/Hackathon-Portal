import { useEffect, useId, useRef } from 'react';
import { ChatConversation } from './ChatConversation';
import './chat.css';

type ChatDialogProps = {
  open: boolean;
  eventId: string;
  teamId: string;
  teamName: string;
  channelId: string;
  userId: string | null;
  canWrite: boolean;
  onClose: () => void;
};

/**
 * Native modal shell for team chat. The conversation only mounts while open,
 * so its device key, socket subscription, and decrypted snapshot are released
 * as soon as the dialog closes.
 */
export function ChatDialog({
  open,
  eventId,
  teamId,
  teamName,
  channelId,
  userId,
  canWrite,
  onClose,
}: ChatDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      className="chat-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      {open && userId !== null && channelId.length > 0 ? (
        <ChatConversation
          titleId={titleId}
          eventId={eventId}
          teamId={teamId}
          teamName={teamName}
          channelId={channelId}
          userId={userId}
          canWrite={canWrite}
          onClose={onClose}
        />
      ) : null}
    </dialog>
  );
}
