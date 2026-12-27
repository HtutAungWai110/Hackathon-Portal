import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { CameraIcon, XIcon } from 'lucide-react';
import { AvatarCropDialog } from '../../components/AvatarCropDialog';
import { apiAssetUrl } from '../../lib/api-config';
import {
  AVATAR_ACCEPT,
  AVATAR_TYPES,
  MAX_AVATAR_BYTES,
} from '../../lib/session-api';
import './chat.css';

type ChatEditDialogProps = {
  open: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (avatarFile: File | null) => void;
  teamName: string;
  image: string | null;
  initials: string;
};

/**
 * Leader-only dialog for uploading the team chat's avatar image. The avatar
 * itself is the picker: a camera button sits on its corner like the profile
 * avatar, and the chosen file is previewed before saving.
 */
export function ChatEditDialog({
  open,
  saving,
  onClose,
  onSave,
  teamName,
  image,
  initials,
}: ChatEditDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (pendingUrl === null) {
      return;
    }
    return () => {
      URL.revokeObjectURL(pendingUrl);
    };
  }, [pendingUrl]);

  useEffect(() => {
    if (previewUrl === null) {
      return;
    }
    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>): void {
    const [file] = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (file === undefined) {
      return;
    }
    if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) {
      setNotice(
        'That file is not an image. Use JPEG, PNG, WebP, AVIF, or GIF.',
      );
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setNotice('The avatar has to be 5 MB or smaller.');
      return;
    }
    setNotice(null);
    setPendingUrl(URL.createObjectURL(file));
  }

  function confirmCrop(file: File): void {
    setPendingUrl(null);
    setAvatarFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function handleSave(event: React.FormEvent): void {
    event.preventDefault();
    if (saving) {
      return;
    }
    onSave(avatarFile);
  }

  function requestClose(): void {
    if (!saving) {
      onClose();
    }
  }

  const shownImage = previewUrl ?? (image === null ? null : apiAssetUrl(image));
  const buttonLabel =
    avatarFile === null ? 'Add a chat avatar' : 'Change chat avatar';

  return (
    open ? (
      <div
        className="chat-edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Edit chat avatar"
      >
        <div className="chat-edit-dialog__overlay" onClick={requestClose} />
        <form
          className="chat-edit-dialog__panel"
          aria-busy={saving}
          onSubmit={handleSave}
        >
          <button
            className="chat-edit-dialog__close"
            type="button"
            aria-label="Close edit dialog"
            disabled={saving}
            onClick={requestClose}
          >
            <XIcon aria-hidden="true" />
          </button>

          <h2 className="chat-edit-dialog__title">Chat avatar</h2>

          <div className="chat-edit-avatar">
            <div className="chat-edit-avatar__wrap">
              {shownImage !== null ? (
                <img
                  className="chat-edit-avatar__image"
                  src={shownImage}
                  alt=""
                  width={76}
                  height={76}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="chat-edit-avatar__initials" aria-hidden="true">
                  {initials}
                </span>
              )}

              <input
                ref={inputRef}
                className="chat-edit-avatar__input"
                type="file"
                accept={AVATAR_ACCEPT}
                tabIndex={-1}
                disabled={saving}
                onChange={handleAvatarChange}
              />

              <button
                className="chat-edit-avatar__edit"
                type="button"
                disabled={saving}
                aria-label={buttonLabel}
                title={buttonLabel}
                onClick={() => inputRef.current?.click()}
              >
                <CameraIcon aria-hidden="true" />
              </button>
            </div>
            <p className="chat-edit-avatar__name">{teamName}</p>
            <p className="chat-edit-avatar__hint">
              JPEG, PNG, WebP, AVIF, or GIF, up to 5 MB.
            </p>
          </div>

          {notice !== null ? (
            <p className="chat-edit-field__error" role="alert">
              {notice}
            </p>
          ) : null}

          <div className="chat-edit-dialog__actions">
            <button
              className="button button--quiet"
              type="button"
              disabled={saving}
              onClick={requestClose}
            >
              Cancel
            </button>
            <button
              className="button button--primary"
              type="submit"
              disabled={avatarFile === null || saving}
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>

          <AvatarCropDialog
            open={pendingUrl !== null}
            imageUrl={pendingUrl}
            onCancel={() => setPendingUrl(null)}
            onUpload={confirmCrop}
          />
        </form>
      </div>
    ) : null
  );
}
