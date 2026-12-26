import { useRef, useState } from 'react';
import { XIcon } from 'lucide-react';
import './chat.css';

type ChatEditDialogProps = {
  open: boolean;
  onClose: () => void;
  initialName: string;
  onSave: (name: string, avatarFile: File | null) => void;
};

/**
 * Leader-only dialog for renaming the chat channel and uploading its avatar.
 */
export function ChatEditDialog({
  open,
  onClose,
  initialName,
  onSave,
}: ChatEditDialogProps) {
  const [name, setName] = useState(initialName);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleSave(event: React.FormEvent): void {
    event.preventDefault();
    onSave(name, avatarFile);
  }

  function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0] ?? null;
    setAvatarFile(file);
  }

  function handleRemoveAvatar(): void {
    setAvatarFile(null);
  }

  return (
    open ? (
      <div
        className="chat-edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Edit chat"
      >
        <div className="chat-edit-dialog__overlay" onClick={onClose} />
        <form className="chat-edit-dialog__panel" onSubmit={handleSave}>
          <button
            className="chat-edit-dialog__close"
            type="button"
            aria-label="Close edit dialog"
            onClick={onClose}
          >
            <XIcon aria-hidden="true" />
          </button>

          <h2 className="chat-edit-dialog__title">Edit chat</h2>

          <div className="chat-edit-field">
            <label className="chat-edit-field__label">Chat name</label>
            <input
              ref={inputRef}
              className="chat-edit-field__input"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
          </div>

          <div className="chat-edit-field">
            <label className="chat-edit-field__label">Avatar image</label>
            <input
              className="chat-edit-field__input"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
              onChange={handleAvatarChange}
            />
            {avatarFile !== null ? (
              <button
                className="chat-edit-field__remove"
                type="button"
                onClick={handleRemoveAvatar}
              >
                Remove
              </button>
            ) : null}
          </div>

          <div className="chat-edit-dialog__actions">
            <button
              className="button button--quiet"
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="button button--primary"
              type="submit"
              disabled={name.trim().length === 0}
            >
              Save
            </button>
          </div>
        </form>
      </div>
    ) : null
  );
}
