import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { CameraIcon, LoaderCircleIcon } from 'lucide-react';
import { apiAssetUrl } from '../../lib/api-config';
import {
  AVATAR_ACCEPT,
  AVATAR_TYPES,
  MAX_AVATAR_BYTES,
} from '../../lib/session-api';
import { AvatarCropDialog } from '../../components/AvatarCropDialog';

type AvatarUploadProps = {
  name: string;
  image: string | null;
  uploading: boolean;
  /** The upload request's message, if the last one failed. */
  uploadError: string | null;
  onUpload: (file: File) => void;
};

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.charAt(0) ?? '';
  const last =
    parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return `${first}${last}`.toUpperCase() || '?';
}

/**
 * The account avatar and its picker. The hidden file input is opened by a
 * real button, so the control stays keyboard reachable and its name says what
 * pressing it does. The server enforces the same type and size limits.
 */
export function AvatarUpload({
  name,
  image,
  uploading,
  uploadError,
  onUpload,
}: AvatarUploadProps) {
  const hintId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);

  // The picked file is only previewed in the crop dialog; it is not uploaded
  // until the user confirms the crop.
  useEffect(() => {
    if (pendingUrl === null) {
      return;
    }
    return () => {
      URL.revokeObjectURL(pendingUrl);
    };
  }, [pendingUrl]);

  const message = notice ?? uploadError;

  function select(event: ChangeEvent<HTMLInputElement>) {
    const [file] = Array.from(event.target.files ?? []);
    // Clearing the value lets the same image be picked again after a failure.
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

  function confirmCrop(file: File) {
    setPendingUrl(null);
    onUpload(file);
  }

  const buttonLabel = uploading
    ? 'Uploading avatar'
    : image !== null
      ? 'Change avatar'
      : 'Add an avatar';

  return (
    <>
      <div className="profile-avatar-wrap">
        {image !== null ? (
          <img
            className="profile-avatar"
            src={apiAssetUrl(image)}
            alt=""
            width={76}
            height={76}
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="profile-avatar" aria-hidden="true">
            {initialsFor(name)}
          </span>
        )}

        <input
          ref={inputRef}
          className="profile-avatar__input"
          type="file"
          accept={AVATAR_ACCEPT}
          tabIndex={-1}
          disabled={uploading}
          onChange={select}
        />

        <button
          className="profile-avatar__edit"
          type="button"
          disabled={uploading}
          aria-label={buttonLabel}
          title={buttonLabel}
          aria-describedby={message !== null ? `${hintId} ${errorId}` : hintId}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? (
            <LoaderCircleIcon
              className="profile-avatar__spin"
              aria-hidden="true"
            />
          ) : (
            <CameraIcon aria-hidden="true" />
          )}
        </button>
      </div>

      <p className="field__hint profile-avatar__hint" id={hintId}>
        JPEG, PNG, WebP, AVIF, or GIF, up to 5 MB.
      </p>

      {message !== null ? (
        <p
          className="field__error profile-avatar__error"
          id={errorId}
          role="alert"
        >
          {message}
        </p>
      ) : null}

      <AvatarCropDialog
        open={pendingUrl !== null}
        imageUrl={pendingUrl}
        onCancel={() => setPendingUrl(null)}
        onUpload={confirmCrop}
      />
    </>
  );
}
