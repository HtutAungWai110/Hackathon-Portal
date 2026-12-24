import { useEffect, useId, useRef } from 'react';
import type { TeamInput } from './team-api';
import { TeamForm } from './TeamForm';

type TeamFormDialogProps = {
  open: boolean;
  mode: 'create' | 'edit';
  initialValues: TeamInput;
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (values: TeamInput) => Promise<void>;
};

/**
 * Native modal wrapper around the team form. The form only mounts while the
 * dialog is open, so defaultValue always matches the team being edited.
 */
export function TeamFormDialog({
  open,
  mode,
  initialValues,
  submitting,
  error,
  onCancel,
  onSubmit,
}: TeamFormDialogProps) {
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
      className="team-dialog"
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting) {
          onCancel();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onCancel();
        }
      }}
    >
      <div className="team-dialog__panel">
        <p className="hackathon-eyebrow">Teams</p>
        <h2 className="team-dialog__title" id={titleId}>
          {mode === 'edit' ? 'Edit team' : 'Create team to recruit members'}
        </h2>
        {open ? (
          <TeamForm
            mode={mode}
            initialValues={initialValues}
            submitting={submitting}
            error={error}
            onCancel={onCancel}
            onSubmit={onSubmit}
          />
        ) : null}
      </div>
    </dialog>
  );
}
