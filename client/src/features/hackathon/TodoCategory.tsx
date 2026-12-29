import { useState } from 'react';
import type { TodoCategory, TodoPerson } from './todo-api';
import { TodoTask } from './TodoTask';

type TodoCategoryProps = {
  category: TodoCategory;
  teamMembers: TodoPerson[];
  viewerId: string | null;
  isLeader: boolean;
  /** Task named by a todo.assigned notification link. */
  highlightedTaskId: string | null;
  onCreateTask: (categoryId: string, title: string, description?: string) => void;
  onUpdateTask: (
    taskId: string,
    input: { title?: string; description?: string; status?: 'TODO' | 'IN_PROGRESS' | 'DONE' },
  ) => void;
  onDeleteTask: (taskId: string) => void;
  onAssignMember: (taskId: string, userId: string) => void;
  onUnassignMember: (taskId: string, userId: string) => void;
  onDeleteCategory: () => void;
  submitting: boolean;
  error: string | null;
};

export function TodoCategory({
  category,
  teamMembers,
  viewerId,
  isLeader,
  highlightedTaskId,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onAssignMember,
  onUnassignMember,
  onDeleteCategory,
  submitting,
  error,
}: TodoCategoryProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createDesc, setCreateDesc] = useState('');

  function createTask() {
    const title = createTitle.trim();
    if (title.length === 0) {
      return;
    }
    onCreateTask(category.id, title, createDesc.trim().length > 0 ? createDesc.trim() : undefined);
    setCreateTitle('');
    setCreateDesc('');
    setCreateOpen(false);
  }

  return (
    <section
      className="todo-category"
      id={`todo-category-${category.id}`}
      aria-labelledby={`todo-category-title-${category.id}`}
    >
      <div className="todo-category__head">
        <h2 className="todo-category__title" id={`todo-category-title-${category.id}`}>
          {category.name}
        </h2>
        {isLeader ? (
          <div className="todo-category__actions">
            <button
              className="button button--quiet todo-category__new-task"
              type="button"
              disabled={submitting}
              onClick={() => setCreateOpen(true)}
            >
              + New task
            </button>
            <button
              className="button button--quiet todo-category__delete-category"
              type="button"
              disabled={submitting}
              onClick={onDeleteCategory}
            >
              Delete category
            </button>
          </div>
        ) : null}
      </div>

      {createOpen ? (
        <form
          className="todo-create-task-form"
          onSubmit={(event) => {
            event.preventDefault();
            createTask();
          }}
        >
          <div className="field">
            <input
              className="field__input"
              autoFocus
              value={createTitle}
              onChange={(event) => setCreateTitle(event.target.value)}
              placeholder="What needs doing?"
              maxLength={200}
            />
          </div>
          <div className="field">
            <textarea
              className="field__input field__textarea"
              value={createDesc}
              onChange={(event) => setCreateDesc(event.target.value)}
              placeholder="Details (optional)"
              maxLength={2000}
              rows={3}
            />
          </div>
          <div className="todo-create-task__actions">
            <button
              className="button button--primary"
              type="submit"
              disabled={submitting || createTitle.trim().length === 0}
            >
              Add task
            </button>
            <button
              className="button button--ghost"
              type="button"
              disabled={submitting}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
          </div>
          {error !== null ? (
            <p className="alert todo-create-task__error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}

      <div className="todo-category__tasks">
        {category.tasks.length > 0 ? (
          <ul className="todo-task-list" aria-label={`Tasks in ${category.name}`}>
            {category.tasks.map((task) => (
              <li key={task.id}>
                <TodoTask
                  task={task}
                  teamMembers={teamMembers}
                  viewerId={viewerId}
                  isLeader={isLeader}
                  highlighted={highlightedTaskId === task.id}
                  onAssign={onAssignMember}
                  onUnassign={onUnassignMember}
                  onStatusChange={(status) => onUpdateTask(task.id, { status })}
                  onDelete={() => onDeleteTask(task.id)}
                  submitting={submitting}
                  error={error}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="todo-category__empty">
            {isLeader
              ? "No tasks yet. Add one to get started."
              : "No tasks in this category yet."}
          </p>
        )}
      </div>
    </section>
  );
}
