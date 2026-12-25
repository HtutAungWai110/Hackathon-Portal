import { useForm } from 'react-hook-form';
import type { KeyboardEvent } from 'react';
import { SendIcon } from 'lucide-react';
import { TextAreaField } from '../../components/TextAreaField';

type ChatComposerProps = {
  error: string | null;
  onSend: (text: string) => Promise<unknown>;
  /** Tells the conversation to render an optimistic ghost message right away. */
  onGhostSend?: (text: string) => void;
  /** Tells the conversation to remove a ghost when the send fails. */
  onGhostRemove?: (text: string) => void;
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
  onSend,
  onGhostSend,
  onGhostRemove,
}: ChatComposerProps) {
  const form = useForm<ComposerValues>({ defaultValues: { text: '' } });

  async function submit(values: ComposerValues) {
    const text = values.text.trim();
    if (text.length === 0) {
      return;
    }
    // Show the ghost message immediately so the conversation feels instant,
    // like Messenger and Telegram. The real message replaces it when it comes
    // back from the server.
    onGhostSend?.(text);
    try {
      await onSend(text);
      // `setValue` clears both the tracked value and the textarea while keeping
      // the field registered (unlike `reset()` which unregisters the field).
      form.setValue('text', '', {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    } catch {
      // Keep the draft so the sender can retry; the alert and toast explain why.
      // Remove the optimistic ghost so it doesn't linger after a failed send.
      onGhostRemove?.(text);
    }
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
        maxLength={2_000}
        placeholder="Write to your team…"
        autoFocus
        {...form.register('text', {
          required: 'Write a message first.',
          validate: (value) =>
            value.trim().length > 0 || 'Write a message first.',
          maxLength: {
            value: 2_000,
            message: 'Keep it under 2,000 characters.',
          },
        })}
        onKeyDown={handleKeyDown}
      />

      {error !== null ? (
        <p className="chat-composer__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="chat-composer__actions">
        <span className="chat-composer__note">Up to 2,000 characters</span>
        <button
          className="button button--primary chat-composer__send"
          type="submit"
        >
          <SendIcon aria-hidden="true" />
          Send
        </button>
      </div>
    </form>
  );
}
