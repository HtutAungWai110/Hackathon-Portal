import { useEffect, useId, useRef, useState } from 'react';

type TodoCategoryDialogProps = {
  open: boolean;
  mode: 'create' | 'edit';
  initialName: string;
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (name: string) => void;
};

export function TodoCategoryDialog({
  open,
  mode,
  initialName,
  submitting,
  error,
  onCancel,
  onSubmit,
}: TodoCategoryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [name, setName] = useState(initialName);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
      setName(initialName);
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialName]);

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
        <p className="hackathon-eyebrow">Todo category</p>
        <h2 className="team-dialog__title" id={titleId}>
          {mode === 'edit' ? 'Rename category' : 'New category'}
        </h2>
        <form
          className="team-dialog__form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const value = name.trim();
            if (value.length > 0) {
              onSubmit(value);
            }
          }}
        >
          <div className="field">
            <input
              className="field__input"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
            />
          </div>
          {error !== null ? (
            <p className="team-dialog__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="team-dialog__actions">
            <button
              className="button button--primary"
              type="submit"
              disabled={submitting || name.trim().length === 0}
            >
              {submitting ? 'Saving…' : mode === 'edit' ? 'Rename' : 'Create'}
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
      </div>
    </dialog>
  );
}
