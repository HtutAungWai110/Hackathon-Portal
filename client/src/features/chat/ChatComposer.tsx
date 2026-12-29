import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { KeyboardEvent, SyntheticEvent } from 'react';
import {
  ClapperboardIcon,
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
import { decodeEmojiShortcodes } from './chat-emoji';
import type { ChatGif, OutgoingChatMessage } from './chat-payload';

const MAX_MESSAGE_LENGTH = 2_000;

type ChatComposerProps = {
  error: string | null;
  /** Embedded conversations leave focus alone so the page does not jump. */
  autoFocus?: boolean;
  onSend: (message: OutgoingChatMessage) => Promise<unknown>;
  /** Tells the conversation to render an optimistic ghost message right away. */
  onGhostSend?: (message: OutgoingChatMessage) => string;
  /** Tells the conversation to remove a ghost when the send fails. */
  onGhostRemove?: (ghostId: string) => void;
};

type ComposerValues = {
  text: string;
};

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
}: ChatComposerProps) {
  const form = useForm<ComposerValues>({ defaultValues: { text: '' } });
  const [gifOpen, setGifOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const selectionRef = useRef<{ start: number; end: number } | null>(null);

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

      {error !== null ? (
        <p className="chat-composer__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="chat-composer__actions">
        <span className="chat-composer__note">Up to 2,000 characters</span>
        <div className="chat-composer__buttons">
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
    </form>
  );
}
