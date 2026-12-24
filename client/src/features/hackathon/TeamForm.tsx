import { useForm } from 'react-hook-form';
import { TextAreaField } from '../../components/TextAreaField';
import { TextField } from '../../components/TextField';
import type { TeamInput } from './team-api';

type TeamFormProps = {
  mode: 'create' | 'edit';
  initialValues: TeamInput;
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (values: TeamInput) => Promise<void>;
};

/**
 * Shared create/edit form for a team. The dialog remounts it each time it
 * opens, so `defaultValues` always matches the team currently being edited.
 */
export function TeamForm({
  mode,
  initialValues,
  submitting,
  error,
  onCancel,
  onSubmit,
}: TeamFormProps) {
  const form = useForm<TeamInput>({ defaultValues: initialValues });

  async function submit(values: TeamInput) {
    try {
      await onSubmit({
        name: values.name.trim(),
        title: values.title.trim(),
        additionalMessage: values.additionalMessage.trim(),
      });
    } catch {
      // The mutation reports through the alert inside this dialog.
    }
  }

  return (
    <form
      className="team-dialog__form"
      noValidate
      onSubmit={form.handleSubmit(submit)}
    >
      <TextField
        label="Team name"
        hint="Unique for this event. This is the name others see on the team card."
        error={form.formState.errors.name?.message}
        autoFocus
        maxLength={100}
        {...form.register('name', {
          required: 'Give your team a name.',
          validate: (value) =>
            value.trim().length > 0 || 'Give your team a name.',
          maxLength: {
            value: 100,
            message: 'Use 100 characters or fewer.',
          },
        })}
      />

      <TextField
        label="Project title"
        hint="A short line describing what the team is building."
        error={form.formState.errors.title?.message}
        maxLength={120}
        {...form.register('title', {
          required: 'Give the project a title.',
          validate: (value) =>
            value.trim().length > 0 || 'Give the project a title.',
          maxLength: {
            value: 120,
            message: 'Use 120 characters or fewer.',
          },
        })}
      />

      <TextAreaField
        label="What will you build?"
        hint="Required. Describe the project and what kind of teammates you want."
        error={form.formState.errors.additionalMessage?.message}
        rows={6}
        maxLength={2000}
        placeholder="We are building…"
        {...form.register('additionalMessage', {
          required: 'Describe what your team wants to build.',
          validate: (value) =>
            value.trim().length > 0 ||
            'Describe what your team wants to build.',
          maxLength: {
            value: 2_000,
            message: 'Keep it under 2,000 characters.',
          },
        })}
      />

      {error !== null ? (
        <p className="team-dialog__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="team-dialog__actions">
        <button
          className="button button--primary"
          type="submit"
          disabled={submitting}
        >
          {submitting
            ? mode === 'edit'
              ? 'Saving…'
              : 'Creating…'
            : mode === 'edit'
              ? 'Save changes'
              : 'Create team'}
        </button>
        <button
          className="button button--quiet"
          type="button"
          disabled={submitting}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
