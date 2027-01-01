import { useEffect, useId, useRef } from 'react';
import { LoaderCircleIcon, SendIcon } from 'lucide-react';

export type PendingChatImage = {
  file: File;
  /** Object URL created for the preview; the owner revokes it. */
  url: string;
};

type ChatImagePreviewDialogProps = {
  open: boolean;
  images: PendingChatImage[];
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onSend: () => void;
};

function fileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Confirmation popup for picked images. Nothing is uploaded until Send, and
 * Cancel throws the selection away. It is a native modal dialog so focus moves
 * in, Tab stays inside, Escape cancels, and focus returns to the attach button.
 */
export function ChatImagePreviewDialog({
  open,
  images,
  busy = false,
  error = null,
  onCancel,
  onSend,
}: ChatImagePreviewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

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

  const countLabel =
    images.length === 1 ? '1 image ready' : `${images.length} images ready`;

  return (
    <dialog
      className="chat-image-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onCancel();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div className="chat-image-dialog__panel">
        <div className="chat-image-dialog__heading">
          <p className="chat-image-dialog__eyebrow">Attach images</p>
          <h2 className="chat-image-dialog__title" id={titleId}>
            Send these images?
          </h2>
          <p className="chat-image-dialog__meta" id={descriptionId}>
            {countLabel} · encrypted on this device before sending
          </p>
        </div>

        {images.length > 0 ? (
          <ul className="chat-image-dialog__grid" aria-label="Picked images">
            {images.map((image) => (
              <li key={image.url} className="chat-image-dialog__item">
                <img
                  className="chat-image-dialog__image"
                  src={image.url}
                  alt={image.file.name}
                />
                <span className="chat-image-dialog__file">
                  <span className="chat-image-dialog__name">
                    {image.file.name}
                  </span>
                  <span className="chat-image-dialog__size">
                    {fileSize(image.file.size)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {error !== null ? (
          <p className="chat-image-dialog__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="chat-image-dialog__actions">
          <button
            className="button button--ghost"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className="button button--primary"
            type="button"
            disabled={busy || images.length === 0}
            onClick={onSend}
          >
            {busy ? (
              <LoaderCircleIcon
                className="chat-composer__spinner"
                aria-hidden="true"
              />
            ) : (
              <SendIcon aria-hidden="true" />
            )}
            {busy ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
