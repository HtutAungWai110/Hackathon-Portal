import { useState } from 'react';
import { UserAvatar } from '../../components/UserAvatar';
import type { TodoPerson, TodoTask } from './todo-api';

type TodoTaskProps = {
  task: TodoTask;
  teamMembers: TodoPerson[];
  viewerId: string | null;
  isLeader: boolean;
  highlighted: boolean;
  onAssign: (taskId: string, userId: string) => void;
  onUnassign: (taskId: string, userId: string) => void;
  onStatusChange: (status: 'TODO' | 'IN_PROGRESS' | 'DONE') => void;
  onDelete: () => void;
  submitting: boolean;
  error: string | null;
};

function statusLabel(status: string): string {
  switch (status) {
    case 'TODO':
      return 'Not started';
    case 'IN_PROGRESS':
      return 'Under way';
    case 'DONE':
      return 'Done';
    default:
      return status;
  }
}

export function TodoTask({
  task,
  teamMembers,
  viewerId,
  isLeader,
  highlighted,
  onAssign,
  onUnassign,
  onStatusChange,
  onDelete,
  submitting,
  error,
}: TodoTaskProps) {
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  const assignedIds = new Set(task.assignments.map((a) => a.id));
  const unassignedMembers = teamMembers.filter((m) => !assignedIds.has(m.id));

  function assign(userId: string) {
    setAssignError(null);
    onAssign(task.id, userId);
    setAssignOpen(false);
  }

  return (
    <article
      className={
        highlighted ? 'todo-task todo-task--highlighted' : 'todo-task'
      }
      id={`todo-task-${task.id}`}
      aria-labelledby={`todo-task-title-${task.id}`}
    >
      <div className="todo-task__head">
        <div className="todo-task__meta">
          <button
            className="todo-task__status"
            type="button"
            aria-pressed={task.status === 'DONE'}
            onClick={() =>
              onStatusChange(
                task.status === 'TODO'
                  ? 'IN_PROGRESS'
                  : task.status === 'IN_PROGRESS'
                    ? 'DONE'
                    : 'TODO',
              )
            }
          >
            {task.status === 'TODO' ? '◯' : task.status === 'IN_PROGRESS' ? '↻' : '✔'}
            <span className="todo-task__status-text">
              {statusLabel(task.status)}
            </span>
          </button>
          <h3 className="todo-task__title" id={`todo-task-title-${task.id}`}>
            {task.title}
          </h3>
          {task.description !== null && task.description.length > 0 ? (
            <p className="todo-task__description">{task.description}</p>
          ) : null}
        </div>

        <div className="todo-task__actions">
          {isLeader && unassignedMembers.length > 0 ? (
            <button
              className="button button--quiet todo-task__assign-button"
              type="button"
              disabled={submitting}
              onClick={() => setAssignOpen(true)}
            >
              Assign
            </button>
          ) : null}
          {isLeader ? (
            <button
              className="button button--quiet todo-task__delete-button"
              type="button"
              disabled={submitting}
              onClick={onDelete}
            >
              Delete
            </button>
          ) : null}
        </div>
      </div>

      <div className="todo-task__assignments">
        {task.assignments.length > 0 ? (
          <ul className="todo-task__roster" aria-label="Assigned to">
            {task.assignments.map((member) => (
              <li className="todo-task__person" key={member.id}>
                <UserAvatar
                  name={member.name}
                  image={member.image}
                  className="todo-task__avatar"
                />
                <span className="todo-task__person-name">
                  {member.name}
                  {member.id === viewerId ? ' (you)' : ''}
                </span>
                {isLeader ? (
                  <button
                    className="button button--quiet todo-task__unassign"
                    type="button"
                    disabled={submitting}
                    onClick={() => onUnassign(task.id, member.id)}
                    aria-label={`Unassign ${member.name}`}
                  >
                    ✕
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="todo-task__unassigned">
            {isLeader
              ? 'No one assigned yet. Add a teammate.'
              : 'Not assigned to anyone yet.'}
          </p>
        )}
      </div>

      {assignOpen ? (
        <AssignMemberPopover
          members={unassignedMembers}
          submitting={submitting}
          error={assignError ?? error}
          onAssign={assign}
          onCancel={() => setAssignOpen(false)}
        />
      ) : null}
    </article>
  );
}

type AssignMemberPopoverProps = {
  members: TodoPerson[];
  submitting: boolean;
  error: string | null;
  onAssign: (userId: string) => void;
  onCancel: () => void;
};

function AssignMemberPopover({
  members,
  submitting,
  error,
  onAssign,
  onCancel,
}: AssignMemberPopoverProps) {
  return (
    <div className="todo-assign-popover" role="menu">
      <p className="todo-assign-popover__label">Assign to</p>
      <ul className="todo-assign-popover__list">
        {members.map((member) => (
          <li className="todo-assign-popover__item" key={member.id}>
            <button
              className="button button--quiet todo-assign-popover__button"
              type="button"
              disabled={submitting}
              onClick={() => onAssign(member.id)}
            >
              <UserAvatar
                name={member.name}
                image={member.image}
                className="todo-assign-popover__avatar"
              />
              {member.name}
            </button>
          </li>
        ))}
      </ul>
      {error !== null ? (
        <p className="alert todo-assign-popover__error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        className="button button--ghost todo-assign-popover__cancel"
        type="button"
        onClick={onCancel}
      >
        Cancel
      </button>
    </div>
  );
}
