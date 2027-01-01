import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { ChangeEvent, KeyboardEvent, SyntheticEvent } from 'react';
import {
  ClapperboardIcon,
  FileIcon,
  ImageIcon,
  LoaderCircleIcon,
  PlusIcon,
  SendIcon,
  SmilePlusIcon,
} from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '../../components/ui/popover';
import { TextAreaField } from '../../components/TextAreaField';
import { ChatEmojiPicker } from './ChatEmojiPicker';
import { ChatGifPicker } from './ChatGifPicker';
import {
  ChatImagePreviewDialog,
  type PendingChatImage,
} from './ChatImagePreviewDialog';
import { decodeEmojiShortcodes } from './chat-emoji';
import {
  CHAT_FILE_ACCEPT,
  CHAT_IMAGE_ACCEPT,
  MAX_CHAT_FILE_BYTES,
  MAX_CHAT_FILES,
  MAX_CHAT_IMAGES,
  type ChatAttachments,
  type ChatGif,
  type OutgoingChatMessage,
} from './chat-payload';

const MAX_MESSAGE_LENGTH = 2_000;
const IMAGE_TYPES = new Set(CHAT_IMAGE_ACCEPT.split(','));

type AttachmentKind = 'images' | 'files';

type ChatComposerProps = {
  error: string | null;
  /** Embedded conversations leave focus alone so the page does not jump. */
  autoFocus?: boolean;
  onSend: (message: OutgoingChatMessage) => Promise<unknown>;
  /** Tells the conversation to render an optimistic ghost message right away. */
  onGhostSend?: (message: OutgoingChatMessage) => string;
  /** Tells the conversation to remove a ghost when the send fails. */
  onGhostRemove?: (ghostId: string) => void;
  /** Uploads the selected group and returns the stored attachment metadata. */
  onUploadAttachments: (input: {
    images: File[];
    files: File[];
  }) => Promise<ChatAttachments>;
};

type ComposerValues = {
  text: string;
};

function uploadErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return 'Could not upload those files. Try again.';
}

function validatePickedFiles(
  kind: AttachmentKind,
  files: File[],
): string | null {
  const max = kind === 'images' ? MAX_CHAT_IMAGES : MAX_CHAT_FILES;
  if (files.length > max) {
    return `You can attach up to ${max} ${
      kind === 'images' ? 'images' : 'files'
    } at once.`;
  }
  for (const file of files) {
    if (file.size > MAX_CHAT_FILE_BYTES) {
      return `${file.name} is larger than 10 MB.`;
    }
    if (kind === 'images' && !IMAGE_TYPES.has(file.type)) {
      return 'Use JPEG, PNG, WebP, AVIF, or GIF for image uploads.';
    }
    if (kind === 'files' && file.type.startsWith('image/')) {
      return 'Use the Images option for images.';
    }
  }
  return null;
}

/**
 * The encrypted chat composer. The plaintext exists only in this input and in
 * memory while `onSend` encrypts it; react-hook-form owns the draft so a failed
 * send keeps the message for a retry instead of clearing it.
 */
export function ChatComposer({
  error,
  autoFocus = true,
  onSend,
  onGhostSend,
  onGhostRemove,
  onUploadAttachments,
}: ChatComposerProps) {
  const form = useForm<ComposerValues>({ defaultValues: { text: '' } });
  const [gifOpen, setGifOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pendingImages, setPendingImages] = useState<PendingChatImage[]>([]);
  const pendingImagesRef = useRef<PendingChatImage[]>([]);
  const selectionRef = useRef<{ start: number; end: number } | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      for (const image of pendingImagesRef.current) {
        URL.revokeObjectURL(image.url);
      }
    },
    [],
  );

  function replacePendingImages(next: PendingChatImage[]): void {
    for (const image of pendingImagesRef.current) {
      URL.revokeObjectURL(image.url);
    }
    pendingImagesRef.current = next;
    setPendingImages(next);
  }

  function cancelPendingImages(): void {
    if (uploading) {
      return;
    }
    replacePendingImages([]);
    setUploadError(null);
  }

  async function sendPendingImages(): Promise<void> {
    const pending = pendingImagesRef.current;
    if (pending.length === 0 || uploading) {
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const uploaded = await onUploadAttachments({
        images: pending.map((image) => image.file),
        files: [],
      });
      replacePendingImages([]);
      if (uploaded.images.length + uploaded.files.length > 0) {
        await sendWithGhost({ kind: 'attachments', attachments: uploaded });
      }
    } catch (uploadFailure) {
      setUploadError(uploadErrorMessage(uploadFailure));
    } finally {
      setUploading(false);
    }
  }

  async function sendWithGhost(message: OutgoingChatMessage): Promise<boolean> {
    const ghostId = onGhostSend?.(message) ?? null;
    try {
      await onSend(message);
      return true;
    } catch {
      if (ghostId !== null) {
        onGhostRemove?.(ghostId);
      }
      return false;
    }
  }

  async function submit(values: ComposerValues) {
    const text = decodeEmojiShortcodes(values.text.trim());
    if (text.length === 0) {
      return;
    }
    setUploadError(null);
    const sent = await sendWithGhost({ kind: 'text', text });
    if (sent) {
      // `setValue` clears both the tracked value and the textarea while keeping
      // the field registered (unlike `reset()` which unregisters the field).
      form.setValue('text', '', {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }
  }

  function handleGifSelect(gif: ChatGif): void {
    setGifOpen(false);
    void sendWithGhost({ kind: 'gif', gif });
  }

  async function handlePicked(
    kind: AttachmentKind,
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const input = event.currentTarget;
    const picked = Array.from(input.files ?? []);
    // Reset so picking the same file again still fires a change event.
    input.value = '';
    if (picked.length === 0 || uploading) {
      return;
    }
    const problem = validatePickedFiles(kind, picked);
    if (problem !== null) {
      setUploadError(problem);
      return;
    }
    setAttachOpen(false);
    setUploadError(null);
    if (kind === 'images') {
      // Images stage in a preview popup; they are only uploaded on Send.
      replacePendingImages(
        picked.map((file) => ({ file, url: URL.createObjectURL(file) })),
      );
      return;
    }
    setUploading(true);
    try {
      const uploaded = await onUploadAttachments({ images: [], files: picked });
      if (uploaded.images.length + uploaded.files.length > 0) {
        await sendWithGhost({ kind: 'attachments', attachments: uploaded });
      }
    } catch (uploadFailure) {
      setUploadError(uploadErrorMessage(uploadFailure));
    } finally {
      setUploading(false);
    }
  }

  function trackSelection(event: SyntheticEvent<HTMLTextAreaElement>): void {
    const { selectionStart, selectionEnd } = event.currentTarget;
    selectionRef.current = { start: selectionStart, end: selectionEnd };
  }

  function handleEmojiPick(emoji: string): void {
    const current = form.getValues('text');
    const selection = selectionRef.current;
    const start = Math.min(
      selection?.start ?? current.length,
      current.length,
    );
    const end = Math.min(selection?.end ?? current.length, current.length);
    const next = `${current.slice(0, start)}${emoji}${current.slice(end)}`;
    if (next.length > MAX_MESSAGE_LENGTH) {
      return;
    }
    const caret = start + emoji.length;
    form.setValue('text', next, {
      shouldDirty: true,
      shouldValidate: true,
    });
    // Leave the panel open so several emoji can be inserted in a row. The
    // textarea loses focus while the popover is open, so the next pick uses
    // this updated cursor position instead of reading the DOM selection.
    selectionRef.current = { start: caret, end: caret };
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void form.handleSubmit(submit)();
    }
  }

  const shownError = error ?? uploadError;

  return (
    <form
      className="chat-composer"
      noValidate
      onSubmit={form.handleSubmit(submit)}
    >
      <TextAreaField
        label="Message"
        hint="Encrypted on this device before sending. Enter sends, Shift+Enter adds a line."
        error={form.formState.errors.text?.message}
        rows={2}
        maxLength={MAX_MESSAGE_LENGTH}
        placeholder="Write to your team…"
        autoFocus={autoFocus}
        {...form.register('text', {
          required: 'Write a message first.',
          validate: (value) =>
            value.trim().length > 0 || 'Write a message first.',
          maxLength: {
            value: MAX_MESSAGE_LENGTH,
            message: 'Keep it under 2,000 characters.',
          },
        })}
        onKeyDown={handleKeyDown}
        onSelect={trackSelection}
      />

      {shownError !== null ? (
        <p className="chat-composer__error" role="alert">
          {shownError}
        </p>
      ) : null}

      <input
        ref={imageInputRef}
        className="chat-composer__file-input"
        type="file"
        accept={CHAT_IMAGE_ACCEPT}
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => void handlePicked('images', event)}
      />
      <input
        ref={fileInputRef}
        className="chat-composer__file-input"
        type="file"
        accept={CHAT_FILE_ACCEPT}
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => void handlePicked('files', event)}
      />

      <div className="chat-composer__actions">
        <span className="chat-composer__note">
          {uploading ? 'Uploading attachments…' : 'Up to 2,000 characters'}
        </span>
        <div className="chat-composer__buttons">
          <Popover
            open={attachOpen}
            onOpenChange={(open) => {
              if (!uploading) {
                setAttachOpen(open);
              }
            }}
          >
            <PopoverTrigger asChild>
              <button
                className="button button--quiet chat-composer__attach"
                type="button"
                aria-label="Attach files"
                disabled={uploading}
              >
                {uploading ? (
                  <LoaderCircleIcon
                    className="chat-composer__spinner"
                    aria-hidden="true"
                  />
                ) : (
                  <PlusIcon aria-hidden="true" />
                )}
                {uploading ? 'Uploading…' : 'Attach'}
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              side="top"
              sideOffset={8}
              collisionPadding={12}
              className="chat-attach-popover"
              style={{ width: 'min(290px, calc(100vw - 24px))' }}
            >
              <div
                className="chat-attach-menu"
                role="group"
                aria-label="Choose files to upload"
              >
                <p className="chat-attach-menu__label">Upload files</p>
                <button
                  className="chat-attach-menu__option"
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                >
                  <ImageIcon aria-hidden="true" />
                  <span className="chat-attach-menu__text">
                    <strong>Images</strong>
                    <small>JPEG, PNG, WebP, AVIF, GIF · up to 8</small>
                  </span>
                </button>
                <button
                  className="chat-attach-menu__option"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileIcon aria-hidden="true" />
                  <span className="chat-attach-menu__text">
                    <strong>Other files</strong>
                    <small>Docs, archives, audio, video · up to 8</small>
                  </span>
                </button>
                <p className="chat-attach-menu__hint">
                  Multiple files upload together as one message. Up to 10 MB
                  each.
                </p>
              </div>
            </PopoverContent>
          </Popover>
          <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
            <PopoverTrigger asChild>
              <button
                className="button button--quiet chat-composer__emoji"
                type="button"
                aria-label="Insert emoji"
              >
                <SmilePlusIcon aria-hidden="true" />
                Emoji
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              side="top"
              sideOffset={8}
              collisionPadding={12}
              className="chat-emoji-popover"
              style={{ width: 'min(340px, calc(100vw - 24px))' }}
            >
              <ChatEmojiPicker onPick={handleEmojiPick} />
            </PopoverContent>
          </Popover>
          <Popover open={gifOpen} onOpenChange={setGifOpen}>
            <PopoverTrigger asChild>
              <button
                className="button button--quiet chat-composer__gif"
                type="button"
                aria-label="Send a GIF"
              >
                <ClapperboardIcon aria-hidden="true" />
                GIF
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              side="top"
              sideOffset={8}
              collisionPadding={12}
              className="chat-gif-popover"
              style={{ width: 'min(360px, calc(100vw - 24px))' }}
            >
              <ChatGifPicker onSelect={handleGifSelect} />
            </PopoverContent>
          </Popover>
          <button
            className="button button--primary chat-composer__send"
            type="submit"
          >
            <SendIcon aria-hidden="true" />
            Send
          </button>
        </div>
      </div>

      <ChatImagePreviewDialog
        open={pendingImages.length > 0}
        images={pendingImages}
        busy={uploading}
        error={uploadError}
        onCancel={cancelPendingImages}
        onSend={() => void sendPendingImages()}
      />
    </form>
  );
}
